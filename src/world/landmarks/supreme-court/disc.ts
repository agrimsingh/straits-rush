// The Court of Appeal disc and the columns that carry it.
import type { MeshBuilder, Surface, Vec2, Vec3 } from '../_kit/kit';
import { blk } from './geo';
import { M } from './mats';
import { CX, CZ, DISC as D, TOP } from './plan';

const at = (a: number, r: number, y: number): Vec3 => [CX + Math.cos(a) * r, y, CZ - Math.sin(a) * r];
/** Feet of the eight V pairs. */
export const FEET = Array.from({ length: 8 }, (_, i) => (i + 0.5) * (Math.PI / 4));
export const FOOT_R = 15.5;
export const foot = (a: number): Vec3 => at(a, FOOT_R, TOP);

export function disc(b: MeshBuilder) {
  const seg = b.pick(128, 64, 28);
  const rev = (s: Surface, p: Vec2[]) => b.lathe(s, p, CX, 0, CZ, seg);
  const roofY = (r: number) => D.apex - (D.apex - (D.rim + 0.9)) * (r / 29.5) ** 2;

  // Underside.
  rev(M.soffit, b.pick<Vec2[]>([[0, D.under], [14, D.under], [20, D.under + 0.5], [24, D.under + 1.4], [D.louvR - 0.3, D.louvY - 0.1]],
    [[0, D.under], [16, D.under], [23, D.under + 1.1], [D.louvR - 0.3, D.louvY - 0.1]], [[0, D.under], [18, D.under + 0.2], [D.louvR, D.louvY]]));
  if (b.lod < 2) rev(M.rim, [[D.louvR - 0.3, D.louvY - 0.1], [D.louvR, D.louvY]]);
  // Louvre band.
  rev(M.louvDisc, [[D.louvR, D.louvY], [D.glassR0 - 0.2, D.glassBot - 0.35]]);
  rev(M.rim, [[D.glassR0 - 0.2, D.glassBot - 0.35], [D.glassR0, D.glassBot]]);
  // Inward-sloping glazing. One pane per 1/80 turn.
  const len = Math.hypot(D.glassR1 - D.glassR0, D.glassTop - D.glassBot);
  b.shade({ phase: D.glassBot - 1.5 }, () => {
    b.begin(M.discGlass);
    const U = 80 * 2.61, V = 4.2, nr = (D.glassTop - D.glassBot) / len, ny = -(D.glassR1 - D.glassR0) / len;
    let p = -1, q = -1;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a), u = (i / seg) * U;
      const A = b.vert(CX + c * D.glassR0, D.glassBot, CZ + s * D.glassR0, c * nr, ny, s * nr, u, 0);
      const B = b.vert(CX + c * D.glassR1, D.glassTop, CZ + s * D.glassR1, c * nr, ny, s * nr, u, V);
      if (i) { b.tri(p, A, B); b.tri(p, B, q); }
      p = A; q = B;
    }
  });
  // Rounded rim.
  const R0 = D.r;
  rev(M.rim, b.pick<Vec2[]>(
    [[D.glassR1, D.glassTop], [32.95, 49.6], [33.2, 49.85], [R0, 50.2], [33.25, 50.6], [33.05, 50.95], [32.7, 51.2], [32.2, 51.38], [31.6, 51.45], [30.9, 51.4]],
    [[D.glassR1, D.glassTop], [33.15, 49.8], [R0, 50.3], [33.0, 51.0], [32.2, 51.4], [30.9, 51.4]],
    [[D.glassR1, D.glassTop], [R0, 50.3], [32.6, 51.25], [30.9, 51.4]]));
  rev(M.gutter, b.lod < 2 ? [[30.9, 51.4], [30.7, 51.0], [29.7, 51.0], [29.5, roofY(29.5)]] : [[30.9, 51.4], [29.5, roofY(29.5)]]);
  const n = b.pick(10, 5, 2);
  rev(M.discRoof, Array.from({ length: n + 1 }, (_, i): Vec2 => { const r = 29.5 * (1 - i / n); return [r, roofY(r)]; }));

  // Supports.
  const radial = b.pick(12, 6, 4);
  for (const a of FEET) {
    const f = at(a, FOOT_R, TOP + 0.6);
    for (const k of [-1, 1]) b.strut(M.steel, f, at(a + k * 0.3, 21, D.under + 0.9), 0.5, radial);
    if (b.lod < 2) {
      b.strut(M.steel, f, at(a, 11, D.under + 0.2), 0.4, radial);
      b.cylinder(M.steel, f[0], TOP - 0.5, f[2], 1.0, 1.0, radial);
      b.ellipsoid(M.dark, f, 0.75, radial, 6);
    }
  }
  for (const k of [-1, 1]) blk(b, M.frame, CX + k * 6 - 2.5, CX + k * 6 + 2.5, TOP - 1.5, D.under + 0.1, CZ - 4, CZ + 4, 'k');
  if (b.lod === 2) return;

  b.cylinder(M.rim, CX, D.apex - 0.1, CZ, 1.3, 0.4, 16);
  // Ring beam under the soffit.
  rev(M.steel, [[20.6, D.under + 0.8], [20.6, D.under + 0.1], [21.4, D.under + 0.1], [21.4, D.under + 0.9]]);

  // Maintenance gantry on the rim.
  const ga = 0.5;
  b.at(CX, 0, CZ, ga, () => {
    for (const z of [-1.1, 1.1]) {
      b.beam(M.steel, [30, 52.0, z], [33.2, 51.8, z], 0.25, 0.4);
      b.beam(M.steel, [33.2, 51.8, z], [34.0, 50.6, z], 0.25, 0.4);
      b.beam(M.steel, [34.0, 50.6, z], [30.6, 45.4, z], 0.2, 0.3);
      b.beam(M.steel, [30.6, 45.4, z], [26.5, 42.8, z], 0.2, 0.3);
    }
    blk(b, M.steel, 29.6, 31.2, 51.2, 52.6, -1.4, 1.4);
    if (b.near) for (let i = 0; i <= 8; i++) { const t = i / 8; b.beam(M.steel, [34 - 3.4 * t, 50.6 - 5.2 * t, -1.1], [34 - 3.4 * t, 50.6 - 5.2 * t, 1.1], 0.12); }
  });

  if (!b.near) return;
  // Mullions and louvre dividers.
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) * Math.PI * 2;
    b.beam(M.dark, at(a, D.glassR0 + 0.05, D.glassBot), at(a, D.glassR1 + 0.05, D.glassTop), 0.1, 0.12);
    if (i % 2 === 0) b.beam(M.rim, at(a, D.louvR + 0.05, D.louvY - 0.06), at(a, D.glassR0 - 0.15, D.glassBot - 0.41), 0.14, 0.14);
  }
  // Modelled blades.
  for (let i = 1; i < 8; i++) {
    const t = i / 8, r = D.louvR + (D.glassR0 - 0.2 - D.louvR) * t, y = D.louvY + (D.glassBot - 0.35 - D.louvY) * t;
    rev(M.alu, [[r + 0.22, y - 0.12], [r, y + 0.05]]);
    rev(M.alu, [[r - 0.1, y - 0.1], [r + 0.22, y - 0.12]]);
  }
  // Radial ribs on the soffit.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    b.beam(M.dark, at(a, 8, D.under - 0.08), at(a, 14, D.under - 0.08), 0.25, 0.2);
    b.beam(M.dark, at(a, 21.4, D.under + 0.7), at(a, 26.8, D.louvY - 0.2), 0.25, 0.2);
  }
  // Uplight fittings at the column feet.
  for (const a of FEET) { const p = at(a, FOOT_R + 1.6, TOP); b.cylinder(M.bulbCool, p[0], TOP, p[2], 0.3, 0.5, 8); }
}
