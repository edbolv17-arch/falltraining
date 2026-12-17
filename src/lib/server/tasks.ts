import 'server-only';
import { callJson, hasApiKey, material } from './ai';
import * as demo from './demo';
import { splitTopLevel } from '../skizze';

// Gemeinsame Request-/Response-Typen (auch vom Client verwendet → siehe lib/api.ts)
export type TaskRequest =
  | { task: 'klassifikation'; files: { index: number; fileName: string; text: string }[] }
  | { task: 'sachverhalt'; segments: { i: number; de: string }[]; context?: string }
  | { task: 'gliederung'; skizze: string }
  | { task: 'abschnitt'; mode: 'skizze' | 'selbst'; sachverhalt: string; skizze: string; section: { title: string; skizzeExcerpt: string } }
  | { task: 'ausformuliert'; sachverhalt: string; einheiten: { i: number; heading: string; de: string }[] }
  | { task: 'kommentar'; outline: string }
  | { task: 'merksaetze'; text: string; sourceTitle: string }
  | { task: 'vergleich'; candidate: { concept: string; sentenceDe: string; kind: string }; existing: { id: string; concept: string; sentenceDe: string }[] }
  | { task: 'vl-ueberblick'; text: string; title: string }
  | { task: 'vl-vertiefung'; chapter: { title: string; text: string } }
  | { task: 'vl-klausur'; text: string; vertiefung: string; faelle: string }
  | { task: 'auswahl'; aktion: string; auswahl: string; kontext: string; frage?: string }
  | { task: 'schema'; concept: string };

const gutTokens = () => Number(process.env.GUTACHTEN_MAX_TOKENS || 16000);

export async function runTask(req: TaskRequest): Promise<{ demo: boolean; data: unknown }> {
  if (!hasApiKey()) return { demo: true, data: await demo.run(req) };
  return { demo: false, data: await real(req) };
}

async function real(req: TaskRequest): Promise<unknown> {
  switch (req.task) {
    case 'klassifikation':
      return callJson({
        task: 'klassifikation',
        user: req.files.map((f) => `Datei ${f.index}: ${f.fileName}\n${material(f.fileName, f.text.slice(0, 3500))}`).join('\n\n'),
        maxTokens: 3000,
      });
    case 'sachverhalt':
      return callJson({
        task: 'sachverhalt',
        user: `${req.context ? `Vorheriger Kontext (nur zum Verständnis, nicht übersetzen):\n${material('kontext', req.context)}\n\n` : ''}<segmente>\n${req.segments
          .map((s) => `[${s.i}]\n${material(`Absatz ${s.i}`, s.de)}`)
          .join('\n')}\n</segmente>`,
        maxTokens: 12000,
      });
    case 'gliederung': {
      const heuristic = splitTopLevel(req.skizze);
      // Programmatische Aufteilung ist wortgetreu – bevorzugt verwenden
      if (heuristic.length > 1 || req.skizze.length < 5000) return { sections: heuristic };
      const res = await callJson<{ sections: { title: string; skizzeExcerpt: string }[] }>({
        task: 'gutachten-gliederung',
        user: material('Lösungsskizze', req.skizze),
        maxTokens: 12000,
      });
      const covered = res.sections.reduce((n, s) => n + s.skizzeExcerpt.replace(/\s/g, '').length, 0);
      const total = req.skizze.replace(/\s/g, '').length;
      // Sicherheitsnetz: KI-Aufteilung muss die Skizze vollständig abdecken
      return covered >= total * 0.9 ? res : { sections: heuristic };
    }
    case 'abschnitt':
      return callJson({
        task: req.mode === 'selbst' ? 'gutachten-selbst' : 'gutachten-abschnitt',
        model: 'gutachten',
        maxTokens: gutTokens(),
        user:
          `Vollständiger Sachverhalt:\n${material('Sachverhalt', req.sachverhalt)}\n\n` +
          (req.mode === 'skizze'
            ? `Vollständige Lösungsskizze (nur Kontext):\n${material('Lösungsskizze', req.skizze)}\n\n<skizze_abschnitt titel="${req.section.title.replace(/"/g, "'")}">\n${material('Abschnitt', req.section.skizzeExcerpt)}\n</skizze_abschnitt>\n\nBitte nur diesen Abschnitt vollständig ausformulieren.`
            : 'Es gibt keine offizielle Lösung. Bitte ein vollständiges selbst entworfenes Gutachten erstellen.'),
      });
    case 'ausformuliert':
      return callJson({
        task: 'gutachten-ausformuliert',
        model: 'gutachten',
        maxTokens: gutTokens(),
        user: `Sachverhalt:\n${material('Sachverhalt', req.sachverhalt)}\n\n<einheiten>\n${req.einheiten
          .map((e) => `[${e.i}] Überschrift: ${e.heading}\n${material(`Einheit ${e.i}`, e.de)}`)
          .join('\n')}\n</einheiten>`,
      });
    case 'kommentar':
      return callJson({ task: 'gutachten-kommentar', user: req.outline, maxTokens: 1500 });
    case 'merksaetze':
      return callJson({ task: 'merksaetze-extraktion', user: material(req.sourceTitle, req.text), maxTokens: 8000 });
    case 'vergleich':
      return callJson({
        task: 'merksaetze-vergleich',
        user: `Neuer Kandidat:\n${JSON.stringify(req.candidate)}\n\nVorhandene Einträge:\n${JSON.stringify(req.existing)}`,
        maxTokens: 2000,
      });
    case 'vl-ueberblick':
      return callJson({ task: 'vorlesung-ueberblick', user: material(req.title, req.text), maxTokens: 4000 });
    case 'vl-vertiefung':
      return callJson({ task: 'vorlesung-vertiefung', user: material(req.chapter.title, req.chapter.text), maxTokens: 12000 });
    case 'vl-klausur':
      return callJson({
        task: 'vorlesung-klausur',
        maxTokens: 12000,
        user: `${material('Vorlesung', req.text)}\n\nBereits ausformulierte Vertiefung:\n${material('Vertiefung', req.vertiefung)}\n\n<gelernte_faelle>\n${req.faelle || '(keine)'}\n</gelernte_faelle>`,
      });
    case 'auswahl':
      return callJson({
        task: 'auswahl-aktionen',
        maxTokens: 3000,
        user: `<aktion>${req.aktion}</aktion>\n<auswahl>\n${material('Auswahl', req.auswahl)}\n</auswahl>\n<kontext>\n${material('Kontext', req.kontext)}\n</kontext>${req.frage ? `\n<frage>${req.frage}</frage>` : ''}`,
      });
    case 'schema':
      return callJson({ task: 'schema', user: `Begriff: ${req.concept}`, maxTokens: 2500 });
  }
}
