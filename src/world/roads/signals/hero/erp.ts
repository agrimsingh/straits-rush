// The Fullerton Road ERP gantry: a galvanised box truss on paired round columns, clad on the
// northbound face with separate white panels, a dark display and rows of antenna units.
import { laneCenter } from '../../kit/geom';
import type { TileCtx } from '../../kit/layer';
import type { MeshBuilder } from '../../kit/mesh';
import type { Gantry } from '../gantries';
import type { FaceOut } from '../lamps';
import type { Plate } from '../legend';
import { back, wx, wz } from '../shape';
import { blockedAt } from '../site';
import { racing } from '../stretch';
import { bbox, bend, bolt, face, galv, lathe, mat, pipe } from './model';

/** Height of the whole structure above its underside. */
export const HERO_ERP_DEPTH = 3.3;

const Z0 = -0.7, Z1 = 0.7;

function truss(m: MeshBuilder, xa: number, xb: number, y: number, h: number, lod: number) {
  galv(m);
  const seg = lod === 0 ? 8 : 4, r = lod ? 0.12 : 0.085;
  for (const z of [Z0, Z1]) for (const yy of [y, y + h]) m.tube([xa, yy, z], [xb, yy, z], r, r, seg);
  if (lod > 1) return;
  const n = Math.max(2, Math.round((xb - xa) / (lod ? 3.2 : 1.7))), d = (xb - xa) / n;
  for (let i = 0; i < n; i++) {
    const x = xa + i * d, up = i % 2 === 0;
    for (const z of [Z0, Z1]) m.tube([x, up ? y : y + h, z], [x + d, up ? y + h : y, z], 0.045, 0.045, lod ? 3 : 5);
    if (lod) continue;
    m.tube([x, y, Z0], [x, y, Z1], 0.04, 0.04, 4); m.tube([x, y + h, Z0], [x, y + h, Z1], 0.04, 0.04, 4);
    m.tube([x, y, up ? Z0 : Z1], [x + d, y, up ? Z1 : Z0], 0.035, 0.035, 4);
  }
}

function columns(m: MeshBuilder, x: number, y: number, top: number, lod: number) {
  if (lod) { galv(m).cyl(x, y - 0.2, 0, 0.3, 0.3, top - y + 0.2, 5, false); return; }
  mat(m, 'concreteWeathered', 0xffffff, 0.9); bbox(m, x, y + 0.05, 0, 0.9, 0.6, 2.5, 0.05);
  for (const z of [Z0, Z1]) {
    galv(m); lathe(m, [[0.34, y + 0.35, 0.7], [0.34, y + 0.4], [0.2, y + 0.4, 0.6], [0.2, y + 1.2], [0.2, top], [0, top]], 14, x, z);
    for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78; bolt(m, x + Math.cos(a) * 0.27, y + 0.4, z + Math.sin(a) * 0.27, 0.025); }
  }
  galv(m);
  for (let h = y + 2.2; h < top - 2; h += 2.4) m.tube([x, h, Z0], [x, h, Z1], 0.07, 0.07, 6);
  m.tube([x, top - 2.6, Z0], [x, top - 1.4, Z1], 0.06, 0.06, 6);
  // conduit up the column
  mat(m, 'paint', 0x8a8d90); m.tube([x + 0.23, y + 0.35, Z1], [x + 0.23, top - 1.3, Z1], 0.03, 0.03, 5);
}

/** W-beam guardrail along local Z. */
function guardrail(m: MeshBuilder, x: number, y: number, s: number) {
  const prof = [[0, 0.45], [-0.07, 0.52], [0, 0.6], [-0.07, 0.68], [0, 0.76]];
  galv(m);
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a, b] = [prof[i], prof[i + 1]];
    for (const k of [-1, 1]) face(m, [x + s * a[0], y + a[1], -5], [x + s * a[0], y + a[1], 4], [x + s * b[0], y + b[1], 4], [x + s * b[0], y + b[1], -5], [k, 0, 0]);
  }
  for (let z = -4.5; z <= 3.6; z += 2) m.box(x + s * 0.1, y - 0.1, z, 0.12, 0.85, 0.1);
}

/** Tilted antenna unit with a cable loop. */
function antenna(m: MeshBuilder, x: number, y: number, z: number, dir: number, hi: boolean) {
  const w = 0.24, d = 0.16 * dir;
  mat(m, 'plastic', 0x6a6d70);
  const A = [x - w, y, z], B = [x + w, y, z], C = [x + w, y - 0.42, z + d], D = [x - w, y - 0.42, z + d];
  const o = (p: number[]) => [p[0], p[1] + 0.03, p[2] + 0.09 * dir];
  face(m, A, B, C, D, [0, -0.3, -dir]); face(m, o(A), o(B), o(C), o(D), [0, 0.3, dir]);
  face(m, A, D, o(D), o(A), [-1, 0, 0]); face(m, B, C, o(C), o(B), [1, 0, 0]); face(m, D, C, o(C), o(D), [0, -1, 0]);
  if (hi) { mat(m, 'rubber'); pipe(m, bend([x + 0.1, y - 0.4, z + d], [x + 0.15, y - 0.75, z], [x + 0.3, y + 0.05, z - 0.1 * dir], 5), 0.015, 4); }
}

export function drawHeroErp(ctx: TileCtx, g: Gantry, out: FaceOut[], m: MeshBuilder, xa: number, xb: number, ya: number, yb: number, y0: number) {
  const lod = ctx.lod, hi = lod === 0, { f, face: hd } = g, e = g.step.e;
  const put = (p: Plate, x: number, y: number, z: number, glow: number) => out.push({ face: p.face, x: f.x + wx(hd, x, z), y, z: f.z + wz(hd, x, z), h: hd, w: p.w, t: p.h, s: p.shape, g: glow, ...(hi ? { hero: 1 as const } : {}) });
  m.place(f.x, 0, f.z, hd);
  const ty = y0 + 0.75, th = 1.35;
  for (const [x, y, s] of [[xa, ya, -1], [xb, yb, 1]]) {
    columns(m, x, y, ty + th, lod);
    if (hi && !blockedAt(ctx.clear, { x: f.x + wx(hd, x - s * 0.7, 0), y, z: f.z + wz(hd, x - s * 0.7, 0) }, 1, 0.4) && !racing(ctx.clear, f.x, f.z)) guardrail(m, x - s * 0.75, y, s);
  }
  truss(m, xa, xb, ty, th, lod);
  const lanes = Array.from({ length: g.lanes }, (_, i) => g.step.dir * laneCenter(e, g.step.dir, i));
  if (g.truss) {
    if (hi) for (const x of lanes) { mat(m, 'plastic', 0xb8b8b4); bbox(m, x, ty - 0.25, Z0, 0.5, 0.3, 0.4, 0.03); }
    m.reset(); return;
  }

  const lo = Math.min(...lanes) - e.laneWidth / 2 - 0.6, hiX = Math.max(...lanes) + e.laneWidth / 2 + 0.6;
  const a = Math.max(xa - 0.2, lo), b = Math.min(xb + 0.2, hiX), len = b - a, cx = (a + b) / 2;
  const zf = Z0 - 0.35, py = y0 + 0.55, ph = 2.6, dw = 4.2;
  const clad = (ao = 1) => mat(m, 'paint', 0xf4f4f0, ao);
  // Matte grey backs keep nearby street lamps from burning a hot spot into the panels.
  const rear = () => mat(m, 'paintWorn', 0xc4c8cc);

  // separate cladding panels either side of the display
  const side = (len - dw) / 2, n = Math.max(1, Math.round(side / 2.7)), pw = side / n;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const x = cx + s * (dw / 2 + pw * (i + 0.5));
    clad(); bbox(m, x, py + ph / 2, zf + 0.04, pw - 0.06, ph, 0.08, hi ? 0.015 : 0);
    rear(); back(m, x - pw / 2 + 0.04, py + 0.01, x + pw / 2 - 0.04, py + ph - 0.01, zf + 0.088);
    if (hi) {
      galv(m, 0.8);
      for (const k of [-0.3, 0.3]) m.box(x + k * pw, py + 0.1, zf + 0.12, 0.06, ph - 0.2, 0.08, true);
      for (const yy of [ty, ty + th]) m.box(x, yy - 0.04, (zf + Z0) / 2 + 0.05, 0.08, 0.08, Z0 - zf, true);
    }
    if (i === 0 && lod < 2) put({ face: { k: 'sym', sym: 'wErp' }, w: 1.5, h: 1.3, shape: 'tri' }, x, py + ph / 2, zf - 0.01, 0.4);
  }
  // display cabinet
  mat(m, 'paint', 0x3a3d42); bbox(m, cx, py + ph / 2, zf + 0.2, dw - 0.1, ph, 0.5, hi ? 0.03 : 0);
  clad(); bbox(m, cx, py + ph + 0.08, zf + 0.5, dw + 0.6, 0.16, 1.4, hi ? 0.02 : 0);
  put({ face: { k: 'erp' }, w: dw - 0.4, h: 1.35, shape: 'rect' }, cx, py + 1.55, zf - 0.06, 0.7);
  put({ face: { k: 'erpLed' }, w: dw - 0.4, h: 0.55, shape: 'rect' }, cx, py + 0.5, zf - 0.06, 0.5);

  // rear cladding strip and walkway
  rear(); m.box(cx, ty + th - 0.1, Z1 + 0.2, len, 0.7, 0.06, true);
  if (hi) {
    mat(m, 'grate'); m.box(cx, ty - 0.02, 0, len, 0.05, 1.2, true);
    galv(m);
    m.tube([a, ty + th + 0.6, Z1], [b, ty + th + 0.6, Z1], 0.03, 0.03, 5);
    for (let x = a; x <= b; x += 2.5) m.tube([x, ty + th, Z1], [x, ty + th + 0.6, Z1], 0.03, 0.03, 4);
    m.box(cx, ty - 0.12, zf + 0.1, len, 0.1, 0.1, true);
    const units = Math.round(len / 1.6);
    for (let i = 0; i < units; i++) {
      const x = a + (len * (i + 0.5)) / units;
      antenna(m, x, ty - 0.12, zf + 0.1, -1, ctx.quality !== 'low' && i % 2 === 0);
      if (i % 2) antenna(m, x, ty - 0.05, Z1, 1, false);
    }
    for (const x of lanes) { mat(m, 'plastic', 0xd8d8d4); bbox(m, x + 0.6, ty + th + 0.75, Z1 + 0.1, 0.2, 0.2, 0.45, 0.03); }
    ctx.light({ x: f.x, y: y0 - 0.3, z: f.z, color: 0xfff0dc, intensity: 1, radius: 14, kind: 'street' });
  }
  m.reset();
}
