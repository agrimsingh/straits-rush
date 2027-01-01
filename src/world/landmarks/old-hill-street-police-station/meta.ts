import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, ringRect, toWorld, type Vec2, type Vec3 } from '../_kit/meta';
import { at, at2, BED_H, BEDS, CENTRE, FRAME, HILL, MAST, OUTLINE, PORCH, RIVER, TOP } from './plan';

const r2 = (v: number) => Math.round(v * 100) / 100;
const W = (p: Vec3) => toWorld(FRAME, p).map(r2) as unknown as Vec3;
const mid = CENTRE.len / 2;
const out = CENTRE.rot + Math.PI; // heading away from the centre block
const forecourt: Vec2[] = [at2(CENTRE, -1, 0), at2(CENTRE, CENTRE.len + 1, 0), at2(CENTRE, CENTRE.len + 1, 6.2), at2(CENTRE, -1, 6.2)];
const porch = ringRect((PORCH.x0 + PORCH.x1) / 2, (PORCH.z0 + PORCH.z1) / 2, PORCH.x1 - PORCH.x0, PORCH.z1 - PORCH.z0);
const pass = HILL.bays[8];

export default defineMeta({
  id: 'old-hill-street-police-station', name: 'Old Hill Street Police Station', district: 'civic-district', tier: 'standard', fidelity: true,
  ...FRAME,
  bounds: { center: [0, 13, 0], radius: 75 }, height: MAST,
  lodDistances: [200, 800],
  replaces: ['r6955290'],
  exclusion: [
    { ring: offsetRing(OUTLINE, 0.5) },
    { ring: offsetRing(OUTLINE, 2.5), layers: ['buildings', 'props'] },
    { ring: forecourt }, { ring: porch },
  ],
  colliders: [
    { shape: 'prism', ring: OUTLINE, y0: -3, y1: TOP },
    { shape: 'prism', ring: porch, y0: 8, y1: 8.6 },
    ...BEDS.map(([x0, x1, z0, z1]) => ({ shape: 'prism' as const, ring: [at2(CENTRE, x0, z0), at2(CENTRE, x1, z0), at2(CENTRE, x1, z1), at2(CENTRE, x0, z1)], y0: 0, y1: BED_H, roof: false })),
  ],
  surfaces: [{ id: 'forecourt', ring: forecourt, y: 0.45, material: 'stone' }],
  paths: [{ id: 'glide-roof', kind: 'glide', points: [[-90, 40, 110], [-20, 36, 45], [25, 36, -10], [60, 40, -80]], width: 14, clearance: 8, note: 'Low pass over the roof from the river-run approach.' }],
  anchors: [
    { id: 'poi', kind: 'poi', pos: at(CENTRE, mid, 0.45, 4), radius: 60, note: 'Old Hill Street Police Station' },
    { id: 'entrance-main', kind: 'entrance', pos: at(CENTRE, mid, 0.45, 1.5), heading: out, radius: 3 },
    { id: 'entrance-hill', kind: 'entrance', pos: at(HILL, (pass.x0 + pass.x1) / 2, 0.5, 1), heading: HILL.rot + Math.PI, radius: 2.5 },
    { id: 'crowd-entrance', kind: 'crowd', pos: at(CENTRE, mid, 0.45, 4), heading: CENTRE.rot, radius: 2, amount: 6 },
    { id: 'crowd-river', kind: 'crowd', pos: at(RIVER, 40, 0.2, 1.5), heading: RIVER.rot, radius: 2, amount: 4 },
    { id: 'viewpoint-river', kind: 'viewpoint', pos: [-40, 0, 95], heading: 0, radius: 10 },
    { id: 'light-entrance', kind: 'light', light: 'arcade', pos: at(CENTRE, mid, 3.5, 2.5), color: 0xffd2a0, radius: 12 },
  ],
  views: {
    main: { pos: W([-70, 6, 150]), target: W([-5, 12, 45]), fov: 45 },
    corner: { pos: W(at(CENTRE, mid, 7, 62)), target: W(at(CENTRE, mid, 12, 0)), fov: 50 },
    aerial: { pos: W([-110, 90, 140]), target: W([0, 10, 0]), fov: 50 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/relation/6955290', license: 'ODbL' },
    { title: 'Wikipedia: Old Hill Street Police Station', url: 'https://en.wikipedia.org/wiki/Old_Hill_Street_Police_Station', license: 'CC BY-SA' },
    { title: 'National Heritage Board: Former Hill Street Police Station', url: 'https://www.roots.gov.sg/places/places-landing/Places/national-monuments/former-hill-street-police-station' },
    { title: 'MITA press release, 31 October 2000 (National Archives of Singapore)', url: 'https://www.nas.gov.sg/archivesonline/data/pdfdoc/2000103102.htm' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Former_Hill_Street_Police_Station', license: 'various CC' },
    { title: 'KartaView street imagery', url: 'https://kartaview.org/', license: 'CC BY-SA 4.0', note: '© Grab and KartaView Contributors' },
    ...scanSources(['render', 'cast-stone', 'shanghai-plaster', 'granite', 'membrane', 'paving', 'concrete', 'metal-brushed', 'metal-painted']),
  ],
  approximations: [
    'The parapet is 25 m above the street, measured from photographs against the mapped frontage; the 30 m in OSM is a per-storey default.',
    'The footprint is squared off and the rear outline simplified.',
    'The atrium skylight has its published area but an estimated position; rooftop plant, rear bays and courtyard bays are approximate.',
    'Gallery posters and the sculpture by the entrance are abstract stand-ins.',
  ],
});
