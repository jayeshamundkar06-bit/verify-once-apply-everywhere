const { evaluate } = require('./engine');

function run(name, app, scheme) {
  const res = evaluate(app, scheme);
  console.log('---', name, '---');
  console.log(JSON.stringify(res, null, 2));
}

// Helper to create a base applicant (age ~21 on 2026-11-28)
function makeBaseApp() {
  return {
    docs: {
      aadhaar: { name: 'John Doe', dob: '2005-06-01' }, // age 21
      income_certificate: { name: 'John Doe', annual_income: 200000, issue_date: '2025-12-01' },
      marksheet: { name: 'John Doe', percent: 80 },
      domicile_certificate: { name: 'John Doe', state: 'Maharashtra' }
    }
  };
}

const baseScheme = {
  required_docs: ['aadhaar', 'income_certificate', 'marksheet', 'domicile_certificate'],
  rules: [
    { id: 'age', label: 'Age between 17 and 25', field: 'age', min: 17, max: 25 },
    { id: 'income', label: 'Income max 500000', field: 'annual_income', max: 500000 },
    { id: 'marks', label: 'Marks >= 60', field: 'marks_percent', min: 60 },
    { id: 'domicile', label: 'Maharashtra domicile', field: 'state', equals: 'Maharashtra' },
    { id: 'cert_fresh', label: 'Income cert fresh', field: 'income_cert_age_months', max: 12 }
  ]
};

// 1. Valid applicant + missing minority_community fact → NEEDS_REVIEW
const schemeMinority = JSON.parse(JSON.stringify(baseScheme));
schemeMinority.rules.push({ id: 'minority', label: 'Minority', field: 'minority_community', equals: 'yes' });
run('Valid + missing minority_community → NEEDS_REVIEW', makeBaseApp(), schemeMinority);

// 2. Valid applicant + missing course_type fact → NEEDS_REVIEW
const schemeCourse = JSON.parse(JSON.stringify(baseScheme));
schemeCourse.rules.push({ id: 'course', label: 'Course type', field: 'course_type', equals: 'professional' });
run('Valid + missing course_type → NEEDS_REVIEW', makeBaseApp(), schemeCourse);

// 3. Valid applicant, no extra review rules → ELIGIBLE
run('Valid applicant → ELIGIBLE', makeBaseApp(), baseScheme);

// 4. Valid applicant + income above limit → NOT_ELIGIBLE
const appHighIncome = makeBaseApp();
appHighIncome.docs.income_certificate.annual_income = 600000;
run('Valid + high income → NOT_ELIGIBLE', appHighIncome, baseScheme);

// 5. Missing required marksheet → INCOMPLETE
const appMissingMark = makeBaseApp();
delete appMissingMark.docs.marksheet;
run('Missing marksheet → INCOMPLETE', appMissingMark, baseScheme);

// 6. Income fails and minority fact missing → NOT_ELIGIBLE (failure priority)
const schemeBoth = JSON.parse(JSON.stringify(baseScheme));
schemeBoth.rules.push({ id: 'minority', label: 'Minority', field: 'minority_community', equals: 'yes' });
const appIncomeFail = makeBaseApp();
appIncomeFail.docs.income_certificate.annual_income = 600000; // fails income rule
run('Income fail + missing minority → NOT_ELIGIBLE', appIncomeFail, schemeBoth);
