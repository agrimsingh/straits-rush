import { Batch, PAT, type Surf } from '../../kit/batch';
import { hash, type Stall } from './layout';
import { MP, slotOf, ZONE } from './shade';

/** Roller shutters seated in the stall opening, between the jambs. */
const PLANE = 0.04;
/** How far counters and their props sit back so that they clear the curtain. */
export const SETBACK = 0.31;
/** Underside of the housing. */
export const HOOD = 2.27;
const HEAD = 2.4, FOOT = 0.09, SLAT = 0.075;

const rail: Surf = { c: 0xa8aaa8, r: 0.4, m: 0.6, p: PAT.brushed };
const hood: Surf = { c: 0xb0b0aa, r: 0.5, m: 0.3, p: MP.slat };
const brass: Surf = { c: 0xa88a38, r: 0.4, m: 0.8, p: 0 };
const slot: Surf = { c: 0x1c1c1c, r: 0.8, p: 0 };
const STRIPE = 0xbcae84;
const TONES = [0xc0c0ba, 0xb6b5ae, 0xc2beb4];

/** Strip across the opening between two points of a profile given as [y, z]. */
function strip(b: Batch, x0: number, x1: number, a: [number, number], c: [number, number], u: number, n0?: number, n1?: number) {
  const dy = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dy, dz);
  const p = n0 ?? -dz / l, q = n1 ?? -dz / l, zp = Math.sqrt(1 - p * p), zq = Math.sqrt(1 - q * q), w = u + x1 - x0;
  const i = b.vert(x0, a[0], a[1], 0, p, zp, u, a[0]);
  b.vert(x1, a[0], a[1], 0, p, zp, w, a[0]);
  b.vert(x1, c[0], c[1], 0, q, zq, w, c[0]);
  b.vert(x0, c[0], c[1], 0, q, zq, u, c[0]);
  b.tri(i, i + 1, i + 2); b.tri(i, i + 2, i + 3);
}
/** Plain box that survives the thinning of coarser batches. */
const box = (b: Batch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip: string) => Batch.prototype.box.call(b, x0, y0, z0, x1, y1, z1, skip);

/** Fixed parts in the stall frame: channel guides on both jambs and the housing under the fascia. */
export function shutterFrame(b: Batch, s: Stall, coarse: boolean) {
  const e = s.w / 2 - 0.09;
  b.push(0, 0, PLANE).use(rail);
  for (const k of [-1, 1]) {
    const x = k * (e - 0.03), inner = k * (e - 0.06), lip = inner - k * 0.003, outer = k < 0 ? 'x' : 'X';
    box(b, x - 0.03, 0, -0.15, x + 0.03, HOOD, 0.035, 'yYz' + outer);
    if (!coarse) { b.use(slot); box(b, Math.min(inner, lip), 0.02, -0.03, Math.max(inner, lip), HOOD, 0.012, 'yYzZ' + outer); b.use(rail); }
  }
  // Housing with a chamfered lower edge.
  b.use(hood);
  strip(b, -e, e, [HOOD, -0.2], [HOOD, 0.0], s.n);
  strip(b, -e, e, [HOOD, 0.0], [HOOD + 0.04, 0.05], s.n);
  strip(b, -e, e, [HOOD + 0.04, 0.05], [HEAD, 0.05], s.n);
  box(b, -e, HOOD, -0.2, e, HEAD, 0.0, 'yYZ');
  // The bottom bar of a raised curtain shows under the housing.
  if (s.open) { b.use(rail); box(b, -e + 0.06, HOOD - 0.03, -0.025, e - 0.06, HOOD, 0.012, 'YxX'); }
  b.pop();
}

/** Lowered curtain in the stall frame. Tier 0 has modelled slats, 1 a flat sheet with fittings, 2 a bare sheet. */
export function curtain(b: Batch, s: Stall, tier: number) {
  const e = s.w / 2 - 0.09, x = e - 0.04, c = TONES[s.n % 3];
  const zone = s.open ? ZONE.shutter : ZONE.hall;
  const L = (ao: number) => { b.light = [0.3, ao, 0, zone]; };
  b.push(0, 0, PLANE);
  L(0.95);
  if (tier === 2) {
    b.use({ c, r: 0.6, m: 0.2, p: PAT.shutter }).quad([-e - 0.05, 0, 0], [e + 0.05, 0, 0], [e + 0.05, HEAD, 0], [-e - 0.05, HEAD, 0], [s.n, 0, s.n + 2 * e, HEAD]);
    b.light = null; b.pop(); return;
  }
  const top = HOOD + 0.01, n = Math.round((top - FOOT) / SLAT), h = (top - FOOT) / n, band = Math.round(n * 0.42);
  if (tier === 1) {
    b.use({ c, r: 0.5, m: 0.3, p: PAT.shutter }).quad([-x, FOOT, -0.01], [x, FOOT, -0.01], [x, top, -0.01], [-x, top, -0.01], [s.n, FOOT, s.n + 2 * x, top]);
    b.use({ c: STRIPE, r: 0.5, m: 0.3, p: MP.slat });
    strip(b, -x, x, [FOOT + band * h, -0.005], [FOOT + (band + 1) * h, -0.005], s.n);
  } else {
    b.use({ c, r: 0.48, m: 0.3, p: MP.slat });
    for (let i = 0; i < n; i++) {
      const y = FOOT + i * h, k = Math.min(1, 0.8 + i * 0.06, 0.65 + (n - 1 - i) * 0.15);
      // One slat a little below the middle carries the faded stripe seen on these shutters.
      b.tint(i === band ? STRIPE : c, 0.96 + 0.07 * hash(s.n * 31 + i));
      const A: [number, number] = [y, -0.016], B: [number, number] = [y + h * 0.14, -0.002], C: [number, number] = [y + h * 0.52, 0.002], D: [number, number] = [y + h * 0.9, -0.002], E: [number, number] = [y + h, -0.016];
      L(0.65 * k); strip(b, -x, x, A, B, s.n);
      L(k); strip(b, -x, x, B, C, s.n, -0.18, 0); strip(b, -x, x, C, D, s.n, 0, 0.18);
      L(0.9 * k); strip(b, -x, x, D, E, s.n);
    }
  }
  L(0.9);
  // Bottom bar with a rubber seal, a centre guide, lift handles and locks.
  b.use(rail); box(b, -x, 0.015, -0.03, x, FOOT + 0.005, 0.025, 'zxX');
  b.use(slot); box(b, -x, 0, -0.02, x, 0.015, 0.015, 'yYzxX');
  b.use(rail); box(b, -0.035, 0, -0.03, 0.035, HOOD, 0.03, 'yYz');
  if (tier === 0) for (const k of [-1, 1]) {
    const m = k * x * 0.5, lx = k * (x - 0.12);
    b.use(rail); box(b, m - 0.07, 0.04, 0.025, m + 0.07, 0.06, 0.055, 'z');
    box(b, m - 0.05, 0.72, 0.0, m + 0.05, 0.8, 0.012, 'z');
    b.use(slot); box(b, m - 0.012, 0.748, 0.012, m + 0.012, 0.772, 0.016, 'z');
    b.use(brass); box(b, lx - 0.025, 0.03, 0.025, lx + 0.025, 0.1, 0.05, 'z');
  }
  b.light = null; b.pop();
}

/** After-hours curtain for one stall, in the hall frame. */
export function shutter(b: Batch, s: Stall, tier: number) {
  b.at(s.x, 0, s.z, s.face > 0 ? Math.PI / 2 : -Math.PI / 2, () => curtain(b, s, tier));
}

/** Mark loose stock built since vertex `from`: it is taken in when the stall shuts. The lamp channel carries the stall's slot. */
export function stow(b: Batch, s: Stall, from: number) {
  const id = (slotOf(s) + 0.5) / 100;
  for (let i = from; i < b.count; i++) {
    const y = b.pos.a[i * 3 + 1], ao = b.nor.a[i * 3 + 1] > 0.7 && y < 0.1 ? 1 : 0.7 + 0.3 * Math.min(1, Math.max(0, y / 0.5));
    b.lit.push(i, 0.3, ao, id, ZONE.stow);
  }
}
