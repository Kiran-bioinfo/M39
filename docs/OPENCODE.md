# OPENCODE.md — M39 Agent Specification & Execution Blueprint

> **Target Agent:** OpenCode (Primary Coding Agent)
> **Reviewer Loop:** `Build -> Review -> Correct -> Verify` (Human / Secondary Reviewer `agy`)
> **Iron Rule:** *"If you cannot explain it, do not ship it."* Never commit, merge, or deploy code that cannot be traced line-by-line.
> **Event:** Hackcember '26 — Solo Gemma 4 Build Sprint (X Builders Club × Department of AI/ML, Parul University × MLH × Google DeepMind)
> **Hard Deadlines (IST):** Code Freeze `15:30` | Normal Submission `15:30–15:50` | Late Window (penalty) `15:50–16:00` | Live Judging `16:00`

---

## 1. Mission & Product Identity

**M39 — Antibiotic Stewardship & CLSI M39 Antibiogram Audit System**

- **Core Positioning:** M39 does **not** replace WHONET. It acts as an open-source accessibility and multimodal intake layer that lets non-WHONET-trained hospital staff capture Culture & Sensitivity (C&S) reports + prescriptions (Rx) and export WHONET-compatible CSVs.
- **Clinical Scope (Non-Diagnostic Only):**
  - **Antibiotic Stewardship:** Coordinated effort to measure and improve how antibiotics are prescribed and used so patients receive the right drug, timing, and duration—only when truly needed.
  - **CLSI M39 (Clinical & Laboratory Standards Institute):** Standard for Analysis & Presentation of Cumulative Antimicrobial Susceptibility Test Data (summarizes local lab test results showing which antibiotics kill or stop specific organisms, enforcing first-isolate-per-patient deduplication and flagging sample sizes `n < 30`).
- **Hard Clinical Guardrail:** M39 is a **factual audit & workflow parser**, never a diagnostic or prescribing engine. It only surfaces factual resistance mismatches (`Resistant` on C&S vs. prescribed Rx generic INN) and WHO AWaRe tier context (`Access` / `Watch` / `Reserve`).

---

## 2. Competition Track & Sponsor Alignment (Mandatory)

- **Primary Track:** Best Use of Google DeepMind (**Gemma 4**) via the official **Google Gemini API** (`@google/genai`).
- **Required Capability:** Combine **text and image** inputs into a focused multimodal assistant (Productivity + Community public-health impact) that understands what users share.
- **Technology Partners to Showcase Visibly:**
  1. **Google DeepMind / Gemini API:** Gemma 4 multimodal extraction + function calling (`check_stewardship_rules`).
  2. **Cloudflare:** Cloudflare Pages (frontend), Cloudflare Workers (API edge proxy + retry/kill-switch), Cloudflare D1 (SQLite rules & audit logs).
  3. **GitHub:** Clean public repository, atomic commits, one-command setup README.
  4. **Community Write-up (Post-Freeze):** `dev.to` + MLH submission.

### STRICT MODEL LOCK (DISQUALIFICATION RULE)
- **ALLOWED ONLY:**
  1. `gemma-4-26b-a4b-it` (Primary — MoE for fast multimodal latency & tool calling)
  2. `gemma-4-31b-it` (Automatic fallback on HTTP `503` / timeout)
- **FORBIDDEN (NEVER IMPORT OR CALL):** Gemini Live, Gemini Flash, Gemini Pro, Hydrogen, Ollama, OpenRouter, or any non-Gemma model. Calling any forbidden model disqualifies the submission.
- **Approved secondary access (organizer, 2026-12-29):** when the Gemini API returns `503`, M39 may call the **same Gemma 4 model** through a free Hugging Face Inference endpoint (`google/gemma-4-26b-a4b-it`). This is never a non-Gemma model. It is **opt-in**: it runs only when the Worker secret `HF_API_TOKEN` is set, and only after both Gemini API attempts fail. The chain is shown as `gemma-4-26b-a4b-it → gemma-4-31b-it → hf:gemma-4-26b-a4b-it → deterministic kill-switch`.

---

## 3. Stack & Explicit Hackathon Override

> **CRITICAL OVERRIDE FOR OPENCODE:** General production notes list *Next.js, PostgreSQL, Redis, Docker* as a "boring proven stack." For this **4-hour solo Hackcember sprint**, those are **OVERRIDDEN** to align with Technology Partner **Cloudflare** and eliminate Docker/DB setup failure points.

| Layer | Locked Choice (Use This) | Explicitly Rejected (Do Not Use) |
| :--- | :--- | :--- |
| **Runtime** | Node.js `v22.24.0` / npm `10.9.9` (Pop!_OS local) | Python backend, Docker containers |
| **Frontend** | Vite + React + TypeScript (`web/`) on **Cloudflare Pages** | Next.js SSR, heavy component libraries |
| **Backend API** | **Cloudflare Workers** (`worker/src/index.ts`, TypeScript) | Express/FastAPI VPS server |
| **Database** | **Cloudflare D1 (SQLite)** (`worker/schema.sql`) | PostgreSQL, Redis, Prisma ORM |
| **AI SDK** | `@google/genai` (official Google Gemini API) | Unofficial wrappers, local Ollama |
| **Privacy** | Browser Web Crypto `SHA-256(MRN + Organism)` before upload | Server-side raw MRN storage, PII logging |
| **Auth** | **None** (single open demo workspace for judges) | Google OAuth, Clerk, JWT login walls |

---

## 4. Specification (PRD Core for OpenCode)

### 4.1 Problem Statement (PS)
WHONET is trusted across 2,300+ labs globally, yet requires Windows desktop workflows and manual data entry by trained staff. Even modern WHONET-aligned web portals (e.g., EKSUTH volunteer portal) still require hand-keying paper register books and suffer from local-cache draft loss. Non-trained clinical/pharmacy staff skip reporting, creating blind spots in local hospital antibiograms despite severe AMR rates reported by WHO GLASS, ICMR (2025), and Gujarat's GUJSAR (2025).

### 4.2 Target Users
1. **Non-WHONET-trained hospital/pharmacy/lab staff:** Need a 10-second upload-and-verify intake workflow instead of complex desktop forms.
2. **Hospital Antimicrobial Stewardship (AMS) leads:** Need CLSI M39-compliant deduplicated audit logs (`n >= 30` guard) and 1-click WHONET CSV exports.
3. **Non-medical stakeholders / Hackathon judges:** Need a **Plain-English Receipt** toggle (backed by `glossary.json`) so clinical jargon never blocks comprehension.

### 4.3 Core Vertical Slice (Must Have — Build First)
1. **Pre-Loaded + Upload Intake:** 1-click pre-loaded synthetic printed C&S + Rx fixtures (zero live typing required on stage) + manual image upload.
2. **Client-Side Privacy Gate:** Compute `SHA-256(MRN + Organism)` in browser via Web Crypto API; never transmit raw MRN to Worker, D1, or Gemma 4.
3. **Gemma 4 Multimodal Audit (`POST /api/audit`):**
   - Sends C&S + Rx image(s) + prompt to `gemma-4-26b-a4b-it` (8s timeout, 1 retry on `503`, failover to `gemma-4-31b-it`).
   - Extracts structured fields: `organism`, `rx_brand`, `generic_inn`, `susceptibility` (`R`/`S`/`I`), `source_ref` (register/report reference).
   - Triggers function call `check_stewardship_rules(generic_drug, organism)` against D1 `aware_rules` and `audit_logs`.
4. **Human-in-the-Loop Editable Chips + Kill Switch:**
   - Every AI-extracted field renders as an editable chip before committing to D1.
   - **Feature Flag / Kill Switch (`ENABLE_AI_PARSE` / manual toggle):** One click (or automatic trigger if both Gemma 4 models return `503`) switches cleanly to deterministic manual-chip + D1 rule verification so the demo never crashes.
5. **CLSI M39 & EKSUTH-Inspired Guardrails in D1:**
   - Block save if required fields (`isolate_hash`, `organism`, `generic_drug`, `susceptibility`) are missing.
   - Enforce `UNIQUE(isolate_hash)` for CLSI M39 first-isolate deduplication and surface a QA duplicate warning (no silent overwrite).
   - Flag `n < 30` isolates per organism clearly on the antibiogram summary.
6. **Plain-English Receipt Toggle & WHONET CSV Export:**
   - Toggle between **Plain-English View** (default for judges, powered by `glossary.json`) and **Clinical/Technical View** (`CLSI M39` / `WHO AWaRe`).
   - One-click **Export WHONET CSV** (`GET /api/export.csv`).

### 4.4 Explicit Non-Goals (Will Not Have — Do Not Build)
- NO Google Auth / login screens / RBAC user management.
- NO diagnostic advice, dosage calculators, or alternative antibiotic prescriptions.
- NO handwritten prescription OCR support (demo strictly uses clean printed/PDF-style lab & Rx fixtures).
- NO Docker, PostgreSQL, Redis, Prisma, Sentry SaaS integration, or complex CI pipelines during the sprint.
- NO multi-hospital federated sync or mobile native apps.

---

## 5. Database Schema (Cloudflare D1 — `worker/schema.sql`)

```sql
CREATE TABLE IF NOT EXISTS aware_rules (
  generic_drug TEXT PRIMARY KEY,
  aware_tier TEXT NOT NULL CHECK (aware_tier IN ('Access', 'Watch', 'Reserve')),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  isolate_hash TEXT NOT NULL UNIQUE,
  organism TEXT NOT NULL,
  generic_drug TEXT NOT NULL,
  susceptibility TEXT NOT NULL CHECK (susceptibility IN ('R', 'S', 'I')),
  mismatch_flag INTEGER NOT NULL DEFAULT 0,
  source_ref TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
```

Seeded baseline drugs: `ceftriaxone` (Watch), `ciprofloxacin` (Watch), `nitrofurantoin` (Access), `meropenem` (Watch). Expand with 6–10 common hospital generics (e.g., `amoxicillin`, `azithromycin`, `piperacillin-tazobactam`, `colistin`, `linezolid`, `amikacin`) in the seed migration.

---

## 6. Engineering & Agent Workflow Rules (For OpenCode)

Follow these operating laws strictly on every task:

1. **Small Tasks, Atomic Changes:** Execute **1 Feature, 1 Task, 1 Change at a time**. Never rewrite unrelated files in the same edit.
2. **Build -> Review -> Correct -> Verify Loop:**
   - **Build:** Write minimal, strictly typed TypeScript.
   - **Review:** Print concise diff summary; verify zero forbidden models, zero hardcoded secrets, zero diagnostic phrasing.
   - **Correct:** Fix any type error, edge case, or missing validation immediately.
   - **Verify:** Run a concrete check (build/typecheck/curl/smoke test) before moving to the next task. **No verify -> No next feature.**
3. **Security & Secrets Hygiene:**
   - **Zero secrets in code or Git.** Local key lives only in `.env` / `.dev.vars` (gitignored); production key lives only via `npx wrangler secret put GEMINI_API_KEY`.
   - Never log raw patient identifiers.
4. **One Switch, Feature Off (Kill Switch):**
   - Implement a top-level boolean feature flag (`AI_EXTRACTION_ENABLED`) in Worker env and a UI fallback toggle (`Manual/Deterministic Mode`) so a `503` spike never blocks judging.
5. **Observability & Error Tracking (Lightweight Hackathon Edition):**
   - Every `/api/*` response returns structured JSON with `request_id`, `status`, and explicit `error_code` (no silent catch blocks).
   - Return an `ai_metrics` object on every `/api/audit` response to **evaluate every AI feature**:
     - `model_used`: `"gemma-4-26b-a4b-it" | "gemma-4-31b-it" | "deterministic_fallback"`
     - `latency_ms`: number
     - `prompt_tokens` / `output_tokens`: number (cost proxy from Gemini API `usageMetadata`)
     - `fallback_triggered`: boolean
     - `validation_passed`: boolean (accuracy/schema gate)
6. **Repository Hygiene & Existing Files (`~/Desktop/M39`):**
   - Already present: `package.json`, `.gitignore`, `AGENTS.md`, `README.md`, `glossary.json`, `worker/schema.sql`, `scripts/smoke_gemma4.mjs`, `docs/`, `fixtures/`, `web/src/`, `worker/src/`.
   - Preserve existing files unless explicitly updating them for the current task.

---

## 7. Target Repository Layout

```text
~/Desktop/M39/
├── OPENCODE.md                # This master agent spec
├── AGENTS.md                  # Short guardrail summary
├── README.md                  # 4-part hackathon README (1-liner, live URL, screenshot, 1-cmd setup)
├── glossary.json              # Plain-English definitions for non-bio judges
├── .gitignore                 # Blocks node_modules/, .env, .dev.vars, .wrangler/, dist/
├── fixtures/
│   ├── case_a_cs.png          # Printed C&S: E. coli Resistant to Ceftriaxone
│   ├── case_a_rx.png          # Printed Rx: Monocef (Ceftriaxone) -> MISMATCH
│   ├── case_b_cs.png          # Printed C&S: E. coli Sensitive to Nitrofurantoin
│   └── case_b_rx.png          # Printed Rx: Furadantin (Nitrofurantoin) -> ALIGNED
├── scripts/
│   └── smoke_gemma4.mjs       # Verified 26b -> 31b -> kill-switch API check
├── worker/
│   ├── wrangler.toml          # Worker + D1 binding (`DB`)
│   ├── schema.sql             # D1 DDL + WHO AWaRe seed
│   └── src/
│       ├── index.ts           # Routes: /api/health, /api/audit, /api/commit, /api/logs, /api/export.csv
│       ├── gemma.ts           # Gemma 4 26b->31b retry, 8s timeout, tool calling, ai_metrics
│       └── rules.ts           # Deterministic WHO AWaRe & CLSI M39 checks (kill-switch safe)
└── web/
    ├── index.html
    └── src/
        ├── App.tsx            # Single-screen audit workbench (Plain-English default)
        ├── utils/hash.ts      # Browser Web Crypto SHA-256(MRN + Organism)
        └── components/
            ├── IntakePanel.tsx    # Pre-loaded Case A/B buttons + file dropzone
            ├── VerifyChips.tsx    # Editable extracted fields + Kill-Switch badge
            └── AuditReceipt.tsx   # Plain-English / Clinical toggle + D1 logs + WHONET CSV button
```

---

## 8. Ordered Execution Queue (Run One Task at a Time)

- [ ] **Task 1 — Environment & Live Hello-World:** Verify `wrangler`, initialize `worker/wrangler.toml`, create D1 DB (`m39_db`), apply `worker/schema.sql`, deploy `/api/health`, push initial commit to public GitHub.
- [ ] **Task 2 — Synthetic Fixtures:** Generate 2 clean printed-style de-identified PNG pairs (`case_a_*` mismatch, `case_b_*` aligned) inside `fixtures/` and copy to `web/public/fixtures/` for 1-click stage demos.
- [ ] **Task 3 — Worker Core (`gemma.ts` + `rules.ts` + `index.ts`):** Implement `POST /api/audit` (Gemma 4 `26b -> 31b` with 8s timeout, 1 retry on `503`, `check_stewardship_rules` tool call, `ai_metrics`, and deterministic kill-switch), `POST /api/commit` (D1 insert + duplicate-hash QA check), `GET /api/logs` (with `n < 30` flag), and `GET /api/export.csv` (WHONET format).
- [ ] **Task 4 — Frontend Vertical Slice (`web/`):** Wire `IntakePanel`, client-side `SHA-256` hashing (`utils/hash.ts`), `VerifyChips`, `AuditReceipt` (Plain-English default using `glossary.json`), and live `ai_metrics` badge. Deploy to Cloudflare Pages.
- [ ] **Task 5 — End-to-End Verification (Before 14:45):** Run Case A and Case B end-to-end 5 times in a row (including testing Kill-Switch ON and incognito mobile browser). Fix only demo-path bugs.
- [ ] **Task 6 — Code Freeze (`15:30`) & Submission (`15:30–15:50`):** Record captioned backup demo video, add screenshot + live URL to `README.md`, push final commit before `15:30`, submit before `15:50`.

---

## 9. Reference Inspiration (From Notes — Context Only)
Repos noted for UI/architecture inspiration (do **not** vendor or clone blindly into M39 during the 4-hour sprint):
- `thesysdev/openui` (generative/clean UI patterns)
- `blackshrub/jetgate`, `ashirai/spool`, `farrashaykar/Anywhere-MCP`, `atharvamhaske/viral-hook-launch`

---

## 10. Four Pillars of Engineering Judgment (Judging Lens)
Every design decision in M39 must satisfy these four pillars:
1. **Architecture:** Clean edge separation (Browser Hash -> Cloudflare Worker -> Gemma 4 / D1 -> WHONET CSV).
2. **Judgment:** Knowing what to cut (no Auth/Docker/Postgres/handwriting OCR) and improving WHONET rather than reinventing it.
3. **Security:** Client-side SHA-256 hashing, zero PII transit, zero secrets in repo, non-diagnostic guardrails.
4. **Customer Understanding:** Built for untrained hospital staff (10-second snap-verify-export) and non-medical judges (Plain-English Receipt toggle).

---

## 11. GitHub ↔ Cloudflare Sync Rules (Single Source of Truth)

**Rule: GitHub `main` is the only source of truth. Cloudflare is a deployment target, never edited by hand.**

- **Repo:** `https://github.com/Kiran-bioinfo/M39` · **Production branch:** `main`
- **Live frontend (Cloudflare Pages, project `m39`):** `https://m39-441.pages.dev`
- **Live API (Cloudflare Worker `m39-api`):** `https://m39-api.bioinformaticsengineering.workers.dev`
- **D1 database:** `m39_db` (`database_id = 62c6f805-d1f9-4fd2-b095-fdc60b255159`)

### Required flow
1. Work on a feature branch; open a PR to `main` (or commit directly to `main` only for the sprint demo path).
2. **Every push to `main` automatically deploys everything** through `.github/workflows/deploy.yml`:
   `npm ci` → `npm run build:web` (with `VITE_API_BASE`) → `wrangler d1 execute --remote worker/schema.sql` (idempotent) → `wrangler deploy` (Worker) → `wrangler pages deploy dist` (Pages) → `/api/health` smoke check.
3. Never run manual `wrangler deploy` against production unless the workflow is broken; if you must, commit and push the same change immediately so GitHub and Cloudflare stay in sync.
4. Deployment order is fixed: **D1 schema → Worker → Pages**. Pages is last because it calls the Worker.

### Secrets (never in Git)
- **GitHub Actions repository secrets** (Settings → Secrets and variables → Actions):
  - `CLOUDFLARE_API_TOKEN` — API token with Workers Scripts: Edit, D1: Edit, Cloudflare Pages: Edit, Account Settings: Read.
  - `CLOUDFLARE_ACCOUNT_ID` — `de3cdb9daf1687b7aef1a495c5f110db`.
- **Cloudflare Worker secret** (runtime only, already set): `GEMINI_API_KEY` via `npx wrangler secret put GEMINI_API_KEY --config worker/wrangler.toml`. It is never a GitHub secret, never in `web/`, never in the repo.
- `.env`, `worker/.dev.vars`, `.cf_token`, `.wrangler/`, `dist/`, `node_modules/` are gitignored. Before every push run `git status --short` and confirm none of them are staged.

### Local commands (manual fallback only)
- `npm run deploy:worker` — deploy Worker only.
- `npm run deploy:web` — build with `VITE_API_BASE` and deploy Pages from `dist/`.
- `npm run deploy` — both, in the same order as CI.
- Never use the root `wrangler.jsonc` for Pages deploys; run Pages deploy from `dist/` or with `--config worker/wrangler.toml` for the Worker.

### Post-deploy verification (must pass)
- `curl -fsS https://m39-api.bioinformaticsengineering.workers.dev/api/health` returns `ok: true` with both Gemma 4 models listed (plus `hf:gemma-4-26b-a4b-it` only when `HF_API_TOKEN` is set).
- `https://m39-441.pages.dev` loads with zero console errors; mismatch demo renders the critical ceftriaxone mismatch.
- `npm run build:web` and `npm run e2e` pass locally before pushing.

### Rollback
- Revert the bad commit on `main` and push: the workflow redeploys the previous good state.
- Worker-only emergency: `npx wrangler rollback --config worker/wrangler.toml`.
- D1 schema changes must be additive/idempotent (`CREATE TABLE IF NOT EXISTS`, `INSERT OR IGNORE`) so the workflow can safely re-run them on every push.
