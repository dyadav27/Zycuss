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

To test the UI with Chrome installed and the demo server running, run `node smoke.js` in another terminal. It regenerates both screenshots. [Offline test results](docs/tests.txt) cover extraction, comparison, validation, missing evidence and simulated model failures. The Chrome workflow verified edits, rejection, escalation, reload, JSON and draft downloads.

## Architecture

```mermaid
flowchart TD
A[Node parses numbered clauses] --> B[Groq selects section references]
B --> C[Node retrieves relevant playbook rules]
C --> D[Groq assesses evidence, risk and uncertainty]
D --> E[Python verifies references, status and policy]
E --> F[Groq drafts eligible changes]
F --> G[Python verifies scope and numerical terms]
G --> H[Node assigns confidence and priority]
H --> I[Reviewer edits, accepts, rejects or escalates]
I --> J[Browser exports TXT draft and JSON report]
```

- src/parser.js supports DOCX, searchable PDF and UTF-8 TXT. Limits are 3 MB, 60,000 characters and 250 sections. There is no OCR.
- src/groq.js sends source sections, policy and relevant context. The model selects references and passage indices. Code resolves those selections to exact source strings. Classification, evidence selection, reasoning, business impact, risk, negotiation and drafting come from Groq. The live Groq path never calls the demo classifier or supplies candidate answers.
- src/provider.py manages three stages through the Groq SDK. src/validation.py checks source identity, rule identity, status, timing, scope and obligations. It normalises limited punctuation and splices the data sentence into the original to preserve derivative and reuse terms. Up to one redraft request covers rejected edits only. Other unresolved issues stay with humans. Rule checks are conservative patterns for English sample contracts and cannot establish legal adequacy or verify every model claim.
- src/review.js combines model confidence with evidence, interpretation and validation. Missing clauses, extraction disagreements, policy conflicts and failed validations remain visible. A located rule can remain unresolved. A high-confidence payment breach still requires escalation. The Track B liability conflict is configured as supplemental context. The sample answer key is excluded.
- src/policy.js supplies rules from data/rules.json and provides a separate deterministic demo. src/model.js retains the legacy integration for existing configurations. No automatic switch to demo occurs after a live failure.
- public/app.js stores the latest review and action history in browser localStorage. Save notes before leaving the clause. Legal escalation records a local decision only. Reviewer edits are not AI-validated. Export the report before replacing a review. TXT exports apply accepted edits to extracted text and block repeated or overlapping targets. A draft is never contract approval.

## GroqCloud

On Linux or macOS use .venv/bin/python instead of .venv/Scripts/python.exe. Set PYTHON_BIN to override discovery. For a new install copy .env.example to .env only if .env is absent. Set GROQ_API_KEY and GROQ_MODEL locally, then restart npm start. The key stays server-side. Live mode sends extracted text to Groq. Use only authorised sample data. The deterministic option makes no provider requests. A failed live request never switches to demo.

The SDK appends /openai/v1 to https://api.groq.com. The default openai/gpt-oss-120b can switch to openai/gpt-oss-20b on rate limits, timeouts, unavailable models or transient failures. Explicitly selecting the smaller model disables further fallback. Each stage has a 105-second process limit. Requests use a 40-second SDK timeout with bounded retries. Unsupported strict schema errors trigger JSON mode with independent field checks. Expand GroqCloud processing details to see actual models and formats.

Run .venv/Scripts/python.exe -m unittest discover -s test for provider tests. With the server running, node live-smoke.js uses live quota and sends the isolated sample. The browser regression uses the demo mode. The separate live test expects five validated edits on Northwind. It can fail if Groq is throttled, evidence is insufficient or generated language is outside the validation scope. See [verification and limitations](docs/verification.md).

## Deployment

No deployment is required for local use. For a later Render deployment, use render.yaml with a Node 24 environment that has python3 and venv. Set GROQ_API_KEY and a random DEMO_ACCESS_TOKEN of at least 20 characters through the host secret settings. Set GROQ_MODEL if overriding the primary. Keep .env and its variants out of Git. Use HTTPS. The server binds externally only with RENDER set. Verify /mode and exercise the browser flow before sharing.

The public review endpoint fails closed without a configured access code when RENDER is set or NODE_ENV is production. The browser sends the code as a bearer token on each upload and does not store it. Static assets, the synthetic sample and provider availability are public. The limit is six attempts per socket peer per minute and one concurrent review per process. A reverse proxy may put multiple visitors in one bucket. No forwarded IP headers are trusted. Add edge rate limiting and individual authentication before production use.

Use synthetic documents only. Live input leaves the browser for the server and GroqCloud. Browser storage and downloaded files contain full text. Clear the review after use. The upload limits do not isolate compressed file parsing. No shared audit database, user accounts, messaging or signing.

[Six-slide presentation](docs/demo.html) · [Markdown outline](docs/demo.md) · [Overview](docs/overview.png) · [Clause review](docs/review.png)
