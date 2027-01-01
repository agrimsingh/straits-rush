import { scanSources } from '../../_kit/bake/scans';
import { offsetRing, type Vec3 } from '../../_kit/meta';
import type { V } from '../plan';
import type { PartMeta } from '../parts';
import { ANN0, ANN1, ANNEXE, BALCONY, BAY, DOOR, EAST, NOSE1, P, TOWER, TOWER_E, TOWER_IN, WEST, Y } from './layout';

const at = (p: V, y = 0): Vec3 => [p[0], y, p[1]];
const body: V[] = [...WEST.line(0, WEST.L, 0.4, 4), ...TOWER.line(0, NOSE1, 0, 1.8), ...EAST.line(0, EAST.L, 0, 5)];
const tower: V[] = [...TOWER.line(0, NOSE1, 0, 1.8), EAST.at(0), EAST.at(TOWER_E), TOWER_IN];
const annexe: V[] = [...ANNEXE.line(0, ANNEXE.L, 0, 3), EAST.at((ANN0 + ANN1) / 2, -0.5)];
const balcony: V[] = [...BALCONY.line(0, BALCONY.L, 0, 3), WEST.at(WEST.L, -0.3), WEST.at(5, -0.3)];
const door = BAY.frame(DOOR);

export const meta: PartMeta = {
  replaces: ['w172931401'],
  exclusion: [{ ring: offsetRing(body, 1.5) }, { ring: offsetRing(annexe, 1.5) }],
  colliders: [
    { shape: 'prism', ring: body, y0: -2, y1: Y.parapet, tag: 'waterboat-house' },
    { shape: 'prism', ring: tower, y0: Y.parapet, y1: Y.top, tag: 'waterboat-tower' },
    { shape: 'prism', ring: annexe, y0: -2, y1: Y.annexe, tag: 'waterboat-annexe' },
    { shape: 'prism', ring: balcony, y0: Y.balcony - Y.slab, y1: Y.balcony, tag: 'waterboat-balcony' },
  ],
  shelters: [{ ring: balcony, top: Y.balcony - Y.slab }],
  anchors: [
    { id: 'waterboat-door', kind: 'entrance', pos: at(BAY.at(DOOR, 1.5)), heading: door.rot + Math.PI, note: 'The Fullerton Waterboat House' },
    { id: 'waterboat-poi', kind: 'poi', pos: at(P(12, 6)), radius: 25, note: 'The Fullerton Waterboat House' },
  ],
  sources: [
    { title: 'OpenStreetMap: The Fullerton Waterboat House', url: 'https://www.openstreetmap.org/way/172931401', license: 'ODbL' },
    { title: 'Wikipedia: The Fullerton Waterboat House', url: 'https://en.wikipedia.org/wiki/The_Fullerton_Waterboat_House', license: 'CC BY-SA' },
    { title: 'KartaView panoramas, sequences 8334313 and 8343753', url: 'https://kartaview.org/details/8334313/1259', license: 'CC BY-SA 4.0' },
    { title: 'Wikimedia Commons: The Fullerton Waterboat House - panoramio.jpg', url: 'https://commons.wikimedia.org/wiki/File:The_Fullerton_Waterboat_House_-_panoramio.jpg', license: 'CC BY-SA 3.0' },
    { title: 'Wikimedia Commons: The Fullerton Waterboat House.JPG', url: 'https://commons.wikimedia.org/wiki/File:The_Fullerton_Waterboat_House.JPG', license: 'CC BY 2.5' },
    { title: 'Wikimedia Commons: The Fullerton Waterboat House 3.JPG', url: 'https://commons.wikimedia.org/wiki/File:The_Fullerton_Waterboat_House_3.JPG', license: 'CC BY 2.5' },
    { title: 'Wikimedia Commons: Fullerton Waterboat house from Esplanade Bridge (8583509504).jpg', url: 'https://commons.wikimedia.org/wiki/File:Fullerton_Waterboat_house_from_Esplanade_Bridge_(8583509504).jpg', license: 'CC BY 2.0' },
    ...scanSources(['shanghai-plaster', 'cast-stone', 'render', 'concrete', 'granite', 'paving', 'metal-brushed', 'metal-painted', 'timber', 'fabric']),
  ],
  approximations: [
    'Waterboat House: plan and heights fitted from street panoramas inside the coarse OSM outline; the sunken annexe floor is raised to grade.',
    'Waterboat House: roof plant, north elevation, annexe stair and interiors are simplified.',
  ],
};
