// What crosses Merchant Road, after photos of the street (kartaview-1877724937-f305, kartaview-1877743145): a
// weathered concrete footbridge with a planted trough and a thin roof, and a green direction gantry beyond it.
import type * as THREE from 'three';
import { G, Rng, Xf, type Rect } from '../../../lookdev/stretch/dress/geo';
import type { Run } from '../../../lookdev/stretches/merchant/layout';
import { K } from '../../../lookdev/stretches/merchant/material';
import { headingAlong, type PlantSpec } from '../../../vegetation/core/api';

/** The footbridge as `stretches/merchant/structures.ts` lays it out. */
const A = [-852.5, -515] as const, B = [-813.5, -551.8] as const, Y = 4, UNDER = 5.9, TOP = UNDER + 0.9, HW = 1.6;

export interface Span { f: Xf; L: number; piers: number[]; mid: number; flip: boolean }

export function spanOf(run: Run, clear: (x: number, z: number) => number): Span {
  const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz), f = Xf.facing([A[0], Y, A[1]], -dz / L, dx / L);
  const piers: number[] = [];
  for (let x = 2, last = -20; x < L - 1; x += 1) {
    const p = f.p(x, 0, 0);
    if (x - last < 16 || clear(p[0], p[2]) < 1.6) continue;
    last = x; piers.push(x);
  }
  let mid = 0, best = 1e9;
  for (let x = 0; x < L; x++) { const p = f.p(x, 0, 0), c = clear(p[0], p[2]); if (c < best) { best = c; mid = x; } }
  const c0 = f.p(mid, 0, 0), back = run.p(run.track.locate(c0[0], Y, c0[2]).s - 40, 0), to = f.d(0, 0, 1);
  return { f, L, piers, mid, flip: (back[0] - c0[0]) * to[0] + (back[2] - c0[2]) * to[2] < 0 };
}

/** Whether a point of the stretch's structures belongs to the span. */
export function inSpan(S: Span, x: number, y: number, z: number) {
  const dx = x - A[0], dz = z - A[1], u = dx * S.f.x[0] + dz * S.f.x[2], w = dx * S.f.z[0] + dz * S.f.z[2], h = y - Y;
  if (u < -0.05 || u > S.L + 0.05 || Math.abs(w) > HW + 0.21) return false;
  return h > -0.6 && h < TOP + 3;
}

const CONC = 0x8a8074, DARK = 0x6c645a, STEEL = 0x5e5850, ROOF = 0x5a5650, RAIL = 0x7c7468;

/** Seven-segment strokes for the clearance figure. */
const SEG: Record<string, string> = { '4': 'fgbc', '5': 'afgcd' };
function digit(g: G, ch: string, x: number, y: number, w: number, h: number, z: number) {
  const t = w * 0.22, m = y + h / 2;
  const S: Record<string, [number, number, number, number]> = {
    a: [x, y + h - t, x + w, y + h], g: [x, m - t / 2, x + w, m + t / 2], d: [x, y, x + w, y + t],
    f: [x, m, x + t, y + h], b: [x + w - t, m, x + w, y + h], e: [x, y, x + t, m], c: [x + w - t, y, x + w, m],
  };
  for (const s of SEG[ch] ?? '') g.panel(...S[s]!, z);
}

export function drawBridge(g: G, S: Span, rich: boolean, plants: PlantSpec[]) {
  const { f, L } = S, rng = new Rng(736);
  const use = (k: number, hex: number, par = 0.7) => g.m(k, hex, 0, par);
  const both = (x0: number, y0: number, x1: number, y1: number, z: number) => { g.panel(x0, y0, x1, y1, z); g.back(x0, y0, x1, y1, z); };
  const lip = TOP + 0.15, edge = HW + 0.4, railZ = HW - 0.15, roof = TOP + 2.6, front = S.flip ? -1 : 1;
  g.in(f, () => {
    use(K.concrete, CONC); g.bx(0, UNDER + 0.45, -HW, L, TOP, HW);
    use(K.concrete, DARK); g.bx(0, UNDER + 0.15, -HW * 0.6, L, UNDER + 0.45, HW * 0.6, 4, 0.8);
    for (const sd of [-1, 1]) {
      const span = (d0: number, d1: number): [number, number] => (sd > 0 ? [d0, d1] : [-d1, -d0]);
      const [z0, z1] = span(HW, edge);
      use(K.concrete, CONC); g.bx(0, UNDER + 0.4, z0, L, lip, z1, 4 | (sd > 0 ? 32 : 16));
      use(K.concrete, DARK);
      for (const y of [UNDER + 0.55, UNDER + 0.72]) { const [a, b] = span(edge, edge + 0.03); g.bx(0, y, a, L, y + 0.05, b, sd > 0 ? 32 : 16); }
      use(K.flat, 0x3a3028, 1); g.top(0.1, z0 + 0.05, L - 0.1, z1 - 0.05, lip + 0.005);
      const rz = sd * railZ;
      use(K.metal, RAIL);
      g.bx(0, TOP + 1.1, rz - 0.03, L, TOP + 1.16, rz + 0.03);
      g.bx(0, TOP + 0.6, rz - 0.02, L, TOP + 0.64, rz + 0.02, 8);
      for (let x = 0.1; x < L; x += rich ? 0.16 : 0.32) both(x, TOP, x + 0.03, TOP + 1.1, rz);
    }
    // Thin roof on paired posts.
    const bays = Math.round(L / 5), bay = L / bays;
    use(K.metal, STEEL);
    for (let i = 0; i <= bays; i++) {
      const x = Math.min(L - 0.3, Math.max(0.3, i * bay));
      for (const sd of [-1, 1]) g.box(x, TOP, sd * (railZ - 0.08), 0.09, roof - TOP, 0.09, 12);
      g.bx(x - 0.04, roof - 0.12, -HW, x + 0.04, roof, HW, 4);
    }
    use(K.coat, ROOF, 0.6); g.bx(0, roof, -HW - 0.15, L, roof + 0.12, HW + 0.15);
    use(K.concrete, CONC);
    for (const x of S.piers) { g.bx(x - 0.45, -0.5, -0.55, x + 0.45, UNDER + 0.15, 0.55, 12, 0.7); g.bx(x - 0.55, UNDER - 0.4, -HW * 0.8, x + 0.55, UNDER + 0.15, HW * 0.8, 4); }
  });

  // Clearance sign on the face drivers see.
  g.in(f.at(S.mid, 0, 0, S.flip ? Math.PI : 0), () => {
    const sx = -3, sy = UNDER + 0.72, s = 0.42, z = edge + 0.06;
    use(K.metal, 0x6a6e72); g.bx(sx - s, sy - s, edge, sx + s, sy + s, z);
    use(K.flat, 0xd8d8d2, 0.6); g.panel(sx - s, sy - s, sx + s, sy + s, z + 0.005);
    use(K.flat, 0xb02a28, 0.6); g.disc(sx, sy, z + 0.01, s * 0.94, 24);
    use(K.flat, 0xdcdcd6, 0.6); g.disc(sx, sy, z + 0.015, s * 0.74, 24);
    use(K.flat, 0x1c1c1c, 0.6);
    const zf = z + 0.02;
    g.tri([sx - 0.08, sy + 0.25, zf], [sx, sy + 0.16, zf], [sx + 0.08, sy + 0.25, zf]);
    g.tri([sx - 0.08, sy - 0.25, zf], [sx + 0.08, sy - 0.25, zf], [sx, sy - 0.16, zf]);
    digit(g, '4', sx - 0.19, sy - 0.09, 0.1, 0.18, zf);
    g.panel(sx - 0.06, sy - 0.09, sx - 0.03, sy - 0.06, zf);
    digit(g, '5', sx, sy - 0.09, 0.1, 0.18, zf);
    for (const d of [0.13, 0.18, 0.23]) g.panel(sx + d, sy - 0.09, sx + d + 0.025, sy + 0.02, zf);
    g.panel(sx + 0.13, sy, sx + 0.255, sy + 0.025, zf);
  });

  // Shrubs along the trough drivers see.
  const sign = S.flip ? S.mid + 3 : S.mid - 3;
  const heading = headingAlong(f.x[0], f.x[2]) + (front > 0 ? Math.PI : 0);
  for (let x = Math.max(2, S.mid - 22); x < Math.min(L - 2, S.mid + 22); x += 4.4) {
    if (Math.abs(x - sign) < 2.2) continue;
    plants.push({ species: 'bed-layered', position: f.p(x, lip - 0.2, front * (HW + 0.25)), scale: 1.5, crown: 1.4, heading, variant: 4 });
    if (rng.p(0.5)) plants.push({ species: 'bougainvillea', position: f.p(x + rng.r(-1, 1), lip - 0.1, front * (HW + 0.3)), height: rng.r(0.8, 1.0), crown: 1.8, variant: 0 });
  }
}

// ---- Direction gantry. Its lettering goes into the atlas cells of race hoardings the stretch no longer draws.
const CELL = { x: 0, y: 512, w: 768, h: 128 };
const rect = (x: number, y: number, w: number, h: number): Rect => [x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024];
export const CHEV_L = rect(514, 642, 252, 124), CHEV_R = rect(770, 642, 252, 124);
const GANTRY = rect(CELL.x + 2, CELL.y + 2, CELL.w - 4, CELL.h - 4);

/** Paints the gantry's legend into the stretch's atlas. Returns the undo. */
export function paintLegend(tex: THREE.Texture): (() => void) | null {
  const cv = tex.image as HTMLCanvasElement | undefined, g = cv?.getContext?.('2d');
  if (!g) return null;
  const { x, y, w, h } = CELL, was = g.getImageData(x, y, w, h);
  g.save(); g.translate(x, y);
  g.fillStyle = '#1a6a48'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e2e4de'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = '#e2e4de'; g.fillRect(470, 6, 3, h - 12); g.fillRect(6, 66, w - 12, 2);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 34px Arial, Helvetica, sans-serif'; g.fillText('Clemenceau Avenue', 238, 38, 420);
  g.fillStyle = '#1a3f80'; g.fillRect(520, 18, 200, 40);
  g.fillStyle = '#e2e4e6'; g.font = '600 28px Arial, Helvetica, sans-serif'; g.fillText('CTE (AYE)', 620, 39, 180);
  for (const c of [130, 350, 620]) {
    g.fillRect(c - 4, 76, 8, 22);
    g.beginPath(); g.moveTo(c - 17, 96); g.lineTo(c + 17, 96); g.lineTo(c, 116); g.fill();
  }
  g.restore();
  tex.needsUpdate = true;
  return () => { g.putImageData(was, x, y); tex.needsUpdate = true; };
}

export const GANTRY_AT = 758;

export function drawGantry(g: G, run: Run) {
  const q = run.at(GANTRY_AT), f = Xf.facing(run.p(GANTRY_AT, 0), -q.fx, -q.fz);
  const use = (k: number, hex: number, par = 0.7) => g.m(k, hex, 0, par);
  // Local +x runs to the driver's right.
  const l = -(q.l + 1.2), r = q.r + 1.0, y0 = 5.6, y1 = 7.4, x0 = -7.4, x1 = 4.0, mid = (y0 + y1) / 2;
  g.in(f, () => {
    // One slim beam carries the sign between the posts.
    use(K.metal, 0x80858a);
    for (const x of [l, r]) g.cyl(x, -0.2, 0, 0.17, mid + 0.1, 10, 0.13);
    g.bar([l, mid - 0.2, 0], [r, mid - 0.2, 0], 0.18, 0.22);
    use(K.coat, 0x7c8084, 0.6); g.bx(x0, y0, 0.12, x1, y1, 0.2);
    g.img(GANTRY, 0.3, K.sign); g.panel(x0, y0, x1, y1, 0.21);
    use(K.concrete, 0x8e8b84);
    for (const x of [l, r]) g.bx(x - 0.35, -0.2, -0.35, x + 0.35, 0.35, 0.35, 8);
    // Clearance discs on both posts.
    for (const x of [l, r]) {
      use(K.flat, 0xb02a28, 0.6); g.disc(x, 4.6, 0.25, 0.45, 16);
      use(K.flat, 0xdcdcd6, 0.6); g.disc(x, 4.6, 0.26, 0.35, 16);
      use(K.flat, 0x1c1c1c, 0.6);
      g.tri([x - 0.09, 4.87, 0.27], [x, 4.77, 0.27], [x + 0.09, 4.87, 0.27]);
      g.tri([x - 0.09, 4.33, 0.27], [x + 0.09, 4.33, 0.27], [x, 4.43, 0.27]);
      digit(g, '4', x - 0.16, 4.51, 0.11, 0.18, 0.27); digit(g, '5', x + 0.04, 4.51, 0.11, 0.18, 0.27);
    }
  });
}
