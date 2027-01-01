// Podium share of the landmark metadata. meta.ts appends each list.
import { offsetRing, type Anchor, type Collider, type DeckSurface, type Exclusion, type InteriorVolume, type LandmarkMeta, type LandmarkPath, type ShowFixture, type Vec2, type Vec3 } from '../_kit/meta';
import { arcRing, P2d, W } from './layout';
import { ARCH, BASE, DOME_C, DOME_R, DOOR_PLUGS, doorAt, DROP, DROP_COLS, ENTRANCES, HALLS, LINK_COLS, LINK_HW, LINK_LEN, LINK_ROOF, LINK_T0, LINK_T1, LINK_Y, linkAt, linkStrip, LOWER, LOWER_Y, PLANT_BODY, PLANT_H, shopShell, TERR, terrPt, terrRing, WATERFRONT } from './podium-plan';
import { BAYS, bayAt } from './podium-front';
import * as S from './site';

export interface PodiumMeta {
  replaces: string[]; exclusion: Exclusion[]; colliders: Collider[]; surfaces: DeckSurface[]; paths: LandmarkPath[];
  anchors: Anchor[]; interiors: InteriorVolume[]; shelters: NonNullable<LandmarkMeta['shelters']>[number][]; show: ShowFixture[]; approximations: string[];
}

const faceOut = (o: Vec2) => Math.atan2(-o[0], -o[1]);
const at = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
const plaza: Vec2 = W(580, -140);
const drop = arcRing(DROP.s0, DROP.s1, DROP.d0, DROP.d1, 1);
const bay = ENTRANCES[2];
const colliders: Collider[] = [];
for (const h of HALLS) {
  colliders.push({ shape: 'prism', ring: h.ring, y0: -3, y1: h.top, tag: 'podium' });
  const mid = Math.floor(h.ribs.length / 2);
  for (const [i, j] of [[0, mid], [mid, h.ribs.length - 1]])
    colliders.push({ shape: 'prism', ring: [h.ribs[i][0], h.ribs[i][1], h.ribs[j][1], h.ribs[j][0]], y0: BASE, y1: h.h[Math.floor((i + j) / 2)] - 4, tag: 'podium-roof' });
}
colliders.push({ shape: 'prism', ring: shopShell(), y0: LOWER_Y - 1, y1: 14, tag: 'shoppes', gate: 'the-shoppes' });
for (const ring of DOOR_PLUGS) colliders.push({ shape: 'prism', ring, y0: -3, y1: 14, tag: 'shoppes-door', gate: 'the-shoppes' });
colliders.push({ shape: 'prism', ring: PLANT_BODY, y0: -3, y1: PLANT_H, tag: 'plant' });
for (const [s, d] of DROP_COLS) { const [x, z] = P2d(s, d); colliders.push({ shape: 'cylinder', x, z, r: 0.5, y0: -1, y1: DROP.y, tag: 'drop-off-column' }); }
colliders.push({ shape: 'prism', ring: drop, y0: DROP.y, y1: DROP.y + 2.1, tag: 'drop-off-canopy' });
colliders.push({ shape: 'prism', ring: S.CRYSTAL, y0: -6, y1: 14, tag: 'crystal-pavilion' });
colliders.push({ shape: 'cylinder', x: DOME_C[0], z: DOME_C[1], r: DOME_R, y0: -6, y1: DOME_R - 2, tag: 'dome' });
colliders.push({ shape: 'prism', ring: linkStrip(LINK_T0, LINK_T1, -LINK_HW, LINK_HW), y0: LINK_Y - 1.5, y1: LINK_ROOF, tag: 'link-bridge' });
for (const [x, z] of LINK_COLS) colliders.push({ shape: 'cylinder', x, z, r: 0.9, y0: -1, y1: LINK_Y - 1.5, tag: 'link-column' });

const terraces: DeckSurface[] = Array.from({ length: TERR.n }, (_, k) => ({ id: `plaza-step-${k}`, ring: terrRing(k, k + 1, 6), y: 0.2 + (k + 1) * TERR.rise, material: 'wood', thickness: 3 }));
const light = (id: string, kind: Anchor['light'], p: Vec2, y: number, color = 0xffc27a): Anchor => ({ id, kind: 'light', light: kind, pos: at(p, y), color });

const entry = (h: number, i: number) => bayAt(BAYS[h][i], BAYS[h][i].ex, -5);

export const podiumMeta: PodiumMeta = {
  replaces: [],
  exclusion: [
    { ring: offsetRing(S.PODIUM, 1.5) },
    // Only 'cutWater' opens the water surface under a landmark mask.
    { ring: LOWER, layers: ['ground', 'cutWater'] },
    { ring: offsetRing(S.PLANT, 1.5) }, { ring: drop, layers: ['buildings', 'vegetation'] },
    { ring: offsetRing(S.CRYSTAL_PIER, 1) }, { ring: S.PLAZA },
    { ring: offsetRing([W(495, -51), W(523, -51), W(523, -23), W(495, -23)], 2) },
  ],
  colliders,
  surfaces: [
    { id: 'link-bridge', ring: linkStrip(0, LINK_LEN, -2.5, 2.5), y: LINK_Y, material: 'tile' },
    ...terraces,
  ],
  paths: [
    { id: 'waterfront', kind: 'shortcut', points: WATERFRONT.map((p) => at(p, 0)), width: 8, clearance: 6, bidirectional: true, note: 'Waterfront promenade past The Shoppes and the Event Plaza.' },
    { id: 'link-bridge', kind: 'walk', points: [at(linkAt(0, 0), LINK_Y), at(linkAt(LINK_LEN, 0), LINK_Y)], width: 4, clearance: 3.5, bidirectional: true },
  ],
  anchors: [
    ...ENTRANCES.map((e): Anchor => ({ id: e.id, kind: 'entrance', pos: at(doorAt(e, 0, 3), 0), heading: faceOut(e.out), note: e.live ? 'Entrance to the-shoppes interior.' : 'North entrance to The Shoppes.' })),
    { id: 'hotel-bridge', kind: 'entrance', pos: at(linkAt(LINK_LEN - 6.5, 0), LINK_Y), heading: faceOut([-0.92, -0.4]) },
    { id: 'event-plaza', kind: 'crowd', pos: at(plaza, 0.2), heading: faceOut([-0.8, -0.5]), radius: 30, amount: 80 },
    { id: 'event-plaza-poi', kind: 'poi', pos: at(plaza, 0.2) },
    { id: 'event-plaza-steps', kind: 'crowd', pos: at(terrPt(TERR.r0 + 4 * TERR.dr, 0), 0.2 + 5 * TERR.rise), heading: faceOut([-Math.cos(TERR.a), -Math.sin(TERR.a)]), radius: 14, amount: 40 },
    ...ENTRANCES.map((e) => light(`${e.id}-light`, 'shop', doorAt(e, 0, 4), 6)),
    light('link-light', 'arcade', linkAt(LINK_LEN / 2, 0), LINK_Y - 2.5, 0xffd8b0),
    light('casino-entry-light', 'arcade', entry(1, 10), 5),
    light('theatre-entry-light', 'arcade', entry(2, 4), 5),
  ],
  interiors: [
    { id: 'the-shoppes', ring: S.SHOPPES, floorY: 0, topY: 13, entrances: ENTRANCES.map((e) => e.id), note: 'Retail mall along the waterfront and through the two view corridors. The level below is the-shoppes-lower.' },
    // Kept apart so that the-shoppes keeps floorY at street level, where the built galleria stands.
    { id: 'the-shoppes-lower', ring: LOWER, floorY: LOWER_Y, topY: 0, entrances: ['shoppes-main', 'shoppes-bayfront'], note: 'Below-ground level under the southern galleria of the-shoppes, for the canal level. It opens straight into that volume. Hide contents:the-shoppes-lower to remove the plinth slab over it; the ground is cut away beneath.' },
  ],
  shelters: [{ ring: S.PODIUM, top: 15 }, { ring: [doorAt(bay, bay.x0, 0), ARCH[0], ARCH[1], doorAt(bay, bay.x1, 0)], top: 16 }, { ring: drop, top: DROP.y }],
  show: [],
  approximations: [
    'Podium wave roofs, canopies and view corridors are regularised from OSM roof parts; the podium is trimmed a few metres to clear the race corridor.',
    'The Bayfront frontage bays, the Event Plaza terraces and the plant house with its drop-off canopy are simplified from photographs.',
  ],
};
