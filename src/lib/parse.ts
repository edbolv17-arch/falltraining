'use client';
// Dateiparser (läuft im Browser): PDF (PDF.js, OCR-Fallback), DOCX (mammoth), PPTX (JSZip), Bilder (Tesseract), Text
import type { Page } from './types';

export interface ParseResult {
  pages: Page[];
  ocr: boolean;
  isSlides: boolean;
}

export type ProgressFn = (msg: string) => void;

export async function parseFile(file: File, onProgress?: ProgressFn): Promise<ParseResult> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return parsePdf(file, onProgress);
  if (name.endsWith('.docx')) return parseDocx(file);
  if (name.endsWith('.pptx')) return parsePptx(file);
  if (/\.(png|jpe?g|webp|heic|gif|bmp|tiff?)$/.test(name) || file.type.startsWith('image/')) {
    const text = await ocrImage(file, onProgress);
    return { pages: [{ page: 1, text }], ocr: true, isSlides: false };
  }
  if (/\.(txt|md)$/.test(name) || file.type.startsWith('text/')) {
    const text = await file.text();
    return { pages: splitTextPages(text), ocr: false, isSlides: false };
  }
  if (name.endsWith('.doc') || name.endsWith('.ppt')) throw new Error('Altes Office-Format (.doc/.ppt) – bitte als .docx/.pptx oder PDF speichern.');
  throw new Error('Nicht unterstütztes Dateiformat');
}

function splitTextPages(text: string): Page[] {
  // Formfeed als Seitentrenner respektieren
  return text.split('\f').map((t, i) => ({ page: i + 1, text: t.trim(), headings: mdHeadings(t) }));
}

function mdHeadings(t: string) {
  return Array.from(t.matchAll(/^(#{1,6})\s+(.+)$/gm)).map((m) => ({ level: m[1].length, text: m[2].trim() }));
}

// ---------- PDF ----------
async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  return pdfjs;
}

interface TItem { str: string; transform: number[]; height: number; hasEOL?: boolean; fontName?: string }

/** Baut aus PDF-Textelementen Zeilen und erkennt Absätze anhand vertikaler Abstände. */
export function itemsToText(items: TItem[]): { text: string; headings: { level: number; text: string }[] } {
  const lines: { y: number; x: number; h: number; text: string }[] = [];
  for (const it of items) {
    if (!it.str && !it.hasEOL) continue;
    const y = it.transform[5], x = it.transform[4], h = Math.abs(it.transform[3]) || it.height || 10;
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - y) < h * 0.5) {
      last.text += (last.text.endsWith(' ') || it.str.startsWith(' ') || !last.text ? '' : ' ') + it.str;
      last.h = Math.max(last.h, h);
    } else if (it.str.trim()) lines.push({ y, x, h, text: it.str });
  }
  const heights = lines.map((l) => l.h).sort((a, b) => a - b);
  const body = heights[Math.floor(heights.length / 2)] || 10;
  const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
  const lineGap = gaps[Math.floor((gaps.length - 1) / 2)] || body * 1.2; // unterer Median
  let out = '';
  const headings: { level: number; text: string }[] = [];
  lines.forEach((l, i) => {
    const t = l.text.replace(/\s+/g, ' ').trim();
    if (!t) return;
    if (l.h > body * 1.25 && t.length < 120) headings.push({ level: l.h > body * 1.6 ? 1 : 2, text: t });
    if (i === 0) { out = t; return; }
    const gap = lines[i - 1].y - l.y;
    const newPara = gap > lineGap * 1.45 || gap < 0;
    const prev = out.slice(-1);
    if (newPara) out += '\n\n' + t;
    else if (prev === '-' && /[a-zäöüß]/.test(t[0])) out = out.slice(0, -1) + t; // Silbentrennung
    else out += '\n' + t;
  });
  return { text: out, headings };
}

async function parsePdf(file: File, onProgress?: ProgressFn): Promise<ParseResult> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: Page[] = [];
  let ocr = false;
  for (let p = 1; p <= doc.numPages; p++) {
    onProgress?.(`Seite ${p}/${doc.numPages}`);
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const { text, headings } = itemsToText(content.items as TItem[]);
    if (text.replace(/\s/g, '').length < 25) {
      // gescannte Seite → OCR
      ocr = true;
      onProgress?.(`OCR Seite ${p}/${doc.numPages}`);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width; canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
      const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), 'image/png'));
      pages.push({ page: p, text: await ocrImage(blob, onProgress) });
    } else pages.push({ page: p, text, headings });
  }
  const landscape = await (async () => {
    const first = await doc.getPage(1);
    const v = first.getViewport({ scale: 1 });
    return v.width > v.height * 1.2;
  })();
  return { pages, ocr, isSlides: landscape };
}

// ---------- OCR ----------
let worker: Promise<import('tesseract.js').Worker> | null = null;
async function ocrImage(img: Blob, onProgress?: ProgressFn): Promise<string> {
  const Tesseract = await import('tesseract.js');
  if (!worker) worker = Tesseract.createWorker(['deu', 'eng'], 1, {
    logger: (m: { status: string; progress: number }) => onProgress?.(`OCR: ${m.status} ${Math.round(m.progress * 100)}%`),
  });
  try {
    const w = await worker;
    const { data } = await w.recognize(img);
    return data.text.replace(/-\n(?=[a-zäöüß])/g, '').replace(/\n{2,}/g, '\n\n').trim();
  } catch (e) {
    worker = null;
    throw new Error('OCR fehlgeschlagen (beim ersten Mal wird eine Internetverbindung für die Sprachdaten benötigt): ' + (e as Error).message);
  }
}

// ---------- DOCX ----------
async function parseDocx(file: File): Promise<ParseResult> {
  const mammoth = await import('mammoth');
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const dom = new DOMParser().parseFromString(html, 'text/html');
  const parts: string[] = [];
  const headings: { level: number; text: string }[] = [];
  dom.body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,table').forEach((el) => {
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!t) return;
    if (/^H\d$/.test(el.tagName)) headings.push({ level: Number(el.tagName[1]), text: t });
    if (el.tagName === 'LI' && el.closest('table')) return;
    parts.push(t);
  });
  // DOCX hat keine festen Seiten → logische "Seite" 1
  return { pages: [{ page: 1, text: parts.join('\n\n'), headings }], ocr: false, isSlides: false };
}

// ---------- PPTX ----------
async function parsePptx(file: File): Promise<ParseResult> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)/)![1]) - Number(b.match(/(\d+)/)![1]));
  const pages: Page[] = [];
  for (const [i, s] of slides.entries()) {
    const xml = await zip.file(s)!.async('string');
    const dom = new DOMParser().parseFromString(xml, 'application/xml');
    const paras: string[] = [];
    const headings: { level: number; text: string }[] = [];
    dom.querySelectorAll('sp').forEach((sp) => {
      const isTitle = !!sp.querySelector('ph[type="title"], ph[type="ctrTitle"]');
      sp.querySelectorAll('p').forEach((p) => {
        const t = Array.from(p.querySelectorAll('t')).map((x) => x.textContent).join('').trim();
        if (!t) return;
        const lvl = Number(p.querySelector('pPr')?.getAttribute('lvl') || 0);
        if (isTitle) headings.push({ level: 1, text: t });
        paras.push(isTitle ? t : `${'  '.repeat(lvl)}• ${t}`);
      });
    });
    // Notizen
    const notes = zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`);
    if (notes) {
      const nx = new DOMParser().parseFromString(await notes.async('string'), 'application/xml');
      const nt = Array.from(nx.querySelectorAll('t')).map((x) => x.textContent).join(' ').trim();
      if (nt && !/^\d+$/.test(nt)) paras.push(`Notizen: ${nt}`);
    }
    pages.push({ page: i + 1, text: paras.join('\n'), headings });
  }
  return { pages, ocr: false, isSlides: true };
}

/** Text mit Seitenmarkern für die KI */
export function pagesWithMarkers(pages: Page[]) {
  return pages.map((p) => `[S. ${p.page}]\n${p.text}`).join('\n\n');
}

/** Sachverhalt in Absätze zerlegen (wortgetreu) */
export function sachverhaltParagraphs(pages: Page[]): { de: string; page: number }[] {
  const out: { de: string; page: number }[] = [];
  for (const p of pages) {
    for (const para of p.text.split(/\n\s*\n/)) {
      const de = para.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
      if (de) out.push({ de, page: p.page });
    }
  }
  // Sehr kurze Fragmente (z.B. Seitenzahlen) entfernen, Überschriften behalten
  return out.filter((s) => !/^\d{1,3}$/.test(s.de));
}
