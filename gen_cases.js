// Synthetic applications. Labels come from the SCENARIO we built, not from the engine, so the eval is not circular.
const TODAY = new Date('2026-11-21');
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const FIRST = ['Rohan', 'Aditi', 'Sneha', 'Omkar', 'Priya', 'Karan', 'Neha', 'Vikram', 'Pooja', 'Aman'];
const LAST = ['Patil', 'Deshmukh', 'Shinde', 'More', 'Kulkarni', 'Jadhav', 'Gaikwad', 'Pawar'];
const iso = d => d.toISOString().slice(0, 10);
const addMonths = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() - m); return x; };
const SCEN = [['eligible', 'ELIGIBLE', 8], ['reordered_name', 'ELIGIBLE', 3], ['over_income', 'NOT_ELIGIBLE', 3], ['low_marks', 'NOT_ELIGIBLE', 3], ['wrong_state', 'NOT_ELIGIBLE', 2], ['stale_cert', 'NOT_ELIGIBLE', 2], ['too_young', 'NOT_ELIGIBLE', 2], ['missing_doc', 'INCOMPLETE', 4], ['name_mismatch', 'NEEDS_REVIEW', 3]];

function generate(n = 60, seed = 42) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], between = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pool = SCEN.flatMap(([s, l, w]) => Array(w).fill([s, l]));
  const out = [];
  for (let i = 0; i < n; i++) {
    const [scenario, label] = pool[i % pool.length];
    const first = pick(FIRST), last = pick(LAST), name = `${first} ${last}`;
    const age = between(18, 24), dob = new Date(TODAY); dob.setFullYear(dob.getFullYear() - age); dob.setDate(dob.getDate() - between(1, 300));
    const docs = {
      aadhaar: { name, dob: iso(dob) },
      income_certificate: { name, annual_income: between(150, 750) * 1000, issue_date: iso(addMonths(TODAY, between(1, 10))) },
      marksheet: { name, percent: between(62, 95) },
      domicile_certificate: { name, state: 'Maharashtra' },
    };
    if (scenario === 'reordered_name') docs.marksheet.name = `${last} ${first}`;
    if (scenario === 'over_income') docs.income_certificate.annual_income = between(850, 1500) * 1000;
    if (scenario === 'low_marks') docs.marksheet.percent = between(35, 58);
    if (scenario === 'wrong_state') docs.domicile_certificate.state = pick(['Gujarat', 'Karnataka', 'Goa']);
    if (scenario === 'stale_cert') docs.income_certificate.issue_date = iso(addMonths(TODAY, between(14, 30)));
    if (scenario === 'too_young') { const y = new Date(TODAY); y.setFullYear(y.getFullYear() - between(14, 16)); docs.aadhaar.dob = iso(y); }
    if (scenario === 'missing_doc') delete docs[pick(['income_certificate', 'marksheet', 'domicile_certificate'])];
    if (scenario === 'name_mismatch') docs.marksheet.name = `${pick(FIRST.filter(f => f !== first))} ${last}`;
    out.push({ id: `case-${String(i + 1).padStart(3, '0')}`, scenario, expected: label, docs });
  }
  return out;
}
function getDemoCase(scenario = 'eligible') {
  if (scenario === 'minority-eligible') {
    const dob = new Date(TODAY);
    dob.setFullYear(dob.getFullYear() - 21);
    dob.setDate(dob.getDate() - 120);
    const name = 'Aarav Patel';
    return {
      id: 'demo-minority-eligible',
      scenario: 'minority-eligible',
      expected: 'ELIGIBLE',
      docs: {
        aadhaar: { name, dob: iso(dob) },
        income_certificate: { name, annual_income: 180000, issue_date: iso(addMonths(TODAY, 4)) },
        marksheet: { name, percent: 82 },
        domicile_certificate: { name, state: 'Maharashtra' },
        minority_certificate: { detected_type: 'minority_certificate', community: 'Muslim' },
      },
    };
  }
  return generate(60, 42).find(x => x.scenario === scenario);
}

module.exports = { generate, getDemoCase };
