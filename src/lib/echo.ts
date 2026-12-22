/**
 * Heard text that is Ultron's own recent words coming back through a mic.
 * Ported directly from codeWithNitish01/OpenUltron frontend/src/lib/echo.ts.
 */
const WORD_RE = /[\p{L}\p{M}\p{N}']+/gu;

export function isPastEcho(heard: string, said: string[]): boolean {
  const words = (s: string) => s.toLowerCase().match(WORD_RE) ?? [];
  const h = words(heard);
  const p = words(said.join(' '));
  if (h.length < 4) return false;
  const same = (a: string, b: string) => a === b || (a.length >= 4 && b.startsWith(a.slice(0, 4)));
  const cut = new Array<boolean>(h.length).fill(false);
  for (let i = 0; i < h.length; i++) {
    for (let j = 0; j < p.length; j++) {
      let k = 0;
      while (i + k < h.length && j + k < p.length && same(h[i + k], p[j + k])) k++;
      if (k >= 3) for (let n = i; n < i + k; n++) cut[n] = true;
    }
  }
  return cut.filter(Boolean).length >= 0.7 * h.length;
}

/**
 * You talking over Ultron (so it should stop): 3+ real words, under 30% of them
 * words it is saying now. Fewer words, or its own voice misheard, keep it talking.
 */
export function isBargeIn(heard: string, speaking: string): boolean {
  const said = speaking.toLowerCase().match(WORD_RE) ?? [];
  const long = (heard.toLowerCase().match(WORD_RE) ?? []).filter((w) => w.length > 3);
  const mine = long.filter((w) => said.some((r) => r === w || r.startsWith(w.slice(0, 4))));
  return long.length >= 3 && mine.length < 0.3 * long.length;
}

/**
 * A reply of 1-2 words ("yes", "stop", "cancel it") is too short to judge voice ID.
 */
export function tooShortToJudge(heard: string): boolean {
  return (heard.match(/[\p{L}\p{N}']+/gu) ?? []).length <= 2;
}
