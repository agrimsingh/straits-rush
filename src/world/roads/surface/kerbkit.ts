// Simple kerbside kit: gutter grates, kerb inlets and covers.
// Everything is laid out in a local frame on the kerb line and goes into the shared surface mesh.
import { SURFACE_ID, type SurfaceName } from '../kit/surfaces';
import type { Emitter } from './emit';

/** Depth of the gutter grate into the road; kerb paint starts at least this far out. */
export const GUTTER = 0.2;

export function use(em: Emitter, s: SurfaceName, r = 1, g = r, b = r) { const m = em.m; m.sid = SURFACE_ID[s]; m.r = r; m.g = g; m.b = b; m.ao = 1; }

/** Local frame on a kerb: u along it, o outward from the road. */
export class KerbFrame {
  constructor(readonly em: Emitter, readonly x: number, readonly y: number, readonly z: number, readonly ux: number, readonly uz: number, readonly ox: number, readonly oz: number, readonly slope = 0) {}
  p(u: number, o: number, y: number) { return [this.x + this.ux * u + this.ox * o, y + this.slope * u, this.z + this.uz * u + this.oz * o]; }
  flat(u0: number, u1: number, o0: number, o1: number, y: number, ao0 = 1, ao1 = 1) {
    this.em.quad(this.p(u0, o0, y), this.p(u1, o0, y), this.p(u1, o1, y), this.p(u0, o1, y), 0, 1, 0, u0, u1, o0, o1, ao0, ao1);
  }
  /** Vertical panel facing the road, heights above the carriageway. */
  face(u0: number, u1: number, h0: number, h1: number, o: number, ao0 = 0.6, ao1 = 0.9) {
    this.em.quad(this.p(u0, o, this.y + h0), this.p(u1, o, this.y + h0), this.p(u1, o, this.y + h1), this.p(u0, o, this.y + h1), -this.ox, 0, -this.oz, u0, u1, h0, h1, ao0, ao1);
  }
}

/** Narrow grate lying in the gutter between kerb and paint. */
export function gutterGrate(k: KerbFrame, half: number, up: number, fine: boolean) {
  const y = k.y + up;
  use(k.em, 'rubber', 0.25);
  k.flat(-half, half, -GUTTER, -0.02, y, 0.5, 0.5);
  use(k.em, 'concrete', 0.3);
  const n = fine ? 10 : 4, pitch = (2 * half) / n;
  for (let i = 0; i < n; i++) { const u = -half + (i + 0.5) * pitch; k.flat(u - pitch * 0.25, u + pitch * 0.25, -GUTTER + 0.03, -0.04, y + 0.004); }
  k.flat(-half, half, -GUTTER, -GUTTER + 0.035, y + 0.005);
}

/** Opening in the kerb face under a precast lintel. */
export function kerbInlet(k: KerbFrame, half: number, height: number, lintel: boolean) {
  const F = -0.03;
  use(k.em, 'rubber', 0.2);
  k.face(-half, half, -0.01, 0.1, F, 0.3, 0.3);
  if (!lintel) return;
  use(k.em, 'concrete', 0.8);
  k.face(-half - 0.15, half + 0.15, 0.1, height + 0.012, F - 0.006, 0.8, 1);
  k.face(-half - 0.15, -half, -0.01, 0.1, F - 0.006);
  k.face(half, half + 0.15, -0.01, 0.1, F - 0.006);
  k.flat(-half - 0.15, half + 0.15, F - 0.006, 0.2, k.y + height + 0.014);
}

/** Plain square cover with a frame and rows of studs. */
export function studdedCover(k: KerbFrame, o: number, half: number, y: number, fine: boolean, t = 1) {
  use(k.em, 'steelDark', 0.95 * t, 0.9 * t, 0.86 * t);
  k.flat(-half, half, o - half, o + half, y);
  use(k.em, 'steelDark', 1.7 * t, 1.62 * t, 1.55 * t);
  const h = half - 0.05;
  k.flat(-h, h, o - h, o + h, y + 0.004);
  if (!fine) return;
  use(k.em, 'steelDark', 2.2 * t, 2.1 * t, 2.0 * t);
  for (let i = 0; i < 4; i++) { const v = o - h + ((i + 0.5) * 2 * h) / 4; k.flat(-h + 0.06, h - 0.06, v - 0.02, v + 0.02, y + 0.008); }
}

/** Inspection cover over the drain behind the kerb. */
export function backCover(k: KerbFrame, top: number, soft: boolean, grated: boolean, fine: boolean) {
  const t = top + 0.012;
  if (soft) { use(k.em, 'concreteWeathered', 0.8); k.flat(-0.6, 0.6, 0.18, 0.92, t); }
  if (grated) { use(k.em, 'grate', 1); k.flat(-0.45, 0.45, 0.3, 0.8, t + 0.006); }
  else studdedCover(k, 0.55, 0.28, t + 0.006, fine);
}
