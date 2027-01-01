import { defineMeta, offsetRing, ribbonRing } from '../_kit/meta';
import { annexRing, COURTS, CP, CP_ANNEX, CP_CROWN, CP_CROWN_S, LINK, LINK_Y, MB, MB_CROWN, MB_SPINE, ORIGIN, outline, PASS_A, PASS_B, PASSAGE_H, place, PODIUM, PODIUM_EAST, PODIUM_H, PODIUM_WEST } from './layout';

const A = (s: number) => place(MB, s, 0, 200);
const p3 = (p: [number, number], y = 0): [number, number, number] => [p[0], y, p[1]];
const ext = (k: number): [number, number, number] => [PASS_A[0] + (PASS_B[0] - PASS_A[0]) * k, 0, PASS_A[1] + (PASS_B[1] - PASS_A[1]) * k];
const cpRoof = outline(CP, 14, 36, 200, 3);

export default defineMeta({
  id: 'the-sail',
  name: 'The Sail @ Marina Bay',
  district: 'cbd',
  tier: 'standard',
  origin: ORIGIN,
  rotationY: 0,
  bounds: { center: [0, 120, 5], radius: 145 },
  height: 245,
  replaces: ['w325793771', 'w325793747', 'w47345007', 'w1201220123', 'w679032149', 'w679032150', 'w679032152', 'w679032153'],
  exclusion: [
    { ring: offsetRing(outline(MB, 0, MB.len, 130, 6), 1.5) },
    { ring: offsetRing(outline(CP, 0, CP.len, 100, 4), 1.5) },
    { ring: offsetRing(annexRing(), 1) },
    { ring: offsetRing(PODIUM, 1) },
    { ring: LINK, y0: LINK_Y - 1 },
  ],
  colliders: [
    { shape: 'prism', ring: outline(MB, 0, MB.len, 120, 6), y0: -3, y1: MB_CROWN, tag: 'marina-bay-tower' },
    { shape: 'prism', ring: outline(MB, 0, 13, 235, 3), y0: MB_CROWN, y1: 240, tag: 'marina-bay-crown' },
    { shape: 'prism', ring: outline(MB, 13, MB_SPINE, 230, 2), y0: MB_CROWN, y1: 230, tag: 'marina-bay-crown' },
    { shape: 'prism', ring: [place(MB, 30, 0.95, 222), place(MB, 64, 0.95, 222), place(MB, 64, 0.65, 222), place(MB, 30, 0.65, 222)], y0: MB_CROWN, y1: 224, tag: 'marina-bay-roof' },
    { shape: 'prism', ring: outline(CP, 0, CP.len, 100, 4), y0: -3, y1: CP_CROWN, tag: 'central-park-tower' },
    { shape: 'prism', ring: outline(CP, 0, CP_CROWN_S, 210, 2), y0: CP_CROWN, y1: 214, tag: 'central-park-crown' },
    { shape: 'prism', ring: annexRing(), y0: -3, y1: CP_ANNEX.h, tag: 'annexe' },
    { shape: 'prism', ring: PODIUM_WEST, y0: -3, y1: PODIUM_H, tag: 'podium' },
    { shape: 'prism', ring: PODIUM_EAST, y0: -3, y1: PODIUM_H, tag: 'podium' },
    { shape: 'prism', ring: ribbonRing([PASS_A, [PASS_B[0] + 2, PASS_B[1] - 3.8]], 9), y0: PASSAGE_H, y1: PODIUM_H - 0.01, tag: 'podium-over-passage' },
    { shape: 'prism', ring: LINK, y0: LINK_Y, y1: PODIUM_H, tag: 'link-bridge' },
  ],
  surfaces: [
    { id: 'podium-deck', ring: offsetRing(PODIUM, -1.5), y: PODIUM_H, material: 'concrete' },
    { id: 'marina-bay-roof', ring: offsetRing(outline(MB, 30, 60, 226, 3), -1.5), y: MB_CROWN + 1, material: 'concrete' },
    { id: 'central-park-roof', ring: offsetRing(cpRoof, -2), y: CP_CROWN, material: 'concrete' },
  ],
  paths: [
    { id: 'podium-passage', kind: 'shortcut', points: [ext(-0.15), ext(0.5), ext(1.08)], width: 7, clearance: 5.5,
      note: 'Drop-off passage under the podium along OSM w737227475, from the court between the towers out to Marina View Link.' },
    { id: 'under-link', kind: 'shortcut', points: [[-14, 0, -23], [2, 0, -15], [16, 0, -8], [18, 0, 0], ext(-0.15)], width: 6, clearance: 10, bidirectional: true,
      note: 'Between Marina Bay Tower and the podium, under the link bridge.' },
    { id: 'deck-run', kind: 'launch', points: [[-45, PODIUM_H, 24], [-30, PODIUM_H, -8], [-24, PODIUM_H + 1, -20]], width: 8, clearance: 12,
      note: 'Across the podium tennis deck toward Marina View Link.' },
    { id: 'marina-bay-launch', kind: 'launch', points: [p3(place(MB, 56, -0.2, 220), MB_CROWN + 1), p3(place(MB, 36, -0.2, 220), MB_CROWN + 1), [A(30)[0] - MB.n[0] * 30, MB_CROWN + 2, A(30)[1] - MB.n[1] * 30]], width: 6, clearance: 15,
      note: 'Marina Bay Tower roof, leaving over the low rear parapet.' },
  ],
  anchors: [
    { id: 'the-sail', kind: 'poi', pos: [0, 0, 5], radius: 70 },
    { id: 'marina-bay-lobby', kind: 'entrance', pos: p3(place(MB, 40, -1, 0)), heading: Math.atan2(MB.n[0], MB.n[1]) },
    { id: 'central-park-lobby', kind: 'entrance', pos: p3(place(CP, 8, -1, 0)), heading: Math.atan2(CP.n[0], CP.n[1]) },
    { id: 'shops', kind: 'crowd', pos: [-30, 0, 50], radius: 10, amount: 12 },
    { id: 'deck', kind: 'crowd', pos: [COURTS[0][0][0] + 8, PODIUM_H, 30], radius: 6, amount: 6 },
    { id: 'pool-deck', kind: 'viewpoint', pos: [-4, PODIUM_H + 1.7, 0], heading: -2.2 },
    { id: 'crown-view', kind: 'viewpoint', pos: p3(A(40), MB_CROWN + 3), heading: -0.5 },
    { id: 'shop-glow', kind: 'light', light: 'shop', pos: [-30, 3, 47], color: 0xffc888, amount: 1 },
    { id: 'lobby-glow', kind: 'light', light: 'interior', pos: [A(45)[0] - MB.n[0] * 12, 4, A(45)[1] - MB.n[1] * 12], color: 0xffd09a, amount: 1 },
    { id: 'crown-glow', kind: 'light', light: 'neon', pos: [A(10)[0], 232, A(10)[1]], color: 0xd8e4ff, amount: 1 },
  ],
  shelters: [{ ring: ribbonRing([PASS_A, PASS_B], 8), top: PASSAGE_H }],
  views: {
    main: { pos: [330, 150, 60], target: [-15, 125, 215], fov: 50 },
    north: { pos: [200, 60, -300], target: [-10, 130, 195], fov: 40 },
  },
  sources: [
    { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
    { title: 'Wikipedia: The Sail @ Marina Bay', url: 'https://en.wikipedia.org/wiki/The_Sail_@_Marina_Bay' },
    { title: 'CTBUH Skyscraper Center', url: 'https://www.skyscrapercenter.com/building/wd/921' },
  ],
  approximations: [
    'Bow of the leading edges, crown slopes and balcony bay positions are estimated from photographs.',
    'The rear faces and podium elevations are simplified; the podium passage is widened to 8 m.',
  ],
});
