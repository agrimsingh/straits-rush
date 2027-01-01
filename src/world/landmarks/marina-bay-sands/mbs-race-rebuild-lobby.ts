// Additions to the tower feet, after street photographs: a low canopy running the length of each front
// over a gold-lit walkway.
import type { MeshBuilder } from '../_kit/kit';
import { CANOPY, FOOTS, GLASS_IN, LINK_FRONTS, LINK_GLASS, type Front } from './forecourt';
import { rmats, type RMats } from './mbs-race-rebuild-mats';
import { bx, DOWN, faceUV, UP, wx, wy, wz } from './podium-geo';

/** Height of the walkway canopy's soffit. */
const WALK_Y = 4.3;

/** Runs fn in a right-handed frame on the front; `X` maps front coordinates into it. */
function onFront(b: MeshBuilder, F: Front, fn: (X: (x: number) => number) => void) {
  const s = F.ax[0] * F.out[2] - F.ax[2] * F.out[0] > 0 ? 1 : -1;
  b.at(F.o[0], 0, F.o[2], Math.atan2(F.out[0], F.out[2]), () => b.shade({ phase: 63, glow: 1 }, () => fn((x) => x * s)));
}

/** Thin canopy from the glazing at z0 out to z1, with a linear fitting every four metres. */
function walkway(b: MeshBuilder, R: RMats, a: number, c: number, z0: number, z1: number) {
  if (c - a < 2) return;
  const y = WALK_Y, t = 0.35, d = z1 - z0;
  faceUV(b, R.footSoffit, [[a, y, z0], [c, y, z0], [c, y, z1], [a, y, z1]], [[a, d], [c, d], [c, 0], [a, 0]], DOWN);
  faceUV(b, R.footEdge, [[a, y + t, z0], [c, y + t, z0], [c, y + t, z1], [a, y + t, z1]], [[a, 0], [c, 0], [c, d], [a, d]], UP);
  wz(b, R.footEdge, a, c, y, y + t, z1, 1, y);
  wx(b, R.footEdge, z0, z1, y, y + t, a, -1, y); wx(b, R.footEdge, z0, z1, y, y + t, c, 1, y);
  if (!b.near) return;
  const zf = z1 - 0.9;
  for (let x = Math.ceil((a + 0.8) / 4 - 0.5) * 4 + 2; x < c - 0.8; x += 4)
    b.shade({ glow: 1.0 }, () => bx(b, R.lampGold, x - 0.9, y - 0.1, zf - 0.15, x + 0.9, y, zf + 0.15, 't'));
}

export function lobbyFittings(b: MeshBuilder) {
  if (b.lod > 1) return;
  const R = rmats();
  FOOTS.forEach((F) => {
    onFront(b, F.F, (X) => {
      for (const [p, q] of [[-F.half + 0.2, F.door - CANOPY.half], [F.door + CANOPY.half, F.half - 0.2]]) {
        if (q - p < 3) continue;
        let reach = 1.6;
        for (let x = p; x <= q; x += 2) reach = Math.min(reach, F.apron(x) - 0.2);
        walkway(b, R, Math.min(X(p), X(q)), Math.max(X(p), X(q)), -GLASS_IN, Math.max(reach, 0.7));
      }
      // Slim ribs under the entrance canopy.
      if (b.near) for (let x = X(F.door) - CANOPY.half + 1.3; x < X(F.door) + CANOPY.half - 0.5; x += 2.6) bx(b, R.rib, x - 0.06, CANOPY.y - 0.12, -GLASS_IN + 0.2, x + 0.06, CANOPY.y, F.out - 0.2, 'kt');
    });
  });
  // The first link carries the bridge; only the second takes the walkway.
  const F = LINK_FRONTS[1], e = F.half - 1.2;
  onFront(b, F.F, (X) => {
    for (const [p, q] of [[-e, F.door - 6.5], [F.door + 6.5, e]]) walkway(b, R, Math.min(X(p), X(q)), Math.max(X(p), X(q)), LINK_GLASS, 1.8);
  });
}
