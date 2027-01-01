// One rebuilt Supertree: a textured planting wall with clumps standing proud of it, a deep core funnel between green
// ribs, and a lattice of forking steel members drawn as camera-facing strips.
import { rng } from '../_kit/kit';
import { tileUv } from './atlas';
import { doorAngle, ringR } from './beds';
import { buildDoor, nearDoor } from './doors';
import { planting } from './foliage';
import { LAMP_UV, stMaterial } from './look';
import { norm, polar, type Emit, type P3 } from './mesh';
import { APPROACH, EXIT, GRIND, GRIND_OUTER } from './ride';
import { DECK_R, DECK_Y, SHAPES, SKYWAY_Y, type TreeShape } from './shape';
import type { Cluster, TreeSite } from './sites';
import { limbTag } from './supertrees-light-tags';
import { latticeOf } from './supertrees-rebuild-lattice';
import { BAR_UV, rb, RB } from './supertrees-rebuild-look';
import { curvesOf, PROFILES, trunkAt, type Curve, type Profile } from './supertrees-rebuild-shape';
import { CLUMP, WALL_M } from './supertrees-rebuild-tex';
import { buildFoot, roadSide, type Mats } from './tree';

const TAU = Math.PI * 2;
const S = (role: keyof typeof RB, color: number, ...p: number[]) => rb(stMaterial(), role, { color }, ...p);
// Tints are stored at half strength; 0xbcbcbc is neutral.
const NEUTRAL = 0xbcbcbc;
const PAINT = 0x7a3c5c;

const C = CLUMP;
const SPECIES: Record<Cluster, { tiles: number[]; single: number[]; wall: number; tint: number[] }> = {
  grove: { tiles: [C.green, C.lime, C.red, C.fern, C.mixed, C.bush, C.bronze, C.green, C.creeper, C.silver], single: [C.pair, C.nest, C.fronds, C.fronds, C.spikes], wall: NEUTRAL, tint: [NEUTRAL, 0xc8aaa8, 0xa8c098, 0xc4c8a0] },
  golden: { tiles: [C.lime, C.bronze, C.mixed, C.lime, C.fern], single: [C.pair, C.nest, C.fronds], wall: 0xc8bca0, tint: [0xc8bca0, 0xc4b498] },
  silver: { tiles: [C.air, C.silver, C.air, C.green], single: [C.spikes, C.spikes, C.pair], wall: 0xb8bcc0, tint: [0xb8bcc0, 0xc0c0c0] },
};

function mats() {
  const card = (c: Cluster) => SPECIES[c].tint.map((t) => S('card', t));
  return {
    card: { grove: card('grove'), golden: card('golden'), silver: card('silver') },
    bar: S('bar', PAINT), col: S('col', PAINT), shell: S('shell', 0x70485e),
    hoop: S('bar', 0x9a9496, 1), cable: S('bar', 0x8a8088, 2),
    rib: S('rib', 0x6c9a50), ribDull: S('rib', 0x66785a),
    core: S('core', 0x9a968e),
    band: S('band', 0xc8c2b8),
    ring: S('line', 0xd8d0c8, 1, 0.7),
    lamp: S('lamp', 0x4a4044),
  };
}
let M_: ReturnType<typeof mats> | undefined;
const own = () => (M_ ??= mats());

const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const hint = (p: P3): P3 => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l, -0.8, p[2] / l]; };

/** A strip the vertex shader turns toward the camera. `w`, `pr` and `g` give width, progress and light per point. */
function strip(e: Emit, pts: P3[], w: (i: number) => number, pr: (i: number) => number, g: (i: number) => number) {
  let pa = 0, pb = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)];
    const t = norm(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    // Widen at bends so that the mitre keeps its thickness.
    let m = 1;
    if (i > 0 && i < pts.length - 1) { const d = norm(c[0] - p[0], c[1] - p[1], c[2] - p[2]); m = 1 / Math.max(0.75, d[0] * t[0] + d[1] * t[1] + d[2] * t[2]); }
    e.pr = pr(i); e.glow = g(i);
    const hw = (w(i) / 2) * m;
    const A = e.v(p[0], p[1], p[2], t[0], t[1], t[2], BAR_UV - 1, hw), B = e.v(p[0], p[1], p[2], t[0], t[1], t[2], BAR_UV + 1, hw);
    if (i > 0) e.quad(pa, pb, B, A);
    pa = A; pb = B;
  }
  e.pr = 0; e.glow = 1;
}
const fixed = (v: number) => () => v;

function lamp(e: Emit, p: P3, z: number, seed: number) {
  const c = (x: number, y: number) => e.v(p[0], p[1], p[2], 0, 1, 0, LAMP_UV + seed * 10 + x, Math.round(z * 10) * 10 + y);
  e.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1));
}

/** One clump of epiphytes: a card centred at (r, a, y), turned about the vertical by `turn` and leaning out by `lean`. */
function clump(e: Emit, tile: number, a: number, r: number, y: number, hw: number, hh: number, turn: number, lean: number, roll: number, fold: number, flip: boolean, g0: number, g1: number) {
  const n: P3 = [Math.cos(a), 0, -Math.sin(a)], t: P3 = [n[2], 0, -n[0]];
  const c: P3 = [n[0] * r, y, n[2] * r];
  const ax = add([t[0] * Math.cos(turn), 0, t[2] * Math.cos(turn)], n, Math.sin(turn));
  const up0 = norm(n[0] * lean, 1, n[2] * lean);
  const up = add([up0[0] * Math.cos(roll), up0[1] * Math.cos(roll), up0[2] * Math.cos(roll)], ax, Math.sin(roll));
  const ac = add([ax[0] * Math.cos(roll), 0, ax[2] * Math.cos(roll)], up0, -Math.sin(roll));
  const A0 = tileUv(tile, 0, 0), A1 = tileUv(tile, 1, 1), v0 = A0[1], v1 = A1[1];
  let u0 = A0[0], u1 = A1[0];
  if (flip) [u0, u1] = [u1, u0];
  const rows = fold ? 3 : 2;
  let pa = 0, pb = 0;
  for (let i = 0; i < rows; i++) {
    const f = i / (rows - 1), s = f * 2 - 1;
    const q = add(add(c, up, s * hh), n, fold ? (i === 1 ? fold : 0) : 0);
    const m = norm(n[0], 0.3 + s * 0.4, n[2]), v = v0 + (v1 - v0) * f;
    e.glow = g0 + (g1 - g0) * f; e.k = 0.85 + 0.2 * f;
    const A = e.v(q[0] - ac[0] * hw, q[1] - ac[1] * hw, q[2] - ac[2] * hw, m[0], m[1], m[2], u0, v);
    const B = e.v(q[0] + ac[0] * hw, q[1] + ac[1] * hw, q[2] + ac[2] * hw, m[0], m[1], m[2], u1, v);
    if (i > 0) e.quad(pa, pb, B, A);
    pa = A; pb = B;
  }
  e.glow = 1; e.k = 1;
}

/** Test for the space riders need, limited to the stretches near one tree. */
function rideBlock(t: TreeSite, reach: number): ((p: P3) => boolean) | null {
  const segs: [number[], number[], number][] = [];
  for (const [line, half] of [[GRIND, 1.8], [GRIND_OUTER, 1.3], [APPROACH, 4.5], [EXIT, 4.5]] as const) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    if (Math.hypot(a[0] - t.x, a[2] - t.z) < reach + half + 5) segs.push([a, b, half + 0.3]);
  }
  if (!segs.length) return null;
  return (p) => {
    const x = p[0] + t.x, z = p[2] + t.z;
    for (const [a, b, half] of segs) {
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      const h = p[1] - (a[1] + (b[1] - a[1]) * f);
      if (h > -1 && h < 4.7 && Math.hypot(x - a[0] - dx * f, z - a[2] - dz * f) < half) return true;
    }
    return false;
  };
}

/** Fraction along a curve at height y. */
function atY(c: Curve, y: number) {
  for (let i = 1; i < c.pts.length; i++) if (c.pts[i][1] >= y) return c.acc[i] / c.len;
  return 1;
}

interface Ctx { e: Emit; t: TreeSite; idx: number; p: Profile; s: TreeShape; R: () => number; rot: number; detail: number; big: boolean; inset: number }
const rotOf = (t: TreeSite) => Math.floor(rng(`rb:${t.id}`)() * 8) / 8 * TAU;
const insetOf = (detail: number, big: boolean) => [big ? 0.3 : 0.2, big ? 0.28 : 0.18, 0.05, -0.1][detail];
const blocked = (x: Ctx, a: number, y: number, pad = 0.15) =>
  nearDoor(x.t, x.s, a, y, pad) || (x.t.h === 50 && y < 3.9 && Math.cos(a - doorAngle(x.t)) > 0.6) || (x.t.h === 42 && y > SKYWAY_Y - 0.9 && y < SKYWAY_Y + 2.4);

/** Species drift in tall streaks down the bays. */
function species(x: Ctx, a: number, y: number) {
  const L = SPECIES[x.t.cluster].tiles;
  const d = Math.sin(a * 5 + x.idx * 1.7 + y * 0.12) + 0.8 * Math.sin(a * 9 - y * 0.2 + x.idx) + (x.R() - 0.5) * 1.6;
  return L[Math.min(L.length - 1, Math.max(0, Math.floor(((d + 2.4) / 4.8) * L.length)))];
}

function plant(x: Ctx, n: number, size: number, out: number, o: { single?: number; fold?: boolean; cross?: number; bias?: number } = {}) {
  const { e, R, p, t } = x, sp = SPECIES[t.cluster], cards = own().card[t.cluster];
  const road = roadSide(t).a, cols = p.cols;
  // Clumps hang in vertical runs down the bays between columns, each run mostly of one species.
  for (let i = 0; i < n;) {
    let y = 0.7 + Math.pow(R(), o.bias ?? 1.1) * (p.plant - 0.4);
    let a = x.rot + ((Math.floor(R() * cols) + 0.5 + (R() - 0.5) * 0.8) / cols) * TAU;
    if (Math.cos(a - road) < 0 && R() < 0.35) a += Math.PI;
    const kind = species(x, a, y), run = 2 + Math.floor(R() * 4), lift = out * (0.75 + 0.4 * R()), lit = 0.55 + 0.8 * R();
    const card = cards[R() < 0.55 ? 0 : Math.floor(R() * cards.length)];
    for (let j = 0; j < run && i < n; j++, i++, y += size * (0.9 + 0.6 * R())) {
      if (y > p.plant + 0.6) break;
      const b = a + ((R() - 0.5) * size * 1.1) / p.neck;
      if (blocked(x, b, y)) continue;
      const one = R() < (o.single ?? 0);
      const tile = one ? sp.single[Math.floor(R() * sp.single.length)] : R() < 0.75 ? kind : species(x, b, y);
      const sz = size * (0.7 + 0.6 * R()) * (y > p.plant - 2.5 ? 0.8 : 1);
      const r = trunkAt(p, y) - x.inset + lift * (0.85 + 0.3 * R());
      const g = lit * (0.75 + 0.5 * R());
      e.use(card);
      e.pr = y / p.plant;
      if (one) clump(e, tile, b, r + 0.05, y, sz * 0.85, sz * 0.85, (R() - 0.5) * 0.8, 0.2 + 0.3 * R(), (R() - 0.5) * 0.8, 0, R() < 0.5, g * 0.8, g * 0.45);
      else {
        const turn = (R() - 0.5) * 0.6;
        clump(e, tile, b, r, y, sz * 0.85, sz * 1.35, turn, (R() - 0.4) * 0.25, (R() - 0.5) * 0.6, o.fold ? sz * 0.25 : 0, R() < 0.5, g * 1.3, g * 0.5);
        // A second card standing out from the wall breaks up the silhouette.
        if (R() < (o.cross ?? 0)) clump(e, tile, b, r - sz * 0.35, y, sz * 0.55, sz * 0.9, (R() < 0.5 ? 1 : -1) * (0.7 + 0.4 * R()), 0.1, (R() - 0.5) * 0.5, 0, R() < 0.5, g * 1.1, g * 0.5);
      }
    }
  }
  e.pr = 0;
}

/** detail: 0 full (beside the route), 1 reduced, 2 coarse stand-in inside LOD0, 3 distant LOD (fixed strips that cast shadows), 4 skyline LOD. */
export function buildRebuilt(e: Emit, M: Mats, t: TreeSite, idx: number, level: number) {
  const detail = Math.max(0, Math.min(3, level < 3 ? level : level - 1)), facing = level < 3;
  const p = PROFILES[t.h], s = SHAPES[t.h], R = rng(`rb-tree:${t.id}`), O = own();
  const pick = <T,>(...v: T[]) => v[detail];
  const near = detail < 2, far = detail === 3, big = t.h >= 42;
  e.ox = t.x; e.oz = t.z; e.id = idx;
  const rot = rotOf(t), inset = insetOf(detail, big);
  const x: Ctx = { e, t, idx, p, s, R, rot, detail, big, inset };
  const { canopy, cone } = curvesOf(t.h);
  const seg = pick(big ? 32 : 20, big ? 24 : 14, big ? 14 : 10, big ? 8 : 6);
  const rim = p.canopy[p.canopy.length - 1][0], scale = rim / 17;

  // ---- planting wall
  const turns = Math.max(2, Math.round((TAU * trunkAt(p, p.plant * 0.4)) / WALL_M));
  const phase = (1 - ((rot / TAU) * p.cols) % 1) % 1;
  e.use(S('wall', SPECIES[t.cluster].wall, far ? 1 : 0, p.cols, phase, near ? 0.55 : 0.4, pick(0.6, 0.7, 0.9, 1)));
  const rows = pick(10, 7, 4, 2), top = far ? p.plant : p.plant + 2.2;
  const prof: number[][] = [[trunkAt(p, 0) - inset, -3, 0, 0.3, 0.6]];
  for (let i = 0; i <= rows; i++) {
    const y = -0.3 + ((top + 0.3) * i) / rows;
    prof.push([trunkAt(p, y) - inset, y, y / p.plant, 1, i === 0 ? 0.7 : 1]);
  }
  // uv in repeats of the wall texture, shifted per tree.
  const vScale = turns / (TAU * trunkAt(p, p.plant * 0.4));
  wallRev(e, prof, seg, turns, idx * 0.37, vScale, near ? (a, y) => 0.05 * Math.sin(a * 5 + y * 0.7 + idx) + 0.04 * Math.sin(a * 11 - y * 1.1) : undefined);

  const area = TAU * trunkAt(p, p.plant * 0.5) * p.plant;
  if (detail === 0) plant(x, Math.round(area * 2.4), 0.5, inset + 0.05, { single: 0.1, fold: true, cross: 0.25 });
  else if (detail === 1) plant(x, Math.round(area * 1.3), 0.7, inset + 0.05, { single: 0.08, cross: 0.2 });
  else if (detail === 2) plant(x, Math.round(area * 0.3), 1.1, 0.2, { cross: 0.3 });

  if (!far) {
    buildFoot(e, M, t, s, planting(t.cluster, idx), seg, Math.max(1, detail), R);
    if (detail === 0) {
      const fr = ringR(t), sp = SPECIES[t.cluster];
      for (let i = 0; i < fr * 6; i++) {
        const a = R() * TAU;
        if (big && Math.cos(a - doorAngle(t)) > (t.h === 50 ? 0.6 : 0.9)) continue;
        e.use(O.card[t.cluster][0]); e.pr = 0.02;
        const r = p.foot + R() * Math.max(0.1, fr - p.foot - 1.3), sz = 0.5 + 0.3 * R();
        clump(e, i % 2 ? sp.single[i % sp.single.length] : sp.tiles[i % sp.tiles.length], a, r, 0.75, sz, sz, (R() - 0.5) * 2, 0.3, 0, 0, R() < 0.5, 1.3, 0.9);
      }
      e.pr = 0;
    }
  }
  if (big && near) buildDoor(e, M, t, s);

  // ---- core
  if (t.h === 50) observatory(x, M);
  else head(x, M, seg, cone, scale);

  // ---- columns and canopy
  if (far) {
    e.use(O.shell);
    const ts = big ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.35, 0.7, 1];
    e.rev(ts.map((q) => { const [r, y] = canopy.at(q); return [r, y, q, 1.1, 1]; }), big ? 12 : 10, { uTurns: true });
    return;
  }
  const member = (pts: P3[], w0: number, w1: number, prs: number[], g: number) => {
    const n = pts.length - 1;
    if (facing) strip(e, pts, (i) => w0 + ((w1 - w0) * i) / n, (i) => prs[i], fixed(g));
    else e.member(pts, w0, w1, 1, prs[0], prs[n], hint, g);
  };

  e.use(O.col);
  const nc = near ? p.cols : 8, cw = (big ? 0.19 : 0.13) * (near ? 1 : 1.5);
  const colR = (y: number) => trunkAt(p, y) + (big ? 0.12 : -0.05) + (near ? 0 : 0.2);
  const colA = (i: number) => rot + (i / nc) * TAU;
  const yTop = p.canopy[0][1];
  for (let i = 0; i < nc; i++) {
    const a = colA(i), y0 = nearDoor(t, s, a, 1, 0.3) ? 5.5 : 0, st = near ? 5 : 2;
    const pts: P3[] = [];
    for (let j = 0; j <= st; j++) { const y = y0 + ((yTop - y0) * j) / st; pts.push(polar(colR(y), a, y)); }
    const g = 0.85 + 0.3 * R();
    member(pts, cw, cw * 0.85, pts.map(fixed(0)), g);
    if (near && (big || i % 2 === 0)) {
      const h = big ? 6 : 5;
      for (let y = (i % 3) * 1.7 + (y0 ? 6 : 0.8), k = i; y + h < yTop; y += h * (big ? 1.5 : 2.2), k++) {
        const b = colA(i + (k % 2 ? 1 : -1));
        if (nearDoor(t, s, b, y, 0.3)) continue;
        member([polar(colR(y), a, y), polar(colR(y + h), b, y + h)], cw * 0.65, cw * 0.65, [0, 0], g);
      }
    }
  }

  e.use(O.bar);
  const block = rideBlock(t, rim + 2);
  const lamps: P3[] = [];
  const w0 = p.bar * pick(1.0, 1.2, facing ? 1.6 : 2.6);
  for (const layer of detail === 2 ? [0] : [0, 1]) {
    const L = latticeOf(t.h, layer, detail);
    for (let k = 0; k < 8; k++) for (const m of L) {
      const pts = m.pts.map(([u, q]) => {
        const [r, y] = canopy.at(q), a = rot + ((k + layer * 0.5 + u) / 8) * TAU;
        if (!layer) return polar(r, a, y);
        const [nr, ny] = canopy.normal(q), lift = scale * (0.2 + 0.8 * Math.sin(Math.PI * Math.min(1, q * 0.9)));
        return polar(r - nr * lift, a, y - ny * lift);
      });
      if (block && pts.some(block)) continue;
      const w = w0 * [1.35, 1.2, 1.05, 0.95, 0.75][m.g] * (layer ? 0.85 : 1);
      e.k = (layer ? 0.85 : 1) * (0.9 + 0.2 * R());
      member(pts, w, w * (m.tip ? 0.7 : 0.95), m.pts.map((q) => q[1]), limbTag(!layer && m.g === 4, pts[0]) + (layer ? 0.75 : m.g === 4 ? 0.85 : 1) * (0.85 + 0.35 * R()));
      if (near && m.tip && R() < 0.6) lamps.push(pts[pts.length - 1]);
      else if (detail === 0 && m.g === 4 && R() < 0.3) lamps.push(pts[0]);
    }
  }
  e.k = 1;

  // Hoops tie the neck together; the observatory carries them further out.
  if (near) {
    const obs = t.h === 50, n = obs ? 4 : 3;
    e.use(O.hoop);
    for (let i = 0; i < n; i++) {
      const q = obs ? 0.04 + i * 0.07 : 0.03 + i * 0.05, [r, y] = canopy.at(q), w = obs ? 0.05 : 0.035;
      e.rev([[r - 0.05, y - w, q, 1], [r + 0.03, y + w, q, 1]], detail === 0 ? 32 : 16);
    }
    // Fine cables ring the outer canopy.
    if (detail < 2) {
      e.use(O.cable);
      for (let q = obs ? 0.4 : 0.25; q < 0.9; q += (detail === 0 ? 2.0 : 3.0) / canopy.len) {
        const [r, y] = canopy.at(q);
        if (block && [0, 1, 2, 3, 4, 5, 6, 7].some((k) => block(polar(r, (k / 8) * TAU, y)))) continue;
        e.rev([[r - 0.012, y - 0.016, q, 1], [r + 0.012, y + 0.016, q, 1]], detail === 0 ? 32 : 16);
      }
    }
  }
  e.use(O.lamp);
  for (const q of lamps) { e.glow = 0.6 + 0.6 * R(); lamp(e, [q[0], q[1] - 0.2, q[2]], 0.2, Math.floor(R() * 90)); }
  e.glow = 1;
}

function wallRev(e: Emit, prof: number[][], seg: number, turns: number, shift: number, vs: number, jit?: (a: number, y: number) => number) {
  let prev: number[] = [];
  prof.forEach(([r, y, pr, g, ao], j) => {
    const a0 = prof[Math.max(0, j - 1)], a1 = prof[Math.min(prof.length - 1, j + 1)];
    const dr = a1[0] - a0[0], dy = a1[1] - a0[1], l = Math.hypot(dr, dy) || 1;
    e.pr = pr; e.glow = g; e.ao = ao;
    const row: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, c = Math.cos(a), s = -Math.sin(a), rr = r + (jit ? jit(a, y) : 0);
      row.push(e.v(c * rr, y, s * rr, (c * dy) / l, -dr / l, (s * dy) / l, shift + (i / seg) * turns, shift * 1.7 + y * vs));
    }
    if (j > 0) for (let i = 0; i < seg; i++) e.quad(prev[i], prev[i + 1], row[i + 1], row[i]);
    prev = row;
  });
  e.pr = 0; e.glow = 1; e.ao = 1;
}

function head(x: Ctx, M: Mats, seg: number, cone: Curve, scale: number) {
  const { e, p, t, detail, rot } = x, O = own(), near = detail < 2, far = detail === 3;
  const [r0, y0] = cone.at(0), [r1, y1] = cone.at(1);
  const phase = (1 - ((rot / TAU) * p.ribs) % 1) % 1;
  const n = [8, 6, 4, 2][detail];
  const prof: number[][] = [];
  for (let i = 0; i <= n; i++) { const u = i / n, [r, y] = cone.at(u); prof.push([r, y, u, 1, 0.8 + 0.2 * u]); }
  e.use(S('cone', 0xcfc6b8, near ? 0 : 0.14, phase));
  e.rev(prof, seg);
  // Rounded lip.
  const lip = 0.35 + 0.2 * scale;
  e.rev(far ? [[r1 + 0.3, y1, 1, 0.8], [r1 + 0.3, y1 + lip, 1, 0.8]] : [[r1 - 0.1, y1 - 0.1, 1, 0.8], [r1 + 0.3, y1 + 0.05, 1, 0.7], [r1 + 0.38, y1 + lip * 0.6, 1, 0.6], [r1 + 0.25, y1 + lip, 1, 0.6], [r1 - 0.2, y1 + lip, 1, 0.6]], seg);
  if (!far) { e.use(O.core); e.rev([[p.core, p.plant - 3, 0, 1, 0.6], [p.core, p.plant, 0, 1, 0.7], [r0, y0 + 0.05, 0, 1, 0.8]], Math.max(6, seg >> 1)); }
  const top = y1 + lip, rin = far ? r1 + 0.3 : r1 - 0.2;
  e.use(M.dishTop); e.rev([[rin, top, 0, 1, 1], [0.6, top - 0.7, 0, 1, 0.75]], seg, { plan: true });
  if (far) return;
  const depth = (r: number) => top - 0.7 * ((rin - r) / (rin - 0.6));
  if (t.cluster === 'grove' && SHAPES[t.h].pv) {
    e.use(M.pv);
    const lift = near ? 0.08 : 0.2;
    for (let i = 0; i < p.ribs; i++) {
      const a0 = rot + ((i + 0.08) / p.ribs) * TAU, a1 = rot + ((i + 0.92) / p.ribs) * TAU;
      const pt = (r: number, a: number) => { const q = polar(r, a, depth(r) + lift); return e.v(q[0], q[1], q[2], 0, 1, 0, q[0], q[2]); };
      e.quad(pt(r1 * 0.3, a0), pt(rin - 0.2, a0), pt(rin - 0.2, a1), pt(r1 * 0.3, a1));
    }
  }
  if (t.cluster === 'silver' || t.id === 'golden-south') {
    // Exhaust flues venting the conservatories.
    e.use(M.dark); e.rev([[p.core, top - 1], [p.core, top + 0.4], [p.core - 0.3, top + 0.4], [p.core - 0.3, top - 1, 0, 0, 0.2]], 10, { flat: true });
  }
  if (!near) return;
  // Green ribs rise from the neck and hook over the lip.
  e.use(t.cluster === 'grove' ? O.rib : O.ribDull);
  // Ribs run in pairs and stand clear of the panels.
  const rw = 0.13 + 0.07 * scale, st = detail === 0 ? 5 : 3;
  for (let i = 0; i < p.ribs; i++) for (const sd of detail === 0 ? [-1, 1] : [0]) {
    const a0 = rot + (i / p.ribs) * TAU, off = 0.25 + 0.15 * scale;
    const at = (r: number, y: number) => polar(r, a0 + (sd * 0.2) / r, y);
    const pts: P3[] = [at(p.core + off, p.plant - 2)], prs = [0];
    for (let j = 0; j <= st; j++) { const u = j / st, [r, y] = cone.at(u), o = off + 0.2 * Math.sin(u * Math.PI); pts.push(at(r + o, y - o * 0.4)); prs.push(u); }
    pts.push(at(r1 + 0.5, y1 + lip * 0.5), at(r1 + 0.2, top + 0.1)); prs.push(1, 1);
    if (detail === 0 && sd < 0) { pts.push(at(r1 * 0.3, depth(r1 * 0.3) + 0.15)); prs.push(1); }
    strip(e, pts, fixed(sd ? rw : rw * 1.8), (j) => prs[j], fixed(0.85 + 0.3 * x.R()));
  }
}

function observatory(x: Ctx, M: Mats) {
  const { e, p, detail } = x, O = own(), lod = detail < 2 ? 0 : detail === 2 ? 1 : 2;
  const seg = [36, 20, 10][lod], lowDeck = 43.6, glassTop = 47.9;
  const { cone } = curvesOf(50);
  // Service drum, then stacked rings of light under the lower deck.
  const f0 = atY(cone, 38.6);
  e.use(O.core);
  e.rev([[p.core, p.plant - 3, 0, 0.8], [p.core, p.plant, 0, 0.8], ...[0, 0.5, 1].map((k) => { const [r, y] = cone.at(f0 * k); return [r, y, k * 0.3, 1]; })], seg);
  e.use(O.band);
  const band: number[][] = [];
  for (let i = 0; i <= (lod === 2 ? 2 : 6); i++) { const k = i / (lod === 2 ? 2 : 6), [r, y] = cone.at(f0 + (1 - f0) * k); band.push([r, y, 0.3 + 0.6 * k, 1, 0.9]); }
  e.rev(band, seg);
  if (lod === 0) {
    // Ledges between the rings.
    e.use(M.dark);
    for (let y = 40.2; y < 43; y += 1.6) { const [r] = cone.at(atY(cone, y)); e.rev([[r - 0.3, y - 0.12], [r + 0.25, y - 0.12], [r + 0.3, y + 0.08]], seg, { flat: true }); }
  }
  e.use(O.ring); e.rev([[10.2, 43.25, 1, 0.5], [11.0, 43.25, 1, 0.5]], seg);
  e.use(M.dark); e.rev([[11.0, 43.25], [11.5, 43.0], [11.6, lowDeck], [8.5, lowDeck]], seg, { flat: true });
  e.kit((k) => k.lathe(M.glass, [[8.8, 0], [9.6, glassTop - lowDeck - 0.2]], 0, lowDeck, 0, seg), 0, 1, 0.85);
  e.use(M.dark);
  e.rev([[9.6, glassTop - 0.3], [10.4, glassTop], [10.4, glassTop + 0.3], [8.2, DECK_Y - 0.4]], seg, { flat: true });
    e.use(O.rib);
  e.rev([[11.6, glassTop, 0.5, 1], [12.0, glassTop, 0.5, 1], [12.0, glassTop + 0.4, 0.5, 1], [11.6, glassTop + 0.4, 0.5, 0.6]], seg, { flat: true });
  if (lod > 0) { e.use(M.pv); e.rev([[13.2, glassTop + 0.6, 0], [11.0, glassTop + 0.8, 0]], seg, { plan: true }); }
  e.use(M.dark); e.rev([[8.2, DECK_Y - 0.7], [8.2, DECK_Y + 0.1], [7.9, DECK_Y + 0.1]], seg, { flat: true });
  e.use(M.parapet); e.rev([[8.2, DECK_Y + 0.1], [8.2, DECK_Y + 0.5], [7.9, DECK_Y + 0.5], [7.9, DECK_Y]], seg, { flat: true });
  e.use(M.deck); e.rev([[DECK_R + 0.3, DECK_Y], [2.0, DECK_Y]], seg, { plan: true });
  e.use(M.turf); e.rev([[3.0, DECK_Y - 0.05], [2.2, DECK_Y + 0.35], [1.2, DECK_Y + 0.75], [0.01, DECK_Y + 0.9]], Math.max(8, seg >> 1), { plan: true });
  if (lod === 2) return;
  e.use(M.steel); e.rev([[8.05, DECK_Y + 1.25], [8.05, DECK_Y + 1.35]], seg);
  e.use(M.dark);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; e.member([polar(8.05, a, DECK_Y), polar(8.05, a, DECK_Y + 1.3)], 0.14, 0.14, 2, 0, 0, hint); }
  // Green ribs climb the drum and bow out around the gallery.
  const path: [number, number][] = [[4.5, 28], [4.6, 33], [4.85, 35.5], [5.65, 38.2], [6.7, 40.1], [8.1, 41.8], [10.5, 43.0], [12.4, 44.0], [13.4, 46.4], [12.8, 48.2], [10.6, 48.9], [8.3, 49.2]];
  e.use(O.rib);
  for (let i = 0; i < p.ribs; i++) {
    const a = (i / p.ribs) * TAU;
    const pts = (lod === 0 ? path : path.filter((_, j) => j % 2 === 0 || j === path.length - 1)).map(([r, y]) => polar(r, a, y));
    e.member(pts, 0.4, 0.34, lod === 0 ? 3 : 2, 0, 1, hint);
  }
  if (lod === 0) {
    e.use(M.pv);
    for (let i = 0; i < p.ribs; i++) {
      const a = ((i + 0.5) / p.ribs) * TAU;
      const pt = (r: number, o: number) => { const X = Math.cos(a) * r - Math.sin(a) * o, Z = -Math.sin(a) * r - Math.cos(a) * o; return e.v(X, glassTop + 0.9 - (r - 10.8) * 0.12, Z, 0, 1, 0, X, Z); };
      e.quad(pt(10.8, -1.3), pt(13.2, -1.3), pt(13.2, 1.3), pt(10.8, 1.3));
    }
    e.use(M.steel); e.rev([[11.2, lowDeck + 1], [11.2, lowDeck + 1.1]], seg);
  }
}

/** Additive planting for the high and ultra tiers. */
export function rebuiltExtras(e: Emit, t: TreeSite, idx: number, ultra: boolean) {
  const p = PROFILES[t.h], big = t.h >= 42;
  e.ox = t.x; e.oz = t.z; e.id = idx;
  const x: Ctx = { e, t, idx, p, s: SHAPES[t.h], R: rng(`rb-${ultra ? 'ultra' : 'high'}:${t.id}`), rot: rotOf(t), detail: 0, big, inset: insetOf(0, big) };
  const area = TAU * trunkAt(p, p.plant * 0.5) * p.plant;
  plant(x, Math.round(area * (ultra ? 0.8 : 0.9)), ultra ? 0.4 : 0.45, 0.45, { single: ultra ? 0.7 : 0.45, fold: ultra, cross: 0.4, bias: 1.3 });
}
