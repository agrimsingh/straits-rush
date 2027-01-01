// Cleans raw terrain samples along a path: bridges water and pits, removes kerb-sized noise.
import { blur, lerp, mod } from './math';

/** Height of a road deck near a point, or null. (dx, dz) is the direction of travel, yHint the expected height. */
export type DeckHeightFn = (x: number, z: number, yHint: number, dx: number, dz: number) => number | null | undefined;

export interface TerrainSource {
  ground: (x: number, z: number) => number;
  deck?: DeckHeightFn;
  water?: (x: number, z: number) => boolean;
  waterY: number;
  /** Street level the track was authored against. */
  streetY: number;
}

export interface TerrainProfile {
  /** Ground along the path. */
  ground: Float64Array;
  /** Raised road deck along the path, equal to `ground` elsewhere. Absent without a deck query. */
  deck?: Float64Array;
}

/** Clean ground (and deck) profiles for samples along a path. `useDeck` enables the deck query per sample. */
export function terrainProfile(src: TerrainSource, x: ArrayLike<number>, z: ArrayLike<number>, sp: number, closed: boolean, useDeck: (i: number) => boolean): TerrainProfile {
  const n = x.length;
  const at = (i: number) => (closed ? mod(i, n) : i < 0 ? 0 : i >= n ? n - 1 : i);
  const raw = new Float64Array(n);
  const bad = new Uint8Array(n);
  const wet = lowWaterLimit(src.waterY, src.streetY);
  for (let i = 0; i < n; i++) {
    raw[i] = src.ground(x[i], z[i]);
    if (!Number.isFinite(raw[i]) || raw[i] < wet || src.water?.(x[i], z[i])) bad[i] = 1;
  }
  // Short, deep pits with higher ground on both sides.
  const reach = Math.ceil(60 / sp);
  for (let i = 0; i < n; i++) {
    if (bad[i]) continue;
    let a = -Infinity, b = -Infinity;
    for (let k = 2; k <= reach; k += 3) { const p = raw[at(i - k)], q = raw[at(i + k)]; if (p > a) a = p; if (q > b) b = q; }
    if (Math.min(a, b) - raw[i] > 4) bad[i] = 2;
  }
  const out = raw.slice();
  if (bad.some((v) => v)) {
    // Riverbeds in coarse grids have sloping banks; start the span from the top of the bank.
    const bank = Math.ceil(20 / sp), mask = bad.slice();
    for (let i = 0; i < n; i++) {
      if (!bad[i]) continue;
      for (const dir of [-1, 1]) {
        if (bad[at(i + dir)]) continue;
        for (let k = 1; k <= bank; k++) {
          const j = at(i + dir * k), o = at(i + dir * (k + 2));
          if (bad[j] || !(out[o] - out[j] > 0.4)) break;
          mask[j] = 3;
        }
      }
    }
    bad.set(mask);
    fillGaps(out, bad, closed, src.streetY);
  }
  const ground = denoise(out, sp, closed, at);
  if (!src.deck) return { ground };

  // Follow the carriageway forward so stacked decks don't swap.
  const lift = new Float64Array(n);
  let prev = NaN;
  for (let i = 0; i < n; i++) {
    if (!useDeck(i)) { prev = NaN; continue; }
    const a = at(i - 2), b = at(i + 2);
    const l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
    const hint = Number.isFinite(prev) ? prev : out[i];
    const d = src.deck(x[i], z[i], hint, (x[b] - x[a]) / l, (z[b] - z[a]) / l);
    if (d !== null && d !== undefined && Number.isFinite(d) && Math.abs(d - hint) < (bad[i] || closed && i === 0 ? 12 : 5)) {
      prev = d;
      // Ignore camber and kerb-sized differences.
      if (d - out[i] > 0.3) lift[i] = d - out[i];
    } else prev = NaN;
  }
  if (!lift.some((v) => v > 0)) return { ground };
  // Bridge short holes in the deck data and ramp on and off at no more than 10%.
  const hole = Math.ceil(25 / sp);
  for (let i = 1; i < n; i++) {
    if (lift[i] > 0 || lift[i - 1] <= 0) continue;
    let j = i;
    while (j < n && j - i <= hole && lift[j] <= 0 && useDeck(j)) j++;
    if (j < n && j - i <= hole && lift[j] > 0) for (let k = i; k < j; k++) lift[k] = lerp(lift[i - 1], lift[j], (k - i + 1) / (j - i + 1));
  }
  const drop = 0.1 * sp, passes = closed ? 2 * n : n;
  for (let k = 1; k < passes; k++) { const i = at(k), p = at(k - 1); if (useDeck(i)) lift[i] = Math.max(lift[i], lift[p] - drop); }
  for (let k = passes - 2; k >= 0; k--) { const i = at(k), q = at(k + 1); if (useDeck(i)) lift[i] = Math.max(lift[i], lift[q] - drop); }
  blur(lift, 8 / sp, closed, 1);
  return { ground, deck: ground.map((g, i) => g + (useDeck(i) ? Math.max(0, lift[i]) : 0)) };
}

/** Terrain below this is treated as riverbed, provided street level is clearly above water. */
export const lowWaterLimit = (waterY: number, streetY: number) => (streetY - waterY >= 2 ? waterY + 1 : -Infinity);

function fillGaps(v: Float64Array, bad: Uint8Array, closed: boolean, fallback: number) {
  const n = v.length;
  const good: number[] = [];
  for (let i = 0; i < n; i++) if (!bad[i]) good.push(i);
  if (!good.length) { v.fill(fallback); return; }
  let k = 0;
  for (let i = 0; i < n; i++) {
    while (k < good.length && good[k] < i) k++;
    if (!bad[i]) continue;
    let a = k > 0 ? good[k - 1] : -1, b = k < good.length ? good[k] : -1;
    if (closed) {
      if (a < 0) a = good[good.length - 1] - n;
      if (b < 0) b = good[0] + n;
      v[i] = lerp(v[mod(a, n)], v[mod(b, n)], (i - a) / (b - a));
    } else v[i] = a < 0 ? v[b] : b < 0 ? v[a] : lerp(v[a], v[b], (i - a) / (b - a));
  }
}

/** Running median then a light blur. */
function denoise(v: Float64Array, sp: number, closed: boolean, at: (i: number) => number): Float64Array {
  const n = v.length, r = Math.max(1, Math.round(7.5 / sp));
  const out = new Float64Array(n), w = new Float64Array(2 * r + 1);
  for (let i = 0; i < n; i++) {
    for (let k = -r; k <= r; k++) w[k + r] = v[at(i + k)];
    w.sort();
    out[i] = w[r];
  }
  blur(out, 6 / sp, closed, 1);
  return out;
}
