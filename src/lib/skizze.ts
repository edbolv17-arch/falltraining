// Heuristische Erkennung der Gliederungsebenen einer Lösungsskizze.
// Wird für den Demo-Modus, als Fallback für die Abschnittsbildung und für Tests genutzt.

export interface SkizzeLine {
  marker: string;
  depth: number;
  text: string;
  body: string[]; // Folgezeilen ohne eigenen Marker
}

const PATTERNS: { re: RegExp; depth: number }[] = [
  { re: /^(\([a-z]{2}\))\s+/, depth: 6 },
  { re: /^(\(\d{1,2}\))\s+/, depth: 5 },
  { re: /^([a-z]{2}\))\s+/, depth: 4 },
  { re: /^([a-z]\))\s+/, depth: 3 },
  { re: /^(\d{1,2}\.)\s+/, depth: 2 },
  { re: /^((?:I{1,3}|IV|V|VI{0,3}|IX|X)\.)\s+/, depth: 1 },
  { re: /^([A-H]\.)\s+/, depth: 0 },
];

export function detectMarker(line: string): { marker: string; depth: number; rest: string } | null {
  const l = line.trim();
  for (const p of PATTERNS) {
    const m = l.match(p.re);
    if (m) return { marker: m[1], depth: Math.min(p.depth, 5), rest: l.slice(m[0].length).trim() };
  }
  return null;
}

export function parseSkizze(text: string): SkizzeLine[] {
  const out: SkizzeLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = detectMarker(line);
    if (m) out.push({ marker: m.marker, depth: m.depth, text: m.rest, body: [] });
    else if (out.length) {
      const body = out[out.length - 1].body;
      const last = body[body.length - 1];
      // Umbruch mitten im Satz (PDF-Zeilenumbruch) → an vorherige Zeile anhängen
      if (last !== undefined && !/[.:;!?)]$/.test(last) && !/^(Def|Beachte|Exkurs|Hinweis|P:|Arg|Fn\.|→|->)/i.test(line)) body[body.length - 1] = `${last} ${line}`;
      else body.push(line);
    }
    else out.push({ marker: '', depth: 0, text: line, body: [] });
  }
  return out;
}

/** Teilt eine Skizze auf der obersten vorkommenden Ebene in Abschnitte. */
export function splitTopLevel(text: string): { title: string; skizzeExcerpt: string }[] {
  const lines = text.split(/\r?\n/);
  const markers = lines.map((l) => detectMarker(l));
  const depths = markers.filter(Boolean).map((m) => m!.depth);
  if (!depths.length) return [{ title: 'Lösung', skizzeExcerpt: text.trim() }];
  const top = Math.min(...depths);
  const sections: { title: string; lines: string[] }[] = [];
  let pre: string[] = [];
  lines.forEach((l, i) => {
    const m = markers[i];
    if (m && m.depth === top) sections.push({ title: `${m.marker} ${m.rest}`.trim(), lines: [l] });
    else if (sections.length) sections[sections.length - 1].lines.push(l);
    else pre.push(l);
  });
  if (pre.join('').trim() && sections.length) sections[0].lines = [...pre, ...sections[0].lines];
  return sections.map((s) => ({ title: s.title, skizzeExcerpt: s.lines.join('\n').trim() }));
}

/** Anteil "ausformulierter" Sätze – Indikator Lösung vs. Skizze */
export function proseRatio(text: string): number {
  const lines = text.split(/\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (!lines.length) return 0;
  let prose = 0;
  let symbols = 0;
  for (const l of lines) {
    const words = l.split(/\s+/).length;
    if (words >= 12 && /[.;:]$/.test(l)) prose++;
    if (/(\(\+\)|\(-\)|\(–\)|→|->|⇒|\bP:|\bP\s*\(|\bArg\.?:)/.test(l)) symbols++;
  }
  return (prose - symbols * 0.8) / lines.length;
}
