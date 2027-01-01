import type { Batch, Surf } from '../../kit/batch';
import type { Rect } from '../../kit/atlas';
import { decal, face, S } from './geo';
import * as L from './layout';

/** Hall light with occlusion `ao` for recessed faces. */
export const shade = (b: Batch, ao: number) => { b.light = ao >= 1 ? null : [0.4, ao, 0.6, 0.2]; return b; };

/** Stepped moulding along x, standing out from the plane z. Profile runs upward as [out, y][]. */
export function moulding(b: Batch, x0: number, x1: number, z: number, prof: [number, number][]) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
    if (o0 === o1 && y0 === y1) continue;
    face(b, [x0, y0, z + o0], [x1, y0, z + o0], [x1, y1, z + o1], [x0, y1, z + o1], [0, o0 - o1, y1 - y0], [x0, y0, x1, y1 + Math.abs(o1 - o0)]);
  }
  // end caps
  for (const [x, s] of [[x0, -1], [x1, 1]]) for (let i = 0; i < prof.length - 1; i++) {
    const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
    if (y1 > y0) face(b, [x, y0, z], [x, y0, z + o0], [x, y1, z + o1], [x, y1, z], [s, 0, 0]);
  }
}

/** Raised frame around a recessed panel on the plane z. */
export function frame(b: Batch, x0: number, y0: number, x1: number, y1: number, z: number, w: number, d: number) {
  b.box(x0, y0, z, x1, y0 + w, z + d, 'z'); b.box(x0, y1 - w, z, x1, y1, z + d, 'z');
  b.box(x0, y0 + w, z, x0 + w, y1 - w, z + d, 'zyY'); b.box(x1 - w, y0 + w, z, x1, y1 - w, z + d, 'zyY');
}

/** Built-up lettering: stacked layers give the glyphs sides and stand them off the fascia. */
export function letters(b: Batch, r: Rect, x: number, y: number, z: number, w: number, h: number, face_: Surf, side: Surf, depth = 0.05) {
  b.use(side);
  for (let i = 0; i < 3; i++) decal(b, r, x, y, z + (depth * i) / 3, w, h);
  b.use(face_); decal(b, r, x, y, z + depth, w, h);
}

/** Flush downlight in a soffit at y: a flat trim ring around the lamp. */
function downlight(b: Batch, x: number, y: number, z: number) {
  b.use(S(0x8c8a86, 0.6)).lathe(x, y - 0.006, z, [[0.065, 0], [0.095, 0]], 10);
  b.use(S(0xffe6c4, 0.5, 0, 0, 4)).lathe(x, y - 0.006, z, [[0, 0], [0.065, 0]], 10);
}

/** Narrow twin-slot air diffuser let flush into a soffit, running along z. */
function airSlot(b: Batch, x: number, y: number, z0: number, z1: number) {
  const strip = (o: number, w: number, d: number) => face(b, [x + o - w, y - d, z0], [x + o + w, y - d, z0], [x + o + w, y - d, z1], [x + o - w, y - d, z1], [0, -1, 0]);
  b.use(S(0xb8b6b0, 0.7)); strip(0, 0.07, 0.004);
  b.use(S(0x2c2b2a, 0.8)); strip(-0.025, 0.014, 0.008); strip(0.025, 0.014, 0.008);
}

/** Fittings of the smooth soffits under both galleries. */
export function* soffits(b: Batch) {
  const y = L.F1 - L.SLAB, y2 = L.F2 - 0.7;
  const solid = (x: number, z: number) => L.voidDepth(x, z) < -0.5 && z > L.frontZ(x) + 0.3 && z < L.backZ(x) - 0.3;
  for (const x of [-9, 9]) for (let z = 27; z < 112; z += 9) if (solid(x, z + 1.5) && solid(x, z + 7.5)) airSlot(b, x, y, z + 1.5, z + 7.5);
  for (let i = -5; i < 5; i++) {
    yield;
    for (let j = 4; j < 56; j++) {
      const x = (i + 0.5) * 2.25, z = (j + 0.5) * 2.25;
      if (Math.abs(x) < 10.8 && solid(x, z)) downlight(b, x, y, z);
      if (x > L.FC + 0.3 && x < L.edge2(z) - 0.4 && z > L.frontZ(x) + 0.3 && z < L.backZ(x) - 0.3) downlight(b, x, y2, z);
    }
  }
}
