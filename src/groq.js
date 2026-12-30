const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const local =
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python";
const python =
  process.env.PYTHON_BIN ||
  (fs.existsSync(local) ? path.resolve(local) : "python3");
const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
const configured = () =>
  models.includes(process.env.GROQ_MODEL || models[0])
    ? process.env.GROQ_MODEL || models[0]
    : "Invalid model";
function call(job) {
  return new Promise((resolve, reject) => {
    const proc = execFile(
      python,
      ["-X", "utf8", path.join(__dirname, "provider.py")],
      { timeout: 105000, windowsHide: true },
      (err, stdout) => {
        try {
          if (err) throw Error(err.killed ? "timeout" : "worker");
          const data = JSON.parse(stdout);
          if (data.error) throw Error(data.error);
          resolve(data);
        } catch (e) {
          reject(e);
        }
      },
    );
    proc.stdin.on("error", () => {});
    proc.stdin.end(JSON.stringify(job));
  });
}
function session() {
  const trace = [];
  async function stage(name, task, input, ids, fields, expected = {}) {
    const { rows, model, format, fallback } = await call({
      stage: name,
      task,
      input,
      ids,
      fields,
      expected,
    });
    trace.push({
      stage: name,
      model,
      format,
      fallback,
      validated: Object.values(rows).filter(Boolean).length,
    });
    return rows;
  }
  const extract = async (task, input, ids) =>
    stage(
      "extraction",
      "Select the single section ref containing each named topic or empty string if absent. Use the same ref for topics sharing a clause. Termination means convenience only.",
      input,
      ids,
      ["ref"],
    );
  extract.trace = trace;
  extract.analyse = async (findings, hold) => {
    const candidates = findings.filter((f) => f.policy && f.original);
    if (!candidates.length) return;
    const map = (fs, fn) => Object.fromEntries(fs.map((f) => [f.id, fn(f)]));
    const expected = map(candidates, (f) => ({
      status: f.status,
      quote: f.quote,
      edit: f.edit,
    }));
    const verdict = await stage(
      "analysis",
      "Compare each original only to its supplied rule. Return status Deviation, Compliant or Ambiguous, an exact contiguous quote of 5 to 10 words copied from evidence (no ellipses, no changes, no paraphrase), and confidence High, Medium or Low based on evidence specificity. Conflicting cap direction and unnamed venue require Ambiguous and Low. A short renewal period alone is a Deviation, even if penalty terms are unknown. Do not infer a penalty.",
      map(candidates, (f) => ({
        original: f.original,
        evidence: f.quote || f.original,
        rule: f.policy.rule,
        context:
          f.id === "cap"
            ? "Policy conflict: separate guidance describes a floor."
            : "",
      })),
      Object.keys(expected),
      ["status", "quote", "confidence"],
      expected,
    );
    for (const f of candidates) {
      const v = verdict[f.id];
      if (f.status === "Ambiguous") continue;
      if (!v || v.confidence === "Low")
        hold(
          f,
          "Groq could not corroborate the finding with sufficient source evidence. Verify manually.",
        );
      else {
        f.modelEvidence = v.quote;
        if (v.confidence === "Medium") f.partial = true;
      }
    }
    const confirmed = candidates.filter((f) => f.status === "Deviation");
    if (!confirmed.length) return;
    const edits = await stage(
      "redlines",
      "Draft complete replacement text for each quote under the supplied rule. Preserve punctuation and all unrelated words exactly. For timing change only the offending number to the minimum. For renewal if cancellation is unclear append exactly: Either party may cancel the renewal without penalty. For data and indemnity select the exact approved wording supplied if supported, otherwise return empty. For data use the rule after the colon as a sentence, replace the agreement with this Agreement, capitalise All, remove parentheses and use a comma before where applicable. For indemnity start Each party shall, change Vendor to the other party, use claims instead of any and all claims, attribute use to the indemnifying party's use of the services and remove the second sentence. No commentary.",
      map(confirmed, (f) => ({
        quote: f.quote,
        rule: f.policy.rule,
        approved: ["data", "indemnity"].includes(f.id) ? f.edit : undefined,
      })),
      confirmed.map((f) => f.id),
      ["edit"],
      expected,
    );
    for (const f of confirmed) {
      if (!edits[f.id])
        hold(
          f,
          "Generated wording failed the approved language check. Review the clause manually.",
        );
      else f.edit = edits[f.id].edit;
    }
  };
  return extract;
}
module.exports = { call, configured, session };
