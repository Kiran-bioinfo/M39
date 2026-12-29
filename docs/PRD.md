# M39 — PRD (v1, Hackcember '26)

## 1. Problem
WHONET is free and used by 2,300+ labs in 130+ countries, but requires trained staff to hand-type every C&S row into a Windows desktop app. Community/secondary hospitals handle printed C&S reports and prescriptions separately, so prescriptions for organisms already marked **Resistant (R)** slip through and required stewardship audits stall.

## 2. Users
Ward nurses, pharmacy staff, and infection-control officers at mid-sized/community hospitals with printed reports and no dedicated data-entry specialist. De-identified demo operators/judges.

## 3. Goals
- Capture a printed C&S report + prescription in seconds using Gemma 4 multimodal extraction.
- Flag factual resistance mismatches deterministically against who/WHAT rules in D1.
- Export WHONET-compatible CSV without manual typing.
- Never diagnose, prescribe, or recommend antibiotic swaps.
- Never send raw patient identifiers off the device.
- Demo works end-to-end even when Gemma 4 returns 503.

## 4. Must Have
- Upload two de-identified images (C&S + Rx) or load 2 pre-seeded demos (1 mismatch, 1 clean).
- Local browser SHA-256 hash of `MRN + Organism` before any upload.
- Gemma 4 chain `gemma-4-26b-a4b-it` (8s + 1 retry) → `gemma-4-31b-it` → deterministic kill-switch.
- Structured JSON extraction rendered as editable chips (organism, susceptibility rows, prescription items).
- Deterministic WHO AWaRe tiers + local resistance stats from Cloudflare D1.
- CLSI M39 `isolate_hash UNIQUE` first-isolate dedupe + `n < 30` reliability flag.
- Native function-calling round `check_stewardship_rules(generic_drug, organism)`.
- Multilingual non-diagnostic checklist: English / Gujarati / Hindi.
- Verify & save to D1 audit trail with duplicate QA warnings + provenance `source_ref`.
- Export WHONET-compatible CSV.
- Long-context ward summary from 40+ anonymized D1 audit logs.
- Plain-English ↔ Technical toggle + glossary tooltips.

## 5. Will Not Have
Google Auth, Docker, PostgreSQL, Redis, Sentry, handwriting OCR, multi-hospital sync, any non-Gemma-4 model, diagnosis or prescribing advice.

## 6. Main Flows
1. Operator loads mismatch demo → local hash computed → Analyze → Gemma 4 (or kill-switch) extracts chips → critical mismatch banner on **ceftriaxone (Watch)** whose lab row is **R**, local n<30 flagged → checklist in Gujarati → Verify & save → Export WHONET CSV.
2. Operator loads clean demo → no mismatch → save → export.
3. Custom de-identified upload, edit chips (cycle R/S/I, add/remove drugs) → alerts update live → save.
4. Summarize ward trends → 40+ audit rows in one Gemma 4 pass → summary (or deterministic SQL fallback).

## 7. Data
- `aware_rules(generic_drug PK, aware_tier CHECK Access/Watch/Reserve, notes)`.
- `audit_logs(id, isolate_hash UNIQUE, organism, generic_drug, susceptibility, mismatch_flag, aware_tier, source_ref, model_used, mode, extracted_json, created_at)`.
- Synthetic seed rows (48) are clearly labelled `seed-synth`, never real patient data.
- Browser sends only: isolate hash, de-identified images, source ref.

## 8. Risks & Rules
- Gemma 4 endpoints may return `503 UNAVAILABLE` under hackathon load → strict timeout/retry/fallback/kill-switch chain, demo never crashes.
- Never rely on model memory for AWaRe tiers → D1 only.
- Zero PII: fixtures have no names/MRNs; MRN input stays local.
- Non-diagnostic copy everywhere; no therapy recommendations.

## 9. Done When
- `npm run build:web` passes typecheck + production build.
- `npm run e2e` passes all API checks against local Worker.
- Mismatch demo shows CRITICAL MISMATCH for ceftriaxone/R, clean demo shows no mismatch.
- Kill-switch returns cached extraction for demo cases when both Gemma 4 models fail.
- README has one-liner, setup, and deploy commands.
