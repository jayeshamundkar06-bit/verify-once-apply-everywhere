const { extractApplication } = require('./extract');
const fs = require('fs');
const path = require('path');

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
    const result = await extractApplication(files);
    console.log('Extraction result:');
    console.log(JSON.stringify(result, null, 2));
  } catch (e) {
    console.error('Error during extraction:', e);
  }
})();
