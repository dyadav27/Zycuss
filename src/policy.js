const rules = require("../data/rules.json");
const topics = {
  data: [
    "Data ownership",
    /data ownership|data.{0,120}(?:own|property|belong)/is,
    "High",
  ],
  indemnity: ["Indemnification", /indemn/i, "High"],
  cap: ["Liability cap", /liability|fees.{0,50}preceding/i, "High"],
  law: ["Governing law", /governed by|governing law|jurisdiction/i, "High"],
  payment: ["Payment terms", /pay(?:ment|able|\s)|net\s*\d/i, "Moderate"],
  termination: [
    "Termination for convenience",
    /terminat\w*.{0,50}convenience/is,
    "Moderate",
  ],
  renewal: ["Auto-renewal", /renew/i, "Moderate"],
  damages: ["Consequential damages", /consequential damages/i, "Unknown"],
};
function retrieve(id) {
  return rules[id] ?? null;
}
function locate(parts, id) {
  return parts.filter((c) => topics[id][1].test(c.text));
}
const drafts = {
  data: "All data processed under this Agreement remains the property of Zycus or its customer, where applicable.",
  indemnity:
    "Each party shall indemnify, defend, and hold harmless the other party from and against claims, damages, liabilities, and expenses arising out of the indemnifying party's use of the services.",
};
function assess(id, s, policy) {
  const result = (status, why, quote = "", edit = "", partial = false) => ({
    status,
    why,
    quote,
    edit,
    partial,
  });
  const unclear = (why) => result("Ambiguous", why);
  if (!s)
    return result(
      "Missing",
      "No matching provision located. Check the source for alternate wording.",
    );
  if (!policy)
    return result(
      "Policy gap",
      "No rule covers this exclusion. Check whether the allocation is acceptable.",
      s.match(/[^.]*consequential damages[^.]*/i)?.[0].trim(),
    );
  if (id === "cap") {
    const matches = [...s.matchAll(/\\b(?:fees|payments)[^.]{0,100}?\\b(?:(?:[a-z-]+\\s*)?\\(\\s*(\\d+)\\s*\\)|(\\d+))\\s+months?\\b/gi)];
    if (matches.length !== 1) return unclear("Could not isolate one unambiguous fees-based liability-cap period. Confirm the cap wording.");
    const m = matches[0];
    const months = Number(m[1] || m[2]);
    const group = m[1] ? 1 : 2;
    const start = m.index + m[0].lastIndexOf(m[group]);
    const q = s.trim();
    if (months <= 12) return result("Compliant", months + " months is within the 12-month ceiling.", q);
    const edit = q.slice(0, start) + "12" + q.slice(start + String(months).length);
    return result("Deviation", months + " months exceeds the 12-month ceiling.", q, edit);
  }
  if (id === "law")
    return unclear(
      /headquarters/i.test(s)
        ? "Vendor headquarters determines the forum. Confirm the actual jurisdiction and neutrality with counsel."
        : "Counsel must confirm neutrality or favorability. No approved list supplied.",
    );
  if (id in drafts) {
    const match =
      id === "data"
        ? s.match(/All data[^.]*?owned by Vendor[^.]*\./i)
        : s.match(
            /Customer shall indemnify[^.]*\.\s*Vendor shall have no indemnification obligations[^.]*\./i,
          );
    if (
      match &&
      id === "data" &&
      match[0].includes(", and Vendor may use") &&
      /insights, and derivative works/i.test(match[0])
    )
      return result(
        "Deviation",
        "Vendor takes title to data. Preserve existing treatment of derivative works and reuse for separate review.",
        match[0].split(", and Vendor may use")[0],
        drafts.data.slice(0, -1) +
          ", while insights and derivative works generated through Vendor's platform in connection with the services remain owned by Vendor",
        true,
      );
    if (match)
      return result(
        "Deviation",
        id === "data"
          ? "Vendor takes title. Restore customer ownership. Negotiate derivative works and reuse rights separately."
          : "Only Customer owes indemnity. Make the duty reciprocal and review the scope of covered claims.",
        match[0],
        drafts[id],
        true,
      );
    if (
      (id === "indemnity" &&
        /each party shall indemnify the other/i.test(s) &&
        !/\b(no|except|unless)\b/i.test(s)) ||
      (id === "data" && s.includes(drafts.data))
    )
      return result("Compliant", "Express language matches the rule.", s);
    return unclear("Confirm the parties, scope and exceptions.");
  }
  const pattern = {
    payment: /(?:within\s+(\d+)\s+days|net\s*(\d+))/gi,
    termination:
      /terminat\w*\s+for convenience\s+(?:upon|with)\s+(\d+)\s+days?['’]?\s+written notice/gi,
    renewal:
      /(?:non-renewal|renewal notice|notice)[^.]{0,35}?(\d+)\s+days?(?=\s+(?:prior|before))/gi,
  }[id];
  const matches = [...s.matchAll(pattern)];
  if (
    matches.length !== 1 ||
    /\b(?:except|unless otherwise|business days|notwithstanding)\b/i.test(s)
  )
    return unclear(
      "Cannot isolate a single unconditional notice or payment period.",
    );
  const m = matches[0],
    n = Number(m[1] || m[2]),
    min = Number(policy.rule.match(/\d+/)[0]);
  const start = s.lastIndexOf(".", m.index) + 1,
    end = s.indexOf(".", m.index);
  const q = s.slice(start, end < 0 ? undefined : end + 1).trim();
  const gap = id === "renewal" && !/without penalty|penalty-free/i.test(s);
  const reason =
    n +
    " days " +
    (n < min ? "falls below" : "meets") +
    " the " +
    min +
    "-day minimum." +
    (gap ? " Penalty-free cancellation is unconfirmed." : "");
  if (n >= min) return result(gap ? "Ambiguous" : "Compliant", reason, q);
  return result(
    "Deviation",
    reason,
    q,
    q.replace(m[0], m[0].replace(String(n), String(min))) +
      (gap ? " Either party may cancel the renewal without penalty." : ""),
    gap,
  );
}
module.exports = { topics, retrieve, locate, assess, drafts };
