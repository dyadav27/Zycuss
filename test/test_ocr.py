import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from src import ocr


class Safety(unittest.TestCase):
    def test_missing_paddle(self):
        with (
            patch.dict("sys.modules", {"paddleocr": None}),
            self.assertRaisesRegex(ocr.OcrError, "PaddleOCR"),
        ):
            ocr.recognize(None, "paddle", 0)

    def test_missing_executable(self):
        with (
            patch.dict(os.environ, {"TESSERACT_CMD": "missing-ocr-123456"}),
            self.assertRaisesRegex(ocr.OcrError, "TESSERACT_CMD"),
        ):
            ocr.recognize(None, "tesseract", 0)

    def test_visible_fallback_no_files(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.dict(os.environ, {"TEMP": tmp, "TMP": tmp}),
            patch.object(ocr, "paddle", side_effect=ocr.OcrError("Paddle failed")),
            patch.object(
                ocr,
                "tesseract",
                return_value={"uncertain": True, "method": "Tesseract"},
            ),
        ):
            result = ocr.recognize(None, "auto", 0)
            self.assertEqual(len(result["warnings"]), 2)
            self.assertEqual(list(Path(tmp).iterdir()), [])
            with self.assertRaises(ocr.OcrError):
                ocr.recognize(None, "paddle", 0)
            self.assertEqual(list(Path(tmp).iterdir()), [])
