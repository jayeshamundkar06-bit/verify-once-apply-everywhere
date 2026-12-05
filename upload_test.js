const fs = require('fs');
const path = require('path');
// Using built‑in fetch (Node >=18) – no external module needed

async function main() {
  const baseDir = path.resolve(__dirname, 'samples');
  const files = ['aadhaar.png', 'income_certificate.png', 'marksheet.png', 'domicile_certificate.png', 'minority_certificate_demo.png'];
  // The synthetic sample filenames may be different; list directory to discover actual names.
  const available = fs.readdirSync(baseDir);
  const mapping = {};
  for (const name of available) {
    if (name.toLowerCase().includes('aadhaar')) mapping['aadhaar'] = name;
    if (name.toLowerCase().includes('income')) mapping['income_certificate'] = name;
    if (name.toLowerCase().includes('marksheet')) mapping['marksheet'] = name;
    if (name.toLowerCase().includes('domicile')) mapping['domicile_certificate'] = name;
    if (name.toLowerCase().includes('minority')) mapping['minority_certificate'] = name;
  }
  const payload = { files: {} };
  for (const [key, filename] of Object.entries(mapping)) {
    const full = path.join(baseDir, filename);
    const data = fs.readFileSync(full).toString('base64');
    const ext = path.extname(filename).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.pdf' ? 'application/pdf' : 'application/octet-stream';
    payload.files[key] = { data, media: mime };
  }
  const res = await fetch('http://localhost:3000/api/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  console.log(JSON.stringify(json, null, 2));
}

main().catch(err => console.error('Error:', err));
