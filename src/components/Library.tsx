'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '@/lib/db';
import { useT } from '@/lib/i18n';
import type { Folder } from '@/lib/types';
import { Empty, PageHeader, StatusChip, fmtDate } from './ui';
import { Icon } from './icons';

/** Ordnerbaum + Liste (für Fälle und Vorlesungen) */
export function Library({ kind }: { kind: 'case' | 'lecture' }) {
  const t = useT();
  const [sel, setSel] = useState<string>('alle');
  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), []) ?? [];
  const items = useLiveQuery(async () => {
    const rows = kind === 'case' ? await db.cases.orderBy('updatedAt').reverse().toArray() : await db.lectures.orderBy('updatedAt').reverse().toArray();
    return rows;
  }, [kind]) ?? [];

  const descendants = (id: string): string[] => [id, ...folders.filter((f) => f.parentId === id).flatMap((f) => descendants(f.id))];
  const filtered = items.filter((i) => sel === 'alle' ? true : sel === 'favoriten' ? i.favorite : sel === 'ohne' ? !i.folderId : descendants(sel).includes(i.folderId || ''));

  async function addFolder(parentId?: string) {
    const name = prompt('Name des Ordners / 文件夹名称');
    if (name?.trim()) await db.folders.add({ id: uid(), name: name.trim(), parentId, order: folders.length });
  }
  async function renameFolder(f: Folder) {
    const name = prompt('Neuer Name / 新名称', f.name);
    if (name?.trim()) await db.folders.update(f.id, { name: name.trim() });
  }
  async function deleteFolder(f: Folder) {
    if (!confirm(`Ordner „${f.name}“ löschen? Inhalte bleiben erhalten (ohne Ordner).`)) return;
    const ids = descendants(f.id);
    await db.transaction('rw', db.folders, db.cases, db.lectures, async () => {
      await db.folders.bulkDelete(ids);
      await db.cases.where('folderId').anyOf(ids).modify({ folderId: undefined });
      await db.lectures.where('folderId').anyOf(ids).modify({ folderId: undefined });
    });
    setSel('alle');
  }
  async function moveFolder(f: Folder, dir: -1 | 1) {
    const siblings = folders.filter((x) => x.parentId === f.parentId);
    const i = siblings.findIndex((x) => x.id === f.id);
    const other = siblings[i + dir];
    if (!other) return;
    await db.folders.update(f.id, { order: other.order });
    await db.folders.update(other.id, { order: f.order });
  }
  async function reparent(f: Folder) {
    const opts = folders.filter((x) => !descendants(f.id).includes(x.id));
    const name = prompt(`Übergeordneter Ordner für „${f.name}“ (leer = oberste Ebene):\n${opts.map((o) => o.name).join(', ')}`, '');
    if (name === null) return;
    const parent = opts.find((o) => o.name === name.trim());
    await db.folders.update(f.id, { parentId: parent?.id });
  }

  const tree = (parentId?: string, depth = 0): React.ReactNode =>
    folders.filter((f) => f.parentId === parentId).map((f) => (
      <div key={f.id}>
        <div className={`group flex items-center rounded-md pr-1 ${sel === f.id ? 'bg-panel font-medium' : 'hover:bg-panel/60'}`} style={{ paddingLeft: 8 + depth * 14 }}>
          <button className="flex flex-1 items-center gap-2 truncate py-1.5 text-left text-sm" onClick={() => setSel(f.id)}>
            <Icon name="folder" size={15} className="text-muted" />{f.name}
            <span className="text-[11px] text-muted">{items.filter((i) => descendants(f.id).includes(i.folderId || '')).length || ''}</span>
          </button>
          <details className="relative" data-menu>
            <summary className="btn-ghost list-none px-1 opacity-60 group-hover:opacity-100">⋯</summary>
            <div className="absolute right-0 z-10 mt-1 w-44 rounded-md border border-line bg-paper p-1 text-sm shadow-lg" onClick={(e) => { (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}>
              {[['Unterordner', () => addFolder(f.id)], [t.umbenennen, () => renameFolder(f)], ['Nach oben', () => moveFolder(f, -1)], ['Nach unten', () => moveFolder(f, 1)], ['Verschieben …', () => reparent(f)], [t.loeschen, () => deleteFolder(f)]].map(([l, fn]) => (
                <button key={l as string} className="block w-full rounded px-2 py-1.5 text-left hover:bg-panel" onClick={fn as () => void}>{l as string}</button>
              ))}
            </div>
          </details>
        </div>
        {tree(f.id, depth + 1)}
      </div>
    ));

  return (
    <div className="pb-16">
      <PageHeader title={kind === 'case' ? t.faelle : t.vorlesungen}
        actions={<Link href={kind === 'case' ? '/upload' : '/upload?modus=folien'} className="btn btn-primary"><Icon name="plus" size={16} />{t.hochladen}</Link>} />
      <div className="flex flex-col gap-6 px-6 md:flex-row lg:px-10">
        <div className="w-full shrink-0 md:w-56">
          {[['alle', t.alle], ['favoriten', `★ ${t.favorit}`], ['ohne', 'Ohne Ordner']].map(([k, l]) => (
            <button key={k} onClick={() => setSel(k)} className={`block w-full rounded-md px-2 py-1.5 text-left text-sm ${sel === k ? 'bg-panel font-medium' : 'hover:bg-panel/60'}`}>{l}</button>
          ))}
          <div className="my-2 border-t border-line" />
          {tree()}
          <button className="btn-ghost mt-2" onClick={() => addFolder()}><Icon name="plus" size={14} />{t.ordner}</button>
        </div>
        <div className="min-w-0 flex-1">
          {!filtered.length && <Empty>{t.keineDaten}</Empty>}
          {filtered.map((it) => (
            <div key={it.id} className="flex items-center gap-3 border-b border-line/70 py-2.5">
              <button aria-label="Favorit" onClick={() => (kind === 'case' ? db.cases : db.lectures).update(it.id, { favorite: !it.favorite })} className={it.favorite ? 'text-warn' : 'text-line hover:text-muted'}>
                <Icon name="star" size={16} filled={it.favorite} />
              </button>
              <Link href={`/${kind === 'case' ? 'fall' : 'vorlesung'}?id=${it.id}`} className="min-w-0 flex-1">
                <div className="truncate text-[15px]">{it.title}{it.demo && <span className="chip ml-2 bg-warn/12 text-warn">Demo</span>}</div>
                <div className="truncate text-xs text-muted">{fmtDate(it.updatedAt)} · {folders.find((f) => f.id === it.folderId)?.name ?? 'ohne Ordner'}</div>
              </Link>
              <div className="hidden gap-1 sm:flex">
                {Object.entries(it.steps).filter(([, s]) => s === 'running' || s === 'error' || s === 'pending').slice(0, 1).map(([k, s]) => <StatusChip key={k} status={s} label={k} />)}
              </div>
              <select aria-label="Ordner" className="input w-36 py-1 text-xs" value={it.folderId ?? ''} onChange={(e) => (kind === 'case' ? db.cases : db.lectures).update(it.id, { folderId: e.target.value || undefined })}>
                <option value="">(kein Ordner)</option>
                {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <button className="btn-ghost" aria-label={t.umbenennen} onClick={async () => { const n = prompt(t.umbenennen, it.title); if (n?.trim()) await (kind === 'case' ? db.cases : db.lectures).update(it.id, { title: n.trim() }); }}><Icon name="edit" size={15} /></button>
              <button className="btn-ghost" aria-label={t.loeschen} onClick={async () => { if (confirm(`„${it.title}“ löschen?`)) await (kind === 'case' ? db.cases : db.lectures).delete(it.id); }}><Icon name="trash" size={15} /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
