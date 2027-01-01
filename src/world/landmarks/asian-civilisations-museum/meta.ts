import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, toWorld, type Collider, type Vec3 } from '../_kit/meta';
import { BLOCKS, FRAME, GARDEN, KWEK, KWEK_Y, onEdge, PLAZA, PORCHES, PORTAL, PORTAL_CHEEKS, R, RAMP, ring, STEP_CUT, STEP_RUN, STEPS, TOWER, WING, Y, type Rect } from './plan';
import { APRON, BANDS, PADS, RUNS, SPHERES } from './site';

const box = (r: Rect, y0: number, y1: number, tag: string): Collider => ({ shape: 'box', x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, y0, y1, tag });
const W = (x: number, y: number, z: number): Vec3 => { const [a, b, c] = toWorld(FRAME, [x, y, z]).map((v) => Math.round(v * 10) / 10); return [a, b, c]; };
const commons = (file: string, license: string) => ({ title: `Wikimedia Commons: ${file.replace(/_/g, ' ')}`, url: `https://commons.wikimedia.org/wiki/File:${file}`, license });

const wingA = R(WING.x0, WING.x1, WING.notch, WING.glass), wingB = R(WING.split, WING.x1, WING.back, WING.notch), wingC = R(WING.x0, -20.5, WING.rear, WING.notch);
const canopy = R(WING.c0, WING.c1, WING.glass, WING.front), roofTop = Y.canopy + WING.slab, door = (PORTAL.i0 + PORTAL.i1) / 2;

export default defineMeta({
  id: 'asian-civilisations-museum', name: 'Asian Civilisations Museum', district: 'civic-district', tier: 'standard', fidelity: true,
  ...FRAME,
  bounds: { center: [14, 10, 6], radius: 98 }, height: 24.5,
  replaces: ['w46595390', 'w460264251', 'w460264252', 'w460264253'],
  exclusion: [
    ...[...BLOCKS, ...PORCHES, KWEK, wingA, wingB, wingC, canopy, RAMP, GARDEN].map((r) => ({ ring: ring(r, 1.5) })),
    { ring: offsetRing(PLAZA, 2.5) },
    { ring: APRON, layers: ['buildings', 'props'] },
    // Keep the promenade, the lawn sculpture and the open approach to the main entrance clear of stray trees.
    { ring: [onEdge(0, -2), onEdge(70, -2), onEdge(70, 6), onEdge(0, 6)], layers: ['vegetation'] },
    { ring: ring(R(80, 103, -33, -14)), layers: ['vegetation', 'props'] },
    { ring: ring(R(69, 104, -14, 12)), layers: ['vegetation'] },
    { ring: ring(R(46, 72, 30, 54)), layers: ['vegetation'] },
  ],
  colliders: [
    ...BLOCKS.map((b) => box(b, -2, Y.parapet, b.id)),
    box(TOWER, Y.parapet, Y.upEave + 0.6, 'tower'),
    ...PORCHES.map((p, i) => box(p, -2, Y.ledge + 0.9, `carriage-${i}`)),
    box(KWEK, -2, KWEK_Y.top, 'kwek-wing'),
    box(wingA, -2, roofTop, 'riverfront-wing'), box(wingB, -2, roofTop, 'riverfront-gallery'), box(wingC, -2, roofTop, 'riverfront-wing-west'),
    ...PORTAL_CHEEKS.map((r, i): Collider => ({ shape: 'prism', ring: r, y0: 0, y1: Y.canopy, tag: `portal-${i}` })),
    box(canopy, Y.canopy, roofTop, 'canopy'),
    ...SPHERES.map(([x, z, r], i): Collider => ({ shape: 'cylinder', x, z, r, y0: -1, y1: r * 1.94, tag: `sphere-${i}` })),
  ],
  surfaces: [
    { id: 'plaza', ring: PLAZA, y: Y.terrace, material: 'stone', thickness: 2, solidSides: true },
    { id: 'plaza-steps', ring: STEP_CUT, y: 0, slope: { from: onEdge(STEPS.s), to: onEdge(STEPS.s, -STEP_RUN), y1: Y.terrace }, material: 'stone', thickness: 2 },
    { id: 'plaza-ramp', ring: ring(RAMP), y: 0, slope: { from: [RAMP.x0, RAMP.z0], to: [RAMP.x1, RAMP.z0], y1: Y.terrace }, material: 'stone', thickness: 2 },
    ...PADS.map(([r, y], i) => ({ id: `garden-landing-${i}`, ring: ring(r), y, material: 'stone' as const, thickness: 2 })),
    ...RUNS.map(([r, y, y1], i) => ({ id: `garden-ramp-${i}`, ring: ring(r), y, slope: { from: [r.x0, r.z0] as [number, number], to: [r.x1, r.z0] as [number, number], y1 }, material: 'stone' as const, thickness: 2 })),
    ...BANDS.map(([r, from, to, y, y1], i) => ({ id: `garden-steps-${i}`, ring: ring(r), y, slope: { from, to, y1 }, material: 'stone' as const, thickness: 2 })),
  ],
  shelters: [{ ring: ring(canopy), top: Y.canopy }, { ring: ring(R(62.8, 68, -10, 6.5)), top: 5.6 }],
  paths: [{
    id: 'empress-promenade', kind: 'walk', points: [[-66, 0, 23], [-51, 0, 31.5], [-33, 0, 35], [8, 0, 47.3], [40, 0, 57.5], [66, 0, 59], [72.5, 0, 55], [72.5, 0, 40], [74, 0, 10], [74, 0, -12]],
    width: 4, clearance: 5, bidirectional: true, note: 'Riverside promenade past the museum, seen from river-run between t8 and t10.',
  }],
  anchors: [
    { id: 'poi', kind: 'poi', pos: [0, 0, 0], radius: 80, note: 'Asian Civilisations Museum' },
    { id: 'entrance-east', kind: 'entrance', pos: [71, 0, -1.75], heading: -Math.PI / 2, radius: 5, note: 'Main entrance' },
    { id: 'entrance-river', kind: 'entrance', pos: [door, Y.terrace, 28], heading: Math.PI, radius: 5, note: 'Riverfront entrance' },
    { id: 'entrance-north', kind: 'entrance', pos: [-1.75, 0, -38], heading: 0, radius: 4 },
    { id: 'crowd-forecourt', kind: 'crowd', pos: [76, 0, -2], heading: Math.PI / 2, radius: 10, amount: 5 },
    { id: 'crowd-riverfront', kind: 'crowd', pos: [-8, Y.terrace, 33.5], heading: 0, radius: 3, amount: 8 },
    { id: 'view-river', kind: 'viewpoint', pos: [30, Y.terrace, 46], heading: Math.PI },
  ],
  views: {
    main: { pos: W(-95, 14, 115), target: W(-8, 9, 10), fov: 45 },
    east: { pos: W(100, 3, -2), target: W(69, 8, -2), fov: 45 },
    river: { pos: W(20, 6, 120), target: W(-5, 9, 15), fov: 45 },
  },
  sources: [
    { title: 'OpenStreetMap: Asian Civilisations Museum', url: 'https://www.openstreetmap.org/way/46595390', license: 'ODbL' },
    { title: 'Wikipedia: Empress Place Building', url: 'https://en.wikipedia.org/wiki/Empress_Place_Building', license: 'CC BY-SA' },
    { title: 'Wikipedia: Asian Civilisations Museum', url: 'https://en.wikipedia.org/wiki/Asian_Civilisations_Museum', license: 'CC BY-SA' },
    commons('Asian_Civilisations_Museum,_2026.jpg', 'CC BY 4.0'),
    commons('Singapore_(2026)_-_745.jpg', 'CC BY-SA 4.0'),
    commons('Empress_Place_Building_2023-03-22.jpg', 'CC BY-SA 4.0'),
    commons('Singapore_Singapore_River_02.jpg', 'CC BY-SA 4.0'),
    commons('Singapore_-_Asian_Civilisations_Museum_IMG_9273.jpg', 'CC BY-SA 4.0'),
    commons('Planters_on_stairs,_Empress_Place_Building,_Singapore_-_20151114-01.jpg', 'CC BY-SA 4.0'),
    commons('Kwek_Hong_Png_Wing,_Asian_Civilisations_Museum,_Singapore_-_20151114-03.jpg', 'CC BY-SA 4.0'),
    commons('Riverfront_Wing,_Asian_Civilisations_Museum,_Singapore_-_20151114-02.jpg', 'CC BY-SA 4.0'),
    commons('Empress_Place_Building_1967_floor_plan_(14073887575).jpg', 'CC BY 2.0'),
    commons('Singapore_Central_Business_District_viewed_from_The_Stamford_2.jpg', 'CC BY-SA 4.0'),
    commons('Riverfront_Wing,_Asian_Civilisations_Museum,_Singapore_-_20151114-01.jpg', 'CC BY-SA 4.0'),
    commons('Asian_Civilisations_Museum_09-11-2023.jpg', 'CC BY-SA 4.0'),
    commons('Singapore_(2026)_-_151.jpg', 'CC BY-SA 4.0'),
    { title: 'ArchDaily: New Wings at the Asian Civilisations Museum / GreenhilLi', url: 'https://www.archdaily.com/794290/new-wings-at-the-asian-civilisations-museum-greenhilli', note: 'Plan and elevations consulted for layout' },
    { title: 'Indesignlive: The Asian Civilisations Museum Gets New Wings', url: 'https://www.indesignlive.com/projects/the-asian-civilisations-museum-gets-new-wings' },
    { title: 'Roots: 24 Hours in Singapore', url: 'https://www.roots.gov.sg/places/places-landing/places/landmarks/public-art-walking-trail/24-hours-in-singapore' },
    ...scanSources(['render', 'cast-stone', 'clay-tile', 'membrane', 'granite', 'paving', 'concrete', 'metal-brushed', 'metal-painted', 'timber']),
  ],
  approximations: [
    'Plan reconciled between the coarse OSM outline, the 1967 floor plan and photographs; the central block and river arm are wider than OSM draws them.',
    'Storey and roof heights are measured from photographs.',
    'Shows the building after the 2015 renovation: the glazed Riverfront Wing replaces the earlier colonnade seen in older photographs.',
    'The Riverfront Wing follows the architect\'s plan, fitted to the modelled ranges; its plaza stands lower above the promenade than in reality because the site is flat.',
    'Bay counts on secondary faces, roof junctions, interiors and planting are simplified; temporary exhibition banners and installations are omitted.',
  ],
});
