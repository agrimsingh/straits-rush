/** Low-detail distant ships and airliners. Ships are modelled 200 m long; the bow faces -Z. */
import * as THREE from 'three';
import { Rng } from '../../../core/rng';
import { UV } from './atlas';
import { Builder, Rig, Role } from './mesh';

type V3 = [number, number, number];
export const SHIP_MODEL_LEN = 200;
/** Occupancy slot that selects one ship variant's cargo. */
export const shipSlot = (k: number) => 0.2 + k * 0.3;
/** Lamp positions on the ship model, for glows. */
export const SHIP_LAMPS: V3[] = [[0, 27, -90], [0, 42, 70], [0, 22, -40], [0, 22, 10]];

export function shipGeometry(): THREE.BufferGeometry {
  const b = new Builder(); b.tex = UV.white; b.rig = Rig.Ship;
  const r = new Rng(31), D = 12, hz = 64;
  // z, half beam, sheer lift
  const plan: [number, number, number][] = [[-102, 0.3, 3], [-93, 7, 2.3], [-76, 13.5, 0.9], [-58, 16, 0], [72, 16, 0], [98, 10, 0.5]];
  const pt = ([z, w, l]: [number, number, number], y: number, s: number): V3 => {
    const k = Math.max(0, (D - y) / 18), bow = Math.max(0, (-70 - z) / 32), stern = Math.max(0, (z - 80) / 18);
    return [s * w * (1 - 0.12 * k - 0.3 * k * bow), y + l * (1 - k), z + bow * k * 8 - stern * k * 10];
  };
  const side = (y0: number, y1: number) => {
    for (const s of [1, -1]) { const o = s > 0 ? [...plan].reverse() : plan; b.grid([y0, y1].map((y) => o.map((p) => pt(p, y, s)))); }
    const e = plan[plan.length - 1]; b.quad(pt(e, y0, -1), pt(e, y0, 1), pt(e, y1, 1), pt(e, y1, -1));
  };
  b.m(0x6a2c24, 0.7); side(-6, 3);
  b.m(0xa0a0a0, 0.6, { role: Role.Paint }); side(3, D);
  b.m(0x6e5a50, 0.8, { cover: 0.75 });
  b.grid([...plan].reverse().map((p) => [pt(p, D, -1), pt(p, D, 1)]));

  // Accommodation: stepped white block with bridge wings.
  const white = () => b.m(0xcfcbc2, 0.6, { cover: 0.5 });
  white(); b.box(-12, D, hz, 12, D + 8, hz + 16); b.box(-10, D + 8, hz + 1, 10, D + 20, hz + 13);
  b.box(-16, D + 20, hz + 2, 16, D + 23.5, hz + 9, 0);
  b.m(0x3a3c40, 0.4, { role: Role.Cells, glow: 1.4 });
  b.box(-10.2, D + 9, hz + 0.8, 10.2, D + 19.5, hz + 13.2, 3); b.box(-16.2, D + 21.3, hz + 1.8, 16.2, D + 22.8, hz + 9.2, 3);
  b.m(0x9a9a9a, 0.6, { role: Role.Paint }); b.box(-2.6, D + 8, hz + 14, 2.6, D + 27, hz + 20);
  b.m(0x2a2a2a, 0.6); b.box(-2.7, D + 25, hz + 13.9, 2.7, D + 27.2, hz + 20.1, 3);
  // Masts under the lights.
  b.m(0xb0aca4, 0.6); b.box(-0.5, D, -90.5, 0.5, 27, -89.5, 3); b.box(-0.5, D + 23, 69.5, 0.5, 42, 70.5, 3);
  for (const z of [-40, 10]) b.box(14.6, D, z - 0.4, 15.4, 22, z + 0.4, 3);
  b.m(0xffe0b0, 0.5, { role: Role.Nav, glow: 4 });
  b.cbox(0, 27, -90, 1.6, 1.6, 1.6, 3); b.cbox(0, 42, 70, 1.6, 1.6, 1.6, 3);
  for (const z of [-40, 10]) b.cbox(15, 22, z, 1.6, 1.4, 1.6, 3);

  // Container ship.
  b.occ = shipSlot(0);
  b.m(0x808080, 0.8, { role: Role.Cargo, cover: 0.25 });
  for (let z = -75; z < 50; z += 26) { const h = D + 2.6 * (3 + r.int(0, 3)); b.box(-14, D, z, 14, h, z + 24); }
  b.box(-12, D, 86, 12, D + 8, 95);
  // Tanker.
  b.occ = shipSlot(1);
  b.m(0x8f8a80, 0.7, { cover: 0.6 }); b.box(-2, D, -80, 2, D + 2, hz); b.box(-12, D, -8, 12, D + 2.5, 2);
  // Bulk carrier with deck cranes.
  b.occ = shipSlot(2);
  for (let z = -72; z < 30; z += 34) { b.m(0x7a3a2e, 0.7, { cover: 0.5 }); b.box(-10, D, z, 10, D + 2.5, z + 26); }
  b.m(0xb8a878, 0.7, { cover: 0.4 });
  for (let z = -42; z < 40; z += 34) { b.box(-1.4, D, z - 1.4, 1.4, D + 14, z + 1.4, 3); b.tube([0, D + 12, z], [0, D + 9, z - 20], 0.9, 0.6, 3); }
  b.occ = 0;
  return b.build();
}

export function planeGeometry(): THREE.BufferGeometry {
  const b = new Builder(); b.tex = UV.white; plane(b); return b.build();
}
function plane(b: Builder) {
  b.m(0xd8d8d6, 0.4);
  const prof: [number, number, number, number][] = [[-32, 0.4, 0.4, -0.8], [-29, 2, 2, -0.4], [-24, 3, 3.1, 0], [16, 3, 3.1, 0], [32, 0.5, 0.7, 2]];
  const N = 10;
  b.grid(prof.map(([z, rx, ry, y]) => Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return [Math.sin(a) * rx, y - Math.cos(a) * ry, z] as V3; })));
  const wing = (root: V3, rootC: number, tip: V3, tipC: number, t: number) => {
    for (const s of [1, -1]) {
      const A: V3 = [s * root[0], root[1], root[2]], B: V3 = [s * tip[0], tip[1], tip[2]], C: V3 = [s * tip[0], tip[1], tip[2] + tipC], D: V3 = [s * root[0], root[1], root[2] + rootC];
      const up = (p: V3, d = t): V3 => [p[0], p[1] + d, p[2]];
      const q = (p: V3, a: V3, c: V3, d: V3) => (s > 0 ? b.quad(p, a, c, d) : b.quad(p, d, c, a));
      q(up(D), up(C, t / 3), up(B, t / 3), up(A)); q(A, B, C, D); q(A, up(A), up(B, t / 3), B);
    }
  };
  b.m(0xb4b8bc, 0.45);
  wing([2, -1.5, -8], 13, [31, 1.5, 12], 2.5, 1); wing([1, 1.2, 22], 7, [11, 2, 30], 2.4, 0.5);
  b.m(0x2a3866, 0.45);
  b.quad([0.4, 2.5, 29], [0.4, 2.5, 17], [0.2, 14, 30], [0.2, 14, 34]);
  b.quad([-0.4, 2.5, 17], [-0.4, 2.5, 29], [-0.2, 14, 34], [-0.2, 14, 30]);
  for (const s of [1, -1]) {
    // Wing leading edge at x 10.5 is near z -2.1, y -0.6.
    b.m(0x9aa0a8, 0.4); b.tube([s * 10.5, -3.0, -6.5], [s * 10.5, -3.0, -0.5], 1.8, 1.3, 8, true);
    b.m(0xb4b8bc, 0.45); b.box(s * 10.5 - 0.25, -2.0, -3.5, s * 10.5 + 0.25, -0.4, 1.5, 0);
  }
  b.m(0xff2a18, 0.4, { role: Role.Nav, glow: 6 }); b.cbox(-31, 1.7, 13, 0.4, 0.4, 0.4, 0);
  b.m(0x30e070, 0.4, { role: Role.Nav, glow: 6 }); b.cbox(31, 1.7, 13, 0.4, 0.4, 0.4, 0);
  b.m(0xfff4e0, 0.4, { role: Role.Nav, glow: 8 }); for (const s of [1, -1]) b.cbox(s * 4, -1.3, -6.8, 0.5, 0.5, 0.5, 0);
}

/** Slots inside the shared harbour batch. */
export const HARBOUR_SLOT = { plane: 0.2, ferry: 0.5, cruise: 0.8 };
export const CRUISE_MODEL_LEN = 280;

type Plan = [number, number][];
/** Hull and superstructure prism from a plan of [z, half beam] running bow to stern. */
function slab(b: Builder, plan: Plan, y0: number, y1: number, inset = 0, rake = 0, top = true) {
  const L = plan[plan.length - 1][0] - plan[0][0];
  const lo = (p: [number, number], s: number): V3 => [s * p[1], y0, p[0]];
  const hi = (p: [number, number], s: number): V3 => [s * Math.max(0.05, p[1] - inset), y1, p[0] + rake * Math.max(0, 1 - (p[0] - plan[0][0]) / (L * 0.3))];
  for (const s of [1, -1]) { const o = s > 0 ? [...plan].reverse() : plan; b.grid([[...o.map((p) => lo(p, s))], o.map((p) => hi(p, s))]); }
  const a = plan[0], e = plan[plan.length - 1];
  b.quad(lo(e, -1), lo(e, 1), hi(e, 1), hi(e, -1));
  b.quad(lo(a, 1), lo(a, -1), hi(a, -1), hi(a, 1));
  if (top) b.grid([...plan].reverse().map((p) => [hi(p, -1), hi(p, 1)]));
}
const hullPlan = (len: number, w: number, z0 = -len / 2, bow = 0.3, tip = 0.08): Plan => {
  const out: Plan = [];
  for (const u of [0, 0.15, 0.35, 0.6, 1]) out.push([z0 + len * bow * u, w * (tip + (1 - tip) * Math.sin((u * Math.PI) / 2) ** 0.8)]);
  out.push([z0 + len * 0.94, w], [z0 + len, w * 0.88]);
  return out;
};
const grow = (p: Plan, d: number): Plan => p.map(([z, w], i) => [z + (i === 0 ? -d : i === p.length - 1 ? d : 0), w + d]);

/** Shaped hull: flared, raked bow and a rising sheer. `sec` rows are [y, width scale, bow setback]. */
function hull(b: Builder, plan: Plan, sec: [number, number, number][], lift: number, top: boolean) {
  const z0 = plan[0][0], L = plan[plan.length - 1][0] - z0;
  const pt = ([z, w]: [number, number], [y, k, back]: [number, number, number], s: number): V3 => {
    const f = Math.max(0, 1 - (z - z0) / (L * 0.35));
    return [s * w * (k - (1 - k) * f), y + lift * f * f * (k > 0.97 ? 1 : 0.3), z + back * f];
  };
  for (const s of [1, -1]) { const o = s > 0 ? [...plan].reverse() : plan; b.grid(sec.map((r) => o.map((p) => pt(p, r, s)))); }
  const a = plan[0], e = plan[plan.length - 1];
  b.grid(sec.map((r) => [pt(e, r, -1), pt(e, r, 1)])); b.grid(sec.map((r) => [pt(a, r, 1), pt(a, r, -1)]));
  if (top) { const r = sec[sec.length - 1]; b.grid([...plan].reverse().map((p) => [pt(p, r, -1), pt(p, r, 1)])); }
}
/** Open railing along a polyline. */
function railing(b: Builder, pts: V3[], h: number, t: number, step: number) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], c = pts[i + 1], up = (p: V3, d: number): V3 => [p[0], p[1] + d, p[2]];
    for (const d of [h, h * 0.5]) { b.quad(up(a, d - t), up(c, d - t), up(c, d + t), up(a, d + t)); b.quad(up(c, d - t), up(a, d - t), up(a, d + t), up(c, d + t)); }
    const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / step));
    for (let k = 0; k <= n; k++) { const u = k / n, p: V3 = [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u, a[2] + (c[2] - a[2]) * u]; if (k < n) b.box(p[0] - t, p[1], p[2] - t, p[0] + t, p[1] + h, p[2] + t, 3); }
  }
}

/** Catamaran island ferry, 26 m, after the boats that leave Marina South Pier for the southern islands. */
function ferry(b: Builder) {
  b.occ = HARBOUR_SLOT.ferry; b.rig = Rig.Flat;
  const BLUE = 0x24408a, WHITE = 0xdcdcd6, GOLD = 0xc8922a, D = 2.3;
  const white = () => b.m(WHITE, 0.5), blue = () => b.m(BLUE, 0.45);
  const glass = (g = 0.9) => b.m(0x1e262c, 0.15, { role: Role.Panes, glow: g });
  const ring = (c: V3, ax: 'x' | 'z') => { b.m(0xd8602a, 0.5); b.torus(c, 0.36, 0.09, ax, 8, 3); };
  // Twin hulls.
  for (const s of [-1, 1]) {
    const i0 = b.count, P = hullPlan(26, 1.05, -13, 0.2, 0.3);
    b.m(0x9aa0a4, 0.6); hull(b, P, [[-1, 0.85, 2.2], [0.3, 0.95, 1.6]], 0, false);
    blue(); hull(b, P, [[0.3, 0.95, 1.6], [1.4, 1, 0.8], [D, 1, 0]], 0.4, false);
    b.m(0x4a5c78, 0.7); hull(b, P, [[D, 1, 0]], 0.4, true);
    for (let i = i0 * 3; i < b.pos.length; i += 3) b.pos[i] += s * 2.45;
    // White and gold flash on the outer side.
    const x = s * 3.53, flash = (z0: number, z1: number, k: number, o: number) => b.face([s, 0, 0], [x + s * o, 0.9, z0], [x + s * o, 0.9, z1], [x + s * o, D, z1 + k], [x + s * o, D, z0 + k]);
    white(); flash(-3.6, -1.2, 0.9, 0);
    b.m(GOLD, 0.5); flash(-2.9, -1.9, 0.9, 0.02);
    b.m(0x1c1c1e, 0.8);
    for (const z of [-5, 1, 4, 7, 10]) b.torus([s * 3.6, 1.75, z], 0.3, 0.12, 'x', 8, 3);
    b.box(s * 3.5, 2.05, -5, s * 3.58, 2.2, 11.4, 0);
  }
  // Bridging deck.
  b.m(0x8c9094, 0.7); b.box(-3.0, 1.6, -10.5, 3.0, D - 0.05, 12.6, 2);
  blue(); b.box(-2.6, 1.9, -10.6, 2.6, D + 0.15, -10.4, 1);
  b.m(0x4a5c78, 0.7); b.face([0, 1, 0], [-3.0, D - 0.02, -10.5], [3.0, D - 0.02, -10.5], [3.0, D - 0.02, 12.6], [-3.0, D - 0.02, 12.6]);
  // Main saloon with a forward-leaning front.
  const W = 3.1, z0 = -7.2, z1 = 10.5, T = 5.0;
  white(); b.box(-W, D, z0, W, 3.1, z1, 3);
  const band = (y0: number, y1: number, f0: number, f1: number) => {
    b.face([0, 0, -1], [-W, y0, f0], [W, y0, f0], [W, y1, f1], [-W, y1, f1]);
    b.face([0, 0, 1], [-W, y0, z1], [W, y0, z1], [W, y1, z1], [-W, y1, z1]);
    for (const s of [-1, 1]) b.face([s, 0, 0], [s * W, y0, f0], [s * W, y0, z1], [s * W, y1, z1], [s * W, y1, f1]);
  };
  b.m(GOLD, 0.5); band(3.1, 3.25, z0, z0 - 0.06);
  glass(); band(3.25, 4.3, z0 - 0.06, z0 - 0.5);
  b.m(GOLD, 0.5); band(4.3, 4.45, z0 - 0.5, z0 - 0.56);
  white(); band(4.45, T, z0 - 0.56, z0 - 0.7);
  b.face([0, 1, 0], [-W, T, z0 - 0.7], [W, T, z0 - 0.7], [W, T, z1], [-W, T, z1]);
  // Solid piers, boarding doors and a raised brow over the front windows.
  for (const s of [-1, 1]) {
    white(); for (const [a, c] of [[-4.6, -2.6], [4.6, 5.4], [9.6, z1]]) b.box(s * W, 3.0, a, s * (W + 0.03), 4.6, c, 3);
    b.m(0x4a5058, 0.4); b.box(s * W, D, -4.1, s * (W + 0.05), 4.3, -3.1, 3);
    for (const z of [-6.6, -5.4]) ring([s * (W + 0.1), 2.75, z], 'x');
  }
  white(); b.box(-W, T, z0 - 0.7, W, T + 0.5, -3.5);
  b.m(0x30363c, 0.4); b.box(-0.7, D, z1, 0.7, 4.3, z1 + 0.05, 3);
  for (const x of [-2, 0, 2]) ring([x, 2.75, z0 - 0.1], 'z');
  // Wheelhouse.
  const U: Plan = [[-5.2, 1.1], [-4.6, 1.6], [-1.8, 1.6]];
  white(); slab(b, U, T, 6.0, 0, 0, false);
  glass(0.7); slab(b, U, 6.0, 6.9, 0, -0.3, false);
  white(); slab(b, grow([[-5.5, 1.1], [-4.9, 1.6], [-1.8, 1.6]], 0.15), 6.9, 7.1);
  // Mast with radar and lights.
  b.m(0xd0d0d0, 0.5); b.tube([0, T, -1.2], [0, 9.4, -0.6], 0.22, 0.08, 5); b.box(-1.3, 8.2, -0.9, 1.3, 8.32, -0.75, 0);
  b.m(0x333333, 0.5); b.box(-1.0, 7.6, -1.4, 1.0, 7.75, -1.15, 0);
  b.m(0xc02828, 0.7); b.card([0, 8.4, -0.7], [0, 8.4, 0.2], [0, 9.0, 0.2], [0, 9.0, -0.7]);
  b.m(0xfff0dc, 0.4, { role: Role.Nav, glow: 3 }); b.cbox(0, 9.5, -0.6, 0.2, 0.2, 0.2, 0);
  b.m(0xff2a18, 0.4, { role: Role.Nav, glow: 3 }); b.cbox(-1.7, 6.2, -3.5, 0.2, 0.2, 0.3, 3);
  b.m(0x30e070, 0.4, { role: Role.Nav, glow: 3 }); b.cbox(1.7, 6.2, -3.5, 0.2, 0.2, 0.3, 3);
  // Open upper deck under a blue canopy.
  blue();
  for (const s of [-1, 1]) b.box(s * 3.0, T, 0, s * W, T + 1.0, z1, 1);
  b.box(-W, T, z1 - 0.1, W, T + 1.0, z1, 1);
  b.m(0x2c3a5c, 0.7); b.box(-2.8, T + 2.3, 0.6, 2.8, T + 2.5, 10, 0); blue();
  for (const z of [1.6, 3.6, 5.6, 7.6]) for (const s of [-1, 1]) b.box(s * 0.6, T, z, s * 2.6, T + 0.45, z + 0.5);
  b.m(0xc4c8cc, 0.4, { metal: 0.4 });
  for (const s of [-1, 1]) for (const z of [1, 5.3, 9.6]) b.box(s * 2.7 - 0.05, T, z - 0.05, s * 2.7 + 0.05, T + 2.3, z + 0.05, 3);
  for (const s of [-1, 1]) {
    railing(b, [[s * 3.05, T, -3.4], [s * 3.05, T, 0]], 1, 0.04, 1.7);
    railing(b, [[s * 3.3, D, z1], [s * 3.3, D, 12.6], [0, D, 12.6]], 1, 0.04, 2.2);
    railing(b, [[s * 3.35, D + 0.05, -7], [s * 3.2, D + 0.2, -9.5], [s * 2.8, D + 0.3, -12.2]], 0.9, 0.04, 2);
    for (const z of [3, 7]) ring([s * (W + 0.1), T + 0.55, z], 'x');
  }
  b.m(0xc4c8cc, 0.4, { metal: 0.4 }); railing(b, [[-2, D, -10.4], [2, D, -10.4]], 1, 0.04, 2);
  b.m(0xeeeeea, 0.5); for (const s of [-1, 1]) b.tube([s * 2.5, T + 0.35, -1.6], [s * 2.5, T + 0.35, -0.3], 0.32, 0.32, 6, true);
}

/** Cruise ship, 280 m, after the large ships that berth at Marina Bay Cruise Centre. */
function cruise(b: Builder) {
  b.occ = HARBOUR_SLOT.cruise; b.rig = Rig.Ship;
  const W = 18, white = (c = 0.35) => b.m(0xe2e0da, 0.5, { cover: c });
  const P = hullPlan(282, W, -144, 0.3, 0.02);
  b.m(0x6a2a24, 0.6); hull(b, P, [[-6, 0.9, 26], [1.5, 0.95, 20]], 0, false);
  b.m(0xa8b8cc, 0.5, { role: Role.Plate, cover: 0.3 }); hull(b, P, [[1.5, 0.95, 20], [7, 0.98, 14]], 2, false);
  b.m(0xb4c2d2, 0.5, { role: Role.Plate, cover: 0.35 }); hull(b, P, [[7, 0.98, 14], [14, 1, 7], [20, 1, 0]], 2, true);
  // Porthole rows.
  b.m(0x2a3038, 0.3, { role: Role.Cells, glow: 1.2 });
  for (const y of [9, 13]) b.box(-W - 0.1, y, -58, W + 0.1, y + 0.9, 120, 7);
  // Promenade deck with a dark recess for the lifeboats.
  white(); slab(b, hullPlan(246, 14.5, -112, 0.12, 0.4), 20, 26, 0, 2, false);
  b.m(0x3a3e44, 0.7, { role: Role.Cells, glow: 0.8 }); b.box(-14.7, 20.5, -80, 14.7, 25.5, 110, 7);
  for (const s of [-1, 1]) for (let z = -66; z < 90; z += 15.5) {
    b.m(0xd8a020, 0.5, { cover: 0.4 }); b.blob([s * 16.8, 22.5, z], 2.0, 1.6, 6.2, 6, 3);
    b.m(0x9a9c9e, 0.5); for (const d of [-3.5, 3.5]) b.box(s * 14.5, 24.6, z + d - 0.3, s * 18.4, 25.2, z + d + 0.3, 10);
  }
  // Superstructure: one raked, rounded front, terraced stern.
  const decks: [number, number, number, number][] = [[26, 38, -114, 128], [38, 47, -107, 122], [47, 53, -100, 112]];
  for (const [y0, y1, z0, z1] of decks) {
    const D = hullPlan(z1 - z0, W - 0.4, z0, 0.1, 0.35);
    b.m(0xe2e0da, 0.5, { role: Role.Decks, glow: 1.1 }); slab(b, D, y0, y1, 0, 5, false);
    white(); slab(b, grow(D, 0.5).map(([z, w]) => [z + 5 * Math.max(0, 1 - (z - z0) / ((z1 - z0) * 0.3)), w] as [number, number]), y1 - 0.6, y1 + 0.2);
    white(); slab(b, grow(D, 0.4), y0 - 0.2, y0 + 0.5, 0, 0, false);
    for (let y = y0 + 3; y < y1 - 1; y += 3) b.box(-W - 0.5, y - 0.15, z0 + (z1 - z0) * 0.1, W + 0.5, y + 0.25, z1, 4);
  }
  // Solid white piers break the balcony run into bays.
  white();
  for (const z of [-40, 10, 60]) b.box(-W - 0.3, 26, z, W + 0.3, 47, z + 4, 3);
  b.box(-W - 0.3, 26, 112, W + 0.3, 38, 118, 3);
  // Bridge with wings.
  white(); slab(b, hullPlan(16, W - 0.2, -112, 0.5, 0.4), 41, 47.5);
  b.box(-W - 4, 43.5, -100, W + 4, 47, -94, 0);
  b.m(0x1e262c, 0.15, { role: Role.Panes, glow: 0.5 });
  slab(b, grow(hullPlan(16, W - 0.2, -112, 0.5, 0.4), 0.15), 44.3, 46.5, 0, 0, false); b.box(-W - 4.1, 44.6, -100.1, W + 4.1, 46.4, -93.9, 3);
  // Top deck.
  b.m(0xa89a84, 0.8, { cover: 0.3 }); b.box(-15, 53.2, -80, 15, 53.3, 104, 13);
  b.m(0x3f9ab0, 0.15); b.box(-7, 53.3, -30, 7, 53.4, 0, 13); b.box(-5, 53.3, 10, 5, 53.4, 22, 13);
  b.m(0xc8ccd0, 0.5);
  for (const s of [-1, 1]) railing(b, [[s * 16.5, 53.2, -76], [s * 16.5, 53.2, 86]], 1.6, 0.15, 27);
  white(); b.box(-9, 53, -70, 9, 57, -50); b.box(-6, 53, 28, 6, 56, 40);
  b.m(0x2a3440, 0.2, { role: Role.Panes, glow: 0.8 }); b.box(-9.1, 54.2, -70.1, 9.1, 56.2, -49.9, 3);
  for (const [x, z] of [[-5, -60], [5, -60], [0, 34], [0, 84]]) { white(); b.blob([x, z < 0 ? 59 : 58, z], 2.2, 2.2, 2.2, 6, 4); }
  b.box(-0.6, 53, 83.4, 0.6, 57, 84.6, 3);
  b.m(0x9a9c9e, 0.6); for (const z of [-44, 76]) for (const s of [-1, 1]) b.box(s * 8, 53, z, s * 12, 55, z + 6);
  b.m(0x2f6fa0, 0.4); b.tube([10, 60, 4], [-8, 54, 26], 1, 1, 5); b.tube([10, 53, 4], [10, 61, 4], 1.2, 1.2, 5);
  // Funnel.
  b.m(0xdcdcd8, 0.5, { cover: 0.4 }); slab(b, hullPlan(24, 5.5, 50, 0.4, 0.3), 53, 66, 1.2, 6, false);
  b.m(0x2a2a2a, 0.6); slab(b, hullPlan(19, 4.3, 56, 0.4, 0.3), 66, 69, 0.3, 1);
  b.m(0x2c4a8a, 0.5, { cover: 0.4 }); b.box(-9, 62, 64, 9, 63.2, 70, 0);
  // Mast.
  white(); b.tube([0, 53, -84], [0, 68, -80], 1.2, 0.5, 5); b.box(-7, 61, -82.5, 7, 62, -81.5, 0); b.box(-4, 65, -81.3, 4, 65.7, -80.5, 0);
  b.m(0xffe0b0, 0.5, { role: Role.Nav, glow: 3 }); b.cbox(0, 68.5, -80, 1.2, 1.2, 1.2, 3);
}

/** Index offsets where the airliner, ferry and cruise ship start in `harbourGeometry`, and the end. */
export const HARBOUR_RANGES = [0, 0, 0, 0];
/** Airliner, ferry and cruise ship in one draw; each instance shows one slot. */
export function harbourGeometry(): THREE.BufferGeometry {
  const b = new Builder(); b.tex = UV.white;
  b.occ = HARBOUR_SLOT.plane; plane(b); HARBOUR_RANGES[1] = b.idx.length;
  ferry(b); HARBOUR_RANGES[2] = b.idx.length;
  cruise(b); HARBOUR_RANGES[3] = b.idx.length;
  b.occ = 0;
  return b.build();
}
