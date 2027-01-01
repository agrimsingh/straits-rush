import type { MeshBuilder } from '../_kit/kit';
import bake from './mbs-race-rebuild-bake';
import { rebuiltFrontage } from './mbs-race-rebuild-front';
import { lobbyFittings } from './mbs-race-rebuild-lobby';
import { rebuiltBridge, rebuiltPlant } from './mbs-race-rebuild-works';
import { arch, linkBridge } from './podium-bayfront';
import { frontage } from './podium-facade';
import { hall } from './podium-halls';
import { mats } from './podium-mats';
import { crystal, dome, plaza } from './podium-pavilions';
import { dir3, mix2, wallTo } from './podium-geo';
import { HALLS, LOWER, LOWER_Y } from './podium-plan';
import { dropOff, plantHouse } from './podium-plant';
import { shoppes } from './podium-shoppes';
import { frontSigns } from './podium-signs';
import * as S from './site';

function build(b: MeshBuilder) {
  const M = mats(b.lod);
  HALLS.forEach((h, i) => { hall(b, M, h, i); if (b.lod < 2) rebuiltFrontage(b, M, h, i); else frontage(b, M, h, i); });
  arch(b, M);
  lobbyFittings(b);
  shoppes(b, M);
  // low plinth under everything
  if (b.near) {
    // The slab over the lower Shoppes level hides separately, once an interior fills that level.
    b.extrude(M.concrete, S.PODIUM, -3, 0.3, { top: M.pave, holes: [LOWER] });
    b.group('contents:the-shoppes-lower', [0, 0, 0], () => b.cap(M.pave, LOWER, 0.3));
    const c = mix2(LOWER[0], LOWER[2], 0.5);
    LOWER.forEach((p, i) => { const q = LOWER[(i + 1) % 4]; wallTo(b, M.concrete, p, q, LOWER_Y - 1, -3, dir3(mix2(p, q, 0.5), c)); });
    b.cap(M.concrete, LOWER, LOWER_Y - 1);
  } else b.extrude(M.concrete, S.PODIUM, -3, 0.3, { top: M.pave });
  plaza(b, M);
  crystal(b, M);
  dome(b, M);
  if (b.lod < 2) { rebuiltPlant(b, M); dropOff(b, M); rebuiltBridge(b, M); } else { plantHouse(b, M); linkBridge(b, M); }
}

export function buildPodium(b: MeshBuilder) {
  // One part for the whole podium keeps it to a single draw; the bake only lights the Bayfront frontage.
  if (b.lod < 2) b.bakePart('podium', bake, () => build(b)); else build(b);
  frontSigns(b);
}
