const { topics } = require("./policy");
const synonyms = {
  data: /ownership of (?:information|records)|customer content|data rights/i,
  indemnity: /hold harmless|defend against/i,
  cap: /aggregate exposure|limit of responsibility/i,
  law: /choice of law|forum selection|venue|laws of/i,
  payment: /invoic|remittance|amounts due/i,
  renewal: /extension of term|roll.?over|automatically extend/i,
  termination: /without cause|at will|discretionary termination/i,
  damages: /indirect damages|lost profits|special damages/i,
};
function rank(clauses, id) {
  return clauses
    .flatMap((c, index) => {
      const hit = topics[id][1].exec(c.text) || synonyms[id].exec(c.text);
      if (!hit) return [];
      const score =
        (topics[id][1].test(c.text) ? 5 : 2) +
        (hit.index < 80 ? 3 : 0) +
        Number(/\d+\s+days|months/i.test(c.text));
      const start = c.text.length <= 580 ? 0 : Math.max(0, hit.index - 170);
      const text = c.text.slice(start, start + 580);
      return [
        {
          ref: c.ref,
          score,
          text,
          context:
            text.length < 65
              ? clauses[index + 1]?.text.slice(0, 130)
              : undefined,
        },
      ];
    })
    .sort((a, b) => b.score - a.score);
}
function candidates(input, ids) {
  const selected = new Map(),
    options = {};
  for (const id of ids) {
    const best = rank(input.clauses, id).slice(0, 2);
    options[id] = best.map((c) => c.ref);
    for (const c of best) {
      const previous = selected.get(c.ref);
      if (previous && !previous.text.includes(c.text))
        previous.text += "\n…\n" + c.text;
      else if (!previous)
        selected.set(c.ref, {
          ref: c.ref,
          text: c.text + (c.context ? "\nContext: " + c.context : ""),
        });
    }
  }
  return { clauses: [...selected.values()], names: input.names, options };
}
module.exports = { rank, candidates };
