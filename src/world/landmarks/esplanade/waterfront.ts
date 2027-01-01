/** Outdoor theatre with its tensile sails and masts, and the Singtel Waterfront Theatre. */
import { surface, type Surface } from '../_kit/kit';
import { MASTS, STAGE, SWT_D, SWT_L, type P2, type V3, add, at, cross, ellipse, hash, mix, mul, norm, sub, swt, swtR } from './layout';
import { Wall, front } from './front';
import { Mesh } from './mesh';
import { M } from './podium';
import { ceiling, facade, grazed, lit } from './skin';

const T = {
  sail: lit({ color: 0xcfccc5, roughness: 0.7, variation: 0.1, grime: 0, pattern: 'panels', cell: [3, 30], relief: 0.2, scan: 'fabric', scanStrength: 0.6 }, 0xffc878, 0.4, 0.8),
  sailUnder: lit({ color: 0xccc8c0, roughness: 0.72, wet: 0, pattern: 'panels', cell: [3, 30], relief: 0.2 }, 0xffc070, 0.35, 0.7),
  mast: lit({ color: 0xcfccc5, roughness: 0.55, grime: 0.2 }, 0xffd8b0, 0.25, 0.7),
  cable: surface({ color: 0x77797a, roughness: 0.5, metalness: 0.6 }),
  stageFloor: surface({ color: 0x4a423c, pattern: 'planks', glow: { color: 0xa8b8ff, intensity: 0.15 } }),
  seat: surface({ color: 0xb29a88, pattern: 'stone', cell: [1, 0.45] }),
  dark: surface({ color: 0x26282b, roughness: 0.6 }),
  // Waterfront Theatre
  concrete: surface({ color: 0xc2bcae, pattern: 'panels', cell: [2.4, 3], variation: 0.15, relief: 0.3, roughness: 0.8, grime: 0.25, scan: 'concrete', scanStrength: 0.7 }),
  concreteLit: grazed({ color: 0xc8c2b4, pattern: 'panels', cell: [2.6, 3.4], variation: 0.15, relief: 0.3, roughness: 0.8 }, { y: 4.4, reach: 4, every: 4.5, intensity: 0.9, floor: 0.06 }),
  flute: surface({ color: 0xbcb4a4, pattern: 'fins', cell: [0.3, 20], fill: [0.7, 1], color2: 0x8a8478, roughness: 0.6 }),
  flytower: grazed({ color: 0xbcb4a6, pattern: 'panels', cell: [0.8, 6], relief: 0.8, metalness: 0.2, roughness: 0.55 }, { y: 12.1, reach: 3.5, every: 5, intensity: 1.0 }),
  soffit: ceiling({ color: 0x4e4a46, pattern: 'panels', cell: [1.5, 3], metalness: 0.5, roughness: 0.4 }, { every: 3.5, share: 0.6, intensity: 0.8, floor: 0.03 }),
  roof: surface({ color: 0x8c8a86, pattern: 'panels', cell: [1.5, 6], metalness: 0.3, roughness: 0.6 }),
  back: grazed({ color: 0x8a8274, pattern: 'panels', cell: [2.3, 5], roughness: 0.8, variation: 0.2 }, { y: 0.5, reach: 5, every: 9, intensity: 0.8, floor: 0.04 }),
  backFar: facade({ wall: 0x8a8274, bay: [2.3, 1.8], opening: [2, 1.1], y: 0.4, rows: 6, lit: 0.35, group: 4, panes: [1, 1], blinds: 0, glass: 0x5a554c, reflect: 0.2, intensity: 0.8, seed: 41 }),
  steel: surface({ color: 0x8e908f, roughness: 0.45, metalness: 0.6 }),
  shelves: [0xb3a690, 0x9a968c, 0xa88c6c, 0x857c70].map((c) => surface({ color: c, roughness: 0.5, metalness: 0.4, glow: { color: 0xffc88a, intensity: 0.12 } })),
  mesh: surface({ color: 0x55585a, pattern: 'louvres', cell: [3, 0.2], fill: [0.5, 1], metalness: 0.5 }),
  glass: facade({ shop: true, wall: 0x3a3a3a, bay: [2.2, 4.4], opening: [2.1, 4.2], y: 0, rows: 1, lit: 1, group: 4, panes: [1, 1], intensity: 1.1, glass: 0x5d6664, seed: 42 }),
  side: facade({ wall: 0xb8b2a4, bay: [6, 5.4], opening: [5.2, 1.6], y: 0.6, rows: 2, lit: 0.4, open: 0.6, group: 2, panes: [3, 1], blinds: 0.2, glass: 0x4a5254, wash: 0.3, seed: 43 }),
  poster: surface({ color: 0x6a5a48, roughness: 0.4, glow: { color: 0xffd6a0, intensity: 0.7 } }),
};

/** Two-sided membrane from a parametric patch, lit from below by a few floods. */
function membrane(m: Mesh, nu: number, nv: number, f: (u: number, v: number) => V3) {
  const P: V3[][] = [], N: V3[][] = [];
  for (let i = 0; i <= nu; i++) P.push(Array.from({ length: nv + 1 }, (_, j) => f(i / nu, j / nv)));
  for (let i = 0; i <= nu; i++) N.push(P[i].map((_, j) => {
    let n = norm(cross(sub(P[Math.min(nu, i + 1)][j], P[Math.max(0, i - 1)][j]), sub(P[i][Math.min(nv, j + 1)], P[i][Math.max(0, j - 1)])));
    if (n[1] < 0) n = mul(n, -1);
    return n;
  }));
  const light = (p: V3) => {
    let g = 0.08;
    for (const [dx, dz, k] of [[-10, -8, 1], [8, -12, 0.8], [0, 2, 1.1], [16, -14, 0.6]]) g += k * Math.exp(-((p[0] - STAGE.x - dx) ** 2 + (p[2] - STAGE.z - dz) ** 2) / 70);
    return g;
  };
  for (const sg of [1, -1]) {
    m.use(sg > 0 ? T.sail : T.sailUnder);
    const G = P.map((row, i) => row.map((p, j) => m.v(p, mul(N[i][j], sg), sg > 0 ? 1 : 0.8, light(p) * (sg > 0 ? 0.35 : 1), [(i / nu) * 24, (j / nv) * 12])));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const fn = cross(sub(P[i + 1][j + 1], P[i][j]), sub(P[i][j + 1], P[i + 1][j]));
      const a = G[i][j], b = G[i + 1][j], c = G[i + 1][j + 1], d = G[i][j + 1];
      if (fn[1] * sg > 0) { m.idx(a, b, c); m.idx(a, c, d); } else { m.idx(a, c, b); m.idx(a, d, c); }
    }
  }
}

/** Ladder arch: two chords joined by rungs. */
function arch(m: Mesh, f: (u: number) => V3, inner: (u: number) => V3, r = 0.25) {
  const n = [20, 10, 6][m.lod], path = (g: (u: number) => V3) => Array.from({ length: n + 1 }, (_, i) => g(i / n));
  m.k((b) => {
    b.tube(T.mast, path(f), r, { radial: [6, 4, 3][m.lod] });
    if (m.lod < 2) b.tube(T.mast, path(inner), r * 0.8, { radial: [5, 3][m.lod] });
  }, { glow: 0.5 });
  if (m.lod === 0) for (let i = 1; i < n; i++) { m.use(T.mast, 1, 0.5); m.beam(f(i / n), inner(i / n), 0.14, 0.14, { sides: 3 }); }
}

const SP = (dx: number, y: number, dz: number): V3 => [STAGE.x + dx, y, STAGE.z + dz];
const mastAt = (i: number, t: number): V3 => { const M_ = MASTS[i]; return SP(M_.at[0] + M_.lean[0] * t, M_.h * t, M_.at[1] + M_.lean[1] * t); };
/** Radius of the lettered blade along its height. */
const bladeR = (t: number) => (t < 0.14 ? 0.35 + (t / 0.14) * 1.0 : 0.15 + 1.2 * Math.pow(1 - (t - 0.14) / 0.86, 0.55));
/** Mounting points for the lettering on both faces of the blade. */
export const BLADE_SIGNS = [1, -1].map((sg) => ({ p: add(mastAt(0, 0.24), [0, 0, sg * 1.05]), heading: sg > 0 ? Math.PI : 0 }));

/** Catmull-Rom through a list of points. */
function spline(pts: V3[]): (u: number) => V3 {
  const n = pts.length - 1;
  return (u) => {
    const x = Math.min(n - 1e-6, Math.max(0, u * n)), i = Math.floor(x), f = x - i;
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)];
    return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)) as V3;
  };
}

/** One scalloped panel stretched between a back edge and a front edge. */
function panel(back: (u: number) => V3, front: (u: number) => V3, u0: number, u1: number, lift: number, sag: number) {
  return (u: number, v: number): V3 => {
    const t = u0 + (u1 - u0) * u, s = Math.sin(Math.PI * u);
    const vv = v * (1 - 0.16 * s);
    const p = mix(back(t), front(t), vv);
    return [p[0], p[1] + lift * (1 - 0.6 * u) + sag * Math.sin(Math.PI * v) * (0.4 + 0.6 * s), p[2]];
  };
}

export function buildStage(m: Mesh) {
  const lod = m.lod, seg = [40, 20, 10][lod], { x, z, rx, rz } = STAGE;
  // deck and tiered seating around the north side
  m.slab(M.stone, M.paving, ellipse(x, z - 3, rx + 3, rz + 5, seg), -3, 0.35);
  m.slab(M.stone, T.stageFloor, ellipse(x, z + 1, rx - 3, rz - 2.5, seg), 0, 1.2);
  if (lod < 2) {
    const steps = lod ? 3 : 7;
    for (let k = 0; k < steps; k++) {
      const R0 = 1.05 + (k * 0.6) / steps, R1 = 1.05 + ((k + 1) * 0.6) / steps;
      const ring = (sc: number, rev: boolean) => Array.from({ length: seg / 2 + 1 }, (_, i): P2 => {
        const t = Math.PI * (1.12 + 0.76 * ((rev ? seg / 2 - i : i) / (seg / 2)));
        return [x + Math.cos(t) * rx * sc, z - 2 + Math.sin(t) * rz * sc * 0.95];
      });
      m.slab(T.seat, T.seat, [...ring(R1, false), ...ring(R0, true)], 0, 0.5 + (1.8 * (k + 1)) / steps, { foot: 0.75 });
    }
  }

  const nu = [12, 6, 3][lod], nv = [8, 4, 2][lod];
  // Audience sail: three overlapping panels hung from the masts, falling to a ladder arch on the east.
  const back = spline([SP(-21, 14.5, -13), SP(-13, 15.5, -20), SP(-3, 15, -23), SP(8, 13.5, -22.5), SP(17, 10.5, -20), SP(23, 6, -16.5), SP(24.5, 0.5, -13.5)]);
  const front = spline([SP(-19, 12.5, -5), SP(-11, 12.8, -6.5), SP(-2, 12, -6), SP(7, 10.8, -6.5), SP(15, 8.8, -8), SP(20.5, 5.5, -10), SP(23.5, 1, -12.5)]);
  const inner = (u: number) => mix(back(u), front(u), 0.07);
  const cuts = [[0, 0.3, 0.9], [0.26, 0.58, 0.4], [0.54, 0.95, 0]];
  const panels = cuts.map(([a, b, l]) => panel(inner, front, a, b, l, 0.7));
  for (const p of panels) membrane(m, nu, nv, p);
  arch(m, back, inner, 0.28);

  // Stage sail: lower, skewed shell between two arches, tucked under the audience sail.
  const b2 = spline([SP(-16, 0.5, -1), SP(-14, 7, -4), SP(-6, 11, -7.5), SP(4, 11.2, -8), SP(12, 7.5, -6), SP(15, 0.5, -3)]);
  const f2 = spline([SP(-13, 0.5, 5), SP(-10, 5.5, 6.5), SP(-3, 8, 8.5), SP(5, 7.8, 8.5), SP(11, 5, 6), SP(13, 0.5, 3.5)]);
  const i2 = (u: number) => mix(b2(u), f2(u), 0.08), o2 = (u: number) => mix(b2(u), f2(u), 0.93);
  const s2 = (u: number, v: number): V3 => {
    const t = 0.12 + 0.76 * u, scallop = 0.5 * Math.abs(Math.sin(Math.PI * 3 * u));
    const p = mix(i2(t), o2(t), v);
    return [p[0], p[1] + 0.9 * Math.sin(Math.PI * v) + 0.3 * scallop * Math.sin(Math.PI * v), p[2]];
  };
  membrane(m, nu * 2, nv, s2);
  arch(m, b2, i2, 0.22); arch(m, f2, o2, 0.2);

  // masts
  const sides = [12, 6, 4][lod], rings = [14, 7, 4][lod];
  MASTS.forEach((_, i) => {
    m.use(T.mast);
    const prof = i === 0 ? bladeR : (t: number) => 0.55 - 0.4 * t;
    for (let k = 0; k < rings; k++) {
      const t0 = k / rings, t1 = (k + 1) / rings;
      m.column(mastAt(i, t0), mastAt(i, t1), prof(t0), prof(t1), sides, 1, () => 1, (t) => 0.08 + 1.2 * Math.exp(-(t0 + (t1 - t0) * t) * 5), i === 0 ? 0.75 : 1, [1, 0, 0]);
    }
  });
  if (lod < 2) {
    m.use(T.cable);
    const w = lod ? 0.16 : 0.06;
    const cables: [V3, V3][] = [
      [mastAt(0, 0.8), f2(0.4)], [mastAt(0, 0.8), f2(0.6)], [mastAt(0, 0.9), b2(0.5)],
      [mastAt(1, 0.95), back(0.02)], [mastAt(1, 0.95), back(0.3)], [mastAt(1, 0.95), front(0.2)], [mastAt(1, 0.95), SP(-10, 0, -27)],
      [mastAt(2, 0.95), back(0.4)], [mastAt(2, 0.95), back(0.65)], [mastAt(2, 0.95), front(0.5)], [mastAt(2, 0.95), SP(14, 0, -26.5)],
    ];
    for (const [a, b] of cables) m.beam(a, b, w, w, { sides: 3 });
    // slender props under the audience sail
    m.use(T.mast, 1, 0.3);
    for (const u of [0.25, 0.45, 0.62]) { const p = mix(back(u), front(u), 0.5); m.beam([p[0], 0, p[2]], add(p, [0, 0.8, 0]), 0.3, 0.3, { sides: 6 }); }
  }
  if (lod === 0) {
    for (const u of [0.3, 0.7]) {
      const p = b2(u);
      m.box(T.dark, p[0], p[1] - 3.5, p[2], 1.2, 2.4, 1, 0);
      m.use(T.cable); m.beam([p[0], p[1] - 1.1, p[2]], p, 0.06, 0.06, { sides: 3 });
    }
  }
}

// ---------------- Waterfront Theatre ----------------
const W = (a: number, y: number, c: number) => at(swt(a, c), y);

function blk(m: Mesh, s: Surface, top: Surface | boolean, a0: number, a1: number, c0: number, c1: number, y0: number, y1: number, o: { bottom?: Surface | boolean; foot?: number; glow?: number } = {}) {
  m.slab(s, top, swtR(a0, a1, c0, c1), y0, y1, o);
}

/** Plain box through the low-level writer. */
function cube(m: Mesh, a0: number, a1: number, y0: number, y1: number, c0: number, c1: number, lite = false) {
  const S: V3 = [0, 0, 1];
  m.quad(W(a0, y0, c0), W(a1, y0, c0), W(a1, y1, c0), W(a0, y1, c0), S, 0.85, 1);
  m.quad(W(a0, y1, c0), W(a1, y1, c0), W(a1, y1, c1), W(a0, y1, c1), [0, 1, 0]);
  m.quad(W(a0, y0, c0), W(a1, y0, c0), W(a1, y0, c1), W(a0, y0, c1), [0, -1, 0], 0.7);
  if (lite) return;
  m.quad(W(a0, y0, c0), W(a0, y0, c1), W(a0, y1, c1), W(a0, y1, c0), [-1, 0, 0], 0.8, 0.9);
  m.quad(W(a1, y0, c0), W(a1, y0, c1), W(a1, y1, c1), W(a1, y1, c0), [1, 0, 0], 0.8, 0.9);
}

export function buildWaterfrontTheatre(m: Mesh) {
  const lod = m.lod, L = SWT_L, D = SWT_D, H = 11.6, REC = 10, C = swt(35, 15);
  // backlit wall behind the shelving screen
  m.use(lod === 2 ? T.backFar : T.back);
  m.run([swt(REC, 1.8), swt(L - 1, 1.8)], -3, H, C, { ao0: 0.8, ao1: 1 });
  m.use(T.concrete);
  m.run([swt(REC, 19.5), swt(REC, D - 0.3)], -3, H, C);
  // concrete skin with slot openings on the north and east faces
  const slot = { wall: 0xb8b2a4, bay: [6, 5.4] as [number, number], opening: [4.6, 1.6] as [number, number], y: 0.6, rows: 2, lit: 0.4, open: 0.7, group: 2, panes: [3, 1] as [number, number], blinds: 0.2, glass: 0x4a5254, wash: 0.3, seed: 43, depth: 0.4 };
  front(m, new Wall([swt(REC, D - 0.3), swt(L - 1, D - 0.3)], C), -3, H, slot);
  front(m, new Wall([swt(L - 1, 1.8), swt(L - 1, D - 0.3)], C), -3, H, slot, 60);
  if (lod < 2) {
    for (const y of [10.8]) {
      blk(m, T.soffit, T.soffit, REC, L - 0.5, D - 0.3, D + 0.2, y, y + 0.4, { bottom: T.soffit });
      blk(m, T.soffit, T.soffit, L - 1, L - 0.5, 2.6, D + 0.2, y, y + 0.4, { bottom: T.soffit });
    }
    for (let a = REC + 12; a < L - 4; a += 12) blk(m, T.concrete, T.concrete, a, a + 1, D - 0.3, D + 0.4, -3, H);
    for (const c of [9, 20]) blk(m, T.concrete, T.concrete, L - 1, L - 0.3, c, c + 1, -3, H);
  }
  // deep entrance recess: glazed lobby under the feature wall
  if (lod === 0) front(m, new Wall([swt(REC - 0.3, 2.8), swt(REC - 0.3, 19.5)], C), 0, 4.4, { wall: 0x3a3a3a, bay: [4.2, 4.4], opening: [3.9, 4.1], y: 0, rows: 1, lit: 1, all: true, group: 4, panes: [2, 2], seed: 42, depth: 0.2, room: 5, kind: 'lobby', doors: [1] });
  else { m.use(T.glass); m.run([swt(REC - 0.3, 2.8), swt(REC - 0.3, 19.5)], 0, 4.4, C, { bay: 2.2 }); }
  // feature wall over the lobby
  blk(m, T.concreteLit, false, REC - 0.8, REC + 0.5, 2.2, 19.8, 4.4, H, { bottom: T.soffit, foot: 0.85 });
  // fluted sign block
  blk(m, T.flute, false, 0.6, REC + 1, 19.5, D - 0.3, 4.4, H, { bottom: T.soffit, foot: 0.8 });
  blk(m, T.side, false, 1.2, REC + 1, 20, D - 0.3, -3, 4.4);
  // slanted blade at the south-west corner, leaning out toward the roof
  {
    const lo = [W(4.5, -1, 2), W(7, -1, 2), W(7, -1, 2.6), W(4.5, -1, 2.6)], hi = [W(1, H, 2), W(5, H, 2), W(5, H, 2.6), W(1, H, 2.6)];
    const outs: V3[] = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];
    m.use(T.concreteLit);
    for (let k = 0; k < 4; k++) m.quad(lo[k], lo[(k + 1) % 4], hi[(k + 1) % 4], hi[k], outs[k], 0.7, 0.9);
  }
  // thin roof slab
  blk(m, T.soffit, T.roof, -2, L, -0.6, D, H, H + 0.5, { bottom: T.soffit, foot: 1 });
  // raised fly tower over the eastern half
  blk(m, T.flytower, T.roof, 27, 61, 4.5, D - 5, H + 0.5, 18, { foot: 0.75 });
  if (lod === 2) return;

  // linkway canopy westward toward the Annexe
  blk(m, T.soffit, T.roof, -12.5, 1.2, 17.5, 21.5, 4.5, 4.9, { bottom: T.soffit, foot: 1 });
  m.use(T.dark);
  for (const a of [-11, -5]) m.beam(W(a, 0, 20.8), W(a, 4.6, 20.8), 0.25);
  // lower canopy along the screen
  blk(m, T.soffit, T.roof, 10, 40, -2.2, 1.8, 4.6, 4.9, { bottom: T.soffit, foot: 1 });
  for (const a of [30, 38, 52]) blk(m, M.plant, M.plant, a, a + 5, 10, 16, 18, 18.9);

  const bays = 30, bw = (L - 1) / bays, rows = 13, rh = (H - 0.4) / rows;
  if (lod === 1) {
    for (let i = 0; i < bays; i++) for (let j = 0; j < rows; j += 2) {
      if (hash(i, j) < 0.3) continue;
      m.use(T.shelves[(hash(i, j, 2) * 4) | 0], 1, 1);
      const y = 0.5 + j * rh + hash(i, j, 1) * 0.6; cube(m, i * bw + 0.3, i * bw + 0.3 + bw, y, y + 0.45, 0.3, 1.0, true);
    }
    m.use(T.steel);
    for (let i = 0; i <= bays; i += 2) m.quad(W(i * bw + 0.3, 0, 0.3), W(i * bw + 0.5, 0, 0.3), W(i * bw + 0.5, H, 0.3), W(i * bw + 0.3, H, 0.3), [0, 0, 1]);
    return;
  }
  // steel space frame
  m.use(T.steel);
  for (let i = 0; i <= bays; i++) cube(m, i * bw + 0.25, i * bw + 0.37, 0, H, 0.25, 0.37);
  for (let j = 0; j <= rows; j++) cube(m, 0.3, L - 0.7, 0.3 + j * rh, 0.38 + j * rh, 0.28, 0.36, true);
  for (let i = 0; i <= bays; i += 3) cube(m, i * bw + 0.25, i * bw + 0.37, 0, H, 0.36, 1.8);
  // return face at the west end
  m.use(T.shelves[1]);
  for (let j = 0; j < rows; j += 2) cube(m, 0.3, 0.5, 0.4 + j * rh, 0.9 + j * rh, 0.4, 1.8);
  // staggered shelf panels
  for (let j = 0; j < rows; j++) for (let i = 0; i < bays; i++) {
    const r = hash(i, j, 11);
    if (r < 0.28) continue;
    const a0 = 0.37 + i * bw, w = bw * (r > 0.85 ? 1.6 : 1) - 0.14, y = 0.4 + j * rh + (hash(i, j, 5) > 0.5 ? 0.02 : 0.2);
    const th = 0.3 + 0.3 * hash(i, j, 6);
    const sign = j < 5 && r > 0.8;
    m.use(sign ? T.poster : T.shelves[(hash(i, j, 3) * 4) | 0], 1, 1, 0.85 + 0.15 * hash(i, j, 8));
    if (sign) cube(m, a0 + 0.2, a0 + bw - 0.3, 0.4 + j * rh, 1.1 + j * rh, 1.7, 1.85, true);
    else cube(m, a0, Math.min(L - 0.8, a0 + w), y, y + th, 0.4, 1.3);
  }
  // mesh screen at the east end
  blk(m, T.mesh, false, L - 5, L - 0.7, 0.15, 0.25, 0.5, 6);
  // lobby columns and doors
  m.use(T.concrete);
  for (const c of [7, 15]) m.beam(W(REC - 0.4, 0, c), W(REC - 0.4, 4.5, c), 0.6, 0.6, { sides: 8 });
  // hedge bed in front of the screen
  blk(m, M.kerb, M.shrub, 14, 60, -3.2, -1.6, -0.5, 0.5);
}
