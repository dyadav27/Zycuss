---
marp: true
paginate: true
---

# Contract Intelligence & Redlining Workbench

Procurement managers need to know which vendor terms to negotiate and which questions need counsel.

The workbench links each proposed edit to a contract passage and a playbook rule. Reviewers decide what enters the draft.

---

# How a clause becomes a suggestion

Document → numbered clauses → evidence lookup → playbook retrieval

Rule comparison → candidate edit → validation → reviewer decision

With credentials, OpenAI extracts evidence and checks the proposed edits in separate calls. Code verifies the quote and blocks unsupported substitutions. This demo uses deterministic checks.

---

# Five terms need negotiation

![bg right:62% contain](overview.png)

The eight sections contain five deviations, two unresolved rules and one damages exclusion outside the playbook.

---

# Two decisions share one clause

![bg right:58% contain](review.png)

The reviewer can change termination notice from 7 to 30 days while leaving the 10-day renewal term open for negotiation.

Only accepted edits enter the working draft.

---

# An import bug let hints into the contract

The first DOCX extraction included introductory guidance even though the section count was correct.

Comparing the extracted opening with the clean sample exposed a title match inside a sentence.

The parser now requires the title on its own line. A regression test checks the entire agreement.

---

# When the reviewer needs counsel

Three months fits a 12-month ceiling. The sample guidance describes a floor instead. The workbench withholds the edit until counsel confirms the policy.

Net 15 is clear enough to suggest Net 30 and still requires escalation.

The reviewer leaves with a draft and a decision history. Contract approval stays with people.
