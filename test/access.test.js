const test = require("node:test"),
  a = require("node:assert/strict"),
  { access } = require("../src/access");
function request(extra = {}) {
  return {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { host: "localhost", "x-document": "sample.txt", ...extra },
  };
}
test("public access fails closed", () => {
  const token = "a".repeat(24);
  a.equal(access({ RENDER: "true" }).check(request()), 503);
  const gate = access({ NODE_ENV: "production", DEMO_ACCESS_TOKEN: token });
  a.equal(gate.check(request()), 401);
  a.equal(gate.check(request({ authorization: "Bearer " + token })), 0);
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
  a.equal((await post("bad")).status, 422);
  if (!process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY)
    a.equal(
      (await post("Payment terms are net 15 days from receipt.")).status,
      401,
    );
});
