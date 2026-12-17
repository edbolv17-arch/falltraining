import { describe, it, expect, beforeEach, vi } from 'vitest';
import { classifyHeuristic } from '@/lib/classify';
import { parseSkizze, splitTopLevel } from '@/lib/skizze';
import { splitAusformuliert, joinLines } from '@/lib/units';
import { caseToMarkdown, stripDetails } from '@/lib/export';
import { conceptKey, conceptSimilarity } from '@/lib/concept';
import { diffWords, clozeMask } from '@/lib/review';
import { itemsToText } from '@/lib/parse';
import type { CaseRecord } from '@/lib/types';

const SKIZZE = `A. Anspruch der B gegen D auf Herausgabe aus § 985 BGB
I. Eigentum der B
1. Ursprüngliches Eigentum (+)
2. Verlust durch Übereignung, § 929 S. 1 BGB
a) Einigung und Übergabe (+)
aa) Rechtsgeschäft (+)
(1) Unterpunkt
Beachte: Hinweis
II. Besitz der D
B. Ergebnis`;

describe('Skizze', () => {
  it('erkennt alle Gliederungsebenen', () => {
    const l = parseSkizze(SKIZZE);
    expect(l.map((x) => [x.marker, x.depth])).toEqual([['A.', 0], ['I.', 1], ['1.', 2], ['2.', 2], ['a)', 3], ['aa)', 4], ['(1)', 5], ['II.', 1], ['B.', 0]]);
    expect(l[6].body).toEqual(['Beachte: Hinweis']);
  });
  it('teilt auf oberster Ebene wortgetreu', () => {
    const s = splitTopLevel(SKIZZE);
    expect(s.map((x) => x.title)).toEqual(['A. Anspruch der B gegen D auf Herausgabe aus § 985 BGB', 'B. Ergebnis']);
    expect(s.map((x) => x.skizzeExcerpt).join('\n')).toBe(SKIZZE);
  });
});

describe('Klassifikation & Paarung', () => {
  it('erkennt Typen und paart Fall 3', () => {
    const r = classifyHeuristic([
      { index: 0, fileName: 'Fall 3 Sachverhalt.pdf', text: 'B ist Eigentümerin … Bearbeitervermerk: Hat B einen Anspruch?', pageCount: 1, isSlides: false },
      { index: 1, fileName: 'Fall 3 Lösungsskizze.pdf', text: SKIZZE, pageCount: 1, isSlides: false },
      { index: 2, fileName: 'VL Sachenrecht Folien.pptx', text: 'Besitz', pageCount: 5, isSlides: true },
      { index: 3, fileName: 'Fall 4 SV.docx', text: 'Viktor … Bearbeitervermerk', pageCount: 1, isSlides: false },
    ]);
    expect(r.map((x) => x.type)).toEqual(['sachverhalt', 'skizze', 'folien', 'sachverhalt']);
    expect(r[0].caseKey).toBe(r[1].caseKey);
    expect(r[3].caseKey).not.toBe(r[0].caseKey);
  });
  it('paart ohne Fallnummer über Personen', () => {
    const r = classifyHeuristic([
      { index: 0, fileName: 'Sachverhalt Mercedes.pdf', text: 'Bettina Carl Dora Mercedes Bearbeitervermerk', pageCount: 1, isSlides: false },
      { index: 1, fileName: 'Lösung Mercedes.pdf', text: 'Bettina Dora Mercedes Anspruch aus § 985 (+) (-)', pageCount: 1, isSlides: false },
    ]);
    expect(r[0].caseKey).toBe(r[1].caseKey);
  });
});

describe('Ausformulierte Lösung', () => {
  it('teilt wortgetreu an Überschriften', () => {
    const u = splitAusformuliert('A. Anspruch aus § 985 BGB\nB könnte gegen D einen Anspruch haben.\nDazu müsste sie Eigentümerin sein.\n\nI. Eigentum\nB war Eigentümerin.');
    expect(u).toHaveLength(2);
    expect(u[0].de).toBe('B könnte gegen D einen Anspruch haben. Dazu müsste sie Eigentümerin sein.');
    expect(u[1].heading).toBe('Eigentum');
  });
  it('erhält „Verpflichtungs- und Verfügungsgeschäft“, löst Silbentrennung auf', () => {
    expect(joinLines(['Verpflichtungs-', 'und Verfügungsgeschäft'])).toBe('Verpflichtungs- und Verfügungsgeschäft');
    expect(joinLines(['Eigentü-', 'merin'])).toBe('Eigentümerin');
  });
});

describe('PDF-Text', () => {
  it('erkennt Absätze über vertikale Abstände', () => {
    const it = (str: string, y: number) => ({ str, transform: [11, 0, 0, 11, 60, y], height: 11 });
    const { text } = itemsToText([it('Zeile eins', 700), it('Zeile zwei', 685), it('Neuer Absatz', 650)]);
    expect(text).toBe('Zeile eins\nZeile zwei\n\nNeuer Absatz');
  });
});

describe('Markdown-Export (5.6)', () => {
  const c: CaseRecord = {
    id: 'x', title: 'Fall 3', zusatzIds: [], selfDrafted: false, demo: false, createdAt: 0, updatedAt: 0, favorite: false,
    steps: { sachverhalt: 'done', gutachten: 'done', merksaetze: 'done' }, stepErrors: {}, svSegments: [], kommentar: 'Gut.', loesungKind: 'skizze',
    sections: [{ id: 's', index: 0, title: 'A.', skizzeExcerpt: '', status: 'done', attempts: 1, units: [{
      id: 'u', marker: 'A.', depth: 0, heading: 'Anspruch der B gegen D auf Herausgabe des Mercedes aus § 985 BGB', de: 'B könnte gegen D einen Anspruch …',
      zh: 'B 可能依 § 985 BGB 对 D 享有……', lernhinweis: '虚拟式', source: 'ki-ausformuliert', originalNotes: [], checks: [{ text: '§ 932', reason: '待核对' }], skizzeRef: 'A. § 985',
    }] }],
  };
  it('setzt Leerzeilen nach <summary> und vor </details>', () => {
    const md = caseToMarkdown(c);
    expect(md).toContain('## A. Anspruch der B gegen D');
    expect(md).toContain('<details><summary>中文</summary>\n\nB 可能依 § 985 BGB 对 D 享有……\n\n</details>');
    expect(md).toContain('<details><summary>💡 Lernhinweis</summary>\n\n');
  });
  it('Nur-Deutsch enthält keine Details und kein Chinesisch', () => {
    const d = stripDetails(caseToMarkdown(c));
    expect(d).not.toContain('<details>');
    expect(/[一-鿿]/.test(d)).toBe(false);
    expect(d).toContain('B könnte gegen D einen Anspruch …');
  });
});

describe('Begriffe & Wiederholung', () => {
  it('normalisiert Begriffe', () => {
    expect(conceptKey('Besitz – Definition')).toBe(conceptKey('Besitz'));
    expect(conceptSimilarity('Besitz', 'mittelbarer Besitz')).toBeLessThan(0.99);
  });
  it('Diktat-Vergleich', () => {
    const r = diffWords('Besitz ist die tatsächliche Sachherrschaft.', 'Besitz ist tatsächliche Sachherrschaft');
    expect(r.score).toBeCloseTo(0.8, 1);
    expect(r.out.find((x) => x.t === 'fehlt')?.w).toBe('die');
  });
  it('Lückentext maskiert Schlüsselwörter', () => {
    expect(clozeMask('Besitz ist die tatsächliche Sachherrschaft über eine Sache').some(Boolean)).toBe(true);
  });
});

describe('Merksätze: Deduplizierung über Begriff (Demo-Vergleich)', () => {
  beforeEach(async () => {
    const { db } = await import('@/lib/db');
    await Promise.all(db.tables.map((t) => t.clear()));
    // Server-Route im Test direkt aufrufen
    const { runTask } = await import('@/lib/server/tasks');
    vi.stubGlobal('fetch', async (_u: string, init: { body: string }) => {
      const { demo, data } = await runTask(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ ok: true, demo, data }) } as Response;
    });
  });
  it('legt Varianten nicht still zusammen, sondern als Vorschlag mit Treffer', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { db } = await import('@/lib/db');
    const { proposeMerksatz, decideProposal } = await import('@/lib/merksaetze');
    const src = { kind: 'manuell' as const, title: 't' };
    await proposeMerksatz({ kind: 'definition', concept: 'Besitz', sentenceDe: 'Besitz ist die tatsächliche Sachherrschaft über eine Sache.', zh: '', norms: [], area: '', source: src });
    let p = await db.proposals.toArray();
    expect(p[0].recommendation).toBe('neu');
    await decideProposal(p[0], { action: 'neu' });
    expect(await db.merksaetze.count()).toBe(1);
    // gleiche Formulierung → nur Quelle ergänzt
    expect(await proposeMerksatz({ kind: 'definition', concept: 'Besitz', sentenceDe: 'Besitz ist die tatsächliche Sachherrschaft über eine Sache.', zh: '', norms: [], area: '', source: { kind: 'manuell', title: 'zweite Quelle' } })).toBe('duplicate');
    // andere Formulierung, gleicher Begriff → Vorschlag mit matchId
    await proposeMerksatz({ kind: 'definition', concept: 'Besitz – Definition', sentenceDe: 'Besitz ist die tatsächliche Herrschaft über eine Sache, getragen von einem Herrschaftswillen.', zh: '', norms: [], area: '', source: src });
    p = await db.proposals.toArray();
    expect(p).toHaveLength(1);
    expect(p[0].matchId).toBeTruthy();
    expect(await db.merksaetze.count()).toBe(1); // nichts still ersetzt
    await decideProposal(p[0], { action: 'bestehend-behalten' });
    const m = (await db.merksaetze.toArray())[0];
    expect(m.variants).toHaveLength(1);
    expect(m.sources.length).toBeGreaterThanOrEqual(2);
  });
});
