-- M39 — Cloudflare D1 (SQLite) schema
-- All statements are additive/idempotent so the deploy workflow can re-run on every push.
-- CLSI M39 first-isolate deduplication is enforced by audit_logs.isolate_hash UNIQUE.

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
  aware_tier TEXT,
  source_ref TEXT,
  model_used TEXT,
  mode TEXT,
  extracted_json TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_org_drug ON audit_logs (organism, generic_drug);

-- Public surveillance benchmarks (GUJSAR 2025, ICMR AMRSN 2025) for contextual display.
CREATE TABLE IF NOT EXISTS surveillance_benchmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  organism TEXT NOT NULL,
  generic_drug TEXT NOT NULL,
  susceptibility_pct REAL NOT NULL,
  context TEXT NOT NULL,
  UNIQUE (source, organism, generic_drug)
);

-- WHO AWaRe tiers (deterministic reference data; not model memory).
INSERT OR IGNORE INTO aware_rules (generic_drug, aware_tier, notes) VALUES
  ('amoxicillin', 'Access', 'Penicillin; narrow-spectrum first-line beta-lactam'),
  ('amoxicillin-clavulanate', 'Access', 'Beta-lactam/beta-lactamase inhibitor'),
  ('ampicillin', 'Access', 'Access beta-lactam'),
  ('amikacin', 'Access', 'Aminoglycoside; retains higher Gram-negative activity'),
  ('gentamicin', 'Access', 'Aminoglycoside'),
  ('nitrofurantoin', 'Access', 'Nitrofuran; first-line oral option for lower UTI'),
  ('doxycycline', 'Access', 'Tetracycline'),
  ('cotrimoxazole', 'Access', 'Sulfonamide + trimethoprim'),
  ('metronidazole', 'Access', 'Nitroimidazole; anaerobic coverage'),
  ('ceftriaxone', 'Watch', '3rd-generation cephalosporin; stewardship target'),
  ('cefotaxime', 'Watch', '3rd-generation cephalosporin'),
  ('ceftazidime', 'Watch', 'Anti-pseudomonal 3rd-generation cephalosporin'),
  ('cefixime', 'Watch', 'Oral 3rd-generation cephalosporin'),
  ('ciprofloxacin', 'Watch', 'Fluoroquinolone'),
  ('levofloxacin', 'Watch', 'Fluoroquinolone'),
  ('azithromycin', 'Watch', 'Macrolide'),
  ('meropenem', 'Watch', 'Carbapenem; critical hospital agent'),
  ('piperacillin-tazobactam', 'Watch', 'Anti-pseudomonal penicillin + inhibitor'),
  ('vancomycin', 'Watch', 'Glycopeptide'),
  ('colistin', 'Reserve', 'Last-resort polymyxin'),
  ('linezolid', 'Reserve', 'Last-resort oxazolidinone'),
  ('ceftazidime-avibactam', 'Reserve', 'Last-resort beta-lactam/BLI for MDR Enterobacterales'),
  ('tigecycline', 'Reserve', 'Last-resort glycylcycline');

INSERT OR IGNORE INTO surveillance_benchmarks (source, organism, generic_drug, susceptibility_pct, context) VALUES
  ('GUJSAR 2025 (Gujarat)', 'Escherichia coli', 'ciprofloxacin', 21.0, 'Urinary isolates: 79% ineffective across 22 Gujarat hospitals'),
  ('GUJSAR 2025 (Gujarat)', 'Escherichia coli', 'nitrofurantoin', 85.0, 'Urinary isolates: 85% effective across 22 Gujarat hospitals'),
  ('GUJSAR 2025 (Gujarat)', 'Klebsiella pneumoniae', 'meropenem', 36.0, 'Bloodstream isolates: 64% carbapenem resistance'),
  ('GUJSAR 2025 (Gujarat)', 'Acinetobacter baumannii', 'meropenem', 16.0, 'ICU isolates: 84% carbapenem resistance'),
  ('ICMR AMRSN 2025 (India)', 'Escherichia coli', 'ceftriaxone', 11.5, 'Secondary-care Category III hospitals (39.8% Cat I -> 11.5% Cat III)'),
  ('ICMR AMRSN 2025 (India)', 'Escherichia coli', 'cefotaxime', 18.4, 'Tertiary-care hospitals'),
  ('ICMR AMRSN 2025 (India)', 'Escherichia coli', 'nitrofurantoin', 79.1, 'Urine isolates national average'),
  ('ICMR AMRSN 2025 (India)', 'Klebsiella pneumoniae', 'piperacillin-tazobactam', 29.2, 'Tertiary-care hospitals'),
  ('ICMR AMRSN 2025 (India)', 'Acinetobacter baumannii', 'meropenem', 8.9, '91.1% carbapenem resistance among revived isolates');

-- Synthetic, de-identified surveillance baseline rows used to demonstrate
-- CLSI M39 n < 30 reliability flags and long-context trend summaries.
-- Every isolate_hash below is a synthetic value (never derived from a patient).
INSERT OR IGNORE INTO audit_logs
  (isolate_hash, organism, generic_drug, susceptibility, mismatch_flag, aware_tier, source_ref, model_used, mode, created_at)
VALUES
  ('synthetic0000000000000000000000000000000000000000000000000001', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-02 09:15:00'),
  ('synthetic0000000000000000000000000000000000000000000000000002', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-02 10:05:00'),
  ('synthetic0000000000000000000000000000000000000000000000000003', 'Escherichia coli', 'ceftriaxone', 'S', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-03 08:40:00'),
  ('synthetic0000000000000000000000000000000000000000000000000004', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-03 11:20:00'),
  ('synthetic0000000000000000000000000000000000000000000000000005', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-04 09:00:00'),
  ('synthetic0000000000000000000000000000000000000000000000000006', 'Escherichia coli', 'ceftriaxone', 'I', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-04 12:10:00'),
  ('synthetic0000000000000000000000000000000000000000000000000007', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-05 09:30:00'),
  ('synthetic0000000000000000000000000000000000000000000000000008', 'Escherichia coli', 'ceftriaxone', 'S', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-05 14:00:00'),
  ('synthetic0000000000000000000000000000000000000000000000000009', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-06 10:15:00'),
  ('synthetic0000000000000000000000000000000000000000000000000010', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-07 09:45:00'),
  ('synthetic0000000000000000000000000000000000000000000000000011', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-08 11:30:00'),
  ('synthetic0000000000000000000000000000000000000000000000000012', 'Escherichia coli', 'ceftriaxone', 'S', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-09 09:10:00'),
  ('synthetic0000000000000000000000000000000000000000000000000013', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-10 10:50:00'),
  ('synthetic0000000000000000000000000000000000000000000000000014', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-11 08:55:00'),
  ('synthetic0000000000000000000000000000000000000000000000000015', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-12 13:25:00'),
  ('synthetic0000000000000000000000000000000000000000000000000016', 'Escherichia coli', 'ceftriaxone', 'I', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-13 09:05:00'),
  ('synthetic0000000000000000000000000000000000000000000000000017', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-14 10:40:00'),
  ('synthetic0000000000000000000000000000000000000000000000000018', 'Escherichia coli', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-15 11:15:00'),
  ('synthetic0000000000000000000000000000000000000000000000000019', 'Escherichia coli', 'ciprofloxacin', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-02 09:25:00'),
  ('synthetic0000000000000000000000000000000000000000000000000020', 'Escherichia coli', 'ciprofloxacin', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-03 10:15:00'),
  ('synthetic0000000000000000000000000000000000000000000000000021', 'Escherichia coli', 'ciprofloxacin', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-04 11:35:00'),
  ('synthetic0000000000000000000000000000000000000000000000000022', 'Escherichia coli', 'ciprofloxacin', 'S', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-05 09:55:00'),
  ('synthetic0000000000000000000000000000000000000000000000000023', 'Escherichia coli', 'ciprofloxacin', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-06 12:20:00'),
  ('synthetic0000000000000000000000000000000000000000000000000024', 'Escherichia coli', 'ciprofloxacin', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-08 09:00:00'),
  ('synthetic0000000000000000000000000000000000000000000000000025', 'Escherichia coli', 'ciprofloxacin', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-10 10:30:00'),
  ('synthetic0000000000000000000000000000000000000000000000000026', 'Escherichia coli', 'ciprofloxacin', 'S', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-12 14:10:00'),
  ('synthetic0000000000000000000000000000000000000000000000000027', 'Escherichia coli', 'nitrofurantoin', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-03 09:30:00'),
  ('synthetic0000000000000000000000000000000000000000000000000028', 'Escherichia coli', 'nitrofurantoin', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-05 10:20:00'),
  ('synthetic0000000000000000000000000000000000000000000000000029', 'Escherichia coli', 'nitrofurantoin', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-07 11:45:00'),
  ('synthetic0000000000000000000000000000000000000000000000000030', 'Escherichia coli', 'nitrofurantoin', 'I', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-09 12:05:00'),
  ('synthetic0000000000000000000000000000000000000000000000000031', 'Escherichia coli', 'nitrofurantoin', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-11 09:40:00'),
  ('synthetic0000000000000000000000000000000000000000000000000032', 'Escherichia coli', 'nitrofurantoin', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-13 10:10:00'),
  ('synthetic0000000000000000000000000000000000000000000000000033', 'Klebsiella pneumoniae', 'meropenem', 'S', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-02 11:00:00'),
  ('synthetic0000000000000000000000000000000000000000000000000034', 'Klebsiella pneumoniae', 'meropenem', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-04 10:30:00'),
  ('synthetic0000000000000000000000000000000000000000000000000035', 'Klebsiella pneumoniae', 'meropenem', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-06 09:20:00'),
  ('synthetic0000000000000000000000000000000000000000000000000036', 'Klebsiella pneumoniae', 'meropenem', 'S', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-08 13:00:00'),
  ('synthetic0000000000000000000000000000000000000000000000000037', 'Klebsiella pneumoniae', 'meropenem', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-10 09:50:00'),
  ('synthetic0000000000000000000000000000000000000000000000000038', 'Klebsiella pneumoniae', 'meropenem', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-12 11:10:00'),
  ('synthetic0000000000000000000000000000000000000000000000000039', 'Klebsiella pneumoniae', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-03 12:30:00'),
  ('synthetic0000000000000000000000000000000000000000000000000040', 'Klebsiella pneumoniae', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-05 09:15:00'),
  ('synthetic0000000000000000000000000000000000000000000000000041', 'Klebsiella pneumoniae', 'ceftriaxone', 'I', 0, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-07 10:45:00'),
  ('synthetic0000000000000000000000000000000000000000000000000042', 'Klebsiella pneumoniae', 'ceftriaxone', 'R', 1, 'Watch', 'seed-synth', 'seed', 'seed', '2026-11-09 11:30:00'),
  ('synthetic0000000000000000000000000000000000000000000000000043', 'Klebsiella pneumoniae', 'amikacin', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-04 09:05:00'),
  ('synthetic0000000000000000000000000000000000000000000000000044', 'Klebsiella pneumoniae', 'amikacin', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-07 13:15:00'),
  ('synthetic0000000000000000000000000000000000000000000000000045', 'Klebsiella pneumoniae', 'amikacin', 'R', 1, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-10 12:40:00'),
  ('synthetic0000000000000000000000000000000000000000000000000046', 'Staphylococcus aureus', 'amoxicillin-clavulanate', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-06 10:00:00'),
  ('synthetic0000000000000000000000000000000000000000000000000047', 'Staphylococcus aureus', 'amoxicillin-clavulanate', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-11 10:35:00'),
  ('synthetic0000000000000000000000000000000000000000000000000048', 'Staphylococcus aureus', 'cotrimoxazole', 'S', 0, 'Access', 'seed-synth', 'seed', 'seed', '2026-11-12 09:25:00');
