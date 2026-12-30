# Iteration 2 verification

| Capability | Verification | Boundary |
|---|---|---|
| Groq extraction and retrieval | Eight topic references selected in live Chrome | Multiple matches require review |
| Independent comparison | Five deviations, two unresolved rules and one policy gap | The configured Track B conflict prevents a cap recommendation |
| Draft generation | Four edits passed immediately, one passed after a targeted retry | Inconsistent language is withheld |
| Confidence and priority | Tests distinguish High payment, Medium renewal and Low liability | Model confidence is one input |
| Coverage | Seven policy rows plus separate uncovered provisions | Located and evaluated counts differ when checks fail |
| Human workflow | Chrome verified edit, acceptance, rejection, escalation, note saving, history, reload, JSON and TXT downloads | Browser-local only |
| Access control | Offline checks for unauthorised access, missing key, invalid uploads, size and rate | No hosted environment verified |
| Presentation | Six HTML sections fit at 1280 × 720 in Chrome and both local screenshots loaded | Keep the images beside demo.html |

## Live integration

The final local live-smoke.js execution used the bundled Northwind sample and openai/gpt-oss-120b through GroqCloud. All four calls used strict JSON Schema.

| Stage | Verified rows |
|---|---|
| Extraction | 8 of 8 |
| Assessment | 6 of 8 topics including the policy gap. Liability and governing law were withheld for clarification |
| Drafting | 4 of 5 |
| Draft retry | 1 of 1 |

Earlier live attempts encountered rate limits, switched to openai/gpt-oss-20b and sometimes withheld wording even after a retry. The successful run is a single observation. It does not guarantee all future responses will pass.

A real defect appeared when the first validator treated typographic hyphens or a dropped final period as changes in obligations. The fix normalises limited punctuation and retains the source wording comparison for unrelated terms. A proposal adding “no extra conditions” still fails. For data, the model writes only the processed-data ownership sentence. The application retains existing derivative-work and vendor-use language for review.

## Reproduce

Run npm test and the virtual environment's Python with -m unittest discover -s test. Start the local server with npm start. With Chrome installed, node smoke.js uses deterministic mode and node live-smoke.js uses live quota. Run these browser tests on loopback without a public access code. See [offline results](tests.txt) and [architecture](../README.md#architecture).
