/** Cambered roof trusses with bolted gussets, purlins and longitudinal ties. */
import type { Batch, Surf, V3 } from '../../kit/batch';
import { EAVE, frameZ, hash, RIDGE, Z0, Z1 } from './layout';
import { TIE_END, TIE_RISE, trussSpan } from './plan';
import { MP } from './shade';
import { bays } from './shell';

const wood: Surf = { c: 0xa07058, r: 0.75, p: 7 };
const plate: Surf = { c: 0x966a56, r: 0.7, p: MP.gusset };

/** Nodes along half a truss, as shares of the half span. */
const LOW = [0, 0.36, 0.68], HIGH = [0.17, 0.36, 0.53, 0.7, 0.85];

function gusset(b: Batch, x: number, y: number, z: number, w: number, h: number, flip: number, bolts: boolean) {
  // Trapezoid plate through the joint; uv in metres from its centre for the bolt pattern.
  const pts: [number, number][] = [[-w / 2, -h * 0.35], [w / 2, -h * 0.35], [w * 0.22, h * 0.65], [-w * 0.22, h * 0.65]];
  const P = pts.map(([u, v]): [number, number] => [u, v * flip]);
  b.use(bolts ? plate : wood);
  for (const s of [0, Math.PI]) b.at(x, y, z, s, () => b.poly(P, 0.045));
}

export function trusses(b: Batch, coarse = false) {
  for (const { m, h } of bays) {
    const k = (RIDGE - EAVE) / h, S = trussSpan(h);
    const ry = (u: number) => RIDGE - Math.abs(u) * k - 0.17, ty = (u: number) => TIE_END + TIE_RISE * (1 - Math.abs(u) / S);
    frameZ.forEach((z, fi) => {
      if (fi === 0 || fi === frameZ.length - 1) return;
      const L = (u: number): V3 => [m + u, ty(u), z], H = (u: number): V3 => [m + u, ry(u), z];
      b.use(wood).tint(wood.c, 0.92 + 0.14 * hash(fi * 3.7 + m));
      for (const s of [-1, 1]) {
        const lo = LOW.map((f) => s * f * S), hi = HIGH.map((f) => s * f * S);
        b.beam(H(s * (h - 0.2)), H(0), 0.08, 0.15);
        b.beam(L(s * S), L(0), 0.07, 0.12);
        // Heel post.
        b.beam([m + s * S, TIE_END - 0.2, z], H(s * S), 0.09, 0.09);
        // Long diagonals fanning from each lower node, with a strut between them.
        b.beam(L(lo[0]), H(hi[1]), 0.055, 0.08);
        b.beam(L(lo[1]), H(hi[1]), 0.055, 0.08);
        b.beam(L(lo[1]), H(hi[3]), 0.055, 0.08);
        if (!coarse) {
          b.beam(L(lo[2]), H(hi[3]), 0.05, 0.07);
          b.beam(L(lo[2]), H(hi[4]), 0.05, 0.07);
        }
      }
      b.beam(L(0), H(0), 0.06, 0.09);
      if (coarse) return;
      gusset(b, m, ty(0), z, 0.5, 0.3, 1, true);
      gusset(b, m, ry(0) - 0.08, z, 0.42, 0.3, -1, true);
      for (const s of [-1, 1]) {
        for (const f of LOW.slice(1)) gusset(b, m + s * f * S, ty(f * S), z, 0.4, 0.24, 1, true);
        for (const f of [HIGH[1], HIGH[3]]) gusset(b, m + s * f * S, ry(f * S), z, 0.36, 0.24, -1, true);
        gusset(b, m + s * (S - 0.1), TIE_END + 0.05, z, 0.4, 0.3, 1, true);
      }
    });
    b.use(wood);
    // Purlins under the sheeting.
    const n = coarse ? 4 : 5;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const u = 1.65 + (i / (n - 1)) * (h - 2.3), y = RIDGE - u * k - 0.1;
      b.beam([m + s * u, y, Z0], [m + s * u, y, Z1], 0.06, 0.1);
    }
    // Ties running the length of the hall over the lower chords, and a ridge member.
    for (const f of [-LOW[1], 0, LOW[1]]) {
      const u = f * S, y = ty(u) + 0.11;
      b.beam([m + u, y, Z0], [m + u, y, Z1], 0.07, 0.1);
    }
    b.beam([m, ry(0) - 0.1, Z0], [m, ry(0) - 0.1, Z1], 0.08, 0.12);
  }
  // Timber colonnade carrying the valley over stalls 66 to 84.
  b.use(wood).box(-6.0, 3.4, Z0, -5.8, 3.95, Z1);
  for (const z of frameZ) b.cube(-6.9, 3.1, z, 0.2, 0.5, 0.2, 'yY').beam([-6.9, 3.4, z], [-5.9, 3.95, z], 0.12, 0.14);
}
