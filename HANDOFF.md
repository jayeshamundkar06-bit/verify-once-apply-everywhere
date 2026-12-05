# Project handoff: "Verify once, apply everywhere" (Homingo Hackathon, problem B2)

Read this whole file first. It is written so any AI coding agent (Antigravity, Claude, etc.) can continue the project.

## Who and what
- Owner: Jayesh, B.Sc. IT graduate, first hackathon. Knows Java, JavaScript, React, Node.js, Python. Explain things simply.
- Hackathon: Homingo Hackathon Edition 01. Submissions close **6 Dec 2026**.
- Problem B2, "AI for the government office": systems that verify a person once and reuse it everywhere, check applications against the rules in minutes, or guide a citizen from first question to approval.
- Judges look for: (1) works live on a real problem, (2) evidence: results were MEASURED, (3) ambition: took on the hard part, (4) company potential.
- Rule: no model training needed. Use APIs. Real data is private, so use SAMPLE data and show how it would connect.

## What this project is
A citizen uploads documents once (Aadhaar-style ID, income certificate, marksheet, domicile certificate). An AI model READS them into fields. A plain rule engine DECIDES eligibility for several schemes at once and explains why. Verdicts: ELIGIBLE, NOT_ELIGIBLE, INCOMPLETE, NEEDS_REVIEW.
Design principle: the AI only extracts. The rules decide. This keeps decisions auditable.

## Files
- `engine.js`: rule engine. `evaluate(app, scheme)` -> verdict + reasons. Handles missing docs, rule failures, name mismatch across docs (order-insensitive).
- `scheme.json`, `scheme2.json`: two SAMPLE schemes (rules are made up). Replace/add real ones.
- `extract.js`: sends a document image/PDF to the Gemini API, returns JSON fields. Needs env var `GEMINI_API_KEY` (loaded from `.env`). Optional `MODEL` (default `gemini-3.8-flash`).
- `server.js`: zero-dependency Node server. Routes: `GET /`, `GET /api/demo?scenario=...`, `POST /api/check`.
- `public/index.html`: simple UI (demo buttons + upload form + result cards).
- `gen_cases.js`: 60 synthetic applications with known correct verdicts. `cases.json` is its output.
- `eval.js`: engine accuracy on synthetic cases (currently 60/60; expected because cases are built to match the rules).
- `make_samples.py`: draws fake watermarked certificate PNGs into `samples/` (needs `pip install pillow`).
- `extract_eval.js`: the HEADLINE NUMBER. Reads `samples/` with the AI and reports field accuracy vs truth.

## Run
```
node eval.js                     # engine check, no key needed
node server.js                   # open http://localhost:3000, try "Run demo"
# Create .env with GEMINI_API_KEY=...
python3 make_samples.py          # once
node extract_eval.js             # measure extraction accuracy
```

## Status
- [x] Rule engine + 2 sample schemes
- [x] Synthetic cases + engine eval
- [x] Zero-dependency server + demo UI
- [x] Sample document generator + extraction eval script (NOT yet run with a real API key)
- [x] Run `extract_eval.js` and record the real accuracy numbers (130/130 fields, 100.0% on gemini-3.5-flash, documented in EVAL_RESULTS.md)
- [ ] Test the upload flow in the UI with the PNGs in `samples/` using a real API key
- [ ] Fix extraction mistakes found by the eval (improve prompt in `extract.js`, handle blur/rotation)
- [ ] Replace sample rules with 1-2 REAL public schemes (cite the official rule pages in `scheme*.json`)
- [ ] "Guide the citizen": for NOT_ELIGIBLE / INCOMPLETE, show a clear next step (what to fix, where to get the document)
- [ ] Hindi/Marathi output for reasons (judges like reach)
- [ ] Deploy publicly (Render or Railway for the Node server; set GEMINI_API_KEY as a secret, never commit it)
- [ ] 2-minute demo video + README with: problem, who uses it, measured results, how it scales (officer-side dashboard, other schemes)

## Constraints for the agent
- Keep it zero-dependency or minimal; the owner is new to this. Explain any new tool in one or two sentences.
- NEVER use real Aadhaar numbers or real people's documents. Synthetic only.
- Never hard-code or commit API keys.
- Do not claim accuracy numbers that were not actually measured.
- Priority order: measured accuracy > working live demo > polish > extra features.
