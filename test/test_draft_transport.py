"""Pass a synthetic Northwind response through the real SDK adapter and validator."""

import json
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from src import provider as p
from src.validation import RULES


class RedlineTransport(unittest.TestCase):
    def test_sample_all_topics(self):
        lines = Path("data/sample.txt").read_text(encoding="utf8").splitlines()
        source = {
            k: lines[n + 1]
            for k, n in {
                "data": 5,
                "indemnity": 4,
                "renewal": 1,
                "termination": 1,
                "payment": 2,
            }.items()
        }
        targets = {k: v.split(". ", 2)[2] for k, v in source.items()}
        targets["renewal"] = targets["renewal"].split(". Either party")[0] + "."
        targets["termination"] = targets["termination"].split(". ")[-1]
        targets["payment"] = targets["payment"].split(". ")[0] + "."
        targets["data"] = targets["data"].split(", and Vendor may use")[0]
        edits = {
            "data": "All data processed under this Agreement shall remain the property of Zycus or its customer where applicable.",
            "indemnity": "Each party shall indemnify, defend and hold harmless the other party from claims, damages, liabilities and expenses arising out of its own use of the services.",
            "renewal": targets["renewal"].replace("10 days", "30 days")
            + " Either party may cancel the renewal without penalty.",
            "termination": targets["termination"].replace("7 days", "30 days"),
            "payment": targets["payment"].replace("15 days", "45 days"),
        }
        data = {
            k: {
                "original": v,
                "ref": "§" + v[0],
                "target": targets[k],
                "evidence": targets[k],
                "reason": "Policy deviation",
                "policy": RULES[k],
            }
            for k, v in source.items()
        }
        job = {
            "input": data,
            "ids": list(data),
            "stage": "redlines",
            "task": "Draft",
            "fields": ["ref", "edit", "resolution"],
        }
        api = MagicMock()
        raw = api.chat.completions.with_raw_response.create.return_value
        raw.headers = {}
        raw.status_code = 200
        raw.parse.return_value.model = p.MODELS[0]
        raw.parse.return_value.usage = None
        choice = MagicMock(finish_reason="stop")
        rows = {
            k: {"ref": data[k]["ref"], "edit": v, "resolution": "Addresses the rule"}
            for k, v in edits.items()
        }
        choice.message.content = json.dumps(rows)
        raw.parse.return_value.choices = [choice]
        with patch.object(p, "client", return_value=api):
            output = p.run(job, p.Budget())
        self.assertTrue(
            all(row and row.get("edit") for row in output["rows"].values()),
            output["rows"],
        )
        args = api.chat.completions.with_raw_response.create.call_args.kwargs
        spec = args["response_format"]["json_schema"]["schema"]
        for k, v in data.items():
            props = spec["properties"][k]["properties"]
            self.assertEqual(props["ref"]["enum"], [v["ref"]])
            self.assertNotIn("passage", props)
            self.assertNotIn("enum", props["edit"])
        self.assertNotIn("original", args["messages"][1]["content"])
        self.assertIsNone(
            p.validate(job, {"payment": dict(rows["payment"], ref="§9")})["payment"]
        )
        self.assertIn(
            "issue",
            p.validate(job, {"payment": dict(rows["payment"], edit="Net 3")})[
                "payment"
            ],
        )
