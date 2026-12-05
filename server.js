// Zero-dependency server: `node server.js` then open http://localhost:3000
const http = require('http'), fs = require('fs'), path = require('path');
const { evaluate } = require('./engine');
const { extractApplication } = require('./extract');
const { generate, getDemoCase } = require('./gen_cases');
const schemes = [require('./scheme.json'), require('./scheme2.json'), require('./scheme_mcm.json')];
const ALLOWED_SLOTS = new Set(['aadhaar', 'income_certificate', 'marksheet', 'domicile_certificate', 'minority_certificate']);
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']);
const MAX_BODY_BYTES = 15 * 1024 * 1024;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_PROFILES = 100;
const profiles = Object.create(null); // profileId -> verified docs. Verify once, reuse for every scheme.
const OFFICIAL_MINORITIES = ['muslim', 'buddhist', 'christian', 'sikh', 'parsi', 'jain'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isPlainObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const hasAllowedSignature = base64 => {
  if (typeof base64 !== 'string' || !base64.trim() || !/^[A-Za-z0-9+/=\s]+$/.test(base64)) return false;
  const buf = Buffer.from(base64.slice(0, 32), 'base64');
  if (buf.length < 4) return false;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPdf = buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
  const isWebp = buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  return isPng || isJpg || isPdf || isWebp;
};

const validateCheckPayload = body => {
  if (!isPlainObject(body)) throw new HttpError(400, 'Request body must be a JSON object');
  const { files = {}, profileId } = body;
  if (profileId !== undefined && (typeof profileId !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(profileId))) {
    throw new HttpError(400, 'Invalid profileId');
  }
  if (!isPlainObject(files)) throw new HttpError(400, 'files must be an object');
  for (const [slot, file] of Object.entries(files)) {
    if (!ALLOWED_SLOTS.has(slot)) throw new HttpError(400, `Unsupported document slot: ${slot}`);
    if (!isPlainObject(file) || typeof file.data !== 'string' || !file.data.trim()) {
      throw new HttpError(400, `Invalid or empty file data for ${slot}`);
    }
    const approxBytes = Math.floor((file.data.length * 3) / 4);
    if (approxBytes > MAX_FILE_BYTES) {
      throw new HttpError(413, `File too large for ${slot} (maximum 5 MB)`);
    }
    if (file.media !== undefined) {
      if (typeof file.media !== 'string' || !ALLOWED_MIME.has(file.media.toLowerCase())) {
        throw new HttpError(400, `Unsupported file type for ${slot}. Upload PNG, JPG, WEBP, or PDF.`);
      }
    }
    if (!hasAllowedSignature(file.data)) {
      throw new HttpError(400, `Invalid file contents for ${slot}. Upload a valid PNG, JPG, WEBP, or PDF.`);
    }
  }
  return { files, profileId };
};

const mapError = err => {
  if (err instanceof HttpError) return { status: err.status, message: err.message };
  const msg = String(err?.message || err || '');
  if (msg.startsWith('DAILY_QUOTA_EXCEEDED') || /Gemini API error \(429\)/.test(msg)) {
    return { status: 429, message: 'AI document reader rate limit or daily quota reached. Please try the synthetic demo or retry later.' };
  }
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || /\b(timeout|timed out|aborted)\b/i.test(msg)) {
    return { status: 504, message: 'AI document reader timed out. Please try again.' };
  }
  if (
    /Gemini API error \(503\)/.test(msg) ||
    msg.includes('GEMINI_API_KEY is not set') ||
    /\b(fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|ENETUNREACH)\b/i.test(msg)
  ) {
    return { status: 503, message: 'Document extraction service is temporarily unavailable. Please try again or use the synthetic demo.' };
  }
  if (msg.startsWith('Gemini API error') || msg.includes('Unexpected Gemini response format') || msg.includes('Gemini returned invalid JSON')) {
    return { status: 502, message: 'AI document reader returned an invalid or failed response. Please try again.' };
  }
  return { status: 500, message: 'Internal server error' };
};

const getMinorityFlag = docs => {
  const cert = docs?.minority_certificate;
  if (!cert || (cert.detected_type && cert.detected_type !== 'minority_certificate')) return undefined;
  if (typeof cert.community !== 'string') return undefined;
  return OFFICIAL_MINORITIES.includes(cert.community.trim().toLowerCase()) ? 'yes' : undefined;
};
const send = (res, code, obj, extraHeaders = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...extraHeaders }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((resolve, reject) => {
  let bytes = 0;
  let oversized = false;
  const chunks = [];
  req.on('data', chunk => {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      oversized = true;
      chunks.length = 0;
      if (bytes > MAX_BODY_BYTES * 2) req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('error', reject);
  req.on('end', () => {
    if (oversized) return reject(new HttpError(413, 'Request payload too large'));
    const raw = Buffer.concat(chunks).toString('utf8');
    if (!raw.trim()) return resolve({});
    try { resolve(JSON.parse(raw)); }
    catch { reject(new HttpError(400, 'Invalid JSON request body')); }
  });
});
const runAll = docs => {
  const app = { docs };
  const minority_community = getMinorityFlag(docs);
  if (minority_community) app.minority_community = minority_community;
  return schemes.map(s => ({
    scheme: {
      id: s.id,
      name: s.name,
      required_docs: s.required_docs,
      rules: s.rules,
      ...(s.source_url ? { source_url: s.source_url } : {})
    },
    ...evaluate(app, s)
  }));
};

const server = http.createServer(async (req, res) => {
  try {
    let url;
    try { url = new URL(req.url || '/', 'http://localhost'); }
    catch { throw new HttpError(400, 'Invalid request URL'); }

    if (req.method === 'GET' && url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(path.join(__dirname, 'public/index.html'))); }
    if (req.method === 'GET' && url.pathname === '/api/demo') {
      const c = getDemoCase(url.searchParams.get('scenario') || 'eligible');
      if (!c) return send(res, 404, { error: 'unknown scenario' });
      return send(res, 200, { scenario: c.scenario, docs: c.docs, results: runAll(c.docs) });
    }
    if (req.method === 'POST' && url.pathname === '/api/check') {
      const { files, profileId } = validateCheckPayload(await readBody(req));
      const hasFiles = Object.keys(files).length > 0;
      let docs;
      if (profileId && !hasFiles) {
        if (!profiles[profileId]) throw new HttpError(404, 'Profile not found. Please upload your documents.');
        docs = profiles[profileId];
      } else {
        if (!hasFiles) throw new HttpError(400, 'No documents provided. Please upload at least one document.');
        docs = await extractApplication(files);
        if (!isPlainObject(docs)) throw new HttpError(502, 'AI document reader returned an unexpected format. Please try again.');
      }
      const id = profileId || Math.random().toString(36).slice(2, 8);
      if (!profiles[id]) {
        const keys = Object.keys(profiles);
        if (keys.length >= MAX_PROFILES) delete profiles[keys[0]];
      }
      profiles[id] = docs;
      return send(res, 200, { profileId: id, docs, results: runAll(docs) });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    const { status, message } = mapError(e);
    res.writeHead(status, { 'content-type': 'application/json', ...(status === 413 ? { connection: 'close' } : {}) });
    res.end(JSON.stringify({ error: message }));
  }
});

if (require.main === module) {
  server.listen(process.env.PORT || 3000, () => console.log('Running on http://localhost:' + (process.env.PORT || 3000)));
}

module.exports = { server, getMinorityFlag, runAll };
