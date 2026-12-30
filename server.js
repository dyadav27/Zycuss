const http = require("node:http"),
  fs = require("node:fs");
const { document } = require("./src/parser"),
  { review, ask } = require("./src/review");
const groq = require("./src/groq");
const gemini = !!process.env.GEMINI_API_KEY?.trim();
const groqAvailable = !!process.env.GROQ_API_KEY?.trim();
const ai = groqAvailable || gemini;
const errors = {
  key: [401, "Check the server's Groq API key."],
  oversize: [
    413,
    "A candidate exceeds the configured Groq request budget. Split the clause or review manually.",
  ],
  budget: [
    429,
    "The application’s rolling Groq budget is reserved. Retry later.",
  ],
  rate: [429, "Groq rate limit reached. Retry later."],
  timeout: [504, "Groq timed out. Retry."],
  invalid: [502, "Invalid or incomplete Groq response."],
  model: [503, "Check GROQ_MODEL and model access."],
  worker: [503, "Check the Python environment and Groq SDK."],
  unavailable: [503, "Groq unavailable. Retry later."],
};
const gate = require("./src/access").access();
let busy = false;
const serve = http.createServer(async (req, res) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'",
  );
  res.setHeader("Cache-Control", "no-store");
  function send(status, body, type = "application/json") {
    res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
    res.end(type === "application/json" ? JSON.stringify(body) : body);
  }
  const files = {
    "/": ["public/index.html", "text/html"],
    "/app.js": ["public/app.js", "text/javascript"],
    "/style.css": ["public/style.css", "text/css"],
    "/sample.txt": ["data/sample.txt", "text/plain"],
  };
  if (req.url === "/favicon.ico") return res.writeHead(204).end();
  if (Object.hasOwn(files, req.url)) {
    const [path, type] = files[req.url];
    return send(200, fs.readFileSync(path), type);
  }
  if (req.url === "/mode")
    return send(200, {
      ai,
      gemini,
      groqAvailable,
      ocr: ["none", "paddle", "auto", "tesseract"].includes(
        process.env.OCR_ENGINE,
      )
        ? process.env.OCR_ENGINE
        : "auto",
      access: gate.required,
      model: groq.configured(),
      openai: !!process.env.OPENAI_API_KEY,
    });
  if (req.method !== "POST" || req.url !== "/review") return send(404, {});
  const denied = gate.check(req);
  if (denied) {
    if (denied === 429)
      res.setHeader("Retry-After", String(req.retryAfter || 60));
    return send(denied, {
      code: denied === 429 ? "APP_RATE_LIMIT" : "ACCESS_DENIED",
      retryAfter: denied === 429 ? req.retryAfter || 60 : undefined,
      error: {
        400: "Invalid upload name.",
        401: "Enter a valid demo access code.",
        403: "Invalid origin.",
        413: "Upload exceeds 3 MB.",
        429: "Local application review limit reached.",
        503: "Public access requires server configuration.",
      }[denied],
    });
  }
  let session;
  if (busy)
    return send(409, {
      code: "REVIEW_BUSY",
      error: "Another analysis is running. Retry shortly.",
    });
  busy = true;
  let stage =
    "Could not read file. Use UTF-8 TXT, DOCX or searchable PDF under 3 MB.";
  try {
    let size = 0,
      chunks = [];
    for await (const chunk of req) {
      if ((size += chunk.length) > 3000000)
        return send(413, { error: "Upload exceeds 3 MB." });
      chunks.push(chunk);
    }
    const { text, pages } = await document(
      decodeURIComponent(req.headers["x-document"]),
      Buffer.concat(chunks),
    );
    stage =
      "Analysis incomplete. Check model access or retry. No new review saved.";
    const mode = req.headers["x-mode"] || "groq";
    if (mode === "groq" && !ai) throw Error("key");
    if (
      !["groq", "demo", "openai"].includes(mode) ||
      (mode === "openai" && !process.env.OPENAI_API_KEY)
    )
      return send(400, { error: "Select an available analysis mode." });
    const result = await review(
      text,
      mode === "groq"
        ? (session = groq.session())
        : mode === "openai"
          ? ask
          : null,
      pages,
    );
    send(200, { ...result, text });
  } catch (e) {
    if (e.code === "OCR_FAILED")
      return send(422, { code: "OCR_FAILED", error: e.message });
    if (Object.hasOwn(errors, e.message)) {
      const [code, message] = errors[e.message];
      if (e.retryAfter) res.setHeader("Retry-After", String(e.retryAfter));
      return send(code, {
        code:
          {
            rate: "GROQ_RATE_LIMIT",
            budget: "GROQ_LOCAL_BUDGET",
            oversize: "GROQ_REQUEST_SIZE",
          }[e.message] || "PROVIDER_FAILURE",
        retryAfter: e.retryAfter,
        stages: session?.trace,
        error:
          message +
          " No new review saved. Choose demo mode to continue locally.",
      });
    }
    send(422, { error: stage, stages: session?.trace });
  } finally {
    busy = false;
  }
});
serve.requestTimeout = 20000;
serve.headersTimeout = 10000;
serve.setTimeout(1420000);
serve.maxConnections = 40;
if (require.main === module)
  serve.listen(
    process.env.PORT || 4317,
    process.env.RENDER ? "0.0.0.0" : "127.0.0.1",
  );

module.exports = serve;
