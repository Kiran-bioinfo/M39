// Gemma 4 smoke test: verifies the exact resilience chain used by the Worker.
//   gemma-4-26b-a4b-it (8s timeout, 1 short retry) -> gemma-4-31b-it -> kill-switch
// Run: node --env-file=.env scripts/smoke_gemma4.mjs
import { GoogleGenAI, Type } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("GEMINI_API_KEY missing. Run with: node --env-file=.env scripts/smoke_gemma4.mjs");
  process.exit(1);
}

const MODELS = ["gemma-4-26b-a4b-it", "gemma-4-31b-it"];
const TIMEOUT_MS = 8000;

const tool = {
  functionDeclarations: [
    {
      name: "check_stewardship_rules",
      description: "Return WHO AWaRe tier and D1 antibiogram context for a generic antibiotic and organism.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          generic_drug: { type: Type.STRING },
          organism: { type: Type.STRING },
        },
        required: ["generic_drug", "organism"],
      },
    },
  ],
};

async function withTimeout(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { status: 408 })), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

for (const model of MODELS) {
  const maxAttempts = model === MODELS[0] ? 2 : 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const t0 = Date.now();
    try {
      console.log(`Trying ${model} (attempt ${attempt})...`);
      const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 20000 } });
      const res = await withTimeout(
        ai.models.generateContent({
          model,
          config: {
            systemInstruction:
              "Non-diagnostic audit parser only. Never prescribe. Call check_stewardship_rules.",
            tools: [tool],
          },
          contents: "C&S: E. coli Resistant to ceftriaxone. Rx: Monocef. Call check_stewardship_rules.",
        }),
        TIMEOUT_MS
      );
      console.log(`SUCCESS (${model}, ${Date.now() - t0}ms):`, JSON.stringify(res.functionCalls ?? res.text, null, 2));
      process.exit(0);
    } catch (err) {
      console.error(`FAILED (${model}, attempt ${attempt}, ${Date.now() - t0}ms): status=${err.status ?? "unknown"} ${String(err.message).slice(0, 160)}`);
      if (err.status === 503 && attempt < maxAttempts) await new Promise((r) => setTimeout(r, 350));
    }
  }
}

console.log("KILL-SWITCH: Both Gemma 4 models unavailable -> drop to deterministic manual chips + D1 validation.");
process.exit(0);
