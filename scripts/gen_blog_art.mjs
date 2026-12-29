// Generates the DEV.to cover + inline explainer for the M39 blog post.
// Pure SVG -> PNG via rsvg-convert. Output: web/public/blog/*.png (+ .svg sources).
import { writeFileSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";

const outDir = "web/public/blog";
mkdirSync(outDir, { recursive: true });

const F = `font-family="'Fira Sans', 'DejaVu Sans', sans-serif"`;
const SERIF = `font-family="'Caladea', 'DejaVu Serif', serif"`;
const MONO = `font-family="'Fira Mono', 'DejaVu Sans Mono', monospace"`;

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const defs = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fcf7f2"/><stop offset="1" stop-color="#f4ebe3"/>
    </linearGradient>
    <radialGradient id="blobIndigo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#542cf3" stop-opacity="0.20"/><stop offset="1" stop-color="#542cf3" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="blobOrange" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#ff7c60" stop-opacity="0.40"/><stop offset="1" stop-color="#ff7c60" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="blobTeal" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#0f766e" stop-opacity="0.16"/><stop offset="1" stop-color="#0f766e" stop-opacity="0"/>
    </radialGradient>
    <pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.4" fill="#0a1026" opacity="0.10"/>
    </pattern>
    <filter id="soft" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="7" stdDeviation="11" flood-color="#0a1026" flood-opacity="0.10"/>
    </filter>
    <filter id="softSmall" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#0a1026" flood-opacity="0.10"/>
    </filter>
  </defs>`;

function arrow(x1, x2, y, color = "#0a1026", width = 2.4) {
  return `<line x1="${x1}" y1="${y}" x2="${x2 - 7}" y2="${y}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>
    <polyline points="${x2 - 13},${y - 6} ${x2 - 7},${y} ${x2 - 13},${y + 6}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// ---------------------------------------------------------------------------
// 1) Cover / social image — 1200 x 630
// ---------------------------------------------------------------------------
const cover = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  ${defs}
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1070" cy="70" r="380" fill="url(#blobOrange)"/>
  <circle cx="60" cy="640" r="360" fill="url(#blobIndigo)"/>
  <circle cx="460" cy="640" r="280" fill="url(#blobTeal)"/>
  <rect width="1200" height="630" fill="url(#dots)" opacity="0.6"/>

  <!-- brand -->
  <rect x="72" y="52" width="58" height="58" rx="17" fill="#542cf3"/>
  <text x="101" y="90.5" text-anchor="middle" ${F} font-size="23" font-weight="800" fill="#ffffff">M39</text>
  <text x="148" y="76" ${F} font-size="14.5" font-weight="700" letter-spacing="2.1" fill="#542cf3">ANTIBIOTIC STEWARDSHIP &#215; WHONET ACCESSIBILITY</text>
  <text x="148" y="99" ${F} font-size="15" font-weight="500" fill="#55607a">Open source &#183; Non-diagnostic audit aid</text>

  <!-- resistant stamp -->
  <g transform="translate(1080 96) rotate(-7)">
    <rect x="-80" y="-31" width="160" height="62" rx="31" fill="#fffdfb" stroke="#dc2626" stroke-width="2.5" filter="url(#softSmall)"/>
    <text x="-60" y="12" ${F} font-size="36" font-weight="800" fill="#dc2626">R</text>
    <text x="-26" y="-1" ${F} font-size="13" font-weight="700" letter-spacing="1.6" fill="#dc2626">RESISTANT</text>
    <text x="-26" y="15" ${F} font-size="11" font-weight="500" fill="#b91c1c">mismatch flagged</text>
  </g>

  <!-- headline -->
  <text x="72" y="230" ${F} font-size="76" font-weight="800" letter-spacing="-1.6" fill="#0a1026">Let Gemma 4 read</text>
  <text x="72" y="312" ${F} font-size="76" font-weight="800" letter-spacing="-1.6" fill="#0a1026">the lab report.</text>
  <text x="70" y="410" ${SERIF} font-size="82" font-weight="700" font-style="italic" letter-spacing="-0.6" fill="#542cf3">Let SQL decide the mismatch.</text>

  <text x="72" y="460" ${F} font-size="21" font-weight="500" fill="#4b5563">A non-diagnostic antibiotic stewardship layer &#183; Gemma 4 &#183; Cloudflare Workers &#183; D1</text>

  <!-- flow pills -->
  <g filter="url(#softSmall)">
    <rect x="72" y="496" width="204" height="52" rx="26" fill="#fffdfb" stroke="#e5dcd3" stroke-width="1.5"/>
    <circle cx="100" cy="522" r="6" fill="#0a1026"/>
    <text x="118" y="528.5" ${F} font-size="18" font-weight="600" fill="#0a1026">C&amp;S + Rx images</text>

    <rect x="310" y="496" width="216" height="52" rx="26" fill="#fffdfb" stroke="#e5dcd3" stroke-width="1.5"/>
    <circle cx="338" cy="522" r="6" fill="#542cf3"/>
    <text x="356" y="528.5" ${F} font-size="18" font-weight="600" fill="#0a1026">Gemma 4 extracts</text>

    <rect x="560" y="496" width="204" height="52" rx="26" fill="#fffdfb" stroke="#e5dcd3" stroke-width="1.5"/>
    <circle cx="588" cy="522" r="6" fill="#0f766e"/>
    <text x="606" y="528.5" ${F} font-size="18" font-weight="600" fill="#0a1026">D1 rules decide</text>

    <rect x="798" y="496" width="190" height="52" rx="26" fill="#fffdfb" stroke="#e5dcd3" stroke-width="1.5"/>
    <circle cx="826" cy="522" r="6" fill="#ff7c60"/>
    <text x="844" y="528.5" ${F} font-size="18" font-weight="600" fill="#0a1026">Human verifies</text>
  </g>
  ${arrow(284, 302, 522, "#8b93a7", 2.2)}
  ${arrow(534, 552, 522, "#8b93a7", 2.2)}
  ${arrow(772, 790, 522, "#8b93a7", 2.2)}

  <!-- footer -->
  <text x="72" y="596" ${F} font-size="18" font-weight="700" fill="#542cf3">m39-441.pages.dev</text>
  <text x="256" y="596" ${F} font-size="16" font-weight="500" fill="#55607a">&#183;</text>
  <text x="276" y="596" ${F} font-size="16" font-weight="500" fill="#55607a">github.com/Kiran-bioinfo/M39</text>
  <text x="1128" y="596" text-anchor="end" ${F} font-size="15" font-weight="500" fill="#55607a">The model reads. The code decides. The human commits.</text>
</svg>`;

// ---------------------------------------------------------------------------
// 2) Inline pipeline explainer — 1600 x 900
// ---------------------------------------------------------------------------
const CARD_W = 348;
const CARD_Y = 156;
const CARD_H = 506;
const xs = [62, 438, 814, 1190];

const card = ({ x, n, eyebrow, title, accent, tint, panel, bullets }) => `
  <g filter="url(#soft)">
    <rect x="${x}" y="${CARD_Y}" width="${CARD_W}" height="${CARD_H}" rx="22" fill="#fffdfb" stroke="#e7ddd4" stroke-width="1.5"/>
  </g>
  <circle cx="${x + 46}" cy="${CARD_Y + 48}" r="21" fill="${accent}"/>
  <text x="${x + 46}" y="${CARD_Y + 53.5}" text-anchor="middle" ${F} font-size="15" font-weight="800" fill="#ffffff">${n}</text>
  <text x="${x + 80}" y="${CARD_Y + 53}" ${F} font-size="12.5" font-weight="700" letter-spacing="1.8" fill="${accent}">${esc(eyebrow)}</text>
  <text x="${x + 24}" y="${CARD_Y + 116}" ${F} font-size="30" font-weight="800" letter-spacing="-0.5" fill="#0a1026">${esc(title)}</text>
  <rect x="${x + 24}" y="${CARD_Y + 140}" width="300" height="172" rx="16" fill="${tint}"/>
  ${panel(x, CARD_Y + 140)}
  ${bullets
    .map(
      (b, i) =>
        `<circle cx="${x + 30}" cy="${CARD_Y + 350 + i * 38}" r="4" fill="${accent}"/>` +
        `<text x="${x + 44}" y="${CARD_Y + 356 + i * 38}" ${F} font-size="17" font-weight="500" fill="#374151">${esc(b)}</text>`
    )
    .join("")}
`;

// Stage 1 panel: printed C&S + Rx mini documents
const panelCapture = (x, y) => `
  <g filter="url(#softSmall)">
    <rect x="${x + 26}" y="${y + 14}" width="132" height="142" rx="8" fill="#ffffff" stroke="#e2e8f0"/>
    <rect x="${x + 26}" y="${y + 14}" width="132" height="24" rx="8" fill="#0f766e"/>
    <rect x="${x + 26}" y="${y + 30}" width="132" height="8" fill="#0f766e"/>
    <text x="${x + 36}" y="${y + 31}" ${F} font-size="9" font-weight="700" letter-spacing="0.8" fill="#ffffff">C&amp;S REPORT</text>
    <text x="${x + 38}" y="${y + 58}" ${F} font-size="10.5" font-weight="700" fill="#0a1026">E. coli</text>
    <line x1="${x + 38}" y1="${y + 67}" x2="${x + 146}" y2="${y + 67}" stroke="#e2e8f0"/>
    <text x="${x + 38}" y="${y + 84}" ${F} font-size="9.5" fill="#374151">Ceftriaxone</text>
    <rect x="${x + 124}" y="${y + 73}" width="22" height="16" rx="4" fill="#fee2e2"/>
    <text x="${x + 135}" y="${y + 85}" text-anchor="middle" ${F} font-size="10.5" font-weight="800" fill="#b91c1c">R</text>
    <text x="${x + 38}" y="${y + 108}" ${F} font-size="9.5" fill="#374151">Nitrofurantoin</text>
    <rect x="${x + 124}" y="${y + 97}" width="22" height="16" rx="4" fill="#dcfce7"/>
    <text x="${x + 135}" y="${y + 109}" text-anchor="middle" ${F} font-size="10.5" font-weight="800" fill="#15803d">S</text>
    <text x="${x + 38}" y="${y + 132}" ${F} font-size="9.5" fill="#374151">Ciprofloxacin</text>
    <rect x="${x + 124}" y="${y + 121}" width="22" height="16" rx="4" fill="#fee2e2"/>
    <text x="${x + 135}" y="${y + 133}" text-anchor="middle" ${F} font-size="10.5" font-weight="800" fill="#b91c1c">R</text>

    <rect x="${x + 174}" y="${y + 36}" width="112" height="122" rx="8" fill="#ffffff" stroke="#e2e8f0"/>
    <rect x="${x + 174}" y="${y + 36}" width="112" height="22" rx="8" fill="#542cf3"/>
    <rect x="${x + 174}" y="${y + 50}" width="112" height="8" fill="#542cf3"/>
    <text x="${x + 184}" y="${y + 51.5}" ${F} font-size="8.5" font-weight="700" letter-spacing="0.8" fill="#ffffff">PRESCRIPTION</text>
    <text x="${x + 186}" y="${y + 82}" ${F} font-size="20" font-weight="800" fill="#542cf3">&#8475;</text>
    <text x="${x + 186}" y="${y + 102}" ${F} font-size="10.5" font-weight="700" fill="#0a1026">Tab Monocef</text>
    <text x="${x + 186}" y="${y + 118}" ${F} font-size="9.5" fill="#374151">1 g IV BD</text>
    <rect x="${x + 184}" y="${y + 130}" width="84" height="17" rx="8.5" fill="#f4f0ff"/>
    <text x="${x + 226}" y="${y + 142}" text-anchor="middle" ${F} font-size="8.5" font-weight="700" fill="#542cf3">brand &#8594; INN</text>
  </g>`;

// Stage 2 panel: structured JSON window
const panelExtract = (x, y) => `
  <rect x="${x + 18}" y="${y + 12}" width="264" height="148" rx="12" fill="#0a1026"/>
  <circle cx="${x + 34}" cy="${y + 28}" r="4" fill="#ff7c60"/>
  <circle cx="${x + 48}" cy="${y + 28}" r="4" fill="#f5c56b"/>
  <circle cx="${x + 62}" cy="${y + 28}" r="4" fill="#5fd3a0"/>
  <text x="${x + 270}" y="${y + 31.5}" text-anchor="end" ${MONO} font-size="9" fill="#9aa3b8">structured output</text>
  <line x1="${x + 18}" y1="${y + 41}" x2="${x + 282}" y2="${y + 41}" stroke="#26304c"/>
  <text x="${x + 32}" y="${y + 62}" ${MONO} font-size="11" fill="#c7d2fe">"organism": <tspan fill="#fde68a">"E. coli"</tspan>,</text>
  <text x="${x + 32}" y="${y + 80}" ${MONO} font-size="11" fill="#c7d2fe">"drug": <tspan fill="#fde68a">"ceftriaxone"</tspan>,</text>
  <text x="${x + 32}" y="${y + 98}" ${MONO} font-size="11" fill="#c7d2fe">"result": <tspan fill="#fca5a5">"R"</tspan>,</text>
  <text x="${x + 32}" y="${y + 116}" ${MONO} font-size="11" fill="#c7d2fe">"brand": <tspan fill="#fde68a">"Monocef"</tspan>,</text>
  <text x="${x + 32}" y="${y + 134}" ${MONO} font-size="11" fill="#c7d2fe">"generic": <tspan fill="#86efac">"ceftriaxone"</tspan></text>
  <text x="${x + 270}" y="${y + 151}" text-anchor="end" ${MONO} font-size="8.5" fill="#7c86a0">JSON schema &#183; T = 0</text>`;

// Stage 3 panel: D1 rules + local stats
const panelValidate = (x, y) => `
  <rect x="${x + 18}" y="${y + 12}" width="264" height="148" rx="12" fill="#ecfaf6" stroke="#c6ece2"/>
  <text x="${x + 34}" y="${y + 36}" ${F} font-size="11" font-weight="700" letter-spacing="1.2" fill="#0f766e">D1 &#183; M39_DB</text>
  <rect x="${x + 186}" y="${y + 22}" width="82" height="21" rx="10.5" fill="#0f766e"/>
  <text x="${x + 227}" y="${y + 36.5}" text-anchor="middle" ${F} font-size="10" font-weight="700" fill="#ffffff">Watch tier</text>
  <text x="${x + 34}" y="${y + 64}" ${F} font-size="12.5" font-weight="600" fill="#0a1026">aware_rules &#8594; WHO AWaRe</text>
  <text x="${x + 34}" y="${y + 86}" ${F} font-size="12.5" font-weight="600" fill="#0a1026">audit_logs &#8594; 14 / 19 R (73.7%)</text>
  <rect x="${x + 34}" y="${y + 98}" width="178" height="24" rx="12" fill="#fef3c7" stroke="#f5d488"/>
  <text x="${x + 46}" y="${y + 114}" ${F} font-size="11" font-weight="700" fill="#92400e">n = 19 &lt; 30 &#183; unreliable flag</text>
  <rect x="${x + 34}" y="${y + 132}" width="232" height="20" rx="6" fill="#0a1026"/>
  <text x="${x + 44}" y="${y + 146}" ${MONO} font-size="10.5" fill="#86efac">mismatch = (lab == "R") // true</text>`;

// Stage 4 panel: human review + save
const panelReview = (x, y) => `
  <rect x="${x + 18}" y="${y + 12}" width="264" height="148" rx="12" fill="#f6f2ff" stroke="#e2d9fb"/>
  <rect x="${x + 30}" y="${y + 24}" width="240" height="38" rx="9" fill="#fee2e2" stroke="#fca5a5"/>
  <circle cx="${x + 46}" cy="${y + 43}" r="6" fill="#dc2626"/>
  <text x="${x + 60}" y="${y + 40.5}" ${F} font-size="11.5" font-weight="800" letter-spacing="0.4" fill="#991b1b">CRITICAL MISMATCH</text>
  <text x="${x + 60}" y="${y + 54}" ${F} font-size="9.5" font-weight="500" fill="#b91c1c">prescribed drug is marked R on this report</text>
  <rect x="${x + 30}" y="${y + 72}" width="150" height="28" rx="14" fill="#ffffff" stroke="#d8cff1"/>
  <text x="${x + 44}" y="${y + 90.5}" ${F} font-size="11.5" font-weight="600" fill="#0a1026">ceftriaxone 1 g IV BD</text>
  <circle cx="${x + 196}" cy="${y + 86}" r="12" fill="#fee2e2"/>
  <text x="${x + 196}" y="${y + 90.5}" text-anchor="middle" ${F} font-size="12" font-weight="800" fill="#b91c1c">R</text>
  <circle cx="${x + 226}" cy="${y + 86}" r="12" fill="#dcfce7"/>
  <text x="${x + 226}" y="${y + 90.5}" text-anchor="middle" ${F} font-size="12" font-weight="800" fill="#15803d">S</text>
  <rect x="${x + 30}" y="${y + 110}" width="152" height="34" rx="17" fill="#542cf3"/>
  <text x="${x + 106}" y="${y + 131.5}" text-anchor="middle" ${F} font-size="12.5" font-weight="700" fill="#ffffff">Verify &amp; save to D1</text>
  <text x="${x + 194}" y="${y + 126}" ${F} font-size="9.5" font-weight="600" fill="#55607a">human-in-the-loop</text>
  <text x="${x + 194}" y="${y + 139}" ${F} font-size="9.5" font-weight="500" fill="#55607a">no prescribing advice</text>`;

const chain = [
  { x: 456, w: 222, label: "gemma-4-26b-a4b-it &#183; 8s" },
  { x: 712, w: 198, label: "gemma-4-31b-it &#183; 15s" },
  { x: 944, w: 236, label: "HF same Gemma 4 (opt-in)" },
  { x: 1214, w: 268, label: "kill-switch &#183; same D1 rules", solid: true },
];
const chainSvg = chain
  .map(
    (c) =>
      `<rect x="${c.x}" y="${704}" width="${c.w}" height="42" rx="21" fill="${
        c.solid ? "#542cf3" : "rgba(255,255,255,0.08)"
      }" stroke="${c.solid ? "none" : "rgba(255,255,255,0.26)"}" stroke-width="1.2"/>` +
      `<text x="${c.x + c.w / 2}" y="730" text-anchor="middle" ${F} font-size="14" font-weight="600" fill="#ffffff">${c.label}</text>`
  )
  .join("");

const pipeline = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  ${defs}
  <rect width="1600" height="900" fill="url(#bg)"/>
  <circle cx="1480" cy="40" r="360" fill="url(#blobOrange)"/>
  <circle cx="40" cy="880" r="360" fill="url(#blobIndigo)"/>
  <rect width="1600" height="900" fill="url(#dots)" opacity="0.55"/>

  <!-- header -->
  <rect x="62" y="42" width="46" height="46" rx="13" fill="#542cf3"/>
  <text x="85" y="73" text-anchor="middle" ${F} font-size="18" font-weight="800" fill="#ffffff">M39</text>
  <text x="126" y="76" ${F} font-size="37" font-weight="800" letter-spacing="-0.8" fill="#0a1026">How M39 turns two paper sheets into a reviewed audit row</text>
  <text x="126" y="110" ${SERIF} font-size="26" font-weight="700" font-style="italic" fill="#542cf3">The model reads. The database decides. The human commits.</text>

  ${card({
    x: xs[0],
    n: "01",
    eyebrow: "IN THE BROWSER",
    title: "Capture",
    accent: "#542cf3",
    tint: "#f4f0ff",
    panel: panelCapture,
    bullets: [
      "C&S report + Rx images",
      "SHA-256(MRN | organism) is local",
      "Raw MRN never leaves the page",
    ],
  })}
  ${card({
    x: xs[1],
    n: "02",
    eyebrow: "GEMMA 4 VIA @GOOGLE/GENAI",
    title: "Extract",
    accent: "#c2410c",
    tint: "#fff2ec",
    panel: panelExtract,
    bullets: [
      "One multimodal JSON call",
      "Brand mapped to generic INN",
      "Strict schema + minimal thinking",
    ],
  })}
  ${card({
    x: xs[2],
    n: "03",
    eyebrow: "DETERMINISTIC · D1 SQLITE",
    title: "Validate",
    accent: "#0f766e",
    tint: "#ecfaf6",
    panel: panelValidate,
    bullets: [
      "WHO AWaRe tiers from D1",
      "Mismatch iff lab result is R",
      "n < 30 flagged unreliable",
    ],
  })}
  ${card({
    x: xs[3],
    n: "04",
    eyebrow: "HUMAN IN THE LOOP",
    title: "Review",
    accent: "#542cf3",
    tint: "#f4f0ff",
    panel: panelReview,
    bullets: [
      "Editable chips · no advice",
      "UNIQUE isolate_hash dedupe",
      "WHONET CSV + 3-language list",
    ],
  })}

  <!-- arrows between stage cards -->
  <g filter="url(#softSmall)">
    <circle cx="424" cy="436" r="16" fill="#0a1026"/>
    <circle cx="800" cy="436" r="16" fill="#0a1026"/>
    <circle cx="1176" cy="436" r="16" fill="#0a1026"/>
  </g>
  <polyline points="418,429 425,436 418,443" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <polyline points="794,429 801,436 794,443" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <polyline points="1170,429 1177,436 1170,443" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- fallback chain strip -->
  <rect x="62" y="694" width="1476" height="86" rx="18" fill="#0a1026" filter="url(#soft)"/>
  <text x="90" y="731" ${F} font-size="12.5" font-weight="700" letter-spacing="2" fill="#ffb39f">WHEN GEMMA SAYS 503</text>
  <text x="90" y="756" ${F} font-size="19" font-weight="700" fill="#ffffff">the audit still happens</text>
  <text x="432" y="725" text-anchor="middle" ${F} font-size="18" fill="#8b93a7">&#8594;</text>
  <text x="695" y="725" text-anchor="middle" ${F} font-size="18" fill="#8b93a7">&#8594;</text>
  <text x="927" y="725" text-anchor="middle" ${F} font-size="18" fill="#8b93a7">&#8594;</text>
  <text x="1197" y="725" text-anchor="middle" ${F} font-size="18" fill="#8b93a7">&#8594;</text>
  ${chainSvg}

  <!-- footer -->
  <text x="62" y="846" ${F} font-size="17" font-weight="700" fill="#542cf3">m39-441.pages.dev</text>
  <text x="242" y="846" ${F} font-size="15" font-weight="500" fill="#55607a">&#183;</text>
  <text x="260" y="846" ${F} font-size="15" font-weight="500" fill="#55607a">github.com/Kiran-bioinfo/M39</text>
  <text x="1538" y="846" text-anchor="end" ${F} font-size="14.5" font-weight="500" fill="#55607a">Non-diagnostic audit aid &#183; not a medical device</text>
</svg>`;

const targets = [
  { name: "m39-cover", svg: cover, width: 1200 },
  { name: "m39-pipeline", svg: pipeline, width: 1600 },
];

for (const t of targets) {
  const svgPath = `${outDir}/${t.name}.svg`;
  const pngPath = `${outDir}/${t.name}.png`;
  writeFileSync(svgPath, t.svg);
  execSync(`rsvg-convert -w ${t.width} "${svgPath}" -o "${pngPath}"`);
  console.log(`wrote ${svgPath} + ${pngPath}`);
}
