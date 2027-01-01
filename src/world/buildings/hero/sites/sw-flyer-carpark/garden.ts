// Roof garden: lawn and the circular paved terrace at the north end.
import type { Vec2, Vec3 } from '../../../core/types';
import type { Kit } from './kit';
import { M } from './look';
import { D, E, EDGE, L, NEDGE, P, ring, ROOF, SW, TU1 } from './plan';

const CU = 107, CV = 21, RO = 14, RI = 5.5;

function annulus(k: Kit, cu: number, cv: number, r0: number, r1: number, h: number, n: number, a0 = 0, a1 = Math.PI * 2) {
  const q = (a: number, r: number): Vec3 => { const [x, z] = P(cu + Math.cos(a) * r, cv + Math.sin(a) * r); return [x, k.g + h, z]; };
  for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n; k.quadT(q(a, r1), q(b, r1), q(b, r0), q(a, r0), [0, 1, 0]); }
}
const disc = (cu: number, cv: number, r: number, n: number): Vec2[] => Array.from({ length: n }, (_, i) => P(cu + Math.cos((i / n) * 6.2832) * r, cv + Math.sin((i / n) * 6.2832) * r));

/** Low wall along an arc. */
function kerb(k: Kit, cu: number, cv: number, r: number, h: number, n: number, a0 = 0, a1 = Math.PI * 2) {
  const q = (a: number, rr: number, y: number): Vec3 => { const [x, z] = P(cu + Math.cos(a) * rr, cv + Math.sin(a) * rr); return [x, k.g + y, z]; };
  const [cx, cz] = P(cu, cv);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n, m = q(a, r, 0), o: Vec3 = [m[0] - cx, 0, m[2] - cz];
    k.quadT(q(a, r, ROOF), q(b, r, ROOF), q(b, r, h), q(a, r, h), o);
    k.quadT(q(a, r - 0.3, ROOF), q(b, r - 0.3, ROOF), q(b, r - 0.3, h), q(a, r - 0.3, h), [-o[0], 0, -o[2]]);
    k.quadT(q(a, r, h), q(b, r, h), q(b, r - 0.3, h), q(a, r - 0.3, h), [0, 1, 0]);
  }
}

export function garden(k: Kit) {
  const n = k.near ? 48 : k.far ? 12 : 24;
  k.use(M.lawn);
  k.cap(ring([[0.3, EDGE + 0.3], [TU1 - 1, EDGE + 0.3], [TU1 - 1, NEDGE + 0.3], [L - 0.3, NEDGE + 0.3], [L - 0.3, D - 0.3], [SW + 0.3, D - 0.3], [SW + 0.3, 12], [0.3, 12]]), ROOF);
  // Circular terrace with a lawn at its centre and two side lobes.
  k.use(M.pave);
  annulus(k, CU, CV, RI, RO, ROOF + 0.06, n);
  k.cap(disc(CU + 11, CV - 11, 4, n / 2), ROOF + 0.05); k.cap(disc(CU + 9, CV + 13, 3.5, n / 2), ROOF + 0.05);
  k.floor(E, TU1 - 0.5, -12, CU - 10, -8, ROOF + 0.05);
  // Paved walk under the linkway canopy.
  k.cap(disc(33, 23, 15, n), ROOF + 0.04);
  if (k.far) return;
  k.use(M.cap); kerb(k, CU, CV, RI, ROOF + 0.3, n); kerb(k, CU, CV, RO + 0.3, ROOF + 0.45, n / 2, 1.9, 4.6);
  k.use({ mat: 'concrete', tint: '#6c6a64', rough: 0.9 }); kerb(k, 33, 23, 15.3, ROOF + 0.5, n);
}
