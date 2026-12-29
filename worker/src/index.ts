import { GoogleGenAI, Type } from "@google/genai";
import { FIXTURES, type Extraction } from "./fixtures";
import { fallbackChecklist, type Lang } from "./checklists";

export interface Env {
  DB: D1Database;
  GEMINI_API_KEY: string;
  // Optional organizer-approved secondary route: free Hugging Face Inference
  // endpoint serving the SAME Gemma 4 model when the Gemini API returns 503.
  // Never set in GitHub secrets; only as a Worker secret.
  HF_API_TOKEN?: string;
}

const MODELS = ["gemma-4-26b-a4b-it", "gemma-4-31b-it"] as const;
const PRIMARY_MODEL = MODELS[0];
const FALLBACK_MODEL = MODELS[1];
const PRIMARY_TIMEOUT_MS = 8000;
const FALLBACK_TIMEOUT_MS = 15000;
// Gemini API rejects manually-set deadlines shorter than 10s, so the SDK-level
// timeout is set above that and our own race enforces the per-model budget.
const SDK_TIMEOUT_MS = 20000;
// Secondary free provider (Hugging Face Inference, OpenAI-compatible). Only
// Gemma 4 models; used only after both Gemini API attempts fail.
// HF Inference Providers router (the legacy api-inference host no longer resolves).
// Model id is case-sensitive on the HF API.
const HF_ENDPOINT = "https://router.huggingface.co/v1/chat/completions";
const HF_MODEL_ID = "google/gemma-4-26B-A4B-it";
const HF_MODEL_LABEL = "hf:gemma-4-26b-a4b-it";
const HF_BUDGET_MS = 12000;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

// ---------------------------------------------------------------------------
// Normalization helpers (deterministic, never model-dependent)
// ---------------------------------------------------------------------------

const BRAND_MAP: Record<string, string> = {
  monocef: "ceftriaxone",
  "monocef-o": "ceftriaxone",
  "taxim-o": "ceftriaxone",
  taxim: "ceftriaxone",
  rocephin: "ceftriaxone",
  cifran: "ciprofloxacin",
  ciprobid: "ciprofloxacin",
  zifi: "cefixime",
  "augmentin": "amoxicillin-clavulanate",
  "mox": "amoxicillin",
  "moxikind": "amoxicillin",
  "meronem": "meropenem",
  "meropen": "meropenem",
  "amikacin": "amikacin",
  "mikacin": "amikacin",
  "nitrofurantoin": "nitrofurantoin",
  "macrobid": "nitrofurantoin",
  "tazact": "piperacillin-tazobactam",
  "pip-taz": "piperacillin-tazobactam",
  "piptaz": "piperacillin-tazobactam",
  "vancomycin": "vancomycin",
  "vancocin": "vancomycin",
  "colistin": "colistin",
  "linezolid": "linezolid",
  "linox": "linezolid",
  "azithral": "azithromycin",
  "azee": "azithromycin",
  "levoflox": "levofloxacin",
  "levofloxacin": "levofloxacin",
  "doxycycline": "doxycycline",
  "doxy": "doxycycline",
  "bactrim": "cotrimoxazole",
  "septran": "cotrimoxazole",
  "co-trimoxazole": "cotrimoxazole",
  "trimethoprim-sulfamethoxazole": "cotrimoxazole",
  "gentamicin": "gentamicin",
  "genticyn": "gentamicin",
};

export function normalizeDrug(raw: string | undefined | null): string {
  let s = String(raw ?? "").trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/\s*\(.*?\)\s*/g, " ").trim();
  s = s.replace(/\s+/g, " ");
  if (BRAND_MAP[s]) return BRAND_MAP[s];
  const first = s.split(/[\s,/]+/)[0];
  if (BRAND_MAP[first]) return BRAND_MAP[first];
  s = s.replace(/\s*(?:\/|,)\s*/g, "-").replace(/\s+/g, "-");
  if (BRAND_MAP[s]) return BRAND_MAP[s];
  return s;
}

export function normalizeOrganism(raw: string | undefined | null): string {
  const s = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!s) return "";
  const lower = s.toLowerCase();
  if (lower === "e. coli" || lower === "e.coli" || lower === "escherichia coli" || lower === "e coli") {
    return "Escherichia coli";
  }
  if (lower === "k. pneumoniae" || lower === "k.pneumoniae" || lower === "klebsiella pneumoniae" || lower === "k pneumoniae") {
    return "Klebsiella pneumoniae";
  }
  if (lower === "s. aureus" || lower === "s.aureus" || lower === "staphylococcus aureus" || lower === "staph aureus") {
    return "Staphylococcus aureus";
  }
  if (lower === "p. aeruginosa" || lower === "pseudomonas aeruginosa") {
    return "Pseudomonas aeruginosa";
  }
  if (lower === "a. baumannii" || lower === "acinetobacter baumannii") {
    return "Acinetobacter baumannii";
  }
  return s.replace(/\b([a-z])/g, (m, c, offset) => (offset === 0 ? c.toUpperCase() : m));
}

export function normalizeResult(raw: string | undefined | null): "R" | "S" | "I" {
  const s = String(raw ?? "").trim().toUpperCase();
  if (s.startsWith("R") || s === "RESISTANT") return "R";
  if (s.startsWith("I") || s === "INTERMEDIATE" || s === "SUSCEPTIBLE-DOSE DEPENDENT") return "I";
  if (s.startsWith("S") || s === "SENSITIVE" || s === "SUSCEPTIBLE") return "S";
  return "I";
}

function sanitizeExtraction(input: Partial<Extraction> | null | undefined): Extraction {
  const rows = Array.isArray(input?.susceptibility_rows) ? input!.susceptibility_rows : [];
  const items = Array.isArray(input?.prescription_items) ? input!.prescription_items : [];
  return {
    organism: normalizeOrganism(input?.organism),
    specimen: String(input?.specimen ?? "").trim(),
    susceptibility_rows: rows
      .map((r) => ({
        antibiotic: normalizeDrug(r?.antibiotic),
        result: normalizeResult(r?.result),
      }))
      .filter((r) => r.antibiotic),
    prescription_items: items
      .map((i) => ({
        brand_name: String(i?.brand_name ?? "").trim(),
        generic_name: normalizeDrug(i?.generic_name || i?.brand_name),
        dose: String(i?.dose ?? "").trim(),
      }))
      .filter((i) => i.generic_name),
    confidence: Math.max(0, Math.min(1, Number(input?.confidence ?? 0.5) || 0.5)),
    notes: input?.notes ? String(input.notes) : undefined,
  };
}

// ---------------------------------------------------------------------------
// Gemma 4 caller with timeout + strict fallback chain
// ---------------------------------------------------------------------------

type Attempt = { model: string; ok: boolean; status?: number; error?: string; ms: number };

function makeClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: SDK_TIMEOUT_MS },
  });
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { status: 408 })), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Optional secondary provider: Hugging Face Inference (free tier), same Gemma 4
// model. OpenAI-compatible chat completions. Only used when HF_API_TOKEN is set
// and both Gemini API attempts failed (503 / timeout).
// ---------------------------------------------------------------------------

type HfCall = { name: string; args: Record<string, unknown>; id?: string };

function lowerSchemaTypes(value: unknown): unknown {
  if (typeof value === "string") {
    const upper = value.toUpperCase();
    if (upper === "OBJECT" || upper === "STRING" || upper === "ARRAY" || upper === "NUMBER" || upper === "BOOLEAN") {
      return upper.toLowerCase();
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(lowerSchemaTypes);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = lowerSchemaTypes(v);
    return out;
  }
  return value;
}

function buildHfMessages(contents: any[], systemInstruction: unknown): { role: string; content: unknown }[] {
  const messages: { role: string; content: unknown }[] = [];
  const sys =
    typeof systemInstruction === "string"
      ? systemInstruction
      : systemInstruction && (systemInstruction as any).parts
        ? (systemInstruction as any).parts.map((p: any) => p.text ?? "").join("\n")
        : "";
  if (sys) messages.push({ role: "system", content: sys });
  for (const item of contents ?? []) {
    const role = item.role === "model" ? "assistant" : "user";
    const parts: any[] = Array.isArray(item.parts) ? item.parts : [];
    const content: any[] = [];
    for (const p of parts) {
      if (typeof p.text === "string") content.push({ type: "text", text: p.text });
      else if (p.inlineData?.data) {
        content.push({
          type: "image_url",
          image_url: { url: `data:${p.inlineData.mimeType || "image/png"};base64,${p.inlineData.data}` },
        });
      }
    }
    if (content.length) messages.push({ role, content });
  }
  return messages;
}

async function hfGenerateContent(env: Env, opts: any): Promise<{ text?: string; functionCalls?: HfCall[] }> {
  const token = env.HF_API_TOKEN;
  if (!token) throw Object.assign(new Error("HF_API_TOKEN not configured"), { status: 401 });
  const config = opts.config ?? {};
  const body: Record<string, unknown> = {
    model: HF_MODEL_ID,
    messages: buildHfMessages(opts.contents ?? [], config.systemInstruction),
    temperature: config.temperature ?? 0,
    max_tokens: 1200,
  };
  const decls = config.tools?.[0]?.functionDeclarations;
  if (Array.isArray(decls) && decls.length) {
    body.tools = decls.map((d: any) => ({
      type: "function",
      function: {
        name: d.name,
        description: d.description ?? "",
        parameters: lowerSchemaTypes(d.parameters ?? { type: "object", properties: {} }),
      },
    }));
  }
  if (config.responseMimeType === "application/json") body.response_format = { type: "json_object" };

  const res = await fetch(HF_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 200);
    throw Object.assign(new Error(`HF inference ${res.status}: ${text}`), { status: res.status });
  }
  const data: any = await res.json();
  const msg = data?.choices?.[0]?.message ?? {};
  let text = "";
  if (typeof msg.content === "string") text = msg.content;
  else if (Array.isArray(msg.content)) text = msg.content.map((p: any) => p.text ?? "").join("");
  const functionCalls: HfCall[] = (msg.tool_calls ?? []).map((tc: any) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function?.arguments ?? "{}");
    } catch {
      args = {};
    }
    return { name: tc.function?.name ?? "", args, id: tc.id };
  });
  return { text: text.trim() || undefined, functionCalls: functionCalls.length ? functionCalls : undefined };
}

function makeHfClient(env: Env): GoogleGenAI {
  // Adapter so every existing call site can keep using ai.models.generateContent().
  return {
    models: {
      generateContent: (opts: any) => hfGenerateContent(env, opts),
    },
  } as unknown as GoogleGenAI;
}

async function runGemmaChain<T>(
  env: Env,
  fn: (ai: GoogleGenAI, model: string) => Promise<T>
): Promise<{ ok: boolean; value?: T; model?: string; attempts: Attempt[] }> {
  const attempts: Attempt[] = [];
  if (!env.GEMINI_API_KEY) {
    attempts.push({ model: PRIMARY_MODEL, ok: false, error: "GEMINI_API_KEY not configured", ms: 0 });
    return { ok: false, attempts };
  }
  for (const model of MODELS) {
    const retries = model === PRIMARY_MODEL ? 2 : 1; // 26b: 1 short retry; 31b: single attempt
    const budget = model === PRIMARY_MODEL ? PRIMARY_TIMEOUT_MS : FALLBACK_TIMEOUT_MS;
    for (let i = 0; i < retries; i++) {
      const t0 = Date.now();
      try {
        const ai = makeClient(env.GEMINI_API_KEY);
        const value = await withTimeout(fn(ai, model), budget);
        attempts.push({ model, ok: true, ms: Date.now() - t0 });
        return { ok: true, value, model, attempts };
      } catch (err: any) {
        const status = typeof err?.status === "number" ? err.status : undefined;
        attempts.push({
          model,
          ok: false,
          status,
          error: String(err?.message ?? err).slice(0, 160),
          ms: Date.now() - t0,
        });
        // Short retry only for transient availability errors.
        if (status === 503 && i === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        break;
      }
    }
  }
  // Secondary provider: free Hugging Face Inference endpoint for the SAME
  // Gemma 4 model, only when configured and only after Gemini API failed.
  if (env.HF_API_TOKEN) {
    const t0 = Date.now();
    try {
      const ai = makeHfClient(env);
      const value = await withTimeout(fn(ai, HF_MODEL_LABEL), HF_BUDGET_MS);
      attempts.push({ model: HF_MODEL_LABEL, ok: true, ms: Date.now() - t0 });
      return { ok: true, value, model: HF_MODEL_LABEL, attempts };
    } catch (err: any) {
      const status = typeof err?.status === "number" ? err.status : undefined;
      attempts.push({
        model: HF_MODEL_LABEL,
        ok: false,
        status,
        error: String(err?.message ?? err).slice(0, 160),
        ms: Date.now() - t0,
      });
    }
  }
  return { ok: false, attempts };
}

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    organism: { type: Type.STRING },
    specimen: { type: Type.STRING },
    susceptibility_rows: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          antibiotic: { type: Type.STRING },
          result: { type: Type.STRING, enum: ["R", "S", "I"] },
        },
        required: ["antibiotic", "result"],
      },
    },
    prescription_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          brand_name: { type: Type.STRING },
          generic_name: { type: Type.STRING },
          dose: { type: Type.STRING },
        },
        required: ["brand_name", "generic_name", "dose"],
      },
    },
    confidence: { type: Type.NUMBER },
    notes: { type: Type.STRING },
  },
  required: ["organism", "susceptibility_rows", "prescription_items", "confidence"],
};

const EXTRACTION_SYSTEM = `You are M39, a non-diagnostic antibiotic stewardship audit parser.
You NEVER diagnose patients, prescribe drugs, or recommend antibiotic changes. You only transcribe facts from the provided printed documents.
Read the Culture & Sensitivity (C&S) report image and the prescription (Rx) image together.
Return ONLY JSON matching the schema:
- organism: full genus + species (e.g. "Escherichia coli")
- specimen: sample type if visible
- susceptibility_rows: EVERY antibiotic row on the C&S panel, with antibiotic normalized to lowercase generic INN name (strip brand names, e.g. "Monocef" -> "ceftriaxone") and result exactly "R", "S" or "I"
- prescription_items: every antibiotic prescribed, with brand_name as printed, generic_name normalized to lowercase generic INN (e.g. Monocef -> ceftriaxone, Cifran -> ciprofloxacin, Augmentin -> amoxicillin-clavulanate), dose as printed
- confidence: 0 to 1 reflecting OCR legibility
If a value is not visible, use an empty string rather than guessing.`;

async function extractWithGemma(
  env: Env,
  images: { mime: string; data: string }[]
): Promise<{ ok: boolean; extraction?: Extraction; model?: string; attempts: Attempt[] }> {
  const parts: any[] = [
    {
      text: "Audit-transcribe these de-identified printed documents. C&S report first, then prescription. Return strict JSON only.",
    },
    ...images.map((img) => ({ inlineData: { mimeType: img.mime, data: img.data } })),
  ];
  const res = await runGemmaChain(env, async (ai, model) => {
    const r = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: EXTRACTION_SYSTEM,
        responseMimeType: "application/json",
        responseSchema: EXTRACTION_SCHEMA as any,
        temperature: 0,
        thinkingConfig: { thinkingLevel: "minimal" },
      },
    });
    const text = r.text ?? "";
    // Gemma 4 can occasionally wrap JSON in markdown fences despite responseMimeType.
    const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(cleaned) as Partial<Extraction>;
    return sanitizeExtraction(parsed);
  });
  return { ok: res.ok, extraction: res.value, model: res.model, attempts: res.attempts };
}

// ---------------------------------------------------------------------------
// Deterministic D1 rule engine
// ---------------------------------------------------------------------------

type RuleContext = {
  aware_tier: string;
  aware_notes: string | null;
  susceptibility: string;
  n: number;
  resistant: number;
  rate: number;
  reliable: boolean;
};

async function lookupRules(
  env: Env,
  genericDrug: string,
  organism: string
): Promise<{
  tier: string | null;
  notes: string | null;
  n: number;
  resistant: number;
  rate: number;
  reliable: boolean;
}> {
  const drug = normalizeDrug(genericDrug);
  const org = normalizeOrganism(organism);
  const aware = await env.DB.prepare(
    "SELECT aware_tier, notes FROM aware_rules WHERE lower(generic_drug) = lower(?)"
  )
    .bind(drug)
    .first<{ aware_tier: string; notes: string | null }>();
  const stats = await env.DB.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN susceptibility = 'R' THEN 1 ELSE 0 END), 0) AS resistant
     FROM audit_logs WHERE lower(organism) = lower(?) AND lower(generic_drug) = lower(?)`
  )
    .bind(org, drug)
    .first<{ n: number; resistant: number }>();
  const n = Number(stats?.n ?? 0);
  const resistant = Number(stats?.resistant ?? 0);
  return {
    tier: aware?.aware_tier ?? null,
    notes: aware?.notes ?? null,
    n,
    resistant,
    rate: n > 0 ? Math.round((resistant / n) * 1000) / 10 : 0,
    reliable: n >= 30, // CLSI M39 statistical reliability gate
  };
}

function findSusceptibility(extraction: Extraction, generic: string): string | null {
  const g = normalizeDrug(generic);
  const row = extraction.susceptibility_rows.find((r) => {
    const a = normalizeDrug(r.antibiotic);
    return a === g || a.includes(g) || g.includes(a);
  });
  if (!row) return null;
  return normalizeResult(row.result);
}

type ValidationItem = {
  generic_drug: string;
  brand_name: string;
  dose: string;
  aware_tier: string;
  aware_notes: string | null;
  susceptibility: string; // R / S / I / Not tested
  mismatch: boolean;
  severity: "critical" | "concordant" | "intermediate" | "not_tested";
  stats: { n: number; resistant: number; rate: number; reliable: boolean };
};

async function validate(env: Env, extraction: Extraction) {
  const items: ValidationItem[] = [];
  const seen = new Set<string>();
  for (const p of extraction.prescription_items) {
    const generic = normalizeDrug(p.generic_name || p.brand_name);
    if (!generic || seen.has(generic)) continue;
    seen.add(generic);
    const rules = await lookupRules(env, generic, extraction.organism);
    const sus = findSusceptibility(extraction, generic);
    let severity: ValidationItem["severity"];
    if (sus === null) severity = "not_tested";
    else if (sus === "R") severity = "critical";
    else if (sus === "I") severity = "intermediate";
    else severity = "concordant";
    items.push({
      generic_drug: generic,
      brand_name: p.brand_name,
      dose: p.dose,
      aware_tier: rules.tier ?? "Unclassified",
      aware_notes: rules.notes,
      susceptibility: sus ?? "Not tested",
      mismatch: sus === "R",
      severity,
      stats: { n: rules.n, resistant: rules.resistant, rate: rules.rate, reliable: rules.reliable },
    });
  }
  const mismatch_count = items.filter((i) => i.mismatch).length;
  return { items, mismatch_count, any_mismatch: mismatch_count > 0 };
}

// ---------------------------------------------------------------------------
// Native function calling: Gemma 4 asks D1 for AWaRe + local antibiogram stats
// ---------------------------------------------------------------------------

const RULE_TOOL = {
  functionDeclarations: [
    {
      name: "check_stewardship_rules",
      description:
        "Fetch deterministic WHO AWaRe tier and local D1 antibiogram statistics for a generic antibiotic and organism.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          generic_drug: { type: Type.STRING, description: "Lowercase generic INN drug name" },
          organism: { type: Type.STRING, description: "Organism genus and species" },
        },
        required: ["generic_drug", "organism"],
      },
    },
  ],
};

async function runFunctionCalling(
  env: Env,
  extraction: Extraction,
  preferredModel: string | null
): Promise<{ calls: { name: string; args: Record<string, unknown>; result: unknown }[]; note: string | null; attempts: Attempt[] }> {
  const calls: { name: string; args: Record<string, unknown>; result: unknown }[] = [];
  const drugs = Array.from(
    new Set(extraction.prescription_items.map((p) => normalizeDrug(p.generic_name || p.brand_name)).filter(Boolean))
  );
  if (drugs.length === 0 || !extraction.organism) return { calls, note: null, attempts: [] };

  const userText = `Extracted facts (non-diagnostic): organism=${extraction.organism}; prescriptions=${drugs.join(", ")}. Call check_stewardship_rules for each prescribed drug, then reply with one short factual sentence per drug mentioning its WHO AWaRe tier and local n. Never give treatment advice.`;

  // Tool round reuses the model that succeeded for extraction, with a tight budget
  // so a flaky API can never stall the live demo. Failure is non-fatal.
  const model =
    preferredModel && ([...MODELS, HF_MODEL_LABEL] as string[]).includes(preferredModel)
      ? preferredModel
      : PRIMARY_MODEL;
  const attempts: Attempt[] = [];
  let r1: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>> | null = null;
  for (let i = 0; i < 2 && !r1; i++) {
    const t0 = Date.now();
    try {
      const ai = model === HF_MODEL_LABEL ? makeHfClient(env) : makeClient(env.GEMINI_API_KEY);
      r1 = await withTimeout(
        ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: userText }] }],
          config: {
            systemInstruction:
              "You are M39's tool-use layer. Always call check_stewardship_rules for each prescribed drug. Never diagnose, prescribe or recommend drug changes.",
            tools: [RULE_TOOL as any],
            temperature: 0,
            thinkingConfig: { thinkingLevel: "minimal" },
          },
        }),
        8000
      );
      attempts.push({ model, ok: true, ms: Date.now() - t0 });
    } catch (err: any) {
      const status = typeof err?.status === "number" ? err.status : undefined;
      attempts.push({ model, ok: false, status, error: String(err?.message ?? err).slice(0, 160), ms: Date.now() - t0 });
      if (status !== 503) break;
    }
  }

  if (!r1) return { calls, note: null, attempts };

  const calls1 = r1.functionCalls ?? [];
  if (calls1.length === 0) {
    return { calls, note: (r1.text ?? "").trim() || null, attempts };
  }
  const firstModel = model;

  const responseParts: any[] = [];
  for (const c of calls1) {
    if (c.name !== "check_stewardship_rules") continue;
    const args = (c.args ?? {}) as Record<string, unknown>;
    const rules = await lookupRules(env, String(args.generic_drug ?? ""), String(args.organism ?? extraction.organism));
    const result = {
      generic_drug: normalizeDrug(String(args.generic_drug ?? "")),
      organism: normalizeOrganism(String(args.organism ?? extraction.organism)),
      aware_tier: rules.tier ?? "Unclassified",
      aware_notes: rules.notes,
      local_n: rules.n,
      local_resistant: rules.resistant,
      local_resistance_rate_pct: rules.rate,
      clsi_m39_reliable: rules.reliable,
    };
    calls.push({ name: c.name, args, result });
    responseParts.push({ functionResponse: { name: c.name, id: c.id ?? undefined, response: { result } } });
  }

  if (responseParts.length === 0) {
    return { calls, note: (r1.text ?? "").trim() || null, attempts };
  }

  // Second turn with tool results (must use the same model that issued the calls).
  try {
    const ai = firstModel === HF_MODEL_LABEL ? makeHfClient(env) : makeClient(env.GEMINI_API_KEY);
    const r2 = await withTimeout(
      ai.models.generateContent({
        model: firstModel,
        contents: [
          { role: "user", parts: [{ text: userText }] },
          { role: "model", parts: calls1.map((c) => ({ functionCall: c })) },
          { role: "user", parts: responseParts },
        ],
        config: {
          systemInstruction:
            "You are M39's tool-use layer. Summarize the tool results factually for audit purposes. Never diagnose, prescribe or recommend drug changes.",
          temperature: 0,
          thinkingConfig: { thinkingLevel: "minimal" },
        },
      }),
      8000
    );
    return { calls, note: (r2.text ?? "").trim() || null, attempts };
  } catch {
    return { calls, note: null, attempts };
  }
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

async function handleAnalyze(request: Request, env: Env): Promise<Response> {
  const t0 = Date.now();
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400);
  }
  const isolateHash = String(body.isolate_hash ?? "").trim();
  if (!/^[0-9a-f]{64}$/i.test(isolateHash)) {
    return json({ ok: false, error: "isolate_hash must be a 64-char SHA-256 hex digest computed on device" }, 400);
  }
  const images: { mime: string; data: string }[] = Array.isArray(body.images)
    ? body.images
        .filter((i: any) => i && typeof i.data === "string" && typeof i.mime === "string")
        .slice(0, 4)
        .map((i: any) => ({ mime: i.mime, data: i.data }))
    : [];

  if (images.length === 0 && !body.demo_fixture && !body.manual) {
    return json({ ok: false, error: "Provide at least one de-identified image, a demo fixture, or manual chips" }, 400);
  }

  let extraction: Extraction | null = null;
  let mode: "live" | "fallback" | "kill-switch" = "kill-switch";
  let modelUsed: string | null = null;
  let attempts: Attempt[] = [];

  if (images.length > 0) {
    const result = await extractWithGemma(env, images);
    attempts = result.attempts;
    if (result.ok && result.extraction) {
      extraction = result.extraction;
      modelUsed = result.model ?? null;
      mode =
        result.model === FALLBACK_MODEL || String(result.model).startsWith("hf:")
          ? "fallback"
          : "live";
    }
  }

  if (!extraction && body.demo_fixture && FIXTURES[String(body.demo_fixture)]) {
    // Deterministic kill-switch: cached extraction for the seeded de-identified demo case.
    extraction = sanitizeExtraction(FIXTURES[String(body.demo_fixture)]);
    mode = "kill-switch";
    modelUsed = "kill-switch: cached demo extraction";
  }

  if (!extraction && body.manual) {
    extraction = sanitizeExtraction(body.manual as Partial<Extraction>);
    mode = "kill-switch";
    modelUsed = "kill-switch: manual chips";
  }

  if (!extraction) {
    extraction = sanitizeExtraction({});
    mode = "kill-switch";
    modelUsed = "kill-switch: manual chips";
  }

  const validation = await validate(env, extraction);

  let functionCalls: Awaited<ReturnType<typeof runFunctionCalling>> = { calls: [], note: null, attempts: [] };
  // Only ask Gemma for the tool round if a live model is reachable (avoids doubling 503 latency).
  if (mode === "live" || mode === "fallback") {
    try {
      functionCalls = await runFunctionCalling(env, extraction, modelUsed);
    } catch {
      // deterministic validation above is already complete
    }
  }

  const existing = await env.DB.prepare("SELECT id FROM audit_logs WHERE isolate_hash = ?")
    .bind(isolateHash)
    .first<{ id: number }>();

  return json({
    ok: true,
    mode,
    model_used: modelUsed,
    model_chain: attempts,
    latency_ms: Date.now() - t0,
    extraction,
    validation: {
      ...validation,
      isolate_hash: isolateHash,
      duplicate_warning: Boolean(existing),
    },
    function_calls: functionCalls.calls,
    gemma_stewardship_note: functionCalls.note,
    disclaimer:
      "Non-diagnostic audit aid only. M39 never diagnoses, prescribes, or recommends antibiotic changes. Verify every chip against the original printed documents.",
  });
}

async function handleCommit(request: Request, env: Env): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400);
  }
  const isolateHash = String(body.isolate_hash ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(isolateHash)) {
    return json({ ok: false, error: "isolate_hash must be a 64-char SHA-256 hex digest" }, 400);
  }
  const extraction = sanitizeExtraction(body.extraction as Partial<Extraction>);
  if (!extraction.organism) {
    return json({ ok: false, error: "organism is required before saving (EKSUTH guardrail: block incomplete saves)" }, 400);
  }
  if (extraction.prescription_items.length === 0) {
    return json({ ok: false, error: "at least one prescribed antibiotic chip is required before saving" }, 400);
  }
  if (extraction.susceptibility_rows.length === 0) {
    return json({ ok: false, error: "at least one susceptibility chip is required before saving" }, 400);
  }
  const validation = await validate(env, extraction);

  // Primary row = first critical mismatch, else first prescribed item.
  const primary =
    validation.items.find((i) => i.severity === "critical") ?? validation.items[0] ?? null;
  if (!primary) return json({ ok: false, error: "No prescribed drug could be validated" }, 400);

  const sourceRef = String(body.source_ref ?? "").trim().slice(0, 200) || null;
  const modelUsed = String(body.model_used ?? "").trim().slice(0, 80) || null;
  const mode = String(body.mode ?? "").trim().slice(0, 32) || null;

  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO audit_logs
      (isolate_hash, organism, generic_drug, susceptibility, mismatch_flag, aware_tier, source_ref, model_used, mode, extracted_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      isolateHash,
      extraction.organism,
      primary.generic_drug,
      primary.susceptibility === "Not tested" ? "I" : primary.susceptibility,
      primary.mismatch ? 1 : 0,
      primary.aware_tier,
      sourceRef,
      modelUsed,
      mode,
      JSON.stringify(extraction)
    )
    .run();

  const duplicate = (result.meta?.changes ?? 0) === 0;

  return json({
    ok: true,
    saved: !duplicate,
    duplicate_warning: duplicate,
    message: duplicate
      ? "Duplicate QA warning: this isolate hash already exists in D1 (CLSI M39 first-isolate rule). Record was not double-counted."
      : "Saved to D1 audit trail.",
    validation,
  });
}

async function handleRules(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const drug = normalizeDrug(url.searchParams.get("drug") ?? "");
  const organism = normalizeOrganism(url.searchParams.get("organism") ?? "");
  if (!drug) return json({ ok: false, error: "drug query param required" }, 400);
  const rules = await lookupRules(env, drug, organism);
  return json({ ok: true, generic_drug: drug, organism, ...rules });
}

async function handleAudit(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 60) || 60));
  const rows = await env.DB.prepare(
    `SELECT id, isolate_hash, organism, generic_drug, susceptibility, mismatch_flag, aware_tier,
            source_ref, model_used, mode, created_at
     FROM audit_logs ORDER BY id DESC LIMIT ?`
  )
    .bind(limit)
    .all();
  const agg = await env.DB.prepare(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(mismatch_flag), 0) AS mismatches
     FROM audit_logs`
  ).first<{ total: number; mismatches: number }>();
  return json({
    ok: true,
    total: Number(agg?.total ?? 0),
    mismatches: Number(agg?.mismatches ?? 0),
    rows: (rows.results ?? []).map((r: any) => ({
      ...r,
      isolate_hash: String(r.isolate_hash).slice(0, 12) + "…",
      synthetic_seed: r.source_ref === "seed-synth" || r.model_used === "seed",
    })),
  });
}

function deterministicSummary(rows: any[]) {
  const total = rows.length;
  const mismatches = rows.filter((r) => Number(r.mismatch_flag) === 1).length;
  const byPair = new Map<string, { organism: string; drug: string; n: number; r: number }>();
  for (const row of rows) {
    const key = `${row.organism}|${row.generic_drug}`;
    const cur = byPair.get(key) ?? { organism: row.organism, drug: row.generic_drug, n: 0, r: 0 };
    cur.n += 1;
    if (row.susceptibility === "R") cur.r += 1;
    byPair.set(key, cur);
  }
  const lines = Array.from(byPair.values())
    .sort((a, b) => b.r / Math.max(1, b.n) - a.r / Math.max(1, a.n))
    .map((p) => {
      const pct = Math.round((p.r / p.n) * 1000) / 10;
      const flag = p.n < 30 ? ` [n<30 — statistically unreliable per CLSI M39]` : "";
      return `• ${p.organism} vs ${p.drug}: ${p.r}/${p.n} resistant (${pct}%)${flag}`;
    });
  return [
    `Ward audit snapshot: ${total} de-identified isolates, ${mismatches} flagged resistance mismatches (${Math.round((mismatches / Math.max(1, total)) * 100)}%).`,
    ...lines,
    `Non-diagnostic summary for stewardship audit only. Pairs with n<30 are flagged unreliable per CLSI M39.`,
  ].join("\n");
}

async function handleSummary(request: Request, env: Env): Promise<Response> {
  const rowsRes = await env.DB.prepare(
    `SELECT isolate_hash, organism, generic_drug, susceptibility, mismatch_flag, aware_tier, source_ref, created_at
     FROM audit_logs ORDER BY id DESC LIMIT 200`
  ).all();
  const rows: any[] = rowsRes.results ?? [];
  const fallback = deterministicSummary(rows);

  // Compact, anonymized text lines fed in one pass into Gemma 4's 256K context window.
  const contextLines = rows.map(
    (r, idx) =>
      `${idx + 1}. hash=${String(r.isolate_hash).slice(0, 10)} organism=${r.organism} drug=${r.generic_drug} result=${r.susceptibility} mismatch=${r.mismatch_flag} aware=${r.aware_tier ?? "?"} at=${r.created_at} ref=${r.source_ref ?? "-"}`
  );
  const prompt = `You are given ${rows.length} anonymized de-identified antibiotic stewardship audit log lines from Cloudflare D1 (no patient identifiers exist). Summarize ward-level resistance and prescribing-mismatch trends for an audit committee.

Rules:
- Non-diagnostic only. Never recommend specific antibiotic therapy or prescribing changes.
- Cite counts (e.g. "x/y isolates") and percentages exactly as present in the logs.
- Flag every organism-drug pair with n < 30 as statistically unreliable per CLSI M39.
- Note any pairs with high resistance or high mismatch flags.
- Keep it under 160 words, plain professional English.

Logs:
${contextLines.join("\n")}`;

  const result = await runGemmaChain(env, async (ai, model) => {
    const r = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        systemInstruction:
          "You are M39's long-context audit summarizer. Non-diagnostic only. Never prescribe or recommend therapy.",
        temperature: 0.2,
        thinkingConfig: { thinkingLevel: "minimal" },
      },
    });
    return (r.text ?? "").trim();
  });

  return json({
    ok: true,
    mode: result.ok
      ? result.model === FALLBACK_MODEL || String(result.model).startsWith("hf:")
        ? "fallback"
        : "live"
      : "kill-switch",
    model_used: result.ok ? result.model : "kill-switch: deterministic SQL aggregation",
    model_chain: result.attempts,
    logs_in_context: rows.length,
    summary: result.ok && result.value ? result.value : fallback,
    deterministic_summary: fallback,
    context_window_tokens: 262144,
    disclaimer: "Non-diagnostic surveillance summary only. Not clinical advice.",
  });
}

async function handleChecklist(request: Request, env: Env): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400);
  }
  const language = (["en", "gu", "hi"].includes(body.language) ? body.language : "en") as Lang;
  const input = {
    organism: normalizeOrganism(body.organism),
    generic_drug: normalizeDrug(body.generic_drug),
    brand_name: String(body.brand_name ?? ""),
    susceptibility: String(body.susceptibility ?? "Not tested"),
    aware_tier: String(body.aware_tier ?? "Unclassified"),
    mismatch: Boolean(body.mismatch),
    language,
  };
  const fallback = fallbackChecklist(input);
  const langName = language === "gu" ? "Gujarati" : language === "hi" ? "Hindi" : "English";
  const prompt = `Write a 5-bullet non-diagnostic verification checklist for hospital ward/pharmacy staff in ${langName}.
Facts: organism=${input.organism}; prescribed drug=${input.generic_drug}${input.brand_name ? ` (brand printed: ${input.brand_name})` : ""}; lab susceptibility result=${input.susceptibility}; WHO AWaRe tier=${input.aware_tier}; resistance mismatch flagged=${input.mismatch}.
Rules: NEVER diagnose, prescribe, or advise changing antibiotics. Only factual verification and escalation-to-human steps. Mention this is a non-diagnostic audit aid. Return bullets only, one per line starting with "• ".`;

  const result = await runGemmaChain(env, async (ai, model) => {
    const r = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        systemInstruction:
          "You are M39's multilingual staff checklist writer. Non-diagnostic only. Never give treatment advice.",
        temperature: 0.2,
        thinkingConfig: { thinkingLevel: "minimal" },
      },
    });
    const lines = (r.text ?? "")
      .split("\n")
      .map((l: string) => l.trim())
      .filter((l: string) => l.length > 0)
      .slice(0, 8);
    if (lines.length < 2) throw new Error("empty checklist");
    return lines.map((l: string) => (l.startsWith("•") || l.startsWith("-") ? l.replace(/^-/, "•") : `• ${l}`));
  });

  return json({
    ok: true,
    language,
    mode: result.ok
      ? result.model === FALLBACK_MODEL || String(result.model).startsWith("hf:")
        ? "fallback"
        : "live"
      : "kill-switch",
    model_used: result.ok ? result.model : "kill-switch: deterministic templates",
    items: result.ok && result.value ? result.value : fallback,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/health") {
        return json({
          ok: true,
          service: "m39-api",
          models: [...MODELS, ...(env.HF_API_TOKEN ? [HF_MODEL_LABEL] : [])],
          primary: PRIMARY_MODEL,
          fallback: FALLBACK_MODEL,
          hf_fallback_enabled: Boolean(env.HF_API_TOKEN),
        });
      }
      if (url.pathname === "/api/analyze" && request.method === "POST") return await handleAnalyze(request, env);
      if (url.pathname === "/api/commit" && request.method === "POST") return await handleCommit(request, env);
      if (url.pathname === "/api/rules" && request.method === "GET") return await handleRules(request, env);
      if (url.pathname === "/api/audit" && request.method === "GET") return await handleAudit(request, env);
      if (url.pathname === "/api/summary" && request.method === "POST") return await handleSummary(request, env);
      if (url.pathname === "/api/checklist" && request.method === "POST") return await handleChecklist(request, env);
      return json({ ok: false, error: "Not found" }, 404);
    } catch (err: any) {
      return json({ ok: false, error: String(err?.message ?? err) }, 500);
    }
  },
};
