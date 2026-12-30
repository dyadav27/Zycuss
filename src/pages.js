const { execFile } = require("node:child_process");
const path = require("node:path");
const { python } = require("./groq");
const bound = (name, fallback, max) =>
  Math.min(max, Math.max(1, Math.floor(Number(process.env[name]) || fallback)));
function ocrError(message) {
  return Object.assign(Error(message), { code: "OCR_FAILED" });
}
function worker(job) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    for (const k of Object.keys(env))
      if (/KEY|TOKEN|SECRET|PASSWORD/i.test(k)) delete env[k];
    const proc = execFile(
      process.env.OCR_PYTHON || python,
      ["-X", "utf8", path.join(__dirname, "ocr.py")],
      {
        env,
        windowsHide: true,
        timeout: job.timeout * 1000 + 2000,
        maxBuffer: 12 * 1024 * 1024,
      },
      (err, out) => {
        if (err)
          return reject(
            ocrError(
              err.killed
                ? "OCR time limit reached."
                : "OCR worker unavailable. Check OCR_PYTHON.",
            ),
          );
        try {
          const data = JSON.parse(out);
          if (data.error) return reject(ocrError(data.error));
          resolve(data.pages);
        } catch {
          reject(ocrError("Invalid OCR response."));
        }
      },
    );
    proc.stdin.on("error", () => {});
    proc.stdin.end(JSON.stringify(job));
  });
}
function sufficient(s) {
  const words = s.match(/\p{L}{2,}/gu) || [];
  return (
    !/[\0�]/.test(s) &&
    words.length >= 5 &&
    words.join("").length >= 22 &&
    words.join("").length / s.length > 0.4
  );
}
async function pdfPages(parser, run = worker) {
  const info = await parser.getInfo({ parsePageInfo: true });
  if (info.total > bound("MAX_PDF_PAGES", 80, 250))
    throw ocrError("PDF exceeds the page limit.");
  const { pages } = await parser.getText({ pageJoiner: "" });
  const result = pages.map((p) => ({
    page: p.num,
    text: p.text.trim(),
    method: "Digital PDF",
    warnings: [],
  }));
  const weak = result.filter((p) => !sufficient(p.text));
  if (!weak.length) return result;
  const engine = process.env.OCR_ENGINE || "auto";
  const dimension = bound("OCR_MAX_DIMENSION", 2400, 3200);
  const max = bound("OCR_MAX_PAGES", 6, 12);
  if (weak.length > max && engine !== "none")
    throw ocrError(
      "Too many scanned pages. Split the PDF or increase OCR_MAX_PAGES.",
    );
  const images = [];
  let bytes = 0;
  try {
    if (engine === "none")
      throw ocrError(
        "OCR disabled. Set OCR_ENGINE or upload a searchable PDF.",
      );
    for (const p of weak) {
      const meta = info.pages.find((x) => x.pageNumber === p.page);
      const side = Math.max(meta?.width, meta?.height);
      if (!Number.isFinite(side) || side <= 0)
        throw ocrError("Missing PDF dimensions.");
      const shot = await parser.getScreenshot({
        partial: [p.page],
        scale: Math.min(3.2, dimension / side),
        imageDataUrl: false,
        imageBuffer: true,
      });
      const img = shot.pages[0].data;
      if ((bytes += img.length) > 32000000)
        throw ocrError("Rendered pages exceed the OCR memory limit.");
      images.push(Buffer.from(img).toString("base64"));
    }
    const scanned = await run({
      engine,
      dimension,
      images,
      timeout: bound("OCR_TIMEOUT_SECONDS", 90, 180),
    });
    for (const [i, p] of weak.entries()) {
      const scan = scanned[i];
      if (!scan?.text?.trim()) {
        p.uncertain = true;
        p.warnings.push(
          (scan?.error || "OCR returned an empty page.") +
            " Incomplete page. Check manually.",
        );
        continue;
      }
      Object.assign(p, { digitalText: p.text }, scan);
    }
  } catch (e) {
    const message =
      e.code === "OCR_FAILED" ? e.message : "Scanned page rendering failed.";
    if (weak.length === result.length && weak.every((p) => !p.text))
      throw ocrError(message);
    for (const p of weak) {
      p.uncertain = true;
      p.warnings.push(message + " Incomplete page. Check manually.");
    }
  }
  if (result.every((p) => !p.text))
    throw ocrError(
      result[0].warnings.join(" ") || "No readable text on any page.",
    );
  return result;
}
module.exports = { pdfPages, sufficient, worker };
