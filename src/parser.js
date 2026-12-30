const mammoth = require("mammoth");
const { PDFParse } = require("pdf-parse");
const { pdfPages } = require("./pages");
async function document(name, b, run) {
  if (!b.length || b.length > 3000000)
    throw Error("Choose a nonempty file under 3 MB.");
  let s, pages;
  if (/\.txt$/i.test(name))
    s = new TextDecoder("utf8", { fatal: true }).decode(b);
  else if (/\.docx$/i.test(name)) {
    if (b.readUInt32LE(0) !== 0x04034b50) throw Error("Invalid Word file");
    const result = await mammoth.extractRawText({ buffer: b });
    s = result.value;
  } else if (/\.pdf$/i.test(name)) {
    if (!b.subarray(0, 5).equals(Buffer.from("%PDF-")))
      throw Error("Invalid PDF");
    const p = new PDFParse({ data: b });
    try {
      pages = await pdfPages(p, run);
      s = pages.map((p) => p.text).join("\n");
    } finally {
      await p.destroy();
    }
  } else throw Error("Use TXT, DOCX or a searchable PDF.");
  if (
    s.includes("Sample counterparty-proposed contract") ||
    /What your agent should catch/i.test(s)
  ) {
    const cut = s.match(
      /^VENDOR SERVICES AGREEMENT$[\s\S]*?(?=4\.\s*What your agent should catch)/im,
    );
    if (!cut) throw Error("Upload the agreement alone.");
    s = cut[0];
  }
  s = s.trim();
  if (
    s.length < 35 ||
    !/[a-z]{4}/i.test(s) ||
    /[\0�]/.test(s) ||
    s.length > 60000
  )
    throw Error(
      "Unreadable or oversized text. Use 35–60,000 characters of searchable text.",
    );
  if (!pages)
    pages = [
      {
        text: s,
        page: 1,
        method: /docx$/i.test(name) ? "Mammoth DOCX" : "UTF-8 TXT",
        warnings: [],
      },
    ];
  let offset = 0;
  const raw = pages.map((p) => p.text).join("\n");
  offset = -raw.indexOf(s);
  for (const p of pages) {
    const start = offset,
      end = offset + p.text.length;
    offset = end + 1;
    p.start = Math.max(0, start);
    p.end = Math.min(end, s.length);
    p.text = s.slice(p.start, Math.max(p.start, p.end));
    if (start < 0 || end > s.length) {
      delete p.layout;
      delete p.digitalText;
    }
  }
  pages = pages
    .filter((p) => p.end >= p.start || p.uncertain)
    .map((p) => ({
      ...p,
      start: Math.min(s.length, p.start),
      end: Math.max(0, p.end),
    }));
  return { text: s, pages };
}
async function parse(name, b) {
  return (await document(name, b)).text;
}
function sections(s, pages = []) {
  const numbered = /^(?:section\s+)?(\d+(?:\.\d+)*)[.)]?\s+(?=[A-Za-z])/gim;
  const starts = [...s.matchAll(numbered)];
  const parts = starts.length
    ? starts.map((m, i) => ({
        ref: "§" + m[1],
        text: s.slice(m.index, starts[i + 1]?.index).trim(),
      }))
    : s
        .split(/\n+/)
        .map((text, i) => ({ ref: "Line " + (i + 1), text: text.trim() }))
        .filter((c) => c.text);
  if (parts.length > 250)
    throw Error("Split this document into fewer than 251 sections.");
  let cursor = 0;
  const used = new Set();
  for (const c of parts) {
    const start = s.indexOf(c.text, cursor);
    cursor = start + c.text.length;
    c.sourceRef = c.ref;
    if (used.has(c.ref)) c.ref += " @" + start;
    used.add(c.ref);
    c.pages = pages
      .filter((p) => p.end > start && p.start < cursor)
      .map(({ page, method, confidence, uncertain, warnings }) => ({
        page,
        method,
        confidence,
        uncertain,
        warnings,
      }));
  }
  return parts;
}
module.exports = { parse, sections, document };
