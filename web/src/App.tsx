import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import glossary from "../../glossary.json";

// In production VITE_API_BASE points at the deployed Worker (e.g. https://m39-api.*.workers.dev);
// locally it is empty so requests hit the Vite proxy at /api.
const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? "").replace(/\/$/, "");

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type SusResult = "R" | "S" | "I";
type SusRow = { antibiotic: string; result: SusResult };
type RxItem = { brand_name: string; generic_name: string; dose: string };
type Extraction = {
  organism: string;
  specimen: string;
  susceptibility_rows: SusRow[];
  prescription_items: RxItem[];
  confidence: number;
  notes?: string;
};
type Attempt = { model: string; ok: boolean; status?: number; error?: string; ms: number };
type Stats = { n: number; resistant: number; rate: number; reliable: boolean };
type ServerVItem = {
  generic_drug: string;
  brand_name: string;
  dose: string;
  aware_tier: string;
  aware_notes: string | null;
  susceptibility: string;
  mismatch: boolean;
  severity: "critical" | "concordant" | "intermediate" | "not_tested";
  stats: Stats;
};
type Validation = {
  items: ServerVItem[];
  mismatch_count: number;
  any_mismatch: boolean;
  isolate_hash: string;
  duplicate_warning: boolean;
};
type AnalyzeResp = {
  ok: boolean;
  mode: "live" | "fallback" | "kill-switch";
  model_used: string | null;
  model_chain: Attempt[];
  latency_ms: number;
  extraction: Extraction;
  validation: Validation;
  function_calls: { name: string; args: Record<string, unknown>; result: unknown }[];
  gemma_stewardship_note: string | null;
  disclaimer: string;
};
type ImageSlot = { name: string; mime: string; data: string; preview: string };
type FixtureKey = "mismatch" | "clean";
type Lang = "en" | "gu" | "hi";
type AuditRow = {
  id: number;
  isolate_hash: string;
  organism: string;
  generic_drug: string;
  susceptibility: string;
  mismatch_flag: number;
  aware_tier: string | null;
  source_ref: string | null;
  model_used: string | null;
  mode: string | null;
  created_at: string;
  synthetic_seed: boolean;
};

const DEMOS: Record<
  FixtureKey,
  { label: string; blurb: string; cs: string; rx: string; organism: string; mrn: string; sourceRef: string }
> = {
  mismatch: {
    label: "Load mismatch demo",
    blurb: "E. coli · Ceftriaxone marked R · Rx: Monocef (ceftriaxone)",
    cs: "/fixtures/mismatch_cs.png",
    rx: "/fixtures/mismatch_rx.png",
    organism: "Escherichia coli",
    mrn: "M39-DEMO-001",
    sourceRef: "DEMO-CS-1042",
  },
  clean: {
    label: "Load clean demo",
    blurb: "K. pneumoniae · Ceftriaxone marked S · Rx: Ceftriaxone",
    cs: "/fixtures/clean_cs.png",
    rx: "/fixtures/clean_rx.png",
    organism: "Klebsiella pneumoniae",
    mrn: "M39-DEMO-002",
    sourceRef: "DEMO-CS-2088",
  },
};

const LANG_LABEL: Record<Lang, string> = { en: "English", gu: "ગુજરાતી", hi: "हिंदी" };
const CLEAN_DRUG: Record<Lang, string> = { en: "ceftriaxone", gu: "ceftriaxone", hi: "ceftriaxone" };
void CLEAN_DRUG;

function normalizeDrug(raw: string): string {
  const s = raw.trim().toLowerCase();
  const brands: Record<string, string> = {
    monocef: "ceftriaxone",
    taxim: "ceftriaxone",
    "taxim-o": "ceftriaxone",
    cifran: "ciprofloxacin",
    augmentin: "amoxicillin-clavulanate",
    meronem: "meropenem",
    zifi: "cefixime",
    macrobid: "nitrofurantoin",
  };
  if (brands[s]) return brands[s];
  const first = s.split(/[\s,/]+/)[0];
  return brands[first] ?? s.replace(/\s*(?:\/|,)\s*/g, "-");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function fileToSlot(file: File): Promise<ImageSlot> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const data = bytesToBase64(bytes);
  return {
    name: file.name,
    mime: file.type || "image/png",
    data,
    preview: URL.createObjectURL(file),
  };
}

function Term({ k, children }: { k: keyof typeof glossary; children?: ReactNode }) {
  const tip = (glossary as Record<string, string>)[k];
  return (
    <span className="term" tabIndex={0} data-tip={tip}>
      {children ?? k}
    </span>
  );
}

function ModeBadge({ mode, model }: { mode: string; model: string | null }) {
  const cls = mode === "live" ? "badge live" : mode === "fallback" ? "badge fallback" : "badge kill";
  const label =
    mode === "live"
      ? `Gemma 4 live · ${model}`
      : mode === "fallback"
      ? `Gemma 4 fallback · ${model}`
      : "Kill-switch · deterministic";
  return (
    <span className={cls}>
      <span className="dot" />
      {label}
    </span>
  );
}

function resultColor(r: string): string {
  if (r === "R") return "res-r";
  if (r === "S") return "res-s";
  if (r === "I") return "res-i";
  return "res-na";
}

function csvEscape(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export default function App() {
  const [csSlot, setCsSlot] = useState<ImageSlot | null>(null);
  const [rxSlot, setRxSlot] = useState<ImageSlot | null>(null);
  const [fixture, setFixture] = useState<FixtureKey | null>(null);
  const [mrn, setMrn] = useState("");
  const [organismHint, setOrganismHint] = useState("");
  const [sourceRef, setSourceRef] = useState("");
  const [plainMode, setPlainMode] = useState(true);
  const [isolateHash, setIsolateHash] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResp | null>(null);
  const [extraction, setExtraction] = useState<Extraction | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitMsg, setCommitMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [committing, setCommitting] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [checklist, setChecklist] = useState<{ items: string[]; mode: string; model_used: string | null } | null>(null);
  const [checklistBusy, setChecklistBusy] = useState(false);
  const [audit, setAudit] = useState<{ total: number; mismatches: number; rows: AuditRow[] }>({
    total: 0,
    mismatches: 0,
    rows: [],
  });
  const [summary, setSummary] = useState<{
    summary: string;
    mode: string;
    model_used: string | null;
    logs_in_context: number;
  } | null>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [newDrug, setNewDrug] = useState("");
  const checklistTrigger = useRef(0);
  const [checklistNonce, setChecklistNonce] = useState(0);

  const refreshAudit = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/api/audit?limit=60`);
      const d = await r.json();
      if (d.ok) setAudit({ total: d.total, mismatches: d.mismatches, rows: d.rows });
    } catch {
      /* offline is fine; audit panel just stays empty */
    }
  }, []);

  useEffect(() => {
    refreshAudit();
  }, [refreshAudit]);

  const loadDemo = useCallback(async (key: FixtureKey) => {
    setError(null);
    setCommitMsg(null);
    const demo = DEMOS[key];
    try {
      const [csRes, rxRes] = await Promise.all([fetch(demo.cs), fetch(demo.rx)]);
      const [csBlob, rxBlob] = await Promise.all([csRes.blob(), rxRes.blob()]);
      const mk = async (blob: Blob, name: string): Promise<ImageSlot> => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return {
          name,
          mime: "image/png",
          data: bytesToBase64(bytes),
          preview: URL.createObjectURL(blob),
        };
      };
      const [cs, rx] = await Promise.all([
        mk(csBlob, `${key}_cs.png`),
        mk(rxBlob, `${key}_rx.png`),
      ]);
      setCsSlot(cs);
      setRxSlot(rx);
      setFixture(key);
      setMrn(demo.mrn);
      setOrganismHint(demo.organism);
      setSourceRef(demo.sourceRef);
      setResult(null);
      setExtraction(null);
      setChecklist(null);
      setSummary(null);
      setNewDrug("");
    } catch (e: any) {
      setError(`Could not load demo fixtures: ${e.message ?? e}`);
    }
  }, []);

  async function onPick(slot: "cs" | "rx", file: File | null | undefined) {
    if (!file) return;
    setError(null);
    setCommitMsg(null);
    const s = await fileToSlot(file);
    if (slot === "cs") setCsSlot(s);
    else setRxSlot(s);
    setFixture(null);
  }

  async function analyze() {
    if (!csSlot && !rxSlot) {
      setError("Upload a de-identified C&S report and prescription, or load a demo case.");
      return;
    }
    if (!mrn.trim()) {
      setError("Enter a local MRN/pseudonym first. It is hashed on this device and never uploaded.");
      return;
    }
    setAnalyzing(true);
    setError(null);
    setCommitMsg(null);
    setSummary(null);
    try {
      const hash = await sha256Hex(`${mrn.trim()}|${(organismHint.trim() || "unspecified").toLowerCase()}`);
      setIsolateHash(hash);
      const images = [csSlot, rxSlot]
        .filter((s): s is ImageSlot => Boolean(s))
        .map((s) => ({ mime: s.mime, data: s.data }));
      const resp = await fetch(`${API_BASE}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isolate_hash: hash,
          source_ref: sourceRef || null,
          images,
          demo_fixture: fixture,
        }),
      });
      const data: AnalyzeResp & { ok: boolean; error?: string } = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error ?? `Analyze failed (${resp.status})`);
      setResult(data);
      setExtraction(data.extraction);
      checklistTrigger.current += 1;
      setChecklistNonce((n) => n + 1);
    } catch (e: any) {
      setError(e.message ?? String(e));
    } finally {
      setAnalyzing(false);
    }
  }

  // Fetch multilingual non-diagnostic checklist whenever language or analysis changes.
  useEffect(() => {
    if (!extraction || !result) return;
    let cancelled = false;
    (async () => {
      setChecklistBusy(true);
      try {
        const firstItem = effectiveItems[0];
        const resp = await fetch(`${API_BASE}/api/checklist`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            language: lang,
            organism: extraction.organism,
            generic_drug: firstItem?.generic_drug ?? "",
            brand_name: firstItem?.brand_name ?? "",
            susceptibility: firstItem?.susceptibility ?? "Not tested",
            aware_tier: firstItem?.aware_tier ?? "Unclassified",
            mismatch: firstItem?.mismatch ?? false,
          }),
        });
        const d = await resp.json();
        if (!cancelled && d.ok) setChecklist({ items: d.items, mode: d.mode, model_used: d.model_used });
      } catch {
        /* checklist is non-critical */
      } finally {
        if (!cancelled) setChecklistBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, checklistNonce]);

  // Client-side re-derivation so editing chips updates mismatch alerts immediately.
  const effectiveItems = useMemo<ServerVItem[]>(() => {
    if (!extraction || !result) return [];
    const serverByDrug = new Map(result.validation.items.map((i) => [i.generic_drug, i]));
    const seen = new Set<string>();
    const out: ServerVItem[] = [];
    for (const p of extraction.prescription_items) {
      const generic = normalizeDrug(p.generic_name || p.brand_name);
      if (!generic || seen.has(generic)) continue;
      seen.add(generic);
      let sus: string | null = null;
      for (const row of extraction.susceptibility_rows) {
        const ab = normalizeDrug(row.antibiotic);
        if (ab === generic || ab.includes(generic) || generic.includes(ab)) {
          sus = row.result;
          break;
        }
      }
      const prev = serverByDrug.get(generic);
      const severity: ServerVItem["severity"] =
        sus === null ? "not_tested" : sus === "R" ? "critical" : sus === "I" ? "intermediate" : "concordant";
      out.push({
        generic_drug: generic,
        brand_name: p.brand_name,
        dose: p.dose,
        aware_tier: prev?.aware_tier && prev.aware_tier !== "Unclassified" ? prev.aware_tier : prev?.aware_tier ?? "Unclassified",
        aware_notes: prev?.aware_notes ?? null,
        susceptibility: sus ?? "Not tested",
        mismatch: sus === "R",
        severity,
        stats: prev?.stats ?? { n: 0, resistant: 0, rate: 0, reliable: false },
      });
    }
    return out;
  }, [extraction, result]);

  const mismatchCount = effectiveItems.filter((i) => i.mismatch).length;
  const anyMismatch = mismatchCount > 0;

  function editExtraction(updater: (prev: Extraction) => Extraction) {
    setExtraction((prev) => (prev ? updater(structuredClone(prev)) : prev));
    setCommitMsg(null);
  }

  function cycleResult(idx: number) {
    editExtraction((ex) => {
      const order: SusResult[] = ["R", "S", "I"];
      const cur = ex.susceptibility_rows[idx].result;
      ex.susceptibility_rows[idx].result = order[(order.indexOf(cur) + 1) % order.length];
      return ex;
    });
  }

  function removeRx(idx: number) {
    editExtraction((ex) => {
      ex.prescription_items.splice(idx, 1);
      return ex;
    });
  }

  function addDrug() {
    const generic = normalizeDrug(newDrug);
    if (!generic) return;
    editExtraction((ex) => {
      if (!ex.prescription_items.some((p) => normalizeDrug(p.generic_name) === generic)) {
        ex.prescription_items.push({ brand_name: newDrug.trim(), generic_name: generic, dose: "" });
      }
      return ex;
    });
    setNewDrug("");
  }

  function removeSus(idx: number) {
    editExtraction((ex) => {
      ex.susceptibility_rows.splice(idx, 1);
      return ex;
    });
  }

  async function commit() {
    if (!extraction || !result || !isolateHash) return;
    setCommitting(true);
    setCommitMsg(null);
    try {
      const resp = await fetch(`${API_BASE}/api/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isolate_hash: isolateHash,
          extraction,
          source_ref: sourceRef || null,
          model_used: result.model_used,
          mode: result.mode,
        }),
      });
      const d = await resp.json();
      if (!resp.ok || !d.ok) throw new Error(d.error ?? `Save failed (${resp.status})`);
      setResult((prev) =>
        prev
          ? {
              ...prev,
              validation: {
                ...d.validation,
                isolate_hash: isolateHash,
                duplicate_warning: d.duplicate_warning,
              },
            }
          : prev
      );
      setCommitMsg({ ok: !d.duplicate_warning, text: d.message });
      await refreshAudit();
    } catch (e: any) {
      setCommitMsg({ ok: false, text: e.message ?? String(e) });
    } finally {
      setCommitting(false);
    }
  }

  function exportCsv() {
    if (!extraction || !result || !isolateHash) return;
    const rows: string[] = [
      "PATIENT_ID,SOURCE_REF,SPECIMEN,ORGANISM,ANTIBIOTIC,INTERPRETATION,AWARE_TIER,MISMATCH_FLAG,ISOLATE_HASH",
    ];
    for (const item of effectiveItems) {
      rows.push(
        [
          isolateHash.slice(0, 16),
          sourceRef || "",
          extraction.specimen || "",
          extraction.organism || "",
          item.generic_drug,
          item.susceptibility === "Not tested" ? "" : item.susceptibility,
          item.aware_tier,
          item.mismatch ? "1" : "0",
          isolateHash,
        ]
          .map((v) => csvEscape(String(v)))
          .join(",")
      );
    }
    const blob = new Blob(["\uFEFF" + rows.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `M39_WHONET_${isolateHash.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function summarize() {
    setSummaryBusy(true);
    try {
      const resp = await fetch(`${API_BASE}/api/summary`, { method: "POST" });
      const d = await resp.json();
      if (d.ok) setSummary(d);
    } catch (e: any) {
      setError(e.message ?? String(e));
    } finally {
      setSummaryBusy(false);
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo">M39</div>
          <div>
            <h1>Antibiotic Stewardship Audit Layer</h1>
            <p className="tagline">
              Open-source, non-diagnostic · <Term k="CLSI M39" /> · <Term k="WHO AWaRe" /> ·{" "}
              <Term k="WHONET" />-compatible CSV
            </p>
          </div>
        </div>
        <div className="top-controls">
          <button
            className={`toggle ${plainMode ? "on" : ""}`}
            onClick={() => setPlainMode((v) => !v)}
            aria-pressed={plainMode}
          >
            <span className="toggle-knob" />
            {plainMode ? "Plain English" : "Technical view"}
          </button>
        </div>
      </header>

      <div className="disclaimer-bar">
        <strong>Non-diagnostic audit aid.</strong> M39 never diagnoses patients, prescribes drugs, or recommends
        antibiotic changes. It only flags factual mismatches between a printed lab report and a printed prescription
        for human review.
      </div>

      <main className="grid">
        {/* ------------------------------ LEFT: INTAKE ------------------------------ */}
        <section className="card intake">
          <div className="card-head">
            <span className="step">1</span>
            <div>
              <h2>Capture printed documents</h2>
              <p className="muted">
                De-identified C&amp;S report + prescription. Patient identifiers never leave this device.
              </p>
            </div>
          </div>

          <div className="demo-row">
            {(Object.keys(DEMOS) as FixtureKey[]).map((k) => (
              <button
                key={k}
                className={`demo-btn ${fixture === k ? "active" : ""}`}
                onClick={() => loadDemo(k)}
                disabled={analyzing}
              >
                <strong>{DEMOS[k].label}</strong>
                <span>{DEMOS[k].blurb}</span>
              </button>
            ))}
          </div>

          <div className="uploads">
            <UploadBox
              title="Culture & Sensitivity (C&S) report"
              slot={csSlot}
              onPick={(f) => onPick("cs", f)}
              disabled={analyzing}
            />
            <UploadBox
              title="Prescription (Rx)"
              slot={rxSlot}
              onPick={(f) => onPick("rx", f)}
              disabled={analyzing}
            />
          </div>

          <div className="local-fields">
            <label>
              <span>
                Local MRN / pseudonym <em>(hashed on device, never uploaded)</em>
              </span>
              <input
                value={mrn}
                onChange={(e) => setMrn(e.target.value)}
                placeholder="e.g. M39-DEMO-001"
                disabled={analyzing}
              />
            </label>
            <label>
              <span>
                Organism label for <Term k="SHA-256 Hash" /> <em>(local only)</em>
              </span>
              <input
                value={organismHint}
                onChange={(e) => setOrganismHint(e.target.value)}
                placeholder="e.g. Escherichia coli"
                disabled={analyzing}
              />
            </label>
            <label>
              <span>
                Source register ref <em>(provenance, optional)</em>
              </span>
              <input
                value={sourceRef}
                onChange={(e) => setSourceRef(e.target.value)}
                placeholder="e.g. WARD-B-REG-1042"
                disabled={analyzing}
              />
            </label>
          </div>

          <button className="primary big" onClick={analyze} disabled={analyzing}>
            {analyzing ? (
              <>
                <span className="spinner" /> Asking Gemma 4 to read both documents…
              </>
            ) : (
              <>Analyze with Gemma 4 →</>
            )}
          </button>
          {error && <div className="msg error">{error}</div>}
          {plainMode && (
            <p className="hint">
              The browser hashes <code>MRN + Organism</code> locally with SHA-256. Only the one-way hash and the
              de-identified images are sent for extraction. Pharmacology rules come from Cloudflare D1, never from model
              memory.
            </p>
          )}
        </section>

        {/* ------------------------------ RIGHT: RESULT ------------------------------ */}
        <section className="card results">
          <div className="card-head">
            <span className="step">2</span>
            <div>
              <h2>Verify &amp; audit</h2>
              <p className="muted">
                {plainMode
                  ? "Gemma 4 extracts facts as editable chips. You stay in control."
                  : "Structured output → human-in-the-loop chips → deterministic D1 rule validation."}
              </p>
            </div>
            {result && <ModeBadge mode={result.mode} model={result.model_used} />}
          </div>

          {!result || !extraction ? (
            <div className="empty">
              <div className="empty-icon">🧪</div>
              <h3>No audit yet</h3>
              <p>Load the mismatch demo and press “Analyze with Gemma 4” to see the full flow.</p>
            </div>
          ) : (
            <>
              {result.mode === "kill-switch" && (
                <div className="msg warn">
                  <strong>Gemma 4 is currently unavailable (503 / timeout).</strong> Kill-switch is active:{" "}
                  {fixture
                    ? "showing the cached extraction for this seeded demo case"
                    : "manual chips are ready for you to fill in"}{" "}
                  while D1 rules still validate deterministically. Every chip below stays editable.
                </div>
              )}

              {/* PII gate */}
              <div className="pii-gate">
                <div>
                  <span className="label">Device-only SHA-256 hash (<Term k="SHA-256 Hash" />)</span>
                  <code className="hash">{plainMode ? `${isolateHash?.slice(0, 16)}…` : isolateHash}</code>
                </div>
                <div className="pii-note">✓ {plainMode ? "Computed on device before upload" : "crypto.subtle.digest('SHA-256', mrn + '|' + organism)"}</div>
              </div>

              {/* Model chain */}
              <div className="chain">
                <span className="label">Gemma 4 chain</span>
                <div className="chain-pills">
                  {result.model_chain.length === 0 && <span className="pill skip">no network call</span>}
                  {result.model_chain.map((a, i) => (
                    <span key={i} className={`pill ${a.ok ? "ok" : "fail"}`}>
                      {a.model} · {a.ok ? "✓" : `✕ ${a.status ?? "err"}`} · {a.ms}ms
                    </span>
                  ))}
                  {result.mode === "kill-switch" && <span className="pill kill">→ kill-switch</span>}
                </div>
                <span className="latency">
                  {result.latency_ms}ms total · confidence {Math.round(extraction.confidence * 100)}%
                </span>
              </div>

              {/* Extraction chips */}
              <div className="chips-panel">
                <div className="chips-head">
                  <h3>Extracted facts <span className="edit-hint">click any chip to edit</span></h3>
                  <span className="muted small">model: {result.model_used}</span>
                </div>

                <div className="chip-row">
                  <span className="chip-label">Organism</span>
                  <input
                    className="chip-input organism-input"
                    value={extraction.organism}
                    onChange={(e) => editExtraction((ex) => ({ ...ex, organism: e.target.value }))}
                    placeholder="Organism"
                  />
                  <input
                    className="chip-input"
                    value={extraction.specimen}
                    onChange={(e) => editExtraction((ex) => ({ ...ex, specimen: e.target.value }))}
                    placeholder="Specimen"
                  />
                </div>

                <div className="chip-section">
                  <span className="chip-label">Susceptibility panel (<Term k="R / S / I" />)</span>
                  <div className="chip-wrap">
                    {extraction.susceptibility_rows.length === 0 && (
                      <span className="muted small">No rows yet — upload an image or add manually.</span>
                    )}
                    {extraction.susceptibility_rows.map((row, idx) => (
                      <span key={`${row.antibiotic}-${idx}`} className={`chip sus-chip ${resultColor(row.result)}`}>
                        <input
                          value={row.antibiotic}
                          onChange={(e) =>
                            editExtraction((ex) => {
                              ex.susceptibility_rows[idx].antibiotic = e.target.value;
                              return ex;
                            })
                          }
                        />
                        <button
                          className="res-btn"
                          onClick={() => cycleResult(idx)}
                          title="Click to cycle R → S → I"
                        >
                          {row.result}
                        </button>
                        <button
                          className="chip-x"
                          onClick={() => removeSus(idx)}
                          title="Remove row"
                          aria-label="Remove susceptibility row"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <AddRow
                    placeholder="Add tested antibiotic (INN, e.g. amikacin)…"
                    buttonLabel="+ Add row"
                    onAdd={(v) =>
                      editExtraction((ex) => {
                        ex.susceptibility_rows.push({ antibiotic: v, result: "I" });
                        return ex;
                      })
                    }
                  />
                </div>

                <div className="chip-section">
                  <span className="chip-label">Prescribed antibiotics (<Term k="INN" /> normalized)</span>
                  <div className="chip-wrap">
                    {extraction.prescription_items.length === 0 && (
                      <span className="muted small">No prescriptions yet — add one below.</span>
                    )}
                    {extraction.prescription_items.map((item, idx) => (
                      <span key={`${item.generic_name}-${idx}`} className="chip rx-chip">
                        <span className="brand">{item.brand_name || item.generic_name}</span>
                        <input
                          value={item.generic_name}
                          onChange={(e) =>
                            editExtraction((ex) => {
                              ex.prescription_items[idx].generic_name = e.target.value;
                              return ex;
                            })
                          }
                          title="Generic INN name"
                        />
                        {item.dose && <span className="dose">{item.dose}</span>}
                        <button
                          className="chip-x"
                          onClick={() => removeRx(idx)}
                          title="Remove prescription"
                          aria-label="Remove prescription"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <AddRow
                    placeholder="Add prescribed drug (brand or generic)…"
                    buttonLabel="+ Add drug"
                    value={newDrug}
                    onChange={setNewDrug}
                    onAdd={(v) => {
                      const generic = normalizeDrug(v);
                      if (!generic) return;
                      editExtraction((ex) => {
                        ex.prescription_items.push({ brand_name: v, generic_name: generic, dose: "" });
                        return ex;
                      });
                      setNewDrug("");
                    }}
                  />
                </div>
              </div>

              {/* Stewardship result */}
              <div className={`banner ${anyMismatch ? "critical" : "clear"}`}>
                <div className="banner-icon">{anyMismatch ? "⚠" : "✓"}</div>
                <div>
                  <h3>
                    {anyMismatch
                      ? `CRITICAL MISMATCH — ${mismatchCount} prescribed drug${mismatchCount > 1 ? "s" : ""} marked Resistant (R)`
                      : "No resistance mismatch detected"}
                  </h3>
                  <p>
                    {anyMismatch
                      ? plainMode
                        ? "A prescribed antibiotic is printed as Resistant on the lab report. Escalate the paper trail to the duty pharmacist / stewardship lead for human review. This is not treatment advice."
                        : "Deterministic cross-check: prescribed generic INN appears as R on the transcribed C&S panel. Non-diagnostic audit flag."
                      : plainMode
                      ? "Prescribed antibiotic(s) match the printed lab result (S / I or not flagged R). Continue standard documentation."
                      : "No prescribed INN matched an R row in the transcribed susceptibility panel."}
                  </p>
                </div>
              </div>

              <div className="drug-cards">
                {effectiveItems.map((item) => (
                  <div key={item.generic_drug} className={`drug-card sev-${item.severity}`}>
                    <div className="drug-top">
                      <div>
                        <div className="drug-name">{item.generic_drug}</div>
                        <div className="drug-sub">
                          {item.brand_name && item.brand_name.toLowerCase() !== item.generic_drug
                            ? `printed as “${item.brand_name}”`
                            : "generic name printed"}
                          {item.dose ? ` · ${item.dose}` : ""}
                        </div>
                      </div>
                      <div className="drug-badges">
                        <span className={`tier tier-${item.aware_tier.toLowerCase()}`}>
                          <Term k="WHO AWaRe">WHO AWaRe</Term>: {item.aware_tier}
                        </span>
                        <span className={`sus-pill ${resultColor(item.susceptibility)}`}>
                          {item.susceptibility === "Not tested" ? "Not tested" : item.susceptibility}
                        </span>
                      </div>
                    </div>
                    <div className="stats-row">
                      {item.stats && item.stats.n > 0 ? (
                        <>
                          <div className="stat">
                            <span className="stat-num">{item.stats.rate}%</span>
                            <span className="stat-label">local resistant</span>
                          </div>
                          <div className="stat">
                            <span className="stat-num">
                              {item.stats.resistant}/{item.stats.n}
                            </span>
                            <span className="stat-label">isolates (D1)</span>
                          </div>
                          <div className={`reliability ${item.stats.reliable ? "ok" : "low"}`}>
                            {item.stats.reliable
                              ? "n ≥ 30 — reliable per CLSI M39"
                              : "n < 30 — statistically unreliable (CLSI M39 flag)"}
                          </div>
                        </>
                      ) : (
                        <div className="reliability low">No local audit rows yet for this organism–drug pair.</div>
                      )}
                    </div>
                    {item.aware_notes && <div className="drug-note">{item.aware_notes}</div>}
                  </div>
                ))}
              </div>

              {/* Function calling trace */}
              {result.function_calls.length > 0 && (
                <div className="tool-trace">
                  <h3>
                    Native function calling →{" "}
                    <code>check_stewardship_rules(generic_drug, organism)</code>
                  </h3>
                  {result.function_calls.map((c, i) => (
                    <div key={i} className="tool-call">
                      <div className="tool-line">
                        <span className="tool-name">{c.name}</span>
                        <code>{JSON.stringify(c.args)}</code>
                        <span className="rule-source">↳ answered deterministically from Cloudflare D1</span>
                      </div>
                      <pre>{JSON.stringify(c.result, null, 2)}</pre>
                    </div>
                  ))}
                  {result.gemma_stewardship_note && (
                    <p className="tool-note">Gemma 4 note: {result.gemma_stewardship_note}</p>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="actions">
                <button className="primary" onClick={commit} disabled={committing}>
                  {committing ? "Saving…" : "Verify & save to D1 audit trail"}
                </button>
                <button className="secondary" onClick={exportCsv}>
                  Export WHONET CSV
                </button>
              </div>
              {commitMsg && <div className={`msg ${commitMsg.ok ? "success" : "warn"}`}>{commitMsg.text}</div>}
              {result.validation.duplicate_warning && !commitMsg && (
                <div className="msg warn">
                  Duplicate QA warning: this isolate hash is already present in D1 (first-isolate rule).
                </div>
              )}

              {/* Checklist */}
              <div className="checklist">
                <div className="checklist-head">
                  <div>
                    <h3>Non-diagnostic ward checklist</h3>
                    <p className="muted small">Gemma 4 multilingual output · English / ગુજરાતી / हिंदी</p>
                  </div>
                  <div className="lang-tabs">
                    {(Object.keys(LANG_LABEL) as Lang[]).map((l) => (
                      <button
                        key={l}
                        className={lang === l ? "active" : ""}
                        onClick={() => setLang(l)}
                        disabled={checklistBusy}
                      >
                        {LANG_LABEL[l]}
                      </button>
                    ))}
                  </div>
                </div>
                {checklistBusy && !checklist ? (
                  <div className="muted small">Generating checklist…</div>
                ) : checklist ? (
                  <>
                    <ul className="checklist-items">
                      {checklist.items.map((line, i) => (
                        <li key={i}>{line.replace(/^•\s*/, "")}</li>
                      ))}
                    </ul>
                    <div className="muted small">
                      {checklist.mode === "kill-switch"
                        ? `Kill-switch templates · ${checklist.model_used}`
                        : `Gemma 4 · ${checklist.model_used}`}
                    </div>
                  </>
                ) : null}
              </div>
            </>
          )}
        </section>
      </main>

      {/* ------------------------------ BOTTOM: SURVEILLANCE ------------------------------ */}
      <section className="card surveillance">
        <div className="card-head">
          <span className="step">3</span>
          <div>
            <h2>Ward surveillance &amp; WHONET export feed</h2>
            <p className="muted">
              Cloudflare D1 holds only the SHA-256 isolate hash and de-identified facts. {audit.total} audit rows ·{" "}
              {audit.mismatches} mismatch flags.
            </p>
          </div>
          <button className="secondary" onClick={summarize} disabled={summaryBusy}>
            {summaryBusy ? "Gemma 4 is reading audit logs…" : "Summarize ward trends (long context)"}
          </button>
        </div>

        {summary && (
          <div className="summary-box">
            <div className="summary-head">
              <ModeBadge mode={summary.mode} model={summary.model_used} />
              <span className="muted small">
                {summary.logs_in_context} anonymized audit logs in one Gemma 4 pass · 256K context window
              </span>
            </div>
            <pre className="summary-text">{summary.summary}</pre>
          </div>
        )}

        <div className="table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Isolate hash</th>
                <th>Organism</th>
                <th>Drug</th>
                <th>Lab</th>
                <th>AWaRe</th>
                <th>Mismatch</th>
                <th>Source</th>
                <th>Mode</th>
                <th>Recorded</th>
              </tr>
            </thead>
            <tbody>
              {audit.rows.slice(0, 14).map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>
                    <code>{r.isolate_hash}</code>
                  </td>
                  <td>{r.organism}</td>
                  <td>{r.generic_drug}</td>
                  <td>
                    <span className={`sus-pill sm ${resultColor(r.susceptibility)}`}>{r.susceptibility}</span>
                  </td>
                  <td>{r.aware_tier}</td>
                  <td>{r.mismatch_flag ? <span className="flag-red">⚠ Yes</span> : <span className="flag-ok">No</span>}</td>
                  <td>
                    {r.source_ref}
                    {r.synthetic_seed ? " (synthetic seed)" : ""}
                  </td>
                  <td>{r.mode}</td>
                  <td>{r.created_at}</td>
                </tr>
              ))}
              {audit.rows.length === 0 && (
                <tr>
                  <td colSpan={10} className="muted">
                    No audit rows yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="hint">
          <Term k="WHONET" /> is free surveillance software used in 2,300+ labs; M39 produces a WHONET-importable CSV
          so staff never hand-type C&amp;S rows. Rows marked “synthetic seed” are generated demo history, not real
          patient data.
        </p>
      </section>

      <footer>
        M39 · Open-source non-diagnostic antibiotic stewardship accessibility layer · Gemma 4 (
        <code>gemma-4-26b-a4b-it</code> → <code>gemma-4-31b-it</code> → deterministic kill-switch) · Cloudflare
        Workers + D1 + Pages · Apache-2.0 on-premise path via open weights.
      </footer>
    </div>
  );
}

function UploadBox({
  title,
  slot,
  onPick,
  disabled,
}: {
  title: string;
  slot: ImageSlot | null;
  onPick: (file: File | null) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className={`upload-box ${slot ? "filled" : ""}`}>
      <div className="upload-title">{title}</div>
      {slot ? (
        <>
          <img src={slot.preview} alt={title} className="upload-preview" />
          <div className="upload-file">
            <span>{slot.name}</span>
            <button className="link" onClick={() => inputRef.current?.click()} disabled={disabled}>
              change
            </button>
          </div>
        </>
      ) : (
        <button className="upload-empty" onClick={() => inputRef.current?.click()} disabled={disabled}>
          <span className="upload-icon">📄</span>
          <span>Click to choose a de-identified image</span>
          <span className="muted small">PNG / JPG / WebP</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          onPick(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function AddRow({
  placeholder,
  buttonLabel,
  onAdd,
  value,
  onChange,
}: {
  placeholder: string;
  buttonLabel: string;
  onAdd: (v: string) => void;
  value?: string;
  onChange?: (v: string) => void;
}) {
  const [local, setLocal] = useState("");
  const v = value ?? local;
  const setV = onChange ?? setLocal;
  return (
    <div className="add-row">
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && v.trim()) {
            onAdd(v.trim());
            if (!onChange) setLocal("");
          }
        }}
        placeholder={placeholder}
      />
      <button
        className="ghost"
        onClick={() => {
          if (!v.trim()) return;
          onAdd(v.trim());
          if (!onChange) setLocal("");
        }}
      >
        {buttonLabel}
      </button>
    </div>
  );
}
