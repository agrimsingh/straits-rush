// Podium, working deck, climbing cores and luffing tower cranes.
import { safeInset } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { SIDES, frameOn } from '../../api';
import { F, FALL, L15, L16, L34, M, PODIUM, beam, block, bx, flood, frames, hash, lerp3, lvl, plan, rc, ring, w3 } from './kit';
import type { Kit } from './kit';
import { CORES, HOTEL_RING, PODIUM_RING, TOWER_RING, ZONES } from './layout';

export function podium(k: Kit) {
  const { m, lod, g } = k, r = ring(PODIUM_RING);
  m.use(M.void); m.prism(safeInset(r, lod === 2 ? 0 : 2), g - 1, g + PODIUM, false);
  m.use(M.deck); m.cap(r, g + PODIUM);
  frames(r).forEach((f, i) => {
    if (lod === 2) { m.use(M.rawDark); rc(k, f, 0, -1, f.len, PODIUM, 0.1); return; }
    // open car-park decks, partly sheeted
    for (let j = 0; j < 5; j++) {
      const h = j * 5;
      m.use(M.raw); bx(k, f, 0, h + 4.2, -2, f.len, h + 5, 0, SIDES.front | SIDES.bottom);
      if (j > 0) { m.use(j === 1 ? M.pier2 : M.raw); rc(k, f, 0, h, f.len, h + 1.3, 0); }
    }
    const n = Math.max(1, Math.round(f.len / 9));
    for (let j = 0; j < n; j++) {
      const s = (f.len * j) / n, t = (f.len * (j + 1)) / n, q = hash(i, j, 4);
      m.use(M.raw); bx(k, f, s, 0, -1.2, s + 1.2, PODIUM, 0.1, SIDES.front | SIDES.left | SIDES.right);
      if (q < 0.35) { m.use(M.nets[j % 4]); rc(k, f, s + 1.2, 5, t, 15 + Math.floor(q * 20), 0.15); }
      else if (q < 0.5) { m.use(M.pier2); rc(k, f, s + 1.2, 10, t, PODIUM, 0.05); }
      else if (q > 0.85) { m.use(M.work); rc(k, f, s + 1.2, 1.3, t, 4.2, -1.9); }
    }
    m.use(f.n[1] < 0.3 ? M.hoard : M.hoard2); bx(k, f, 0, -1, 1, f.len, 4.2, 1.3, SIDES.front | SIDES.top);
  });
  // site cabins and material stacks on the podium roof
  if (lod < 2) {
    for (let j = 0; j < 6; j++) { m.use(j % 3 ? M.cabin : M.blue); block(k, -24 + (j % 3) * 7, 12 + Math.floor(j / 3) * 14, -18 + (j % 3) * 7, 24 + Math.floor(j / 3) * 14, PODIUM, PODIUM + 3 + (j % 2) * 3); }
    for (let j = 0; j < 5; j++) { m.use(j % 2 ? M.form : M.steel); block(k, 4 + j * 13, 64, 12 + j * 13, 70, PODIUM, PODIUM + 1.5 + (j % 3)); }
  }
}

export function shell(k: Kit) {
  const { m, lod, g } = k, T = ring(TOWER_RING), H = ring(HOTEL_RING);
  m.use(M.deck); m.cap(H, g + L15);
  if (lod < 2) {
    // closed backing behind the recesses
    m.use(M.void); m.prism(safeInset(T, 2.6), g + L15, g + lvl(39), false);
    m.use(M.soffit); m.cap(T, g + L16, true); m.cap(T, g + lvl(35), true);
    m.use(M.deck); m.cap(T, g + L34);
  }
  // working deck: the east pour trails by one floor
  const d0 = lvl(ZONES[0].deck), d2 = lvl(ZONES[2].deck);
  m.use(M.deck); m.cap(T, g + d2);
  const west: Vec2[] = [[0, 0], [72, 0], [75, 3], [75, 10], [54.4, 10], [54.4, 13.3], [45.8, 13.3], [45.8, 27.1], [28, 27.1], [28, 59.7], [17.4, 59.7], [17.4, 50.8], [10.8, 50.8], [10.8, 59.7], [0, 59.7]];
  m.use(M.raw); m.prism(ring(west), g + d2, g + d0, false);
  m.use(M.form); m.cap(ring(west), g + d0);

  // column starters and stacked formwork
  if (lod < 2) {
    const spots: [number, number, number][] = [];
    for (let u = 4; u < 72; u += 6.5) spots.push([u, 3, u < 68 ? d0 : d2], [u, 8, u < 68 ? d0 : d2]);
    for (let v = 22; v < 57; v += 6.5) spots.push([4, v, d0], [23, v, d0], [66, v, d2], [72, v, d2]);
    spots.forEach(([u, v, h], i) => {
      const q = hash(i, 61);
      if (q < 0.55) { m.use(q < 0.3 ? M.rust : M.raw); block(k, u - 0.5, v - 0.5, u + 0.5, v + 0.5, h, h + 2 + q * 4, true); }
      else if (q < 0.75) { m.use(M.form); block(k, u - 2, v - 1.5, u + 2, v + 1.5, h, h + 1); }
      else if (q < 0.85) { m.use(M.nets[i % 4]); block(k, u - 2.5, v - 1, u + 2.5, v + 1, h, h + 3.2); }
    });
  }

  // climbing core formwork
  for (const [u0, v0, u1, v1, up] of CORES) {
    const t = d0 + up * F;
    m.use(flood(M.core, 0.1)); block(k, u0, v0, u1, v1, d2, t, false);
    m.use(flood(M.formBox, 0.08)); block(k, u0 - 1, v0 - 1, u1 + 1, v1 + 1, t - 2, t + 5, true, lod < 2);
    if (lod < 2) {
      m.use(M.formBlue); block(k, u0 - 1.1, v0 - 1.1, u1 + 1.1, v1 + 1.1, t + 1, t + 2, false);
      if (up === 3) {
        m.use(M.red); block(k, (u0 + u1) / 2 - 0.4, (v0 + v1) / 2 - 0.4, (u0 + u1) / 2 + 0.4, (v0 + v1) / 2 + 0.4, t + 5, t + 13);
        beam(m, w3(k, (u0 + u1) / 2, t + 13, (v0 + v1) / 2), w3(k, (u0 + u1) / 2 + 9, t + 17, (v0 + v1) / 2 + 4), 0.7, 0.5);
      }
    }
  }
  // work lights on the deck
  for (const [u, v, h] of [[40, 5, d0], [22, 50, d0], [70, 48, d2], [70, 14, d2]] as const) {
    m.use(M.lamp); block(k, u - 0.6, v - 0.6, u + 0.6, v + 0.6, h + 9, h + 10, true, true);
    if (lod < 2) { m.use(M.steel); block(k, u - 0.15, v - 0.15, u + 0.15, v + 0.15, h, h + 9, false); }
  }
}

interface Crane { u: number; v: number; top: number; yaw: number; luff: number; tie: Vec2 }
/** Two masts on the Shenton Lane face and one in the courtyard mouth. Yaw in plan degrees from +u. */
const CRANES: Crane[] = [
  { u: -4.5, v: 16, top: 190, yaw: 350, luff: 58, tie: [0, 16] },
  { u: -4.5, v: 44, top: 178, yaw: 150, luff: 74, tie: [0, 44] },
  { u: 50, v: 55, top: 184, yaw: 20, luff: 66, tie: [54.6, 55] },
];

function lattice(k: Kit, a: Vec3, b: Vec3, w0: number, w1: number, step: number, side: Vec3) {
  const { m } = k, len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.round(len / step));
  const d: Vec3 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len];
  const o: Vec3 = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]];
  const C4 = (t: number, i: number): Vec3 => {
    const p = lerp3(a, b, t), w = (w0 + (w1 - w0) * t) / 2, x = i === 0 || i === 3 ? -w : w, y = i < 2 ? -w : w;
    return [p[0] + side[0] * x + o[0] * y, p[1] + side[1] * x + o[1] * y, p[2] + side[2] * x + o[2] * y];
  };
  const ch = k.lod ? 0.7 : 0.35;
  for (let i = 0; i < 4; i++) beam(m, C4(0, i), C4(1, i), ch, ch, 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < 4; i++) {
    if (k.lod && i % 2) continue;
    beam(m, C4(j / n, (i + (j % 2)) % 4), C4((j + 1) / n, (i + 1 - (j % 2)) % 4), ch * 0.65, ch * 0.65, 3);
  }
}

export function cranes(k: Kit) {
  const { m, lod } = k;
  for (const c of CRANES) {
    const base = w3(k, c.u, PODIUM, c.v), head = w3(k, c.u, c.top, c.v);
    const A = (c.yaw * Math.PI) / 180, dir = plan(c.u + Math.cos(A), c.v + Math.sin(A)), o = plan(c.u, c.v);
    const fw: Vec2 = [dir[0] - o[0], dir[1] - o[1]], sd: Vec3 = [-fw[1], 0, fw[0]];
    const P = (s: number, h: number, l = 0): Vec3 => [head[0] + fw[0] * s + sd[0] * l, head[1] + h, head[2] + fw[1] * s + sd[2] * l];
    const f = frameOn([head[0], head[2]], [head[0] + fw[0], head[2] + fw[1]]);

    m.use(M.red);
    if (lod === 2) block(k, c.u - 1, c.v - 1, c.u + 1, c.v + 1, PODIUM, c.top, false);
    else if (lod === 1) lattice(k, base, head, 2.6, 2.6, 9, [1, 0, 0]);
    else lattice(k, base, head, 2.6, 2.6, 3.2, [1, 0, 0]);
    if (lod < 2) {
      m.use(M.steel);
      for (let h = 45; h < 150; h += 25) beam(m, w3(k, c.u, h, c.v), w3(k, c.tie[0], h, c.tie[1]), 0.6);
    }
    // machinery deck, counterweight, cab and A-frame
    m.use(M.jibDark); bx(k, f, -8, c.top, -1.8, 3, c.top + 1.6, 1.8, FALL | SIDES.back);
    m.use(M.raw); bx(k, f, -8.5, c.top + 1.6, -1.8, -5.5, c.top + 5, 1.8, FALL | SIDES.back);
    if (lod < 2) {
      m.use(M.jib); bx(k, f, 1, c.top + 1.6, 1.2, 3.4, c.top + 4, 3, FALL | SIDES.back);
      m.use(M.green);
      for (const l of [-1.3, 1.3]) { beam(m, P(-6, 1.6, l), P(-1, 13, l * 0.5), 0.6); beam(m, P(1, 1.6, l), P(-1, 13, l * 0.5), 0.6); }
    }
    const L = (c.luff * Math.PI) / 180, J = 48, tip = P(2.5 + Math.cos(L) * J, 2 + Math.sin(L) * J), foot = P(2.5, 2);
    m.use(M.jib);
    if (lod === 2) beam(m, foot, tip, 1.6, 1, 3);
    else if (lod === 1) lattice(k, foot, tip, 2.2, 1.1, 6, sd);
    else lattice(k, foot, tip, 2.2, 1, 3.5, sd);
    if (lod === 0) { m.use(M.steel); beam(m, P(-1, 13), lerp3(foot, tip, 0.85), 0.15, 0.15, 3); }
    m.use(M.beacon);
    const s = lod === 2 ? 0.8 : 0.5;
    m.prism([[tip[0] - s, tip[2] - s], [tip[0] + s, tip[2] - s], [tip[0] + s, tip[2] + s], [tip[0] - s, tip[2] + s]], tip[1], tip[1] + 2 * s, true, true);
    // floodlight under the machinery deck
    m.use(M.lamp); bx(k, f, 0, c.top - 0.8, -0.6, 1.2, c.top, 0.6, FALL | SIDES.back);
  }
}

/** Hoist mast on the south-east face. */
export function hoist(k: Kit) {
  const { m, lod } = k;
  if (lod === 2) return;
  m.use(M.jibDark); block(k, 76.2, 44, 77.4, 45.2, PODIUM, lvl(37), true);
  m.use(M.cabin); block(k, 75.6, 45.4, 78, 48.6, 96, 99, true, true);
}
