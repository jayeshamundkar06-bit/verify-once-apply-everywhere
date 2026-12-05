const { extractApplication } = require('./extract');
const { evaluate } = require('./engine');
const scheme = require('./scheme.json');
const path = require('path');
const fs = require('fs');

function loadFiles(caseDir) {
  const files = {};
  const MEDIA = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', pdf: 'application/pdf' };
  for (const f of fs.readdirSync(caseDir)) {
    const ext = f.split('.').pop().toLowerCase();
    const type = f.slice(0, f.lastIndexOf('.'));
    const media = MEDIA[ext] || 'image/png';
    files[type] = { data: fs.readFileSync(path.join(caseDir, f)).toString('base64'), media };
  }
  return files;
}

(async () => {
  const caseDir = path.resolve('wrong_doc_test/case-001-swapped');
  const files = loadFiles(caseDir);
  try {
    const extracted = await extractApplication(files);
    console.log('Extracted:', JSON.stringify(extracted, null, 2));
    const verdict = evaluate({ docs: extracted }, scheme).verdict;
    console.log('Engine verdict:', verdict);
  } catch (e) {
    console.error('Error:', e);
  }
})();
