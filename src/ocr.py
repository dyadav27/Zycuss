"""Optional OCR worker. All application-owned page buffers stay in memory."""

import csv
import io
import json
import os
import shutil
import subprocess
import sys
import time
from itertools import pairwise
from pathlib import Path


class OcrError(Exception):
    pass


def deskew(image):
    from PIL import ImageOps

    image = ImageOps.autocontrast(image.convert("L"))
    sample = image.copy()
    sample.thumbnail((550, 550))

    def strength(angle):
        view = sample.rotate(angle, fillcolor=255).resize((1, sample.height))
        levels = list(view.getdata())
        return sum((a - b) ** 2 for a, b in pairwise(levels))

    angle = max(range(-4, 5), key=strength)
    if angle and strength(angle) > strength(0) * 1.15:
        return image.rotate(angle, expand=True, fillcolor=255), angle
    return image, 0


def tesseract(image, deadline):
    cmd = os.getenv("TESSERACT_CMD") or shutil.which("tesseract")
    if not cmd and os.name == "nt":
        cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    if not cmd or not (Path(cmd).is_file() or shutil.which(cmd)):
        raise OcrError("Tesseract executable missing. Set TESSERACT_CMD.")
    best = None
    for rotation in (0, 90, 270, 180):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise OcrError("Tesseract timed out.")
        page, skew = deskew(image.rotate(rotation, expand=True, fillcolor=255))
        stream = io.BytesIO()
        page.save(stream, format="PNG")
        try:
            result = subprocess.run(
                [
                    cmd,
                    "stdin",
                    "stdout",
                    "-l",
                    "eng",
                    "--oem",
                    "1",
                    "--psm",
                    "6",
                    "tsv",
                ],
                input=stream.getvalue(),
                capture_output=True,
                timeout=remaining,
                check=True,
            )
        except (OSError, subprocess.SubprocessError):
            raise OcrError(
                "Tesseract failed. Check the timeout and English language data."
            )
        lines = {}
        words = []
        for r in csv.DictReader(
            io.StringIO(result.stdout.decode("utf8")),
            delimiter="\t",
            quoting=csv.QUOTE_NONE,
        ):
            if r["level"] != "5" or not r["text"] or not r["text"].strip():
                continue
            key = (r["block_num"], r["par_num"], r["line_num"])
            x, y, w, h = map(int, [r["left"], r["top"], r["width"], r["height"]])
            word = {
                "text": r["text"],
                "box": [x, y, x + w, y + h],
                "confidence": round(float(r["conf"]), 2),
            }
            lines.setdefault(key, []).append(word)
            words.append(word)
        if not words:
            continue
        conf = sum(w["confidence"] for w in words) / len(words)

        def join(line):
            return "".join(
                (
                    ""
                    if not i
                    else "\t"
                    if w["box"][0] - line[i - 1]["box"][2] > 42
                    else " "
                )
                + w["text"]
                for i, w in enumerate(line)
            )

        record = {
            "method": "Tesseract",
            "text": "\n".join(join(line) for line in lines.values()),
            "layout": words,
            "confidence": round(conf, 2),
            "rotation": rotation,
            "deskew": skew,
            "uncertain": conf < 85 or any(w["confidence"] < 70 for w in words),
        }
        if not best or conf > best["confidence"]:
            best = record
        if conf >= 86 and len(words) >= 4:
            break
    if not best:
        raise OcrError("Tesseract found no usable words.")
    return best


PIPELINE = None


def paddle(image):
    global PIPELINE
    try:
        import numpy as np
        from paddleocr import PPStructureV3
    except ImportError:
        raise OcrError(
            "PaddleOCR document parser unavailable. Install optional Paddle requirements."
        )
    if PIPELINE is None:
        PIPELINE = PPStructureV3(
            device="cpu",
            lang="en",
            use_doc_orientation_classify=True,
            use_doc_unwarping=False,
            use_table_recognition=True,
            use_formula_recognition=False,
            use_chart_recognition=False,
        )
    page, angle = deskew(image)
    result = next(iter(PIPELINE.predict(input=np.asarray(page.convert("RGB")))))
    data = result.json
    data = data.get("res", data)
    blocks = [
        {
            "label": b.get("block_label"),
            "box": b.get("block_bbox"),
            "text": b.get("block_content", ""),
        }
        for b in data.get("parsing_res_list", [])
        if b.get("block_content")
    ]
    if not blocks:
        raise OcrError("PaddleOCR returned no layout blocks.")
    scores = data.get("overall_ocr_res", {}).get("rec_scores", [])
    return {
        "method": "PaddleOCR",
        "layout": blocks,
        "text": "\n\n".join(b["text"] for b in blocks),
        "confidence": round(100 * sum(scores) / len(scores), 2)
        if len(scores)
        else None,
        "uncertain": not len(scores) or min(scores) < 0.85,
        "deskew": angle,
    }


def recognize(image, engine, deadline):
    warnings = []
    for name in ["paddle", "tesseract"] if engine == "auto" else [engine]:
        try:
            if name not in ("tesseract", "paddle"):
                raise OcrError("Unknown OCR engine.")
            result = paddle(image) if name == "paddle" else tesseract(image, deadline)
            if result["uncertain"]:
                warnings.append(
                    "Low or unknown OCR confidence. Verify against the page image before editing."
                )
            return dict(result, warnings=warnings)
        except OcrError as e:
            warnings.append(str(e))
        except Exception:  # noqa: BLE001 - sanitize optional engine errors
            warnings.append(
                name + " extraction failed. Check the engine and model installation."
            )
    raise OcrError(" ".join(warnings))


if __name__ == "__main__":
    import base64

    # Keep third-party progress output away from the response and server logs.
    output = os.fdopen(os.dup(1), "w", encoding="utf8")
    with open(os.devnull, "w") as sink:
        os.dup2(sink.fileno(), 1)
        os.dup2(sink.fileno(), 2)
    try:
        from PIL import Image

        job = json.load(sys.stdin)
        deadline = time.monotonic() + job["timeout"]
        pages = []
        for raw in job["images"]:
            image = Image.open(io.BytesIO(base64.b64decode(raw)))
            if max(image.size) > job["dimension"] + 2:
                raise OcrError("Page exceeds render limit.")
            try:
                pages.append(recognize(image.convert("L"), job["engine"], deadline))
            except OcrError as e:
                pages.append({"error": str(e)})
        result = {"pages": pages}
    except ImportError:
        result = {"error": "Install the optional OCR image dependencies."}
    except OcrError as e:
        result = {"error": str(e)}
    except Exception:  # noqa: BLE001 - sanitize optional engine errors
        result = {"error": "OCR input or processing failed."}
    print(json.dumps(result), file=output, flush=True)
