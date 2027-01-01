// Tanjong Rhu condominiums and the National Stadium dome across Kallang Basin.
import { obb, orient, simplify } from '../../../buildings/core/geom';
import { edges, frame, hull, rect, v3 } from './mesh';
import type { Mesh, Style, Vec2, Vec3 } from './mesh';
import { PARTS } from './parts';

const tiles: Style = { wall: 0xa4553c, kind: 3, cell: [2, 0.8] };
const flat: Style = { wall: 0x8a847a };
const strip: Style = { wall: 0xcfc2a8, glass: 0x4a4a48, cell: [2, 3.1], open: [0.7, 0.85], gloss: 0.3, lit: 0.9, warm: 0.9, wash: 0.9, washColor: 0xffb050, fit: { lit: 0.9, gain: 0.8 } };
const home = (wall: number, open: [number, number] = [0.62, 0.6]): Style =>
  ({ wall, glass: 0x3c4448, cell: [3.6, 3.1], open, gloss: 0.35, lit: 0.4, warm: 0.7, recess: 1, piers: [4, 0.15], wash: 0.22, washColor: 0xffc888, fit: { lit: 0.18, gain: 0.75, room: [3.6, 3.1], pane: 0.6 } });

interface Wing { c: Vec2; ang: number; hu: number; hv: number; h: number; gable?: boolean }

/** Steep gabled roof with wall-coloured ends. */
function gable(m: Mesh, w: Wing, y: number, rise: number, wall: Style) {
  const F = frame(w.c, w.ang), a = w.hu + 0.8, b = w.hv + 0.8;
  const r = F.rect(0, 0, a, b), mid = (p: Vec2, q: Vec2): Vec3 => [(p[0] + q[0]) / 2, y + rise, (p[1] + q[1]) / 2];
  const es = edges(r), along = (i: number) => Math.abs(es[i].t[0] * Math.cos(w.ang) + es[i].t[1] * Math.sin(w.ang)) > 0.7;
  for (let i = 0; i < 4; i++) {
    const e = es[i], prev = es[(i + 3) % 4], next = es[(i + 1) % 4];
    if (along(i)) { m.use(tiles); m.quad(v3(e.a, y), v3(e.b, y), mid(next.a, next.b), mid(prev.a, prev.b), 0, 0); }
    else { m.use(wall); m.tri(v3(e.a, y), v3(e.b, y), mid(e.a, e.b)); }
  }
}

/** Neighbouring stock blocks all stand 74 m, so mapped-low estates keep most of that height. */
const lift = (h: number) => 30 + h * 0.75;

/** A wing with a hipped tile roof and a smaller roof lantern. */
function wing(m: Mesh, w: Wing, st: Style, lantern = true) {
  const y = (h: number) => m.base + h, L = m.lod, F = frame(w.c, w.ang), r = F.rect(0, 0, w.hu, w.hv);
  const rise = Math.min(8, w.hv * 0.65);
  m.use(st); m.walls(r, y(-2), y(w.h), 0.65, 1, 1.5, 0.6);
  if (w.gable) { gable(m, w, y(w.h), w.hv * 1.1, { wall: st.wall }); return; }
  m.use(tiles); m.hip(w.c, w.ang, w.hu + 1.5, w.hv + 1.5, y(w.h), rise);
  if (L < 2) { m.use({ wall: st.wall }, 0.6); m.cap(F.rect(0, 0, w.hu + 1.5, w.hv + 1.5), y(w.h), true); }
  if (lantern) {
    const a = Math.max(3, w.hu * 0.45), b = Math.max(3, w.hv * 0.45), t = w.h + rise * 0.6 + 3;
    m.use(st); m.walls(F.rect(0, 0, a, b), y(w.h), y(t));
    m.use(tiles); m.hip(w.c, w.ang, a + 1, b + 1, y(t), 3);
  }
  if (L < 2) {
    m.use({ wall: st.wall });
    for (const e of edges(r)) {
      if (e.len < w.hv * 2 + 1 && w.hu > w.hv + 2) continue;
      const n = Math.max(1, Math.floor(e.len / 7.2));
      for (let i = 0; i < n; i++) {
        const s = ((i + 0.5) * e.len) / n;
        if (L === 0) for (let f = 6.2; f < w.h - 2; f += 3.1) m.box(e, s - 2.4, s + 2.4, y(f), y(f + 1.1), 0, 1.4, true);
        else m.box(e, s - 3.6, s - 2.8, y(3), y(w.h), 0, 1.2);
      }
    }
  }
}

/** Round turret with a steep tiled cone, floodlit at night. */
function turret(m: Mesh, c: Vec2, r: number, h: number, st: Style) {
  const y = (v: number) => m.base + v, seg = [12, 8, 6][m.lod];
  m.use(st); m.lathe(c, [[r, y(-2)], [r, y(h)]], seg);
  m.use({ ...tiles, wash: 0.8, washColor: 0xffb060 }); m.lathe(c, [[r + 0.8, y(h)], [r * 0.3, y(h + r * 2)], [0.01, y(h + r * 2.8)]], seg);
}

function fitted(id: string, h: number, k = 0.9): Wing {
  const o = obb(PARTS[id][0][2]);
  return { c: o.c, ang: Math.atan2(o.u[1], o.u[0]), hu: o.hu * k, hv: o.hv * k, h };
}

/** Follows the mapped outline, crowned by hipped roofs over its main masses. */
function block(m: Mesh, id: string, h: number, st: Style, caps: Wing[]) {
  const src = PARTS[id][0][2], r = m.lod === 2 ? hull(src) : orient(simplify(src, 1));
  m.use(st); m.prism(r, m.base - 2, m.base + h, flat, 0.65);
  for (const c of caps) wing(m, c, st, c.h > h + 3);
}

export function rhu(m: Mesh) {
  const cream = home(0xdccbaa), sand = home(0xd2bf9e, [0.7, 0.62]), pale: Style = { ...home(0xe6e2d8, [0.7, 0.66]), glass: 0x4a6078, gloss: 0.5 };
  // Parkshore: five linked towers around a garden court.
  m.seed = 0.12;
  const a = -0.04;
  m.use(sand); m.prism(m.lod === 2 ? hull(PARTS.w393593655[0][2]) : orient(simplify(PARTS.w393593655[0][2], 1.5)), m.base - 2, m.base + 10, { wall: 0x5d6b48 }, 0.7);
  const P: Wing[] = [
    { c: [1929, -1522], ang: a + Math.PI / 2, hu: 14, hv: 8, h: 44 },
    { c: [1937, -1495], ang: a, hu: 15, hv: 12, h: 48 },
    { c: [1967, -1512], ang: a, hu: 11, hv: 12, h: 44 },
    { c: [1984, -1534], ang: a, hu: 7, hv: 7, h: 40 },
    { c: [2007, -1526], ang: a + Math.PI / 2, hu: 18, hv: 8.5, h: 48 },
    { c: [2007, -1498], ang: a, hu: 8.5, hv: 9, h: 42 },
  ];
  P.forEach((w0, i) => { const w = { ...w0, h: lift(w0.h) }; m.seed = 0.12 + i * 0.11; wing(m, w.hu >= w.hv ? w : { ...w, ang: w.ang + Math.PI / 2, hu: w.hv, hv: w.hu }, sand, i % 2 === 1); });

  // Pebble Bay: stepped wings ending in a turret.
  m.seed = 0.37;
  block(m, 'w393593619', lift(30), cream, [{ c: [1916, -1594], ang: Math.PI / 2, hu: 11, hv: 7, h: lift(40) }]);
  wing(m, { c: [1934, -1587], ang: 0, hu: 10, hv: 6.5, h: lift(34) }, cream, false);
  turret(m, [1949, -1593], 6, lift(38), cream);

  // Sanctuary Green point towers.
  for (const [id, h0, s] of [['w393593644', 38, 0.51], ['w393593658', 50, 0.63], ['w393593602', 46, 0.77]] as const) {
    m.seed = s; const h = lift(h0);
    const w = fitted(id, h + 4, 0.8), F = frame(w.c, w.ang);
    // Paired gables over each tower.
    block(m, id, h, pale, [-1, 1].map((k) => ({ c: F.P(k * w.hu * 0.5, 0), ang: w.ang + Math.PI / 2, hu: w.hv, hv: w.hu * 0.5, h: w.h + k * 2, gable: true })));
    const o = obb(PARTS[id][0][2]);
    m.use(strip); m.walls(F.rect(0, o.hv * 0.9, 1.2, 1.5), m.base + 4, m.base + h);
  }

  // Costa Rhu: twin wings with a lit stair slot.
  m.seed = 0.88;
  wing(m, { c: [1491, -1462], ang: Math.PI / 2 + 0.06, hu: 11, hv: 7, h: 42 }, cream);
  wing(m, { c: [1509, -1463], ang: Math.PI / 2 + 0.06, hu: 9.5, hv: 6.5, h: 39 }, cream, false);
  m.use(strip); m.prism(rect([1500.5, -1462], 0.06, 3, 4), m.base, m.base + 40, flat);
}

export const STADIUM: Vec2 = [2376, -2371];

/** Shallow dome split by a dark central bay that opens toward the city, over a louvred skirt. */
export function stadium(m: Mesh) {
  const y = (h: number) => m.base + h, L = m.lod, R = 155, H = 82, N = [28, 18, 12][L], BAY = 0.3;
  m.seed = 0.5;
  const skin: Style = { wall: 0xdcdcd8, kind: 4, cell: [400, 6], open: [0.01, 0.12], wash: 0.1, washColor: 0xdfe6ff, fit: { fill: 0.6 } };
  const grey: Style = { wall: 0xa9a8a4, kind: 4, cell: [30, 400], open: [0.08, 0.01], wash: 0.08, washColor: 0xdfe6ff, fit: { fill: 0.6 } };
  const skirt: Style = { wall: 0xd0d0cc, glass: 0x30343a, cell: [40, 7], open: [0.92, 0.55], gloss: 0.2, lit: 0.4, warm: 0.4, zone: 1, gain: 0.5, recess: 0, fit: { lit: 0.4, gain: 0.15, room: [40, 7] } };
  const bay: Style = { wall: 0x8a8e94, glass: 0x1e232a, cell: [400, 28], open: [1, 0.86], gloss: 0.3, lit: 0.6, warm: 0.3, zone: 1, gain: 0.35, recess: 0, wash: 0.1, washColor: 0xc8d8ff, fit: { lit: 0.3, gain: 0.1, room: [40, 28] } };
  // Axis points south-west, toward the city.
  const ax = -Math.SQRT1_2, az = Math.SQRT1_2;
  const P = (u: number, v: number): Vec3 => {
    const r2 = Math.min(1, u * u + v * v), h = 4 + (H - 4) * Math.sqrt(1 - r2);
    return [STADIUM[0] + (ax * u - az * v) * R, y(h), STADIUM[1] + (az * u + ax * v) * R];
  };
  const nrm = (p: Vec3): Vec3 => {
    const dx = (p[0] - STADIUM[0]) / (R * R), dz = (p[2] - STADIUM[1]) / (R * R), dy = (p[1] - y(4)) / ((H - 4) * (H - 4)), l = Math.hypot(dx, dy, dz);
    return [dx / l, dy / l, dz / l];
  };
  /** Patch between v0 and v1, spanning the full chord in u. */
  const patch = (v0: number, v1: number, nv: number, pick: (u: number, v: number) => Style) => {
    const at = (i: number, j: number): [number, number] => {
      const v = v0 + ((v1 - v0) * j) / nv, c = Math.sqrt(Math.max(0, 1 - v * v));
      return [c * Math.sin(((i / N) - 0.5) * Math.PI), v];
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < nv; j++) {
      const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      m.use(pick((q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2));
      const k = m.pos.length / 3;
      for (const [u, v] of q) { const p = P(u, v); m.vert(p, nrm(p), v * R, u * R); }
      m.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
  };
  const side = (u: number, v: number) => { const r = Math.hypot(u, v); return r > 0.86 ? skirt : Math.abs(v) > 0.62 || r > 0.8 ? grey : skin; };
  const nv = Math.max(4, N >> 1);
  patch(-1, -BAY, nv, side); patch(BAY, 1, nv, side);
  patch(-BAY, BAY, 2, () => bay);
  // Podium ring.
  m.use({ wall: 0x9a9da0, glass: 0x30363c, cell: [10, 8], open: [0.8, 0.6], gloss: 0.4, lit: 0.6, warm: 0.4, zone: 2, fit: { lit: 0.5, gain: 0.8 } });
  m.lathe(STADIUM, [[R + 10, y(-4)], [R + 10, y(6)], [R - 4, y(6)]], N * 2);
}
