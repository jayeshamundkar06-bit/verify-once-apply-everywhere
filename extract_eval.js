// Clean rewrite. Measures how accurately the AI reads sample documents. ONE Gemini request per case (all its documents together).
// Windows example (one line, no space before &&):
//   set LIMIT=3&& set SAMPLES_DIR=samples_hard&& set RESULTS_FILE=results_hard.json&& node extract_eval.js
const fs = require('fs');
const path = require('path');
const { extractApplication } = require('./extract');

const SAMPLES_DIR = (process.env.SAMPLES_DIR || 'samples').trim();
const RESULTS_FILE = (process.env.RESULTS_FILE || 'results_cache.json').trim();
const LIMIT = parseInt((process.env.LIMIT || '').trim(), 10) || Infinity;
const PAUSE_MS = 13000;
const MEDIA = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', pdf: 'application/pdf' };
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const cases = JSON.parse(fs.readFileSync('cases.json', 'utf8'));
const absDir = path.resolve(SAMPLES_DIR);
const dirOk = fs.existsSync(absDir);
const caseDirs = dirOk ? fs.readdirSync(absDir).filter(d => fs.statSync(path.join(absDir, d)).isDirectory()) : [];
console.log(`[config] SAMPLES_DIR="${SAMPLES_DIR}" RESULTS_FILE="${RESULTS_FILE}" LIMIT=${LIMIT === Infinity ? 'all' : LIMIT}`);
console.log(`[config] folder ${absDir} exists=${dirOk}, case folders=${caseDirs.length}`);
if (!dirOk || !caseDirs.length) { console.error('ERROR: samples folder missing or empty. Nothing to evaluate.'); process.exit(1); }

let cache = {};
if (fs.existsSync(RESULTS_FILE)) { try { cache = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8')); } catch { cache = {}; } }

function loadFiles(caseId) {
  const files = {};
  for (const f of fs.readdirSync(path.join(absDir, caseId))) {
    const ext = f.split('.').pop().toLowerCase(); const type = f.slice(0, f.lastIndexOf('.'));
    if (MEDIA[ext]) files[type] = { data: fs.readFileSync(path.join(absDir, caseId, f)).toString('base64'), media: MEDIA[ext] };
  }
  return files;
}

(async () => {
  const todo = cases.filter(c => caseDirs.includes(c.id)).slice(0, LIMIT);
  let requests = 0, fromCache = 0, failed = 0, n = 0, ok = 0, stopped = false;
  const by = {}, misses = [];
  for (const c of todo) {
    let got = cache[c.id];
    if (got) fromCache++;
    else {
      if (requests > 0) await sleep(PAUSE_MS);
      const t0 = Date.now(); requests++;
      try {
        got = await extractApplication(loadFiles(c.id));
        console.log(`[REQUEST ${requests}] ${c.id}, model=${process.env.MODEL || 'default in extract.js'}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
        if (!got || typeof got !== 'object') throw new Error('empty result');
        cache[c.id] = got; fs.writeFileSync(RESULTS_FILE, JSON.stringify(cache, null, 1));
      } catch (e) {
        const msg = String(e.message || e);
        console.log(`[REQUEST ${requests}] ${c.id} FAILED: ${msg.slice(0, 150)}`);
        failed++;
        if (/DAILY_QUOTA|Daily AI limit|daily quota/i.test(msg)) { console.log('Daily quota reached. Stopping.'); stopped = true; break; }
        continue;
      }
    }
    for (const [doc, truth] of Object.entries(c.docs)) for (const [k, v] of Object.entries(truth)) {
      const g = got?.[doc]?.[k]; const hit = norm(g) === norm(v);
      n++; ok += hit; by[k] = by[k] || { n: 0, ok: 0 }; by[k].n++; by[k].ok += hit;
      if (!hit) misses.push(`MISS ${c.id}/${doc}.${k}: expected ${v}, got ${g}`);
    }
  }
  console.log('\nSummary:');
  console.log(`Cases processed: ${todo.length - failed - (stopped ? 0 : 0)}`);
  console.log(`Cases failed: ${failed}`);
  console.log(`Field accuracy: ${ok}/${n} (${n ? (100 * ok / n).toFixed(1) : '0.0'}%)`);
  console.log('Accuracy per field:'); for (const [k, v] of Object.entries(by)) console.log(`  ${k.padEnd(14)} ${v.ok}/${v.n}`);
  misses.slice(0, 15).forEach(m => console.log(m)); if (misses.length > 15) console.log(`...and ${misses.length - 15} more misses`);
  console.log(`Gemini requests made: ${requests}`);
  console.log(`Cases read from cache: ${fromCache}`);
})();
