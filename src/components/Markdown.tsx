// Minimaler, sicherer Markdown-Renderer (kein HTML aus KI-Antworten wird ausgeführt)
import { Fragment } from 'react';

function inline(text: string, key = 0): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={`${key}-${i++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={`${key}-${i++}`}>{t.slice(1, -1)}</code>);
    else out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = (text || '').split('\n');
  let i = 0, k = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) {
      const buf: string[] = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
      i++; blocks.push(<pre key={k++}>{buf.join('\n')}</pre>); continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) { const H = (`h${Math.min(3, h[1].length + 1)}`) as 'h2'; blocks.push(<H key={k++}>{inline(h[2], k)}</H>); i++; continue; }
    if (/^\s*[-*•]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ''));
      blocks.push(<ul key={k++}>{items.map((it, j) => <li key={j}>{inline(it, j)}</li>)}</ul>); continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      blocks.push(<ol key={k++}>{items.map((it, j) => <li key={j}>{inline(it, j)}</li>)}</ol>); continue;
    }
    if (l.startsWith('>')) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) buf.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push(<blockquote key={k++}>{inline(buf.join(' '), k)}</blockquote>); continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|\s*[-*•]\s|\s*\d+[.)]\s)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push(<p key={k++}>{buf.map((b, j) => <Fragment key={j}>{j > 0 && <br />}{inline(b, j)}</Fragment>)}</p>);
  }
  return <div className={`md ${className}`}>{blocks}</div>;
}

/** Kein Zeilenumbruch zwischen § und Zahl bzw. „S.“ und Zahl */
export const nbsp = (t: string) => t.replace(/(§§?|Art\.|S\.|Abs\.|Nr\.)\s(?=\d)/g, '$1\u00A0').replace(/(\d+[a-z]?)\s(?=[IVX]+\b|BGB|ZPO|StGB|GG|HGB)/g, '$1\u00A0');

export function Paragraphs({ text, className = '', posId }: { text: string; className?: string; posId?: string }) {
  return <div className={className}>{(text || '').split(/\n\s*\n/).map((p, i) => <p key={i} data-pos={posId ? `${posId}:${i}` : undefined}>{nbsp(p)}</p>)}</div>;
}
