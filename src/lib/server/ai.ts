import 'server-only';
import fs from 'fs/promises';
import path from 'path';
import Anthropic from '@anthropic-ai/sdk';

export function hasApiKey() {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

export function models() {
  return {
    standard: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    gutachten: process.env.ANTHROPIC_MODEL_GUTACHTEN || process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
  };
}

const PROMPT_DIR = path.join(process.cwd(), 'prompts');

/** Liest Prompt-Dateien bei jedem Aufruf frisch ein, damit Änderungen sofort wirken. */
export async function loadPrompt(name: string): Promise<string> {
  const safe = name.replace(/[^a-z0-9_\-]/gi, '');
  return fs.readFile(path.join(PROMPT_DIR, `${safe}.md`), 'utf8');
}

export async function systemPrompt(task: string) {
  const [g, u, t] = await Promise.all([loadPrompt('_grundregeln'), loadPrompt('_uebersetzungsstil'), loadPrompt(task)]);
  return `${g}\n\n${u}\n\n${t}`;
}

/** Hochgeladener Text wird als Material markiert; schließende Tags im Material werden entschärft. */
export function material(label: string, text: string) {
  const cleaned = text.replace(/<\/?\s*material[^>]*>/gi, '[tag entfernt]');
  return `<material name="${label.replace(/"/g, "'")}">\n${cleaned}\n</material>`;
}

export class AiError extends Error {
  constructor(msg: string, public retryable = true) { super(msg); }
}

let client: Anthropic | null = null;
function getClient() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

export async function callJson<T>(opts: {
  task: string;
  user: string;
  model?: 'standard' | 'gutachten';
  maxTokens?: number;
}): Promise<T> {
  const system = await systemPrompt(opts.task);
  const model = models()[opts.model ?? 'standard'];
  const maxTokens = opts.maxTokens ?? 8000;
  let msg;
  try {
    // Streaming verhindert Timeouts bei langen Ausgaben
    const stream = getClient().messages.stream({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: opts.user }],
    });
    msg = await stream.finalMessage();
  } catch (e: unknown) {
    const err = e as { status?: number; message?: string };
    if (err.status === 401) throw new AiError('API-Key ungültig (401). Bitte ANTHROPIC_API_KEY prüfen.', false);
    if (err.status === 404) throw new AiError(`Modell „${model}“ nicht gefunden. Bitte ANTHROPIC_MODEL prüfen.`, false);
    throw new AiError(`KI-Anfrage fehlgeschlagen: ${err.message ?? String(e)}`);
  }
  const text = msg.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
  if (msg.stop_reason === 'max_tokens') {
    throw new AiError('Antwort wurde wegen Längenbegrenzung abgeschnitten. Bitte Abschnitt erneut versuchen oder GUTACHTEN_MAX_TOKENS erhöhen.');
  }
  return parseJson<T>(text);
}

export function parseJson<T>(text: string): T {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = [fence?.[1], text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)].filter(Boolean) as string[];
  for (const c of candidates) {
    try { return JSON.parse(c) as T; } catch { /* next */ }
  }
  throw new AiError('KI-Antwort war kein gültiges JSON.');
}
