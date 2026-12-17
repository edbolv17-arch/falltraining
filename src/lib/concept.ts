// Begriffsnormalisierung für die Deduplizierung der Merksätze
const SUFFIXES = /\s*[-–(:].*$/; // "Besitz – Definition" → "Besitz"

export function conceptKey(concept: string): string {
  return concept
    .replace(SUFFIXES, '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/\b(der|die|das|des|begriff|definition|def)\b/g, '')
    .replace(/[^a-z0-9§ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(s: string) {
  return new Set(conceptKey(s).split(' ').filter((w) => w.length > 2));
}

/** Ähnlichkeit zweier Begriffe 0..1 (lokale Vorauswahl, die KI entscheidet final) */
export function conceptSimilarity(a: string, b: string): number {
  const ka = conceptKey(a), kb = conceptKey(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  const ta = tokens(a), tb = tokens(b);
  let i = 0;
  ta.forEach((t) => tb.has(t) && i++);
  const j = i / (ta.size + tb.size - i || 1);
  // Unterschiedliche Präfixe wie "mittelbarer Besitz" vs. "Besitz" sind verschiedene Begriffe
  return j;
}

export function sentenceComplexity(s: string) {
  const words = s.split(/\s+/).filter(Boolean).length;
  const commas = (s.match(/,/g) || []).length;
  const subClauses = (s.match(/\b(dass|wenn|weil|ob|der|die|das|welche[rsn]?|soweit|sofern)\b,?/gi) || []).length;
  return { words, commas, subClauses };
}
