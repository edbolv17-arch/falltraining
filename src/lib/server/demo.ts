import 'server-only';
// Demo-Modus: KEINE KI. Liefert strukturell korrekte, aber deutlich als Demo gekennzeichnete Ergebnisse,
// damit sich der gesamte Ablauf (Upload → Pipeline → Lesemodi → Export) ohne API-Key testen lässt.
import type { TaskRequest } from './tasks';
import { classifyHeuristic } from '../classify';
import { parseSkizze, splitTopLevel } from '../skizze';
import { conceptSimilarity } from '../concept';

export const DEMO_TAG = '【演示模式 · 非 AI 生成】';

export async function run(req: TaskRequest): Promise<unknown> {
  switch (req.task) {
    case 'klassifikation':
      return {
        files: classifyHeuristic(req.files.map((f) => ({ ...f, pageCount: 1, isSlides: /\.pptx?$/i.test(f.fileName) }))),
      };
    case 'sachverhalt':
      return {
        segments: req.segments.map((s) => ({
          i: s.i,
          zh: `${DEMO_TAG}配置 ANTHROPIC_API_KEY 后，这里显示本段的中文翻译。`,
          hints: demoHints(s.de),
        })),
      };
    case 'gliederung':
      return { sections: splitTopLevel(req.skizze) };
    case 'abschnitt': {
      if (req.mode === 'selbst')
        return {
          units: [{
            marker: 'A.', depth: 0, heading: 'Selbst entworfenes Gutachten (Demo)',
            de: '[DEMO] Im Echtbetrieb steht hier ein selbst entworfenes Gutachten.',
            zh: `${DEMO_TAG}自拟 Gutachten 需要配置 API Key。`, lernhinweis: DEMO_TAG, source: 'ki-ergaenzt',
            originalNotes: [], checks: [{ text: '整份 Gutachten', reason: '自拟、无官方 Lösung 校对' }], skizzeRef: '',
          }],
        };
      return { units: parseSkizze(req.section.skizzeExcerpt).map((l) => skizzeLineToUnit(l)) };
    }
    case 'ausformuliert':
      return {
        units: req.einheiten.map((e) => ({
          i: e.i, headingVorschlag: '', zh: `${DEMO_TAG}这里显示该单元的中文翻译。`,
          lernhinweis: `${DEMO_TAG}这里显示 Lernhinweis（虚拟式、Urteilsstil、篇幅控制等）。`, originalNotes: [], checks: [],
        })),
      };
    case 'kommentar':
      return { kommentar: `${DEMO_TAG}配置 API Key 后，这里显示 2–4 句点评：得分点与详略分配。` };
    case 'merksaetze':
      return { items: demoMerksaetze(req.text) };
    case 'vergleich': {
      let best: { id: string; s: number } | null = null;
      for (const e of req.existing) {
        const s = conceptSimilarity(e.concept, req.candidate.concept);
        if (s >= 0.99 && (!best || s > best.s)) best = { id: e.id, s };
      }
      if (!best) return { matchId: null, recommendation: 'neu', comparison: `${DEMO_TAG}未找到同一概念（演示模式只做字面概念匹配）。`, reasoning: '新概念' };
      const ex = req.existing.find((e) => e.id === best!.id)!;
      const shorter = req.candidate.sentenceDe.length < ex.sentenceDe.length;
      return {
        matchId: best.id,
        recommendation: shorter ? 'kandidat' : 'bestehend',
        comparison: `${DEMO_TAG}演示模式只比较长度：新句 ${req.candidate.sentenceDe.length} 字符，已有主版本 ${ex.sentenceDe.length} 字符。法律准确性、考试适用性等比较需要 API Key。`,
        reasoning: shorter ? '（演示）新句更短' : '（演示）已有版本更短或等长',
      };
    }
    case 'vl-ueberblick': {
      const pages = Array.from(req.text.matchAll(/\[S\. (\d+)\]/g)).map((m) => Number(m[1]));
      const chunks: number[][] = [];
      for (let i = 0; i < pages.length; i += 3) chunks.push(pages.slice(i, i + 3));
      return {
        gebiet: '(Demo)', kernthemen: [`${DEMO_TAG}核心主题需要 API Key`],
        struktur: chunks.map((p, i) => ({ title: `Kapitel ${i + 1} (S. ${p[0]}–${p[p.length - 1]})`, pages: p, beschreibung: DEMO_TAG })),
        zusammenhang: DEMO_TAG,
      };
    }
    case 'vl-vertiefung': {
      const parts = req.chapter.text.split(/\[S\. (\d+)\]/).slice(1);
      const blocks = [];
      for (let i = 0; i < parts.length; i += 2) {
        const text = parts[i + 1]?.trim();
        if (text) blocks.push({ kind: 'Folientext', heading: `Folie ${parts[i]}`, de: text, zh: `${DEMO_TAG}这里显示中文辅助解释。`, mark: 'original', pages: [Number(parts[i])] });
      }
      return { blocks };
    }
    case 'vl-klausur':
      return {
        klausur: [], fallbezug: [],
        kategorien: { verstehen: [`${DEMO_TAG}`], auswendig: [], fallUebung: [], verwechslung: [] },
        quiz: [{ frage: '(Demo) Nennen Sie die Definition des zentralen Begriffs dieser Vorlesung.', antwort: DEMO_TAG, typ: 'Definition' }],
      };
    case 'auswahl':
      return { antwort: `${DEMO_TAG}\n\n操作「${req.aktion}」需要配置 ANTHROPIC_API_KEY。选中的文字：\n\n> ${req.auswahl}` };
    case 'schema':
      return { schema: `${DEMO_TAG}\n\nPrüfungsschema für „${req.concept}“ wird mit API-Key erzeugt.` };
  }
}

function demoHints(de: string) {
  const hints = [];
  const dates = de.match(/\b\d{1,2}\.\s?\d{1,2}\.(\s?\d{2,4})?|\b\d{1,2}\.\s?(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\b/g);
  if (dates) hints.push({ title: '演示：时间点', text: `${DEMO_TAG}本段出现时间点：${dates.join('、')}。注意事件的先后顺序。` });
  if (/Bearbeitervermerk|Fallfrage|\?\s*$/.test(de)) hints.push({ title: '演示：Fallfrage', text: `${DEMO_TAG}这是案例问题/Bearbeitervermerk，决定审查范围。` });
  return hints;
}

function skizzeLineToUnit(l: { marker: string; depth: number; text: string; body: string[] }) {
  return {
    marker: l.marker,
    depth: l.depth,
    heading: l.text || '(ohne Titel)',
    de: [`[DEMO – nicht ausformuliert] ${l.text}`, ...l.body].join('\n\n'),
    zh: `${DEMO_TAG}配置 API Key 后，这里显示德语正文的中文翻译。`,
    lernhinweis: `${DEMO_TAG}配置 API Key 后，这里解释虚拟式/Urteilsstil、要件触发事实、用词与篇幅。`,
    source: 'ki-ausformuliert',
    originalNotes: l.body.filter((b) => /^(Beachte|Exkurs|Hinweis|Fn\.)/i.test(b)).map((b) => `${DEMO_TAG}${b}`),
    checks: [],
    skizzeRef: [`${l.marker} ${l.text}`.trim(), ...l.body].join('\n'),
  };
}

function demoMerksaetze(text: string) {
  // Nur Sätze mit eindeutiger Definitionsstruktur "Def.: …" oder "X ist jede/die/der …"
  const items: unknown[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/(?<=[.!?])\s+|\n/)) {
    const s = raw.replace(/^\[DEMO[^\]]*\]\s*/, '').replace(/^[•\-–\s]+/, '').trim();
    let m = s.match(/^Def(?:inition)?\.?:?\s*(.+)$/i);
    let sentence = m?.[1];
    let concept: string | undefined;
    if (sentence) concept = sentence.match(/^(.{3,40}?)\s+(?:ist|sind|bedeutet|handelt|liegt|meint)\b/)?.[1]?.replace(/^(Eine?|Der|Die|Das)\s/, '');
    else {
      m = s.match(/^((?:Eine?|Der|Die|Das)\s)?([A-ZÄÖÜ][\wäöüß-]+(?:\s[A-ZÄÖÜ][\wäöüß-]+)?)\s+ist\s+(jede|jeder|jedes|die|der|das|eine?)\b.{15,}/);
      if (m) { sentence = s; concept = m[2]; }
    }
    if (sentence && concept && !seen.has(concept)) {
      seen.add(concept);
      items.push({ kind: 'definition', concept, sentenceDe: sentence.replace(/\s+/g, ' '), zh: `${DEMO_TAG}中文解释需要 API Key。`, norms: Array.from(new Set(sentence.match(/§+\s?\d+[a-z]?(?:\s[IVX]+)?(?:\sS\.\s?\d)?\s(?:BGB|ZPO|StGB|GG|HGB)/g) || [])), area: '', anchor: '' });
    }
  }
  return items;
}
