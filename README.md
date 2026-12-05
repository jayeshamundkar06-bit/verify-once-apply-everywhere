# Verify Once, Apply Everywhere

## Project Overview

**Verify Once, Apply Everywhere** is a scholarship pre-screening web application where applicants upload their documents once and check eligibility across multiple schemes at the same time. Google Gemini extracts structured fields from uploaded files, and a deterministic JavaScript rule engine evaluates eligibility and explains every result.

## Problem

Students applying for scholarships often upload the same identity, income, marksheet, and domicile documents repeatedly on different portals. Mistakes such as missing files, wrong document uploads, expired certificates, or unmet eligibility thresholds are often discovered late without clear explanations.

## Our Solution

This application separates AI document reading from rule evaluation so decisions remain consistent and auditable. Gemini extracts fields into JSON (`extract.js`), and a deterministic rule engine (`engine.js`) checks those facts against scheme rules (`scheme_mcm.json` for official Maharashtra DTE MCM rules, plus `scheme.json` and `scheme2.json` as synthetic demo schemes).

Official MCM scheme source: https://dte.maharashtra.gov.in/merit-cum-means/

All built-in sample images and demo scenarios are **synthetic test data** (never real Aadhaar or personal records). This tool assists with pre-screening and does not represent official government approval or guarantee scholarship selection.

## Key Features

- **Single Upload, Multiple Checks:** Upload up to 5 documents once (`aadhaar`, `income_certificate`, `marksheet`, `domicile_certificate`, `minority_certificate`) to check all schemes together.
- **Clear Verdicts:** Returns `ELIGIBLE`, `NOT_ELIGIBLE`, `INCOMPLETE`, `NEEDS_REVIEW`, or `WRONG_DOCUMENT` with plain-language reasons and suggested fixes.
- **Wrong-Document Detection:** Flags files uploaded into the wrong slot when the detected document type does not match.
- **Early Rule Checks on Incomplete Applications:** Shows known rule violations (such as exceeding the MCM Rs 2,50,000 income limit) even while required documents are missing.
- **Order-Insensitive Name Matching:** Matches reordered names (`FIRST LAST` vs. `LAST FIRST`) against Aadhaar and flags real mismatches for review.
- **10 Built-In Synthetic Demos:** Try scenarios such as `eligible` (4-doc sample schemes), `minority-eligible` (5-doc MCM-eligible), `over_income`, and `missing_doc` without an API key.

## How It Works

1. **Upload or Select a Demo:** Choose synthetic documents in the browser or pick a synthetic demo scenario.
2. **Extract Document Fields:** For uploaded files, the backend validates file types/sizes and sends them to Google Gemini to extract fields (`name`, `dob`, `annual_income`, `issue_date`, `percent`, `state`, `community`, and `detected_type`).
3. **Evaluate Rules Deterministically:** The rule engine (`engine.js`) checks missing documents, slot mismatches, scheme thresholds, and name consistency.
4. **Review Results:** Each scheme card displays its verdict, whether it uses official MCM rules or synthetic demo rules, reasons, and next steps.

```mermaid
flowchart LR
    U["Upload / Demo (UI)"] --> S["Node Server (server.js)"]
    S -->|"Uploaded files"| G["Gemini Extraction (extract.js)"]
    S -->|"Demo scenario"| D["Synthetic Cases (gen_cases.js)"]
    G --> E["Rule Engine (engine.js)"]
    D --> E
    E --> R["Scheme Verdicts & Fixes"]
```

## Technology Stack

- **Backend:** Node.js (zero external npm dependencies)
- **Frontend:** HTML, CSS, and vanilla JavaScript (`public/index.html`)
- **AI Extraction:** Google Gemini REST API (`gemini-3.5-flash` by default)

## Getting Started

Prerequisites: **Node.js 18+** (and a Gemini API key only for live file uploads; demos and offline tests work without one).

```bash
git clone https://github.com/jayeshamundkar06-bit/verify-once-apply-everywhere.git
cd verify-once-apply-everywhere
```

Create a `.env` file in the project root (`.env` is git-ignored):

```env
GEMINI_API_KEY=your_api_key_here
MODEL=gemini-3.5-flash
PORT=3000
```

Start the server and open `http://localhost:3000`:

```bash
node server.js
```

## Testing & Limitations

Run the offline evaluation suites (no Gemini API key needed):

```bash
node eval.js               # 64/64 tests passed (100%) across 10 test categories.
node minority_eval.js      # 4/4 (100.0%) MCM cases + mocked-Gemini upload regression PASS
node missing_fact_eval.js  # Missing rule fact returns NEEDS_REVIEW (PASS)
```

- **Limitations:** Tested on synthetic documents and rules (`SAMPLE-SCH-01` and `SAMPLE-SCH-02` use placeholder rules alongside official `MCM-2024` rules); live uploads require Gemini API quota and do not connect to DigiLocker, UIDAI, or official scholarship portals.
