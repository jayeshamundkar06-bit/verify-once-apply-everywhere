// Test runner: missing fact scenario (no code changes to production)
// ---------------------------------------------------------------
// This script creates a synthetic application where all required documents are present
// but a fact needed by a scheme rule is deliberately omitted (set to null).
// Expected engine behavior: the rule cannot be evaluated, so the verdict should be "NEEDS_REVIEW".
// ---------------------------------------------------------------

const { evaluate } = require('./engine');
const scheme = require('./scheme_mcm.json');
const { generate } = require('./gen_cases');

// Get a single base case (eligible) and deep‑clone its docs
const baseCase = generate(1, 123)[0];
const app = { docs: JSON.parse(JSON.stringify(baseCase.docs)) };

// Ensure every required document for the MCM scheme is present
app.docs.minority_certificate = { community: 'Muslim' }; // synthetic minority cert
// Propagate the recognized community flag expected by the engine
app.minority_community = 'yes';

// Delete a rule‑fact (annual_income) while keeping the document itself
if (app.docs.income_certificate) {
  delete app.docs.income_certificate.annual_income; // makes facts.annual_income undefined
}

const result = evaluate(app, scheme);
console.log('Missing‑fact test result:', result.verdict);
if (result.verdict !== 'NEEDS_REVIEW') {
  console.error('❌ Unexpected verdict – expected NEEDS_REVIEW');
  console.error('Full result:', JSON.stringify(result, null, 2));
  process.exit(1);
}
console.log('✅ Verdict as expected');
