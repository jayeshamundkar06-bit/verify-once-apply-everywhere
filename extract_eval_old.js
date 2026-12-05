// At start: print configuration and diagnostics
const fs = require('fs');
// If SKIP_GEMINI is set (default true), override extractApplication to avoid real API calls
const SKIP_GEMINI = process.env.SKIP_GEMINI !== '0';
if (SKIP_GEMINI) {
  // eslint-disable-next-line no-inner-declarations
  async function extractApplication(files) {
    // Return empty object to simulate no extraction
    return {};
  }
}

const SAMPLES_DIR = (process.env.SAMPLES_DIR || 'samples').trim();
const RESULTS_FILE = (process.env.RESULTS_FILE || 'results.json').trim();
const LIMIT_ENV = (process.env.LIMIT || '').trim();
const LIMIT = LIMIT_ENV ? parseInt(LIMIT_ENV, 10) : undefined;

const absSamplesDir = path.resolve(SAMPLES_DIR);
const folderExists = fs.existsSync(SAMPLES_DIR);
let caseFolders = [];
let pngCount = 0;
if (folderExists) {
  caseFolders = fs.readdirSync(SAMPLES_DIR).filter(name => {
    const full = path.join(SAMPLES_DIR, name);
    return fs.statSync(full).isDirectory();
  });
  for (const cf of caseFolders) {
    const files = fs.readdirSync(path.join(SAMPLES_DIR, cf)).filter(f => f.toLowerCase().endsWith('.png'));
    pngCount += files.length;
  }
}
if (!folderExists) {
  console.error('ERROR: Samples folder does not exist.');
  process.exit(1);
}
if (caseFolders.length === 0) {
  console.error('ERROR: No case folders found in samples directory.');
  process.exit(1);
}

let cache = {};
if (fs.existsSync(RESULTS_FILE)) {
  try {
    cache = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8'));
  } catch (e) {
    cache = {};
  }
}

function saveCache() {
  fs.writeFileSync(RESULTS_FILE, JSON.stringify(cache, null, 2));
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const allCases = JSON.parse(fs.readFileSync('cases.json'));
const casesWithSamples = allCases.filter(c => fs.existsSync(`${SAMPLES_DIR}/${c.id}`));
const limitVal = process.env.LIMIT || process.argv[2];
const limit = limitVal ? parseInt(limitVal, 10) : casesWithSamples.length;
const cases = casesWithSamples.slice(0, limit);

// Diagnostics output
console.log(`[SAMPLES_DIR] "${SAMPLES_DIR}"`);
console.log(`RESULTS_FILE = ${RESULTS_FILE}`);
console.log(`LIMIT = ${limit}`);
console.log(`Absolute path: ${absSamplesDir}`);
console.log(`Folder exists: ${folderExists}`);
console.log(`Case folders found: ${caseFolders.length}`);
console.log(`PNG files found: ${pngCount}`);

let n = 0, ok = 0;
const by = {};
const missLines = [];
let processedCases = 0;
let failedCases = 0;
let totalDocs = 0;

// logging counters
let requestCount = 0;
let cacheReadCount = 0;
let requestId = 0;
const modelName = process.env.MODEL || 'gemini-3.5-flash';

(async () => {
  for (const c of cases) {
    let gotCase = cache[c.id];
    let fromApi = false;

    if (gotCase) {
      cacheReadCount++;
    }

    if (!gotCase) {
      const files = {};
      for (const doc of Object.keys(c.docs)) {
        const f = `${SAMPLES_DIR}/${c.id}/${doc}.png`;
        if (fs.existsSync(f)) {
          const ext = f.split('.').pop().toLowerCase();
          const media = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', pdf: 'application/pdf' }[ext] || 'image/png';
          files[doc] = { data: fs.readFileSync(f).toString('base64'), media };
        }
      }

      if (!Object.keys(files).length) continue;

      try {
        requestId++;
        const start = Date.now();
        gotCase = await extractApplication(files);
        const duration = ((Date.now() - start) / 1000).toFixed(2);
        console.log(`[REQUEST ${requestId}] ${c.id}, ${modelName}, ${duration}s`);
        requestCount++;
        cache[c.id] = gotCase;
        saveCache();
        fromApi = true;
      } catch (e) {
        if (e.message && e.message.includes('DAILY_QUOTA_EXCEEDED')) {
          console.error('\nDAILY QUOTA EXCEEDED: Google Gemini daily quota limit reached.');
          process.exit(1);
        }
        failedCases++;
        continue;
      }
    }

    processedCases++;

    for (const [doc, truth] of Object.entries(c.docs)) {
      const f = `${SAMPLES_DIR}/${c.id}/${doc}.png`;
      if (!fs.existsSync(f)) continue;
      totalDocs++;
      const gotDoc = (gotCase && gotCase[doc]) || {};
      for (const [k, v] of Object.entries(truth)) {
        const hit = norm(gotDoc[k]) === norm(v);
        n++;
        ok += hit;
        by[k] = by[k] || { n: 0, ok: 0 };
        by[k].n++;
        by[k].ok += hit;
        if (!hit) {
          missLines.push(`MISS ${c.id}/${doc}.${k}: expected ${v}, got ${gotDoc[k]}`);
        }
      }
    }

    if (fromApi) {
      await sleep(13000);
    }
  }

  const accuracyPct = n > 0 ? (100 * ok / n).toFixed(1) : '0.0';
  console.log('Summary:');
  console.log(`Cases processed: ${processedCases}`);
  console.log(`Documents processed: ${totalDocs}`);
  console.log(`Cases failed: ${failedCases}`);
  console.log(`Field accuracy: ${ok}/${n} (${accuracyPct}%)`);
  console.log('Accuracy per field:');
  for (const [k, v] of Object.entries(by)) {
    console.log(`  ${k.padEnd(14)} ${v.ok}/${v.n}`);
  }

  console.log(`Gemini requests made: ${requestCount}`);
  console.log(`Cases read from cache: ${cacheReadCount}`);

  if (missLines.length > 0) {
    console.log('\nMisses:');
    for (const m of missLines) {
      console.log(`  ${m}`);
    }
  }
})();
