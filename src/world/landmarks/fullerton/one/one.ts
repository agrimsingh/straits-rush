// One Fullerton: overlapping shell roofs over deep-framed curtain walls, an elliptical drum across
// the through-passage, and furnished restaurants behind clear glass.
import { MeshBuilder, type BakeLight, type Lod } from '../../_kit/kit';
import { oneF } from '../plan';
import { centre } from './centre';
import { detail, fineDetail, newSites } from './detail';
import type { Ctx } from './facade';
import { ground } from './ground';
import { mats } from './mats';
import { Mesh } from './mesh';
import { SETS } from './rooms';
import { shells } from './shells';

let fixtures: BakeLight[] | undefined;

/** Builds the shared model, plus extra trim on the high and ultra tiers. */
export function oneFullerton(b: MeshBuilder) {
  const m = new Mesh(b), sites = b.near && b.atLeast('high') ? newSites() : undefined;
  const c: Ctx = { m, M: mats(b.lod), lights: [], sites };
  b.at(oneF.o[0], 0, oneF.o[1], oneF.rot, () => {
    shells(c); centre(c); ground(c);
    if (b.near) SETS.forEach((set, i) => b.instances(m.seats[i], (ib) => set(c, new Mesh(ib)), `one-dining-${i}`));
    if (!sites) return;
    b.detail('high', (d) => detail({ m: new Mesh(d), M: c.M, lights: [] }, sites, m.seats));
    b.detail('ultra', (d) => fineDetail({ m: new Mesh(d), M: c.M, lights: [] }, sites, m.seats));
  });
  if (b.near) fixtures = c.lights;
}

/** Fixtures recorded by the close-up build; every LOD bakes the same set. */
export function oneLights(_lod: Lod): BakeLight[] {
  if (!fixtures) oneFullerton(new MeshBuilder(0, 'one'));
  return fixtures!;
}
