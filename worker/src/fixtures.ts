// Deterministic kill-switch fixtures.
// These are CACHED, clearly-labelled fallback extractions for the two
// pre-seeded, de-identified demo cases (one mismatch, one clean). They are
// only used when both Gemma 4 models are unavailable (503 / timeout), so the
// demo never crashes on stage. Live mode always prefers Gemma 4 output.

export type Extraction = {
  organism: string;
  specimen: string;
  susceptibility_rows: { antibiotic: string; result: "R" | "S" | "I" }[];
  prescription_items: { brand_name: string; generic_name: string; dose: string }[];
  confidence: number;
  notes?: string;
};

export const FIXTURES: Record<string, Extraction> = {
  mismatch: {
    organism: "Escherichia coli",
    specimen: "Urine (midstream)",
    susceptibility_rows: [
      { antibiotic: "ceftriaxone", result: "R" },
      { antibiotic: "ciprofloxacin", result: "R" },
      { antibiotic: "nitrofurantoin", result: "S" },
      { antibiotic: "meropenem", result: "S" },
      { antibiotic: "amikacin", result: "S" },
    ],
    prescription_items: [
      { brand_name: "Monocef", generic_name: "ceftriaxone", dose: "1 g IV BD" },
    ],
    confidence: 0.97,
    notes: "Cached kill-switch extraction of the pre-seeded de-identified demo fixtures.",
  },
  clean: {
    organism: "Klebsiella pneumoniae",
    specimen: "Urine (midstream)",
    susceptibility_rows: [
      { antibiotic: "ceftriaxone", result: "S" },
      { antibiotic: "ciprofloxacin", result: "S" },
      { antibiotic: "amikacin", result: "S" },
      { antibiotic: "meropenem", result: "S" },
    ],
    prescription_items: [
      { brand_name: "Ceftriaxone", generic_name: "ceftriaxone", dose: "1 g IV OD" },
    ],
    confidence: 0.96,
    notes: "Cached kill-switch extraction of the pre-seeded de-identified demo fixtures.",
  },
};
