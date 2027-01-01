import { scanSources } from '../_kit/bake/scans';
import { defineMeta, offsetRing, type Collider, type Vec2 } from '../_kit/meta';
import { AX, AZ, CORE, CX, CZ, DECK, DISC, G, GAP, ORIGIN, PAVS, PLANT, PORCH, PORCH_END, PORCH_SIDE, PX1, PZ, R, ROT, SITE, TOP, UX0, W, edgeX } from './plan';

const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, tag: string): Collider =>
  ({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1, tag });
const circle = (r: number): Vec2[] => Array.from({ length: 24 }, (_, i) => [CX + Math.cos(i / 12 * Math.PI) * r, CZ + Math.sin(i / 12 * Math.PI) * r]);

export default defineMeta({
  id: 'supreme-court', name: 'Supreme Court of Singapore', district: 'civic-district', tier: 'major', fidelity: true,
  origin: ORIGIN, rotationY: ROT,
  bounds: { center: [0, 25, 0], radius: 80 }, height: DISC.apex + 0.3,
  replaces: ['w46594825', 'w172368145', 'w334127043', 'w334127050'],
  exclusion: [{ ring: offsetRing(SITE, 0.5) }],
  colliders: [
    box(CORE.x0, CORE.x1, CORE.z0, CORE.z1, -3, TOP, 'court-block'),
    ...PAVS.map((p) => box(p.x0 + 1, p.x1 - (p.x1 < PX1 && p.kind === 'side' ? 1 : 0), p.z0 + (p.open.includes('n') ? 1 : 0), p.z1 - (p.open.includes('s') ? 1 : 0), -3, DECK, 'podium')),
    box(PLANT.x0, PLANT.x1, CZ - PLANT.hz, CZ + PLANT.hz, TOP, PLANT.y1, 'plant'),
    { shape: 'cylinder', x: CX, z: CZ, r: 18, y0: TOP, y1: DISC.under, tag: 'disc-supports' },
    { shape: 'cylinder', x: CX, z: CZ, r: 26, y0: DISC.under, y1: 44, tag: 'disc-underside' },
    { shape: 'cylinder', x: CX, z: CZ, r: 30.5, y0: 44, y1: 47, tag: 'disc' },
    { shape: 'cylinder', x: CX, z: CZ, r: DISC.r, y0: 47, y1: 51.3, tag: 'disc' },
    { shape: 'cylinder', x: CX, z: CZ, r: 18, y0: 51.3, y1: DISC.apex, tag: 'disc-crown' },
  ],
  surfaces: [
    { id: 'forecourt', ring: SITE, y: G, material: 'stone', thickness: 0.5 },
    { id: 'terrace-lane', ring: R(UX0, CX - GAP, CORE.z1, PZ), y: DECK, material: 'stone' },
    { id: 'terrace-lane-east', ring: R(CX + GAP, PX1, CORE.z1, PZ), y: DECK, material: 'stone' },
    { id: 'terrace-west', ring: R(UX0 - 22, UX0, CZ + GAP, PZ), y: DECK, material: 'stone' },
    { id: 'disc-roof', ring: circle(30), y: 51.6, material: 'metal' },
  ],
  paths: [
    { id: 'disc-glide', kind: 'glide', width: 20, clearance: 20, points: [[-160, 70, CZ - 10], [-60, 68, CZ], [CX, 68, CZ], [120, 66, CZ + 10]],
      note: 'Glide line from the river-run side over the Court of Appeal disc toward The Adelphi, about 15 m above the roof. No race route crosses the site.' },
    { id: 'lane-approach', kind: 'walk', width: 6, clearance: 5, bidirectional: true, points: [[CX, G, 44], [CX, G, CORE.z1 + 1]], note: 'Main approach from Supreme Court Lane.' },
  ],
  shelters: [
    { ring: R(CX - AX, CX + AX, CORE.z1, CORE.z1 + PORCH_SIDE), top: PORCH },
    { ring: R(CX - AX, CX + AX, CORE.z0 - PORCH_SIDE, CORE.z0), top: PORCH },
    { ring: R(UX0 - PORCH_END, UX0, CZ - AZ, CZ + AZ), top: PORCH },
  ],
  anchors: [
    { id: 'main-entrance', kind: 'entrance', pos: [CX, G, CORE.z1 + 1], heading: Math.PI, radius: 4, note: 'Main entrance on Supreme Court Lane.' },
    { id: 'north-bridge-entrance', kind: 'entrance', pos: [CX, G, CORE.z0 - 1], heading: 0, radius: 4 },
    { id: 'parliament-entrance', kind: 'entrance', pos: [UX0 - 1, G, CZ], heading: Math.PI / 2, radius: 4 },
    { id: 'disc', kind: 'poi', pos: [CX, DISC.rim, CZ], radius: 40 },
    { id: 'forecourt', kind: 'crowd', pos: [CX, G, PZ + 1], heading: 0, radius: 6, amount: 12 },
    { id: 'terrace-view', kind: 'viewpoint', pos: [UX0 - 18, DECK + 1.6, CZ + 16], heading: Math.PI / 2 },
    { id: 'disc-launch', kind: 'launch', pos: [CX, DISC.apex + 0.5, CZ], heading: -Math.PI / 2 },
    { id: 'light-main', kind: 'light', light: 'arcade', pos: [CX, 4.5, CORE.z1 + 5], color: 0xffd8b0, radius: 14, amount: 8 },
    { id: 'light-north', kind: 'light', light: 'arcade', pos: [CX, 4.5, CORE.z0 - 5], color: 0xffd8b0, radius: 14, amount: 8 },
    { id: 'light-west', kind: 'light', light: 'arcade', pos: [UX0 - 6, 4.5, CZ], color: 0xffd8b0, radius: 14, amount: 8 },
  ],
  views: {
    main: { pos: W(-200, 30, -30), target: W(5, 28, 0), fov: 30 },
    near: { pos: W(edgeX(-40) - 30, 2, -62), target: W(-30, 20, -20), fov: 55 },
    aerial: { pos: W(-180, 150, 120), target: W(5, 20, 0), fov: 40 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/46594825', license: 'ODbL' },
    { title: 'Foster + Partners: Supreme Court Singapore', url: 'https://www.fosterandpartners.com/projects/supreme-court-singapore/' },
    { title: 'CPG Corporation: Supreme Court Building', url: 'https://cpgcorp.com.sg/project/supreme-court-building/' },
    { title: 'TTJ Holdings: New Supreme Court Building steelwork', url: 'http://www.ttj.com.sg/projectsgallery/highrise/scourt.htm' },
    { title: 'Wikimedia Commons photographs', url: 'https://commons.wikimedia.org/wiki/Category:Supreme_Court_of_Singapore', license: 'various CC' },
    ...scanSources(['cast-stone', 'concrete', 'granite', 'membrane', 'metal-brushed', 'metal-painted', 'timber']),
  ],
  approximations: [
    'Heights are measured from photographs against the National Gallery dome: disc rim about 50 m, upper block 36.6 m, terrace 24.4 m.',
    'The plan is regularised and symmetric about the disc; podium pavilions step along the skewed Parliament Place edge.',
    'Lobbies, roof plant and the wall facing The Adelphi are simplified or invented.',
  ],
});
