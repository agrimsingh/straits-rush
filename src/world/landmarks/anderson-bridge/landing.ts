// Paved forecourts and planted beds where the bridge meets each bank. Built in landmark coordinates.
import type { MeshBuilder, Surf } from '../_kit/kit';
import { bx, face, type P2, type P3 } from '../_river-bridges/shape';
import { laneSurface } from './deck';
import { mould, NY, sheet } from './geom';
import { ABUT, apronEnd, apronX, BED_H, BEDS, EDGE, GX, HALF, PZ } from './layout';
import { S } from './look';

const Y = 0.03;

/** `e` is +1 on the Fullerton side; z values here are distances outward from mid-span. */
export function landing(b: MeshBuilder, e: number) {
  const z0 = HALF + 1, z1 = apronEnd(e);
  const quad = (s: Surf, x0: number, a: number, x1: number, c: number, y = Y) => {
    const pts: P2[] = [[x0, e * a], [x1, e * a], [x1, e * c], [x0, e * c]];
    b.begin(s); face(b, pts.map(([x, z]): P3 => [x, y, z]), NY, pts);
  };
  const skirt = (s: Surf, a: P2, c: P2, o: P2) => sheet(b, s, [a, c].map(([x, z]): P3[] => [[x, Y, e * z], [x + o[0] * 0.8, -0.1, e * (z + o[1] * 0.8)]]), NY);
  const [xa, xb] = apronX(e);
  for (const s of [-1, 1]) {
    // On the Fullerton side the asphalt stops at a paved crossing that joins the promenades.
    const surf = laneSurface(s), out = s < 0 ? xa : xb, zc = e > 0 ? PZ + 1.4 : z1;
    quad(surf, 0, z0, s * GX, zc);
    if (zc < z1) quad(S.apron, 0, zc, s * GX, z1);
    skirt(zc < z1 ? S.apron : surf, [0, z1], [s * GX, z1], [0, 1]);
    const edge: P2[] = [[s * GX, ABUT], [s * (EDGE + 2.2), ABUT], [out, PZ - 0.3], [out, z1], [s * GX, z1]];
    b.cap(S.apron, edge.map(([x, z]): P2 => [x, e * z]), Y - 0.005);
    skirt(S.apron, [s * GX, z1], [out, z1], [0, 1]);
    skirt(S.apron, [out, PZ - 0.3], [out, z1], [s, 0]);
    skirt(S.apron, [s * (EDGE + 2.2), ABUT], [out, PZ - 0.3], [s, -0.3]);
  }
  if (b.lod === 2) return;
  // Granite threshold where the forecourt meets the street
  quad(S.edging, xa, z1 - 0.45, xb, z1, Y + 0.008);
  if (b.lod) return;
  // Movement joint where deck meets abutment, and a slot drain across the forecourt
  quad(S.drain, -EDGE, z0 - 0.06, EDGE, z0 + 0.06, Y + 0.012);
  quad(S.drain, -GX + 0.4, z1 - 1.5, GX - 0.4, z1 - 1.25, Y + 0.008);
  for (const [x, z] of e > 0 ? [[-5.8, z1 - 2.4], [11.6, z1 - 2.2]] : [[-5.8, z1 - 4.2], [-2.6, z1 - 3], [11.6, z1 - 3.4]]) {
    quad(S.edging, x - 0.5, z - 0.4, x + 0.5, z + 0.4, Y + 0.006);
    quad(S.drain, x - 0.42, z - 0.32, x + 0.42, z + 0.32, Y + 0.01);
  }
}

/** Low granite-kerbed beds that the vegetation system fills. */
export function beds(b: MeshBuilder) {
  if (b.lod === 2) return;
  for (const [x0, z0, x1, z1] of BEDS) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
    if (b.lod) { bx(b, S.kerb, x0, -0.2, z0, x1, BED_H, z1, 'b'); continue; }
    mould(b, S.kerb, cx, cz, hw, hd, [[0, -0.3], [0, BED_H - 0.04], [-0.04, BED_H], [-0.22, BED_H], [-0.25, BED_H - 0.03], [-0.25, BED_H - 0.1]]);
    b.begin(S.soil);
    face(b, [[x0 + 0.25, BED_H - 0.08, z0 + 0.25], [x1 - 0.25, BED_H - 0.08, z0 + 0.25], [x1 - 0.25, BED_H - 0.08, z1 - 0.25], [x0 + 0.25, BED_H - 0.08, z1 - 0.25]], NY);
  }
}
