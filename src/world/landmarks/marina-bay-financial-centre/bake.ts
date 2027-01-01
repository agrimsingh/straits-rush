// Night fittings around the ground floors: light spilling from the lobbies, downlights under canopies and path lamps.
import { defineBake, type BakeLight, type Vec2, type Vec3 } from '../_kit/kit';
import { LAMPS, SIGN_FINS, TOTEMS } from './grounds-plan';
import { ARCADE, CANOPIES, CLUB, CLUB_EAST, CLUB_WEST, DROPOFF3, F1, F2, F3, FP, MASTS, PAVILION, POOL, T1, T2, T3, type TowerFrame } from './layout';
import { along, hAt, sides, type Height } from './shape';
import { exposed } from './site';

const WARM = 0xffdcb4, SOFT = 0xffe8d0;
const vary = (i: number) => 0.8 + 0.4 * ((i * 0.618034) % 1);

function lights(): BakeLight[] {
  const L: BakeLight[] = [];
  const W = (F: TowerFrame, p: Vec3): Vec3 => F.at3(p[0], p[1], p[2]);
  const dir = (F: TowerFrame, n: Vec2): Vec3 => { const o = F.at(0, 0), p = F.at(n[0], n[1]); return [p[0] - o[0], 0, p[1] - o[1]]; };

  // Light leaving the glazed ground floors.
  const spill = (F: TowerFrame, ring: readonly Vec2[], k: number) => {
    for (const d of sides(ring, ring, 0, 9)) for (const [u0, u1] of exposed(F, d, 3, 6)) {
      const A = along(d), n = Math.max(1, Math.round((u1 - u0) / 12)), w = (u1 - u0) / n;
      for (let i = 0; i < n; i++) {
        const c = W(F, A.at(u0 + (i + 0.5) * w, 3, 0.8)), e = W(F, A.at(u0 + (i + 1) * w, 3, 0.8));
        L.push({ type: 'area', pos: c, u: [e[0] - c[0], 0, e[2] - c[2]], v: [0, 2.5, 0], dir: dir(F, d.n), color: i % 2 ? WARM : SOFT, intensity: k * vary(L.length), reach: 4, range: 14, soften: 0.3 });
      }
    }
  };
  spill(F1, T1.core, 0.7); spill(F1, T1.annex(0), 0.7);
  spill(F2, T2.core, 0.7); spill(F2, T2.upper(0), 0.7); spill(F2, T2.lower(0), 0.7);
  for (const r of [T3.wingA(0), T3.wingB(0), T3.infillNE, T3.infillSW]) spill(F3, r, 0.7);
  spill(F2, CLUB_WEST, 0.5); spill(F2, CLUB_EAST, 0.5); spill(FP, POOL.ring, 0.5); spill(FP, PAVILION.ring, 0.5);

  // Downlights under the canopies.
  const under = (F: TowerFrame, ring: readonly Vec2[], top: Height, step = 7) => {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x0 + ((i + 0.5) / nx) * (x1 - x0), z = z0 + ((j + 0.5) / nz) * (z1 - z0), y = hAt(top, [x, z]) - 1.3;
      L.push({ type: 'spot', pos: F.at3(x, y, z), dir: [0, -1, 0], cone: 50, feather: 0.8, color: WARM, intensity: 1.1 * vary(L.length), reach: Math.min(y, 8), range: y + 8, soften: 0.5, radius: 0.3 });
      if ((i + j) % 2 === 0) L.push({ type: 'point', pos: F.at3(x, y - 1.5, z), color: WARM, intensity: 0.5, reach: 3, range: 9, soften: 0.3 });
    }
  };
  for (const c of CANOPIES) under(c.F, c.ring, c.y);
  under(F3, DROPOFF3.ring, DROPOFF3.roof, 10);
  under(FP, ARCADE.ring, ARCADE.y, 8);
  // Covered drop-off through the clubhouse.
  for (const t of [48, 56, 64]) {
    const s = 44.3 + (t - 37.6) * 0.31;
    L.push({ type: 'point', pos: F2.at3(s, CLUB.clear - 1.5, t), color: WARM, intensity: 0.9, reach: 5, range: 14, soften: 0.4, radius: 0.5 });
  }

  // Ground Plaza: uplights into the membrane.
  for (const [s, t] of MASTS) for (const o of [-3, 3]) {
    L.push({ type: 'uplight', pos: FP.at3(s + o, 4.5, t), target: FP.at3(s + o * 1.3, 8, t + 1), cone: 50, feather: 0.9, color: WARM, intensity: 0.6, reach: 3.5, range: 12, soften: 0.5, wrap: 0.3 });
    L.push({ type: 'point', pos: FP.at3(s + o, 5, t), color: WARM, intensity: 0.6, reach: 5, range: 14, soften: 0.4 });
  }
  // Pool deck.
  for (const s of [0, 14, 28]) L.push({ type: 'point', pos: FP.at3(s, POOL.y + 1.5, -6.5), color: WARM, intensity: 0.5, reach: 3, range: 9 });

  LAMPS.forEach((l, i) => L.push({ type: 'spot', pos: l.F.at3(l.p[0], 4.4, l.p[1]), dir: [0, -1, 0], cone: 60, feather: 0.8, color: WARM, intensity: 1.0 * vary(i), reach: 4.4, range: 13, soften: 0.4, share: i % 4 === 0 ? 'arcade' : false }));
  for (const t of TOTEMS) L.push({ type: 'point', pos: t.F.at3(t.p[0] + 0.6, 2.2, t.p[1] + 0.6), color: 0xffc890, intensity: 0.8, reach: 1.5, range: 6, shadows: false });
  const f = SIGN_FINS;
  L.push({ type: 'strip', points: [f.F.at3(f.a[0] - 1.2, 0.5, f.a[1]), f.F.at3(f.b[0] - 1.2, 0.5, f.b[1])], dir: [dir(f.F, [0.5, 0])[0], 1, dir(f.F, [0.5, 0])[2]], color: SOFT, intensity: 0.6, reach: 3, range: 9, wrap: 0.4 });
  return L;
}

export default defineBake({
  lights: lights(), size: [2048, 1024, 0], aoRadius: 4, rays: 24, bounce: 0.6, spill: 0.25, maxLight: 6, lightGain: 0.8, vertexAo: 0.3,
  regions: [{ test: (_x, y) => y < 40 }],
});
