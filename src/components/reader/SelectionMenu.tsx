'use client';
import { useEffect, useState } from 'react';

export interface SelectionInfo { text: string; anchorId: string; context: string; rect: DOMRect }

export const SELECTION_ACTIONS = [
  { key: 'erklaeren', label: '中文解释' },
  { key: 'vereinfachen', label: '简化德语' },
  { key: 'logik', label: '法律逻辑' },
  { key: 'grammatik', label: '语法' },
  { key: 'subsumtion', label: '展开 Subsumtion' },
  { key: 'merksatz', label: '加入背诵库' },
  { key: 'notiz', label: '批注' },
  { key: 'faelle', label: '相关案例' },
] as const;
export type SelectionAction = (typeof SELECTION_ACTIONS)[number]['key'];

/** Schwebende Werkzeugleiste für markierten Text innerhalb von containerId */
export function SelectionMenu({ containerId, onAction }: { containerId: string; onAction: (a: SelectionAction, s: SelectionInfo) => void }) {
  const [sel, setSel] = useState<SelectionInfo | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const s = window.getSelection();
        const text = s?.toString().trim() ?? '';
        const container = document.getElementById(containerId);
        if (!s || !text || text.length < 2 || !container || !s.rangeCount) { setSel(null); return; }
        const range = s.getRangeAt(0);
        const node = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
        if (!node || !container.contains(node)) { setSel(null); return; }
        const anchorEl = node.closest<HTMLElement>('[data-anchor]');
        setSel({ text, anchorId: anchorEl?.dataset.anchor ?? '', context: anchorEl?.innerText.slice(0, 4000) ?? text, rect: range.getBoundingClientRect() });
      }, 250);
    };
    document.addEventListener('selectionchange', update);
    return () => { document.removeEventListener('selectionchange', update); clearTimeout(timer); };
  }, [containerId]);

  if (!sel) return null;
  const top = Math.max(8, sel.rect.top - 52);
  const left = Math.min(Math.max(8, sel.rect.left + sel.rect.width / 2 - 200), window.innerWidth - 410);
  return (
    <div className="no-print fixed z-50 flex max-w-[400px] flex-wrap gap-0.5 rounded-lg border border-line bg-paper p-1 shadow-xl" style={{ top: sel.rect.top < 70 ? sel.rect.bottom + 8 : top, left }}
      onMouseDown={(e) => e.preventDefault()} data-testid="selection-menu">
      {SELECTION_ACTIONS.map((a) => (
        <button key={a.key} className="rounded px-2 py-1.5 text-[13px] hover:bg-panel" onClick={() => { onAction(a.key, sel); setSel(null); window.getSelection()?.removeAllRanges(); }}>{a.label}</button>
      ))}
    </div>
  );
}
