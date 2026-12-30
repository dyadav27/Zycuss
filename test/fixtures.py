"""Emit PDF fixtures to stdout. No on-disk document intermediates."""

import base64
import io
import json
import sys

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

font = ImageFont.truetype(
    "arial.ttf" if sys.platform == "win32" else "DejaVuSans.ttf", 38
)
fixtures = {}
for name in ["digital", "scan", "mixed", "rotated", "contrast", "table"]:
    buffer = io.BytesIO()
    canvas = Canvas(buffer, pagesize=(600, 800), invariant=1)
    if name in ("digital", "mixed"):
        canvas.drawString(
            40, 700, "1. Termination. Either party may terminate for convenience"
        )
        canvas.drawString(40, 680, "upon 7 days' written notice.")
        canvas.showPage()
    if name != "digital":
        im = Image.new("L", (1500, 2000), 220 if name == "contrast" else 255)
        draw = ImageDraw.Draw(im)
        lines = [
            "2. Fees and Payment",
            "Customer shall pay all invoiced amounts",
            "within 15 days of receipt.",
        ]
        if name == "table":
            lines += [
                "Description                 Amount",
                "Services                     500",
            ]
        for i, line in enumerate(lines):
            draw.text(
                (120, 180 + i * 88),
                line,
                font=font,
                fill=183 if name == "contrast" else 0,
            )
        if name == "rotated":
            im = im.rotate(90, expand=True)
            canvas.setPageSize((800, 600))
        canvas.drawImage(
            ImageReader(im), 0, 0, width=im.width / 2.5, height=im.height / 2.5
        )
        canvas.showPage()
    canvas.save()
    fixtures[name] = base64.b64encode(buffer.getvalue()).decode()
print(json.dumps(fixtures))
