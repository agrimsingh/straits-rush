import { hash } from '../kit/geom';
import type { MeshData } from '../kit/mesh';
import { Kit } from './kit-shape';

// Railings of the Fullerton stretch, built in the span's frame: +X along the span, carriageway toward -Z.

const GREEN = 0x2f4a38, GALV = 0xa2a7aa;

interface Span { L: number; rise: number; first: boolean; last: boolean; /** distance from the span's ends to the ends of the run */ before: number; after: number; seed: number; fine: boolean; /** distant level */ coarse?: boolean; paint?: number; /** leaner citywide build */ lean?: boolean }
const yAt = (q: Span, x: number, y: number) => y + (q.rise * x) / q.L;
const P = (q: Span, x: number, y: number, z = 0) => [x, yAt(q, x, y), z];

/** Dark green palisade of the median: square posts with ball caps, two rails and pickets with spear tips. */
function palisade(m: Kit, q: Span) {
  const n = Math.max(1, Math.round(q.L / 2.4)), bay = q.L / n;
  for (let i = 0; i <= (q.last ? n : n - 1); i++) {
    const x = i * bay, y = yAt(q, x, 0);
    m.ground = y;
    m.fin('concrete', 0x8f8b84); m.turn(x, 0, [[0.09, y - 0.2], [0.09, y + 0.03], [0.04, y + 0.03]], 6);
    m.fin('paint', q.paint ?? GREEN, 0.15); m.block(x, y, 0, 0.065, 1.02, 0.065, 0.008, '-y+y');
    m.turn(x, 0, [[0.048, y + 1.02], [0.025, y + 1.05], [0.042, y + 1.09], [0, y + 1.13]], 6);
    if (q.fine) for (const h of [0.86]) for (const s of [-1, 1]) {
      if ((s < 0 && i === 0 && q.first) || (s > 0 && i === n)) continue;
      m.rod([x, y + h, 0], [x + s * 0.08, y + h, 0], 0.03, 4);
    }
  }
  m.ground = 0;
  for (let i = 0; i < n; i++) {
    const x0 = i * bay + 0.03, x1 = (i + 1) * bay - 0.03, v = hash(q.seed, i);
    m.fin('paint', q.paint ?? (v < 0.3 ? 0x34503d : GREEN), 0.1);
    for (const h of [0.14, 0.86]) m.rod(P(q, x0, h), P(q, x1, h), 0.022, 6);
    const k = Math.round((x1 - x0) / (q.fine ? 0.15 : 0.3));
    for (let j = 1; j < k; j++) {
      const x = x0 + ((x1 - x0) * j) / k, y = yAt(q, x, 0), w = 0.011;
      m.ground = y;
      m.ao = 0.8;
      // three-sided section reads as solid from every side
      const C = [[0, w * 1.2], [w * 1.04, -w * 0.6], [-w * 1.04, -w * 0.6]];
      for (let c = 0; c < 3; c++) {
        const [a, b] = C[c], [e, f] = C[(c + 1) % 3], nx = (a + e) / (w * 0.6), nz = (b + f) / (w * 0.6);
        m.face([[x + a, y + 0.08, b], [x + e, y + 0.08, f], [x + e, y + 0.97, f], [x + a, y + 0.97, b]], [nx, 0, nz]);
        if (q.fine) m.spike([[x + a, y + 0.97, b], [x + e, y + 0.97, f], [x, y + 1.02, 0]], [nx * 0.9, 0.4, nz * 0.9]);
      }
      m.ao = 1;
    }
  }
}

/** W-beam cross-section as [offset toward the road, height]. */
const W: [number, number][] = [[0.0, -0.155], [0.075, -0.105], [0.075, -0.05], [0.01, -0.015], [0.01, 0.015], [0.075, 0.05], [0.075, 0.105], [0.0, 0.155]];

/** Galvanised W-beam guard rail on channel posts, with turned-down terminals. */
function guard(m: Kit, q: Span) {
  const H = 0.62, T = Math.min(3.5, (q.before + q.L + q.after) * 0.4);
  const drop = (x: number) => Math.min(1, (q.before + x) / T, (q.after + q.L - x) / T);
  const xs = [0];
  for (let i = 1; i <= 6; i++) for (const x of [(T * i) / 6 - q.before, q.L + q.after - (T * i) / 6]) if (x > 0.01 && x < q.L - 0.01) xs.push(x);
  xs.push(q.L); xs.sort((a, b) => a - b);
  const at = (x: number, [o, h]: [number, number], back = 0) => {
    const t = drop(x), s = 0.35 + 0.65 * t, c = 0.08 + (H - 0.08) * (t * t * (3 - 2 * t));
    return P(q, x, c + h * s, -0.06 - (o - back) * (0.6 + 0.4 * t));
  };
  m.fin('galv', GALV, 0.12);
  for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k + 1 < W.length; k++) {
    const a = W[k], b = W[k + 1], dO = b[0] - a[0], dH = b[1] - a[1], l = Math.hypot(dO, dH);
    const n = [0, -dO / l, -dH / l];
    m.ao = k === 3 ? 0.6 : k === 2 || k === 4 ? 0.8 : 1;
    m.face([at(xs[i], a), at(xs[i + 1], a), at(xs[i + 1], b), at(xs[i], b)], n);
    m.ao = 0.7;
    m.face([at(xs[i], a, 0.006), at(xs[i + 1], a, 0.006), at(xs[i + 1], b, 0.006), at(xs[i], b, 0.006)], [0, -n[1], -n[2]]);
  }
  m.ao = 1;
  const n = Math.max(1, Math.round(q.L / 2));
  for (let i = 0; i <= (q.last ? n : n - 1); i++) {
    const x = (i * q.L) / n, y = yAt(q, x, 0), t = drop(x);
    if (t < 0.6) continue;
    const top = at(x, [0, 0.1])[1] - y;
    m.ground = y;
    m.fin('galv', 0x8c9194, 0.15);
    // channel post and spacer block
    m.block(x, y - 0.3, 0.16, 0.1, top + 0.3, 0.09, 0.012);
    const c = at(x, [0, 0])[1];
    m.block(x, c - 0.16, 0.03, 0.1, 0.3, 0.17, 0.008, '+z');
    if (q.fine) {
      m.fin('steel', 0xb0b4b6); m.spin([x, c, -0.07], [[0.02, 0], [0.018, 0.012], [0, 0.016]], 6, [0, 0, -1]);
      if (i % 2 === 0) { m.fin('plastic', 0xd8a020); m.rbox([x + 0.3, yAt(q, x + 0.3, H), -0.1], [0.04, 0.025, 0.02], 0.005, undefined, '+z'); }
    }
  }
}

/** Palisade seen from beyond 30 m: fewer, broader pickets keep the same coverage. */
function palisadeFar(m: Kit, q: Span) {
  const n = Math.max(1, Math.round(q.L / 2.4)), bay = q.L / n;
  m.fin('paint', q.paint ?? GREEN, 0.1);
  for (let i = 0; i <= (q.last ? n : n - 1); i++) m.block(i * bay, yAt(q, i * bay, 0), 0, 0.065, 1.1, 0.065);
  for (const h of [0.14, 0.86]) m.rod(P(q, 0, h), P(q, q.L, h), 0.025);
  const gap = q.lean ? 0.45 : 0.3, k = Math.max(1, Math.round(q.L / gap));
  m.ao = 0.8;
  for (let j = 0; j < k; j++) {
    const x = ((j + 0.5) * q.L) / k, y = yAt(q, x, 0), w = gap * 0.066;
    m.ground = y;
    for (const s of [-1, 1]) m.face([[x - w, y + 0.08, 0], [x + w, y + 0.08, 0], [x + w, y + 0.99, 0], [x - w, y + 0.99, 0]], [0, 0, s]);
  }
  m.ao = 1;
}

export type RailStyle = 'kRail' | 'kGuard' | 'tube' | 'bars' | 'heritage';

/** Three-sided upright. */
function upright(m: Kit, x: number, y0: number, y1: number, w: number) {
  const C = [[0, w * 1.2], [w * 1.04, -w * 0.6], [-w * 1.04, -w * 0.6]];
  for (let c = 0; c < 3; c++) {
    const [a, b] = C[c], [e, f] = C[(c + 1) % 3];
    m.face([[x + a, y0, b], [x + e, y0, f], [x + e, y1, f], [x + a, y1, b]], [(a + e) / (w * 0.6), 0, (b + f) / (w * 0.6)]);
  }
}

/** Kerbside pedestrian railings: galvanised tube with infill, stainless bars, or the green railing of the shophouse streets. */
function kerbRail(m: Kit, q: Span, style: RailStyle) {
  const n = Math.max(1, Math.round(q.L / 2.4)), bay = q.L / n, far = !!q.coarse;
  const steel = style === 'bars', old = style === 'heritage', col = q.paint ?? (steel ? 0x4a4e52 : old ? 0x2f5a40 : 0x9ea4a6);
  const f = steel || old ? 'paint' : 'galv';
  m.fin(f, col, 0.15);
  for (let i = 0; i <= (q.last ? n : n - 1); i++) {
    const x = i * bay, y = yAt(q, x, 0);
    m.ground = y;
    if (far) { upright(m, x, y - 0.2, y + 1.1, 0.035); continue; }
    if (steel) m.block(x, y - 0.2, 0, 0.04, 1.28, 0.09, 0.006);
    else m.turn(x, 0, [[0.04, y - 0.2], [0.04, y + 1.1], [0.03, y + 1.13], [0, y + 1.14]], 8);
    m.turn(x, 0, [[0.08, y - 0.05], [0.08, y + 0.015], [0.04, y + 0.02]], 8);
  }
  m.ground = 0;
  if (steel) {
    m.fin('steel', 0xb4b8ba); m.rod(P(q, 0, 1.1), P(q, q.L, 1.1), 0.03, 8);
    m.fin(f, col, 0.1);
    for (const h of far ? [0.3, 0.7] : [0.2, 0.4, 0.6, 0.8, 0.95]) m.rod(P(q, 0, h), P(q, q.L, h), 0.024, 4);
    return;
  }
  m.rod(P(q, 0, 1.08), P(q, q.L, 1.08), 0.03, 8);
  m.rod(P(q, 0, 0.2), P(q, q.L, 0.2), 0.024, 6);
  if (old && !far) m.rod(P(q, 0, 0.92), P(q, q.L, 0.92), 0.016, 4);
  const gap = far ? 0.45 : 0.16, k = Math.max(1, Math.round(q.L / gap)), w = far ? 0.028 : 0.011;
  m.ao = 0.85;
  for (let j = 0; j < k; j++) {
    const x = ((j + 0.5) * q.L) / k, y = yAt(q, x, 0);
    m.ground = y;
    if (far) for (const s of [-1, 1]) m.face([[x - w, y + 0.2, 0], [x + w, y + 0.2, 0], [x + w, y + 1.08, 0], [x - w, y + 1.08, 0]], [0, 0, s]);
    else upright(m, x, y + 0.2, y + 1.08, w);
  }
  m.ao = 1;
}

const modules = new Map<string, MeshData>();
/** A reusable level module close to `L` metres long; the caller stretches and shears it into place. */
export function railModule(kind: RailStyle, L: number, first: boolean, last: boolean, paint?: number) {
  const n = Math.max(1.2, Math.round(L / 2.4) * 2.4), key = `${kind}|${n}|${first}|${last}|${paint}`;
  let g = modules.get(key);
  if (!g) modules.set(key, (g = railMesh(kind, { L: n, rise: 0, first, last, before: first ? 0 : 5, after: last ? 0 : 5, seed: 1, fine: false, paint })));
  return { g, L: n, key };
}

/** Low kerbed soil bed behind a guard rail, on its +Z side. */
export function bedMesh(L: number, rise: number, first: boolean, last: boolean, coarse = false): MeshData {
  const m = new Kit(coarse), z0 = 0.35, z1 = 1.5, top = 0.22, rim = 0.12, y = (x: number, h: number) => h + (rise * x) / L;
  const strip = (a: number, b: number, h: number) => m.face([[0, y(0, h), a], [L, y(L, h), a], [L, y(L, h), b], [0, y(0, h), b]], [0, 1, 0]);
  const wall = (z: number, s: number) => m.face([[0, y(0, -0.3), z], [L, y(L, -0.3), z], [L, y(L, top), z], [0, y(0, top), z]], [0, 0, s]);
  m.fin('concrete', 0x9a968e, 0.1);
  wall(z0, -1); wall(z1, 1); strip(z0, z0 + rim, top); strip(z1 - rim, z1, top);
  for (const [on, x, s] of [[first, 0, -1], [last, L, 1]] as [boolean, number, number][]) if (on) m.face([[x, y(x, -0.3), z0], [x, y(x, -0.3), z1], [x, y(x, top), z1], [x, y(x, top), z0]], [s, 0, 0]);
  m.fin('soil', 0x4a3a2c); strip(z0 + rim, z1 - rim, top - 0.04);
  return m.build();
}

export function railMesh(kind: RailStyle, q: Span): MeshData {
  const m = new Kit(!!q.coarse, !!q.coarse && !!q.lean);
  if (kind === 'kGuard') guard(m, q.coarse ? { ...q, fine: false } : q);
  else if (kind === 'kRail') (q.coarse ? palisadeFar : palisade)(m, q);
  else kerbRail(m, q, kind);
  return m.build();
}
