export function clozeMask(sentence: string): boolean[] {
  const words = sentence.split(/(\s+)/);
  let n = 0;
  return words.map((w) => {
    const core = w.replace(/[^\p{L}§\d]/gu, '');
    if (!core || /^\s+$/.test(w)) return false;
    const key = core.length >= 7 || /^\p{Lu}/u.test(core) || /^§/.test(core);
    if (!key) return false;
    return n++ % 2 === 0;
  });
}

export function diffWords(target: string, input: string) {
  const a = target.split(/\s+/).filter(Boolean), b = input.split(/\s+/).filter(Boolean);
  const norm = (s: string) => s.toLowerCase().replace(/[.,;:!?„“"()]/g, '');
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    dp[i][j] = norm(a[i]) === norm(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { w: string; t: 'ok' | 'fehlt' | 'falsch' }[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && norm(a[i]) === norm(b[j])) { out.push({ w: a[i], t: 'ok' }); i++; j++; }
    else if (j < b.length && (i >= a.length || dp[i][j + 1] >= dp[i + 1][j])) { out.push({ w: b[j], t: 'falsch' }); j++; }
    else { out.push({ w: a[i], t: 'fehlt' }); i++; }
  }
  const score = a.length ? dp[0][0] / a.length : 0;
  return { out, score };
}
