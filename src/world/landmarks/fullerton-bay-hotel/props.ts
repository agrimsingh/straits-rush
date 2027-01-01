// Small furniture and fixtures shared across the site.
import type { Surface, Vec3 } from '../_kit/kit';
import { bx, cb, facet, flat, front, q4, type G } from './geo';
import { M } from './look';
import { hash, type Face } from './plan';

export const onFace = (b: G, f: Face, fn: () => void) => b.at(f.o[0], 0, f.o[1], f.rot, fn);

/** Sun lounger with its head toward -z. */
export function lounger(b: G, x: number, y: number, z: number, rot = 0, pad: Surface = M.cushion, frame: Surface = M.rattan) {
  b.at(x, y, z, rot, () => {
    cb(b, frame, 0, 0.18, 0.3, 0.68, 0.1, 1.3, 'flrktb');
    cb(b, pad, 0, 0.28, 0.3, 0.62, 0.08, 1.25);
    for (const [i, j] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.9], [0.3, 0.9]]) cb(b, frame, i, 0, j, 0.05, 0.18, 0.05, 'flrk');
    b.save().translate(0, 0.28, -0.35).rotateX(0.75);
    cb(b, frame, 0, -0.1, -0.35, 0.68, 0.08, 0.7, 'flrktb'); cb(b, pad, 0, -0.02, -0.35, 0.62, 0.08, 0.66);
    b.restore();
  });
}
export function chair(b: G, x: number, y: number, z: number, rot = 0, m: Surface = M.rattan, pad: Surface = M.cushion) {
  b.at(x, y, z, rot, () => {
    cb(b, m, 0, 0.3, 0, 0.5, 0.1, 0.5, 'flrktb'); cb(b, pad, 0, 0.4, 0.02, 0.44, 0.06, 0.44);
    cb(b, m, 0, 0.4, -0.23, 0.5, 0.45, 0.06, 'flrkt');
    for (const i of [-0.22, 0.22]) for (const j of [-0.22, 0.22]) cb(b, m, i, 0, j, 0.04, 0.3, 0.04, 'flrk');
  });
}
export function armchair(b: G, x: number, y: number, z: number, rot = 0, m: Surface = M.rattan, pad: Surface = M.cushion, w = 0.8) {
  b.at(x, y, z, rot, () => {
    cb(b, m, 0, 0.05, 0, w, 0.3, 0.75); cb(b, pad, 0, 0.35, 0.05, w - 0.2, 0.12, 0.6);
    cb(b, m, 0, 0.35, -0.3, w, 0.4, 0.15);
    for (const s of [-1, 1]) cb(b, m, s * (w / 2 - 0.06), 0.35, 0.05, 0.12, 0.25, 0.65);
  });
}
export function table(b: G, x: number, y: number, z: number, w = 0.8, h = 0.74, top: Surface = M.dark, leg: Surface = M.iron, d = w) {
  cb(b, top, x, y + h - 0.04, z, w, 0.04, d, 'flrktb');
  cb(b, leg, x, y, z, 0.07, h - 0.04, 0.07, 'flrk'); cb(b, leg, x, y, z, 0.4, 0.03, 0.4);
}
export function dining(b: G, x: number, y: number, z: number, seed: number, indoor = false, n = 4) {
  const [top, leg, seat, pad] = indoor ? [M.inCloth, M.inWood, M.inWood, M.inSeat] : [M.dark, M.iron, M.rattan, M.cushion];
  table(b, x, y, z, 0.85, 0.75, top, leg);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4 * hash(seed), r = 0.72 + 0.12 * hash(seed + i * 3);
    chair(b, x + Math.sin(a) * r, y, z + Math.cos(a) * r, a + Math.PI + (hash(seed + i) - 0.5) * 0.4, seat, pad);
  }
}
export function parasol(b: G, x: number, y: number, z: number, r = 1.6, m: Surface = M.canvas, sides = 8) {
  b.cylinder(M.dark, x, y, z, 0.3, 0.08, 8);
  b.cylinder(M.rattan, x, y, z, 0.03, 2.7, 5, { top: false });
  const seg = b.lod ? 4 : sides, e = y + 2.3, t = y + 2.85, o = seg === 4 ? Math.PI / 4 : 0.39;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2 + o, a1 = ((i + 1) / seg) * Math.PI * 2 + o;
    const p: Vec3[] = [[x, t, z], [x + Math.cos(a0) * r, e, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, e, z + Math.sin(a1) * r]];
    const uv = (q: Vec3): [number, number] => [q[0] + q[2], q[1]];
    facet(b, m, p, uv, [0, 1, 0]); facet(b, m, p, uv, [0, -1, 0]);
  }
}
export function planter(b: G, x: number, y: number, z: number, w = 0.7, h = 0.6, m: Surface = M.pot) {
  cb(b, m, x, y, z, w, h, w, 'flrk');
  cb(b, m, x, y + h - 0.06, z, w + 0.06, 0.08, w + 0.06, 'flrkb');
  flat(b, M.soil, x - w / 2, x + w / 2, y + h - 0.02, z - w / 2, z + w / 2);
}
/** Glass balustrade along x in the current frame. */
export function glassRail(b: G, x0: number, x1: number, y: number, z: number, h = 1.1, m: Surface = M.rail) {
  if (b.lod > 0) { front(b, M.steel, x0, x1, y + h - 0.06, y + h, z); return; }
  front(b, m, x0, x1, y, y + h, z, [0, y]);
  b.begin(m);
  const v = (X: number, Y: number) => b.vert(X, Y, z - 0.01, 0, 0, -1, X, Y - y);
  const a = v(x1, y), c = v(x0, y), d = v(x0, y + h), e = v(x1, y + h);
  b.tri(a, c, d); b.tri(a, d, e);
  bx(b, M.steel, x0, x1, y + h - 0.04, y + h + 0.01, z - 0.03, z + 0.03, 'fktb');
}
/** Post-and-rail balustrade along x. */
export function postRail(b: G, x0: number, x1: number, y: number, z: number, h = 1.1, step = 1.8) {
  bx(b, M.steel, x0, x1, y + h - 0.05, y + h, z - 0.03, z + 0.03, b.lod ? 'ft' : 'fktb');
  if (b.lod > 0) return;
  const n = Math.max(1, Math.round((x1 - x0) / step)), d = (x1 - x0) / n;
  for (let i = 0; i <= n; i++) {
    const x = x0 + d * i;
    cb(b, M.deckLight, x, y, z, 0.14, h - 0.05, 0.12, 'flrk');
    if (i < n) for (const k of [0.4, 0.7]) {
      const yy = y + h * k;
      b.beam(M.steel, [x, yy, z], [x + d / 2, yy - 0.08, z], 0.025); b.beam(M.steel, [x + d / 2, yy - 0.08, z], [x + d, yy, z], 0.025);
    }
  }
}
export function lifeRing(b: G, x: number, y: number, z: number) {
  b.save().translate(x, y, z).rotateX(Math.PI / 2);
  const n = 12, pts: Vec3[] = [];
  for (let i = 0; i <= n; i++) pts.push([Math.cos((i / n) * 6.2832) * 0.3, 0, Math.sin((i / n) * 6.2832) * 0.3]);
  for (let i = 0; i < 4; i++) b.tube(i % 2 ? M.orange : M.life, pts.slice(i * 3, i * 3 + 4), 0.07, { radial: 5 });
  b.restore();
}
export function flag(b: G, x: number, y: number, z: number, h: number, m: Surface = M.flag, rot = 0.6) {
  b.cylinder(M.steel, x, y, z, 0.07, h, 6, { rTop: 0.04 });
  b.ellipsoid(M.steel, [x, y + h, z], 0.1, 6, 4);
  b.at(x, y + h - 1.3, z, rot, () => {
    const n = 6, p = (k: number, v: number): Vec3 => [(k / n) * 1.8, v - k * 0.04, 0.1 * Math.sin(k * 1.4)];
    for (let i = 0; i < n; i++) {
      const pts = [p(i, 0), p(i + 1, 0), p(i + 1, 1.2), p(i, 1.2)], uv = (q: Vec3): [number, number] => [q[0], q[1] + (q[0] / 1.8) * n * 0.04];
      facet(b, m, pts, uv, [0, 0, 1]); facet(b, m, pts, uv, [0, 0, -1]);
    }
  });
}
export function downpipe(b: G, x: number, y0: number, y1: number, z: number, m: Surface = M.frame) {
  b.cylinder(m, x, y0, z + 0.1, 0.06, y1 - y0, 6, { top: false });
  for (let y = y0 + 0.8; y < y1; y += 1.8) cb(b, m, x, y, z + 0.07, 0.16, 0.05, 0.14, 'flrt');
}
/** Raised planter bed. */
export function bed(b: G, x0: number, x1: number, z0: number, z1: number, y: number, h = 0.5, m: Surface = M.kerb) {
  bx(b, m, x0, x1, y, y + h, z0, z1, 'flrk');
  flat(b, M.soil, x0, x1, y + h, z0, z1);
}
/** Black mooring pile with a white cap. */
export function dolphin(b: G, x: number, y0: number, z: number, top: number) {
  b.cylinder(M.fender, x, y0, z, 0.36, top - y0, b.pick(10, 6), { top: false });
  b.lathe(M.bit, [[0.4, 0], [0.4, 0.3], [0.05, 0.85]], x, top, z, b.pick(10, 6));
}
/** One soft plume of spray. uv.y runs from nozzle to tip. */
function plume(b: G, x: number, y: number, z: number, r: number, h: number, seg: number, seed: number, prof = [[0.9, 0], [1, 0.4], [0.85, 0.8], [0.35, 1]]) {
  b.shade({ phase: seed }, () => {
    b.begin(M.spray);
    let prev: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      const col = prof.map(([k, v]) => b.vert(x + c * r * k, y + v * h, z + s * r * k, c * 0.95, 0.3, s * 0.95, a * r, v));
      if (i) for (let j = 0; j + 1 < col.length; j++) q4(b, prev[j], col[j], col[j + 1], prev[j + 1]);
      prev = col;
    }
  });
}
/** Cluster of foam jets. */
export function jets(b: G, x: number, y: number, z: number, r: number, h: number, n = 14, fall = 0.55, w = 0.2) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, d = r * Math.sqrt((i + 0.5) / n), k = h * (1 - fall * (d / r)) * (0.75 + 0.5 * hash(i + x));
    plume(b, x + Math.cos(a) * d, y, z + Math.sin(a) * d, r * (b.lod ? w * 1.6 : w), k * 1.15, b.lod ? 5 : 8, hash(i * 3 + z));
  }
}
/** Low mound of churned water. */
export function mound(b: G, x: number, y: number, z: number, r: number, h: number) {
  for (let i = 0; i < 3; i++) plume(b, x, y, z, r * (1 - i * 0.3), h * (0.6 + i * 0.3), b.lod ? 8 : 16, 0.3 * i, [[1, 0], [0.85, 0.45], [0.55, 0.8], [0.1, 1]]);
  jets(b, x, y, z, r * 0.8, h, b.lod ? 5 : 14, 0.6, 0.25);
}
