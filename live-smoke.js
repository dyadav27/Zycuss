const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:4317");
    await page.waitForSelector("#provider");
    assert.equal(await page.inputValue("#provider"), "groq");
    await page.click("[data-action=sample]");
    await page.waitForFunction(() => document.querySelector("#name").value);
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/review"), {
        timeout: 1420000,
      }),
      page.click("[data-action=analyse]"),
    ]);
    const result = await res.json();
    console.log(
      JSON.stringify({
        code: result.code,
        retryAfter: result.retryAfter,
        requests: result.stages
          ?.flatMap((s) => s.requests || [])
          .map(({ requestId, ...rest }) => rest),
      }),
    );
    assert.ok(res.ok(), result.error);
    assert.ok(!result.localFallback, "AI unavailable for at least one stage");
    await page.waitForSelector(".queue");
    assert.match(await page.innerText("#mode"), /GroqCloud/);
    console.log(
      result.stages,
      result.findings.map((f) => [
        f.id,
        f.status,
        f.draftIssue || (f.edit ? "validated" : f.blocked ? f.why : "withheld"),
      ]),
    );
    assert.deepEqual(
      [...new Set(result.stages.map((s) => s.stage))],
      ["extraction", "analysis", "redlines"],
    );
    assert.equal(result.findings.filter((f) => f.edit).length, 5);
    assert.equal(
      result.findings.find((f) => f.id === "cap").status,
      "Compliant",
    );
    assert.equal(
      result.findings.find((f) => f.id === "law").status,
      "Ambiguous",
    );
    assert.equal(
      result.findings.find((f) => f.id === "damages").status,
      "Policy gap",
    );
    console.log("Live UI passed");
  } finally {
    await browser.close();
  }
})();
