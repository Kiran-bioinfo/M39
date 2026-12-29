// M39 end-to-end API flow verification against a running local Worker.
// Usage: npm run e2e   (Worker must be running on http://127.0.0.1:8787)
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";

const BASE = process.env.M39_API ?? "http://127.0.0.1:8787";
let passed = 0;
let failed = 0;

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function req(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers ?? {}) },
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* ignore */
  }
  return { status: res.status, body };
}

const png = (name) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url)).toString("base64");
const hash = (s) => createHash("sha256").update(s).digest("hex");

console.log(`\nM39 E2E against ${BASE}\n`);

// 1. Health
console.log("1) /api/health");
const health = await req("/api/health");
check("returns ok", health.status === 200 && health.body?.ok === true);
const expectedModels = health.body?.hf_fallback_enabled
  ? ["gemma-4-26b-a4b-it", "gemma-4-31b-it", "hf:gemma-4-26b-a4b-it"]
  : ["gemma-4-26b-a4b-it", "gemma-4-31b-it"];
check("uses only Gemma 4 models", JSON.stringify(health.body?.models ?? []) === JSON.stringify(expectedModels), JSON.stringify(health.body?.models));

// 2. Rules engine
console.log("2) /api/rules deterministic D1 lookup");
const rules = await req("/api/rules?drug=ceftriaxone&organism=Escherichia%20coli");
check("ceftriaxone is WHO AWaRe Watch", rules.body?.tier === "Watch");
check("local n < 30 flagged unreliable (CLSI M39)", rules.body?.n > 0 && rules.body?.reliable === false, `n=${rules.body?.n}`);

// 3. Analyze mismatch demo (live Gemma or kill-switch)
console.log("3) POST /api/analyze — mismatch demo");
const t0 = Date.now();
const mismatch = await req("/api/analyze", {
  method: "POST",
  body: JSON.stringify({
    isolate_hash: hash("e2e-mismatch-" + randomUUID()),
    source_ref: "E2E-DEMO-1042",
    demo_fixture: "mismatch",
    images: [
      { mime: "image/png", data: png("mismatch_cs.png") },
      { mime: "image/png", data: png("mismatch_rx.png") },
    ],
  }),
});
console.log(`   (took ${Date.now() - t0}ms, mode=${mismatch.body?.mode}, model=${mismatch.body?.model_used})`);
check("HTTP 200 + ok", mismatch.status === 200 && mismatch.body?.ok === true, JSON.stringify(mismatch.body).slice(0, 200));
check("organism is Escherichia coli", mismatch.body?.extraction?.organism === "Escherichia coli");
check("critical mismatch detected", mismatch.body?.validation?.any_mismatch === true);
const crit = (mismatch.body?.validation?.items ?? []).find((i) => i.generic_drug === "ceftriaxone");
check("ceftriaxone flagged critical + AWaRe Watch", crit?.severity === "critical" && crit?.aware_tier === "Watch");
check("n<30 reliability flag present", crit?.stats?.n > 0 && crit?.stats?.reliable === false);
check("disclaimer is non-diagnostic", /non-diagnostic/i.test(mismatch.body?.disclaimer ?? ""));

// 4. Analyze clean demo
console.log("4) POST /api/analyze — clean demo");
const clean = await req("/api/analyze", {
  method: "POST",
  body: JSON.stringify({
    isolate_hash: hash("e2e-clean-" + randomUUID()),
    demo_fixture: "clean",
    images: [
      { mime: "image/png", data: png("clean_cs.png") },
      { mime: "image/png", data: png("clean_rx.png") },
    ],
  }),
});
check("HTTP 200 + ok", clean.status === 200 && clean.body?.ok === true);
check("no mismatch on clean case", clean.body?.validation?.any_mismatch === false);
check("Klebsiella pneumoniae extracted", clean.body?.extraction?.organism === "Klebsiella pneumoniae");

// 5. Commit + duplicate QA warning (CLSI M39 first-isolate rule)
console.log("5) POST /api/commit — save + duplicate guard");
const isoHash = hash("e2e-commit-" + randomUUID());
const extraction = mismatch.body.extraction;
const commit1 = await req("/api/commit", {
  method: "POST",
  body: JSON.stringify({
    isolate_hash: isoHash,
    extraction,
    source_ref: "E2E-REG-77",
    model_used: mismatch.body.model_used,
    mode: mismatch.body.mode,
  }),
});
check("first commit saves", commit1.status === 200 && commit1.body?.saved === true);
const commit2 = await req("/api/commit", {
  method: "POST",
  body: JSON.stringify({ isolate_hash: isoHash, extraction, source_ref: "E2E-REG-77" }),
});
check("second commit warns duplicate, not double-counted", commit2.body?.duplicate_warning === true && commit2.body?.saved === false);

// 6. Guardrail: block incomplete save
console.log("6) POST /api/commit — EKSUTH guardrail on missing fields");
const badCommit = await req("/api/commit", {
  method: "POST",
  body: JSON.stringify({
    isolate_hash: hash("e2e-bad-" + randomUUID()),
    extraction: { organism: "", susceptibility_rows: [], prescription_items: [], confidence: 0 },
  }),
});
check("incomplete record rejected with 400", badCommit.status === 400 && badCommit.body?.ok === false);

// 7. Kill-switch manual chips path
console.log("7) POST /api/analyze — manual chips fallback");
const manual = await req("/api/analyze", {
  method: "POST",
  body: JSON.stringify({
    isolate_hash: hash("e2e-manual-" + randomUUID()),
    manual: {
      organism: "E. coli",
      susceptibility_rows: [{ antibiotic: "ciprofloxacin", result: "R" }],
      prescription_items: [{ brand_name: "Cifran", generic_name: "ciprofloxacin", dose: "500mg BD" }],
      confidence: 0.6,
    },
  }),
});
check("manual path ok + normalized brand", manual.body?.extraction?.prescription_items?.[0]?.generic_name === "ciprofloxacin");
check("manual path flags mismatch", manual.body?.validation?.any_mismatch === true);

// 8. Multilingual checklist
console.log("8) POST /api/checklist — Gujarati fallback/live");
const gu = await req("/api/checklist", {
  method: "POST",
  body: JSON.stringify({
    language: "gu",
    organism: "Escherichia coli",
    generic_drug: "ceftriaxone",
    brand_name: "Monocef",
    susceptibility: "R",
    aware_tier: "Watch",
    mismatch: true,
  }),
});
check("returns >= 5 checklist bullets in Gujarati script", (gu.body?.items?.length ?? 0) >= 5 && /[\u0A80-\u0AFF]/.test(gu.body.items.join(" ")));
const hi = await req("/api/checklist", {
  method: "POST",
  body: JSON.stringify({
    language: "hi",
    organism: "Escherichia coli",
    generic_drug: "ceftriaxone",
    susceptibility: "R",
    aware_tier: "Watch",
    mismatch: true,
  }),
});
check("returns Hindi checklist", (hi.body?.items?.length ?? 0) >= 5 && /[\u0900-\u097F]/.test(hi.body.items.join(" ")));

// 9. Long-context trend summary
console.log("9) POST /api/summary — long-context audit summary");
const summary = await req("/api/summary", { method: "POST" });
check("summary returned", summary.status === 200 && (summary.body?.summary?.length ?? 0) > 60);
check("feeds >= 40 audit logs in one context", summary.body?.logs_in_context >= 40, `logs=${summary.body?.logs_in_context}`);
check("flags n<30 unreliability", /n\s*<\s*30|unreliable/i.test(summary.body?.summary ?? ""));

// 10. Audit listing
console.log("10) GET /api/audit");
const audit = await req("/api/audit?limit=100");
check("committed hash present in audit", (audit.body?.rows ?? []).some((r) => r.isolate_hash.startsWith(isoHash.slice(0, 8))));
check("seed rows flagged as synthetic", (audit.body?.rows ?? []).some((r) => r.synthetic_seed === true));

// 11. Bad hash validation
console.log("11) Input validation");
const badHash = await req("/api/analyze", { method: "POST", body: JSON.stringify({ isolate_hash: "not-a-hash" }) });
check("non-SHA256 isolate hash rejected", badHash.status === 400);

console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
