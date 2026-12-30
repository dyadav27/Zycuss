const http = require("node:http"),
  fs = require("node:fs");
const { parse } = require("./src/parser"),
  { review, ask } = require("./src/review");
const groq = require("./src/groq");
const ai = !!process.env.GROQ_API_KEY?.trim();
const errors = {
  key: [401, "Check the server's Groq API key."],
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
  if (Object.hasOwn(files, req.url)) {
    const [path, type] = files[req.url];
    return send(200, fs.readFileSync(path), type);
  }
  if (req.url === "/mode")
    return send(200, {
      ai,
      access: gate.required,
      model: groq.configured(),
      openai: !!process.env.OPENAI_API_KEY,
    });
  if (req.method !== "POST" || req.url !== "/review") return send(404, {});
  const denied = gate.check(req);
  if (denied) {
    if (denied === 429) res.setHeader("Retry-After", "60");
    return send(denied, {
      error: {
        400: "Invalid upload name.",
        401: "Enter a valid demo access code.",
        403: "Invalid origin.",
        413: "Upload exceeds 3 MB.",
        429: "Review limit reached. Wait one minute.",
        503: "Public access requires server configuration.",
      }[denied],
    });
  }
  let session;
  if (busy)
    return send(429, { error: "Another analysis is running. Retry shortly." });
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
    const text = await parse(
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
    );
    send(200, { ...result, text });
  } catch (e) {
    if (Object.hasOwn(errors, e.message)) {
      const [code, message] = errors[e.message];
      return send(code, {
        stages: session?.trace,
        error:
          message +
          " No new review saved. Demo mode requires explicit selection.",
      });
    }
    send(422, { error: stage, stages: session?.trace });
  } finally {
    busy = false;
  }
});
serve.requestTimeout = 20000;
serve.headersTimeout = 10000;
serve.setTimeout(450000);
serve.maxConnections = 40;
if (require.main === module)
  serve.listen(
    process.env.PORT || 4317,
    process.env.RENDER ? "0.0.0.0" : "127.0.0.1",
  );

module.exports = serve;
