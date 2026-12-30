# Contract Intelligence & Redlining Workbench

Track B prototype for procurement reviewers. Use synthetic agreements only.

## Run locally

Install Python 3.12 and Node 24 and run these commands in the project folder.

```sh
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
npm ci
npm test
npm start
```

Open http://127.0.0.1:4317 and choose **Load Northwind sample**, then **Analyse contract**. For a second run use New review. Each successful analysis replaces the browser's saved review. Export first to keep a copy.

To test the UI with Chrome installed and the demo server running, run `node smoke.js` in another terminal. It regenerates both screenshots. [14 unit and integration tests](docs/tests.txt) cover extraction, comparison, validation, missing evidence and simulated model failures. The Chrome workflow verified edits, rejection, escalation, reload, JSON and draft downloads.

## Architecture

```mermaid
flowchart LR
A[DOCX / PDF / TXT] --> B[Parse numbered sections]
B --> C[Topic matching + optional model extraction]
C --> D[Retrieve rule from JSON]
D --> E[Compare terms and build bounded edits]
E --> F[Groq comparison and drafting]
F --> G[Check quotes, numbers and edit identity]
G --> H[Confidence and legal routing]
H --> I[Browser review and local history]
I --> J[TXT draft and JSON report]
```

- src/parser.js reads text, isolates the supplied pack and splits numbered clauses. Unnumbered inputs fall back to lines. No OCR. Limits are 3 MB, 60,000 characters and 250 sections.
- src/policy.js looks up data/rules.json and generates candidate text using targeted substitutions or reciprocal and ownership templates. The playbook is fixed. The liability conflict is explicitly configured for this assessment in code. The answer key is excluded from data/sample.txt.
- src/groq.js orchestrates section selection, rule comparison and constrained redlining. src/provider.py runs the official Groq SDK and validates each result. Numeric changes must match the independently calculated text. Ownership and indemnity use a controlled choice of wording. Unknown language can be held for review even if a model proposes a change. src/model.js remains available for legacy OpenAI use.
- src/review.js routes conflicts and unavailable evidence to review. A matched numerical term can be high confidence while payment still needs escalation. Legal review is a local status. No messages are sent. Human edits are recorded separately and are not model-validated.
- public/app.js stores one review in browser localStorage. Save notes before navigating. Accepted patches are applied to extracted text on download. Repeated or overlapping targets block export. No signature or contract approval.

## GroqCloud

On Linux or macOS use .venv/bin/python instead of .venv/Scripts/python.exe. Set PYTHON_BIN to override discovery. For a new install copy .env.example to .env only if .env is absent. Set GROQ_API_KEY and GROQ_MODEL locally, then restart npm start. The key stays server-side. Live mode sends extracted text to Groq. Use only authorised sample data. The deterministic option makes no provider requests. A failed live request never switches to demo.

The SDK appends /openai/v1 to https://api.groq.com. The default openai/gpt-oss-120b can switch to openai/gpt-oss-20b on rate limits, timeouts, unavailable models or transient failures. Explicitly selecting the smaller model disables further fallback. Each stage has a 105-second process limit. Requests use a 40-second SDK timeout with bounded retries. Unsupported strict schema errors trigger JSON mode with independent field checks. Expand AI request details to see actual models and formats.

Run .venv/Scripts/python.exe -m unittest discover -s test for provider tests. With the server running, node live-smoke.js uses live quota and sends the isolated sample. The verified Chrome run used 120b and strict JSON Schema for all three stages with five validated edits. Earlier runs triggered real secondary-model fallback and sometimes withheld edits. Section references now replace model-transcribed extraction quotes. The 8 Python tests cover simulated failures including unsupported schema, rate limiting and invalid output.

## Deployment

Push main to your own GitHub repository. In Render create a Blueprint from that repo using render.yaml. The service uses the platform PORT and RENDER environment variable. The build installs Python dependencies in .venv. Protect the endpoint and add usage limits before configuring GROQ_API_KEY on a hosted service. Leave API credentials unset for a public deterministic evaluation. Verify /mode and run the sample before sharing the assigned URL. No remote deployment was verified.

## Scope and debugging

English sample-style wording only. Other language, PDF line breaks, exceptions and cross-references may produce misses or false matches. A located rule may still be ambiguous. Check the extracted source. The server processes one upload at a time. No authentication, shared case database or legal advice. Use Clear data after review.

The first DOCX import found the title phrase inside the introduction. Eight sections still parsed, masking the extra text. Comparing the first characters to the isolated fixture exposed the error. Anchoring the title to a whole line restored equality after blank-line normalization. A regression test covers this input.

[Six-slide outline](docs/demo.md) · [Overview](docs/overview.png) · [Clause review](docs/review.png)
