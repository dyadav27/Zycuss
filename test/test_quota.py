import unittest
from unittest.mock import MagicMock, patch

from test_provider import error, job

from src import provider as p
from src.quota import Budget, retry_delay, seconds


class Quota(unittest.TestCase):
    def test_window(self):
        now = [0]
        b = Budget(clock=lambda: now[0])
        b.limit = 3000
        b.tpm = 5500
        k, _ = b.reserve(2800)
        self.assertEqual(b.reserve(2800), (None, 60))
        b.reconcile(k, 1100, 800, 900)
        now[0] = 10
        self.assertTrue(b.reserve(2900)[0])
        self.assertEqual(b.reserve(1800), (None, 50))
        now[0] = 60
        self.assertTrue(b.reserve(1800)[0])
        b.rpm = 2
        self.assertEqual(b.reserve(10), (None, 10))

    def test_headers(self):
        self.assertEqual(seconds("1m2.5s"), 62.5)
        self.assertEqual(seconds("Thu, 01 Jan 1970 00:00:12 GMT", 0), 12)
        self.assertEqual(
            retry_delay(
                {
                    "retry-after": "4",
                    "x-ratelimit-reset-tokens": "8s",
                    "x-ratelimit-remaining-tokens": "0",
                }
            ),
            8,
        )

    def test_batches(self):
        ids = list("abcdefgh")
        data = {
            k: {
                "ref": k,
                "passages": ["a" * 900],
                "policy": {"rule": "pay"},
                "context": "",
            }
            for k in ids
        }
        j = {
            "ids": ids,
            "input": data,
            "stage": "analysis",
            "task": "test",
            "fields": ["human", "risk", "confidence", "status", "propose"],
        }
        b = Budget()
        batched = list(p.batches(j, b))
        self.assertGreater(len(batched), 1)
        self.assertEqual([key for group in batched for key in group], ids)
        for group in batched:
            _, _, estimate, cap = p.prepare(j, group)
            self.assertLessEqual(estimate + cap, b.limit)

    def test_rate_no_model_switch(self):
        api = MagicMock()
        create = api.chat.completions.with_raw_response.create
        create.side_effect = error(429, "limit", "91")
        with (
            patch.object(p, "client", return_value=api),
            self.assertRaises(p.Failure) as exc,
        ):
            p.run(job, Budget())
        self.assertEqual(exc.exception.retry, 91)
        self.assertEqual(create.call_count, 1)
        self.assertEqual(p.TRACE[0]["status"], 429)
        self.assertFalse(p.TRACE[0]["fallback"])

    def test_usage(self):
        api = MagicMock()
        raw = api.chat.completions.with_raw_response.create.return_value
        raw.headers = {"x-request-id": "test", "x-ratelimit-remaining-tokens": "2000"}
        raw.status_code = 200
        answer = raw.parse.return_value
        answer.model = p.MODELS[0]
        answer.usage = MagicMock(
            prompt_tokens=120, completion_tokens=15, total_tokens=135
        )
        choice = MagicMock(finish_reason="stop")
        choice.message.content = '{"rows":[{"id":"payment","ref":"1"}]}'
        answer.choices = [choice]
        p.request(api, job, p.MODELS[0])
        row = p.TRACE[-1]
        self.assertEqual(
            [
                row[k]
                for k in [
                    "promptTokens",
                    "completionTokens",
                    "totalTokens",
                    "requestId",
                    "remainingTokens",
                ]
            ],
            [120, 15, 135, "test", "2000"],
        )

    def test_oversize_never_sent(self):
        api = MagicMock()
        b = Budget()
        b.limit = 10
        with self.assertRaisesRegex(p.Failure, "oversize"):
            p.request(api, job, p.MODELS[0], budget=b)
        api.chat.completions.with_raw_response.create.assert_not_called()
