# Evaluation Results: Document Field Extraction

- **Evaluation Date**: 2026-11-24
- **AI Model**: `gemini-3.5-flash`
- **Method**: Multi-document batched extraction per citizen application (`extractApplication`)
- **Pacing**: 13 seconds between cases

---

## Measured Results

| Metric | Result |
| :--- | :--- |
| **Cases Processed** | 15 / 15 |
| **Documents Processed** | 58 |
| **Cases Failed** | 0 |
| **Overall Field Accuracy** | **130 / 130 (100.0%)** |

---

## Per-Field Accuracy

| Field Name | Correct / Total | Accuracy (%) |
| :--- | :--- | :--- |
| `name` | 58 / 58 | 100.0% |
| `dob` | 15 / 15 | 100.0% |
| `annual_income` | 14 / 14 | 100.0% |
| `issue_date` | 14 / 14 | 100.0% |
| `percent` | 15 / 15 | 100.0% |
| `state` | 14 / 14 | 100.0% |

---

## Misses (Expected vs. Got)

*None — 0 extraction misses across all evaluated fields.*

## Hard Sample Extraction Evaluation

Date: 27 November 2026

Dataset: `samples_hard`

- Total cases processed: 15
- Cases failed: 0
- Fields correct: 130/130
- Field accuracy: 100.0%
- Gemini requests made: 12
- Cases read from cache: 3

### Accuracy per field

| Field | Correct |
|---|---:|
| name | 58/58 |
| dob | 15/15 |
| annual_income | 14/14 |
| issue_date | 14/14 |
| percent | 15/15 |
| state | 14/14 |

These results measure extraction accuracy on the synthetic hard-sample dataset. They do not establish eligibility decision accuracy or real-world performance on government-issued documents.
