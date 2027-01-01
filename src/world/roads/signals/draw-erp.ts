// ERP gantry: deep white housing over the lanes, or an open steel truss.
import { laneCenter } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { symPlate } from './catalogue';
import { ERP_DEPTH, type Gantry } from './gantries';
import type { FaceOut } from './lamps';
import type { Plate } from './legend';
import { back, front, wx, wz } from './shape';
import { blockedAt } from './site';

const WHITE = 0xf4f4f0, REAR = 0xc4c8cc, SEAM = 0x8c9094, DARK = 0x3a3d42;

/**
 * Clad housing: off-white toward traffic over a matte grey body. Full white on every side burns out
 * under the street lamps that hang level with it.
 */
function housing(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, ao = 1) {
  m.use('paintWorn', REAR, ao).box(x, y, z, w, h, d, true);
  m.use('paint', WHITE, ao); front(m, x - w / 2, y, x + w / 2, y + h, z - d / 2 - 0.01);
}

/** Open box truss between xa and xb. */
function truss(m: MeshBuilder, xa: number, xb: number, y: number, h: number, z0: number, z1: number, far: boolean) {
  m.use('steel', 0xd8d8d4);
  const len = xb - xa, mid = (xa + xb) / 2, t = far ? 0.3 : 0.16;
  for (const z of [z0, z1]) for (const yy of [y, y + h - t]) m.box(mid, yy, z, len, t, t, true);
  if (far) return;
  const n = Math.max(2, Math.round(len / 1.8)), d = len / n;
  for (let i = 0; i <= n; i++) {
    const x = xa + i * d;
    for (const z of [z0, z1]) {
      m.box(x, y, z, 0.09, h, 0.09);
      if (i < n) m.tube([x, i % 2 ? y + h - 0.08 : y + 0.08, z], [x + d, i % 2 ? y + 0.08 : y + h - 0.08, z], 0.05, 0.05, 4);
    }
    m.box(x, y, (z0 + z1) / 2, 0.08, 0.08, z1 - z0, true);
  }
}

export function drawErp(ctx: TileCtx, g: Gantry, out: FaceOut[], m: MeshBuilder, xa: number, xb: number, ya: number, yb: number, y0: number) {
  const far = ctx.lod > 0, { f, face } = g, e = g.step.e;
  const world = (x: number, z: number): [number, number] => [f.x + wx(face, x, z), f.z + wz(face, x, z)];
  const put = (p: Plate, x: number, y: number, z: number, glow: number) => { const [X, Z] = world(x, z); out.push({ face: p.face, x: X, y, z: Z, h: face, w: p.w, t: p.h, s: p.shape, g: glow }); };
  const lanes = Array.from({ length: g.lanes }, (_, i) => g.step.dir * laneCenter(e, g.step.dir, i));
  m.place(f.x, 0, f.z, face);

  // legs with guardrails and height-limit roundels
  for (const [x, y, s] of [[xa, ya, -1], [xb, yb, 1]]) {
    const top = y0 + (g.truss ? 2.0 : 1.6);
    m.use('steel', 0xc8ccd0);
    if (far) { m.box(x, y - 0.2, 0.4, 0.45, top - y + 0.2, 0.45); continue; }
    for (const z of [-0.4, 1.2]) m.box(x, y - 0.2, z, 0.4, top - y + 0.2, 0.4);
    for (let h = y + 1.5; h < y0 - 0.5; h += 2.2) m.box(x, h, 0.4, 0.14, 0.14, 1.6, true);
    m.use('concreteWeathered', 0xffffff, 0.85).box(x, y - 0.4, 0.4, 0.75, 0.75, 2.4);
    const [gx, gz] = world(x - s * 0.55, 0.4);
    if (!blockedAt(ctx.clear, { x: gx, y, z: gz }, 1, 0.3)) {
      const rx = x - s * 0.6;
      m.use('steel', 0xe0e0dc).box(rx, y + 0.5, -0.6, 0.08, 0.32, 8, true);
      m.use('steelDark');
      for (let z = -4.2; z <= 3.2; z += 1.8) m.box(rx + s * 0.1, y - 0.1, z, 0.1, 0.85, 0.12);
    }
    const lim = symPlate('heightLimit', '4.5m', 1.3);
    m.use('aluminium', 0xb0b0b0).box(x, y + 2.6, -0.62, 0.5, 0.5, 0.04);
    put(lim, x, y + 2.85, -0.66, 0.3);
  }

  if (g.truss) {
    truss(m, xa, xb, y0 + 0.4, 1.5, -0.4, 1.2, far);
    if (!far) for (const x of lanes) { m.use('paint', 0xd0d0cc).box(x, y0, 0.4, 0.6, 0.4, 0.5, true); }
    m.reset();
    return;
  }

  // housing spans the lanes; any longer reach is open truss
  const lo = Math.max(xa - 0.3, Math.min(...lanes) - e.laneWidth / 2 - 1.2), hi = Math.min(xb + 0.3, Math.max(...lanes) + e.laneWidth / 2 + 1.2);
  const a = lo - xa < 2.5 ? xa - 0.3 : lo, b = xb - hi < 2.5 ? xb + 0.3 : hi;
  if (a > xa) truss(m, xa, a + 0.2, y0 + 0.6, 1.4, -0.4, 1.2, far);
  if (b < xb) truss(m, b - 0.2, xb, y0 + 0.6, 1.4, -0.4, 1.2, far);
  const len = b - a, mid = (a + b) / 2, cx = (Math.min(...lanes) + Math.max(...lanes)) / 2;
  const zf = -1.1, zb = 1.9, step = Math.min(1.6, len * 0.1), tier = y0 + 1.35, top = y0 + ERP_DEPTH;

  housing(m, mid, tier, (zf + zb) / 2, len, top - tier, zb - zf);
  housing(m, mid, y0 + 0.3, (zf + zb) / 2 + 0.1, len - step * 2, tier - y0 - 0.3, zb - zf - 0.3, 0.95);

  const ew = Math.min(4.4, len * 0.36), ledW = Math.min(len * 0.5, ew * 1.7);
  put({ face: { k: 'erpLed', top: true }, w: ledW, h: 0.62, shape: 'rect' }, cx, top - 0.4, zf - 0.03, 0.3);
  put({ face: { k: 'erp' }, w: ew, h: 1.45, shape: 'rect' }, cx, tier + 1.05, zf - 0.03, 0.6);
  put({ face: { k: 'erpLed' }, w: ew, h: 0.5, shape: 'rect' }, cx, tier + 0.05, zf - 0.03, 0.5);

  if (!far) {
    m.use('paint', SEAM);
    const n = Math.max(3, Math.round(len / 2.6));
    for (let i = 1; i < n; i++) {
      const x = a + (len * i) / n;
      front(m, x - 0.025, tier, x + 0.025, top, zf - 0.02); back(m, x - 0.025, tier, x + 0.025, top, zb + 0.012);
      if (x > a + step + 0.2 && x < b - step - 0.2) front(m, x - 0.025, y0 + 0.3, x + 0.025, tier, zf + 0.25 - 0.02);
    }
    front(m, a, top - 0.78, b, top - 0.73, zf - 0.02);
    front(m, a + step, tier - 0.03, b - step, tier + 0.03, zf - 0.02);
    // antenna units along the lower edge and under the housing
    const units = Math.max(3, Math.round((len - step * 2) / 1.9));
    for (let i = 0; i < units; i++) {
      const x = a + step + ((len - step * 2) * (i + 0.5)) / units;
      m.use('paint', i % 2 ? 0x55595e : DARK).box(x, tier - 0.42, zf - 0.12, 0.62, 0.36, 0.4, true);
      m.use('paint', 0x9a9c9c).box(x, y0, zf + 0.6, 0.5, 0.3, 0.5, true);
    }
    for (const x of lanes) m.use('paint', DARK).box(x + 0.5, y0 + 0.05, zb - 0.4, 0.22, 0.25, 0.35, true);
    const off = Math.min(len / 2 - 1.1, ew / 2 + 1.5);
    for (const s of [-1, 1]) put(symPlate('wErp', undefined, 1.7), cx + s * off, tier + 1.0, zf - 0.03, 0.4);
    ctx.light({ x: f.x, y: y0 - 0.3, z: f.z, color: 0xfff0dc, intensity: 1, radius: 14, kind: 'street' });
  }
  m.reset();
}
