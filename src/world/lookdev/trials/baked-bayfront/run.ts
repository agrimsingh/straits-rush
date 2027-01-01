// Bayfront Avenue on skyline-glide, from the junction after Marina Meadows up to the launch ramp.
import type * as THREE from 'three';
import { M, Rng, S, Xf, cross, lerp, scaleHex, sub, type G, type V } from '../../stretch/dress/geo';
import type { Bay, Bed, Run, RunContext, Side, Tree, TreeShape } from '../baked-core';
import { PAINT, TAR, greenOf, weather } from './weather';

/** Resurfaced road, ending before the boost strip at s 1724. */
const R0 = 1584, R1 = 1722;
/** Redressed barriers. The bend before and the ramp after keep their own. */
const D0 = 1626, D1 = 1722;
/** Kerbed verge at the corridor edge. */
const K0 = 1626, K1 = 1722;
const KERB = 0.24;
const PAINT0 = 1616, ARROW = 1664;

const BAYS: Bay[] = [
  { s0: 1626, s1: 1646, side: 1, rows: 4 },
  { s0: 1626, s1: 1654, side: -1, rows: 4 },
  { s0: 1680, s1: 1696, side: -1, rows: 4 },
  { s0: 1690, s1: 1722, side: 1, rows: 3, barrier: 'rail' },
];
/** Onlookers the route has between D0 and D1, with some to spare. */
const FANS = 380;
/** Planted stretches between the bays. */
const GAPS = ([1, -1] as Side[]).flatMap((side) => {
  const out: [number, number, Side][] = []; let a = K0;
  for (const b of BAYS) if (b.side === side) { if (b.s0 > a) out.push([a, b.s0, side]); a = b.s1; }
  if (K1 > a) out.push([a, K1, side]);
  return out;
});

/** Muted dark red of the beds here, and a duller green between the drifts. */
const RED: V = [1.85, 0.47, 0.98], WINE: V = [1.6, 0.55, 0.95], GREEN: V = [0.92, 0.95, 0.85];

const HOPEA: TreeShape = { form: ['street', 'oval', 'round', 'spread'], height: [13, 16.5], width: [10, 12.5], clear: [4.8, 6], lean: [1.6, 2.4], density: 1 };

/** Rows of Hopea: [s0, s1, side, metres outside the corridor]. */
const ROWS: [number, number, Side, number][] = [[1626, 1690, 1, 3], [1698, 1786, 1, 6.5], [1636, 1786, -1, 4.5]];
/** The right row stands back and stays lower, so the view down the road to Marina Bay Sands stays open. */
const RIGHT: TreeShape = { form: ['street', 'open', 'oval', 'round'], height: [12, 14], width: [8.5, 10.5], clear: [4.5, 5.8], lean: [0, 0.6] };
/** A looser second row that screens the hoarding on the right. */
const BACK: [number, number, Side, number] = [1644, 1760, -1, 10];
/** Trees inside the bend, whose shade falls across the junction. */
const BEND: [number, Side, number][] = [[1600, 1, 13], [1610, 1, 5], [1619, 1, 4.5], [1624, -1, 9]];

const at = (s: number) => (s - R0).toFixed(2);
/**
 * The lanes of the track's own street, so they run on through both fades: three with the race, two
 * against, and a flat hatched strip where the planted median lies inside the corridor.
 */
const LANES = /* glsl */ `
{
  float bS = s + ${R0.toFixed(1)}, bOn = rIn(s, ${at(PAINT0)}, ${at(R1 + 5)}, fy);
  float bL = min(8.49, hw - 0.26), bW = min(3.12, (bL - 0.28) / 2.63), bA = 3.0 * bW, bX = bL - d;
  bool bOpp = bX > bA + 0.7;
  float bN = bOpp ? 2.0 : 3.0, bU = (bOpp ? bX - bA - 1.4 : bX) / bW;
  float bI = clamp(floor(bU), 0.0, bN - 1.0), bC = (bU - bI - 0.5) * bW;
  float bB = clamp(floor(bU + 0.5), 1.0, bN - 1.0);
  float bP = rL((bU - bB) * bW, 0.065, fx) * rDash(bS, 9.0, 3.0, fy);
  ${TAR}
  if (!bOpp && bI < 0.5 && abs(s - ${at(ARROW)}) < 3.2) bP = max(bP, rArrow(vec2(bC, s - ${at(ARROW)}), 1.0, -1.0, max(fx, fy * 0.5)));
  float bM = bX - bA, bE = min(bM, 1.4 - bM);
  float bH = bE > 0.0 ? rL((fract((bS + bM) / 6.0) - 0.5) * 6.0 * 0.707, 0.1, fw * 0.7) : 0.0;
  W = max(W, max(bP, max(rL(bE - 0.08, 0.07, fx), bH * 0.8)) * bOn);
  ${PAINT}
}`;

function quad(g: G, a: V, b: V, c: V, d: V, toward: V, ao = 0.85) {
  const n = cross(sub(b, a), sub(d, a));
  if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] >= 0) g.quadW(a, b, c, d, ao, ao); else g.quadW(b, a, d, c, ao, ao);
}

function extra(c: RunContext) {
  const R = c.route, r = new Rng(1607);
  const gp = (s: number, side: number, e: number, h = 0): V => { const p = R.out(s, side, e); p[1] = c.ground(p[0], p[2], 4) + h; return p; };
  const kerbed = (s: number) => s >= K0 && s <= K1;
  const foot = (s: number, side: number, e: number, h = 0): V => {
    const p = gp(s, side, e, h);
    if (kerbed(s) && e < 8) p[1] = Math.max(p[1], R.out(s, side, e, KERB - 0.03 + h)[1]);
    return p;
  };
  const free = (p: V, rad: number) => !c.busy(p[0], p[2], rad);
  /** Metres outside the corridor where the city's carriageway ends. */
  const cityKerb = (s: number, side: number) => { for (let e = 3; e < 12; e += 0.5) if (free(gp(s, side, e), 0.2)) return e; return -1; };

  // ---- Trees.
  const v = new Rng(77);
  const tree = (s: number, side: Side, e: number, more: Partial<Tree> = {}) => c.tree({ ...HOPEA, s, side, pos: foot(s, side, e, -0.05), force: true, tint: greenOf(v), density: v.r(0.85, 1.05), ...more });
  for (const [s, side, e] of BEND) tree(s, side, e, side > 0 ? { lean: 3.5 } : RIGHT);
  for (const [a, b, side, e0] of ROWS) for (let q = a, s = a; q <= b; q += 12, s = q + r.r(-0.8, 0.8)) {
    if (kerbed(s)) {
      const bay = c.inBay(s, side, 1.5);
      if (side < 0) tree(s, side, bay ? 6 : e0, RIGHT);
      else tree(s, side, bay ? Math.max(6, e0) : e0, bay ? { lean: s > 1690 ? 3 : 3.8 } : { lean: [2.4, 3] });
    } else {
      // Beside the ramp the rows stand on the city's verge.
      const k = cityKerb(s, side);
      if (k > 0) tree(s, side, Math.max(e0, k + 1.6), side < 0 ? RIGHT : { lean: 1.2, height: [12.5, 14], clear: [5.5, 6.5] });
    }
  }
  for (let s = BACK[0]; s <= BACK[1]; s += r.r(9, 12)) c.tree({ ...HOPEA, tint: greenOf(v), s, side: BACK[2], pos: gp(s, BACK[2], BACK[3] + r.r(0, 1.5), -0.05), height: [9, 12], width: [7, 9], clear: [2.5, 3.5], lean: 0.5 });

  // ---- Low drifts of shrubs with mulch between them.
  const drifts = (a: number, b: number, side: Side, e: number) => {
    for (let row = 0; row < 3; row++) for (let s = a + r.r(0.2, 1); s < b - 1.5;) {
      const L = Math.min(r.r(2, 5), b - 0.2 - s), o = e + 0.45 + row * 1.05 + r.r(-0.1, 0.1), w = r.r(0.85, 1.1);
      const red = Math.sin(s * 0.21 + side * 2 + row) + r.r(-0.5, 0.5) > -0.5;
      const edge = (q: number) => [s, s + L / 2, s + L].map((u) => foot(u, side, q, -0.03));
      const bed: Bed = { s0: s, kind: 'shrubs', spacing: 0.85, height: r.r(0.4, 0.55) + row * 0.07, tint: red ? (r.p(0.6) ? RED : WINE) : GREEN, inner: edge(o), outer: edge(o + w) };
      c.bed(bed);
      s += L + r.r(0.4, 1.2);
    }
  };
  // ---- An open steel guard rail keeps the edge readable and the beds in view.
  for (const [a, b, side] of GAPS) {
    drifts(a, b, side, 0.5);
    const n = Math.round((b - a) / 3), L = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const u = a + i * L, p = R.out(u, side, 0.25), q = R.out(u + L, side, 0.25), m = lerp(p, q, 0.5), o = R.out(u + L / 2, side, -1), h = L / 2;
      const g = c.pen(u, 'barrier', Xf.facing(m, o[0] - m[0], o[2] - m[2]));
      g.metal(scaleHex(0x8e9296, r.r(0.9, 1.03)), 0.5);
      g.bar([h, 0, -0.12], [h, 0.95, -0.12], 0.12);
      g.bar([-h, 0.72, 0], [h, 0.72, 0], 0.06, 0.3);
      g.bar([-h, 0.95, -0.12], [h, 0.95, -0.12], 0.06);
      if (i % 4 === 1) g.img(c.site.img('board', i + (side > 0 ? 0 : 2)), 0.1, S.atlas, 0xc0c0c0).panel(-h + 0.15, 0.42, h - 0.15, 1.02, 0.05);
    }
  }
  for (const side of [1, -1] as Side[]) {
    // Beside the ramp: mulch beds on the city's verge.
    for (let s = K1 + 2; s < 1784; s += 12) {
      const k = Math.max(cityKerb(s, side), cityKerb(s + 12, side));
      if (k < 0) continue;
      const g = c.pen(s, 'ground'); g.m(M.soil, 0x4e4032);
      for (let u = s; u < s + 12; u += 3) quad(g, gp(u, side, k + 0.2, 0.05), gp(u + 3, side, k + 0.2, 0.05), gp(u + 3, side, k + 3.8, 0.05), gp(u, side, k + 3.8, 0.05), [0, 1, 0]);
      drifts(s, s + 12, side, k);
    }
  }

  // A taller row of shrubs screens the bare lot behind the right verge.
  for (const [a, b, side] of GAPS) if (side < 0) c.bed({ s0: a, s1: b, side, kind: 'shrubs', spacing: 1.3, height: 1.2, offset: 4.4, depth: 1.4, tint: GREEN, force: true });

  // ---- Fill the bays up to the number of onlookers they replace.
  const poses = ['cheer', 'clap', 'watch', 'photo', 'cheer'];
  for (let pass = 0; pass < 5 && c.fans.length < FANS; pass++) for (const b of BAYS) for (let s = b.s0 + 0.7 + pass * 0.4; s < b.s1 - 0.5 && c.fans.length < FANS; s += r.r(1.2, 2) * (b.s0 < 1630 ? 0.7 : 1.6)) {
    const e = 1.7 + ((pass + Math.floor(s)) % 4) * 0.8, f = R.face(s, b.side, e), p = foot(s, b.side, e);
    c.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading((b.side > 0 ? -0.3 : 0.3) + r.r(-0.3, 0.3)), pose: r.pick(poses) });
  }
}

/** Enlarges the leaf clusters that cast shade, so each crown throws one connected shadow. */
async function built(c: RunContext, root: THREE.Group) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.name !== 'foliage-caster') return;
    const mat = m.material as THREE.MeshBasicMaterial;
    if (!mat.alphaTest) return;
    mat.alphaTest = 0.4;
    const buf = (m.geometry.attributes.position as THREE.InterleavedBufferAttribute).data, A = buf.array as Float32Array, n = buf.stride;
    for (let i = 0; i + 4 * n <= A.length; i += 4 * n) for (let k = 0; k < 3; k++) {
      const mid = (A[i + k]! + A[i + 2 * n + k]!) / 2;
      for (let v = 0; v < 4; v++) A[i + v * n + k] = mid + (A[i + v * n + k]! - mid) * 1.2;
    }
    m.geometry.computeBoundingSphere();
  });
  await weather(c, root);
}

const run: Run = {
  id: 'bayfront', track: 'skyline-glide', s0: 1580, s1: 1800, seed: 7,
  kerbs: [{ s0: K0, s1: K1, side: 'both', style: 'bw', height: KERB, verge: 4.6, ground: 'soil', depth: 8, back: 'grass' }],
  road: {
    s0: R0, s1: R1, fade: [14, 12], wear: 1, sun: 2.0, fill: 1.7,
    lanes: [{ s0: PAINT0, s1: R1 + 5, lanes: 3, marginL: 0.4, marginR: 7.9, divider: 'none', edgeL: 'double-yellow', edgeR: 'white' }],
    markings: [{ kind: 'crossing', s: 1611.5, depth: 3.5 }, { kind: 'rubber', s0: R0 - 10, s1: 1625, d: 2 }, { kind: 'rubber', s0: R0 - 10, s1: 1615, d: -3, width: 1.8 }],
    glsl: LANES,
  },
  crowds: { own: [{ s0: 1624, s1: 1746 }], bays: BAYS },
  dressing: {
    span: { s0: D0, s1: D1 }, reach: 6,
    barriers: [],
    signs: [],
    lamps: ([[1656, 1], [1706, -1]] as const).map(([s, side]) => ({ s, side })),
  },
  clear: {
    trees: [{ s0: 1622, s1: 1790, side: 1, reach: 13 }, { s0: 1622, s1: 1790, side: -1, reach: 9 }, { s0: 1596, s1: 1622, side: 1, reach: 14 }],
    understory: [{ s0: K0, s1: K1, reach: 8 }, { s0: K1, s1: 1784, reach: 12 }],
  },
  cuts: [{ s0: K0, s1: K1, reach: 6, layers: ['decal'] }],
  extra,
  built,
};
export default run;
