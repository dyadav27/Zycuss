const test = require("node:test"),
  a = require("node:assert/strict");
const { review } = require("../src/review"),
  { session } = require("../src/groq");
const { sections } = require("../src/parser"),
  { topics } = require("../src/policy");
const { candidates } = require("../src/retrieval");
const sample = require("fs").readFileSync("data/sample.txt", "utf8");
test("Northwind recall for all seven rules and damages", () => {
  const shortlist = candidates(
    { clauses: sections(sample) },
    Object.keys(topics),
  );
  a.equal(shortlist.clauses.length, 6);
  for (const [id, ref] of Object.entries({
    cap: 3,
    law: 6,
    damages: 3,
    indemnity: 4,
    data: 5,
    payment: 2,
    renewal: 1,
    termination: 1,
  }))
    a.ok(shortlist.options[id].includes("§" + ref));
});
test("large source and unrelated sections stay out of extraction", async () => {
  const full = sample + "\n9. Miscellaneous. " + "unrelated ".repeat(4000);
  const model = session(async (job) => {
    a.equal(job.stage, "extraction");
    a.ok(!JSON.stringify(job.input).includes("unrelated"));
    a.ok(JSON.stringify(job.input).length < 4000);
    throw Error("rate");
  });
  await a.rejects(review(full, model), /rate/);
  a.equal(model.trace[0].state, "Failed");
});
test("HTTP differentiates application limit, provider 429 and concurrent review", async (t) => {
  process.env.GROQ_API_KEY = "mock-key";
  process.env.APP_REVIEWS_PER_MINUTE = "3";
  const groq = require("../src/groq");
  let fail, started;
  const ready = new Promise((r) => (started = r));
  t.mock.method(
    groq,
    "session",
    () => async () =>
      new Promise((_, reject) => {
        fail = reject;
        started();
      }),
  );
  const server = require("../server");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const post = async () => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/review",
      { method: "POST", headers: { "X-Document": "sample.txt" }, body: sample },
    );
    return [res.status, (await res.json()).code];
  };
  const first = post();
  await ready;
  a.deepEqual(await post(), [409, "REVIEW_BUSY"]);
  fail(Object.assign(Error("rate"), { retryAfter: 60 }));
  a.deepEqual(await first, [429, "GROQ_RATE_LIMIT"]);
  const again = new Promise((resolve) => (started = resolve));
  const next = post();
  await again;
  fail(Error("unavailable"));
  a.deepEqual(await next, [503, "PROVIDER_FAILURE"]);
  a.deepEqual(await post(), [429, "APP_RATE_LIMIT"]);
});
