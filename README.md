# M39 — Open-Source Antibiotic Stewardship & WHONET Accessibility Layer

**M39** lets untrained hospital ward/pharmacy staff capture printed Culture & Sensitivity (C&S) reports and prescriptions, cross-check them against **WHO AWaRe** rules in **Cloudflare D1**, and export **WHONET-compatible CSVs** — powered by **Google DeepMind Gemma 4**.

> **Non-diagnostic audit aid only.** M39 never diagnoses patients, prescribes drugs, or recommends antibiotic changes. It only flags factual mismatches between a printed lab report and a printed prescription for human review.

## Live

- **App (Cloudflare Pages):** https://m39-441.pages.dev (landing) · https://m39-441.pages.dev/app/ (audit workbench)
- **API (Cloudflare Worker):** https://m39-api.bioinformaticsengineering.workers.dev/api/health
- **Source (GitHub):** https://github.com/Kiran-bioinfo/M39

## Why

WHONET is free and used by 2,300+ labs in 130+ countries, but requires trained staff to hand-type every row into a Windows desktop app. Outside tertiary centers, wards still handle printed C&S reports separately from prescriptions — so prescriptions that are already marked **Resistant (R)** slip through. M39 is the accessibility intake layer that feeds clean records into existing surveillance.

## What it does (5 Gemma 4 capabilities)

1. **Multimodal reasoning** — one call reads the de-identified C&S report image + Rx image, cross-reads `R/S/I` and normalizes brands to generic INN (`Monocef` → `ceftriaxone`).
2. **Structured outputs + human-in-the-loop** — strict JSON schema rendered as editable UI chips for staff verification.
3. **Native function calling** — Gemma 4 calls `check_stewardship_rules(generic_drug, organism)` against Cloudflare D1 for WHO AWaRe tiers and local resistance stats.
4. **Long-context workflows (262K tokens)** — feeds 40+ anonymized D1 audit logs in one pass for a ward-level trend summary.
5. **Multilingual output** — non-diagnostic nursing checklist in **English / ગુજરાતી / हिंदी**.

**Resilience chain:** `gemma-4-26b-a4b-it` (8s timeout, 1 short retry) → `gemma-4-31b-it` → **optional free Hugging Face route for the same Gemma 4 model** (`hf:gemma-4-26b-a4b-it`, only when `HF_API_TOKEN` is set) → **deterministic kill-switch** (cached demo extraction or manual chips + D1 validation). The app never crashes on stage, even during `503 UNAVAILABLE` spikes. Every attempt and failure is printed to the terminal by `npm run smoke`.

## Privacy & clinical guardrails

- **Zero-PII gate:** the browser computes `SHA-256(MRN + Organism)` locally with Web Crypto before any upload. The MRN is never sent to the Worker or the model. Fixtures contain no patient identifiers.
- **CLSI M39:** `audit_logs.isolate_hash UNIQUE` enforces first-isolate deduplication; any organism–drug pair with `n < 30` is flagged statistically unreliable.
- **WHO AWaRe:** deterministic tiers stored in D1 (`Access` / `Watch` / `Reserve`), not model memory.
- **Duplicate QA warnings:** re-saving the same isolate hash surfaces a warning instead of double-counting.
- **Provenance:** optional `source_ref` register reference stored with every record.

## Repo structure

```text
m39/
├── AGENTS.md                # Repo rules for AI coding agents
├── docs/                    # Engineering + hackathon playbooks
├── fixtures/                # Generated de-identified demo images (mirrors web/public/fixtures)
├── glossary.json            # Plain-English tooltips for 6 core terms
├── scripts/
│   ├── gen_fixtures.mjs     # Generates the printed C&S + Rx demo images
│   ├── smoke_gemma4.mjs     # 26b → 31b → kill-switch verification
│   └── e2e.mjs              # End-to-end API + flow checks
├── web/                     # React + TypeScript + Vite frontend (Cloudflare Pages)
└── worker/
    ├── schema.sql           # D1 tables: aware_rules, audit_logs, surveillance_benchmarks (+ synthetic seed rows)
    ├── wrangler.toml        # Worker + D1 binding
    └── src/index.ts         # API routes, Gemma 4 chain, D1 rules engine
```

## Local setup (Node v22.24.0)

```bash
npm install

# 1. Local secrets
cp .env.example .env                 # add GEMINI_API_KEY
cp .env worker/.dev.vars             # local Worker secret

# 2. Local D1 schema + seed
npm run db:local

# 3. Run Worker (terminal A)
npm run dev:worker                   # http://127.0.0.1:8787

# 4. Run Web (terminal B)
npm run dev:web                      # http://localhost:5173 (landing) · /app/ (audit app)
```

Smoke test the Gemma 4 chain directly:

```bash
npm run smoke
```

## Verify

```bash
npm run build:web    # TypeScript typecheck + production build
npm run e2e          # API flow checks against http://127.0.0.1:8787
```

## Deploy — GitHub ↔ Cloudflare sync

**`main` is the single source of truth.** Every push to `main` runs `.github/workflows/deploy.yml`, which keeps Cloudflare in sync automatically:

1. `npm ci`
2. `npm run build:web` with `VITE_API_BASE=https://m39-api.bioinformaticsengineering.workers.dev`
3. `wrangler d1 execute m39_db --remote --file=worker/schema.sql` (idempotent)
4. `wrangler deploy --config worker/wrangler.toml` (Worker `m39-api`)
5. `wrangler pages deploy dist --project-name m39 --branch main` (Pages)
6. `curl /api/health` smoke check

**One-time GitHub setup:** add repository secrets under *Settings → Secrets and variables → Actions*:

- `CLOUDFLARE_API_TOKEN` — Workers Scripts: Edit, D1: Edit, Cloudflare Pages: Edit, Account Settings: Read
- `CLOUDFLARE_ACCOUNT_ID` — `de3cdb9daf1687b7aef1a495c5f110db`

`GEMINI_API_KEY` is **not** a GitHub secret; it stays a Cloudflare Worker secret (`npx wrangler secret put GEMINI_API_KEY --config worker/wrangler.toml`).

Manual fallback (only if Actions is unavailable):

```bash
npm run deploy:worker   # wrangler deploy --config worker/wrangler.toml
npm run deploy:web      # build with VITE_API_BASE, deploy dist/ to Pages project m39
npm run deploy          # worker then web
```

Full sync rules and rollback: `docs/OPENCODE.md` §11.

## WHONET-compatible CSV columns

`PATIENT_ID,SOURCE_REF,SPECIMEN,ORGANISM,ANTIBIOTIC,INTERPRETATION,AWARE_TIER,MISMATCH_FLAG,ISOLATE_HASH`

`PATIENT_ID` is derived from the local SHA-256 isolate hash (pseudonymous); no raw MRN is exported.

## Tech stack

Cloudflare Pages · React 19 · TypeScript · Vite · Cloudflare Workers · Cloudflare D1 (SQLite) · `@google/genai` · Gemma 4 (`gemma-4-26b-a4b-it` + `gemma-4-31b-it`) · Apache-2.0 open-weights on-premise migration path.
