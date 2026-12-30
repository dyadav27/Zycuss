const test = require("node:test"),
  a = require("node:assert/strict"),
  { access } = require("../src/access");
function request(extra = {}) {
  return {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { host: "localhost", "x-document": "sample.txt", ...extra },
  };
}
test("public reviews work without credentials and reject foreign origins", () => {
  for (const env of [{ RENDER: "true" }, { NODE_ENV: "production" }]) {
    const gate = access(env);
    a.equal(gate.check(request()), 0);
    a.equal(gate.check(request({origin:"https://localhost"})), 0);
    a.equal(gate.check(request({origin:"https://other.example"})), 403);
    a.equal(gate.check(request({"sec-fetch-site":"cross-site"})), 403);
    a.equal(gate.check(request({"x-document":"..%2Fsample.txt"})), 400);
  }
});
test("reject malformed and oversized uploads", () => {
  const gate = access({});
  a.equal(gate.check(request({ "x-document": "%zz" })), 400);
  a.equal(gate.check(request({ "content-length": "3000001" })), 413);
});
test("six reviews per minute per peer", () => {
  const gate = access({});
  for (let i = 0; i < 6; i++) a.equal(gate.check(request(), 0), 0);
  a.equal(gate.check(request(), 1), 429);
  a.equal(gate.check(request(), 60001), 0);
});
test("HTTP invalid upload and missing key", async (t) => {
  const server = require("../server");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const post = (body) =>
    fetch("http://127.0.0.1:" + server.address().port + "/review", {
      method: "POST",
      headers: { "X-Document": "sample.txt" },
      body,
    });
  const root = "http://127.0.0.1:" + server.address().port;
  const mode = await fetch(root + "/mode");
  a.equal(mode.status, 200);
  a.ok(!("access" in await mode.json()));
  const review = await fetch(root + "/review", {
    method:"POST", headers:{"X-Mode":"demo","X-Document":"test.txt"},
    body:require("node:fs").readFileSync("data/sample.txt")
  });
  a.equal(review.status,200);
  a.equal((await review.json()).findings.filter(f=>f.edit).length,5);
  a.equal((await post("bad")).status, 422);
  if (!process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY)
    a.equal(
      (await post("Payment terms are net 15 days from receipt.")).status,
      401,
    );
});
