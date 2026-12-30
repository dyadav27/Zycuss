# Contract Intelligence & Redlining Workbench

Track B prototype for procurement reviewers. Use synthetic agreements only.

## Run locally

Install Node 24 and run these commands in the project folder.

```sh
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
E --> F[Optional model assessment]
F --> G[Check quotes, numbers and edit identity]
G --> H[Confidence and legal routing]
H --> I[Browser review and local history]
I --> J[TXT draft and JSON report]
```

- src/parser.js reads text, isolates the supplied pack and splits numbered clauses. Unnumbered inputs fall back to lines. No OCR. Limits are 3 MB, 60,000 characters and 250 sections.
- src/policy.js looks up data/rules.json and generates candidate text using targeted substitutions or reciprocal and ownership templates. The playbook is fixed. The liability conflict is explicitly configured for this assessment in code. The answer key is excluded from data/sample.txt.
- src/model.js uses two structured OpenAI stages when a key is set and eligible clauses exist. The first retrieves verbatim evidence. The second compares eligible clauses to policy and can veto a draft. Code generates the wording and never accepts arbitrary model text. Without credentials only deterministic checks run.
- src/review.js routes conflicts and unavailable evidence to review. A matched numerical term can be high confidence while payment still needs escalation. Legal review is a local status. No messages are sent. Human edits are recorded separately and are not model-validated.
- public/app.js stores one review in browser localStorage. Save notes before navigating. Accepted patches are applied to extracted text on download. Repeated or overlapping targets block export. No signature or contract approval.

## Optional AI

Copy .env.example to .env, set OPENAI_API_KEY locally and restart with npm start. OPENAI_MODEL defaults to gpt-4.1-mini. No key was available for live verification. Invalid model responses stop analysis. Only send documents authorised for external processing. Protect access and add rate limits before enabling paid calls online.

## Deployment

Push main to your own GitHub repository. In Render create a Blueprint from that repo using render.yaml. The service uses the platform PORT and RENDER environment variable. Leave API credentials unset for a public deterministic evaluation. Verify /mode and run the sample before sharing the assigned URL. No remote deployment was verified.

## Scope and debugging

English sample-style wording only. Other language, PDF line breaks, exceptions and cross-references may produce misses or false matches. A located rule may still be ambiguous. Check the extracted source. The server processes one upload at a time. No authentication, shared case database or legal advice. Use Clear data after review.

The first DOCX import found the title phrase inside the introduction. Eight sections still parsed, masking the extra text. Comparing the first characters to the isolated fixture exposed the error. Anchoring the title to a whole line restored equality after blank-line normalization. A regression test covers this input.

[Six-slide outline](docs/demo.md) · [Overview](docs/overview.png) · [Clause review](docs/review.png)
