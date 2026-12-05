// Deterministic rule engine: LLM extracts facts, THIS decides. Keeps verdicts auditable.
const monthsBetween = (a, b) => (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) - (b.getDate() < a.getDate() ? 1 : 0);
const ageOn = (dob, t) => { let a = t.getFullYear() - dob.getFullYear(); const m = t.getMonth() - dob.getMonth(); if (m < 0 || (m === 0 && t.getDate() < dob.getDate())) a--; return a; };
const tokens = s => (s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
// order-insensitive: Indian documents often put the surname first
const nameSim = (a, b) => { const A = new Set(tokens(a)), B = new Set(tokens(b)); const i = [...A].filter(x => B.has(x)).length; const u = new Set([...A, ...B]).size; return u ? i / u : 0; };

const DOC_INFO = {
  aadhaar: { name: 'Aadhaar', office: 'UIDAI portal (myaadhaar.uidai.gov.in) or an Aadhaar Seva Kendra' },
  income_certificate: { name: 'income certificate', office: 'your Tahsil office or state citizen portal' },
  marksheet: { name: 'marksheet', office: 'your school/college or state education board' },
  domicile_certificate: { name: 'domicile certificate', office: 'your Tahsil / SDM office or state citizen portal' },
  minority_certificate: { name: 'minority certificate', office: 'your Tahsil / SDM office or state citizen portal' }
};

function makeReason(reason, fix) {
  const item = new String(reason);
  item.fix = fix;
  return item;
}

function result(verdict, items, facts) {
  const fixes = items.map(x => x.fix || '');
  const out = {
    verdict,
    reasons: items,
    fixes,
    fix: fixes[0] || ''
  };
  if (facts !== undefined) out.facts = facts;
  return out;
}

function parseValidDate(str) {
  if (typeof str !== 'string' || !str.trim()) return null;
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

function buildFacts(app, today) {
  const d = app?.docs || {};
  const dob = parseValidDate(d.aadhaar?.dob);
  const issueDate = parseValidDate(d.income_certificate?.issue_date);
  const facts = {
    age: dob ? ageOn(dob, today) : undefined,
    annual_income: d.income_certificate?.annual_income,
    marks_percent: d.marksheet?.percent,
    state: d.domicile_certificate?.state,
    income_cert_age_months: issueDate ? monthsBetween(issueDate, today) : undefined,
  };
  // Propagate the minority community flag from the extraction layer (if present) into the facts used for rule evaluation.
  if (app?.minority_community) {
    facts.minority_community = app.minority_community;
  }
  return facts;
}

function checkRules(facts, scheme) {
  const failed = [];
  const reviewNeeded = [];

  for (const r of scheme.rules) {
    const v = facts[r.field];

    // Missing or invalid numeric fact -> cannot evaluate, needs manual review
    const needsNumber = r.min !== undefined || r.max !== undefined;
    if (v === undefined || v === null || (needsNumber && (typeof v !== 'number' || !Number.isFinite(v)))) {
      reviewNeeded.push(makeReason(
        `Cannot evaluate rule: ${r.label} (missing data)`,
        `The required information (${r.field}) was not extracted. Manual review is needed.`
      ));
      continue;
    }
    const bad = (r.min !== undefined && v < r.min) || (r.max !== undefined && v > r.max) || (r.equals !== undefined && v !== r.equals);
    if (bad) {
      let fix = `Rule requirement not met: ${r.label}. Check other schemes below.`;
      if (r.field === 'income_cert_age_months') {
        fix = `Your income certificate is ${v} months old. Get a fresh one from your Tahsil office; it must be under 12 months.`;
      } else if (r.field === 'annual_income') {
        const inc = Number(v).toLocaleString('en-IN');
        const lim = Number(r.max).toLocaleString('en-IN');
        fix = `Your family income is Rs ${inc}, above the Rs ${lim} limit for this scheme. Check other schemes below.`;
      } else if (r.field === 'marks_percent') {
        fix = `Your marks of ${v}% are below the required ${r.min}% minimum for this scheme. Check other schemes below.`;
      } else if (r.field === 'age') {
        if (r.min !== undefined && v < r.min) fix = `Your age (${v} years) is below the minimum required age of ${r.min} years for this scheme. Check other schemes below.`;
        else if (r.max !== undefined && v > r.max) fix = `Your age (${v} years) is above the maximum allowed age of ${r.max} years for this scheme. Check other schemes below.`;
        else fix = `Your age (${v} years) does not meet this scheme's age criteria. Check other schemes below.`;
      } else if (r.field === 'state') {
        fix = `Your domicile state is ${v}. This scheme requires domicile in ${r.equals}. Check schemes available for your state.`;
      }
      failed.push(makeReason(`Rule failed: ${r.label} (found ${v})`, fix));
    }
  }

  return { failed, reviewNeeded };
}

function evaluate(app, scheme, today = new Date('2026-11-21')) {
  const d = app.docs;
  // 1. Missing required documents (still evaluate available facts for known rule failures)
  const missing = Array.isArray(scheme.required_docs) ? scheme.required_docs.filter(k => !d[k]) : [];
  if (missing.length) {
    const items = missing.map(k => {
      const doc = DOC_INFO[k] || { name: k.replace(/_/g, ' '), office: 'the issuing office' };
      return makeReason(`Missing document: ${k}`, `Upload your ${doc.name}. You can get it from ${doc.office}.`);
    });
    const facts = buildFacts(app, today);
    const { failed } = checkRules(facts, scheme);
    return result('INCOMPLETE', [...items, ...failed], facts);
  }

  // 2. Wrong document type (detected_type differs)
  const mismatches = [];
  for (const [k, v] of Object.entries(d)) {
    if (v && v.detected_type && v.detected_type !== k) {
      const doc = DOC_INFO[k] || { name: k.replace(/_/g, ' '), office: 'the issuing office' };
      mismatches.push(makeReason(`Wrong document type in ${k} box: detected as ${v.detected_type}`, `The file in the ${doc.name} box looks like a ${v.detected_type.replace('_', ' ')}. Please upload your ${doc.name} there.`));
    }
  }
  if (mismatches.length) return result('WRONG_DOCUMENT', mismatches);

  // 3. Rule failures
  const facts = buildFacts(app, today);
  const { failed, reviewNeeded } = checkRules(facts, scheme);

  if (failed.length) return result('NOT_ELIGIBLE', failed, facts);
if (reviewNeeded.length) return result('NEEDS_REVIEW', reviewNeeded, facts);
  const base = d.aadhaar?.name;
  const namedDocs = Object.entries(d).filter(([k, v]) => k !== 'aadhaar' && v && typeof v.name === 'string' && v.name.trim());
  if ((!base || !String(base).trim()) && namedDocs.length) {
    return result('NEEDS_REVIEW', [makeReason(
      'Cannot verify name consistency (Aadhaar name missing)',
      'Your name could not be read from Aadhaar. Manual review is needed or upload a clearer Aadhaar image.'
    )], facts);
  }
  const odd = namedDocs.filter(([, v]) => nameSim(base, v.name) < 0.99).map(([k, v]) => {
    const doc = DOC_INFO[k]?.name || k.replace(/_/g, ' ');
    return makeReason(
      `Name on ${k} ("${v.name}") does not match Aadhaar ("${base}")`,
      `The name on ${doc} doesn't match your Aadhaar. Get it corrected, or upload a document that matches.`
    );
  });
  if (odd.length) return result('NEEDS_REVIEW', odd, facts);
  return result(
    'ELIGIBLE',
    [makeReason('All rules satisfied, documents consistent', 'You meet all eligibility criteria for this scheme. Proceed to apply.')],
    facts
  );
}
module.exports = { evaluate, ageOn, monthsBetween, nameSim };
