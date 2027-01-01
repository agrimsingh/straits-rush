// Rooftop: pool, the Lantern bar pergola over the east front, the west pavilion and cabanas.
import { bx, cb, flat, front, type G } from './geo';
import { M } from './look';
import { CORE, CORE_TOP, faceOf, H, hash, HOTEL, R, ROOF_BEDS, RY, type Rect, type Side } from './plan';
import { armchair, bed, dining, glassRail, lounger, onFace, parasol, table } from './props';

export const POOL = R(-7, 18, 38.5, 49.5);
export const BAR = R(25, 33.5, 26.5, 61.5);
export const CABANAS = [R(-20, -6, 58, 63), R(-2, 3, 58.5, 63), R(7, 12, 58.5, 63)];
const SIDES: Side[] = ['n', 's', 'e', 'w'];

function bar(b: G) {
  const { x0, x1, z0, z1 } = BAR, h = RY + 3.6, m0 = 39.5, m1 = 48.5;
  bx(b, M.pergola, x0, x1, h, h + 0.35, z0, z1, 'flrktb');
  bx(b, M.pergola, x0 - 0.3, x1 + 0.3, h + 0.35, h + 1.1, m0 - 0.3, m1 + 0.3, 'flrktb');
  b.shade({ glow: -0.3 }, () => bx(b, M.blind, x0 + 0.5, x1 - 0.3, RY, h, m0, m1, 'flrk'));
  // shaded back of the bar
  if (b.lod) for (const [a, c] of [[z0 + 0.4, m0], [m1, z1 - 0.4]]) bx(b, M.dark, x0 + 0.5, x0 + 0.7, RY, h, a, c, 'r');
  for (let i = 0; i <= 8; i++) {
    const z = z0 + 0.2 + ((z1 - z0 - 0.4) * i) / 8;
    for (const x of [x0 + 0.2, x1 - 0.2]) cb(b, M.post, x, RY, z, 0.22, h - RY + (Math.abs(z - 44) < 5 ? 0.6 : 0), 0.22, 'flrk');
  }
  if (b.lod === 2) return;
  // canvas awnings over the seating
  for (const [a, c] of [[z0 + 0.4, m0 - 0.4], [m1 + 0.4, z1 - 0.4]]) {
    flat(b, M.barCeil, x0 + 0.4, x1 - 0.4, h - 0.25, a, c, false); bx(b, M.barCeil, x0 + 0.6, x0 + 0.7, RY, h - 0.25, a, c, 'r');
    b.shade({ glow: 0.8 }, () => { flat(b, M.ember, x1 - 0.6, x1 - 0.45, h - 0.27, a, c, false); bx(b, M.ember, x1, x1 + 0.03, h - 0.05, h + 0.12, a, c, 'r'); });
  }
  if (b.lod) return;
  b.shade({ glow: 0.9 }, () => { for (let z = z0 + 2.2; z < z1; z += 4.3) if (z < m0 || z > m1) for (const x of [27.5, 31]) b.cylinder(M.ember, x, h - 1.2, z, 0.45, 0.4, 8, { bottom: true, top: false }); });
  b.shade({ glow: -0.3 }, () => {
    cb(b, M.rattan, x0 + 0.6, RY, 44, 0.8, 1.1, 8); cb(b, M.plinth, x0 + 0.6, RY + 1.1, 44, 1.0, 0.06, 8.2);
    let k = 0;
    for (const z of [29, 32.8, 36.6, 51.4, 55.2, 59]) for (const x of [27.3, 31.2]) dining(b, x, RY, z + (hash(k) - 0.5) * 0.4, k++);
  });
}

function pavilion(b: G) {
  const { x0, x1, z0, z1 } = CORE, h = CORE_TOP;
  // glazed canopy overhanging the east front, with a raised skylight
  bx(b, M.skylight, x0 + 1, x1 + 2.2, h, h + 0.3, z0 - 1, z1 + 1, 'flrktb');
  bx(b, M.lime, x0 + 3, x1 - 3, h + 0.3, h + 0.8, z0 + 2.5, z1 - 2.5, 'flrkt');
  side3(b);
  if (b.lod === 2) return;
  bx(b, M.edge, x1 + 2.1, x1 + 2.3, h - 0.05, h + 0.35, z0 - 1, z1 + 1, 'rftb');
}
function side3(b: G) {
  const f = faceOf(CORE, 'e');
  onFace(b, f, () => {
    front(b, M.lime, 0, f.L, RY, CORE_TOP, 0);
    for (let i = -1; i <= 1; i++) {
      const x = f.L / 2 + i * 3.4;
      front(b, M.hallFar, x - 1.1, x + 1.1, RY, RY + 3.2, 0.03, [0, RY]);
      if (b.lod) continue;
      for (const s of [-1.5, 1.1]) bx(b, M.limeBit, x + s, x + s + 0.4, RY, RY + 3.6, 0, 0.3, 'flrt');
      bx(b, M.limeBit, x - 1.1, x + 1.1, RY + 3.2, RY + 3.6, 0, 0.3, 'ftb');
      bx(b, M.bronze, x - 0.04, x + 0.04, RY, RY + 3.2, 0, 0.1, 'flr');
    }
  });
}

function cabana(b: G, r: Rect, k: number) {
  const h = RY + 3.0, long = k === 0, n = long ? 3 : 1;
  if (long) { bx(b, M.skylight, r.x0, r.x1, h, h + 0.15, r.z0, r.z1, 'tb'); bx(b, M.dark, r.x0, r.x1, h - 0.05, h + 0.2, r.z0, r.z1, 'flrk'); }
  else bx(b, M.dark, r.x0, r.x1, h, h + 0.25, r.z0, r.z1, 'flrktb');
  for (let i = 0; i <= n; i++) for (const z of [r.z0 + 0.15, r.z1 - 0.15]) cb(b, M.dark, r.x0 + 0.15 + ((r.x1 - r.x0 - 0.3) * i) / n, RY, z, 0.2, 3, 0.2, 'flrk');
  bx(b, long ? M.linkFar : M.blind, r.x0 + 0.2, r.x1 - 0.2, RY + 0.2, h, r.z1 - 0.2, r.z1 - 0.15, 'fk');
  if (b.lod) return;
  for (let i = 0; i < n; i++) {
    const x = r.x0 + ((r.x1 - r.x0) * (i + 0.5)) / n, z = (r.z0 + r.z1) / 2;
    b.shade({ glow: -0.2 }, () => { armchair(b, x, RY, z + 1.2, Math.PI, M.rattan, M.cushion, 2.6); table(b, x + (hash(k + i) - 0.5) * 0.3, RY, z - 0.2, 1, 0.4); });
    b.shade({ glow: 0.8 }, () => flat(b, M.down, x - 0.3, x + 0.3, h - 0.02, z - 0.2, z + 0.2, false));
  }
}

export function roof(b: G) {
  const inner = R(HOTEL.x0 + 0.4, HOTEL.x1 - 0.4, HOTEL.z0 + 0.4, HOTEL.z1 - 0.4);
  b.shade({ glow: -0.05 }, () => flat(b, M.roofDeck, inner.x0, inner.x1, RY, inner.z0, inner.z1));
  flat(b, M.pool, POOL.x0, POOL.x1, RY + 0.12, POOL.z0, POOL.z1);
  bar(b); pavilion(b);
  if (b.lod === 2) return;
  for (const s of SIDES) {
    const f = faceOf(inner, s);
    onFace(b, f, () => {
      bx(b, M.edge, 0, f.L, RY, H.roof + 0.05, -0.05, 0.4, 'k');
      glassRail(b, 0, f.L, H.roof, 0.15, 1.3, M.railClear);
      if (!b.lod) for (let x = 0; x <= f.L; x += f.L / Math.round(f.L / 1.8)) cb(b, M.mullion, x, H.roof, 0.15, 0.07, 1.3, 0.07, 'flrk');
    });
    const p = faceOf(POOL, s);
    onFace(b, p, () => bx(b, M.plinth, -0.5, p.L + 0.5, RY, RY + 0.18, 0, 0.5, 'ftk'));
  }
  // two spa pools beside the main pool
  for (const z of [40.5, 47.5]) { cb(b, M.plinth, -9, RY, z, 2.6, 0.4, 2.6, 'flrkt'); flat(b, M.pool, -10, -8, RY + 0.42, z - 1, z + 1); }
  CABANAS.forEach((r, k) => cabana(b, r, k));
  for (const r of ROOF_BEDS) {
    bed(b, r.x0, r.x1, r.z0, r.z1, RY, 0.6, M.plinth);
    if (b.lod) bx(b, M.hedge, r.x0 + 0.2, r.x1 - 0.2, RY + 0.6, RY + 1.4, r.z0 + 0.2, r.z1 - 0.2, 'flrkt');
  }
  b.shade({ glow: -0.15 }, () => {
    for (const [x, z] of [[2, 30], [12, 30.5], [17, 32], [-9, 31], [-18, 32.5]]) {
      parasol(b, x, RY, z, 1.8, M.canvas, 4);
      if (!b.lod) { armchair(b, x - 0.9, RY, z, 1.5, M.rattan, M.orange); armchair(b, x + 0.9, RY, z - 0.2, -1.6); }
    }
    if (b.lod) return;
    for (let i = 0; i < 10; i++) {
      const x = -5.5 + i * 2.4 + (hash(i) - 0.5) * 0.3;
      lounger(b, x, RY, 52.3, Math.PI + (hash(i + 4) - 0.5) * 0.12);
      if (i % 3 !== 2) lounger(b, x + 0.3, RY, 36.2, (hash(i + 9) - 0.5) * 0.12);
    }
  });
}
