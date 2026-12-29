# Product Engineering & AI-Assisted Development Playbook (`Kiran.md`)

A general-purpose technical blueprint for planning, architecting, building, verifying, and shipping any software product cleanly—whether starting from scratch (greenfield) or joining an existing codebase (brownfield).

> **Iron Rule:** *"If you cannot explain it, do not ship it."*
> Never merge, deploy, or expose code—human-written or AI-generated—that you cannot trace, debug, and explain line by line.

---

## 1. Core Mindset & The PBCS Lifecycle

Every product build follows a disciplined four-stage loop called **PBCS**:

1. **Plan** — Define scope, non-goals, data schema, and rules in Markdown before writing code.
2. **Build** — Implement one vertical feature slice at a time inside a clean modular architecture.
3. **Check** — Run automated end-to-end tests, review diffs, and verify security/runtime assumptions.
4. **Ship** — Deploy with isolated secrets, CI/CD, reverse proxying, monitoring, and backups.

### Three Operating Habits
- **Prepare:** Never open an editor or coding agent without written requirements.
- **Understand (Atomic / Break Commits):** Break work into small, single-purpose Git commits. If a feature breaks production, an atomic commit lets you isolate and revert the exact change in seconds (`git bisect` / `git revert`) without losing unrelated work.
- **Ship + Document:** Shipping is incomplete until setup instructions, architecture notes, and usage documentation match the live code.

### Development Based on `.md` Files
Treat Markdown files inside the repository as the **single source of truth**, not ephemeral chat threads:
- **SRD (Software Requirements Document):** Captures system-level technical requirements—performance budgets, security boundaries, supported runtimes, integrations, and infrastructure constraints.
- **FRD (Functional Requirements Document):** Captures user-facing behavior—screens, API endpoints, validation rules, error states, and exact input/output contracts.
- **Why:** Chat history scrolls away and degrades. Version-controlled `.md` specs stay searchable, diffable in Git, and readable by both humans and coding agents across every session.

---

## 2. Anatomy of an AI Coding Setup

An AI coding environment has **three distinct layers**. Diagnosing poor output means identifying which layer failed:

1. **Model:** The underlying reasoning engine. Use stronger reasoning models (for example, DeepSeek or frontier reasoning models) for complex architecture, schema design, and hard debugging; use faster, cheaper models for boilerplate and mechanical refactors.
2. **Agent Loop:** The execution cycle where the tool reads files, edits code, runs terminal commands/tests, inspects errors, and iterates until checks pass.
3. **Context (Memory):** Everything currently loaded into the model's working window—files, diffs, docs, rule files, and prior messages.

### Context Window Health (Green / Yellow / Red Rule)
Monitor context saturation continuously during a build session:
- **Green (0–50% full):** Clean, focused, high-accuracy reasoning. Ideal for architecture and complex logic.
- **Yellow (50–75% full):** Context is filling with old logs and superseded attempts. Summarize progress into a `.md` file or compact the session.
- **Red (75%+ full):** High risk of drift, forgotten constraints, and hallucinated APIs. **Stop, save state to Markdown, and start a fresh session.**

### How to Run Models (When & Why)
| Hosting Option | Tools / Providers | When to Use | Why to Use |
| :--- | :--- | :--- | :--- |
| **Paid Plan / Direct API** | Frontier subscriptions or direct APIs | Production builds, complex architecture, tight deadlines | Highest reasoning quality, predictable rate limits, minimal friction |
| **Free Hosted Routers** | OpenRouter, OmniRouter, NVIDIA NIM | Prototyping, hackathons, testing multiple models side by side | Zero upfront cost, easy switching across open-weight and hosted models |
| **Local on Laptop** | Ollama, llama.cpp | Offline work, strict data privacy, zero API spend | Code and sensitive data never leave your machine (bounded by local GPU VRAM & RAM) |

### Terminal Workspace (`cmux`)
- **When to use:** Whenever you are running parallel coding agents, dev servers, test runners, and local browser previews at the same time.
- **Why to use:** Standard terminals force you to juggle scattered tabs and miss when an agent stalls for approval. A dedicated agent multiplexer (`cmux`) gives you vertical workspaces, split panes, attention notifications when an agent needs input, and integrated browser control in one window.

### Rule Files (`CLAUDE.md` / `OPENCODE.md` / `AGENTS.md`)
- **When to use:** On Day 1 of every repository, before generating the first line of code.
- **Why to use:** Prevents repeating the same style, stack, and safety rules in every prompt. Put exact build/test commands, folder structure rules, forbidden patterns, and environment versions here so every agent session obeys them automatically.

### The 4-Part Prompt Structure
When delegating any non-trivial task to an AI coding agent, include all four elements:
1. **Mentor (Role & Standards):** Define the engineering bar (e.g., strict typing, clean error handling, no silent fallbacks).
2. **Problem:** State the exact current issue, file paths, and constraints.
3. **Achieve (Expected Output):** Define the exact behavior and success criteria.
4. **Example Output:** Provide a concrete sample payload, UI state, or CLI output so the model never guesses the format.

---

## 3. Planning Before Coding

### Why Planning Matters: "Short Prompt = Many Hidden Decisions"
A one-line prompt like *"build a dashboard"* forces an AI to silently guess authentication, database schema, error handling, state management, and folder layout. Every unstated decision becomes technical debt you have to untangle later.

### Write 3 Files First (Before Any Application Code)
1. **`PRD.md`** — Product Requirements Document defining scope and explicit boundaries.
2. **`Schema`** — Database tables, relationships, indexes, and constraints (e.g., `schema.prisma` or SQL DDL).
3. **`CLAUDE.md` / `OpenCode.md`** — The repository rule file governing tools, versions, conventions, and verification commands.

### Complete 9-Part `PRD.md` Blueprint
Every new product starts with these nine sections:
1. **Problem:** What specific pain exists today and why current workarounds fail.
2. **Users:** Who uses the product and in what real-world environment.
3. **Goals:** Measurable outcomes that define success.
4. **Must Have:** The minimal core features required for v1 to work end to end.
5. **Will Not Have *(Most Important Section)*:** Explicit non-goals and out-of-scope features. This prevents scope creep and stops AI agents from hallucinating extra subsystems you never asked for.
6. **Main Flows (User Stories):** Step-by-step journeys from entry point to completion, including failure/edge states.
7. **Data:** What entities are stored, where they come from, privacy/retention rules, and data formats.
8. **Risks & Rules:** Hard technical, security, legal, or business invariants that must never be violated.
9. **Done When (Testing):** Concrete, testable acceptance criteria proving the feature is complete.

### Goal Decomposition: The 3x3 Grid Method (Mandalart / Harada Technique)
- **When to use:** When a product goal feels too large or vague to turn into tickets.
- **How & Why:** Draw a 3x3 grid. Put the **Core Product Goal** in the center cell. Fill the surrounding 8 cells with the 8 essential pillars required to reach it (e.g., Auth, Data Schema, Core Feature, Testing, Security, Deployment, Monitoring, Docs). Expand each pillar into its own 3x3 grid of concrete tasks.
- **First Feature Block Rule:** Ask *"Which single feature is the 1st vertical block?"* Build one thin end-to-end slice (UI -> API -> DB -> Test) before adding secondary features.

### Tech Stack Selection Rule
> **"Pick the tech you can debug."**
- Never choose a trending framework just because an AI can generate starter code for it.
- Choose languages, frameworks, and databases where you understand the stack traces, runtime behavior, and tooling well enough to fix production bugs yourself.

---

## 4. Architecture, Schema & Code Organization

### Feature-Sliced Design (FSD)
- **When to use:** Any frontend or full-stack application expected to grow beyond a few screens.
- **Why to use:** Grouping files purely by technical type (`/components`, `/hooks`, `/utils`) creates tangled cross-imports as the app grows. **Feature-Sliced Design** organizes code into strict unidirectional layers (e.g., `app -> pages -> widgets -> features -> entities -> shared`), isolating each business feature in its own slice so editing one feature cannot accidentally break another.

### Modular Hierarchy: Feature -> Package -> Function
- **Feature:** A self-contained user capability.
- **Package / Module:** A focused folder or module with a clean public interface.
- **Function:** A small, single-responsibility function with clear inputs and outputs.

### Utility Files (`utils/` — Reusable Functions)
- **When to use:** Whenever formatting, validation, hashing, date handling, or API parsing logic is needed in more than one place.
- **Why to use:** Centralizing pure reusable functions eliminates duplicate code, reduces bundle size, improves **load speed** through tree-shaking and caching, and gives you one place to fix bugs and write unit tests.

### Declarative Database Schema (`schema.prisma`)
- **When to use:** Any product backed by a relational or structured database.
- **Why to use:** A declarative schema file acts as a single source of truth for tables, relations, foreign keys, and generated static types. It generates reproducible migrations and catches schema mismatches at compile time instead of crashing in production.

### Environment & Runtime Verification (Avoiding the "Installed Language" Mistake)
- **The Mistake:** Letting an agent assume whatever language or runtime version happens to be installed on the machine (e.g., wrong Python/Node version, mismatched package manager, or generating code in a language your target server doesn't run).
- **The Fix:** Always inspect and pin exact system runtimes before building (`node -v`, `python3 --version`, `.nvmrc`, `pyproject.toml`, `Dockerfile`, lockfiles) and record them explicitly in your rule file.

---

## 5. Grounding in Live Docs & Joining Existing Projects

### Keeping Documentation Current (`Context7`)
- **The Problem:** LLMs are trained on snapshots of the web and routinely generate deprecated syntax from **old versions** of libraries.
- **The Workflow:**
  1. Never trust memory for fast-moving frameworks or SDKs.
  2. **Feed live docs (`Context7`):** Use Context7 to inject up-to-date, version-specific official documentation directly into the coding agent's context.
  3. **Provide a Real Example:** Pair the docs with one verified, working code example from the current version so the agent matches exact signatures.

### Joining an Existing Project (Brownfield 4-Step Protocol)
Never edit unfamiliar production code blindly. Use **Graphify** (a codebase knowledge-graph tool that maps files, functions, and dependencies into queryable modules) and follow four steps:

1. **Map:** Run `Graphify` to visualize all modules, entry points, callers, and dependency boundaries.
2. **Ask:** Query the graph and codebase to trace how data flows and identify the blast radius of any planned change.
3. **Write Down:** Document your architectural understanding, module map, and data flows in Markdown before making edits.
4. **Protect (`hack.md` + Tests):**
   - Create/maintain a `hack.md` (or quirks log) documenting fragile legacy behavior, workarounds, and non-obvious constraints.
   - Write **characterization tests** around existing behavior *before* refactoring so you immediately know if a change breaks something silently.

---

## 6. Verification: Test, Review, Security & Abuse Controls

Run three gates before every release: **Test -> Review -> Security**.

### End-to-End Browser Testing (`Playwright`)
- **When to use:** On every critical user flow (signup, login, form submission, payments, core CRUD workflows).
- **Why to use:** Unit tests can pass while the actual UI is broken. **Playwright** drives a real browser like a real user:
  - **One behavior per test:** Each test verifies a single clear user outcome.
  - **Break it on purpose once:** Temporarily invert the logic or sort order to confirm the test actually fails—proving it isn't a false-green test.

### Pull Request & Diff Review (`Pull`)
- Review every diff before merging to `main`.
- Apply the Iron Rule: if a block of code cannot be explained clearly, reject or simplify it before merging.

### Production Security, Abuse & Attribution Controls
| Control | When to Use | Why to Use |
| :--- | :--- | :--- |
| **Rate Limiting** | Every public API, auth route, search bar, or LLM-backed endpoint | Stops brute-force attacks, scraping, and runaway compute/API bills |
| **Device Fingerprinting** | Free-tier apps, voting/submission forms, or abuse-prone public endpoints | Detects automated bots and duplicate abuse without forcing heavy account friction |
| **UTM Source Tracking** | Any public launch, landing page, or shared link | Measures which channels actually bring real users instead of guessing |

---

## 7. Shipping, CI/CD, Monitoring & Maintenance

### Pre-Launch Shipping Checklist (`Ship`)
1. **Host:** Choose a reliable deployment target (managed PaaS, VPS, or edge platform) matched to your workload.
2. **Domain:** Configure custom domain, DNS records, and automatic HTTPS/TLS certificates.
3. **Secrets:** Store API keys, DB credentials, and signing secrets strictly in environment variables or a secret manager—never hardcoded or committed to Git.
4. **Database:** Provision a managed production database, run versioned migrations, and configure connection pooling.
5. **Networking (`VPN` & `Nginx`):**
   - **VPN (e.g., Tailscale / WireGuard):** Lock down admin panels, staging servers, SSH, and internal databases so they are never exposed to the public internet.
   - **Nginx (Reverse Proxy):** Handle TLS termination, routing, gzip/caching, request size limits, and edge rate limiting in front of your app server.

### Automated Pipeline (`ci.yml`)
Configure a CI/CD workflow file (e.g., `.github/workflows/ci.yml`) that runs automatically on every push and pull request:
- **CI/CD:** Install from lockfile -> lint -> typecheck -> unit tests -> Playwright E2E tests -> build -> deploy.
- **Security:** Automated secret scanning and dependency vulnerability checks.

### Production Monitoring (3 Pillars + Audit Trail)
Once live, never fly blind:
1. **Logs & Audit Logs:** Emit structured JSON logs for requests and immutable **audit logs** for sensitive state changes (who changed what, and when).
2. **Error Tracking & Developer Alerts:** Capture unhandled exceptions with **full diagnostic context** (stack trace, route, input shape, user/session ID) and push instant notifications to the developer.
3. **Uptime Monitoring:** Run external health-check pings against a `/health` endpoint so you learn about downtime before users report it.

### Maintenance & Operational Hygiene
- **Automated Backups:** Schedule automated database backups and periodically test restoring from a backup (an untested backup is not a backup).
- **No Auto-Updating Packages:** Always commit lockfiles and pin versions. Never allow automatic unreviewed dependency upgrades in production—upgrade intentionally on a branch and run your full CI suite first.
- **Delete What You Do Not Need:** Regularly remove unused packages, dead routes, orphaned components, and old feature flags. Less code means faster builds, smaller attack surface, and simpler debugging.

---

## 8. Quick-Reference Tool & Process Matrix

| Tool / Process | Stage | When to Use | Why to Use |
| :--- | :--- | :--- | :--- |
| **`PRD.md` (with `Will Not Have`)** | Plan | Before writing any code on a new product | Eliminates hidden AI assumptions and blocks scope creep |
| **`SRD` & `FRD`** | Plan | When system constraints and user flows need formal clarity | Separates technical architecture rules from functional user specs |
| **3x3 Goal Grid (Harada / Mandalart)** | Plan | When breaking a large product vision into executable work | Turns one big goal into 8 structured pillars and concrete tasks |
| **`CLAUDE.md` / `OpenCode.md`** | Plan / Build | Day 1 of every repository | Enforces stack, commands, versions, and guardrails in every AI session |
| **`schema.prisma` (Declarative Schema)** | Plan / Build | Any database-backed application | Single source of truth for tables, migrations, and static types |
| **`cmux`** | Build | Running multiple AI agents, servers, and test suites | Keeps parallel terminals, notifications, and browser tabs organized |
| **`OpenRouter` / `OmniRouter` / `NVIDIA` / Local** | Build | Selecting how to run LLMs | Balances cost, privacy, hardware limits, and reasoning power |
| **Feature-Sliced Design (FSD)** | Build | Any growing frontend or full-stack app | Isolates business features so changes don't ripple across the app |
| **Utility Files (`utils/`)** | Build | Repeated pure logic across multiple modules | Cuts duplication, improves load speed, and simplifies unit testing |
| **`Context7`** | Build | Working with fast-changing libraries or SDKs | Injects live, version-accurate docs to stop stale-API hallucinations |
| **`Graphify` + `hack.md`** | Onboard / Build | Joining an existing unfamiliar codebase | Maps modules/dependencies and documents fragile quirks before editing |
| **`Playwright`** | Check | Testing critical user journeys before merging | Verifies real browser behavior end to end (one behavior per test) |
| **Rate Limit + Device Fingerprinting** | Check / Ship | Public APIs, auth endpoints, or LLM-backed features | Prevents abuse, scraping, and runaway server/API costs |
| **UTM Source** | Ship | Sharing product links publicly | Tracks which acquisition channels actually convert |
| **`ci.yml` (CI/CD)** | Ship | Every repository with automated tests or deployments | Blocks broken code from reaching production automatically |
| **VPN + `Nginx`** | Ship | Deploying self-hosted or hybrid production infrastructure | Keeps internal ports private and adds TLS + reverse-proxy protection |
| **Logs, Error Alerts, Uptime, Backups** | Maintain | From Day 1 of production traffic | Catches outages fast with full stack context and guarantees recovery |
