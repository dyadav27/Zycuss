---
marp: true
paginate: true
---

# Contract Intelligence & Redlining Workbench

Procurement managers need to know which vendor terms to negotiate and which questions need counsel.

The workbench links each proposed edit to a contract passage and a playbook rule. Reviewers decide what enters the draft.

---

# How a clause becomes a suggestion

The parser splits the agreement into sections. GroqCloud selects evidence and the application retrieves the relevant rules.

GPT-OSS-120B assesses each clause and drafts changes. GPT-OSS-20B can take over after a rate limit.

Python verifies evidence and wording. The workbench explains confidence and routes open questions to reviewers.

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

# Why the first live drafts failed

A validator rejected valid changes when the model used a different hyphen. Another proposal added “no extra conditions” to the renewal right.

We normalised punctuation and kept the scope check. The extra condition still fails.

In the live browser test, four drafts passed immediately. One targeted retry produced the fifth.

---

# When the reviewer needs counsel

Three months fits a 12-month ceiling. The sample guidance describes a floor instead. The workbench withholds the edit until counsel confirms the policy.

Net 15 is clear enough to suggest Net 30 and still requires escalation.

The reviewer leaves with a draft and a decision history. Contract approval stays with people.
