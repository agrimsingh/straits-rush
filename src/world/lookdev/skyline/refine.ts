// Breaks the nearest distant blocks into stepped masses with lift cores and roof frames.
import { Style, hash } from './layout';
import type { Block, FarRow } from './layout';

/** Rows replaced by authored models in `sky/farside-a`: the National Stadium. */
const REPLACED: [number, number, number][] = [[2376, -2371, 150]];
export const keepRow = ([x, z, w, d]: FarRow) => !REPLACED.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r && Math.max(w, d) > 200);

/** Most extra boxes added; each costs six triangles. */
export const REFINE_EXTRA = 900;

export function refineBlocks(blocks: Block[], extra = REFINE_EXTRA): Block[] {
  const out: Block[] = [];
  let left = extra;
  const push = (b: Block) => { out.push(b); left--; };
  for (const b of blocks) {
    const h = b.y1 - b.y0 - 4;
    // Stock crowns give way to the stepped tops below.
    if (!b.card && left > 3 && b.style <= Style.low && b.y0 > b.near + 40) { left++; continue; }
    if (b.card || left <= 3 || b.style > Style.glass || h < 28) { out.push(b); continue; }
    const along = b.w >= b.d, L = along ? b.w : b.d, S = along ? b.d : b.w;
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    const r1 = hash(b.x + 41, b.z), r2 = hash(b.z + 13, b.x + 5);
    const part = (u: number, v: number, l: number, t: number, y0: number, y1: number, o: Partial<Block> = {}): Block => {
      const lx = along ? u : v, lz = along ? v : u;
      return { ...b, x: b.x + c * lx - s * lz, z: b.z + s * lx + c * lz, w: along ? l : t, d: along ? t : l, y0, y1, ...o };
    };
    const home = b.style <= Style.balcony;
    if (home) {
      if (S > 34 && L > 40) {
        // A deep mapped box usually wraps several wings: keep a podium and raise two towers.
        out.push({ ...b, y1: b.y0 + 4 + Math.min(14, h * 0.25), style: Style.low });
        const n = L > 90 ? 3 : 2, seg = L / n;
        for (let i = 0; i < n; i++) {
          const k = hash(b.x + i * 7, b.z);
          push(part(-L / 2 + seg * (i + 0.5), (i % 2 ? 1 : -1) * S * 0.12, seg * 0.72, Math.min(S * 0.7, 24), b.y0, b.y1 - (i ? 6 * k : 0), { seed: (b.seed + i * 0.37) % 1 }));
        }
        continue;
      }
      if (L > 55) {
        // Long slabs step down at one end.
        const cut = 0.55 + r1 * 0.2, a = L * cut, dir = r2 < 0.5 ? 1 : -1;
        out.push(part(dir * (-L / 2 + a / 2), 0, a, S, b.y0, b.y1));
        push(part(dir * (L / 2 - (L - a) / 2), S * 0.08, L - a, S * 0.9, b.y0, b.y1 - 6 - 9 * r2, { seed: (b.seed + 0.21) % 1 }));
        push(part(dir * (-L / 2 + a / 2), 0, 8, Math.min(S * 0.6, 8), b.y1 - 1, b.y1 + 5, { style: Style.low }));
        continue;
      }
      out.push(b);
      if (h > 45 && r1 < 0.7) {
        // Lift overrun, or an open roof frame on newer estates.
        if (r2 < 0.5) push(part((r1 - 0.35) * L, 0, Math.min(9, L * 0.4), Math.min(8, S * 0.6), b.y1 - 1, b.y1 + 4 + 3 * r1, { style: Style.low }));
        else push(part(0, 0, L * 0.8, S * 0.5, b.y1 - 1, b.y1 + 3.5, { style: Style.ribbon, tint: 0.05 }));
      } else if (h > 45 && S > 14) push(part(L * 0.5, 0, 6, S * 0.45, b.y0, b.y1 + 3, { style: Style.home, tint: 0.05 }));
      continue;
    }
    // Offices: a setback or a plant enclosure.
    if (h > 60 && r1 < 0.45 && S > 18) {
      const k = 0.7 + r2 * 0.15;
      out.push({ ...b, y1: b.y0 + 4 + h * k });
      push(part(L * 0.06, 0, L * 0.78, S * 0.8, b.y0 + 3 + h * k, b.y1 + 4));
    } else {
      out.push(b);
      if (h > 40 && r2 < 0.5) push(part(0, 0, L * 0.5, S * 0.5, b.y1 - 1, b.y1 + 4, { style: Style.low }));
    }
  }
  return out;
}
