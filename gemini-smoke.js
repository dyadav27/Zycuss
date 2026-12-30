// Run in a separate process to isolate the Gemini path from Groq.
const { call } = require("./src/groq");
if (!process.env.GEMINI_API_KEY?.trim()) {
  console.log("NOT VERIFIED - GEMINI_API_KEY unavailable");
  process.exitCode = 2;
} else {
  delete process.env.GROQ_API_KEY;
  call({
    stage: "extraction",
    input: {
      clauses: [{ ref: "S1", text: "Payment is due within 15 days." }],
      options: { payment: ["S1"] },
    },
    task: "Select the payment clause reference.",
    ids: ["payment"],
    fields: ["ref"],
    allowFallback: true,
  }).then((result) => {
    if (result.sources?.payment !== "Gemini" ||
        result.rows.payment?.quote !== "Payment is due within 15 days.")
      throw Error("Unverified evidence");
    console.log("PASS - Gemini extraction", result.model);
  }).catch(() => {
    console.error("FAIL - Gemini extraction was not verified");
    process.exitCode = 1;
  });
}
