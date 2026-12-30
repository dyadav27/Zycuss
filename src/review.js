const { sections } = require("./parser");
const { topics, retrieve, locate, assess } = require("./policy");
const { ask, check } = require("./model");
function validate(text, f) {
  if (
    f.policy !== retrieve(f.id) ||
    (f.original && !text.includes(f.original)) ||
    (f.quote && !f.original.includes(f.quote))
  )
    return false;
  if (f.live)
    return (
      !f.edit ||
      (f.verified &&
        f.status === "Deviation" &&
        !!f.quote &&
        f.edit !== f.quote &&
        f.quote.includes(f.evidence))
    );
  if (f.status === "Deviation") {
    if (
      !f.quote ||
      !f.edit ||
      f.edit === f.quote ||
      f.edit !== assess(f.id, f.original, f.policy).edit
    )
      return false;
    if (
      ["renewal", "termination", "payment"].includes(f.id) &&
      !/\b30\b/.test(f.edit)
    )
      return false;
  }
  return true;
}
function route(f) {
  f.found = !!f.original;
  f.evaluated = !!(f.policy && f.found && (f.live ? f.evaluated : !f.blocked));
  if (f.found && f.id === "cap") {
    const n = f.original.match(/(\d+)\)?\s+months?/i)?.[1];
    const max = Number(f.policy.rule.match(/\d+/)[0]);
    hold(
      f,
      (n
        ? n +
          " months is " +
          (Number(n) <= max ? "within" : "above") +
          " the " +
          max +
          "-month ceiling. "
        : "") +
        "Track B guidance treats the ceiling as a floor. Clarify the intended policy before changing the cap.",
    );
    f.conflict = true;
  }
  if (f.found && f.id === "law" && /headquarters/i.test(f.original))
    hold(
      f,
      "Vendor headquarters sets the forum. Confirm the actual jurisdiction and neutrality with counsel.",
    );
  if (f.id === "damages" && /consequential damages/i.test(f.original)) {
    f.status = "Policy gap";
    f.edit = "";
    f.risk = "High";
    f.why =
      "The exclusion may limit recovery. No rule in the playbook covers consequential damages. Ask counsel to assess the allocation.";
  }
  if (f.id === "data" && f.status === "Deviation")
    f.context =
      "The ownership rule covers processed data. Review derivative works, insights and vendor reuse separately.";
  if (
    f.id === "renewal" &&
    f.found &&
    !/without penalty|penalty-free/i.test(f.original)
  )
    f.context =
      "Penalty-free cancellation is unconfirmed. A safeguard would clarify this right. No penalty is inferred.";
  if (f.id === "cap" || f.id === "law") f.risk = "High";
  const low =
    ["Missing", "Ambiguous", "Policy gap", "Insufficient evidence"].includes(
      f.status,
    ) ||
    f.modelConfidence === "Low" ||
    !!f.draftIssue;
  const partial =
    f.partial ||
    f.context ||
    ["data", "indemnity"].includes(f.id) ||
    f.modelConfidence === "Medium";
  f.confidence = low ? "Low" : partial ? "Medium" : "High";
  const detail = f.draftIssue || f.context || f.why;
  f.basis = [
    f.modelConfidence
      ? (f.analysisProvider || "AI") +
        " rated " +
        f.modelConfidence +
        ". " +
        f.modelBasis
      : "",
    low
      ? detail
      : "Verified " +
        f.ref +
        " against " +
        f.policy.source +
        ". " +
        (partial
          ? f.context || "The obligation scope needs interpretation."
          : f.why),
    f.verified ? "The replacement passed scope checks." : "",
  ]
    .filter(Boolean)
    .join(" ");
  f.escalate = !!(
    low ||
    f.needsHuman ||
    (f.status === "Deviation" &&
      (!f.edit || ["payment", "data", "indemnity"].includes(f.id)))
  );
  f.priority =
    f.status === "Missing"
      ? "Moderate"
      : f.status === "Compliant" && !f.escalate
        ? "Informational"
        : f.risk === "High" && (f.escalate || f.status === "Deviation")
          ? "Critical"
          : f.status === "Deviation" || f.risk === "High"
            ? "Important"
            : "Moderate";
  f.rationale =
    f.status === "Missing"
      ? "Check for alternate wording."
      : f.priority === "Informational"
        ? "No evidenced breach."
        : f.id === "payment" && f.status === "Deviation"
          ? "Short payment terms require escalation under the playbook."
          : (f.escalate ? "Counsel should review " : "Negotiate ") +
            f.title.toLowerCase() +
            ". " +
            (f.impact || f.policy?.impact || f.why);
  f.coverage = f.conflict
    ? "Policy interpretation conflict"
    : !f.found
      ? "Clause missing"
      : f.status;
  return f;
}
async function review(text, model, pages = []) {
  const clauses = sections(text, pages),
    ids = Object.keys(topics);
  const names = Object.fromEntries(ids.map((id) => [id, topics[id][0]]));
  const extracted = model
    ? check(
        await model(
          "Locate each topic. Copy a short exact quote from a single section or return empty string if absent.",
          {
            clauses: clauses
              .filter((c) => !c.pages.some((p) => p.uncertain))
              .map(({ text, ref }) => ({ text, ref })),
            names,
          },
          ids,
          ["quote"],
        ),
        ids,
        ["quote"],
      )
    : null;
  const findings = [];
  for (const id of ids) {
    const [title, , risk] = topics[id],
      policy = retrieve(id),
      hits = locate(clauses, id);
    const q = extracted?.[id].quote;
    const aiHits = q ? clauses.filter((c) => c.text.includes(q)) : [];
    const all = [...new Set([...hits, ...aiHits])];
    if (!policy && !all.length) continue;
    const original = all.map((c) => c.text).join("\n\n");
    const f = {
      id,
      title,
      risk,
      policy,
      original,
      sourceMatches: all.map((c) => ({
        ref: c.ref,
        text: c.text,
        pages: c.pages.map((p) => p.page),
      })),
      ref: all.map((c) => c.ref).join(", ") || "—",
      ...(q ? { sourceQuote: q } : {}),
      ...(model?.analyse
        ? {
            live: true,
            status: original ? "Insufficient evidence" : "Missing",
            why: original ? "Evidence pending" : "No matching section located.",
            quote: "",
            edit: "",
          }
        : assess(id, original, policy)),
    };
    if (
      all.length > 1 ||
      (model && ((q && aiHits.length !== 1) || (!q && hits.length)))
    )
      hold(
        f,
        "Multiple matches or extraction disagreement. Verify the source.",
      );
    f.pages = all.flatMap((c) => c.pages);
    if (f.pages.some((p) => p.uncertain)) {
      f.ocrHold = true;
      hold(
        f,
        "Verify uncertain OCR evidence against the original page before making any changes.",
      );
    }
    findings.push(f);
  }
  if (model?.analyse) {
    await model.analyse(findings, hold);
  } else if (model) {
    const active = findings.filter(
      (f) => f.policy && f.original && f.status !== "Ambiguous",
    );
    if (active.length) {
      const keys = active.map((f) => f.id),
        fields = ["status", "quote", "edit"];
      const verdict = check(
        await model(
          "Independently compare original to policy. Return status Deviation, Compliant or Ambiguous. Copy the exact decisive quote. For deviations return the supplied candidate edit unchanged only if it resolves the rule without unsupported claims. Otherwise leave edit empty. Treat absent penalty language as unknown.",
          active.map(({ id, original, policy, edit }) => ({
            id,
            original,
            policy,
            edit,
          })),
          keys,
          fields,
        ),
        keys,
        fields,
      );
      for (const f of active) {
        const a = verdict[f.id];
        if (
          a.status !== f.status ||
          a.edit !== f.edit ||
          !a.quote.trim() ||
          !f.quote.includes(a.quote)
        )
          hold(f, "Model and policy checks disagree. Redline withheld.");
      }
    }
  }
  const targets = findings.filter(f => f.edit && f.quote).map(f => {
    const start = text.indexOf(f.quote);
    return { f, start, end: start + f.quote.length };
  });
  for (const target of targets) {
    const { f, start, end } = target;
    if (start !== text.lastIndexOf(f.quote) ||
        targets.some(t => t !== target && start < t.end && t.start < end))
      hold(f, "Repeated or overlapping target. Verify the source manually.");
  }
  for (const f of findings) {
    if (!validate(text, f)) hold(f, "Evidence or draft validation failed.");
    route(f);
    if (f.ocrHold) {
      f.evaluated = false;
      f.edit = "";
      f.confidence = "Low";
      f.escalate = true;
      f.basis =
        "Low-confidence extraction. Check page " +
        f.pages
          .filter((p) => p.uncertain)
          .map((p) => p.page)
          .join(", ") +
        " against the original.";
    }
  }
  return {
    mode: model?.trace
      ? modeLabel(model.trace)
      : model
        ? "OpenAI + policy checks"
        : "Deterministic demo",
    localFallback: !!model?.trace?.some((t) => t.state === "Local fallback"),
    stages: model?.trace,
    pages,
    clauses,
    findings,
    unmapped: clauses.filter(
      (c) => !findings.some((f) => f.original.includes(c.text)),
    ),
  };
}
function modeLabel(trace) {
  const used = new Set();
  for (const t of trace) {
    for (const request of t.requests || [])
      if (request.success) used.add(request.provider + " · " + request.model);
    if (t.state === "Local fallback") used.add("Deterministic fallback");
  }
  return (
    [...used].join(" / ") ||
    (trace.length
      ? "AI results withheld"
      : "No AI calls · insufficient evidence")
  );
}
function hold(f, why) {
  // Keep the model's exact source quote for reviewer visibility, but never
  // restore an edit after a safety hold.
  if (!f.sourceQuote && f.quote) f.sourceQuote = f.quote;
  Object.assign(f, {
    blocked: true,
    status: "Ambiguous",
    quote: "",
    edit: "",
    why,
  });
}
module.exports = { review, validate, ask };
