// Deterministic, non-diagnostic nursing/admin verification checklist templates.
// Used as the kill-switch fallback when Gemma 4 is unavailable. Never contains
// diagnosis or prescribing advice — only factual verification steps.

export type Lang = "en" | "gu" | "hi";

export type ChecklistInput = {
  organism: string;
  generic_drug: string;
  brand_name?: string;
  susceptibility: string; // R / S / I / Not tested
  aware_tier: string;
  mismatch: boolean;
  language: Lang;
};

const TEMPLATES: Record<Lang, (i: ChecklistInput) => string[]> = {
  en: (i) => [
    `Confirm the printed lab report lists organism: ${i.organism}.`,
    `Confirm the prescription names ${i.generic_drug}${i.brand_name && i.brand_name.toLowerCase() !== i.generic_drug.toLowerCase() ? ` (brand: ${i.brand_name})` : ""}.`,
    `Check the lab susceptibility row for ${i.generic_drug}: marked ${i.susceptibility}.`,
    i.mismatch
      ? `Factual mismatch flagged: prescribed drug is marked Resistant (R) on this report. Escalate the paper trail to the duty pharmacist or stewardship lead for human review — this tool does not change therapy.`
      : `No resistance mismatch flagged between this prescription and the printed report.`,
    `WHO AWaRe tier for ${i.generic_drug}: ${i.aware_tier}. Record the source register reference before filing.`,
    `This is a non-diagnostic audit aid only. Clinical decisions remain with the treating clinician.`,
  ],
  gu: (i) => [
    `ખાતરી કરો કે પ્રિન્ટેડ લેબ રિપોર્ટમાં જીવાણુ: ${i.organism} લખેલ છે.`,
    `ખાતરી કરો કે પ્રિસ્ક્રિપ્શનમાં ${i.generic_drug}${i.brand_name && i.brand_name.toLowerCase() !== i.generic_drug.toLowerCase() ? ` (બ્રાન્ડ: ${i.brand_name})` : ""} લખેલ છે.`,
    `લેબ રિપોર્ટમાં ${i.generic_drug} માટે સંવેદનશીલતા કૉલમ તપાસો: ${i.susceptibility}.`,
    i.mismatch
      ? `તથ્યાત્મક અસંગતતા નોંધાઈ છે: આ રિપોર્ટમાં લખાયેલી દવા Resistant (R) છે. કાગળની ચકાસણી માટે ફાર્માસિસ્ટ કે સ્ટુઅર્ડશિપ લીડને માનવીય સમીક્ષા માટે જાણ કરો — આ સાધન સારવાર બદલતું નથી.`
      : `આ પ્રિસ્ક્રિપ્શન અને પ્રિન્ટેડ રિપોર્ટ વચ્ચે કોઈ પ્રતિકાર અસંગતતા નોંધાઈ નથી.`,
    `${i.generic_drug} માટે WHO AWaRe શ્રેણી: ${i.aware_tier}. ફાઇલ કરતા પહેલા સ્રોત રજિસ્ટર સંદર્ભ નોંધો.`,
    `આ માત્ર નિદાન-રહિત ઓડિટ સહાયક છે. તબીબી નિર્ણય સારવાર કરનાર તબીબનો જ રહે છે.`,
  ],
  hi: (i) => [
    `पुष्टि करें कि प्रिंटेड लैब रिपोर्ट में जीवाणु: ${i.organism} लिखा है।`,
    `पुष्टि करें कि पर्चे में ${i.generic_drug}${i.brand_name && i.brand_name.toLowerCase() !== i.generic_drug.toLowerCase() ? ` (ब्रांड: ${i.brand_name})` : ""} लिखा है।`,
    `लैब रिपोर्ट में ${i.generic_drug} की संवेदनशीलता पंक्ति जांचें: ${i.susceptibility}.`,
    i.mismatch
      ? `तथ्यात्मक बेमेल दर्ज है: इस रिपोर्ट में लिखी दवा Resistant (R) है। कागज़ी सत्यापन के लिए फार्मासिस्ट या स्टीवर्डशिप लीड को मानवीय समीक्षा हेतु सूचित करें — यह उपकरण इलाज नहीं बदलता।`
      : `इस पर्चे और प्रिंटेड रिपोर्ट के बीच कोई प्रतिरोध बेमेल दर्ज नहीं है।`,
    `${i.generic_drug} के लिए WHO AWaRe श्रेणी: ${i.aware_tier}. फाइल करने से पहले स्रोत रजिस्टर संदर्भ दर्ज करें।`,
    `यह केवल गैर-निदानात्मक ऑडिट सहायक है। चिकित्सकीय निर्णय उपचार करने वाले चिकित्सक का ही रहता है।`,
  ],
};

export function fallbackChecklist(i: ChecklistInput): string[] {
  return TEMPLATES[i.language](i);
}
