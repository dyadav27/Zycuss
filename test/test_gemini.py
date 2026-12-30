import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from src import provider as p
from src.validation import RULES
from test_provider import error


class Gemini(unittest.TestCase):
    def setUp(self):
        self.enterContext(
            patch.dict(
                os.environ,
                {
                    "GEMINI_API_KEY": "test",
                    "GROQ_API_KEY": "test",
                    "GROQ_MODEL": p.MODELS[0],
                },
            )
        )
        self.api = self.enterContext(patch.object(p, "client")).return_value
        self.google = self.enterContext(patch.object(p, "google_call"))
        self.create = self.api.chat.completions.with_raw_response.create
        self.job = dict(
            stage="extraction",
            input=dict(clauses=[dict(ref="§1", text="Net 15")]),
            task="Select",
            ids=["payment"],
            fields=["ref"],
            allowFallback=True,
        )
        self.text = json.dumps({"rows": [dict(id="payment", ref="§1")]})
        self.google.return_value = SimpleNamespace(
            text=self.text,
            usage_metadata=SimpleNamespace(
                prompt_token_count=50, candidates_token_count=10, total_token_count=60
            ),
        )
        self.raw = MagicMock(status_code=200, headers={})
        self.raw.parse.return_value = SimpleNamespace(
            model=p.MODELS[0],
            id="test",
            usage=None,
            choices=[
                SimpleNamespace(
                    finish_reason="stop", message=SimpleNamespace(content=self.text)
                )
            ],
        )
        self.create.return_value = self.raw
        self.b = p.Budget()

    def run_job(self):
        return p.run(self.job, self.b)

    def test_primary(self):
        self.assertEqual(self.run_job()["sources"]["payment"], "GroqCloud")
        self.google.assert_not_called()

    def test_rate(self):
        self.create.side_effect = error(429, "limit", "120")
        result = self.run_job()
        self.assertEqual(result["sources"]["payment"], "Gemini")
        self.assertEqual(result["requests"][-1]["totalTokens"], 60)
        self.assertEqual(
            self.b.db.execute("select sum(tokens) from usage").fetchone()[0], 0
        )
        self.assertEqual(self.create.call_count, 1)

    def test_timeout(self):
        with patch.object(p, "request", side_effect=p.Failure("timeout")):
            self.assertEqual(self.run_job()["fallback"], "timeout")
            self.google.assert_called_once()

    def test_retry(self):
        self.create.side_effect = [error(503, "temporary", "1"), self.raw]
        self.run_job()
        self.assertEqual(self.create.call_count, 2)
        self.google.assert_not_called()

    def test_valid_json(self):
        self.create.side_effect = error(404, "model")
        result = self.run_job()
        self.assertEqual(result["rows"]["payment"]["quote"], "Net 15")
        self.assertIn("properties", self.google.call_args.args[3])

    def test_malformed(self):
        self.create.side_effect = error(404, "model")
        self.google.return_value.text = "{"
        self.assertIsNone(self.run_job()["rows"]["payment"])
        self.assertEqual(self.google.call_count, 2)

    def test_invalid_draft(self):
        self.create.side_effect = error(404, "model")
        self.job.update(
            stage="redlines",
            fields=["ref", "edit", "resolution"],
            input={
                "payment": dict(
                    original="Payment Net 15.",
                    ref="§1",
                    evidence="Net 15",
                    target="Payment Net 15.",
                    reason="Too short",
                    policy=RULES["payment"],
                )
            },
        )
        self.google.return_value.text = json.dumps(
            dict(
                payment=dict(
                    ref="§1", edit="Payment Net 20 plus fees.", resolution="Fix"
                )
            )
        )
        self.assertIn("issue", self.run_job()["rows"]["payment"])

    def test_outage(self):
        self.create.side_effect = error(404, "model")
        self.google.side_effect = TimeoutError("sensitive")
        result = self.run_job()
        self.assertTrue(result["rows"]["payment"]["local"])
        self.assertNotIn("sensitive", json.dumps(result))

    def test_missing_keys(self):
        with (
            patch.object(p, "client", side_effect=p.Failure("key")),
            patch.dict(os.environ, {"GEMINI_API_KEY": ""}),
        ):
            self.assertTrue(self.run_job()["rows"]["payment"]["local"])
            self.google.assert_not_called()

    def test_gemini_quota(self):
        self.create.side_effect = error(429, "rate", "90")
        exc = RuntimeError()
        exc.code = 429
        self.google.side_effect = exc
        result = self.run_job()
        self.assertEqual(result["requests"][-1]["status"], 429)
        self.assertTrue(result["rows"]["payment"]["local"])
        self.google.assert_called_once()

    def test_google_only(self):
        with patch.object(p, "client", side_effect=p.Failure("key")):
            self.assertEqual(self.run_job()["sources"]["payment"], "Gemini")

    def test_batch_retained(self):
        self.job["ids"].append("law")
        self.create.side_effect = [self.raw, error(404, "model")]
        self.google.return_value.text = self.text.replace("payment", "law")
        with patch.object(p, "batches", return_value=[["payment"], ["law"]]):
            result = self.run_job()
            self.assertEqual(
                result["sources"], {"payment": "GroqCloud", "law": "Gemini"}
            )
            self.assertEqual(self.create.call_count, 2)
            self.google.assert_called_once()
