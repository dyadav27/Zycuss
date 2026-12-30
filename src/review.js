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
  const low = ["Missing", "Ambiguous", "Policy gap"].includes(f.status);
  f.confidence = low ? "Low" : f.partial ? "Medium" : "High";
  f.basis = low
    ? "Missing context, conflicting evidence or no applicable rule."
    : f.partial
      ? "Matched text and rule. Scope or additional rights require interpretation."
      : "Unique text match and explicit rule verified.";
  f.escalate =
    low ||
    (f.status === "Deviation" &&
      ["payment", "data", "indemnity"].includes(f.id));
  f.priority =
    f.status === "Compliant" || !f.policy
      ? "Informational"
      : f.status === "Missing"
        ? "Moderate"
        : f.risk === "High"
          ? "Critical"
          : "Important";
  f.rationale = {
    Critical: "Material rights or exposure require counsel.",
    Important: f.escalate
      ? "Short payment terms require escalation."
      : "Negotiate the timing before signature.",
    Moderate: "Check for omissions before negotiating.",
    Informational: "No confirmed rule breach.",
  }[f.priority];
  return f;
}
async function review(text, model) {
  const clauses = sections(text),
    ids = Object.keys(topics);
  const names = Object.fromEntries(ids.map((id) => [id, topics[id][0]]));
  const extracted = model
    ? check(
        await model(
          "Locate each topic. Copy a short exact quote from a single section or return empty string if absent.",
          { clauses, names },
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
      ref: all.map((c) => c.ref).join(", ") || "—",
      ...assess(id, original, policy),
    };
    if (
      all.length > 1 ||
      (model && ((q && aiHits.length !== 1) || (!q && hits.length)))
    )
      hold(
        f,
        "Multiple matches or extraction disagreement. Verify the source.",
      );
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
  for (const f of findings) {
    if (!validate(text, f)) hold(f, "Evidence or draft validation failed.");
    route(f);
  }
  return {
    mode: model?.trace
      ? "GroqCloud · " +
        [...new Set(model.trace.map((t) => t.model))].join(" + ")
      : model
        ? "OpenAI + policy checks"
        : "Deterministic demo",
    stages: model?.trace,
    clauses,
    findings,
    unmapped: clauses.filter(
      (c) => !findings.some((f) => f.original.includes(c.text)),
    ),
  };
}
function hold(f, why) {
  Object.assign(f, { status: "Ambiguous", quote: "", edit: "", why });
}
module.exports = { review, validate, ask };
