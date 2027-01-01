import { headingFromBearing as hb, offsetRing, type Collider, type Vec2, type Vec3 } from '../../_kit/meta';
import { scanSources } from '../../_kit/bake/scans';
import type { PartMeta } from '../parts';
import { H, rect } from '../plan';
import { AT, ATTIC, HOUSE, HS, RING } from './layout';

const at = (p: Vec2, y = 0): Vec3 => [p[0], y, p[1]];
const prism = (ring: readonly Vec2[], y0: number, y1: number, tag: string): Collider => ({ shape: 'prism', ring, y0, y1, tag });

export const meta: PartMeta = {
  colliders: [
    prism(offsetRing(RING, 5), H.coping, H.ridge, 'hotel-roof'),
    prism(RING, H.ridge, H.top, 'hotel-upper'),
    prism(ATTIC, H.deck, AT.y1, 'hotel-attic'),
    prism(rect(HOUSE, -HS.w, HS.w, -HS.d, HS.d + HS.bay), H.top, H.crown, 'lighthouse'),
  ],
  anchors: [
    { id: 'lighthouse-view', kind: 'viewpoint', pos: at(HOUSE.at(0.8, HS.d + HS.bay + 0.5), HS.floor + 1.6), heading: hb(90) },
  ],
  sources: scanSources(['render', 'cast-stone', 'shanghai-plaster', 'concrete', 'paving', 'membrane', 'metal-painted', 'metal-brushed', 'timber', 'fabric']),
  approximations: [
    'The upper storey fronts are lengthened to one bay per colonnade bay, and the skylit atrium roof and Lighthouse are refitted from photographs.',
    'The south terrace is furnished after photographs of the bay-view suite terrace; the placement of its tables is estimated.',
  ],
};
