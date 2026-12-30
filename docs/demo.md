---
marp: true
paginate: true
---

# Contract Intelligence & Redlining Workbench

Procurement managers need to know which vendor terms to negotiate and which questions need counsel.

The workbench links each proposed edit to a contract passage and a playbook rule. Reviewers decide what enters the draft.

---

# How a clause becomes a suggestion

The parser uses OCR only for weak PDF pages. It flags uncertain text and ranks candidate clauses locally.

GroqCloud selects evidence, compares rules and drafts edits. Python verifies each result before a reviewer acts.

GPT-OSS-120B and its 20B backup share a local budget. A rate limit pauses the review without switching models.

---

# Five terms need negotiation

![bg right:62% contain](overview.png)

The sample has five deviations and two unresolved rules. The damages exclusion falls outside the playbook. The screenshot shows deterministic demo mode.

---

# Two decisions share one clause

![bg right:58% contain](review.png)

The reviewer can change termination notice from 7 to 30 days while leaving the 10-day renewal term open for negotiation.

Only accepted edits enter the working draft.

---

# What the live test caught

Five requests returned HTTP 200. A 59-second wait kept the review within its rolling budget.

All five drafts failed the reference or passage check. The workbench withheld them.

We bound each draft to its source reference and removed a redundant field. All five passed with mocked responses. Live confirmation remains open.

---

# When the reviewer needs counsel

Three months fits a 12-month ceiling. The sample guidance describes a floor instead. The workbench withholds the edit until counsel confirms the policy.

Net 15 is clear enough to suggest Net 30 and still requires escalation.

The reviewer leaves with a draft and a decision history. Contract approval stays with people.
