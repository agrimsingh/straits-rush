// Composes whole road legends and symbols from the roads marking atlas as small distance fields.
import { buildAtlas } from '../../../roads/markings/atlas';
import { ATLAS, CHARS, cellOf } from '../../../roads/markings/styles';

/** Distance field size in texels, with a margin of PAD on every side. */
export const FW = 128, FH = 64, PAD = 4, RANGE = 6;
const SS = 2, CW = FW * SS, CH = FH * SS;

let source: Uint8Array | null = null;

const adv = (ch: string) => (ch === ':' ? 0.45 : ch === '-' ? 0.7 : ch === ' ' ? 0.6 : 1);
export const clean = (t: string) => [...t.toUpperCase()].filter((ch) => ch === ' ' || CHARS.includes(ch)).join('').trim();
/** Width in metres of a legend row at the usual letter pitch. */
export const naturalWidth = (t: string) => [...t].reduce((a, ch) => a + adv(ch), 0) * 0.85;

/** One field per key: symbols (`@giveWay`) or legend rows joined by `|`, farthest row first. Positive inside, in field texels. */
export function composeFields(keys: string[]): Float32Array[] {
  const src = (source ??= buildAtlas());
  return keys.map((key) => {
    const data = new Float32Array(CW * CH);
    const blit = (g: string, x0: number, y0: number, w: number, h: number) => {
      const q = cellOf(g);
      if (!q) return;
      const sw = q.w - 2 * q.pad, sh = q.h - 2 * q.pad;
      for (let y = Math.floor(y0); y < Math.ceil(y0 + h); y++) for (let x = Math.floor(x0); x < Math.ceil(x0 + w); x++) {
        const u = (x + 0.5 - x0) / w, v = (y + 0.5 - y0) / h;
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
        const o = y * CW + x;
        data[o] = Math.max(data[o]!, src[(q.y + q.pad + Math.floor(v * sh)) * ATLAS + q.x + q.pad + Math.floor(u * sw)]! / 255);
      }
    };
    const x0 = PAD * SS, y0 = PAD * SS, W = CW - 2 * x0, H = CH - 2 * y0;
    if (key.startsWith('@')) blit(key.slice(1), x0, y0, W, H);
    else {
      const lines = key.split('|'), gap = lines.length > 1 ? H * 0.14 : 0, h = (H - gap * (lines.length - 1)) / lines.length;
      const units = (l: string) => [...l].reduce((a, ch) => a + adv(ch), 0), unit = W / Math.max(...lines.map(units));
      lines.forEach((l, r) => {
        let x = x0 + (W - units(l) * unit) / 2;
        for (const ch of l) {
          const a = adv(ch) * unit;
          if (ch !== ' ') blit(ch, x + a * 0.1, y0 + r * (h + gap), a * 0.8, h);
          x += a;
        }
      });
    }
    const inside = chamfer(data, true), outside = chamfer(data, false), f = new Float32Array(FW * FH);
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      let acc = 0;
      for (let k = 0; k < SS * SS; k++) { const o = (y * SS + (k >> 1)) * CW + x * SS + (k & 1); acc += data[o]! > 0.5 ? inside[o]! - 0.5 : 0.5 - outside[o]!; }
      f[y * FW + x] = Math.max(-RANGE, Math.min(RANGE, acc / (SS * SS * SS)));
    }
    return f;
  });
}

/** Distance from each pixel of one class to the nearest pixel of the other. */
function chamfer(m: Float32Array, cls: boolean) {
  const d = new Float32Array(m.length), D = Math.SQRT2;
  for (let i = 0; i < m.length; i++) d[i] = (m[i]! > 0.5) === cls ? 1e3 : 0;
  const relax = (i: number, j: number, c: number) => { if (d[j]! + c < d[i]!) d[i] = d[j]! + c; };
  for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) { const i = y * CW + x; if (d[i]) { relax(i, i - 1, 1); relax(i, i - CW, 1); relax(i, i - CW - 1, D); relax(i, i - CW + 1, D); } }
  for (let y = CH - 2; y > 0; y--) for (let x = CW - 2; x > 0; x--) { const i = y * CW + x; if (d[i]) { relax(i, i + 1, 1); relax(i, i + CW, 1); relax(i, i + CW + 1, D); relax(i, i + CW - 1, D); } }
  return d;
}
