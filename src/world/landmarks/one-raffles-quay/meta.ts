import { defineMeta, offsetRing, ribbonRing, ringRect, type Vec3 } from '../_kit/meta';
import { ANNEX_H, ANNEX_S, ANNEX_W, CLEAR, EXCLUSION, FRAME, LINK, LINK_H, LINK_PIER, LINK_PIERS, LINK_RIBBON, NORTH as N, PIERS, PIER_Z, PLAZA, ROUTE, SOUTH as S, SOUTH_LAUNCH_Z as LZ, SOUTH_STEPS, WING_E, WING_E_H, south, southRect } from './layout';

const at = (p: readonly [number, number], y = 0): [number, number, number] => [p[0], y, p[1]];
const sAt = (x: number, z: number, y: number) => at(south(x, z), y);

export default defineMeta({
  id: 'one-raffles-quay',
  name: 'One Raffles Quay',
  district: 'cbd',
  tier: 'standard',
  origin: FRAME.origin,
  rotationY: FRAME.rotationY,
  bounds: { center: [-37, 120, 20], radius: 165 },
  height: N.top,
  replaces: ['w47345006', 'w172915345', 'w172915347', 'w852006596'],
  exclusion: [{ ring: EXCLUSION }],
  colliders: [
    { shape: 'box', x: 0, z: (N.front + N.back) / 2, w: N.hw * 2, d: N.back - N.front, y0: -3, y1: N.roofBack, tag: 'north-tower' },
    { shape: 'box', x: 0, z: (N.front + N.slot) / 2, w: N.hw * 2, d: N.slot - N.front, y0: N.roofBack, y1: N.top, tag: 'north-crown' },
    { shape: 'box', x: 0, z: -1, w: 32, d: 14, y0: N.roof, y1: N.roof + 2.5, tag: 'north-plant' },
    { shape: 'prism', ring: southRect(-S.hw, -S.hd + S.screen, S.hw, S.hd), y0: -3, y1: S.roof, tag: 'south-tower' },
    { shape: 'prism', ring: southRect(-S.hw, -S.hd, S.hw, -S.hd + S.screen), y0: S.base, y1: S.roof, tag: 'south-screen' },
    ...PIERS.map((x) => ({ shape: 'prism' as const, ring: southRect(x - 0.4, PIER_Z - 0.4, x + 0.4, PIER_Z + 0.4), y0: -3, y1: S.base, tag: 'colonnade-pier' })),
    { shape: 'prism', ring: southRect(-S.hw, -S.hd, S.hw, -S.hd + S.screen), y0: S.roof, y1: S.top, tag: 'south-crown' },
    ...SOUTH_STEPS.map(([x0, z0, x1, z1, y1]) => ({ shape: 'prism' as const, ring: southRect(x0, z0, x1, z1), y0: S.roof, y1, tag: 'south-plant' })),
    { shape: 'prism', ring: WING_E, y0: -3, y1: WING_E_H, tag: 'podium-east' },
    { shape: 'prism', ring: LINK, y0: CLEAR, y1: LINK_H, tag: 'podium-link' },
    ...LINK_PIERS.map(([x, z, r]) => ({ shape: 'prism' as const, ring: ringRect(x, z, LINK_PIER, LINK_PIER, r), y0: -3, y1: LINK_RIBBON, tag: 'link-pier' })),
    { shape: 'prism', ring: southRect(24, -8, 29, 16), y0: -3, y1: CLEAR, tag: 'link-retail' },
    { shape: 'prism', ring: southRect(...ANNEX_W), y0: -3, y1: ANNEX_H, tag: 'podium-west' },
    { shape: 'prism', ring: southRect(...ANNEX_S), y0: -3, y1: ANNEX_H, tag: 'podium-south' },
  ],
  surfaces: [
    { id: 'plaza', ring: PLAZA, y: 0.05, material: 'stone' },
    { id: 'link-roof', ring: offsetRing(LINK, -1), y: LINK_H, material: 'concrete' },
    { id: 'north-roof', ring: ringRect(0, 13, 50, 10), y: N.roofBack, material: 'concrete' },
    { id: 'south-roof', ring: southRect(-23, LZ - 4, 23, LZ + 4), y: S.roof, material: 'concrete' },
  ],
  paths: [
    { id: 'through-block', kind: 'shortcut', points: ROUTE.map((p) => at(p, 0.05)), width: 8, clearance: 6.5, bidirectional: true,
      note: 'Covered through-block plaza from the Raffles Quay forecourt, under the link podium, out via the drop-off to Marina View Link.' },
    { id: 'north-launch', kind: 'launch', points: [[-16, N.roofBack, 13], [24, N.roofBack, 13], [40, N.roofBack + 2, 13]], width: 10, clearance: 20,
      note: 'North Tower roof toward Marina Bay.' },
    { id: 'south-launch', kind: 'launch', points: [sAt(22, LZ, S.roof), sAt(-25, LZ, S.roof), sAt(-45, LZ, S.roof + 1)], width: 8, clearance: 20,
      note: 'South Tower roof toward Lau Pa Sat and chinatown-sprint.' },
  ],
  anchors: [
    { id: 'orq', kind: 'poi', pos: [-37, 0, 20], radius: 90 },
    { id: 'north-lobby', kind: 'entrance', pos: [0, 0, N.front], heading: 0 },
    { id: 'south-lobby', kind: 'entrance', pos: sAt(-10, -S.hd, 0), heading: S.rot },
    { id: 'forecourt', kind: 'crowd', pos: [-46, 0, -12], radius: 10, amount: 14 },
    { id: 'boulevard-plaza', kind: 'crowd', pos: [12, 0, -26], radius: 8, amount: 8 },
    { id: 'drop-off', kind: 'crowd', pos: [-20, 0, 36], radius: 6, amount: 6 },
    { id: 'lobby-glow', kind: 'light', light: 'interior', pos: [0, 10, N.front - 2], color: 0xffe2b0, amount: 1.2 },
    { id: 'arcade-glow', kind: 'light', light: 'arcade', pos: [-36, 6, 16], color: 0xffd9a0, amount: 1 },
    { id: 'north-crown-glow', kind: 'light', light: 'flood', pos: [0, 240, N.front], color: 0xc8e4ff, amount: 1 },
    { id: 'south-crown-glow', kind: 'light', light: 'flood', pos: sAt(0, -S.hd, 136), color: 0xc8e4ff, amount: 0.8 },
    { id: 'roof-view', kind: 'viewpoint', pos: [20, N.roofBack + 1.7, 17], heading: -Math.PI / 2 },
    { id: 'north-launch', kind: 'launch', pos: [26, N.roofBack, 13] as Vec3, heading: -Math.PI / 2 },
  ],
  shelters: [{ ring: LINK, top: CLEAR }, { ring: ribbonRing(ROUTE.slice(1, 3), 12), top: CLEAR }, { ring: southRect(-S.hw, -S.hd, S.hw, -S.hd + S.screen), top: S.base }],
  views: {
    main: { pos: [-330, 90, 330], target: [-120, 115, 195], fov: 55 },
    bay: { pos: [260, 160, -180], target: [-100, 130, 170], fov: 45 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'Wikipedia: One Raffles Quay', url: 'https://en.wikipedia.org/wiki/One_Raffles_Quay' },
    { title: 'KPF: One Raffles Quay', url: 'https://www.kpf.com/project/one-raffles-quay' },
  ],
  approximations: [
    'Podium masses, through-block route and rooftop plant are simplified from photographs.',
    'South Tower uses a regularised 50 x 49 m rectangle; crown step heights are estimated.',
    'The lobby hall and its raking columns are traced in the glazing shader.',
    'The link canopy piers are placed clear of the through-block route; the south end by the North Tower has none.',
  ],
});
