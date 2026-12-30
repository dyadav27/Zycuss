import unittest
from unittest.mock import MagicMock, patch

import groq
import httpx

from src import provider as p

job = {
    "ids": ["payment"],
    "fields": ["ref"],
    "stage": "extraction",
    "task": "test",
    "input": {"clauses": []},
}


def error(code, message, delay="1"):
    response = httpx.Response(
        code,
        request=httpx.Request("POST", "https://api.groq.com"),
        headers={"retry-after": delay},
    )
    return groq.APIStatusError(message, response=response, body=None)


class Provider(unittest.TestCase):
    def setUp(self):
        self.api = MagicMock()
        self.create = self.api.chat.completions.with_raw_response.create
        self.answer = MagicMock(status_code=200, headers={})
        self.answer.parse.return_value = MagicMock(
            model=p.MODELS[0], usage=None, id="mock"
        )
        choice = MagicMock(finish_reason="stop")
        choice.message.content = '{"rows":[{"id":"payment","ref":"1"}]}'
        self.answer.parse.return_value.choices = [choice]

    def test_key(self):
        with (
            patch.dict(p.os.environ, {"GROQ_API_KEY": ""}),
            self.assertRaisesRegex(p.Failure, "key"),
        ):
            p.client()

    def test_invalid(self):
        for raw in [
            "bad",
            "null",
            "{}",
            '{"payment":{"quote":12}}',
            '{"payment":{"quote":"a","extra":"x"}}',
        ]:
            with self.assertRaises(p.Failure):
                p.parse(raw, job["ids"], job["fields"])

    def test_status(self):
        sample = {
            "stage": "analysis",
            "input": {"payment": {"original": "Net 15"}},
            "expected": {"payment": {"status": "Deviation", "quote": "Net 15"}},
        }
        for status, q in [("Compliant", "Net 15"), ("Deviation", "Net 30")]:
            self.assertIsNone(
                p.validate(
                    sample,
                    {"payment": {"status": status, "quote": q, "confidence": "High"}},
                )["payment"]
            )

    def test_bad_draft(self):
        sample = {
            "stage": "redlines",
            "input": {"payment": {"quote": "Net 15", "rule": "Net 30"}},
            "expected": {"payment": {"status": "Deviation", "edit": "Net 30"}},
        }
        self.assertIsNone(
            p.validate(sample, {"payment": {"edit": "Net 30 plus fees"}})["payment"]
        )

    def test_rate(self):
        self.create.side_effect = error(429, "rate")
        waits = []
        with self.assertRaisesRegex(p.Failure, "rate"):
            p.request(
                self.api,
                job,
                p.MODELS[0],
                lambda n: waits.append(n),
                budget=p.Budget(clock=lambda: sum(waits)),
            )
        self.assertEqual(waits, [1])

    def test_json_mode(self):
        self.create.side_effect = [
            error(400, "strict schema not supported"),
            self.answer,
        ]
        self.assertEqual(p.request(self.api, job, p.MODELS[0])["format"], "json_object")

    def test_timeout(self):
        self.create.side_effect = groq.APITimeoutError(
            request=httpx.Request("POST", "https://api.groq.com")
        )
        with self.assertRaisesRegex(p.Failure, "timeout"):
            p.request(self.api, job, p.MODELS[0], lambda _: None)

    def test_secondary(self):
        with (
            patch.object(p, "client", return_value=self.api),
            patch.dict(p.os.environ, {"GROQ_MODEL": p.MODELS[0]}),
        ):
            self.answer.parse.return_value.model = p.MODELS[1]
            self.create.side_effect = [
                error(503, "unavailable"),
                error(503, "unavailable"),
                self.answer,
            ]
            result = p.run(
                dict(job, input={"clauses": [{"ref": "1", "text": "Net 15"}]}),
                budget=p.Budget(),
            )
            self.assertEqual(result["model"], p.MODELS[1])
            self.assertEqual(result["fallback"], "unavailable")
