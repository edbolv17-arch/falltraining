import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { parseMarkdownCase } from '@/lib/mdimport';
import { caseToMarkdown } from '@/lib/export';
import type { CaseRecord } from '@/lib/types';

const vorlage = fs.readFileSync(path.join(__dirname, '../docs/Vorlage_Fall.md'), 'utf8');

describe('Markdown-Import (ohne KI)', () => {
  const p = parseMarkdownCase(vorlage, 'Vorlage_Fall.md');
  it('Titel, Sachverhalt und Gliederung', () => {
    expect(p.title).toBe('Fall 3 – Der verliehene Mercedes');
    expect(p.svSegments).toHaveLength(2);
    expect(p.svSegments[0].zh).toContain('Mercedes C 200 的所有权人');
    expect(p.svSegments[0].hints.map((h) => h.title)).toEqual(['leihen', '注意日期']);
    expect(p.units.map((u) => [u.marker, u.depth])).toEqual([['A.', 0], ['I.', 1], ['II.', 1], ['B.', 0]]);
    expect(p.units[0].heading).toBe('Anspruch der B gegen D auf Herausgabe des Mercedes aus § 985 BGB');
  });
  it('Ebenen: Deutsch, 中文, Lernhinweis, 📎, ⚠️, 🔎', () => {
    const [a, i] = p.units;
    expect(a.de.startsWith('B könnte gegen D')).toBe(true);
    expect(/[一-鿿]/.test(a.de)).toBe(false);
    expect(a.zh).toContain('返还该车的请求权');
    expect(a.lernhinweis).toContain('虚拟式');
    expect(a.skizzeRef).toBe('A. § 985 BGB');
    expect(i.originalNotes).toHaveLength(1);
    expect(i.checks).toEqual([{ text: '§ 932 I 1 BGB', reason: '原解析写的是 § 932 I 2，疑似笔误。' }]);
  });
  it('Merksätze und 点评', () => {
    expect(p.merksaetze).toEqual([{ concept: 'Besitz', sentenceDe: 'Besitz ist die tatsächliche Sachherrschaft über eine Sache, die von einem natürlichen Herrschaftswillen getragen ist.', zh: '占有是对物的事实上的管领力，并以自然的管领意思为支撑。', norms: ['§ 854 I BGB'], kind: 'definition' }]);
    expect(p.kommentar).toContain('§ 932 II BGB');
  });
  it('stabile Abschnitts-IDs bei erneutem Import', () => {
    const again = parseMarkdownCase(vorlage.replace('unmittelbare Besitzerin', 'unmittelbare Besitzerin (geändert)'), 'x.md');
    expect(again.units.map((u) => u.id)).toEqual(p.units.map((u) => u.id));
  });
  it('Rundreise: eigener Export → Import ergibt denselben Inhalt', () => {
    const c: CaseRecord = {
      id: 'c', title: 'Fall X', zusatzIds: [], selfDrafted: false, demo: false, createdAt: 0, updatedAt: 0, favorite: false, loesungKind: 'skizze',
      steps: { sachverhalt: 'done', gutachten: 'done', merksaetze: 'done' }, stepErrors: {}, kommentar: 'Gut gemacht.',
      svSegments: [{ id: 'sv-0', de: 'A verkauft B ein Rad.', zh: 'A 把自行车卖给 B。', hints: [{ title: 'verkaufen', text: '§ 433 BGB' }] }],
      sections: [{ id: 's', index: 0, title: 'A.', skizzeExcerpt: '', status: 'done', attempts: 1, units: [
        { id: 'u1', marker: 'A.', depth: 0, heading: 'Anspruch des B gegen A aus § 433 I 1 BGB', de: 'B könnte … haben.\n\nZweiter Absatz.', zh: '中文', lernhinweis: '虚拟式', source: 'ki-ausformuliert', originalNotes: ['Beachte X'], checks: [{ text: '§ 433', reason: '核对' }], skizzeRef: 'A. § 433' },
        { id: 'u2', marker: 'aa)', depth: 4, heading: 'Einigung', de: 'Eine Einigung liegt vor.', zh: '', lernhinweis: '', source: 'original', originalNotes: [], checks: [], skizzeRef: '' },
      ] }],
    };
    const back = parseMarkdownCase(caseToMarkdown(c), 'Fall X_Gutachten.md');
    expect(back.title).toBe('Fall X');
    expect(back.svSegments[0]).toMatchObject({ de: 'A verkauft B ein Rad.', zh: 'A 把自行车卖给 B。', hints: [{ title: 'verkaufen', text: '§ 433 BGB' }] });
    const [u1, u2] = back.units;
    expect(u1).toMatchObject({ marker: 'A.', depth: 0, de: 'B könnte … haben.\n\nZweiter Absatz.', zh: '中文', lernhinweis: '虚拟式', source: 'ki-ausformuliert', originalNotes: ['Beachte X'], skizzeRef: 'A. § 433' });
    expect(u1.checks).toEqual([{ text: '§ 433', reason: '核对' }]);
    expect(u2).toMatchObject({ marker: 'aa)', depth: 4, heading: 'Einigung', de: 'Eine Einigung liegt vor.' });
    expect(back.kommentar).toBe('Gut gemacht.');
  });
  it('einfaches Markdown ohne Marker und ohne details', () => {
    const r = parseMarkdownCase('## Erster Teil\n\nText eins.\n\n### Unterpunkt\n\nText zwei.', 'Notizen.md');
    expect(r.title).toBe('Notizen');
    expect(r.units.map((u) => [u.heading, u.depth])).toEqual([['Erster Teil', 0], ['Unterpunkt', 1]]);
  });
});
