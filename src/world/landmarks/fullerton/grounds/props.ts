// Furniture and fittings.
import type { Surface, Vec3 } from '../../_kit/kit';
import { LAMP_H } from './layout';
import { ball, both, box, hash, horiz, post, type C } from './model';

/** Dining chair facing -z. */
export function chair(c: C, frame: Surface, seat: Surface) {
  const b = c.b;
  if (!c.near) { box(c, seat, -0.22, 0.22, 0.4, 0.48, -0.22, 0.22); box(c, frame, -0.22, 0.22, 0.48, 0.9, 0.18, 0.23); return; }
  box(c, seat, -0.22, 0.22, 0.41, 0.48, -0.22, 0.22, 0, true);
  b.quad(frame, [-0.21, 0.55, 0.2], [0.21, 0.55, 0.2], [0.21, 0.9, 0.27], [-0.21, 0.9, 0.27]);
  b.quad(frame, [0.21, 0.55, 0.2], [-0.21, 0.55, 0.2], [-0.21, 0.9, 0.27], [0.21, 0.9, 0.27]);
  b.quad(frame, [-0.21, 0.9, 0.27], [0.21, 0.9, 0.27], [0.21, 0.9, 0.31], [-0.21, 0.9, 0.31]);
  for (const x of [-0.19, 0.19]) {
    b.strut(frame, [x, 0, -0.19], [x, 0.42, -0.19], 0.02, 3);
    b.strut(frame, [x, 0, 0.24], [x, 0.9, 0.24], 0.02, 3);
  }
}

/** Round or square table with chairs. */
export function dining(c: C, x: number, y: number, z: number, rot: number, o: { n?: number; top?: Surface; frame?: Surface; seat?: Surface; square?: boolean; lamp?: Surface; cloth?: boolean } = {}) {
  const { b, m } = c, top = o.top ?? m.cushion, frame = o.frame ?? m.iron, seat = o.seat ?? m.wood, n = o.n ?? 4;
  b.at(x, y, z, rot, () => {
    const r = n > 4 ? 0.7 : 0.45;
    if (o.square) box(c, top, -r, r, 0.72, 0.76, -r, r, 0, c.near);
    else if (c.near && o.cloth) b.lathe(top, [[r + 0.06, 0.42], [r + 0.01, 0.76], [0, 0.76]], 0, 0, 0, 10, { crease: true });
    else if (c.near) b.lathe(top, [[0, 0.72], [r, 0.72], [r, 0.76], [0, 0.76]], 0, 0, 0, 10, { crease: true });
    else if (o.cloth) b.cylinder(top, 0, 0.42, 0, r + 0.05, 0.34, 6, { rTop: r });
    else b.cylinder(top, 0, 0.72, 0, r, 0.04, 6);
    if (!c.near) {
      if (c.lod === 2) return;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, d = r + 0.27;
        b.at(Math.sin(a) * d, 0, Math.cos(a) * d, a, () => {
          horiz(b, seat, -0.22, 0.22, -0.22, 0.22, 0.46);
          both(c, frame, [[-0.21, 0.1, 0.2], [0.21, 0.1, 0.2], [0.21, 0.9, 0.27], [-0.21, 0.9, 0.27]]);
        });
      }
      return;
    }
    b.lathe(frame, [[0.25, 0], [0.05, 0.08], [0.04, o.cloth ? 0.45 : 0.72]], 0, 0, 0, o.cloth ? 4 : 5);
    // Table lamp and place settings.
    b.cylinder(o.lamp ?? m.bulb, 0, 0.76, 0, 0.06, 0.16, 5, { rTop: 0.04 });
    // Place settings, left out where they would match the cloth.
    if (o.lamp !== m.bulbIn && top !== m.cushion) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, px = Math.sin(a) * r * 0.62, pz = Math.cos(a) * r * 0.62;
      b.cylinder(m.cushion, px, 0.76, pz, 0.11, 0.012, 5);
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const j = hash(x * 3.1 + z + i) - 0.5, d = r + 0.27 + j * 0.12;
      b.at(Math.sin(a) * d, 0, Math.cos(a) * d, a + j * 0.4, () => chair(c, frame, seat));
    }
  });
}

/** Sun lounger with its head toward -z. */
export function lounger(c: C, x: number, y: number, z: number, rot: number, pad: Surface = c.m.cushion) {
  const { b, m } = c;
  b.at(x, y, z, rot, () => {
    box(c, pad, -0.33, 0.33, 0.3, 0.4, -0.35, 1.0, 0.03);
    b.save().translate(0, 0.36, -0.35).rotateX(0.75);
    box(c, pad, -0.33, 0.33, -0.04, 0.06, -0.75, 0, 0, c.near);
    b.restore();
    if (!c.near) return;
    for (const s of [-0.34, 0.34]) {
      b.beam(m.wood, [s, 0.27, -0.95], [s, 0.27, 1.0], 0.05, 0.08);
      for (const e of [-0.85, 0.9]) b.beam(m.wood, [s, 0, e], [s, 0.27, e], 0.06);
    }
  });
}

/** Square market parasol with a vent. */
export function parasol(c: C, x: number, y: number, z: number, r = 1.5) {
  const { b, m } = c, h = 2.7, drop = 0.45;
  if (c.lod === 2) { b.cylinder(m.canvas, x, y + h - drop, z, r, drop, 4, { rTop: 0 }); return; }
  b.strut(m.wood, [x, y, z], [x, y + h + 0.1, z], 0.03, 4);
  const q = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]], w = r * 0.85;
  const f = (u: number, v: number): Vec3 => {
    const a = Math.min(3, Math.floor(u * 4)), t = u * 4 - a, sag = Math.sin(t * Math.PI) * (1 - v), k = 1 - v * 0.97 - sag * 0.06;
    return [x + (q[a][0] + (q[a + 1][0] - q[a][0]) * t) * w * k, y + h - drop * Math.pow(1 - v, 0.85) - sag * 0.06, z + (q[a][1] + (q[a + 1][1] - q[a][1]) * t) * w * k];
  };
  const n = c.near ? 8 : 4;
  b.grid(m.canvas, n, c.near ? 2 : 1, f, { flat: true });
  b.grid(m.canvas, n, 1, f, { flip: true, flat: true });
  if (!c.near) return;
  b.cylinder(m.iron, x, y, z, 0.25, 0.08, 8);
  b.grid(m.canvas, 4, 1, (u, v) => { const p = f(u, 0.72 + v * 0.28); return [p[0], p[1] + 0.08, p[2]]; }, { flat: true });
  for (let i = 0; i < 4; i++) {
    const p = f(i / 4, 0.02), e = f((i + 1) / 4, 0);
    const s = f(i / 4, 0);
    b.strut(m.wood, [x, y + h - 0.06, z], [p[0], p[1] - 0.04, p[2]], 0.015, 3);
    b.quad(m.canvas, [s[0], s[1] - 0.1, s[2]], [e[0], e[1] - 0.1, e[2]], e, s);
  }
}

/** Upholstered sofa facing +z. */
export function sofa(c: C, x: number, y: number, z: number, rot: number, w = 1.9, frame: Surface = c.m.wicker, pad: Surface = c.m.cushion) {
  c.b.at(x, y, z, rot, () => {
    const a = w / 2;
    box(c, frame, -a, a, 0, 0.3, -0.4, 0.4);
    box(c, frame, -a, a, 0.3, 0.8, -0.4, -0.25, 0.03);
    if (!c.near) return;
    for (const k of [-1, 1]) box(c, frame, k > 0 ? a - 0.14 : -a, k > 0 ? a : -a + 0.14, 0.3, 0.6, -0.25, 0.4, 0.03);
    const n = Math.max(1, Math.round(w / 0.8)), s = (w - 0.28) / n;
    for (let i = 0; i < n; i++) {
      const x0 = -a + 0.14 + i * s;
      box(c, pad, x0 + 0.01, x0 + s - 0.01, 0.3, 0.44, -0.25, 0.4, 0.04);
      box(c, pad, x0 + 0.02, x0 + s - 0.02, 0.44, 0.85, -0.25, -0.1, 0.04);
    }
  });
}

/** Low table. */
export function lowTable(c: C, x: number, y: number, z: number, top: Surface = c.m.wood) {
  box(c, top, x - 0.5, x + 0.5, y + 0.36, y + 0.41, z - 0.35, z + 0.35, 0, c.near);
  box(c, c.m.wicker, x - 0.4, x + 0.4, y, y + 0.36, z - 0.25, z + 0.25);
  if (c.near) c.b.cylinder(c.m.bulb, x, y + 0.41, z, 0.07, 0.16, 5);
}

/** Square iron lantern on a pier cap: splayed foot, tapering glazed body in corner bars, hipped roof and finial. */
export function lantern(c: C, x: number, y: number, z: number) {
  c.b.save().translate(x, y, z).rotateY(Math.PI / 4).scale(0.72);
  lanternBody(c);
  c.b.restore();
}
function lanternBody(c: C) {
  const { b, m } = c;
  const sq = (s: Surface, p: [number, number][]) => b.lathe(s, p, 0, 0, 0, 4, { flat: true });
  if (!c.near) {
    sq(m.lantern, [[0.1, 0.08], [0.16, 0.42]]);
    sq(m.iron, [[0.22, 0.42], [0, 0.62]]);
    return;
  }
  sq(m.iron, [[0.15, 0], [0.15, 0.03], [0.07, 0.07], [0.07, 0.12], [0.13, 0.16], [0.13, 0.18]]);
  sq(m.lantern, [[0.11, 0.18], [0.17, 0.5]]);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, dx = Math.cos(a), dz = -Math.sin(a);
    b.strut(m.iron, [dx * 0.115, 0.17, dz * 0.115], [dx * 0.175, 0.51, dz * 0.175], 0.016, 3);
  }
  sq(m.iron, [[0.16, 0.5], [0.23, 0.52], [0.23, 0.55], [0.1, 0.64], [0.05, 0.7], [0.07, 0.73], [0, 0.82]]);
}

/** In-ground uplight fitting. */
export function fitting(c: C, x: number, y: number, z: number) {
  if (!c.near) return;
  post(c, c.m.iron, x, z, y - 0.1, y + 0.03, 0.26);
  horiz(c.b, c.m.bulb, x - 0.08, x + 0.08, z - 0.08, z + 0.08, y + 0.035);
}

/** Glazed urn on a stone plinth; returns the soil height. */
export function urn(c: C, x: number, y: number, z: number, s: Surface = c.m.urn, k = 1) {
  const { b, m } = c;
  post(c, m.kerb, x, z, y, y + 0.25 * k, 0.9 * k, 0.9 * k, 0.03);
  const y0 = y + 0.25 * k;
  if (c.near) {
    b.lathe(s, ([[0.26, 0], [0.3, 0.05], [0.46, 0.2], [0.52, 0.4], [0.49, 0.56], [0.42, 0.66], [0.47, 0.7], [0.47, 0.75], [0.4, 0.75]] as [number, number][]).map(([r, h]) => [r * k, h * k]), x, y0, z, 10);
    b.cylinder(m.soil, x, y0 + 0.68 * k, z, 0.42 * k, 0.02, 8);
  } else b.cylinder(s, x, y0, z, 0.5 * k, 0.74 * k, 6);
  return y0 + 0.68 * k;
}

/** Cast-iron standard with a cluster of globes. */
export function lampPost(c: C, x: number, y: number, z: number) {
  const { b, m } = c, h = LAMP_H;
  if (!c.near) { b.strut(m.iron, [x, y, z], [x, y + h, z], 0.09, 4); ball(c, m.bulb, [x, y + h, z], 0.4); return; }
  b.lathe(m.iron, [[0.24, -0.2], [0.24, 0.3], [0.17, 0.4], [0.15, 1.0], [0.18, 1.05], [0.1, 1.2], [0.07, h - 0.6], [0.12, h - 0.5], [0.05, h - 0.1]], x, y, z, 8);
  b.ellipsoid(m.bulb, [x, y + h + 0.12, z], 0.26, 8, 5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78, dx = Math.cos(a), dz = Math.sin(a);
    b.tube(m.iron, [[x, y + h - 0.75, z], [x + dx * 0.35, y + h - 0.7, z + dz * 0.35], [x + dx * 0.5, y + h - 0.45, z + dz * 0.5]], 0.03, { radial: 3, caps: false });
    b.ellipsoid(m.bulb, [x + dx * 0.5, y + h - 0.3, z + dz * 0.5], 0.17, 6, 4);
  }
}

/** Globe hanging from (x, top, z). */
export function pendant(c: C, x: number, top: number, y: number, z: number, r = 0.18, s: Surface = c.m.bulb) {
  if (c.near) c.b.strut(c.m.iron, [x, top, z], [x, y, z], 0.012, 3);
  if (c.near) c.b.cylinder(c.m.iron, x, y + r * 0.8, z, r * 0.4, r * 0.4, 5);
  ball(c, s, [x, y, z], r, 7);
}

/** Planter trough with a rim. */
export function trough(c: C, x0: number, x1: number, z0: number, z1: number, y: number, h: number, s: Surface = c.m.kerb) {
  const { b, m } = c;
  if (!c.near) { box(c, s, x0, x1, y, y + h, z0, z1); horiz(b, m.leaf, x0 + 0.08, x1 - 0.08, z0 + 0.08, z1 - 0.08, y + h + 0.02); return; }
  const t = 0.1, top = y + h;
  box(c, s, x0, x1, y, top, z1 - t, z1); box(c, s, x0, x1, y, top, z0, z0 + t);
  box(c, s, x0, x0 + t, y, top - 0.005, z0 + t, z1 - t); box(c, s, x1 - t, x1, y, top - 0.005, z0 + t, z1 - t);
  horiz(b, m.soil, x0 + t, x1 - t, z0 + t, z1 - t, top - 0.08);
  if (h > 0.45) { box(c, s, x0 - 0.03, x1 + 0.03, top - 0.08, top, z1, z1 + 0.03, 0, true); box(c, s, x0 - 0.03, x1 + 0.03, top - 0.08, top, z0 - 0.03, z0, 0, true); }
}

/** Slatted bench along x. */
export function bench(c: C, x: number, y: number, z: number, rot: number, w = 1.8) {
  const { b, m } = c;
  b.at(x, y, z, rot, () => {
    if (!c.near) { box(c, m.wood, -w / 2, w / 2, 0.38, 0.46, -0.22, 0.22); return; }
    for (let i = 0; i < 4; i++) box(c, m.wood, -w / 2, w / 2, 0.42, 0.46, -0.24 + i * 0.125, -0.14 + i * 0.125, 0, true);
    for (const s of [-1, 1]) box(c, m.kerb, s * (w / 2 - 0.3) - 0.06, s * (w / 2 - 0.3) + 0.06, 0, 0.42, -0.2, 0.2);
  });
}

/** Cheap octahedral bulb. */
export function spark(c: C, s: Surface, p: Vec3, r: number) {
  c.b.lathe(s, [[0, -r], [r, 0], [0, r]], p[0], p[1], p[2], 3);
}

/** Festoon of small bulbs sagging between two points. */
export function festoon(c: C, a: Vec3, e: Vec3, sag: number, n: number, fine = false) {
  const at = (t: number): Vec3 => [a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (e[2] - a[2]) * t];
  const seg = fine ? 8 : 4;
  c.b.tube(c.m.iron, Array.from({ length: seg + 1 }, (_, i) => at(i / seg)), 0.01, { radial: 3, caps: false });
  for (let i = 1; i < n; i++) {
    const p = at(i / n), q: Vec3 = [p[0], p[1] - 0.08, p[2]];
    if (fine) c.b.ellipsoid(c.m.bulb, q, 0.065, 6, 3); else spark(c, c.m.bulb, q, 0.075);
  }
}

/** Two-tier chandelier hanging at (x, y, z). */
export function chandelier(c: C, x: number, top: number, y: number, z: number, r = 0.7) {
  const { b, m } = c;
  b.strut(m.brass, [x, top, z], [x, y - 0.5, z], 0.02, 4);
  b.lathe(m.brass, [[0, -0.6], [0.08, -0.45], [0.05, -0.2], [0.1, 0], [0.04, 0.3], [0, 0.4]], x, y, z, 6);
  for (const [k, dy, n] of [[1, -0.15, 8], [0.6, 0.25, 6]]) {
    b.lathe(m.brass, [[r * k, dy - 0.03], [r * k, dy + 0.03]], x, y, z, 12);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k, px = x + Math.cos(a) * r * k, pz = z + Math.sin(a) * r * k;
      b.strut(m.brass, [x, y + dy - 0.2, z], [px, y + dy, pz], 0.012, 3);
      spark(c, m.bulb, [px, y + dy + 0.12, pz], 0.06);
    }
  }
  spark(c, m.bulb, [x, y - 0.7, z], 0.09);
}

/** Upholstered leather dining chair facing -z. */
function tubChair(c: C, seat: Surface, leg: Surface) {
  const b = c.b;
  box(c, seat, -0.24, 0.24, 0.36, 0.47, -0.23, 0.23);
  b.lathe(seat, [[0.27, 0.4], [0.3, 0.85]], 0, 0, -0.02, 5, { from: -3.47, to: 0.33 });
  b.lathe(seat, [[0.3, 0.85], [0.27, 0.4]], 0, 0, -0.02, 5, { from: -3.47, to: 0.33 });
  for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [0, 0.2]]) both(c, leg, [[x * 1.15 - 0.02, 0, z * 1.15], [x * 1.15 + 0.02, 0, z * 1.15 + 0.01], [x + 0.02, 0.37, z + 0.01], [x - 0.02, 0.37, z]]);
}

/** Bare timber table with leather chairs. kind 0 square, 1 round, 2 long. */
export function timberTable(c: C, x: number, y: number, z: number, rot: number, n: number, kind: number, lamp?: Surface) {
  const { b, m } = c;
  b.at(x, y, z, rot, () => {
    const seats: [number, number, number][] = [];
    if (kind === 2) {
      box(c, m.inTable, -1.0, 1.0, 0.72, 0.77, -0.45, 0.45, 0, true);
      for (const s of [-0.8, 0.8]) box(c, m.inWood, s - 0.04, s + 0.04, 0, 0.72, -0.3, 0.3);
      for (const s of [-0.65, 0, 0.65]) seats.push([s, 0.7, 0], [s, -0.7, Math.PI]);
    } else {
      const r = n > 4 ? 0.65 : n > 2 ? 0.48 : 0.4;
      if (kind === 1) b.lathe(m.inTable, [[0, 0.72], [r, 0.72], [r, 0.77], [0, 0.77]], 0, 0, 0, 10, { crease: true });
      else box(c, m.inTable, -r, r, 0.72, 0.77, -r, r, 0, true);
      b.lathe(m.inWood, [[0.25, 0], [0.05, 0.08], [0.04, 0.72]], 0, 0, 0, 4);
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; seats.push([Math.sin(a) * (r + 0.28), Math.cos(a) * (r + 0.28), a]); }
    }
    if (lamp) b.cylinder(lamp, 0, 0.77, 0, 0.05, 0.14, 4, { rTop: 0.035 });
    seats.forEach(([sx, sz, a], i) => {
      const j = hash(x * 3.1 + z + i) - 0.5, fx = Math.sin(a), fz = Math.cos(a);
      const px = sx - fx * 0.45, pz = sz - fz * 0.45;
      horiz(b, m.inChina, px - 0.1, px + 0.1, pz - 0.1, pz + 0.1, 0.78);
      b.at(sx + fx * j * 0.12, 0, sz + fz * j * 0.12, a + j * 0.4, () => tubChair(c, m.inSeat, m.inWood));
    });
  });
}
