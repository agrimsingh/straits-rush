// Extra LOD0 geometry for the high and ultra tiers.
import type { Geo } from './geo';
import type { Look } from './look';
import { A, BAYS, CARTS, COLUMNS, G, LAMPS, PARASOLS, R, STALLS, T, FLOOR, colU, edgeDist, faceRot, roofY } from './plan';
import { BEAR0, BEAR1, FRAME, FRAME_POSTS } from './support';

export function buildHighDetail(g: Geo, L: Look) {
  // fluted shafts and base bolts
  g.set(1.1);
  for (const c of COLUMNS) {
    if (c.hung) continue;
    const r = c.tall ? 0.22 : 0.17, top = c.tall ? 8.2 : 4.8;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; g.lathe(L.iron, [[0.025, 0], [0.025, 0.03], [0, 0.04]], c.x + Math.cos(a) * r * 1.7, FLOOR + 0.35, c.z + Math.sin(a) * r * 1.7, 5); }
    for (let i = 0; i < 10; i++) g.at(c.x, c.z, (i / 10) * 6.2832, () => g.rod(L.iron, [0, FLOOR + 1.25, r * 1.08], [0, top, r * 1.0], 0.02));
  }
  for (const [x, z] of FRAME_POSTS) for (let i = 0; i < 10; i++) g.at(x, z, (i / 10) * 6.2832, () => g.rod(L.iron, [0, 1.35, 0.2], [0, BEAR0 - 0.75, 0.17], 0.02));
  // stiffeners and rings in the transfer frames
  g.set(1.3);
  for (const { a, b } of FRAME) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    g.at(a[0], a[1], -Math.atan2(b[1] - a[1], b[0] - a[0]), () => {
      for (let x = 0.9; x < len - 0.7; x += 1.8) {
        g.blk(L.iron, x, BEAR0 + 0.07, 0, 0.05, BEAR1 - BEAR0 - 0.14, 0.08, 'yY');
        g.ring(L.iron, x + 0.45, (BEAR0 + BEAR1) / 2, 0, 0.1, 0.03, 8, 0.06);
      }
    });
  }
  // common rafters under the slopes and scrolls in the far trusses
  g.set(1);
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    for (const s of [-1, 1]) {
      for (const d of BAYS.slice(0, 2)) {
        if (edgeDist(g.wx(0, d), g.wz(0, d)) < 6) continue;
        for (let i = 1; i < 5; i++) { const u = s * (i / 5) * colU(k); g.curl(L.iron, u, roofY(Math.abs(u)) - 0.75, d, 0.22, 0.04, 1.57, s, 10, 0.08); }
      }
    }
  });
}

export function buildUltraDetail(g: Geo, L: Look) {
  // ribs between tile columns on the street-facing slopes
  g.set(0.02);
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    for (const s of [-1, 1]) {
      for (let u = 2.2; u < A * T - 0.1; u += 0.3) {
        const q0 = Math.max(2.0, u / T - R);
        if (q0 < G - 0.2) g.opoly(L.ridge, [[s * u, roofY(q0) + 0.03, R + q0], [s * (u + 0.04), roofY(q0), R + q0], [s * (u + 0.04), roofY(G), A], [s * u, roofY(G) + 0.03, A]], [s, 1, 0]);
      }
      for (let d = R + 2.3; d < A - 0.05; d += 0.3) g.opoly(L.ridge, [[s * 2, roofY(2) + 0.03, d], [s * 2, roofY(2), d + 0.04], [s * (d - R), roofY(d - R), d + 0.04], [s * (d - R), roofY(d - R) + 0.03, d]], [0, 1, 1]);
    }
  });
  // guards around the pendant lamps
  g.set(1.2);
  for (const [x, y, z] of LAMPS) for (let i = 0; i < 4; i++) { const a = i * 1.5708; g.rod(L.black, [x + Math.cos(a) * 0.18, y + 0.18, z + Math.sin(a) * 0.18], [x, y - 0.04, z], 0.012); }
  // duct runs over the stalls
  for (const s of STALLS) g.at(s.x, s.z, s.rot, () => {
    const hw = s.w / 2, hd = s.d / 2;
    g.set(0.8);
    g.tube(L.steelDark, [[0, 3.55, -hd + 0.6], [0, 4.4, -hd + 0.6], [hw, 4.4, -hd + 0.6]], 0.18, 8);
  }, FLOOR);
  // table settings outside and stock on the carts
  for (const p of PARASOLS) g.at(p.x, p.z, p.rot, () => {
    g.set(1.3);
    for (const [x, z] of [[-0.22, 0.15], [0.22, -0.15]]) { g.lathe(L.china, [[0.08, 0], [0.12, 0.02], [0, 0.015]], x, 0.77, z, 10); g.lathe(L.food[1], [[0.035, 0], [0.04, 0.14], [0, 0.13]], x, 0.77, -z, 7); }
  });
  for (const c of CARTS) g.at(c.x, c.z, c.rot, () => {
    g.set(1.3);
    for (let j = 0; j < 6; j++) g.lathe(j % 2 ? L.food[1] : L.china, [[0.05, 0], [0.07, 0.07], [0, 0.06]], -1.0 + j * 0.15, 1.0, 0.45, 6);
  });
}
