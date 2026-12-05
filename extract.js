// Reads document images/PDFs with Google Gemini and returns structured fields.
// Use SYNTHETIC documents only (never real Aadhaar).
const fs = require('fs');
const path = require('path');

// Simple zero-dependency .env loader so GEMINI_API_KEY is loaded automatically
function loadEnv() {
  const envPath = path.resolve(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx !== -1) {
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}
loadEnv();

const FIELDS = {
  aadhaar: 'name, dob (YYYY-MM-DD)',
  income_certificate: 'name, annual_income (number in INR), issue_date (YYYY-MM-DD)',
  marksheet: 'name, percent (number)',
  domicile_certificate: 'name, state',
  minority_certificate: 'community'
};


function getRetryDelay(j, status) {
  if (status === 503) return 10000;
  const msg = j?.error?.message || '';
  if (msg.includes('per day limit exceeded') || msg.includes('RequestsPerDay') || (j?.error?.details && JSON.stringify(j.error.details).includes('RequestsPerDay'))) {
    return null;
  }
  const details = j?.error?.details || [];
  for (const d of details) {
    if (d?.retryDelay) {
      const sec = parseFloat(d.retryDelay);
      if (!isNaN(sec)) {
        if (sec > 60) return null;
        return Math.ceil((sec + 2) * 1000);
      }
    }
  }
  const match = msg.match(/retry in\s+([\d.]+)s/i);
  if (match) {
    const sec = parseFloat(match[1]);
    if (!isNaN(sec)) {
      if (sec > 60) return null;
      return Math.ceil((sec + 2) * 1000);
    }
  }
  return 15000;
}

async function callGemini(parts) {
  loadEnv();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set. Please create a .env file with GEMINI_API_KEY=your_key');
  }

  const model = process.env.MODEL || 'gemini-3.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const body = {
    contents: [{ parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  };

  const maxRetries = 5;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let res, j;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
      j = await res.json().catch(() => ({}));
    } catch (err) {
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 10000));
        continue;
      }
      throw err;
    }

    if (!res.ok) {
      const msg = j?.error?.message || '';
      if (msg.includes('per day limit exceeded') || msg.includes('RequestsPerDay') || (j?.error?.details && JSON.stringify(j.error.details).includes('RequestsPerDay'))) {
        throw new Error(`DAILY_QUOTA_EXCEEDED: ${msg}`);
      }
      if ((res.status === 429 || res.status === 503) && attempt < maxRetries) {
        const delay = getRetryDelay(j, res.status);
        if (delay !== null) {
          await new Promise(r => setTimeout(r, delay));
          continue;
        }
      }
      throw new Error(`Gemini API error (${res.status}): ${JSON.stringify(j)}`);
    }

    const text = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
    if (!text) {
      throw new Error(`Unexpected Gemini response format: ${JSON.stringify(j)}`);
    }

    try {
      return JSON.parse(text.replace(/```json|```/g, '').trim());
    } catch {
      throw new Error('Gemini returned invalid JSON');
    }
  }
}

function detectMimeType(base64, fallback = 'image/png') {
  if (typeof base64 === 'string' && base64.length >= 8) {
    const head = Buffer.from(base64.slice(0, 16), 'base64');
    if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
    if (head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'image/png';
    if (head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return 'application/pdf';
  }
  return fallback || 'image/png';
}

async function extractApplication(files = {}) {
  const types = Object.keys(files);
  if (!types.length) return {};

  const parts = [];
  for (const [type, f] of Object.entries(files)) {
    parts.push({ text: `DOCUMENT TYPE: ${type}` });
    parts.push({
      inlineData: {
        mimeType: detectMimeType(f.data, f.media),
        data: f.data,
      },
    });
  }

  let prompt = `This citizen application contains ${types.length} document(s): ${types.join(', ')}.\n`;
  // Identify actual document type for each slot.
  prompt += `For each document, include a field "detected_type" indicating the identified type. Possible values: aadhaar, income_certificate, marksheet, domicile_certificate, minority_certificate, other.\n`;
  // Extract fields only if detected_type matches the expected slot.
  prompt += `If the "detected_type" equals the expected slot name, extract the required fields; otherwise set all fields (except detected_type) to null.\n`;
  prompt += `Extract the required fields for each document:\n`;
  for (const t of types) {
    const fdesc = FIELDS[t] || 'all fields';
    prompt += `- ${t}: detected_type, ${fdesc}\n`;
  }
  prompt += `\nStrict Formatting Rules:\n`;
  prompt += `1. name: Extract in English letters only. If bilingual (e.g. 'Neha More / नेहा मोरे'), extract ONLY the English name ('Neha More'). If order is 'LAST FIRST', keep the English words as printed.\n`;
  prompt += `2. dates (dob, issue_date): Convert to strict YYYY-MM-DD format (e.g. '21/05/2026', '21 May 2026', '21-May-2026' -> '2026-05-21').\n`;
  prompt += `3. annual_income: Extract as a plain integer in rupees without currency symbols, commas, or words (e.g. 'Rs. 2,55,000/-' or '2.55 Lakh' -> 255000).\n`;
  prompt += `4. percent: Extract as a plain number without percent sign or grades (e.g. '71%', '71.00%' -> 71 or 71.0).\n`;
  prompt += `5. state: Standard English state name (e.g. 'Maharashtra').\n`;
  prompt += `6. community: Extract the minority community name printed on the certificate (e.g. 'Muslim', 'Buddhist', 'Christian', 'Sikh', 'Parsi', 'Jain').\n`;
  prompt += `7. Reply with ONLY a valid JSON object whose top-level keys are the exact document slots (${types.join(', ')}), each value being an object that includes "detected_type" and the extracted fields (or nulls). Use null for any field you cannot read clearly; never guess.`;
  parts.push({ text: prompt });

  return callGemini(parts);
}

async function extractBuffer(docType, base64, media) {
  const prompt = `This is a ${docType} issued by an Indian government office. Extract the following fields: ${FIELDS[docType]}.
Strict formatting rules:
- name: English letters only (ignore Devanagari/regional scripts).
- dates (dob, issue_date): Strict YYYY-MM-DD format.
- annual_income: Plain integer in INR (e.g. 255000).
- percent: Plain number (e.g. 71).
- state: English state name.
Reply with ONLY a valid JSON object matching these field names. Use null for any field you cannot read clearly; never guess.`;

  const parts = [
    {
      inlineData: {
        mimeType: media || 'image/png',
        data: base64,
      },
    },
    { text: prompt },
  ];
  const result = await callGemini(parts);
  // Map verified minority community to a simple flag used by the engine.
  // Only the six notified communities are considered a valid match.
  const communityVal = docType === 'minority_certificate'
    ? result?.community
    : result?.minority_certificate?.community;
  if (typeof communityVal === 'string' && communityVal.trim()) {
    const community = communityVal.trim().toLowerCase();
    const allowed = ['muslim', 'buddhist', 'christian', 'sikh', 'parsi', 'jain'];
    if (allowed.includes(community)) {
      // Expose a top‑level fact for rule evaluation.
      result.minority_community = 'yes';
    } else {
      // Unrecognised community – leave undefined so engine marks it NEEDS_REVIEW.
    }
  }
  return result;
}

async function extractDoc(docType, filePath) {
  const ext = filePath.split('.').pop().toLowerCase();
  const media = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', pdf: 'application/pdf' }[ext] || 'image/png';
  return extractBuffer(docType, fs.readFileSync(filePath).toString('base64'), media);
}

module.exports = { extractDoc, extractBuffer, extractApplication };
