import { headingFromBearing as hb, type Collider, type Vec2, type Vec3 } from '../../_kit/meta';
import { scanSources } from '../../_kit/bake/scans';
import type { PartMeta } from '../parts';
import { ONE, PASSAGE, oneF, rect, type V } from '../plan';
import { ENDS, L, SOUTH_BASE_LINE, SOUTH_WALL } from './layout';

const at = (p: Vec2, y = 0): Vec3 => [p[0], y, p[1]];
const prism = (ring: readonly Vec2[], y0: number, y1: number, tag: string): Collider => ({ shape: 'prism', ring, y0, y1, tag });
const oneOutline = rect(oneF, ONE.south - 1.5, ONE.north + 1.5, ONE.west - 1.8, ONE.east + 2.5);

const W = (r: V[]): V[] => r.map((p) => oneF.at(p[0], p[1]));
const half = (side: -1 | 1): V[] => W([[side * (L.pass - 0.3), L.clad], ...(side < 0 ? SOUTH_BASE_LINE : ENDS[1]), [side * (L.pass - 0.3), L.shopE + 0.3]]);

export const meta: PartMeta = {
  replaces: [
    'w46595394', 'w407926351', 'w407926353', 'w407926356', 'w407926371', 'w407926374', 'w407926388', 'w407926390',
  ],
  exclusion: [
    { ring: oneOutline },
    { ring: rect(oneF, -ONE.pass - 3, ONE.pass + 3, ONE.east, ONE.east + 6) },
  ],
  colliders: [
    prism(half(-1), -3, 10.5, 'one-fullerton-south'),
    prism(W([...SOUTH_WALL.filter((_, i) => i % 5 === 0), ...[...SOUTH_BASE_LINE].reverse()]), -3, 1.0, 'one-fullerton-planter'),
    prism(half(1), -3, 11, 'one-fullerton-north'),
    prism(PASSAGE, ONE.clear, 15.5, 'one-fullerton-ring'),
    prism(rect(oneF, -30, 33, -7, 11), 9.5, 15.2, 'one-fullerton-ring'),
  ],
  surfaces: [
    { id: 'one-fullerton-passage', ring: rect(oneF, -ONE.pass, ONE.pass, ONE.west - 1.4, ONE.east + 6), y: 0.05, material: 'stone' },
  ],
  paths: [
    {
      id: 'one-fullerton-passage', kind: 'shortcut', bidirectional: true, width: 14, clearance: 6,
      points: [at(oneF.at(0, -25), 0), at(oneF.at(0, ONE.west - 1.4), 0.05), at(oneF.at(0, ONE.east), 0.05), at(oneF.at(0, ONE.east + 10), 0)],
      note: 'Open passage under One Fullerton from Fullerton Road (marina-night) out to the bay promenade. The hotel itself has no through carriageway.',
    },
  ],
  shelters: [
    { ring: PASSAGE, top: ONE.clear },
  ],
  anchors: [
    { id: 'passage-crowd', kind: 'crowd', pos: at(oneF.at(20, ONE.east + 5)), heading: hb(110), radius: 15, amount: 60 },
    { id: 'promenade-view', kind: 'viewpoint', pos: at(oneF.at(0, ONE.east + 15)), heading: hb(110) },
    { id: 'one-fullerton-poi', kind: 'poi', pos: at(oneF.o), radius: 90, note: 'One Fullerton' },
    { id: 'light-passage', kind: 'light', light: 'arcade', pos: at(oneF.o, 5), color: 0xffd6a0, radius: 20, amount: 20 },
  ],
  sources: [
    ...scanSources(['metal-painted', 'metal-brushed', 'granite', 'concrete', 'render', 'membrane', 'timber', 'fabric', 'paving']),
    { title: 'Marcellus typeface (lettering outlines)', url: 'https://github.com/google/fonts/tree/main/ofl/marcellus', license: 'SIL OFL 1.1' },
  ],
  approximations: [
    'One Fullerton shell profiles, bay counts and the central drum are fitted by eye to photographs.',
    'The passage is kept level and clear for racing, so the real steps and planters inside it are left out and the link bridge is raised.',
    'The road frontage sits about 2 m inside the mapped outline, which follows the roof, and shop names are invented.',
  ],
};
