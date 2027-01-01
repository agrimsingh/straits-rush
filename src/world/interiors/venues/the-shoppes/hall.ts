import { Rng } from '../../../../core/rng';
import type { Batch, V3 } from '../../kit/batch';
import { PAIRS } from './collide';
import { cap, face, type Kit, limb, loft, offset, P, rbox, S, sweep } from './geo';
import * as L from './layout';
import type { P2 } from './layout';
import * as props from './props';
import { frame, moulding, shade, soffits } from './relief';

const { F0, F1, FC, FV } = L;
const WHITE = S(0xbcbab5, 0.55, P.grain), PANEL = S(0xb0aea9, 0.55, P.panel), STONE = S(0xa5a097, 0.5, P.stone);
const STEEL = S(0xb4b4b2, 0.34, P.metal, 1), DARK = S(0x34322f, 0.5, P.grain), WOOD = S(0x5e3a28, 0.4, P.wood);
const GLASSC = S(0x8fa8a0);

export function floors(k: Kit) {
  const b = k.a, fp = L.footprint();
  const inner = (x0: number, x1: number): P2[] => {
    const knee = fp[1][0], r: P2[] = [[x0, L.frontZ(x0)]];
    if (knee > x0 && knee < x1) r.push(fp[1]);
    return [...r, [x1, L.frontZ(x1)], [x1, L.backZ(x1)], [x0, L.backZ(x0)]];
  };
  b.use(S(0x6a5440, 0.1, P.marbleDark)); cap(b, inner(FC, FV), F0);
  const holes = L.VOIDS.map((d) => L.voidOutline(d));
  b.use(S(0xa09888, 0.1, P.marble)); cap(b, inner(FC, FV), F1, true, holes);
  cap(b, [[FV, L.frontZ(FV)], [L.GALLERY_X, L.frontZ(L.GALLERY_X)], [L.GALLERY_X, L.GALLERY_END], [FV, L.GALLERY_END]], F1);
  b.use(S(0xa9a69f, 0.85, P.plaster)); cap(b, inner(FC, FV), F1 - L.SLAB, false, holes);
}

/** Cantilevered lamp pod reaching along local +x: a tapered blade holding four recessed downlights. */
export function pod(b: Batch, x: number, y: number, z: number, rot: number, len: number) {
  b.push(x, y, z, rot);
  const body = S(0x77746f, 0.5, P.metal, 0.3), tip = len - 0.72;
  b.use(body);
  // tapered arm
  loft(b, [[-0.1, 0.36, 0.17], [tip * 0.5, 0.33, 0.12], [tip + 0.02, 0.31, 0.1]].map(([q, w, h]) => ({ c: [q, 0.1 + (h - 0.1) * 0.4, 0] as V3, a: [0, h, 0] as V3, b: [0, 0, w] as V3 })), 12, 0.25);
  // head: top plate and rim around an open underside
  b.box(tip, 0.12, -0.31, len, 0.2, 0.31, 'y');
  for (const s of [-1, 1]) b.box(tip, 0, s < 0 ? -0.31 : 0.27, len, 0.12, s < 0 ? -0.27 : 0.31, 'Y');
  b.box(len - 0.04, 0, -0.27, len, 0.12, 0.27, 'YzZ');
  b.use(S(0x3a3836, 0.6)); face(b, [tip, 0.115, -0.27], [len - 0.04, 0.115, -0.27], [len - 0.04, 0.115, 0.27], [tip, 0.115, 0.27], [0, -1, 0]);
  for (const i of [0.2, 0.52]) for (const j of [-0.135, 0.135]) {
    // deep cup with the lamp set back inside
    b.use(S(0x8a6a48, 0.4, 0, 0.5, 0.12)).lathe(len - i, 0.01, j, [[0.07, 0.1], [0.115, 0]], 10);
    b.use(S(0xffe2bc, 0.5, 0, 0, 4)).lathe(len - i, 0.105, j, [[0, 0], [0.07, 0]], 10);
  }
  b.pop();
}

export function* balconies(k: Kit) {
  const b = k.a;
  yield* soffits(b);
  for (const d of L.VOIDS) {
    yield;
    const o = L.voidOutline(d); o.push(o[0]);
    // normals() point into the void
    const y0 = F1 - L.SLAB;
    // layered fascia: drip edge, recessed band and a projecting cap
    b.use(WHITE); sweep(b, o, [[-0.06, y0], [0.03, y0 + 0.05], [0.03, y0 + 0.14], [-0.02, y0 + 0.16]], true);
    shade(b, 0.55).use(DARK); sweep(b, o, [[-0.02, y0 + 0.16], [-0.02, y0 + 0.22]], true); shade(b, 1);
    b.use(S(0xc6c2ba, 0.45, P.stone)); sweep(b, o, [[-0.02, y0 + 0.22], [0.02, y0 + 0.25], [0.02, F1 - 0.2]], true);
    b.use(WHITE); sweep(b, o, [[0.02, F1 - 0.2], [0.07, F1 - 0.17], [0.07, F1 - 0.12], [-0.02, F1 - 0.1]], true);
    b.use(S(0x5c5a56, 0.4, P.metal, 0.5)); sweep(b, o, [[-0.02, F1 - 0.1], [0.005, F1 - 0.09], [0.005, F1 - 0.01], [-0.02, F1]], true);
    // shadow reveal under the fascia, vents and lamp pods
    b.use(DARK); sweep(b, o, [[-0.2, y0 - 0.004], [-0.12, y0 - 0.004]], true);
    for (let z = L.Z_GRID + 4.5; z < d.z1 - 3; z += 4.5) {
      if (z < d.z0 + 3) continue;
      for (const s of [-1, 1]) {
        const X = (q: number) => (s < 0 ? L.voidC(d, q) : L.voidV(d, q)), rot = s < 0 ? 0 : Math.PI;
        if ((z - L.Z_GRID) % 9 > 1) { pod(b, X(z), y0 + 0.12, z, rot, 0.85); continue; }
        b.push(X(z) - s * 0.025, y0 + 0.32, z, rot);
        b.use(S(0x3c3b39, 0.7)).box(-0.1, 0, -0.3, 0.012, 0.14, 0.3);
        b.use(WHITE); for (const h of [0.04, 0.09]) b.box(0, h, -0.3, 0.02, h + 0.015, 0.3);
        b.pop();
      }
    }
  }
  for (const r of L.rails()) {
    yield;
    const p = offset(r, -0.14);
    b.use(STEEL);
    sweep(b, p, [[0.05, F1], [0.05, F1 + 0.1], [-0.05, F1 + 0.1], [-0.05, F1]]);
    b.use(WOOD);
    sweep(b, p, [[-0.04, F1 + 1.02], [0.04, F1 + 1.02], [0.05, F1 + 1.06], [0.03, F1 + 1.09], [-0.03, F1 + 1.09], [-0.05, F1 + 1.06], [-0.04, F1 + 1.02]]);
    k.g.use(GLASSC); k.g.light = [0.4, 0.09, 0.5, 0];
    sweep(k.g, p, [[0, F1 + 0.1], [0, F1 + 1.03]]);
    k.g.light = null;
    // posts
    let acc = 0.6;
    b.use(STEEL);
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], c = p[i + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      while (acc < l) { const x = a[0] + ((c[0] - a[0]) * acc) / l, z = a[1] + ((c[1] - a[1]) * acc) / l; b.box(x - 0.02, F1 + 0.1, z - 0.02, x + 0.02, F1 + 1.02, z + 0.02, 'yY'); acc += 1.6; }
      acc -= l;
    }
  }
}

/** Fill strips beside shop runs. */
export function infillWalls(k: Kit) {
  const b = k.a;
  for (const side of [-1, 1]) for (const level of [0, 1]) {
    const fx = side < 0 ? FC : FV, y0 = level ? F1 : F0, h = level ? (side < 0 ? L.SHOP1_C : L.SHOP1_V - 0.03) : L.SHOP0;
    const sl = L.SLOTS.filter((s) => s.side === side && s.level === level);
    const n: V3 = [-side, 0, 0];
    const open = level && side > 0;
    if (open) { b.use(STONE); face(b, [fx, y0, sl[0].z0], [L.VAULT.cx + L.VAULT.rx, y0, sl[0].z0], [L.VAULT.cx + L.VAULT.rx, y0 + h, sl[0].z0], [fx, y0 + h, sl[0].z0], [0, 0, -1]); }
    for (const [za, zb] of [[open ? sl[0].z0 : L.frontZ(fx), sl[0].z0], [sl[sl.length - 1].z1, L.backZ(fx)]]) {
      if (zb - za < 0.1) continue;
      b.use(STONE); face(b, [fx, y0, za], [fx, y0, zb], [fx, y0 + h, zb], [fx, y0 + h, za], n, [za, y0, zb, y0 + h]);
      // engaged piers, skirting, cornice and framed panels
      b.use(WHITE);
      for (let z = za + 1; z < zb - 0.5; z += 4.5) rbox(b, Math.min(fx, fx - side * 0.16), y0, z - 0.3, Math.max(fx, fx - side * 0.16), y0 + h, z + 0.3, 0.02);
      const len = zb - za;
      b.push(fx, y0, side < 0 ? zb : za, side < 0 ? Math.PI / 2 : -Math.PI / 2);
      b.use(DARK); moulding(b, 0, len, 0, [[0.06, 0], [0.06, 0.16], [0.03, 0.2], [0, 0.2]]);
      b.use(WHITE); moulding(b, 0, len, 0, [[0, h - 0.3], [0.06, h - 0.26], [0.06, h - 0.18], [0.14, h - 0.1], [0.14, h]]);
      const np = Math.floor(len / 2.2);
      for (let i = 0; i < np; i++) { const q = (i * len) / np, w = len / np; frame(b, q + 0.2, 0.45, q + w - 0.2, h - 0.5, 0, 0.07, 0.05); }
      b.pop();
    }
    // columns on bay lines
    b.use(WHITE);
    for (const s of [...sl.map((q) => q.z0), sl[sl.length - 1].z1]) {
      const o = level && side < 0 ? 0.4 : 0.18;
      rbox(b, Math.min(fx, fx - side * o), y0, s - 0.3, Math.max(fx, fx - side * o), y0 + h, s + 0.3, 0.03);
      // plinth, capital and a recessed flute
      const e = o + 0.05, X0 = Math.min(fx, fx - side * e), X1 = Math.max(fx, fx - side * e);
      b.use(S(0x4a4642, 0.3, P.marbleDark)); rbox(b, X0, y0, s - 0.34, X1, y0 + 0.3, s + 0.34, 0.02);
      b.use(WHITE); rbox(b, X0, y0 + h - 0.25, s - 0.34, X1, y0 + h, s + 0.34, 0.02, true);
      for (const q of [-0.2, 0.2]) { const u = fx - side * o, v = fx - side * (o + 0.03); b.box(Math.min(u, v), y0 + 0.3, s + q - 0.04, Math.max(u, v), y0 + h - 0.25, s + q + 0.04, 'yY'); }
    }
  }
}

/** Glazed end walls with open doorways. */
export function endWalls(k: Kit, mask: Batch) {
  const b = k.a, g = k.g, head = F1 - L.SLAB;
  for (const end of [0, 1]) {
    const fz = end ? L.backZ : L.frontZ, sg = end ? -1 : 1, nrm: V3 = [0, 0, sg];
    const doors = L.DOORS.filter((d) => (d.out[1] > 0) === !!end);
    const cuts = doors.map((d) => [d.x - d.half * Math.abs(d.out[1]), d.x + d.half * Math.abs(d.out[1])]);
    const xs: number[] = [FC];
    const all = [...cuts.flat()];
    for (let x = FC + 2.2; x < FV - 0.5; x += 2.2) if (all.every((c) => Math.abs(c - x) > 0.6) && cuts.every((c) => x < c[0] || x > c[1])) all.push(x);
    xs.push(...all.sort((p, q) => p - q), FV);
    const DH = 2.9;
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i], x1 = xs[i + 1], z0 = fz(x0), z1 = fz(x1), m = (x0 + x1) / 2;
      const door = cuts.some((c) => m > c[0] && m < c[1]);
      const Q = (bb: Batch, y0: number, t0: number, t1 = t0) => face(bb, [x0, y0, z0], [x1, y0, z1], [x1, Math.max(y0, t1), z1], [x0, Math.max(y0, t0), z0], nrm);
      g.use(GLASSC); g.light = [0.6, 0.06, 0.2, 0];
      Q(g, door ? F0 + DH : F0, head);
      mask.use(0xffffff); face(mask, [x0, F0, z0], [x1, F0, z1], [x1, head, z1], [x0, head, z0], nrm, [-100, 0, -100, 1]);
      const t0 = L.F2 - 0.7;
      Q(g, F1, t0); mask.use(0xffffff); face(mask, [x0, F1, z0], [x1, F1, z1], [x1, t0, z1], [x0, t0, z0], nrm, [-100, 0, -100, 1]);
      g.light = null;
      // transoms
      b.use(WHITE);
      const beam = (y: number, w = 0.07) => b.beam([x0, y, z0], [x1, y, z1], w, 0.22);
      if (door) beam(F0 + DH, 0.18); else { beam(F0 + DH); b.use(DARK); beam(F0 + 0.06, 0.12); b.use(WHITE); }
      for (let y = F1 + 1.2; y < t0 - 0.3; y += 1.6) beam(y);
    }
    b.use(WHITE);
    for (const c of cuts) {
      // door head and parked leaves
      b.beam([c[0], F0 + DH + 0.15, fz(c[0])], [c[1], F0 + DH + 0.15, fz(c[1])], 0.25, 0.3);
    }
    for (const x of xs) {
      const z = fz(x), edge = cuts.some((c) => c[0] === x || c[1] === x), w = edge ? 0.16 : 0.06;
      b.use(WHITE).box(x - w, F0, z - w, x + w, head, z + w, 'yY');
      b.box(x - 0.06, F1, z - 0.16, x + 0.06, L.F2 - 0.7, z + 0.16, 'yY');
    }
    // fascia band between the levels
    b.use(PANEL);
    for (let i = 0; i < xs.length - 1; i++) face(b, [xs[i], head, fz(xs[i])], [xs[i + 1], head, fz(xs[i + 1])], [xs[i + 1], F1, fz(xs[i + 1])], [xs[i], F1, fz(xs[i])], nrm);
    face(b, [FC, head, fz(FC)], [FV, head, fz(FV)], [FV, F1, fz(FV)], [FC, F1, fz(FC)], [0, 0, -sg]);
  }
}

/** Section profile samples of one escalator. */
const SAMP = Array.from({ length: 25 }, (_, i) => (L.ELEN * i) / 24);

/** Sweep a section [dx, dy][] along the escalator line. `c` is a point inside the section used to orient faces. */
function slope(b: Batch, x: number, z: (s: number) => number, sec: P2[], c: P2, s0 = 0, s1 = L.ELEN) {
  const ss = [s0, ...SAMP.filter((s) => s > s0 + 0.05 && s < s1 - 0.05), s1];
  const P3 = (s: number, q: P2): V3 => [x + q[0], L.escY(s) + q[1], z(s)];
  for (let k = 0; k < sec.length - 1; k++) {
    const a = sec[k], d = sec[k + 1];
    let nx = -(d[1] - a[1]), ny = d[0] - a[0];
    if (nx * ((a[0] + d[0]) / 2 - c[0]) + ny * ((a[1] + d[1]) / 2 - c[1]) < 0) { nx = -nx; ny = -ny; }
    for (let i = 0; i < ss.length - 1; i++) face(b, P3(ss[i], a), P3(ss[i + 1], a), P3(ss[i + 1], d), P3(ss[i], d), [nx, ny, 0], [ss[i], k, ss[i + 1], k + Math.hypot(nx, ny)]);
  }
}

const CLAD = S(0xb8b9ba, 0.36, P.metal, 0.8), TRUSS = 0.72;
export function* escalators(k: Kit) {
  const r = new Rng('shoppes-esc');
  const b = k.a, half = L.ESC_HALF, w = L.LANE / 2;
  for (const { cx, z, e } of PAIRS) {
    for (const s of [-1, 1]) {
      const x = cx + s * half;
      b.use(CLAD);
      slope(b, x, z, [...[0, 1, 2, 3, 4].map((i): P2 => [-s * 0.3 * (1 - Math.sin(i * 0.3927)), -TRUSS + 0.3 * (1 - Math.cos(i * 0.3927))]), [0, 0.18]], [-s, -0.2]);
      // panel seams
      b.use(DARK); for (let q = 2; q < L.ELEN - 0.5; q += 1.5) slope(b, x, z, [[s * 0.004, -TRUSS + 0.3], [s * 0.004, 0.18]], [-s, -0.2], q, q + 0.012);
      b.use(CLAD);
      slope(b, x, z, [[0, 0.18], [-s * 0.2, 0.2], [-s * (L.ESC_HALF - L.PITCH / 2 - w), 0.05], [-s * (L.ESC_HALF - L.PITCH / 2 - w), -0.25]], [-s * 0.1, -0.3]);
    }
    b.use(S(0xb8b6b0, 0.4, P.metal, 0.5)); slope(b, cx, z, [[-half + 0.3, -TRUSS], [half - 0.3, -TRUSS]], [0, 0], 1.8);
    // planted bed keeps people out from under the low end
    const g = half - 0.12, z0 = Math.min(z(2.2), z(L.UNDER)), z1 = Math.max(z(2.2), z(L.UNDER));
    b.use(S(0x4a443e, 0.45, P.stone)); rbox(b, cx - g, F0, z0, cx + g, F0 + 0.4, z1, 0.03);
    b.use(S(0x23301c, 0.9, P.grain)); face(b, [cx - g + 0.08, F0 + 0.41, z0 + 0.08], [cx + g - 0.08, F0 + 0.41, z0 + 0.08], [cx + g - 0.08, F0 + 0.41, z1 - 0.08], [cx - g + 0.08, F0 + 0.41, z1 - 0.08], [0, 1, 0]);
    for (let q = 3.4; q < L.UNDER - 0.2; q += 0.6) { yield; for (let o = -g + 0.4; o < g - 0.2; o += 0.62) props.shrub(k.d, r, cx + o + r.range(-0.1, 0.1), F0 + 0.36, z(q), Math.min(0.45, (L.escY(q) - TRUSS - F0 - 0.5) * 0.6), 9, 0.8); }
    b.use(STEEL);
    const zr = z(L.UNDER - 0.1);
    b.tube([cx - g + 0.1, F0 + 1.0, zr], [cx + g - 0.1, F0 + 1.0, zr], 0.025, 6);
    for (const o of [-1, 0, 1]) b.tube([cx + o * (g - 0.1), F0 + 0.4, zr], [cx + o * (g - 0.1), F0 + 1.0, zr], 0.02, 6);
    b.use(STEEL); for (const s of [-1, 1]) b.lathe(cx + s * 1.1, F0, z(L.COLUMN), [[0.16, 0], [0.13, 0.1], [0.13, L.escY(L.COLUMN) - TRUSS - F0 + 0.1]], 14);
    b.box(cx - 1.5, L.escY(L.COLUMN) - TRUSS - 0.2, z(L.COLUMN) - 0.15, cx + 1.5, L.escY(L.COLUMN) - TRUSS + 0.1, z(L.COLUMN) + 0.15);
    const m = (L.PITCH - L.LANE) / 2;
    b.use(STEEL); slope(b, cx, z, [[-m, -0.25], [-m, 0.05], [-0.12, 0.2], [0.12, 0.2], [m, 0.05], [m, -0.25]], [0, -0.3]);
    b.use(S(0x1c1c1c, 0.8)); slope(b, cx, z, [[-half + 0.3, -0.24], [half - 0.3, -0.24]], [0, -1], L.FLAT + 0.9);
  }
  for (const e of L.ESCALATORS) {
    yield;
    const z = (s: number) => L.escBase(e) + e.dir * s;
    b.use(S(0x8c8e90, 0.5, P.tread, 0.6));
    for (const [a, c, y] of [[-1.1, 0.35, F0], [L.ELEN - 0.35, L.ELEN + 1.1, F1]]) face(b, [e.x - w - 0.1, y + 0.015, z(a)], [e.x + w + 0.1, y + 0.015, z(a)], [e.x + w + 0.1, y + 0.015, z(c)], [e.x - w - 0.1, y + 0.015, z(c)], [0, 1, 0]);
    for (const s of [-1, 1]) {
      const x = e.x + s * (w + 0.07);
      b.use(S(0xdfe8ff, 0.5, 0, 0, 0.5)); slope(b, x, z, [[-0.012, 0.15], [-0.012, 0.17], [0.012, 0.17], [0.012, 0.15]], [0, 0.14]);
      k.g.use(GLASSC); k.g.light = [0.3, 0.08, 0.4, 0]; slope(k.g, x, z, [[0, 0.17], [0, 0.98]], [1, 0.5], -0.1, L.ELEN + 0.05); k.g.light = null;
      b.use(S(0x151515, 0.35));
      const pts: V3[] = [];
      const arcN = (s: number, d: number) => { for (let i = 0; i <= 6; i++) { const t = (i / 6) * Math.PI; const u = d < 0 ? t : Math.PI - t; pts.push([x, L.escY(s) + 0.7 - 0.3 * Math.cos(u), z(s) + e.dir * d * 0.38 * Math.sin(t)]); } };
      arcN(-0.1, -1); for (const q of SAMP) pts.push([x, L.escY(q) + 1.0, z(q)]); arcN(L.ELEN + 0.05, 1);
      limb(b, pts.map((p) => [...p, 0.042]), 8);
    }
    // entry indicator
    b.use(S(e.up ? 0x30d060 : 0xe03020, 0.5, 0, 0, 1.5)).cube(e.x + w + 0.2, F0 + 0.2, z(0.1), 0.06, 0.05, 0.06);
  }
}
