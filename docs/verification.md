# Workbench verification

## Current results

- PASS. 38 Node tests with TEST_OCR=1 and 41 Python tests, including 12 mocked Gemini cases. See [full results](tests.txt).
- PASS. Chrome verified the deterministic workflow, mixed PDF, reviewer history, accepted-only draft and JSON downloads. The final browser check recorded no console errors. Overview, review and history fit at 390, 1280 and 1440 pixels. A phone-sized TXT check timed out while the live review ran and passed on its own. The server accepts one review at a time.
- PASS on the final live Northwind run. GroqCloud openai/gpt-oss-120b selected all eight references using strict JSON Schema. Payment, termination, renewal, data ownership and indemnity passed validation, with a targeted indemnity retry. Cap and law remained ambiguous and consequential damages remained a policy gap.
- Updated after that historical run: the liability-cap policy is now implemented as a 12-month ceiling. The sample's 3-month lookback should assess as Compliant; a verified lookback above 12 months should be a Deviation with a narrowly scoped correction to 12 months. The law finding remains ambiguous and unchanged. Fresh live-provider verification of this correction is pending.
- Two earlier live runs each produced four edits. Payment was withheld on the first and data ownership on the second. Passage indexing, bounded reassessment and ownership instructions were refined. Model output remains variable and the rolling budget can pause analysis.
- NOT VERIFIED live. The local runtime had no GEMINI_API_KEY. Gemini fallback, quota and validation checks used mocks.
- PASS. All six slides loaded at 1280 by 720 with both screenshots.

## Historical Iteration 3 evidence

## Independent offline checks

The [test log](tests.txt) records Node and Python results. TEST_OCR=1 enables the optional real-engine fixtures. SDK calls in automated tests use mocks. The Chrome test runs in deterministic mode with a temporary browser profile. It verified editing, accepting, rejecting, escalating, saving notes, history, reload and both exports. A second browser upload verified the digital and scanned page counts and payment evidence on page 2.

## Request audit

For the original Northwind workflow, eight numbered sections contributed 1,836 source characters to extraction, with zero rules. Assessment sent the original for each topic, including repeated sections 1 and 3, totalling 2,209 characters. It also sent 2,171 characters in passage copies, with seven complete rule objects and a null rule for damages. Five sample drafts used 800 target characters plus five policies and the corresponding reasons. The old worker already filtered out full original sections for drafting. Failed edits could be retried.

The new extraction shortlist contains six distinct sections totalling 1,548 characters. The unrelated 40,000-character test section is excluded. Analysis sends indexed passages without a duplicate original or unused rule metadata. Drafting sends only target, rule, reference and a bounded reason. Character counts exclude JSON, prompts, schema and output. They are not token counts.

## One live smoke review

The only Iteration 3 live Northwind review used GPT-OSS-120B and strict structured output. No 429 or fallback occurred. The ledger delayed drafting by 59 seconds. This measures one review, not guaranteed performance under other account usage.

| Request | Estimated input | Prompt | Completion | Total | HTTP |
|---|---:|---:|---:|---:|---:|
| Extraction | 1018 | 673 | 269 | 942 | 200 |
| Assessment 1 | 1429 | 932 | 1082 | 2014 | 200 |
| Assessment 2 | 1203 | 797 | 662 | 1459 | 200 |
| Draft | 1331 | 816 | 867 | 1683 | 200 |
| Draft retry | 1423 | 864 | 895 | 1759 | 200 |
| Total | 6404 | 4082 | 3775 | 7857 | |

**The live end-to-end test failed the five-edit assertion.** Eight topic references were located, five deviations identified, two ambiguities escalated and one damages gap recorded. All edits were withheld at the reference or passage gate. The compact array schema had left both fields unrestricted. Raw contract responses were not logged, so the precise returned value is unknown.

The correction binds each topic to its source reference in the strict draft schema, removes the redundant passage echo, and resolves the exact target on the server. The replacement is still free text subject to independent validation. The mocked SDK test passed all five edits including a valid Net 45 variation, rejected a wrong reference and withheld a below-minimum term. The current live check is documented above. The live smoke script retains its five-edit assertion.

## Synthetic document fixtures

| Input | Observed result |
|---|---|
| Searchable PDF | Digital text contained the original 7-day notice. OCR was bypassed |
| Scan | Tesseract reproduced the numbered heading, invoice statement and 15-day term |
| Mixed | Page 1 was digital. Only page 2 used Tesseract |
| Rotated | A 270-degree correction recovered the visible sentence |
| Low contrast | The heading and full payment sentence matched after whitespace normalization |
| Table | Services and 500 were recovered with a column separator |
| DOCX | Mammoth preserved the fixture text |
| Missing dependencies | Controlled errors and fallback warning verified |
| Uncertain page | Low confidence, no actionable edit and a human verification notice |

Tesseract 5.4.0.20240606 ran on Windows with English data. PaddleOCR dependencies resolved in a dry run only. Fixtures cover a narrow range of clean synthetic pages. They do not establish accuracy on real-world scans, multi-column tables or handwriting. The application creates no temporary page image files. Isolated temporary directories remained empty on success and failure.

See [Windows OCR setup](extraction.md), [architecture and budgets](../README.md#architecture) and the [six slides](demo.html).


## Post-submission manual confirmation — 30 December 2026

The user confirmed that the deployed application now handles the liability-cap correction as expected: the supplied 12-month ceiling is applied, and an above-ceiling period can be corrected without changing unrelated clause wording. The governing-law finding remains escalated for counsel review. This is a user-reported manual live check; it is not a new automated test run or a fresh live-provider smoke test.
