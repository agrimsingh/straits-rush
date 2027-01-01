// Fits the dense planting around the colonnade: trees on its ground rise behind or above the deck, and
// crowns in front are lifted so the lit walk shows beneath them.
import type { DenseBed, DenseTree } from '../../../vegetation/dense/types';
import { APRON, TOP, WALK, clearsBed, footDist, nearest, plan, treeFate, type Run } from './plan';

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const isPalm = (f: string) => /palm|bamboo/.test(f);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const near = (L: [number, number][], x: number, z: number, r: number) => L.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < r * r);
const inHall = (run: Run, s: number) => run.isHall(Math.floor(clamp(s, 0, run.length - 0.1) / run.bay));

/** A tree whose crown stands over the deck. Broad crowns keep their foot at ground level inside the
 * closed back of the building, where the route's light still reaches them. */
function overDeck(t: DenseTree, run: Run, s: number, d: number): DenseTree {
  const at = clamp(s, 2, run.length - 2), floor = run.y(at), D = run.def.depth;
  if (isPalm(t.form) || t.height < 11) {
    const [x, z] = run.xz(at, clamp(d, 2.5, D - 1.5)), h = clamp(t.height * 0.75, 4, 10);
    return { ...t, pos: [x, floor + TOP - 0.1, z], height: h, crown: t.crown * Math.max(0.8, h / t.height), clear: Math.min(t.clear, h * 0.6) };
  }
  const hall = inHall(run, at), [x, z] = run.xz(at, hall ? D + 0.8 + hash(at, d) * 3 : clamp(d, WALK + 1.2, D + 2));
  const clear = TOP + 0.8 + hash(x, z) * 1.6;
  return { ...t, pos: [x, floor, z], height: Math.max(t.height + 2, clear + 10), clear, lift: clear, crown: t.crown * (hall ? 1.25 : 1.15) };
}

/** Authored palms standing on the colonnade or just before it rise onto the planted deck. */
export function rearrangeStand(pos: [number, number, number], height: number, crown: number, tall: boolean) {
  const [x, , z] = pos, q = nearest(x, z);
  if (!q) return { pos, height };
  if (!tall) return clearsBed(x, z) ? null : { pos, height };
  const { run, s, d } = q, D = run.def.depth;
  // Slender palms keep their place in front; broad, low crowns make way.
  const slender = height > 10.5;
  if (footDist(x, z, APRON + (slender ? 1 : 5), 1.5 + crown * 0.15) > 0) return { pos, height };
  const at = clamp(s, 2, run.length - 2), [nx, nz] = run.xz(at, clamp(d + 5, 3, D - 1.5));
  return { pos: [nx, run.y(at) + TOP - 0.1, nz] as [number, number, number], height: height * (slender ? 0.8 : 0.85) };
}

export function rearrange(trees: DenseTree[], beds: DenseBed[]) {
  const out = new Map<DenseTree, DenseTree | null>(), kept: [number, number][] = [], rest: DenseTree[] = [];
  const fates = trees.map((t) => {
    const palm = isPalm(t.form);
    return treeFate(t.pos[0], t.pos[2], t.crown, palm ? t.form === 'tall-palm' : t.height > 11);
  });
  // The tallest trees in front keep their place.
  const order = trees.map((_, i) => i).filter((i) => fates[i]).sort((a, b) => trees[b].height - trees[a].height);
  for (const i of order) {
    const t = trees[i], [x, , z] = t.pos, palm = isPalm(t.form);
    if (fates[i]!.fate !== 'lift' || near(kept, x, z, palm ? 5 : 9)) { rest.push(t); continue; }
    kept.push([x, z]);
    const clear = Math.max(t.clear, (palm ? 8 : 5.8) + hash(x, z) * 1.2);
    out.set(t, { ...t, clear, lift: clear, height: Math.max(t.height, clear + (palm ? 5 : 10)) });
  }
  const up: [number, number][] = [], small: [number, number][] = [];
  const place = (t: DenseTree, run: Run, s: number, d: number, r: number) => {
    const m = overDeck(t, run, s, d), L = m.lift ? up : small;
    if (near(L, m.pos[0], m.pos[2], r)) return null;
    L.push([m.pos[0], m.pos[2]]);
    return m;
  };
  for (const t of rest) {
    const f = treeFate(t.pos[0], t.pos[2], t.crown, false)!, D = f.run.def.depth, r = isPalm(t.form) || t.height < 11 ? 3 : 4.5;
    const d = f.d < 0 ? WALK + 1.5 + hash(t.pos[0], t.pos[2]) * 3 : f.d;
    out.set(t, place(t, f.run, f.s, d, r) ?? place(t, f.run, f.s + 5, D + 2, r) ?? place(t, f.run, f.s - 5, D + 2, r) ?? place(t, f.run, f.s + 10, D + 2, r));
  }
  // Order is kept, so trees elsewhere keep the look they had.
  const all = trees.flatMap((t) => { const m = out.has(t) ? out.get(t)! : t; return m ? [m] : []; });

  // Close the canopy over stretches the layout left bare.
  let n = 0;
  for (const run of plan()) {
    const [mx, mz] = run.xz(run.length / 2, 0);
    const src = trees.filter((t) => !isPalm(t.form) && t.height > 12 && Math.hypot(t.pos[0] - mx, t.pos[2] - mz) < 160);
    if (!src.length) continue;
    const grown = all.filter((t) => !isPalm(t.form) && t.height > 11).map((t): [number, number] => [t.pos[0], t.pos[2]]);
    for (let s = 4; s < run.length - 2; s += 7) {
      const h = hash(run.length, s), from = src[Math.floor(hash(s, run.length) * src.length)];
      const form = ['spreading-crown', 'rounded-crown', 'dense-crown', 'spreading-crown'][n % 4];
      const t: DenseTree = { ...from, id: `grove1-${n++}`, form, height: 15 + h * 4, crown: 13 + h * 3, seed: 900 + n, heading: h * 6.28 };
      const m = overDeck(t, run, s + h * 2, WALK + 1.5 + hash(s, 3) * 5);
      if (near(grown, m.pos[0], m.pos[2], 7)) continue;
      grown.push([m.pos[0], m.pos[2]]); all.push(m);
    }
  }

  const keptBeds: DenseBed[] = [];
  for (const b of beds) {
    const N = b.inner.length, bad = b.inner.map((p, i) => { const o = b.outer[i]; return clearsBed(p[0], p[2]) || clearsBed(o[0], o[2]) || clearsBed((p[0] + o[0]) / 2, (p[2] + o[2]) / 2); });
    if (!bad.includes(true)) { keptBeds.push(b); continue; }
    for (let i = 0; i < N;) {
      let j = i; while (j < N && bad[j] === bad[i]) j++;
      if (!bad[i] && j - i >= 2) keptBeds.push({ ...b, inner: b.inner.slice(i, j), outer: b.outer.slice(i, j) });
      i = j;
    }
  }
  return { trees: all, beds: keptBeds };
}
