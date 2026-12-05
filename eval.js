// Stage 1 evidence: run every synthetic case through the engine and report accuracy per scenario.
const { generate } = require('./gen_cases');
const { evaluate } = require('./engine');
const scheme = require('./scheme.json');
// generate base cases
let cases = generate(60, 42);
// Add 4 swapped‑slot synthetic cases to test WRONG_DOCUMENT handling
function swapSlots(original) {
  const docs = { ...original.docs };
  const keys = Object.keys(docs).filter(k => docs[k]);
  if (keys.length < 2) return null;
  // swap first two keys
  const a = keys[0];
  const b = keys[1];
  const tmp = docs[a];
  docs[a] = docs[b];
  docs[b] = tmp;
  // set detected_type to reflect actual content after swap
  docs[a].detected_type = b;
  docs[b].detected_type = a;
  // for any other docs, set detected_type correctly (unchecked case)
  for (const k of Object.keys(docs)) {
    if (k !== a && k !== b && docs[k]) {
      docs[k].detected_type = k;
    }
  }
  return { id: `swap-${original.id}`, scenario: 'wrong_document_swapped', expected: 'WRONG_DOCUMENT', docs };
}
let added = 0;
for (const c of cases) {
  if (added >= 4) break;
  const swapped = swapSlots(c);
  if (swapped) { cases.push(swapped); added++; }
}
let ok = 0; const by = {};
for (const c of cases) {
  const got = evaluate({ docs: c.docs }, scheme).verdict;
  const hit = got === c.expected;
  ok += hit;
  by[c.scenario] = by[c.scenario] || { n: 0, ok: 0 };
  by[c.scenario].n++;
  by[c.scenario].ok += hit;
  if (!hit) console.log(`MISS ${c.id} [${c.scenario}] expected ${c.expected}, got ${got}`);
}
console.log(`\nOverall: ${ok}/${cases.length} (${(100 * ok / cases.length).toFixed(1)}%)`);
for (const [k, v] of Object.entries(by)) console.log(`  ${k.padEnd(15)} ${v.ok}/${v.n}`);

