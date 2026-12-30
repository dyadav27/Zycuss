const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 1080 } });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", e => errors.push(e.name));
    p.on("console", m => { if(m.type()==="error") errors.push("console error"); });
    async function checkWidth() {
      for(const width of [390,1280,1440]){
        await p.setViewportSize({width,height:width===390?844:1080});
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), "Overflow at "+width);
      }
    }
    await p.goto("http://127.0.0.1:4317");
    const click = (k) => p.locator('[data-action="' + k + '"]').click();
    await p.selectOption("#provider", "demo");
    await click("sample");
    await p.waitForFunction(() => document.querySelector("#vendor").value);
    await click("analyse");
    await p.waitForSelector(".queue");
    await checkWidth();
    await p.screenshot({ path: "docs/overview.png", fullPage: true });
    await click("f5");
    await checkWidth();
    await p.screenshot({ path: "docs/review.png", fullPage: true });
    await p.fill("#comment", "Confirmed notice period");
    await p.fill(
      "#draft",
      (await p.inputValue("#draft")).replace("30 days", "35 days"),
    );
    await click("Accepted");
    await click("f6");
    await click("Rejected");
    await click("f2");
    await click("Escalated");
    await click("f3");
    await p.fill("#comment", "Confirm jurisdiction");
    await click("save");
    await click("3");
    assert.match(await p.innerText("main"), /Confirm jurisdiction/);
    assert.match(await p.innerText("main"), /Policy interpretation conflict/);
    await checkWidth();
    await p.reload();
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      click("export"),
    ]);
    const report = JSON.parse(
      require("fs").readFileSync(await download.path()),
    );
    assert.equal(report.history.length, 4);
    assert.equal(
      report.decisions.termination.comment,
      "Confirmed notice period",
    );
    const [draft] = await Promise.all([
      p.waitForEvent("download"),
      click("draft"),
    ]);
    const text = require("fs").readFileSync(await draft.path(), "utf8");
    assert.ok(text.includes("35 days") && text.includes("10 days"));
    if (process.env.TEST_OCR === "1") {
      const { python } = require("./src/groq");
      const samples = JSON.parse(
        require("node:child_process").execFileSync(
          python,
          ["test/fixtures.py"],
          { maxBuffer: 5000000 },
        ),
      );
      await click("0");
      await p.selectOption("#provider", "demo");
      await p.setInputFiles("input[type=file]", {
        name: "mixed.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(samples.mixed, "base64"),
      });
      await p.fill("#vendor", "Synthetic vendor");
      await click("analyse");
      await p.waitForSelector(".queue", { timeout: 100000 });
      await p.click("details summary");
      const details = await p.innerText("details");
      assert.match(details, /1 digital · 1 OCR/);
      assert.match(details, /Tesseract|PaddleOCR/);
      await click("f4");
      assert.match(await p.innerText("article"), /p. 2 (Tesseract|PaddleOCR)/);
      assert.match(await p.innerText("blockquote"), /15 days/);
      console.log("Mixed PDF browser check passed");
    }
    assert.deepEqual(errors, []);
    console.log("Chrome workflow passed");
  } finally {
    await b.close();
  }
})();
