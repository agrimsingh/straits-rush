// Additive geometry for the high and ultra tiers.
import { offsetRing, ringEdges, type MeshBuilder, type Surf, type Vec3 } from '../_kit/kit';
import { along, bx } from './geom';
import { DOMES, DOOR_H, DOOR_W, FLANK_X, GALLERY, GALLERY_TOP, GATE_AT, GF, GW, NORTH, WING } from './layout';
import { M } from './materials';

/** Hanging string of flowers between two points. */
function garland(b: MeshBuilder, a: Vec3, c: Vec3, sag: number, n: number, r = 0.04) {
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    b.ellipsoid(i % 5 === 0 ? M.jasmine : M.marigold, [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (c[2] - a[2]) * t], r, 6, 4);
  }
}

function drop(b: MeshBuilder, s: Surf, x: number, y: number, z: number, len: number, r = 0.035) {
  for (let d = 0; d < len; d += r * 1.7) b.ellipsoid(s, [x, y - d, z], r, 5, 3);
}

export function highDetail(b: MeshBuilder) {
  // moulded heads on the niches
  along(b, NORTH[1], NORTH[0], (len) => {
    for (let x = 4.5; x < len - 2; x += 3.4) if (Math.abs(x - GATE_AT) > 3) {
      const j = Math.sin(x * 12.9) * 0.04, y = 1.57 + j * 0.5;
      bx(b, M.redFine, x + j - 0.28, y, 0, x + j + 0.28, y + 0.06, 0.11, true);
    }
  });
  // gallery: collars and brackets on the columns
  for (const e of ringEdges(offsetRing(WING, -1.3))) {
    if (e.len < 20) continue;
    const n = Math.max(1, Math.round(e.len / 4.2)), h = GALLERY_TOP - GALLERY;
    b.at(e.a[0], 0, e.a[1], e.rotY, () => {
      for (let i = 0; i < n; i++) {
        const x = (i / n) * e.len;
        b.block(M.trimFine, x, GALLERY + 0.3, 0, 0.5, 0.12, 0.5);
        b.block(M.redFine, x, GALLERY + h * 0.7 - 0.25, 0, 0.47, 0.1, 0.47, { bottom: true });
        for (const s of [-1, 1]) b.block(M.redFine, x + s * 0.36, GALLERY + h * 0.8, 0, 0.16, 0.3, 0.3, { bottom: true });
      }
    });
  }

  // ribs on the tiled flank eaves
  for (const s of [-1, 1]) for (let x = GW + 0.1; x < FLANK_X + 0.25; x += 0.2) b.strut(M.redFine, [s * x, 3.17, 0.6], [s * x, 3.82, -0.3], 0.03, 4);

  // marigold garlands across the doorway and in the vestibule
  for (let k = 0; k < 3; k++) garland(b, [-DOOR_W + (k * 2 * DOOR_W) / 3, DOOR_H - 0.15, GF - 1.0], [-DOOR_W + ((k + 1) * 2 * DOOR_W) / 3, DOOR_H - 0.15, GF - 1.0], 0.3, 14);
  for (const z of [-5, -8.5]) {
    for (let k = 0; k < 4; k++) garland(b, [-2 + k, 4.2, z + 0.3], [-1 + k, 4.2, z + 0.3], 0.3, 10);
    for (const s of [-1, 1]) for (const y of [0.3, 1.6, 3.4]) b.block(M.insideRed, s * 2.2, y, z, 0.52, 0.1, 0.52, { bottom: true });
  }
  for (let z = -3.5; z > -11; z -= 1.2) bx(b, M.insideRed, -3.2, 4.48, z - 0.06, 3.2, 4.6, z + 0.06, true);
}

export function ultraDetail(b: MeshBuilder) {
  // hanging strands at the door jambs
  for (const s of [-1, 1]) {
    drop(b, M.marigold, s * (DOOR_W - 0.15), DOOR_H - 0.15, GF - 1.0, 1.4);
    drop(b, M.jasmine, s * (DOOR_W - 0.25), DOOR_H - 0.2, GF - 1.0, 1.0, 0.03);
    drop(b, M.marigold, s * 1.0, 3.0, -10.7, 1.8, 0.05);
  }
  garland(b, [-1.2, 2.95, -10.7], [1.2, 2.95, -10.7], 0.35, 24, 0.05);
  // brass oil lamps before the inner shrine
  for (const s of [-1, 1]) b.lathe(M.brass, [[0.2, 0], [0.05, 0.15], [0.04, 0.9], [0.22, 1.0], [0.03, 1.05], [0, 1.25]], s * 1.9, 0.04, -10.2, 10);
  // second row of petals around the dome crowns
  for (const [x, z, r] of DOMES) for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2, q = 0.72 * r * 0.85;
    b.ellipsoid(M.accent[i % 4], [x + Math.cos(a) * q, 6 + 0.75 * r, z + Math.sin(a) * q], [0.14, 0.14, 0.14], 6, 4);
  }
}
