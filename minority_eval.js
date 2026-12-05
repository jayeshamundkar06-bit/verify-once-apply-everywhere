// Engine‑integration tests for the minority‑community rule (no Gemini calls)
// ---------------------------------------------------------------
// This file is deliberately separate from the existing `eval.js` suite.
// It loads synthetic cases, builds a deterministic mock extraction result,
// and feeds the data to `engine.evaluate` using the real MCM scheme.
// ---------------------------------------------------------------

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { evaluate } = require('./engine');
const { server, runAll } = require('./server');
const { getDemoCase } = require('./gen_cases');
const scheme = require('./scheme_mcm.json');
const cases = require('./minority_cases.json');

// Official list of notified minority communities – copied from extract.js
const OFFICIAL = ['muslim', 'buddhist', 'christian', 'sikh', 'parsi', 'jain'];

/**
 * Minimal mock extraction.
 * It copies the raw document fields the engine needs and creates a top‑level
 * `minority_community` flag only when the community string matches one of the
 * official entries (case‑insensitive).
 */
function mockExtract(docs) {
  // The engine only reads `app.docs` for demographic fields; we can simply
  // expose the same structure.
  const app = { docs };
  const cert = docs.minority_certificate;
  if (cert && typeof cert.community === 'string') {
    const normalized = cert.community.trim().toLowerCase();
    if (OFFICIAL.includes(normalized)) {
      // Recognised community → the rule expects the value "yes"
      app.minority_community = 'yes';
    }
    // All other values are ignored – the engine will treat the fact as missing.
  }
  return app;
}

let ok = 0;
const total = cases.length;
cases.forEach(c => {
  const app = mockExtract(c.docs);

  const got = evaluate(app, scheme).verdict;
  const pass = got === c.expected;
  if (pass) ok++;
  else console.log(`MISS ${c.id} [${c.scenario}] expected ${c.expected}, got ${got}`);
});

console.log(`\nMinority tests: ${ok}/${total} (${((100 * ok) / total).toFixed(1)}%)`);
if (ok !== total) process.exit(1);

function postJson(port, urlPath, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function runUploadRegressionTest() {
  // 1. Verify frontend UI includes minority_certificate input and sends it to /api/check
  const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
  assert(html.includes('id="minority_certificate"'), 'public/index.html missing minority_certificate input');
  assert(/['"]minority_certificate['"]/.test(html) && html.includes("fetch('/api/check'"), 'public/index.html must send minority_certificate to /api/check');

  // 2. Build upload payload matching public/index.html using synthetic sample docs + synthetic minority certificate
  const files = {};
  for (const f of fs.readdirSync(path.join(__dirname, 'samples', 'case-009'))) {
    const slot = f.replace(/\.png$/i, '');
    files[slot] = {
      data: fs.readFileSync(path.join(__dirname, 'samples', 'case-009', f)).toString('base64'),
      media: 'image/png'
    };
  }
  const minorityDemoPath = path.join(__dirname, 'samples', 'minority_certificate_demo.png');
  files.minority_certificate = {
    data: fs.readFileSync(minorityDemoPath).toString('base64'),
    media: 'image/png'
  };

  // 3. Intercept Gemini HTTP calls so regression runs deterministically offline
  if (!process.env.GEMINI_API_KEY) process.env.GEMINI_API_KEY = 'synthetic-test-key';
  const origFetch = global.fetch;
  let capturedParts = null;

  global.fetch = async (url, opts) => {
    assert(String(url).includes('generativelanguage.googleapis.com'), `Unexpected fetch URL: ${url}`);
    const reqJson = JSON.parse(opts.body);
    capturedParts = reqJson.contents[0].parts;
    const hasMinority = capturedParts.some(p => p.text === 'DOCUMENT TYPE: minority_certificate');
    const extracted = {
      aadhaar: { detected_type: 'aadhaar', name: 'Priya Kulkarni', dob: '2003-04-10' },
      income_certificate: { detected_type: 'income_certificate', name: 'Priya Kulkarni', annual_income: 216000, issue_date: '2026-06-01' },
      marksheet: { detected_type: 'marksheet', name: 'Priya Kulkarni', percent: 82 },
      domicile_certificate: { detected_type: 'domicile_certificate', name: 'Priya Kulkarni', state: 'Maharashtra' }
    };
    if (hasMinority) {
      extracted.minority_certificate = { detected_type: 'minority_certificate', community: 'Muslim' };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(extracted) }] } }]
      })
    };
  };

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();

    // 4. Upload WITH synthetic minority certificate -> MCM-2024 must recognize it and be ELIGIBLE
    const resWith = await postJson(port, '/api/check', { files });
    assert.strictEqual(resWith.status, 200);
    assert(capturedParts, 'Gemini request parts not captured');

    const mcLabelIdx = capturedParts.findIndex(p => p.text === 'DOCUMENT TYPE: minority_certificate');
    assert(mcLabelIdx !== -1, 'minority_certificate slot missing from Gemini request');
    assert.strictEqual(capturedParts[mcLabelIdx + 1].inlineData.mimeType, 'image/jpeg', 'Should detect actual JPEG bytes of minority_certificate_demo.png');

    const promptText = capturedParts[capturedParts.length - 1].text;
    assert.strictEqual(promptText.match(/Extract the required fields for each document:/g).length, 1, 'Prompt must not contain duplicated field extraction instructions');
    assert(promptText.includes('- minority_certificate: detected_type, community'), 'Prompt must request detected_type and community for minority_certificate');

    assert.deepStrictEqual(resWith.body.docs.minority_certificate, {
      detected_type: 'minority_certificate',
      community: 'Muslim'
    });
    const mcmWith = resWith.body.results.find(r => r.scheme.id === 'MCM-2024');
    assert(mcmWith, 'MCM-2024 result missing');
    assert.strictEqual(mcmWith.verdict, 'ELIGIBLE', `Expected ELIGIBLE, got ${mcmWith.verdict}: ${JSON.stringify(mcmWith.reasons)}`);

    // 5. Upload WITHOUT minority certificate -> MCM-2024 must still report Missing document: minority_certificate
    const filesWithout = { ...files };
    delete filesWithout.minority_certificate;
    const resWithout = await postJson(port, '/api/check', { files: filesWithout });
    assert.strictEqual(resWithout.status, 200);
    const mcmWithout = resWithout.body.results.find(r => r.scheme.id === 'MCM-2024');
    assert.strictEqual(mcmWithout.verdict, 'INCOMPLETE');
    assert(mcmWithout.reasons.includes('Missing document: minority_certificate'), `Expected Missing document: minority_certificate, got ${JSON.stringify(mcmWithout.reasons)}`);

    // 6. Demo case with annual income Rs 255,000 and missing minority certificate:
    //    must show INCOMPLETE AND surface the known income violation (limit Rs 250,000),
    //    and must become NOT_ELIGIBLE (never ELIGIBLE) once minority_certificate is added.
    const demoEligible = getDemoCase('eligible');
    assert.strictEqual(demoEligible.docs.income_certificate.annual_income, 255000);
    const demoMissingMcm = runAll(demoEligible.docs).find(r => r.scheme.id === 'MCM-2024');
    assert.strictEqual(demoMissingMcm.verdict, 'INCOMPLETE');
    assert(demoMissingMcm.reasons.some(r => String(r) === 'Missing document: minority_certificate'));
    assert(demoMissingMcm.reasons.some(r => String(r).includes('Family income') && String(r).includes('255000')), `Expected known income violation in INCOMPLETE reasons, got ${JSON.stringify(demoMissingMcm.reasons)}`);
    assert(demoMissingMcm.fixes.some(f => f.includes('2,55,000') && f.includes('2,50,000')), `Expected Rs 2,55,000 vs Rs 2,50,000 limit fix, got ${JSON.stringify(demoMissingMcm.fixes)}`);

    const demoWithMinority = runAll({
      ...demoEligible.docs,
      minority_certificate: { detected_type: 'minority_certificate', community: 'Muslim' }
    }).find(r => r.scheme.id === 'MCM-2024');
    assert.strictEqual(demoWithMinority.verdict, 'NOT_ELIGIBLE', `Expected NOT_ELIGIBLE once minority_certificate added, got ${demoWithMinority.verdict}`);

    assert(html.includes("String(txt).startsWith('Rule failed:')") && html.includes('Known eligibility violations'), 'public/index.html must display known eligibility violations on INCOMPLETE cards');

    console.log('Upload regression test (synthetic minority certificate): PASS');
  } finally {
    global.fetch = origFetch;
    await new Promise(resolve => server.close(resolve));
  }
}

runUploadRegressionTest().catch(err => {
  console.error('Upload regression test FAILED:', err);
  process.exit(1);
});
