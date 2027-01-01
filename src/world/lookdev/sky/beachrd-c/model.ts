// Massing and large relief of each tower, fitted to photographs. Heights are metres above ground.
import { area, centroid, obb, pointInPoly, simplify } from '../../../buildings/core/geom';
import { FOOT } from './footprints';
import { Mesh3, S, at, edges, grow, hash, hex, ring, rrect, type Mat, type V2, type V3 } from './mesh';

export const IDS = Object.keys(FOOT);
export const CENTRE: V2 = [520, -1650];

const part = (b: string, id: string) => { const f = FOOT[b].find((q) => q.id === id)!; return { ...f, r: ring(f.p) }; };
const mat = (s: number, c: string | V3, o: Partial<Mat> = {}): Mat => ({ s, c: typeof c === 'string' ? hex(c) : c, ...o });
const solid = (c: string, o: Partial<Mat> = {}) => mat(S.solid, c, o);
const leaf = (k = 0) => mat(S.leaf, k % 3 === 0 ? '#4d6a2c' : k % 3 === 1 ? '#3f5e2a' : '#5a7434', { seed: k });
const garden = mat(S.garden, '#4f6a30');
const roof = mat(S.roof, '#77787a');

const simp = (r: V2[], lod: number, k = 1) => simplify(r, [0.3, 0.9, 2.2][lod] * k) as V2[];
const frame = (r: V2[]) => { const o = obb(r); let u = o.u as V2; if (u[0] < 0) u = [-u[0], -u[1]]; return { c: o.c as V2, u, v: [-u[1], u[0]] as V2, hu: o.hu, hv: o.hv }; };
type Frame = ReturnType<typeof frame>;
const P = (f: Frame, a: number, b: number): V2 => [f.c[0] + f.u[0] * a + f.v[0] * b, f.c[1] + f.u[1] * a + f.v[1] * b];
const box = (f: Frame, a: number, b: number, ha: number, hb: number, r = 0, seg = 0) => rrect(P(f, a, b), f.u, ha, hb, r, seg);

function trees(g: Mesh3, r: V2[], y: number, n: number, lod: number, size = 2.6, avoid?: V2[]) {
  const k = lod === 0 ? n : lod === 1 ? Math.ceil(n / 2) : Math.ceil(n / 5);
  const f = frame(r);
  let made = 0;
  for (let i = 0; i < n * 6 && made < k; i++) {
    const p = P(f, (hash(i, y) * 2 - 1) * f.hu, (hash(y, i + 7) * 2 - 1) * f.hv);
    if (!pointInPoly(p[0], p[1], r) || (avoid && pointInPoly(p[0], p[1], avoid))) continue;
    const s = size * (0.7 + 0.6 * hash(i, 3)) * (lod === 2 ? 1.5 : 1);
    g.blob(p, y - 0.3, s, s * 1.5, leaf(i), lod === 0 ? 7 : 5); made++;
  }
}

// ------------------------------------------------------------------ Shaw Tower
/** Shaw Tower's frame and levels, shared with the shader. `a` runs north-east along the long axis, `b` toward Beach Road. */
export const SHAW = { c: [435.14, -1516.39] as V2, u: [0.64895, -0.76083] as V2, floor: 5, step: 14, ramp: 8, rise: 6.25, low: [37, 97] as V2, high: [113, 188] as V2 };

function shaw(g: Mesh3, lod: number) {
  const id = 'w1419179267';
  const f: Frame = { c: SHAW.c, u: SHAW.u, v: [-SHAW.u[1], SHAW.u[0]], hu: 39, hv: 15 };
  const seg = [5, 3, 2][lod];
  const col = solid('#c9ccd0', { seed: 1 }), soffit = solid('#9a9a98', { ao: 0.6, glow: 0.5, seed: 1 });
  const { step, ramp, rise } = SHAW, A = 39, R = 4;
  const along = (p: V2) => (p[0] - f.c[0]) * f.u[0] + (p[1] - f.c[1]) * f.u[1];
  const lift = (p: V2) => rise * Math.min(1, Math.max(0, (along(p) - (step - ramp)) / ramp));
  const W = (pts: V2[]) => pts.map(([a, b]) => P(f, a, b));
  const arc = (ca: number, cb: number, k: number): V2[] => Array.from({ length: seg + 1 }, (_, i) => {
    const t = ((k + i / seg) * Math.PI) / 2; return [ca + Math.cos(t) * R, cb + Math.sin(t) * R] as V2;
  });

  // Podium: the mapped terraces under a curved, banded skin.
  for (const q of FOOT[id]) {
    if (q.y1 > 30) continue;
    const r = simp(ring(q.p), lod, 1.5);
    if (lod === 2 && area(r) < 150) continue;
    g.prism(r, 0, q.y1, mat(S.podium, '#c9ccd0', { seed: q.y1 }), garden, null, { run: true });
  }
  const deck = box(f, 0, 0, A + 3, 18, 8, seg);
  g.prism(deck, 0, 21, mat(S.podium, '#c9ccd0', { seed: 3 }), garden, null, { run: true, smooth: true });
  if (lod < 2) trees(g, deck, 21, 14, lod, 2.4, box(f, 0, 0, A - 2, 13));

  // One tier: a south-west block, a short ramp where the gap steps up, and a north-east block.
  const tier = (y0: number, y1: number, liftBot: boolean, liftTop: boolean, front0: number, front1: number, back0: number, back1: number, seed: number) => {
    const m = mat(S.shaw, '#1e2c48', { seed });
    const bot = (p: V2) => y0 + (liftBot ? lift(p) : 0), top = (p: V2) => y1 + (liftTop ? lift(p) : 0);
    const s0 = step - ramp;
    const cut = (at0: number) => (p: V2, q: V2) => Math.abs(along(p) - at0) < 0.05 && Math.abs(along(q) - at0) < 0.05;
    g.body(W([[s0, front0], ...arc(-A + R, front0 - R, 1), ...arc(-A + R, back0 + R, 2), [s0, back0]]), bot, top, m, roof, soffit, cut(s0));
    g.body(W([[s0, front0], [step, front0], [step, back0], [s0, back0]]), bot, top, m, roof, soffit, (p, q) => cut(s0)(p, q) || cut(step)(p, q));
    g.body(W([[step, back1], ...arc(A - R, back1 + R, 3), ...arc(A - R, front1 - R, 0), [step, front1]]), bot, top, m, roof, soffit, cut(step));
    if (lod === 0) {
      // Projecting slab edges carry the white bands up close.
      const edge = solid('#c8ced8', { glow: 1.2, seed: 2 }), o = 0.4;
      for (let y = y0 + SHAW.floor; y < y1 - 1; y += SHAW.floor) {
        if (liftBot && y < y0 + rise + 1) continue;
        const strip = (p: V2, q: V2) => {
          const d: V2 = p[0] === q[0] ? [Math.sign(p[0]) * o, 0] : [0, Math.sign(p[1]) * o];
          g.body(W([p, q, [q[0] + d[0], q[1] + d[1]], [p[0] + d[0], p[1] + d[1]]]), () => y - 0.3, () => y + 0.3, edge, edge, edge);
        };
        strip([-A + R, front0], [step, front0]); strip([step, front1], [A - R, front1]);
        strip([-A + R, back0], [step, back0]); strip([step, back1], [A - R, back1]);
        strip([-A, back0 + R], [-A, front0 - R]); strip([A, back1 + R], [A, front1 - R]);
      }
    }
    // Returns where one block stands proud of the other.
    const ret = (b0: number, b1: number) => { if (Math.abs(b1 - b0) > 0.1) g.body(W([[step - 0.3, b0], [step + 0.3, b0], [step + 0.3, b1], [step - 0.3, b1]]), bot, top, m, null, null); };
    ret(front0, front1); ret(back0, back1);
  };
  const [L0, L1] = SHAW.low, [U0, U1] = SHAW.high;
  tier(L0, L1, false, true, 11.6, 11.6, -15.4, -19, 11);
  tier(U0, U1, true, false, 15.3, 11.6, -15.4, -15.4, 23);

  // Plain grey core through both open levels, with a warm-lit slot and white columns at the south-west end.
  const core = mat(S.core, '#a9b2c2', { seed: 1 });
  g.prism(box(f, 8, 0, 24, 9.5), 21, U0 + rise, core, null, null, { ao0: 0.85, ao1: 0.85 });
  const n = lod === 2 ? 3 : 4;
  for (const [y0, y1] of [[21, L0], [L1, U0]]) for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    g.column(P(f, -A + 4 + (i / (n - 1)) * 16, s * 8.5), 1.4, y0, y1, col, [12, 8, 5][lod], { ao0: 0.95, ao1: 0.7, glow0: 0.7, glow1: 0.4 });
  }

  // Nearly flat roof with a low step and grey plant boxes.
  const plant = solid('#7d8796');
  g.prism(box(f, 25, -2, 11, 11), U1, U1 + 7, { ...plant, seed: 3 }, roof);
  g.prism(box(f, -2, -2, 16, 10), U1, U1 + 5, solid('#737c8a'), roof);
  g.prism(box(f, -6, -3, 6, 5), U1 + 5, U1 + 8, plant, roof);
  g.prism(box(f, -24, -2, 6, 8), U1, U1 + 3.5, plant, roof);
  const beacon = mat(S.beacon, '#551111');
  for (const [a, b, y] of [[35, 8, U1 + 7], [16, 8, U1 + 7], [-6, -3, U1 + 8]]) g.prism(box(f, a, b, 0.8, 0.8), y, y + 1.6, beacon);
}

// ------------------------------------------------------------------ Guoco Midtown
function guoco(g: Mesh3, lod: number) {
  const id = 'w725743263', t = part(id, 'r16738438'), pod = part(id, 'w1075250784');
  const r = t.r, f = frame(r);
  const skin = mat(S.guoco, '#5b7189', { seed: 5 });
  const dark = solid('#3a3d40', { ao: 0.5 }), back = mat(S.recess, '#2c2c2e', { seed: 6, ao: 0.4 });
  const B0 = 34, B1 = 50, C0 = 170, C1 = 185, TOP = 192;
  // Dark planted podium, the open colonnade above it.
  g.prism(r, 0, B0, mat(S.green, '#33352f', { seed: 2 }), garden);
  g.prism(pod.r, 0, pod.y1, mat(S.green, '#33352f', { seed: 3 }), garden);
  const inner = grow(r, -7);
  g.walls(inner, B0, B1, back, { ao0: 0.6, ao1: 0.35, glow0: 1.1, glow1: 0.5 });
  g.cap(r, B1, { ...dark, glow: 0.5, seed: 4 }, true);
  g.walls(r, B1, C0, skin, { v0: B1, H: TOP });
  g.cap(r, C0, mat(S.roof, '#4a4a48'));
  g.walls(inner, C0, C1, back, { ao0: 0.6, ao1: 0.4, glow0: 1.6, glow1: 0.8 });
  g.cap(r, C1, { ...dark, glow: 0.8, seed: 4 }, true);
  g.prism(r, C1, TOP, skin, roof, null, { v0: C1, H: TOP });
  for (const e of edges(r)) {
    if (e.len < 20) {
      g.quad(e.a, e.b, B0, B1, skin, 0, e.len, { v0: B0, H: TOP });
      g.quad(e.a, e.b, C0, C1, skin, 0, e.len, { v0: C0, H: TOP });
      continue;
    }
    // Four open bays between piers, at the crown and over the podium.
    const pier = e.len * 0.075, bay = (e.len - pier * 5) / 4;
    for (let i = 0; i < 5; i++) {
      const s0 = i * (pier + bay), s1 = s0 + pier;
      for (const [y0, y1] of [[B0, B1], [C0, C1]]) {
        g.quad(at(e, s0), at(e, s1), y0, y1, skin, s0, e.len, { v0: y0, H: TOP });
        const side = { ...dark, ao: 0.7, glow: y0 === C0 ? 1.8 : 0.6, c: hex('#4a4846'), seed: y0 === C0 ? 5 : 4 };
        if (i > 0) g.quad(at(e, s0, -7), at(e, s0), y0, y1, side, 0, 7, { glow0: side.glow * 1.3, glow1: side.glow * 0.6 });
        if (i < 4) g.quad(at(e, s1), at(e, s1, -7), y0, y1, y0 === C0 ? { ...side, seed: 6 } : side, 0, 7, { glow0: side.glow * 1.3, glow1: side.glow * 0.6 });
      }
    }
    if (lod < 2) {
      // Major fins.
      const fin = solid('#5f6a78', { metal: 0.5 }), step = lod === 0 ? 3.6 : 7.2;
      for (let s = step; s < e.len - 1; s += step) g.slab(e, s - 0.15, s + 0.15, 0, 0.6, B1, C0, fin, 7);
      for (let i = 0; i < 4; i++) {
        const s0 = pier + i * (pier + bay);
        if (lod === 0) for (let k = 1; k < 6; k++) g.slab(e, s0 + (k * bay) / 6 - 0.2, s0 + (k * bay) / 6 + 0.2, -7, 0, C1 - 1.2, C1, dark, 22);
        g.blob(at(e, s0 + bay / 2, -3.5), B0, 2.6, 4, leaf(i), 5);
      }
    }
  }
  g.parapet(r, TOP, TOP + 1.2, 0.8, solid('#59636d'), lod < 2);
  if (lod < 2) g.prism(box(f, 0, 0, 14, 10), TOP, TOP + 3, mat(S.louvre, '#6a6e72'), roof);
}

// ------------------------------------------------------------------ The Gateway
function gateway(g: Mesh3, lod: number, id: string, seed: number) {
  const r = ring(FOOT[id][0].p);
  const skin = mat(S.gate, '#b9bfc3', { seed });
  g.walls(grow(r, -2.5), 0, 8, mat(S.recess, '#4a4c4c', { seed, glow: 0.9, ao: 0.6 }));
  g.cap(r, 8, solid('#8a8c8c', { ao: 0.5, glow: 0.5 }), true);
  g.prism(r, 8, 150, skin, roof, null, { v0: 8, H: 150 });
  if (lod < 2) {
    const band = solid('#c3c8cb', { metal: 0.3 }), o = grow(r, 0.25), fh = 150 / 37;
    for (let y = 8 + fh; lod === 0 && y < 149; y += fh) g.walls(o, y, y + 0.5, band, { run: true });
    for (const e of edges(grow(r, -1.2))) if (e.len > 20) for (let s = 6; s < e.len - 4; s += 10) g.column(at(e, s), 0.8, 0, 8, solid('#9a9c9c'), 6);
  }
  g.parapet(r, 150, 151, 0.5, solid('#b9bfc3'), lod < 2);
}

// ------------------------------------------------------------------ Duo
function duo(g: Mesh3, lod: number) {
  const id = 'w560240322';
  const comb = (seed: number, glow: number) => mat(S.comb, '#a9b0b6', { seed, glow });
  const fins = (seed: number) => mat(S.fins, '#9aa3ab', { seed });
  const soffit = solid('#c8c4bc', { ao: 0.7, glow: 0.8 });
  for (const q of FOOT[id]) {
    const r = simp(ring(q.p), lod, q.y1 > 40 ? 0.6 : 1.5);
    if (q.y1 < 40) {
      g.prism(r, 0, q.y1 + (q.y1 < 5 ? 4 : 0), mat(S.comb, '#6f757a', { seed: 40, glow: 0 }), garden, null, { run: true, v0: 0 });
      continue;
    }
    const west = centroid(r)[0] < 600, E = edges(r), n = E.length;
    const turn = (i: number) => { const a = E[(i + n) % n].d, b = E[(i + 1 + n) % n].d; return a[0] * b[0] + a[1] * b[1]; };
    // Curved runs carry the honeycomb, straight ends the vertical fins.
    const curved = E.map((e, i) => e.len < 16 && (turn(i - 1) > 0.8 || turn(i) > 0.8));
    const pick = (i: number) => (curved[i] ? comb(west ? 31 : 37, west ? 1 : 0) : fins(west ? 32 : 38));
    g.prism(r, q.y0, q.y1, comb(31, 1), q.y1 > 170 ? roof : garden, q.y0 > 0 ? soffit : null, { run: true, smooth: true, v0: q.y0, H: west ? 178.3 : 186, pick });
    if (lod < 2) for (const e of E) if (!curved[e.i] && e.len > 8) {
      const step = lod === 0 ? 1.8 : 3.6;
      for (let s = 1; s < e.len - 0.5; s += step) g.slab(e, s - 0.12, s + 0.12, 0, 0.5, q.y0, q.y1, solid('#aab1b7', { metal: 0.4, seed: 8 }), 7);
    }
    if (lod < 2 && q.y1 < 170) trees(g, grow(r, -2), q.y1, 6, lod, 2.4);
    if (q.y1 > 170) {
      g.parapet(r, q.y1, q.y1 + 1.5, 0.6, solid('#a9b0b6', { glow: 0.6, seed: 7 }), lod < 2);
      const f = frame(r);
      g.prism(box(f, 0, 0, f.hu * 0.4, f.hv * 0.35), q.y1, q.y1 + 4, mat(S.louvre, '#55595d'), roof);
      trees(g, grow(r, -3), q.y1, 8, lod, 2.4);
    }
  }
}

// ------------------------------------------------------------------ Midtown Bay
function midtownBay(g: Mesh3, lod: number) {
  const id = 'w725743854', pod = part(id, 'r16738439'), t = part(id, 'w1075250785');
  const pr = simp(pod.r, lod, 1.2), r = simp(t.r, lod, 0.8);
  g.prism(pr, 0, 25.2, mat(S.podium, '#4a4c4e', { seed: 8 }), garden, null, { run: true });
  trees(g, grow(pr, -3), 25.2, 14, lod, 2.8, grow(r, 2));
  // 33 storeys over a seven-storey podium: about 128 m in street photographs.
  const TOP = 128, M0 = 92, M1 = 98.5;
  const skin = mat(S.bay, '#3e4144', { seed: 51 });
  g.walls(r, 25.2, M0, skin, { run: true, v0: 25.2, H: TOP });
  g.cap(r, M0, garden);
  g.walls(grow(r, -3), M0, M1, mat(S.recess, '#3a3a3a', { seed: 9, ao: 0.5, glow: 0.8 }));
  g.cap(r, M1, solid('#555555', { ao: 0.5, glow: 0.5 }), true);
  g.prism(r, M1, TOP, skin, roof, null, { run: true, v0: M1, H: TOP });
  const f = frame(r);
  for (const e of edges(r)) {
    if (e.len < 8) continue;
    if (lod < 2) {
      for (let s = 2; s < e.len - 1; s += 7) g.slab(e, s - 0.4, s + 0.4, -3, -0.3, M0, M1, solid('#4a4c4e'), 7);
      // Staggered balcony slabs.
      const fh = 3.4, step = lod === 0 ? 1 : 2;
      for (let k = 0; 25.2 + k * fh < TOP - 4; k += step) {
        const y = 25.2 + k * fh; if (y > M0 - 2 && y < M1) continue;
        for (let s = (k % 2) * 3 + 0.5; s + 4 < e.len; s += 7) g.slab(e, s, s + 4, 0, 1.4, y, y + 1.1, solid('#6c7074', { seed: 9 }), 15);
      }
    }
  }
  g.parapet(r, TOP, TOP + 2, 0.6, solid('#3e4144', { glow: 0.5 }), lod < 2);
  g.prism(box(f, 2, 0, f.hu * 0.45, f.hv * 0.5), TOP, TOP + 4, mat(S.louvre, '#4a4c4e'), roof);
}

// ------------------------------------------------------------------ The M and Midtown Modern
function homes(g: Mesh3, lod: number, id: string, modern: boolean, seed: number) {
  const q = FOOT[id][0], r = simp(ring(q.p), lod, modern ? 1.3 : 1.1);
  const skin = modern ? mat(S.modern, '#6e5a4c', { seed }) : mat(S.them, '#8d8a84', { seed });
  const top = q.y1, y0 = q.y0;
  g.prism(r, y0, top, skin, modern ? garden : roof, solid('#6a6660', { ao: 0.5, glow: 0.6 }), { run: true, v0: y0, H: top });
  const f = frame(r);
  g.prism(box(f, 0, 0, f.hu * 0.4, f.hv * 0.4), 0, y0, mat(S.recess, '#55524e', { seed, ao: 0.6, glow: 0.8 }), null);
  if (lod < 2) {
    const trim = modern ? solid('#7a6656', { seed: 10 }) : solid('#b5b1a8');
    for (const e of edges(r)) {
      if (e.len < 6) continue;
      if (modern) for (let s = 0.5; s < e.len - 1; s += lod === 0 ? 3.6 : 7.2) g.slab(e, s, s + 0.8, 0, 0.9, y0, top + 2, trim, 15);
      else for (let y = y0; y < top; y += lod === 0 ? 9.6 : 19.2) g.slab(e, 0, e.len, 0, 0.8, y, y + 0.7, { ...trim, glow: 0.8, seed: 7 }, 25);
      if (!modern && e.len > 10) g.column(at(e, e.len / 2, -2), 0.7, 0, y0, solid('#8a8884'), 6);
    }
  }
  g.parapet(r, top, top + (modern ? 3 : 1.5), 0.6, solid(modern ? '#6e5a4c' : '#8d8a84', { glow: modern ? 0.3 : 0.6, seed: 7 }), lod < 2);
  g.prism(box(f, 0, 0, f.hu * 0.3, f.hv * 0.35), top, top + 4, mat(S.louvre, '#5a5650'), roof);
}

export function buildCluster(lod: number, only?: (id: string) => boolean): Mesh3 {
  const g = new Mesh3(), on = (id: string) => !only || only(id);
  if (on('w1419179267')) shaw(g, lod);
  if (on('w725743263')) guoco(g, lod);
  if (on('w47126588')) gateway(g, lod, 'w47126588', 61);
  if (on('w47126589')) gateway(g, lod, 'w47126589', 67);
  if (on('w560240322')) duo(g, lod);
  if (on('w725743854')) midtownBay(g, lod);
  ['w1135080881', 'w1135080882', 'w1135080880'].forEach((id, i) => on(id) && homes(g, lod, id, false, 70 + i * 3));
  ['w1075250786', 'w1075250787'].forEach((id, i) => on(id) && homes(g, lod, id, true, 80 + i * 3));
  return g;
}
