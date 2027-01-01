/** Additive LOD0 detail for the high and ultra tiers. The base geometry never depends on the tier. */
import type { MeshBuilder } from '../_kit/kit';
import { annexeDetail } from './annexe';
import { domeDetail, shells } from './dome';
import { espGeoOn } from './esp-geo';
import { geoBaseDetail } from './esp-geo-base';
import { foyerDetail, foyerPlan } from './foyer';
import { frontDetail } from './front';
import { Mesh } from './mesh';
import { podiumDetail } from './podium';

type Hidden = (x: number, z: number) => boolean;

/** level 1 = high, 2 = ultra (added on top of high). */
function buildDetail(m: Mesh, level: number, hidden: Hidden) {
  for (const sh of [shells.concert, shells.theatre]) {
    domeDetail(m, sh, level);
    if (espGeoOn) geoBaseDetail(m, sh, hidden, level); else foyerDetail(m, foyerPlan(sh, hidden), level);
  }
  frontDetail(m, level);
  podiumDetail(m, level);
  annexeDetail(m, level);
}

/** Attach the detail for the active tier. */
export function addDetail(b: MeshBuilder, hidden: Hidden): void {
  b.detail('high', (d) => Mesh.run(d, (m) => buildDetail(m, 1, hidden)), { light: 'none', shadow: false });
  b.detail('ultra', (d) => Mesh.run(d, (m) => buildDetail(m, 2, hidden)), { light: 'none', shadow: false });
}
