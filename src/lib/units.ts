import { detectMarker } from './skizze';

/** Zerlegt eine ausformulierte Lösung wortgetreu an Gliederungsmarkern in Einheiten. */
export function splitAusformuliert(text: string): { marker: string; depth: number; heading: string; de: string }[] {
  const units: { marker: string; depth: number; heading: string; paras: string[][] }[] = [];
  const newUnit = (marker: string, depth: number, heading: string) => units.push({ marker, depth, heading, paras: [[]] });
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    let startedPara = false;
    for (const line of lines) {
      const m = detectMarker(line);
      // Ein Marker gilt als Überschrift, wenn die Zeile kurz ist (keine Fließtextzeile)
      if (m && line.length < 160 && !/[.;]$/.test(m.rest.replace(/(BGB|ZPO|StGB|GG|HGB)\.?$/, ''))) {
        newUnit(m.marker, m.depth, m.rest);
        startedPara = false;
        continue;
      }
      if (!units.length) newUnit('', 0, '');
      const u = units[units.length - 1];
      if (!startedPara && u.paras[u.paras.length - 1].length) u.paras.push([]);
      startedPara = true;
      u.paras[u.paras.length - 1].push(line);
    }
  }
  return units.map((u) => ({
    marker: u.marker,
    depth: u.depth,
    heading: u.heading,
    de: u.paras.map(joinLines).filter(Boolean).join('\n\n'),
  }));
}

/** Zeilen verbinden; Silbentrennung am Zeilenende auflösen, „Verpflichtungs- und …“ aber erhalten. */
export function joinLines(lines: string[]): string {
  let out = '';
  for (const l of lines) {
    if (!out) { out = l; continue; }
    if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(l) && !/^(und|oder|bzw\.?|sowie)\b/.test(l)) out = out.slice(0, -1) + l;
    else out += ' ' + l;
  }
  return out;
}
