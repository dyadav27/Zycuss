# Iteration 3 verification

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

The correction binds each topic to its source reference in the strict draft schema, removes the redundant passage echo, and resolves the exact target on the server. The replacement is still free text subject to independent validation. The mocked SDK test passed all five edits including a valid Net 45 variation, rejected a wrong reference and withheld a below-minimum term. The correction has not been retested live. The live smoke script retains its five-edit assertion.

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
