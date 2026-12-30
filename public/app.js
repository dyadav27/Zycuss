const $ = (s) => document.querySelector(s),
  main = $("main");
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
let r = JSON.parse(localStorage.getItem("review") || "null"),
  page = r ? 1 : 0,
  index = 0,
  file,
  ai,
  config;
const tabs = ["Overview", "Clause review", "Coverage & history"];
const tag = (s) =>
  '<small class="' + s.split(" ")[0] + '">' + esc(s) + "</small>";
const button = (label, action, cls = "") =>
  '<button class="' +
  cls +
  '" data-action="' +
  action +
  '">' +
  esc(label) +
  "</button>";
const status = (f) =>
  r.decisions[f.id]?.state ||
  (f.escalate
    ? "Legal review"
    : f.status === "Compliant"
      ? "Checked"
      : "Pending");
function intake() {
  file = null;
  main.innerHTML = `<section class="intake"><label>NEW REVIEW</label><h1>Analyse a vendor agreement</h1><p>Use a synthetic contract for this public demo. Review suggestions before accepting edits.</p>
<article><label class="drop"><strong>↑ &nbsp; Choose a contract or drop it here</strong><p>Searchable PDF, DOCX or UTF-8 TXT · 3 MB maximum</p><input type=file accept=".docx,.pdf,.txt"></label>
${button("Load Northwind sample", "sample", "sample")}
<div class="fields"><label>Contract name<input id="name"></label><label>Vendor name<input id="vendor"></label></div>
<label>Company playbook<select><option>Zycus standard · 7 rules</option></select></label>
<label>Analysis mode<select id="provider"><option value="groq" ${ai ? "" : "disabled"}>${config.groqAvailable ? "GroqCloud · " + esc(config.model) : config.gemini ? "Gemini · Groq unavailable" : "Live AI unavailable"}${config.groqAvailable && config.gemini ? " · Gemini backup" : ""}</option>${config.openai ? '<option value="openai">OpenAI · legacy</option>' : ""}<option value="demo">Deterministic demo · no model calls</option></select></label>
<p id="privacy"></p><p id="error" role="alert"></p>
${button("Analyse contract", "analyse", "primary")} ${r ? button("Resume review", "1") : ""}
</article></section>`;
  const update = () => {
    const provider = $("#provider");
    $("#mode").textContent = provider.selectedOptions[0].textContent;
    $("#privacy").textContent =
      (provider.value === "demo"
        ? "Local policy rules only. No AI calls."
        : provider.value === "openai"
          ? "Live mode sends extracted text to OpenAI."
          : "Live mode sends selected passages to " +
            (config.groqAvailable ? "GroqCloud" : "Gemini") +
            (config.gemini && config.groqAvailable
              ? " and, on failure, Gemini"
              : "") +
            ". Local rules take over if AI is unavailable.") +
      " Use sample data. Only the latest review is saved in this browser.";
  };
  $("#provider").onchange = update;
  update();
  $(".drop input").onchange = (e) => choose(e.target.files[0]);
  $(".drop").ondragover = (e) => e.preventDefault();
  $(".drop").ondrop = (e) => {
    e.preventDefault();
    choose(e.dataTransfer.files[0]);
  };
}
function choose(f, sample = false) {
  file = f;
  $("#error").textContent = "";
  $(".drop strong").textContent = f?.name || "Choose a contract";
  $("#name").value = sample
    ? "Vendor Services Agreement"
    : f?.name.replace(/\.[^.]+$/, "") || "";
  $("#vendor").value = sample ? "Northwind Vendor Solutions Pvt. Ltd." : "";
  if (!f?.size || f.size > 3000000 || !/\.(pdf|docx|txt)$/i.test(f.name)) {
    file = null;
    $("#error").textContent = "Choose a nonempty PDF, DOCX or TXT file up to 3 MB.";
  }
}
function save(next) {
  localStorage.setItem("review", JSON.stringify(next));
  r = next;
}
async function analyse() {
  const name = $("#name").value.trim(),
    vendor = $("#vendor").value.trim();
  if (!file || !name || !vendor)
    throw Error("Choose a valid agreement and fill both names.");
  $("article").inert = true;
  $("#error").textContent =
    "Extracting pages and checking the playbook. Please keep this tab open…";
  const res = await fetch("/review", {
    method: "POST",
    headers: {
      "X-Document": encodeURIComponent(file.name),
      "X-Mode": $("#provider").value,
    },
    body: file,
  });
  const data = await res.json().catch(() => {
    throw Error("The review service did not respond. Wait a moment and try again.");
  });
  if (!res.ok)
    throw Error(
      [
        data.error,
        data.retryAfter
          ? "Retry after " +
            data.retryAfter +
            " seconds (" +
            new Date(Date.now() + 1000 * data.retryAfter).toLocaleTimeString() +
            ")."
          : "",
        ...(data.stages || []).map(
          (s) =>
            s.stage +
            " · " +
            s.state +
            " · " +
            s.model +
            (s.requests || [])
              .map(
                (q) =>
                  " · HTTP " +
                  (q.status || "unavailable") +
                  " · " +
                  (q.totalTokens ?? "unknown") +
                  " tokens",
              )
              .join(""),
        ),
      ].join("  "),
    );
  save({ ...data, name, vendor, decisions: {}, history: [] });
  index = 0;
  page = 1;
  render();
}
function processing() {
  const pages = r.pages || [],
    scans = pages.filter((p) => ["Tesseract", "PaddleOCR"].includes(p.method));
  const warnings = pages.flatMap((p) =>
    p.warnings.map((w) => "Page " + p.page + " · " + w),
  );
  const summary = pages.length
    ? pages[0].method === "Mammoth DOCX" || pages[0].method === "UTF-8 TXT"
      ? pages[0].method
      : pages.filter((p) => p.method === "Digital PDF" && !p.uncertain).length +
        " digital · " +
        scans.length +
        " OCR · " +
        pages.filter((p) => p.uncertain).length +
        " to verify"
    : "";
  const details = (r.stages || [])
    .map(
      (s) =>
        "<h3>" +
        esc(
          s.stage +
            (s.retry ? " retry" : "") +
            " · " +
            s.state +
            " · " +
            s.model +
            (s.fallback ? " · " + s.fallback : ""),
        ) +
        "</h3>" +
        (s.requests || [])
          .map(
            (t) =>
              "<p>" +
              esc(
                [
                  t.provider,
                  t.model,
                  t.durationMs != null ? t.durationMs + " ms" : "",
                  t.success === false ? "Failed" : t.success ? "Completed" : "",
                  t.validation,
                  t.fallbackReason,
                  "HTTP " + (t.status || "connection failure"),
                  "≈" + t.estimatedInput + " input reserved",
                  t.totalTokens != null
                    ? t.promptTokens +
                      " prompt + " +
                      t.completionTokens +
                      " completion = " +
                      t.totalTokens +
                      " total"
                    : "usage unavailable",
                  t.remainingTokens != null
                    ? t.remainingTokens + " tokens left"
                    : "",
                  t.resetTokens ? "token reset " + t.resetTokens : "",
                  t.remainingRequests != null
                    ? t.remainingRequests + " requests left"
                    : "",
                  t.resetRequests ? "request reset " + t.resetRequests : "",
                  t.retryAfter ? "retry after " + t.retryAfter : "",
                  t.budgetWait ? "budget wait " + t.budgetWait + "s" : "",
                  t.retry ? "retry" : "",
                  t.fallback ? "fallback" : "",
                  t.requestId,
                ]
                  .filter(Boolean)
                  .join(" · "),
              ) +
              "</p>",
          )
          .join("") +
        esc(
          s.error ||
            (s.format || "") + " · " + s.passed + "/" + s.total + " verified",
        ),
    )
    .join("");
  return (
    (r.localFallback
      ? '<p class="reviewNote" role="status">AI was unavailable for part or all of this review. Deterministic rules were used for affected items. Check the source before accepting edits.</p>'
      : "") +
    (warnings.length
      ? '<p class="reviewNote">' + esc(warnings.join(" ")) + "</p>"
      : "") +
    "<details><summary>Processing details · " +
    esc(summary) +
    "</summary>" +
    pages
      .map(
        (p) =>
          "<p>" +
          esc(
            "Page " +
              p.page +
              " · " +
              p.method +
              (p.confidence != null
                ? " · OCR mean " + p.confidence + "/100"
                : "") +
              (p.rotation ? " · rotated " + p.rotation + "°" : ""),
          ) +
          "</p>",
      )
      .join("") +
    details +
    "</details>"
  );
}
function render() {
  if (!page) return intake();
  $("#mode").textContent = r.mode;
  const a = r.findings,
    rules = a.filter((f) => f.policy),
    n = (fn) => a.filter(fn).length;
  const completed = n((f) =>
    ["Accepted", "Rejected", "Checked"].includes(status(f)),
  );
  const outstanding = a.length - completed;
  const rows = a
    .map(
      (f, i) =>
        `<button class="row" data-action="f${i}"><span>${esc(f.ref)} &nbsp; <b>${f.title}</b></span>${tag(f.status)}${tag(f.priority)}${tag(f.confidence)}<span class="decision">${status(f)}</span></button>`,
    )
    .join("");
  main.innerHTML = `<div class="flex"><div><label>CONTRACT REVIEW</label><h1>${esc(r.name)}</h1>${esc(r.vendor)} &nbsp; · &nbsp; Zycus standard &nbsp; · &nbsp; ${esc(r.mode)}</div><div>${button("New review", "0")} ${button("Export draft", "draft")} ${button("Export report", "export", "primary")}</div></div>
${processing()}
<nav>${tabs.map((t, i) => button(t, i + 1, i + 1 === page ? "active" : "")).join("")}${button("Clear data", "clear")}</nav>
${
  page === 1
    ? `<div class="progress"><strong>${completed} of ${a.length} resolved</strong><progress aria-label="Review progress" value="${completed}" max="${a.length}"></progress><span>${outstanding} open · ${n((f) => status(f) === "Escalated")} escalated</span></div>
<div class="metrics">${Object.entries({
        Clauses: r.clauses.length,
        "Rules evaluated":
          rules.filter((f) => f.evaluated).length + "/" + rules.length,
        Deviations: n((f) => f.status === "Deviation"),
        "Open high risks": n(
          (f) =>
            f.risk === "High" &&
            !["Accepted", "Rejected", "Checked"].includes(status(f)),
        ),
        "Legal review": n((f) =>
          ["Legal review", "Escalated"].includes(status(f)),
        ),
      })
        .map(
          ([k, v]) => "<article>" + k + "<strong>" + v + "</strong></article>",
        )
        .join("")}</div>
<article class="queue"><div class="flex"><h2>Negotiation queue</h2>${button("Review clauses →", "2")}</div><div class="row"><label>PROVISION</label><label>RESULT</label><label>PRIORITY</label><label>CONFIDENCE</label><label>DECISION</label></div>${rows}</article>`
    : page === 2
      ? workspace(a)
      : coverage(rules)
}
<footer>Draft review only. Acceptance applies to the proposed edit. Contract approval and signature remain with authorised people.</footer>`;
  if (page === 2 && $("#draft"))
    $("#draft").oninput = () => {
      $("#diff").innerHTML = diff(a[index].quote, $("#draft").value);
    };
}
function diff(a, b) {
  let x = a.split(/\s+/),
    y = b.split(/\s+/),
    i = 0,
    j = 0;
  while (i < Math.min(x.length, y.length) && x[i] === y[i]) i++;
  while (j < Math.min(x.length, y.length) - i && x.at(-1 - j) === y.at(-1 - j))
    j++;
  return (
    esc(x.slice(0, i).join(" ")) +
    " <del>" +
    esc(x.slice(i, x.length - j).join(" ")) +
    "</del> <ins>" +
    esc(y.slice(i, y.length - j).join(" ")) +
    "</ins> " +
    esc(x.slice(x.length - j).join(" "))
  );
}
function workspace(a) {
  const f = a[index],
    d = r.decisions[f.id],
    edit = d?.edit ?? f.edit;
  return `<div class="layout"><aside>${a.map((v, i) => button(v.ref + "   " + v.title + " · " + status(v), "f" + i, i === index ? "selected" : "")).join("")}</aside>
<article><div class="flex"><h2>${esc(f.ref)} &nbsp; ${f.title}</h2>${tag(f.status)}</div>
<label>SOURCE EVIDENCE · ${esc((f.pages || []).map((p) => "p. " + p.page + " " + p.method).filter((v, i, all) => all.indexOf(v) === i).join(", "))}</label>
<div class="source-match-list">${(f.sourceMatches?.length ? f.sourceMatches : [{ ref: f.ref, text: f.original, pages: (f.pages || []).map((p) => p.page) }]).map((match, i) => {
  const quote = f.sourceQuote || f.evidence || f.quote || "";
  const sourceText = String(match.text || "");
  const at = quote ? sourceText.indexOf(quote) : -1;
  const shown = at >= 0
    ? esc(sourceText.slice(0, at)) + '<mark class="source-match">' + esc(quote) + '</mark>' + esc(sourceText.slice(at + quote.length))
    : esc(sourceText);
  return '<blockquote class="source-match-card"><div class="source-match-meta">' + esc(match.ref || ("Source " + (i + 1))) + (match.pages?.length ? ' · p. ' + esc([...new Set(match.pages)].join(", ")) : "") + '</div><div>' + (shown || "No source text available.") + '</div></blockquote>';
}).join("") || '<blockquote>No matching source text available.</blockquote>'}</div>
<label>PLAYBOOK · ${esc(f.policy?.source || "Outside playbook")}</label><p>${esc(f.policy?.rule || "No matching rule")}</p>
<label>ASSESSMENT · ${esc(f.analysisProvider || r.mode)}</label><b>${esc(f.why)}</b><p>${esc(f.impact || f.policy?.impact || "An exclusion may limit recovery.")}</p>
<div class="info"><span class="risk">Risk ${tag(f.risk)}</span> Priority ${tag(f.priority)} Confidence ${tag(f.confidence)}<p><b>Confidence</b> · ${esc(f.basis)}</p><p><b>Negotiation</b> · ${esc(f.rationale)} ${esc(f.negotiate)}</p></div>
${f.escalate ? '<p class="reviewNote"><b>Human review required</b> · ' + esc(f.draftIssue || f.context || f.why) + "</p>" : esc(f.context)}
${f.resolution && edit ? "<p>" + esc(f.resolution) + "</p>" : ""}
${edit ? `<h3>Proposed change</h3><label>${esc(f.editProvider || r.mode)} · deletions struck through, additions underlined</label><div id="diff">${diff(f.quote, edit)}</div><label>Replacement text<textarea id="draft" rows="4">${esc(edit)}</textarea></label>` : ""}
<label>Reviewer comment · ${status(f)}<textarea id="comment" rows="2">${esc(d?.comment)}</textarea></label>
${edit ? button("Accept edit", "Accepted", "primary") + button("Reject", "Rejected") : ""}${button("Escalate to legal", "Escalated")}${button("Save notes & draft", "save")}
</article></div>`;
}
function coverage(rules) {
  return `<article><h2>Playbook coverage</h2><p>${rules.filter((f) => f.evaluated).length} of ${rules.length} rules evaluated. Select a rule to inspect the evidence.</p>${rules.map((f) => `<button class="rule" data-action="f${r.findings.indexOf(f)}"><span class="flex"><b>${esc(f.title)} · ${esc(f.ref)}</b>${tag(f.coverage || f.status)}</span><span>${esc(f.policy.rule)}</span><span class="rulemeta">${esc(f.policy.source)} · ${f.evaluated ? "Evaluated" : "Unresolved"} · ${status(f)}</span></button>`).join("")}
<h3>Outside the playbook</h3>${r.findings
    .filter((f) => !f.policy)
    .map((f) => esc(f.title + " · " + f.why))
    .join("")}${r.unmapped.map((c) => "<p>" + esc(c.text) + "</p>").join("")}
<h2>Decision history</h2>${r.history.map((h) => "<p>" + esc(h.time + " · " + h.title + " · " + h.state + " — " + h.comment) + "</p>").join("") || "No decisions recorded."}
<details><summary>Full extracted agreement</summary><blockquote>${esc(r.text)}</blockquote></details></article>`;
}
main.onclick = async (e) => {
  const k = e.target.closest("button")?.dataset.action;
  if (!k) return;
  if (
    page === 2 &&
    $("#comment") &&
    (/^[0-9f]/.test(k) || ["draft", "export"].includes(k))
  ) {
    const f = r.findings[index],
      prev = r.decisions[f.id];
    if (
      ($("#draft")?.value ?? "") !== (prev?.edit ?? f.edit) ||
      $("#comment").value !== (prev?.comment ?? "")
    ) {
      if (
        !confirm(
          "Continue without saving your changes? Choose Cancel to save first.",
        )
      )
        return;
    }
  }
  try {
    if (k === "sample") {
      const res = await fetch("/sample.txt");
      if (!res.ok) throw Error("Sample unavailable");
      return choose(new File([await res.blob()], "Northwind.txt"), true);
    }
    if (k === "analyse") {
      const began = Date.now();
      const timer = setInterval(() => {
        $("#notice").textContent =
          "Analysis in progress · " +
          Math.floor((Date.now() - began) / 1000) +
          "s · " +
          ($("#provider").value === "demo"
            ? "Checking local rules"
            : "Live analysis may take a few minutes.");
      }, 1000);
      try {
        return await analyse();
      } finally {
        clearInterval(timer);
        $("#notice").textContent = "";
      }
    }
    if (k === "clear") {
      if (confirm("Delete this browser’s saved review?")) {
        localStorage.removeItem("review");
        r = null;
        page = 0;
      } else return;
    } else if (k === "draft") {
      const patches = r.findings
        .filter((f) => r.decisions[f.id]?.state === "Accepted")
        .map((f) => {
          const start = r.text.indexOf(f.quote);
          if (start < 0 || r.text.lastIndexOf(f.quote) !== start)
            throw Error(
              "Repeated text. Apply the change manually using the report.",
            );
          return {
            start,
            end: start + f.quote.length,
            value: r.decisions[f.id].edit,
          };
        })
        .sort((a, b) => b.start - a.start);
      let text = r.text,
        limit = text.length;
      for (const p of patches) {
        if (p.end > limit)
          throw Error("Overlapping edits. Resolve them in the review first.");
        text = text.slice(0, p.start) + p.value + text.slice(p.end);
        limit = p.start;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob(["WORKING DRAFT · NOT APPROVED\n\n", text], {
          type: "text/plain",
        }),
      );
      link.download = "draft.txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return;
    } else if (k === "export") {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify(
              {
                ...r,
                notice: "Draft only. No contract approval.",
                findings: r.findings.map((f) => ({
                  ...f,
                  decision: status(f),
                })),
              },
              null,
              2,
            ),
          ],
          { type: "application/json" },
        ),
      );
      link.download = "review.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return;
    } else if (/^\d$/.test(k)) page = +k;
    else if (k.startsWith("f")) {
      index = +k.slice(1);
      page = 2;
    } else {
      const f = r.findings[index],
        edit = $("#draft")?.value.trim() || "",
        comment = $("#comment").value;
      if (f.edit && !edit) throw Error("Enter replacement text.");
      const entry = {
        time: new Date().toLocaleString(),
        title: f.title,
        state:
          k === "save"
            ? edit !== (r.decisions[f.id]?.edit ?? f.edit)
              ? "Pending"
              : status(f)
            : k,
        edit,
        comment,
      };
      save({
        ...r,
        decisions: { ...r.decisions, [f.id]: entry },
        history: [entry, ...r.history],
      });
    }
    render();
  } catch (err) {
    if ($("#error")) {
      $("article").inert = false;
      $("#error").textContent = err.message;
    } else alert(err.message);
  }
};
fetch("/mode")
  .then((res) => res.json())
  .then((x) => {
    config = x;
    ai = x.ai;
    render();
  })
  .catch(() => (main.textContent = "Cannot reach server. Reload to retry."));
