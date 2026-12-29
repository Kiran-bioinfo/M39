# M39 Repo Rules

- Stack: Cloudflare Pages (React + TypeScript + Vite) + Cloudflare Worker (TypeScript) + Cloudflare D1 (SQLite). Node v22.24.0, npm v10.9.9.
- Model: ONLY `gemma-4-26b-a4b-it` (primary) and `gemma-4-31b-it` (fallback) via the official Google Gemini API (`@google/genai`). NO Gemini Flash/Pro/Live/Hydrogen, NO Ollama, NO other vendor models. Organizer-approved exception: a free Hugging Face Inference endpoint serving the **same Gemma 4 model** (`hf:gemma-4-26b-a4b-it`) may be used only after both Gemini attempts return 503 and only when Worker secret `HF_API_TOKEN` is set. Never a non-Gemma model.
- Fallback chain: `gemma-4-26b-a4b-it` (8s timeout, 1 short retry) → `gemma-4-31b-it` (8s) → deterministic kill-switch (cached demo extraction or manual chips + D1 rule validation). The app must never crash if the model API is down.
- Scope: Non-diagnostic antibiotic stewardship & WHONET-compatible accessibility layer. NEVER diagnose, prescribe, or recommend antibiotic swaps. Factual mismatch flags + deterministic WHO AWaRe tiers only.
- Privacy: Client-side SHA-256 hash of `MRN + Organism` in the browser before any upload. MRN is never sent to the Worker or Gemini. Fixtures are de-identified (no patient identifiers).
- Clinical rules: CLSI M39 first-isolate deduplication via `audit_logs.isolate_hash UNIQUE`; `n < 30` is flagged statistically unreliable. Rules live in Cloudflare D1 (`aware_rules`), never in model memory.
- EKSUTH guardrails: block saves on missing organism / prescription / susceptibility; surface duplicate-hash QA warnings; track `source_ref` provenance; export WHONET-compatible CSV.
- Will Not Have: Google Auth, Docker, PostgreSQL, Redis, Sentry, handwriting OCR, multi-hospital sync.
- GitHub ↔ Cloudflare sync: `main` on `https://github.com/Kiran-bioinfo/M39` is the single source of truth. Every push to `main` must deploy via `.github/workflows/deploy.yml` (D1 schema → Worker → Pages → health check). Never edit Cloudflare by hand without committing the same change. Secrets: `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` are GitHub Actions repo secrets; `GEMINI_API_KEY` stays a Worker secret only. Full rules: `docs/OPENCODE.md` §11.

## Commands
- `npm install`
- `npm run db:local` — apply `worker/schema.sql` to local D1 (includes synthetic seed rows)
- `npm run dev:worker` — local Worker on `http://127.0.0.1:8787` (reads `worker/.dev.vars`)
- `npm run dev:web` — Vite dev server on `http://localhost:5173` (proxies `/api`)
- `npm run build:web` — typecheck + production build to `dist/`
- `npm run smoke` — Gemma 4 model chain smoke test (`node --env-file=.env scripts/smoke_gemma4.mjs`)
- `npm run e2e` — API + flow verification script against the local Worker
