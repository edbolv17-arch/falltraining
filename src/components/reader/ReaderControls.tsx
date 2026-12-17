'use client';
import { useLayoutEffect, useRef, useEffect, useCallback } from 'react';
import { updateSettings, db } from '@/lib/db';
import { useT } from '@/lib/i18n';
import type { ReadingMode, Settings } from '@/lib/types';

export function ModeSwitch({ mode, onChange, allowVergleich = true }: { mode: ReadingMode; onChange: (m: ReadingMode) => void; allowVergleich?: boolean }) {
  const t = useT();
  const modes: [ReadingMode, string][] = [['deutsch', t.nurDeutsch], ['bilingual', t.bilingual], ['lern', t.lernmodus], ...(allowVergleich ? [['vergleich', t.vergleich] as [ReadingMode, string]] : [])];
  return (
    <div className="seg" role="group" aria-label="Lesemodus">
      {modes.map(([m, l]) => <button key={m} aria-pressed={mode === m} onClick={() => onChange(m)} data-mode={m}>{l}</button>)}
    </div>
  );
}

export function TypographyMenu({ s, align = 'right' }: { s: Settings; align?: 'left' | 'right' }) {
  return (
    <details className="relative" data-menu>
      <summary className="btn list-none" aria-label="Darstellung">Aa</summary>
      <div className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} z-30 mt-1 w-72 space-y-3 rounded-lg border border-line bg-paper p-4 text-sm shadow-xl`}>
        <div className="seg w-full">
          {(['serif', 'sans'] as const).map((f) => <button key={f} className="flex-1" aria-pressed={s.fontFamily === f} onClick={() => updateSettings({ fontFamily: f })}>{f === 'serif' ? 'Serif' : 'Sans'}</button>)}
        </div>
        <label className="block">Schriftgröße {s.fontSize}px<input type="range" min={14} max={28} value={s.fontSize} onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })} className="w-full" /></label>
        <label className="block">Zeilenabstand {s.lineHeight.toFixed(2)}<input type="range" min={1.3} max={2.2} step={0.05} value={s.lineHeight} onChange={(e) => updateSettings({ lineHeight: Number(e.target.value) })} className="w-full" /></label>
        <label className="block">Lesebreite {s.readingWidth}ch<input type="range" min={45} max={110} value={s.readingWidth} onChange={(e) => updateSettings({ readingWidth: Number(e.target.value) })} className="w-full" /></label>
        <div className="seg w-full">
          {(['light', 'dark', 'system'] as const).map((th) => <button key={th} className="flex-1" aria-pressed={s.theme === th} onClick={() => updateSettings({ theme: th })}>{th === 'light' ? 'Hell' : th === 'dark' ? 'Dunkel' : 'System'}</button>)}
        </div>
      </div>
    </details>
  );
}

/**
 * Ermittelt das oberste sichtbare deutsche Textelement ([data-pos]: Überschriften und deutsche Absätze,
 * die in allen Modi identisch sind). So bleibt die Position auch mitten in einem langen Abschnitt erhalten.
 */
function topAnchor(): { id: string; offset: number; anchor: string } | null {
  const scroller = document.getElementById('main-scroll');
  if (!scroller) return null;
  const sTop = scroller.getBoundingClientRect().top;
  const line = sTop + 72;
  let els = scroller.querySelectorAll<HTMLElement>('[data-pos]');
  if (!els.length) els = scroller.querySelectorAll<HTMLElement>('[data-anchor]');
  for (const el of Array.from(els)) {
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > line) {
      const id = el.dataset.pos ?? el.dataset.anchor!;
      const anchor = el.closest<HTMLElement>('[data-anchor]')?.dataset.anchor ?? id;
      return { id, offset: r.top - sTop, anchor };
    }
  }
  return null;
}

export function scrollToAnchor(id: string, offset = 80, flash = false) {
  const scroller = document.getElementById('main-scroll');
  const el = scroller?.querySelector<HTMLElement>(`[data-pos="${CSS.escape(id)}"]`) ?? scroller?.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`);
  if (!scroller || !el) return false;
  scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - offset;
  if (flash) { el.classList.add('mark-flash'); setTimeout(() => el.classList.remove('mark-flash'), 1700); }
  return true;
}

/**
 * Leseposition: wird bei Moduswechsel gehalten (Anker + Versatz) und automatisch gespeichert.
 */
export function useReadingPosition(opts: { targetType: 'case' | 'lecture'; targetId: string; tab: string; deps: unknown[]; ready: boolean }) {
  const anchor = useRef<{ id: string; offset: number; anchor: string } | null>(null);
  const restored = useRef(false);

  // Scroll beobachten → Anker merken, gedrosselt speichern
  useEffect(() => {
    const scroller = document.getElementById('main-scroll');
    if (!scroller) return;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      anchor.current = topAnchor();
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (anchor.current && restored.current)
          db.progress.put({ id: `${opts.targetType}:${opts.targetId}`, targetType: opts.targetType, targetId: opts.targetId, anchorId: anchor.current.anchor, tab: opts.tab, updatedAt: Date.now() });
      }, 800);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => { scroller.removeEventListener('scroll', onScroll); clearTimeout(timer); };
  }, [opts.targetType, opts.targetId, opts.tab]);

  // Vor dem Umschalten Anker festhalten (wird von außen aufgerufen)
  const capture = useCallback(() => { anchor.current = topAnchor(); }, []);

  // Nach dem Umschalten wiederherstellen
  useLayoutEffect(() => {
    if (!restored.current || !anchor.current) return;
    scrollToAnchor(anchor.current.id, anchor.current.offset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, opts.deps);

  // Erstes Öffnen: Hash oder gespeicherte Position
  useEffect(() => {
    if (!opts.ready || restored.current) return;
    restored.current = true;
    const hash = decodeURIComponent(location.hash.slice(1));
    requestAnimationFrame(async () => {
      if (hash && scrollToAnchor(hash, 80, true)) return;
      const p = await db.progress.get(`${opts.targetType}:${opts.targetId}`);
      if (p && (!p.tab || p.tab === opts.tab)) scrollToAnchor(p.anchorId, 80);
    });
  }, [opts.ready, opts.targetId, opts.targetType, opts.tab]);

  return { capture };
}

/** Sichtbarkeit einzelner Übersetzungs-/Erklärungsblöcke (einzeln auf-/zuklappbar) */
export function Collapsible({ id, label, defaultOpen, overrides, setOverride, children, className = '', tone = 'zh' }: {
  id: string; label: React.ReactNode; defaultOpen: boolean; overrides: Record<string, boolean>; setOverride: (id: string, v: boolean) => void;
  children: React.ReactNode; className?: string; tone?: 'zh' | 'meta';
}) {
  const open = overrides[id] ?? defaultOpen;
  return (
    <div className={`no-print-collapsed ${className}`} data-collapsible>
      <button className={`meta flex items-center gap-1 text-muted hover:text-ink ${open ? 'mb-1' : ''}`} style={{ fontSize: '0.72em' }} onClick={() => setOverride(id, !open)} aria-expanded={open}>
        <span className="inline-block w-3 transition-transform" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>›</span>{label}
      </button>
      {open && <div className={tone === 'zh' ? 'zh' : 'meta'}>{children}</div>}
    </div>
  );
}
