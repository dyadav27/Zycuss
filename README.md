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
A[Digital DOCX, TXT or per-page PDF] --> X{Weak PDF page?}
X -->|Yes| Y[Optional PaddleOCR or Tesseract]
X -->|No| Z[Section IDs and local ranking]
Y -->|Reliable| Z
Y -->|Uncertain| I
Z --> B[Groq selects candidate references]
B --> C[Node retrieves relevant playbook rules]
C --> D[Groq assesses evidence, risk and uncertainty]
D --> E[Python verifies references, status and policy]
E --> F[Groq drafts eligible changes]
F --> G[Python verifies scope and numerical terms]
G --> H[Node assigns confidence and priority]
H --> I[Reviewer edits, accepts, rejects or escalates]
I --> J[Browser exports TXT draft and JSON report]
```

- src/parser.js supports DOCX, searchable PDF and UTF-8 TXT. Limits are 3 MB, 60,000 characters and 250 sections. See [page-level OCR setup, optional dependencies and limits](docs/extraction.md).
- src/retrieval.js ranks up to two candidates per topic using headings, keywords, synonyms and timing cues. src/groq.js sends short source windows, then only relevant passages and rules. Sections over 2,200 characters use a partial window and are held out of automatic drafting. The model selects references and passage indices. Code resolves those selections to exact source strings. Classification, evidence selection, reasoning, business impact, risk, negotiation and drafting come from Groq. The live Groq path never calls the demo classifier or supplies candidate answers.
- src/provider.py manages three stages through the Groq SDK. src/validation.py checks source identity, rule identity, status, timing, scope and obligations. It normalises limited punctuation and splices the data sentence into the original to preserve derivative and reuse terms. Up to one redraft request covers rejected edits only. Other unresolved issues stay with humans. Rule checks are conservative patterns for English sample contracts and cannot establish legal adequacy or verify every model claim.
- src/review.js combines model confidence with evidence, interpretation and validation. Missing clauses, extraction disagreements, policy conflicts and failed validations remain visible. A located rule can remain unresolved. A high-confidence payment breach still requires escalation. The Track B liability conflict is configured as supplemental context. The sample answer key is excluded.
- src/policy.js supplies rules from data/rules.json and provides a separate deterministic demo. src/model.js retains the legacy integration for existing configurations. No automatic switch to demo occurs after a live failure.
- public/app.js stores the latest review and action history in browser localStorage. Save notes before leaving the clause. Legal escalation records a local decision only. Reviewer edits are not AI-validated. Export the report before replacing a review. TXT exports apply accepted edits to extracted text and block repeated or overlapping targets. A draft is never contract approval.

## GroqCloud

On Linux or macOS use .venv/bin/python instead of .venv/Scripts/python.exe. Set PYTHON_BIN to override discovery. For a new install copy .env.example to .env only if .env is absent. Set GROQ_API_KEY and GROQ_MODEL locally, then restart npm start. The key stays server-side. Live mode sends extracted text to Groq. Use only authorised sample data. The deterministic option makes no provider requests. A failed live request never switches to demo.

### Context and throughput

The 131,072-token [GPT-OSS-120B context](https://console.groq.com/docs/model/openai/gpt-oss-120b) describes how much fits in one model interaction. The [Groq Free Plan table](https://console.groq.com/docs/rate-limits) lists 8K tokens per minute for both openai/gpt-oss-120b and openai/gpt-oss-20b. A request that fits in context can still exhaust throughput. Account limits vary. A 429 never switches models. The secondary is reserved for timeouts, transient failures and model unavailability.

### Request budget

The server accepts one review at a time. Python workers share a rolling 60-second SQLite ledger in .groq-budget.sqlite. It stores timestamps and counts, never text or credentials. Every batch, retry and fallback reserves estimated input plus the completion limit. The estimate uses serialized UTF-8 bytes divided by three plus framing overhead, including instructions and schema. Measured undercounts increase subsequent reservations. The SDK raw response supplies actual usage and rate headers. The ledger reconciles the reservation and waits for enough capacity before the next call.

| Setting | Default | Purpose |
|---|---:|---|
| GROQ_SAFE_TPM_BUDGET | 5500 | Combined rolling token target |
| GROQ_SAFE_RPM_BUDGET | 7 | Combined rolling request target |
| GROQ_MAX_REQUEST_TOKENS | 3000 | Estimated input plus capped completion per request |
| APP_REVIEWS_PER_MINUTE | 6 | Application attempts per network peer |

Extraction allows 420 plus 35 completion tokens per topic. Assessment allows 400 plus 185 per topic. Drafting allows 420 plus 100 per topic and an estimate of target text length. Topics are batched greedily. A single oversized topic returns GROQ_REQUEST_SIZE before sending. A redraft uses the same controls. These safety targets cannot guarantee provider availability. Separate machines, other clients and account-wide usage are outside the ledger.

The provider uses supported [raw responses](https://github.com/groq/groq-python#accessing-raw-response-data), 40-second SDK timeouts and a 300-second worker limit. Strict schema failures may use JSON mode with independent checks. One short retry can follow a 429. Longer waits return a retry interval based on Retry-After, reset headers or bounded jittered backoff. Expand Processing details for actual model usage, waits, remaining quota and OCR warnings.

| Code | Meaning |
|---|---|
| GROQ_RATE_LIMIT (429) | Provider quota exhausted |
| GROQ_LOCAL_BUDGET (429) | Local quota reservation cannot complete in time |
| APP_RATE_LIMIT (429) | Local per-peer application guard |
| REVIEW_BUSY (409) | Another review is running |
| PROVIDER_FAILURE | Provider key, connection, timeout or response issue |

On failure the selected file and previous saved review remain available in the browser. Retrying starts a fresh review. There is no durable job queue. The app never silently switches to deterministic mode.

Run .venv/Scripts/python.exe -m unittest discover -s test for provider tests. With the server running, node live-smoke.js uses live quota and sends the isolated sample. The browser regression uses the demo mode. The separate live test expects five validated edits on Northwind. It can fail if Groq is throttled, evidence is insufficient or generated language is outside the validation scope. See [verification and limitations](docs/verification.md).

## Deployment

No deployment is required for local use. For a later Render deployment, use render.yaml with a Node 24 environment that has python3 and venv. Set GROQ_API_KEY and a random DEMO_ACCESS_TOKEN of at least 20 characters through the host secret settings. Set GROQ_MODEL if overriding the primary. Keep .env and its variants out of Git. Use HTTPS. The server binds externally only with RENDER set. Verify /mode and exercise the browser flow before sharing.

The public review endpoint fails closed without a configured access code when RENDER is set or NODE_ENV is production. The browser sends the code as a bearer token on each upload and does not store it. Static assets, the synthetic sample and provider availability are public. The default limit is six attempts per socket peer per minute and one concurrent review per process. A reverse proxy may put multiple visitors in one bucket. No forwarded IP headers are trusted. Add edge rate limiting and individual authentication before production use.

Use synthetic documents only. Live input leaves the browser for the server and GroqCloud. Browser storage and downloaded files contain full text. Clear the review after use. The upload limits do not isolate compressed file parsing. No shared audit database, user accounts, messaging or signing.

[Six-slide presentation](docs/demo.html) · [Markdown outline](docs/demo.md) · [Overview](docs/overview.png) · [Clause review](docs/review.png)
