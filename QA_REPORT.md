# End-to-End QA Audit Report — Verify Once, Apply Everywhere

**Audit Date:** 2026-12-03  
**Project Directory:** `C:\Users\Jayesh\Downloads\Hackton`  
**Target URL:** `http://localhost:3000`  
**Final Status:** **READY WITH LIMITATIONS**

---

## 1. Overall Project Health

The core application—single-page frontend (`public/index.html`), HTTP server (`server.js`), Gemini document extractor (`extract.js`), and deterministic eligibility engine (`engine.js`)—is structurally sound after fixing the confirmed bugs uncovered during this audit. All automated syntax checks, rule-engine evaluations, minority-certificate regression tests, missing-fact tests, and mocked-Gemini API security/validation checks pass.

**Why `READY WITH LIMITATIONS` (instead of `READY`):**
1. **Live Gemini API daily quota is exhausted (`DAILY_QUOTA_EXCEEDED`)**, so live browser-to-Gemini extraction on uploaded images could not be re-executed after the final fixes (backend `/api/check` was verified end-to-end with mocked Gemini HTTP responses).
2. **An earlier `node server.js` process was already listening on port `3000` (`EADDRINUSE`)** prior to our edits; that process must be restarted so `http://localhost:3000` serves the updated `server.js`, `engine.js`, and `extract.js` code (it already serves the updated `public/index.html` from disk).
3. **Final live-browser re-check after the last two frontend edits** (client-side `invalid_test.txt` rejection + `[hidden] { display: none !important; }` CSS rule) could not complete in the browser subagent because the `flash` browser subagent hit `RESOURCE_EXHAUSTED` (429 quota); those behaviors were verified via Node `vm` execution and DOM/CSS inspection instead.

---

## 2. Features Inspected

- **Project & Configuration Files:** `package.json`, `.gitignore`, `server.js`, `engine.js`, `extract.js`, `public/index.html`, `scheme.json`, `scheme2.json`, `scheme_mcm.json`, `gen_cases.js`, `cases.json`, `minority_cases.json`, `eval.js`, `minority_eval.js`, `missing_fact_eval.js`, `extract_eval.js`, `extract_eval_old.js`, `upload_test.js`, `test_wrong_doc.js`, `test_wrong_doc_eval.js`, `tmp_test.js`, `tmp_test2.js`, `HANDOFF.md`, `EVAL_RESULTS.md`, and synthetic samples in `samples/`.
- **Frontend UI (`public/index.html`):** Navbar & brand, anchor scrolling, hero & CTA, 5 document upload cards (`aadhaar`, `income_certificate`, `marksheet`, `domicile_certificate`, `minority_certificate`) with replace/remove controls and validation, demo selector (`#scn`, 10 scenarios), `Check all schemes` button, loading/error states, result cards (`ELIGIBLE`, `NOT_ELIGIBLE`, `INCOMPLETE`, `NEEDS_REVIEW`, `WRONG_DOCUMENT`), `Known eligibility violations` callout, supported schemes section, and footer.
- **Backend API (`server.js` & `extract.js`):** `GET /`, `GET /api/demo`, `POST /api/check`, request parsing & payload limits, slot/MIME/signature validation, Gemini request construction, error sanitization, and in-memory `profiles` cache bounds.
- **Eligibility Engine (`engine.js`):** Missing-document handling with known rule evaluation, `WRONG_DOCUMENT` detection, boundary conditions, invalid date/number handling, missing Aadhaar name handling, and MCM-2024 rules.
- **Security & Privacy:** Secret handling (`.env` / `GEMINI_API_KEY`), `.gitignore`, XSS-safe DOM rendering (`textContent`), path/filename safety, upload size/type checks, and error sanitization.

---

## 3. Tests Actually Executed & Exact Results

| Check / Suite | Command | Result | Exact Output / Counts |
|---|---|---|---|
| JS Syntax Checks | `node --check server.js; node --check extract.js; node --check engine.js; node --check eval.js; node --check minority_eval.js; node --check missing_fact_eval.js` | **PASS** | Exit code `0` (all 6 files valid) |
| Frontend Script, DOM IDs, `[hidden]` CSS & `validateSelectedFile` | `node -e "..."` (`vm.Script` + `vm.runInContext` on `public/index.html`) | **PASS** | `Frontend JS syntax, DOM IDs, [hidden] CSS & validateSelectedFile OK` |
| Main Rule Engine Suite | `node eval.js` | **PASS** | `Overall: 64/64 (100.0%)` (eligible `16/16`, reordered_name `6/6`, over_income `6/6`, low_marks `6/6`, wrong_state `4/4`, stale_cert `4/4`, too_young `4/4`, missing_doc `8/8`, name_mismatch `6/6`, wrong_document_swapped `4/4`) |
| Minority Evaluation & Upload Regression | `node minority_eval.js` | **PASS** | `Minority tests: 4/4 (100.0%)`; `Upload regression test (synthetic minority certificate): PASS` (mocked Gemini HTTP) |
| Missing Fact Evaluation | `node missing_fact_eval.js` | **PASS** | `Missing‑fact test result: NEEDS_REVIEW` (`✅ Verdict as expected`) |
| Phase 4 Engine Edge-Case & Boundary Audit | `node scratch/qa_audit.js` | **PASS** | `16/16` checks passed (MCM Rs 2,50,000 / 2,50,001 / 2,49,999, all 6 notified communities, unrecognized community, missing docs, Scheme1 thresholds, multi-rule failure, `NaN`/invalid dates, non-numeric income, missing Aadhaar name) |
| Phase 3 Backend API & Security Audit | `node scratch/qa_audit.js` | **PASS** | `13/13` checks passed (`GET /`, all 10 `/api/demo` scenarios with `rules` + `source_url`, unknown scenario `404`, `/api/check` valid/missing/wrong-doc, unknown slot `400`, `text/plain` `400`, empty file `400`, `[]` body `400`, malformed JSON `400`, `>15MB` payload `413`, no `?key=` in Gemini URL, no leaked API key in errors) |
| Browser Interactive & Responsive QA (Pre-fix + Partial Post-fix) | Browser subagent on `http://localhost:3000` | **PASS (with 1 post-fix UI check completed via Node `vm`)** | `0` console errors, `0` failed requests; all 10 demo scenarios verified; replace/remove/duplicate upload tested across all 5 slots; 4 viewports (`1440x900`, `1366x768`, `768x1024`, `390x844`) verified with `0` horizontal overflow; post-fix anchor `scroll-margin-top`, tablet/mobile header `20px` padding, and empty-upload status verified in browser |

---

## 4. Bugs Discovered & Severity Classification

| # | Severity | Component | Description & Root Cause | Status |
|---|---|---|---|---|
| 1 | **Critical** | `server.js` | **Server crash on malformed JSON:** `readBody` ran `JSON.parse(b)` inside `req.on('end', ...)` without `try/catch` or `reject`, throwing an uncaught `SyntaxError` that crashed the entire Node.js process. | **Fixed** |
| 2 | **High** | `extract.js` | **Gemini API key in request URL query string:** `callGemini` appended `?key=${apiKey}` to the URL alongside the `x-goog-api-key` header, creating risk of key leakage in fetch error messages or `500` responses. | **Fixed** |
| 3 | **High** | `engine.js` | **Invalid date / non-numeric `NaN` rule bypass:** `dob` or `issue_date` values producing `Invalid Date` (`NaN` age/months) and non-numeric `annual_income`/`marks_percent` bypassed `r.min`/`r.max` checks (`NaN < min` and `NaN > max` are `false`) and could return `ELIGIBLE`. | **Fixed** |
| 4 | **High** | `server.js` | **Missing body limit & file/slot validation:** `POST /api/check` buffered unbounded payloads (`>15 MB` accepted), allowed arbitrary slot names, and accepted non-image/non-PDF payloads (`text/plain`, empty `data`) with `200` instead of `400`/`413`. | **Fixed** |
| 5 | **Medium** | `server.js` | **Stripped `rules` and `source_url`:** `runAll` omitted `s.rules` and `s.source_url` from `scheme`, preventing `public/index.html` from rendering eligibility rules and `Official source` links (including on `MCM-2024`). | **Fixed** |
| 6 | **Medium** | `engine.js` | **Missing Aadhaar name leaked `"null"`/`"undefined"`:** When `d.aadhaar.name` was missing/null while other docs had names, `engine.js` output `Name on ... does not match Aadhaar ("null")`. | **Fixed** |
| 7 | **Medium** | `server.js` / `extract.js` | **Raw Gemini/internal error forwarding & unbounded `profiles` map:** Raw error JSON was returned to clients and `profiles` had no size cap. | **Fixed** |
| 8 | **Medium** | `public/index.html` | **Missing client-side file validation, stale error clearing & `FileReader` error handling:** Invalid extensions (`.txt`), 0-byte files, and >5 MB files were accepted as `Selected`; prior empty-upload error persisted after selecting a file; `b64(f)` lacked `onerror` rejection. | **Fixed** |
| 9 | **Low** | `public/index.html` | **CSS `[hidden]` overridden by `.btn` & header padding/anchor offset:** `.btn { display: inline-flex }` kept `Remove` buttons visible on unselected cards (`final_step_78.png`); `.nav-inner { padding: 8px 0 }` overrode `.container` horizontal padding on mobile/tablet; anchor jumps lacked `scroll-margin-top`. | **Fixed** |
| 10 | **Low** | `extract.js` | **`extractBuffer` minority check mismatch:** Looked for `result.minority_certificate.community` on flat single-doc `result.community`. | **Fixed** |
| 11 | **Low** | Repo hygiene | **`README.md` missing; legacy scripts present:** `README.md` does not exist (`HANDOFF.md` serves as docs); `extract_eval_old.js` (missing `require('path')`), `tmp_test.js`, `tmp_test2.js`, `results_hard_check.json` are leftover dev scripts. | **Unresolved (non-blocking)** |

---

## 5. Bugs Still Unresolved

1. **Leftover development scripts & missing `README.md`:** `README.md` is absent; `extract_eval_old.js` references `path` without importing it; `tmp_test.js` / `tmp_test2.js` remain in the root directory. Left untouched to avoid unnecessary file deletions/churn.
2. **External `server.js` instance on port `3000`:** An older `node server.js` process was running on port `3000` before our backend fixes; it must be restarted by the user for live `http://localhost:3000` traffic to pick up the updated `server.js`, `engine.js`, and `extract.js`.

---

## 6. Security & Privacy Findings

- **`.gitignore` & `.env`:** `.gitignore` includes `.env`, `node_modules/`, and `*.log` (no `.git` directory is initialized here). `.env` is never referenced or exposed in `public/index.html` or API responses.
- **API Key Protection:** Removed `?key=${apiKey}` from the Gemini endpoint URL in `extract.js` (authenticating solely via the `x-goog-api-key` header) and sanitized `500` error messages in `server.js`.
- **Upload Validation & Limits:** Enforced 15 MB JSON body cap (`413`, draining without unbounded buffering so `fetch`/browsers receive the `413` JSON cleanly), 5 MB per-file cap, strict slot allowlist (`aadhaar`, `income_certificate`, `marksheet`, `domicile_certificate`, `minority_certificate`), MIME allowlist, and PNG/JPEG/WEBP/PDF magic-byte verification (`400`).
- **XSS / Path Traversal:** `public/index.html` uses `textContent` (not `innerHTML`) for filenames, extracted fields, scheme metadata, reasons, fixes, and error messages; no uploaded filename is used for filesystem paths (`extractApplication` operates strictly in-memory on base64).
- **Retention & Synthetic Data:** Uploaded files are not written to disk; `profiles` holds only extracted JSON fields (bounded to max 100 entries in memory). All samples are watermarked synthetic records; UI and footer explicitly warn against uploading real personal documents.

---

## 7. Responsive Design Findings

Tested at `1440×900`, `1366×768`, `768×1024`, and `390×844` in the browser subagent:
- **Zero horizontal overflow** (`scrollWidth <= innerWidth`) across all 4 viewports.
- **Zero overlapping or clipped elements** across hero, 3/2/1-column upload grid, result cards, 3/2/1-column supported schemes grid, and footer.
- **Issues found and fixed:**
  - Removed `.nav-inner`'s horizontal `0` padding override so the navbar keeps `20px` side padding on `768×1024` and `390×844` (re-verified in browser).
  - Added `scroll-margin-top` (`84px`, `116px` on `<= 640px`) so anchor links land cleanly below the sticky header (re-verified in browser).
  - Added `[hidden] { display: none !important; }` after inspecting `final_step_78.png`, where `.btn { display: inline-flex }` had caused `Remove` buttons to show on unselected cards.

---

## 8. Files Modified

- [server.js](file:///c:/Users/Jayesh/Downloads/Hackton/server.js) — Added `HttpError`, `readBody` size limit (15 MB) and safe JSON parsing (`400`/`413`), `validateCheckPayload` (slots, MIME, 5 MB file cap, magic-byte signature checks), bounded `profiles` cache (100 entries), sanitized error messages, and included `rules` + `source_url` in `runAll`.
- [extract.js](file:///c:/Users/Jayesh/Downloads/Hackton/extract.js) — Removed `?key=${apiKey}` from Gemini URL (header-only auth), wrapped `JSON.parse` errors cleanly, and fixed `extractBuffer` minority field lookup.
- [engine.js](file:///c:/Users/Jayesh/Downloads/Hackton/engine.js) — Added `parseValidDate`, numeric finiteness checks in `checkRules` (so invalid dates/`NaN`/non-numeric values produce `NEEDS_REVIEW` instead of `ELIGIBLE`), and missing-Aadhaar-name guard (never displaying `"null"` or `"undefined"`).
- [public/index.html](file:///c:/Users/Jayesh/Downloads/Hackton/public/index.html) — Fixed `[hidden]` display rule, `.nav-inner` horizontal padding, anchor `scroll-margin-top`, `validateSelectedFile` (extension/MIME/empty/5 MB checks), stale error clearing on slot change, and `b64` `onerror` rejection.
- [QA_REPORT.md](file:///c:/Users/Jayesh/Downloads/Hackton/QA_REPORT.md) — Added this audit report.

---

## 9. Gemini Quota Limitations & Tests Not Performed

- **Live Gemini extraction via UI/API after fixes:** The Gemini free-tier daily request quota (`DAILY_QUOTA_EXCEEDED`, 20 requests/day) was exhausted during prior testing, so live Gemini extraction via `POST /api/check` could not be re-executed after code changes (verified with deterministic mocked Gemini HTTP responses instead).
- **Final browser re-verification of `.txt` rejection & `[hidden]` CSS:** Interrupted when the `flash` browser subagent reached `RESOURCE_EXHAUSTED` (429); both fixes were verified via Node `vm` execution and CSS/DOM inspection against `public/index.html`.
