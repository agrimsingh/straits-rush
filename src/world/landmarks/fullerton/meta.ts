import { defineMeta } from '../_kit/meta';
import type { PartMeta } from './parts';
import { ORIGIN } from './plan';
import { meta as body } from './body/meta';
import { meta as roof } from './roof/meta';
import { meta as grounds } from './grounds/meta';
import { meta as one } from './one/meta';
import { meta as waterboat } from './waterboat/meta';

const PARTS: PartMeta[] = [body, roof, grounds, one, waterboat];
const all = <K extends keyof PartMeta>(k: K) => PARTS.flatMap((p) => (p[k] ?? []) as NonNullable<PartMeta[K]>[number][]);

export default defineMeta({
  id: 'fullerton', name: 'The Fullerton Hotel', district: 'cbd', tier: 'major',
  origin: ORIGIN, rotationY: 0,
  bounds: { center: [45, 18, 20], radius: 150 }, height: 48,
  lodDistances: [200, 900],
  replaces: all('replaces'),
  exclusion: all('exclusion'),
  colliders: all('colliders'),
  surfaces: all('surfaces'),
  paths: all('paths'),
  anchors: all('anchors'),
  interiors: all('interiors'),
  shelters: all('shelters'),
  show: all('show'),
  views: {
    bay: { pos: [330, 75, -290], target: [30, 24, -350], fov: 30 },
    river: { pos: [-95, 8, -440], target: [-10, 22, -375], fov: 42 },
    south: { pos: [95, 10, -150], target: [10, 26, -320], fov: 30 },
  },
  sources: [
    ...all('sources'),
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/46595395', license: 'ODbL' },
    { title: 'Wikipedia: The Fullerton Hotel Singapore', url: 'https://en.wikipedia.org/wiki/The_Fullerton_Hotel_Singapore', license: 'CC BY-SA' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:The_Fullerton_Hotel_Singapore', license: 'various CC' },
  ],
  approximations: [
    ...all('approximations'),
    'Storey heights estimated from photographs; the upper storey tops out at 39 m against a published 1928 figure of 37 m.',
    'Plan regularised from OSM; the south skew is reduced to 7° and the north-west turret sits on a chamfer.',
    'No carriageway exists through the hotel; the shortcut uses the real passage under One Fullerton, drawn level.',
    'Sculpture, window joinery and roof-terrace planting are simplified. The pool podium keeps the span of its OSM outline but runs square to the colonnade.',
  ],
});
