// The Plaza on Beach Road: the concave triangular tower, the hotel podium and the newer suites tower.
import { centroid, clipRing, obb, orient, simplify } from '../../../buildings/core/geom';
import { FX, edges, frame, grow, on, rect } from './mesh';
import type { Edge, Mesh, Style, Vec2 } from './mesh';
import { PARTS } from './parts';

const roof: Style = { wall: 0x85847f };
const white: Style = { wall: 0xe2e0da, wash: 0.42, washColor: 0xf4efe8, fit: { fx: FX.flat } };
const crown: Style = { wall: 0xe6e4de, wash: 0.3, washColor: 0xf4efe8, fit: { fx: FX.flat } };
const ribbon: Style = { wall: 0xd9d6cf, glass: 0x4b5a66, cell: [3.2, 3.4], open: [0.97, 0.62], gloss: 0.6, lit: 0.33, warm: 0.7, zone: 2, recess: 0.5, bars: 2, gain: 0.9, fit: { lit: 0.18, gain: 0.75, fill: 1.6, room: [4.5, 3.4], pane: 0.55 } };
const slit: Style = { wall: 0x3a3d40, glass: 0x2a3036, cell: [2, 3.4], open: [1, 0.8], gloss: 0.3, lit: 0.3, warm: 0.3, gain: 0.4, fit: { lit: 0, gain: 0 } };
const hotel: Style = { wall: 0xe0d8c8, glass: 0x3e4648, cell: [4, 3.3], open: [0.6, 0.55], gloss: 0.35, lit: 0.45, warm: 0.7, recess: 0.8, wash: 0.08, fit: { lit: 0.25, gain: 0.7 } };
const mall: Style = { wall: 0xd6d2c8, glass: 0x3a4246, cell: [6, 4.5], open: [0.7, 0.45], gloss: 0.4, lit: 0.3, warm: 0.7, zone: 2, recess: 0.6, wash: 0.05, fit: { lit: 0.25, gain: 0.8 } };
const garden: Style = { wall: 0x5d6b48 };
const deck: Style = { wall: 0xcfcbc2, glass: 0x2c2e30, cell: [7, 3.4], open: [0.85, 0.45], gloss: 0.1, lit: 0.5, warm: 0.2, zone: 2, recess: 1.2, gain: 0.5, fit: { lit: 0.4, gain: 0.45 } };
// About a third of the rooms lit, as in the May 2024 view from the Flyer.
const suites: Style = { wall: 0x4c5056, glass: 0x3a4552, cell: [2.4, 3.5], open: [0.82, 0.8], gloss: 0.75, lit: 0.32, warm: 0.85, recess: 0.6, bars: 2, gain: 0.9, fit: { lit: 0.32, gain: 0.58, fill: 1.8, room: [3.6, 3.5], pane: 0.6 } };
const fin: Style = { wall: 0x6c7076, fit: { fill: 1.5 } };
const sign: Style = { wall: 0x6c7076, wash: 2.6, washColor: 0xf4f6ff, fit: { fx: FX.flat } };
const pool: Style = { wall: 0x3f8fa8, wash: 0.5, washColor: 0x60c8ff };


/** Catmull-Rom through a chain. */
function smooth(p: Vec2[], n: number): Vec2[] {
  if (n <= 1) return p;
  const out: Vec2[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

const edge = (a: Vec2, b: Vec2): Edge => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), t: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { a, b, len, t, n: [-t[1], t[0]], s: 0, i: 0 };
};

function plazaTower(m: Mesh) {
  const L = m.lod, y = (h: number) => m.base + h, src = PARTS.w190945737[0][2];
  // The mapped ring runs end, face, end, face, end, face.
  const flip = orient(src)[0] !== src[0];
  const ring = flip ? src.slice().reverse() : src;
  const ends = [0, 5, 10].map((i) => (flip ? [(15 - ((i + 1) % 15)) % 15, (15 - i) % 15] : [i, i + 1]));
  const H = 115, P = 8;
  m.seed = 0.71;
  const outline: Vec2[] = [];
  for (const [i, j] of ends) {
    const e = edge(ring[i], ring[j]), mid = e.len / 2, gap = L === 2 ? 1.1 : 0.7;
    // Split end pier.
    m.use(white);
    m.wall(e, y(-2), y(H), 0, 0, mid - gap, 0.7, 1, 0.6, 1.6);
    m.wall(e, y(-2), y(H), 0, mid + gap, e.len, 0.7, 1, 0.6, 1.6);
    m.use(slit); m.wall(e, y(-2), y(H), L === 2 ? 0 : -1.5, mid - gap, mid + gap);
    if (L < 2) {
      m.use(white, 0.7);
      m.box(e, mid - gap - 0.01, mid - gap, y(0), y(H), -1.5, 0);
      m.box(e, mid + gap, mid + gap + 0.01, y(0), y(H), -1.5, 0);
    }
    outline.push(ring[i]);
    const chain: Vec2[] = [];
    for (let k = 0; k <= 4; k++) chain.push(ring[(j + k) % 15]);
    // White returns at both ends of each curved face.
    const a = edge(chain[0], chain[1]), b = edge(chain[3], chain[4]), ret = 3.5;
    m.use(white); m.wall(a, y(-2), y(H), 0, 0, ret, 0.7, 1, 0.6, 1.6); m.wall(b, y(-2), y(H), 0, b.len - ret, b.len, 0.7, 1, 0.6, 1.6);
    const face = smooth([on(a, ret), ...chain.slice(1, 4), on(b, b.len - ret)], [4, 3, 2][L]);
    m.use(ribbon); m.curve(face, y(-2), y(H - P), 0.65, 1);
    m.use(crown); m.curve(face, y(H - P), y(H), 1, 1, 1.3, 0.6);
    if (L < 2) {
      m.use(white);
      for (let k = 0; k < face.length - 1; k++) {
        const s = edge(face[k], face[k + 1]);
        for (let f = 3.4 * 6; f < H - P - 1; f += L ? 10.2 : 3.4) m.wall(s, y(f), y(f + 0.6), 0.4);
      }
    }
    outline.push(...chain.slice(0, 4));
  }
  m.use(roof); m.cap(outline, y(H));
  const c = centroid(src);
  m.use(white); m.prism(rect(c, 0.5, 8, 7, 2), y(H), y(H + 4), roof);
}

function plazaPodium(m: Mesh) {
  const L = m.lod, y = (h: number) => m.base + h;
  const r = orient(simplify(PARTS.w190945744[0][2], L === 2 ? 3 : 0.8));
  m.seed = 0.23;
  // Four storeys of shops and ballrooms with a higher hotel wing along the south front.
  m.use(mall); m.prism(r, y(-2), y(15), roof, 0.7);
  const n: Vec2 = [0.6, 0.8];
  const wing = clipRing(r, 905, -1862, n[0], n[1]);
  if (wing.length > 2) {
    m.use(hotel); m.prism(wing, y(15), y(22), roof);
    m.use(crown, 1, 0.5); m.walls(grow(wing, 0.3), y(21), y(23));
    if (L < 2) { m.use(white); m.prism(rect([918, -1866], -0.64, 8, 5), y(22), y(26), roof); }
  }
}

function suitesTower(m: Mesh) {
  const L = m.lod, y = (h: number) => m.base + h, [[, H, t], [, D, d]] = PARTS.w47134210;
  m.seed = 0.44;
  m.use(deck); m.prism(orient(d), y(-2), y(D), garden, 0.7);
  const o = obb(t), F = frame(o.c, Math.atan2(o.u[1], o.u[0])), body = H - 5;
  const r = F.rect(0, 0, o.hu, o.hv);
  m.use(suites); m.prism(r, y(D), y(body), roof, 0.8);
  // Framed roof terrace with the pool.
  m.use(fin);
  for (const e of edges(r)) {
    m.box(e, 0, e.len, y(H - 1.5), y(H), -1, 0.4, L < 2);
    const n = L === 2 ? 2 : L === 1 ? 5 : 10;
    for (let i = 0; i < n; i++) {
      const s = (i * e.len) / n;
      if (L === 2) m.box(e, s, s + 1.5, y(D), y(H), -1, 0.4);
      else m.box(e, s, s + 0.5, y(D), y(H), 0, 0.9);
    }
  }
  m.use(suites); m.prism(F.rect(-o.hu * 0.4, 0, o.hu * 0.4, o.hv * 0.6), y(body), y(H - 1), roof);
  m.use(pool); m.cap(F.rect(o.hu * 0.45, 0, o.hu * 0.35, o.hv * 0.5), y(body + 0.3));
  // White sign on the top frame of the south-east and north-west faces.
  m.lights(sign, () => {
    for (const e of edges(r)) {
      if (Math.abs(e.n[0] * 0.6 + e.n[1] * 0.8) < 0.8) continue;
      const s0 = e.len * 0.3, out = L === 2 ? 0.6 : 1.1;
      m.wall(e, y(H - 3.4), y(H - 0.8), out, s0, s0 + 2.4);
      m.wall(e, y(H - 3), y(H - 1.2), out, s0 + 3.4, s0 + 12);
    }
  });
}

export function plaza(m: Mesh) { plazaTower(m); plazaPodium(m); suitesTower(m); }
