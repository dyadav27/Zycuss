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
      { timeout: 300000, windowsHide: true },
      (err, stdout) => {
        try {
          if (err) throw Error(err.killed ? "timeout" : "worker");
          const data = JSON.parse(stdout);
          if (data.error)
            throw Object.assign(Error(data.error), {
              requests: data.requests,
              retryAfter: data.retryAfter,
            });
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
function session(invoke = call) {
  const trace = [];
  const { assess } = require("./policy");
  async function stage(name, task, input, ids, fields, retry = false) {
    try {
      const {
        rows,
        model,
        format,
        fallback,
        requests,
        sources = {},
      } = await invoke({
        stage: name,
        allowFallback: true,
        task,
        input,
        ids,
        fields,
        retry,
      });
      const passed = Object.values(rows).filter(
        (row) => row && !row.issue && (name !== "extraction" || row.quote),
      ).length;
      trace.push({
        stage: name,
        state: Object.values(sources).includes("Deterministic")
          ? "Local fallback"
          : "Completed",
        sources,
        model,
        format,
        fallback,
        passed,
        requests,
        total: ids.length,
      });
      for (const [id, row] of Object.entries(rows))
        if (row) row.provider = sources[id] || "GroqCloud";
      return rows;
    } catch (e) {
      trace.push({
        stage: name,
        state: "Failed",
        model: e.requests?.at(-1)?.model || configured(),
        requests: e.requests,
        error: e.message,
      });
      throw e;
    }
  }
  const extract = async (task, input, ids) => {
    const shortlist = require("./retrieval").candidates(input, ids);
    const selected = ids.filter((k) => shortlist.options[k].length);
    const result = selected.length
      ? await stage(
          "extraction",
          "Select the single section ref containing each named topic or empty string if absent. Use the same ref for topics sharing a clause. Termination means convenience only.",
          shortlist,
          selected,
          ["ref"],
        )
      : {};
    return Object.fromEntries(
      ids.map((k) => {
        const snippet = result[k]?.quote;
        const ref =
          (result[k]?.local ? shortlist.options[k][0] : result[k]?.ref) ||
          shortlist.clauses.find((c) => c.text === snippet)?.ref;
        const full = input.clauses.find((c) => c.ref === ref);
        return [
          k,
          {
            quote: full && shortlist.options[k].includes(ref) ? full.text : "",
          },
        ];
      }),
    );
  };
  extract.trace = trace;
  extract.analyse = async (findings, hold) => {
    for (const f of findings) if (f.original.length > 2200) f.partial = true;
    const active = findings.filter((f) => f.original && !f.blocked);
    if (!active.length) return;
    const map = (list, fn) =>
      Object.fromEntries(list.map((f) => [f.id, fn(f)]));
    const input = map(active, (f) => ({
      ref: f.ref,
      original: f.original,
      passages: (f.original.length > 2200
        ? require("./retrieval").rank(
            [{ ref: f.ref, text: f.original }],
            f.id,
          )[0]?.text || ""
        : f.original
      )
        .split(/(?<=\.)\s+|(?=, and Vendor may use)/)
        .filter((s) => s.length >= 4),
      topic: f.title,
      policy: f.policy,
      context: "",
    }));
    const analyse = (ids, retry = false) => stage(
      "analysis",
      "Independently assess each topic against only its supplied policy. Null policy means no rule. Copy ref and return passage as the zero-based numeric string (0, 1, ...) of the decisive passage, never the text. Explain why, business impact, confidence basis and negotiation step concisely. Use numbers only from this topic's passages and rule. Compare invoice deadlines to the payment minimum, independently of late interest. For timing select the passage containing the actual period. human=yes means route to a reviewer. propose=yes means a concrete draft is possible for a confirmed Deviation, including when human review is required. Otherwise propose=no. Assess risk separately. Do not infer penalties from silence, invent a forum, or extend ownership rules to reuse or derivative rights. Distinguish uncertainty from explicit deviations. A conflict between authorities requires clarification.",
      input,
      ids,
      [
        "ref",
        "status",
        "passage",
        "why",
        "impact",
        "confidence",
        "basis",
        "risk",
        "negotiate",
        "human",
        "propose",
      ],
      retry,
    );
    const rows = await analyse(Object.keys(input));
    const invalid = Object.keys(input).filter(id =>
      rows[id]?.issue && !["cap","law"].includes(id)
    );
    if (invalid.length) {
      const corrections = await analyse(invalid, true);
      for (const id of invalid)
        if (corrections[id] && !corrections[id].local)
          rows[id] = corrections[id];
    }
    for (const f of active) {
      const v = rows[f.id];
      f.analysisProvider = v?.provider;
      if (v?.local) {
        Object.assign(f, assess(f.id, f.original, f.policy), {
          live: false,
          editProvider: "Deterministic",
        });
        continue;
      }
      if (!v || v.issue) {
        hold(f, v?.issue || "Assessment could not be verified.");
        continue;
      }
      Object.assign(f, {
        status: v.status,
        why: v.why,
        quote: v.quote,
        evidence: v.quote,
        impact: v.impact,
        modelConfidence: v.confidence,
        modelBasis: v.basis,
        risk: v.risk,
        negotiate: v.negotiate,
        needsHuman: v.human === "yes",
        propose: v.propose === "yes",
        evaluated: true,
        context: v.context || "",
      });
    }
    const confirmed = active.filter(
      (f) =>
        !f.partial &&
        f.status === "Deviation" &&
        f.propose &&
        f.modelConfidence !== "Low",
    );
    if (!confirmed.length) return;
    const draft = (list, retry = false) =>
      stage(
        "redlines",
        (retry
          ? "The previous edit failed scope validation. Use minimal changes. For data begin with All data processed and state whose property it remains. For indemnity use the original sentence with reciprocal party names. For renewal use a separate cancellation sentence with no qualifiers. "
          : "") +
          "Write a specific replacement edit and a short explanation. Copy ref exactly. Edit the text in target. For payment, termination or renewal copy that sentence changing only the relevant number to the policy minimum. For liability cap, preserve the clause and change only a fees-based lookback period above 12 months to 12 months; never increase a cap period. If renewal cancellation protection is absent append one short sentence expressly allowing cancellation without penalty. Use active voice for the cancellation right, identify either party and cancel the renewal, end the safeguard with the words without penalty. Preserve final sentence periods and ASCII punctuation. For data write one standalone sentence addressing ownership of all data processed under this Agreement by Zycus or its customer where applicable. Omit insights, derivative works and reuse because the application preserves their original wording separately. For indemnity write exactly ONE sentence starting with Each party. Preserve defend, hold harmless, claims, damages, liabilities, expenses and limit scope to the indemnifying party’s use of the services. Keep wording close to source. No additional sentences, obligations, conditions, review notes or commentary to the edit.",
        map(list, (f) => {
          const target =
            f.id === "indemnity"
              ? f.original.slice(f.original.search(/Customer shall indemnify/i))
              : f.evidence;
          return {
            ...input[f.id],
            evidence: f.evidence,
            reason: f.why,
            target,
          };
        }),
        list.map((f) => f.id),
        ["ref", "edit", "resolution"],
        retry,
      );
    const edits = await draft(confirmed);
    const pending = confirmed.filter((f) => !edits[f.id] || edits[f.id].issue);
    if (pending.length) {
      try {
        Object.assign(edits, await draft(pending, true));
      } catch (e) {
        if (["rate", "budget"].includes(e.message)) throw e;
        for (const f of pending)
          edits[f.id] = { issue: "Draft retry failed. Review manually." };
      }
      trace.at(-1).retry = true;
    }
    for (const f of confirmed) {
      const v = edits[f.id];
      f.editProvider = v?.provider;
      if (v?.local) {
        const local = assess(f.id, f.original, f.policy);
        if (
          !pending.includes(f) &&
          local.status === "Deviation" &&
          local.edit &&
          local.quote.includes(f.evidence)
        ) {
          Object.assign(f, {
            quote: local.quote,
            edit: local.edit,
            live: false,
          });
        } else
          f.draftIssue =
            "AI unavailable or validation failed. Verify wording manually.";
        continue;
      }
      if (!v || v.issue) {
        f.draftIssue = v?.issue || "Replacement could not be verified.";
        continue;
      }
      Object.assign(f, {
        quote: v.quote,
        edit: v.edit,
        resolution: v.resolution,
        verified: true,
      });
    }
  };
  return extract;
}
module.exports = { call, configured, session, python };
