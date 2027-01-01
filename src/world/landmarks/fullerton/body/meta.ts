import { headingFromBearing as hb, offsetRing, type Collider, type Vec2, type Vec3 } from '../../_kit/meta';
import { scanSources } from '../../_kit/bake/scans';
import type { PartMeta } from '../parts';
import { H, OUTLINE, TURRETS, W3, rect, westF } from '../plan';

const at = (p: Vec2, y = 0): Vec3 => [p[0], y, p[1]];
const prism = (ring: readonly Vec2[], y0: number, y1: number, tag: string): Collider => ({ shape: 'prism', ring, y0, y1, tag });
const canopy = rect(westF, -10.8, 10.8, 0, 11);

export const meta: PartMeta = {
  sources: scanSources(['shanghai-plaster', 'cast-stone', 'render', 'concrete', 'clay-tile', 'granite', 'paving', 'metal-painted', 'timber', 'fabric']),
  approximations: ['The west entrance vestibule follows photographs. The other ground-floor rooms are representative and their lobbies are left plainly furnished. Balustrades use turned balusters. Sculpture is simplified.'],
  replaces: [
    'w46595395', 'w407926378', 'w407926385',
  ],
  exclusion: [
    { ring: offsetRing(OUTLINE, 2.5) },
    { ring: canopy, layers: ['buildings', 'vegetation', 'props'] },
  ],
  colliders: [
    prism(offsetRing(OUTLINE, 0.4), -3, H.coping + 0.5, 'hotel'),
    ...TURRETS.map((t) => prism(rect(t, -3.2, 3.2, -3.2, 3.2), H.coping, H.cap + 1, 'turret')),
    { ...prism(canopy, 5.9, 6.6, 'canopy'), roof: false },
  ],
  paths: [
    {
      id: 'porte-cochere', kind: 'drive', bidirectional: true, width: 6, clearance: 5.8,
      points: [W3(-10.2, 0, -275), W3(-11.3, 0, -285), W3(-21.5, 0, -301), W3(-39, 0, -337), W3(-41.5, 0, -347), W3(-40.5, 0, -358), W3(-40.3, 0, -367)],
      note: 'Approach road under the glass entrance canopy; ends at the drop-off.',
    },
  ],
  shelters: [
    { ring: canopy, top: 6 },
  ],
  anchors: [
    { id: 'entrance', kind: 'entrance', pos: at(westF.at(0, 2)), heading: hb(270) },
    { id: 'north-door', kind: 'entrance', pos: W3(8.8, 0, -421), heading: 0 },
    { id: 'fullerton-poi', kind: 'poi', pos: [0, 0, 0], radius: 80, note: 'The Fullerton Hotel' },
    { id: 'light-entrance', kind: 'light', light: 'shop', pos: at(westF.at(0, 6), 5), color: 0xffd9b0, radius: 18, amount: 16 },
  ],
};
