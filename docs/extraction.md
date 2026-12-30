# Windows extraction setup

Run these PowerShell commands from the project directory. Install Node 24 and Python 3.12 first.

~~~powershell
npm.cmd ci
if (!(Test-Path .venv)) { py -3.12 -m venv .venv }
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
~~~

## Text-only mode

Set OCR_ENGINE=none in .env and restart with npm.cmd start. Searchable PDFs use pdf-parse, Word files use Mammoth and TXT files use strict UTF-8. No image dependencies are required. DOCX and TXT are single logical sources. Physical page numbers apply to PDFs only.

## Tesseract on Windows

Tested with the English model from the Windows Tesseract 5.4.0.20240606 installation. The Python image library does not install the OCR executable.

~~~powershell
winget install --id UB-Mannheim.TesseractOCR --exact --source winget --version 5.4.0.20240606
.\.venv\Scripts\python.exe -m pip install -r requirements-ocr.txt
& 'C:\Program Files\Tesseract-OCR\tesseract.exe' --list-langs
$env:TESSERACT_CMD='C:\Program Files\Tesseract-OCR\tesseract.exe'
$env:OCR_ENGINE='tesseract'
npm.cmd start
~~~

Confirm eng appears in the language list. The worker uses LSTM mode 1 and TSV word boxes. It tries quarter turns on weak reads, converts to grayscale, stretches contrast and tests small skew corrections. Tab-separated gaps approximate simple tables. A confidence mean under 85 or any word below 70 triggers manual verification. OCR confidence is separate from contract confidence.

## Optional PaddleOCR

PP-StructureV3 is the preferred layout engine in auto mode. Its CPU packages are large. The pinned Windows requirements resolved in a pip dry run. Model inference was not verified. The first use may need network access to fetch model weights, adequate RAM and a longer timeout. Pre-provision models before an offline demo.

~~~powershell
py -3.12 -m venv .venv-paddle
.\.venv-paddle\Scripts\python.exe -m pip install -r requirements-paddle.txt
$env:OCR_PYTHON=(Resolve-Path .\.venv-paddle\Scripts\python.exe).Path
$env:OCR_ENGINE='paddle'
$env:OCR_TIMEOUT_SECONDS='180'
npm.cmd start
~~~

Only the document parser extra is selected. The worker requests English orientation and table models, then reads ordered layout blocks, text, labels and bounding boxes. A missing recognition score or a score below 0.85 requires review. See the [pipeline reference](https://www.paddleocr.ai/latest/en/version3.x/pipeline_usage/PP-StructureV3.html) and [dependency groups](https://www.paddleocr.ai/latest/en/version3.x/installation.html).

## Operation and limits

Set OCR_ENGINE=auto for Paddle first and Tesseract on an engine error. An engine failure is reported in the page warnings. A whole-worker timeout or process crash stops OCR. The workbench keeps usable digital pages and flags incomplete pages. An unreadable scan with no usable text returns an error. Clear digital text bypasses OCR. Sparse covers, short clauses and headers on image-only pages can fool the text-density heuristic.

Defaults are MAX_PDF_PAGES=80, OCR_MAX_PAGES=6, OCR_MAX_DIMENSION=2400 pixels and OCR_TIMEOUT_SECONDS=90 per document. Hard caps are 250 PDF pages, 12 OCR pages, 3200 pixels on the longest rendered side, 32 MB of rendered PNGs, 180 seconds, a 3 MB upload and 60,000 extracted characters. Page images pass through memory and pipes. No application-owned temporary image files are created. Layout coordinates refer to processed images. Model caches are independent of document storage.

Open Processing details for warnings and inspect the evidence page before accepting changes. If an extraction is incomplete, compare all pages with the original before using a draft. Scans, tables, complex reading order and page transitions need human checks. Re-upload a corrected searchable source to resolve a blocked edit.

## Fixture tests

~~~powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-fixtures.txt
$env:TEST_OCR='1'
node --test
.\.venv\Scripts\python.exe -m unittest discover -s test -v
~~~

The Windows fixture generator uses Arial. Without TEST_OCR=1 the optional real-engine PDF suite is skipped.
