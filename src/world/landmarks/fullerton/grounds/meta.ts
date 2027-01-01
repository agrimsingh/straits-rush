import { headingFromBearing as hb, offsetRing, type Collider, type Vec2, type Vec3 } from '../../_kit/meta';
import { scanSources } from '../../_kit/bake/scans';
import type { PartMeta } from '../parts';
import { PODIUM, eastF, rect } from '../plan';
import { AWNING, CANOPY, DECK, FLOOR, FRONT, GARDEN, GZ, TERRACE_RING, MARQUEE, PAV, PERGOLA, PL, ROOM, WALK, WALK_N, WALK_S, east, front } from './layout';

const at = (p: Vec2, y = 0): Vec3 => [p[0], y, p[1]];
const prism = (ring: readonly Vec2[], y0: number, y1: number, tag: string): Collider => ({ shape: 'prism', ring, y0, y1, tag });

export const meta: PartMeta = {
  replaces: ['r4039936', 'w303394184'],
  exclusion: [
    { ring: offsetRing(PODIUM.ring, 1.5) },
    { ring: offsetRing(TERRACE_RING, 1) },
    // The hotel garden is planted here instead.
    { ring: GARDEN.map(east), layers: ['vegetation', 'props'] },
  ],
  colliders: [
    prism(rect(FRONT, 0, PL, -PODIUM.o - 1.5, 0.3), -3, DECK + PAV, 'pool-podium'),
    prism(TERRACE_RING, -3, FLOOR, 'terrace'),
    prism(WALK_S.map(east), -3, WALK.y, 'terrace-walk'),
    prism(WALK_N.map(east), -3, WALK.y, 'terrace-walk'),
  ],
  shelters: [
    { ring: rect(eastF, CANOPY.s0, CANOPY.s1, CANOPY.o0, CANOPY.o1), top: CANOPY.eave },
    { ring: rect(eastF, MARQUEE.s - 1.5, MARQUEE.s + 1.5, MARQUEE.o - 1.5, MARQUEE.o + 1.5), top: FLOOR + 2.5 },
    { ring: rect(eastF, PERGOLA.s0, PERGOLA.s1, PERGOLA.o0, PERGOLA.o1), top: FLOOR + PERGOLA.h },
    { ring: rect(FRONT, AWNING.x0, AWNING.x1, GZ, AWNING.z), top: AWNING.y1 },
    { ring: rect(FRONT, ROOM.x0, ROOM.x1, ROOM.back, GZ), top: ROOM.ceil },
  ],
  anchors: [
    { id: 'east-terrace', kind: 'crowd', pos: at(eastF.at(2, 15.8), FLOOR), heading: hb(90), radius: 6, amount: 20 },
    { id: 'town-restaurant', kind: 'crowd', pos: at(front(PL / 2, 2.2)), heading: hb(300), radius: 10, amount: 20 },
    { id: 'light-nw', kind: 'light', light: 'shop', pos: at(front(PL / 2, 2.5), 3.5), color: 0xffdcb8, radius: 12, amount: 6 },
    { id: 'light-east', kind: 'light', light: 'window', pos: at(eastF.at(0, 16), 3.5), color: 0xffdcb8, radius: 12, amount: 6 },
  ],
  sources: scanSources(['shanghai-plaster', 'cast-stone', 'render', 'concrete', 'granite', 'metal-brushed', 'metal-painted', 'timber', 'fabric']),
  approximations: [
    'The east terrace canopy, pergola and garden planting follow photographs from 2018–2024; their exact positions are estimated.',
    'The restaurant interior follows photographs of Town Restaurant; the arrangement of columns, tables and the buffet level is estimated.',
    'The pool, its infinity edge and the lounger layout follow photographs; dimensions and counts are estimated.',
    'The trellis at the ends of the river terrace recalls the trellis seen in 2016 photographs; later photographs show none.',
    'The lanterns on the garden step piers are estimated.',
  ],
};
