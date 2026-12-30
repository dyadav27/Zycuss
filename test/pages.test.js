const test = require("node:test"),
  a = require("node:assert/strict");
const { document, sections, parse } = require("../src/parser");
const { review } = require("../src/review");
const { python } = require("../src/groq");
const { execFileSync } = require("node:child_process");
const { sufficient } = require("../src/pages");
const Zip = require("jszip");
test("Mammoth still reads DOCX", async () => {
  const z = new Zip();
  const text = "1. Payment. Customer must pay invoices within 15 days.";
  z.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' +
      text +
      "</w:t></w:r></w:p></w:body></w:document>",
  );
  a.equal(
    await parse("test.docx", await z.generateAsync({ type: "nodebuffer" })),
    text,
  );
});
test("weak and digital text detection", () => {
  a.ok(!sufficient("Page 1"));
  a.ok(sufficient("Payment is due within 15 days of receipt."));
});
test("low-confidence evidence cannot be edited", async () => {
  const text = "1. Payment. Customer must pay invoices within 15 days.";
  const r = await review(text, null, [
    {
      start: 0,
      end: text.length,
      page: 3,
      method: "Tesseract",
      uncertain: true,
    },
  ]);
  const f = r.findings.find((f) => f.id === "payment");
  a.ok(f.escalate && !f.edit && !f.evaluated);
  a.equal(f.confidence, "Low");
});
test(
  "synthetic PDFs with real Tesseract",
  { skip: process.env.TEST_OCR !== "1" },
  async (t) => {
    process.env.OCR_ENGINE = "tesseract";
    const fixtures = JSON.parse(
      execFileSync(python, ["test/fixtures.py"], { maxBuffer: 5000000 }),
    );
    await t.test(
      "disabled scans keep digital page and surface a warning",
      async () => {
        process.env.OCR_ENGINE = "none";
        const mixed = await document(
          "test.pdf",
          Buffer.from(fixtures.mixed, "base64"),
        );
        a.equal(mixed.pages.length, 2);
        a.match(mixed.pages[1].warnings[0], /disabled/);
        a.match(mixed.text, /7 days/);
        await a.rejects(
          document("test.pdf", Buffer.from(fixtures.scan, "base64")),
          /disabled/,
        );
        process.env.OCR_ENGINE = "tesseract";
      },
    );
    await t.test(
      "auto fallback with isolated temporary directory",
      async () => {
        const fs = require("node:fs"),
          path = require("node:path");
        const tmp = fs.mkdtempSync(
          path.join(require("node:os").tmpdir(), "ocr-check-"),
        );
        const old = {
          TMP: process.env.TMP,
          TEMP: process.env.TEMP,
          TESSERACT_CMD: process.env.TESSERACT_CMD,
          OCR_ENGINE: process.env.OCR_ENGINE,
        };
        try {
          Object.assign(process.env, {
            TMP: tmp,
            TEMP: tmp,
            OCR_ENGINE: "auto",
          });
          const scan = await document(
            "scan.pdf",
            Buffer.from(fixtures.scan, "base64"),
          );
          if (scan.pages[0].method === "Tesseract")
            a.match(scan.pages[0].warnings[0], /Paddle/);
          a.deepEqual(fs.readdirSync(tmp), []);
          process.env.OCR_ENGINE = "tesseract";
          process.env.TESSERACT_CMD = "missing-executable-fixture";
          await a.rejects(
            document("scan.pdf", Buffer.from(fixtures.scan, "base64")),
            /TESSERACT_CMD/,
          );
          a.deepEqual(fs.readdirSync(tmp), []);
        } finally {
          for (const [k, v] of Object.entries(old))
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
          fs.rmdirSync(tmp);
        }
      },
    );
    for (const [name, bytes] of Object.entries(fixtures))
      await t.test(name, async () => {
        const data = await document(
          "test.pdf",
          Buffer.from(bytes, "base64"),
          name === "digital"
            ? () => {
                throw Error("unexpected OCR");
              }
            : undefined,
        );
        console.log(
          name,
          data.pages.map((p) => [p.method, p.confidence, p.rotation, p.text]),
        );
        if (["digital", "mixed"].includes(name)) {
          a.equal(data.pages[0].method, "Digital PDF");
          a.equal(data.pages[0].warnings.length, 0);
          a.match(data.text, /7 days/);
        }
        if (name === "digital") return;
        const page = data.pages.at(-1);
        a.equal(page.method, "Tesseract");
        a.equal(page.page, name === "mixed" ? 2 : 1);
        a.ok(page.layout[0].box.length === 4);
        a.ok(
          page.text
            .replace(/\s+/g, " ")
            .includes(
              "2. Fees and Payment Customer shall pay all invoiced amounts within 15 days of receipt.",
            ),
        );
        a.equal(sections(data.text, data.pages).at(-1).ref, "§2");
        if (name === "table") a.match(page.text, /Services\s+500/);
        if (name === "rotated") a.notEqual(page.rotation, 0);
      });
  },
);
