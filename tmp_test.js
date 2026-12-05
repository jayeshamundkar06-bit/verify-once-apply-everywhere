const { evaluate } = require('./engine');

function runTest(name, app, scheme) {
  const result = evaluate(app, scheme);
  console.log('===', name, '===');
  console.log(JSON.stringify(result, null, 2));
}

// Base app with all required docs and fields for supported rules
const baseApp = {
  docs: {
    aadhaar: { name: 'John Doe', dob: '2000-01-01' },
    income_certificate: { annual_income: 200000, issue_date: '2025-12-01' },
    marksheet: { percent: 80 },
    domicile_certificate: { state: 'Maharashtra' }
  }
};

// Base scheme with supported rules only (from sample)
const baseScheme = {
  required_docs: ['aadhaar', 'income_certificate', 'marksheet', 'domicile_certificate'],
  rules: [
    { id: 'age', label: 'Age between 17 and 25', field: 'age', min: 17, max: 25 },
    { id: 'income', label: 'Family income at most Rs 8,00,000 a year', field: 'annual_income', max: 800000 },
    { id: 'marks', label: 'Last exam at least 60%', field: 'marks_percent', min: 60 },
    { id: 'domicile', label: 'Maharashtra domicile', field: 'state', equals: 'Maharashtra' },
    { id: 'cert_fresh', label: 'Income certificate issued within last 12 months', field: 'income_cert_age_months', max: 12 }
  ]
};

// 1. All supported rules pass, but minority status unavailable (unsupported rule added)
const scheme1 = JSON.parse(JSON.stringify(baseScheme));
scheme1.rules.push({ id: 'minority', label: 'Minority community', field: 'minority_community', equals: 'yes' });
runTest('Supported pass, missing minority', baseApp, scheme1);

// 2. All supported rules pass, but course type unavailable (unsupported rule added)
const scheme2 = JSON.parse(JSON.stringify(baseScheme));
scheme2.rules.push({ id: 'course', label: 'Professional course', field: 'course_type', equals: 'professional' });
runTest('Supported pass, missing course_type', baseApp, scheme2);

// 3. Missing required document (remove marksheet)
const appMissingDoc = JSON.parse(JSON.stringify(baseApp));
delete appMissingDoc.docs.marksheet;
runTest('Missing required document', appMissingDoc, baseScheme);

// 4. Income rule fails (set high income)
const appBadIncome = JSON.parse(JSON.stringify(baseApp));
appBadIncome.docs.income_certificate.annual_income = 900000;
runTest('Income rule fails', appBadIncome, baseScheme);
