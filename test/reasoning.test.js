const test = require("node:test"),
  a = require("node:assert/strict");
const { review } = require("../src/review"),
  { session } = require("../src/groq");
const sample = require("node:fs").readFileSync("data/sample.txt", "utf8");
test("confidence, coverage and escalation", async () => {
  const r = await review(sample);
  const find = (id) => r.findings.find((f) => f.id === id);
  a.equal(find("payment").confidence, "High");
  a.equal(find("renewal").confidence, "Medium");
  a.equal(find("cap").confidence, "Low");
  a.equal(find("cap").coverage, "Policy interpretation conflict");
  a.ok(find("law").escalate && find("damages").escalate);
  a.ok(!find("data").quote.includes("may use"));
  const missing = await review("1. General terms only.");
  a.ok(missing.findings.every((f) => !f.evaluated && !f.found));
});
test("Groq calls receive no prewritten verdict or edit and can recommend Net 45", async () => {
  const original = "1. Payment is Net 15.";
  const stages = [];
  const model = session(async (job) => {
    stages.push(job.stage);
    a.ok(!("expected" in job));
    a.ok(!JSON.stringify(job.input).includes("Net 45"));
    const rows =
      job.stage === "extraction"
        ? Object.fromEntries(
            job.ids.map((id) => [
              id,
              { quote: id === "payment" ? original : "" },
            ]),
          )
        : job.stage === "analysis"
          ? {
              payment: {
                status: "Deviation",
                quote: original,
                confidence: "Medium",
                human: "yes",
                propose: "yes",
                why: "Short term",
                risk: "Moderate",
                basis: "Check context",
              },
            }
          : {
              payment: {
                quote: original,
                edit: "1. Payment is Net 45.",
                resolution: "Extends term",
              },
            };
    return { rows, model: "mock", format: "json_schema" };
  });
  const report = await review(original, model);
  a.deepEqual(stages, ["extraction", "analysis", "redlines"]);
  const payment = report.findings.find((f) => f.id === "payment");
  a.match(payment.edit, /45/);
  a.equal(payment.confidence, "Medium");
  a.ok(payment.escalate);
});
