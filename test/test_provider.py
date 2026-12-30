import unittest
from unittest.mock import patch, MagicMock
import httpx
import groq
from src import provider as p

job = dict(ids=["payment"], fields=["ref"], stage="extraction", task="test", input={"clauses":[]})


def error(code, message, delay="1"):
    response = httpx.Response(code, request=httpx.Request("POST","https://api.groq.com"),
                              headers={"retry-after":delay})
    return groq.APIStatusError(message, response=response, body=None)


class Provider(unittest.TestCase):
    def setUp(self):
        self.api = MagicMock()
        self.create = self.api.chat.completions.create
        self.answer = MagicMock(model=p.MODELS[0])
        choice = MagicMock(finish_reason="stop")
        choice.message.content='{"payment":{"ref":"1"}}'
        self.answer.choices=[choice]

    def test_key(self):
        with patch.dict(p.os.environ,{"GROQ_API_KEY":""}):
            with self.assertRaisesRegex(p.Failure,"key"):
                p.client()

    def test_invalid(self):
        for raw in ["bad","null","{}",'{"payment":{"quote":12}}','{"payment":{"quote":"a","extra":"x"}}']:
            with self.assertRaises(p.Failure):
                p.parse(raw, job["ids"], job["fields"])

    def test_status(self):
        sample=dict(stage="analysis",input={"payment":{"original":"Net 15"}},
                    expected={"payment":{"status":"Deviation","quote":"Net 15"}})
        for status,q in [("Compliant","Net 15"),("Deviation","Net 30")]:
            self.assertIsNone(p.validate(sample,{"payment":dict(status=status,quote=q,confidence="High")})["payment"])

    def test_bad_draft(self):
        sample=dict(stage="redlines",input={"payment":{"quote":"Net 15","rule":"Net 30"}},
                    expected={"payment":{"status":"Deviation","edit":"Net 30"}})
        self.assertIsNone(p.validate(sample,{"payment":{"edit":"Net 30 plus fees"}})["payment"])

    def test_rate(self):
        self.create.side_effect=error(429,"rate")
        waits=[]
        with self.assertRaisesRegex(p.Failure,"rate"):
            p.request(self.api,job,p.MODELS[0],waits.append)
        self.assertEqual(waits,[1,1])

    def test_json_mode(self):
        self.create.side_effect=[error(400,"strict schema not supported"),self.answer]
        self.assertEqual(p.request(self.api,job,p.MODELS[0])["format"],"json_object")

    def test_timeout(self):
        self.create.side_effect=groq.APITimeoutError(request=httpx.Request("POST","https://api.groq.com"))
        with self.assertRaisesRegex(p.Failure,"timeout"):
            p.request(self.api,job,p.MODELS[0],lambda _:None)

    def test_secondary(self):
        with patch.object(p,"client",return_value=self.api), patch.dict(p.os.environ,{"GROQ_MODEL":p.MODELS[0]}):
            self.answer.model=p.MODELS[1]
            self.create.side_effect=[error(429,"rate","90"),self.answer]
            result=p.run(dict(job,input={"clauses":[{"ref":"1","text":"Net 15"}]}))
            self.assertEqual(result["model"],p.MODELS[1])
            self.assertEqual(result["fallback"],"rate")
