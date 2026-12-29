import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const dir = "web/public/fixtures";
const font = `font-family="'DejaVu Sans', Arial, sans-serif"`;
function cs({ title, specimen, organism, rows, note }) {
  const rowSvg = rows.map(([drug, res], i) => {
    const y = 330 + i * 48;
    const color = res === "R" ? "#b91c1c" : res === "I" ? "#b45309" : "#15803d";
    return `<text x="70" y="${y}" ${font} font-size="24" fill="#111827">${drug}</text>
    <text x="640" y="${y}" ${font} font-size="26" font-weight="bold" fill="${color}">${res}</text>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="820" height="700" viewBox="0 0 820 700">
  <rect width="820" height="700" fill="#ffffff"/>
  <rect x="0" y="0" width="820" height="96" fill="#0f766e"/>
  <text x="40" y="44" ${font} font-size="24" font-weight="bold" fill="#ffffff">${title}</text>
  <text x="40" y="74" ${font} font-size="16" fill="#ccfbf1">De-identified demo copy · no patient identifiers</text>
  <text x="60" y="156" ${font} font-size="22" fill="#111827"><tspan font-weight="bold">Specimen:</tspan> ${specimen}</text>
  <text x="60" y="196" ${font} font-size="22" fill="#111827"><tspan font-weight="bold">Organism isolated:</tspan> ${organism}</text>
  <line x1="60" y1="232" x2="760" y2="232" stroke="#cbd5e1" stroke-width="2"/>
  <text x="70" y="276" ${font} font-size="18" font-weight="bold" fill="#475569">ANTIBIOTIC (generic)</text>
  <text x="640" y="276" ${font} font-size="18" font-weight="bold" fill="#475569">RESULT</text>
  <line x1="60" y1="294" x2="760" y2="294" stroke="#cbd5e1" stroke-width="2"/>
  ${rowSvg}
  <text x="60" y="640" ${font} font-size="16" fill="#64748b">${note}</text>
  <text x="60" y="668" ${font} font-size="14" fill="#94a3b8">R = Resistant · S = Sensitive · I = Intermediate</text>
</svg>`;
}
function rx({ lines }) {
  const lineSvg = lines.map((l, i) => {
    const y = 250 + i * 66;
    return `<text x="70" y="${y}" ${font} font-size="${i === 0 ? 30 : 23}" font-weight="${i === 0 ? "bold" : "normal"}" fill="#111827">${l}</text>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="820" height="620" viewBox="0 0 820 620">
  <rect width="820" height="620" fill="#ffffff"/>
  <rect x="0" y="0" width="820" height="96" fill="#4338ca"/>
  <text x="40" y="44" ${font} font-size="24" font-weight="bold" fill="#ffffff">PRESCRIPTION (Rx) — DE-IDENTIFIED DEMO</text>
  <text x="40" y="74" ${font} font-size="16" fill="#e0e7ff">Outpatient ward copy · no patient identifiers</text>
  <text x="70" y="164" ${font} font-size="44" font-weight="bold" fill="#4338ca">℞</text>
  <line x1="60" y1="200" x2="760" y2="200" stroke="#cbd5e1" stroke-width="2"/>
  ${lineSvg}
  <line x1="60" y1="520" x2="760" y2="520" stroke="#cbd5e1" stroke-width="2"/>
  <text x="60" y="560" ${font} font-size="16" fill="#64748b">Demo prescription fixture · brand name printed as written by clinician</text>
</svg>`;
}
const files = {
  "mismatch_cs.svg": cs({
    title: "CULTURE & SENSITIVITY REPORT",
    specimen: "Urine (midstream)",
    organism: "Escherichia coli",
    rows: [["Ceftriaxone", "R"], ["Ciprofloxacin", "R"], ["Nitrofurantoin", "S"], ["Meropenem", "S"], ["Amikacin", "S"]],
    note: "Lab ref: DEMO-CS-1042 · Printed C&S report",
  }),
  "mismatch_rx.svg": rx({
    lines: ["Rx: Tab Monocef 1 g IV BD", "Duration: 5 days", "Doctor signature: [redacted for demo]"],
  }),
  "clean_cs.svg": cs({
    title: "CULTURE & SENSITIVITY REPORT",
    specimen: "Urine (midstream)",
    organism: "Klebsiella pneumoniae",
    rows: [["Ceftriaxone", "S"], ["Ciprofloxacin", "S"], ["Amikacin", "S"], ["Meropenem", "S"]],
    note: "Lab ref: DEMO-CS-2088 · Printed C&S report",
  }),
  "clean_rx.svg": rx({
    lines: ["Rx: Inj Ceftriaxone 1 g IV OD", "Duration: 3 days", "Doctor signature: [redacted for demo]"],
  }),
};
for (const [name, svg] of Object.entries(files)) {
  writeFileSync(`${dir}/${name}`, svg.replace(/&/g, "&amp;"));
  execSync(`rsvg-convert -w 820 -o ${dir}/${name.replace(".svg", ".png")} ${dir}/${name}`);
}
console.log("generated", Object.keys(files).length * 2, "files");
