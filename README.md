# Contract Intelligence & Redlining Workbench

## Live demonstrations

### 1. Original submission

[Launch the original application](https://zycuss.onrender.com/)

Review contracts against a procurement playbook, verify findings against the source text and decide which proposed edits to accept.

### 2. Post-submission extension — Hybrid RAG

[Launch the RAG application](https://zycus-rag.onrender.com/) · [View the RAG source code](https://github.com/dyadav27/Zycus-rag)

This extension combines semantic search in ChromaDB with BM25 keyword ranking. It adds precise evidence highlighting and Word redlines with tracked changes.

---

An AI-assisted contract review prototype for procurement teams. It compares vendor agreement clauses with a procurement playbook, surfaces evidence-backed risks and helps reviewers prepare negotiation drafts while keeping legal decisions with people.

> **Track B prototype. Use synthetic or explicitly authorised documents only.** This application is not legal advice and does not approve contracts.

## Key capabilities

- Upload **DOCX**, searchable **PDF** and UTF-8 **TXT** agreements.
- Extract document text, identify sections and rank candidate passages for playbook topics.
- Assess clauses against playbook rules and show source evidence, risk, confidence and negotiation context.
- Use AI for evidence selection, assessment and proposed wording, with independent Python checks for source references, rule identity, status, timing, scope and obligations.
- Let reviewers edit, accept, reject or escalate findings.
- Export an accepted-edits **TXT working draft** and a **JSON review report**.

Only accepted edits are applied to the TXT draft. A draft is not contract approval. Reviewer edits are not re-validated by AI, and escalation is a local decision record rather than a notification to counsel.

## Review workflow

```mermaid
flowchart TD
    A[Upload DOCX, PDF or TXT] --> B[Extract text and sections]
    B --> C[Rank candidate passages]
    C --> D[AI selects evidence and assesses clauses]
    D --> E[Python validates references and policy]
    E --> F[AI drafts eligible changes]
    F --> G[Python validates scope and terms]
    G --> H[Reviewer inspects findings]
    H --> I[Edit, accept, reject or escalate]
    I --> J[Export accepted-only TXT and JSON report]
    B -. Weak PDF pages .-> O[Optional page-level OCR]
    O --> C
```

The model does not directly decide what enters the draft. Application code resolves model-selected references to source text and independently validates outputs. Missing evidence, extraction disagreements, policy conflicts and failed validations remain held for human review.

## Technology

| Layer | Technology |
|---|---|
| Web app | Node.js, HTML, CSS, browser JavaScript |
| Document parsing | Mammoth (DOCX), pdf-parse (PDF), UTF-8 text |
| AI | Groq primary; optional Google Gemini fallback |
| Validation | Python worker and independent rule/scope checks |
| OCR | Optional Tesseract; optional PaddleOCR path |
| Review state | Browser localStorage |
| Hosting | Render |

## Run locally

### Requirements

- Node.js 24.x and npm
- Python 3.12

### Install

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci
```

**macOS / Linux**

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci
```

### Configure providers (optional)

Copy `.env.example` to `.env` and add your own keys locally. Never commit `.env` or put provider keys in frontend code.

```dotenv
GROQ_API_KEY=your_groq_key
GROQ_MODEL=openai/gpt-oss-120b

# Optional fallback provider
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-3.1-flash-lite
```

With neither key configured, select the explicitly labelled **deterministic demo** mode. It makes no AI provider calls.

### Start the app

```bash
npm start
```

Open [http://127.0.0.1:4317](http://127.0.0.1:4317). For a quick walkthrough, choose deterministic demo mode, load the Northwind sample and click **Analyse contract**. Start a new review for another run. Export the current report or draft before replacing a saved review.

## Using the workbench

1. Upload a synthetic DOCX, searchable PDF or TXT agreement, or load the supplied sample.
2. Select the intended review/provider mode and run analysis.
3. Open findings and inspect the source passage, page information, playbook rule, risk and confidence.
4. Review and, if needed, edit the suggested negotiation wording.
5. Accept, reject or escalate the finding. Save reviewer notes before navigating away.
6. Export the working draft and review report.

## AI providers and safeguards

- **Groq** is the primary live provider; the documented default model is `openai/gpt-oss-120b`.
- **Gemini** is an optional fallback for an affected batch after bounded retries. Live Gemini verification was not completed in the documented environment; mocked tests cover the integration.
- Provider requests use bounded timeouts, retries and a rolling local request/token budget. Rate limits can pause or fail a review; the application does not silently switch to deterministic demo mode.
- The same independent Python validation applies to AI-generated results. Invalid or ungrounded edits are withheld.
- Live mode can send contract excerpts and relevant playbook rules to configured AI providers. Do not upload confidential or personal contract information unless your organisation has explicitly authorised that processing.

The application processes one review at a time per server process. Its local SQLite budget ledger is not shared across multiple server instances and cannot account for usage by other applications on the provider account.

### Selected environment variables

| Variable | Default | Purpose |
|---|---:|---|
| `PORT` | `4317` | Local server port |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | Primary Groq model |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Optional Gemini model |
| `GROQ_SAFE_TPM_BUDGET` | `5500` | Local rolling token target |
| `GROQ_SAFE_RPM_BUDGET` | `7` | Local rolling request target |
| `GROQ_MAX_REQUEST_TOKENS` | `3000` | Estimated request-size cap |
| `APP_REVIEWS_PER_MINUTE` | `6` | Attempts per network peer |
| `OCR_ENGINE` | `auto` | OCR selection: auto, tesseract, paddle or none |
| `OCR_MAX_PAGES` | `6` | Maximum pages sent through OCR |
| `OCR_TIMEOUT_SECONDS` | `90` | OCR worker timeout |

See `.env.example` for the complete configuration, including OCR paths and PDF limits.

## Testing

Run Node tests:

```bash
npm test
```

Run Python validation/provider tests:

**Windows**
```powershell
.\.venv\Scripts\python.exe -m unittest discover -s test -v
```

**macOS / Linux**
```bash
.venv/bin/python -m unittest discover -s test -v
```

### Browser smoke test

Start the app with `npm start`, then run in a second terminal:

```bash
node smoke.js
```

This uses Playwright with an installed Chrome browser and exercises the deterministic review workflow.

### Optional OCR fixture tests

For Windows, install Tesseract and fixture dependencies, then run:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-fixtures.txt
$env:TEST_OCR='1'
npm.cmd test
node smoke.js
```

The documented synthetic fixtures cover digital, scanned, mixed, rotated, low-contrast and table-style PDF pages. They do not establish accuracy on arbitrary real-world contracts. See [OCR setup and limits](docs/extraction.md).

### Live provider tests

These tests use credentials and consume provider quota. Run only when intentionally performing a live check:

```bash
node live-smoke.js
node --env-file=.env gemini-smoke.js
```

The first tests the live Groq path with a synthetic sample; the second checks Gemini separately. Results can vary with provider quota, network availability and model output.

## Deploy on Render

The repository includes a `render.yaml` blueprint for a Node web service.

1. Connect the GitHub repository to Render and create the Blueprint/service.
2. Use the settings in `render.yaml`: Node 24, `node server.js` start command and `/mode` health check.
3. Add `GROQ_API_KEY` in Render environment settings. Add `GEMINI_API_KEY` only if using the optional fallback.
4. Deploy the latest commit and wait for the service status to become **Live**.
5. Open the public URL and test the mode endpoint and a synthetic sample review.

Never commit secrets or place them in frontend JavaScript. The public demo accepts uploads without sign-in; anyone with the URL may consume configured provider quota. Add authentication, edge rate limiting and operational monitoring before production use.

## Security, privacy and limitations

- Use synthetic or organisation-authorised documents only.
- Live review sends relevant contract excerpts and playbook rules to configured AI providers.
- Full extracted text, review decisions and notes are stored in browser localStorage. Downloaded exports also contain contract information; protect them and clear browser data after a demo.
- Upload and extraction limits exist, but this prototype is not a hardened document-processing service.
- OCR can misread scans, tables, multi-column layouts and page transitions. Verify source evidence against the original document.
- English playbook checks are conservative patterns. They cannot establish legal adequacy or verify every model claim.
- Gemini live fallback and PaddleOCR model inference were not verified in the recorded test environment.
- There are no user accounts, shared audit database, durable job queue, messaging, e-signature or contract approval workflow.
- Legal escalation is a local decision record only. Final interpretation, negotiation and approval remain human responsibilities.

## Verification record

The repository's documented verification includes:

- **79 offline automated tests:** 38 Node tests and 41 Python tests; the Node run included optional OCR fixture tests.
- **Browser workflow:** deterministic analysis, editing, accept/reject/escalate, reviewer history, accepted-only draft and JSON exports, and responsive checks at 390, 1280 and 1440 pixels.
- **Recorded live Groq sample:** eight references selected; five eligible edits passed validation; liability cap and governing law remained ambiguous; consequential damages remained a playbook gap.

These are recorded results from the documented verification run, not a claim that every later commit or deployment has been re-tested. See [test results](docs/tests.txt) and [verification details](docs/verification.md).

## Project documentation

- [Extraction and OCR setup](docs/extraction.md)
- [Verification results and limitations](docs/verification.md)
- [Detailed test log](docs/tests.txt)
- [Presentation outline](docs/demo.md)
- [Architecture/workflow overview](docs/overview.png)
- [Clause review screenshot](docs/review.png)

---

**AI assists the review. People own the decision.**
