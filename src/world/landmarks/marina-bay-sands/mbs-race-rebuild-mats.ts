// Surfaces of the rebuilt frontage.
import { surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';
import { RB, RB_KIND } from './mbs-race-rebuild-look';
import { uber } from './podium-shader';

const none = { color: 0, intensity: 0 };
const cu = (sub: number, p: number[], s: SurfaceSpec) => surface({ roughness: 0.5, metalness: 0, cell: [0, 1], fill: [0, 0], grime: 0, seed: 3, variation: 0, bake: false, ...s, params: [sub, ...p], pattern: 'plain', shift: RB_KIND, uber });
const baked = (density = 1): BakeSurface => ({ keep: 1, light: 0.5, density, emit: none });

interface CladO { cell?: [number, number]; stagger?: number; seam?: number; wash?: number; vary?: number; grime?: number; fill?: number; rough?: number; metal?: number; scan?: ScanId; density?: number; bake?: boolean }
const clad = (color: number, o: CladO = {}) => cu(RB.clad, [o.stagger ?? 0, o.seam ?? 0.55, o.wash ?? 1, o.vary ?? 0.1, o.grime ?? 0.6, o.fill ?? 0], {
  color, cell: o.cell ?? [0, 1], roughness: o.rough ?? 0.55, metalness: o.metal ?? 0, scan: o.scan ?? 'metal-painted', scanStrength: 0.4, scanMacro: 0.25,
  bake: o.bake === false ? false : baked(o.density),
});
const trim = (color: number, fill = 0, rough = 0.45, metal = 0.4) => cu(RB.trim, [0, 0, 1, 0, 0, fill], { color, roughness: rough, metalness: metal });
const inside = (sub: number, color = 0xffffff) => cu(sub, [0, 0, 0, 0, 1, 0.1], { color, color2: 0xffffff, roughness: 0.7, wet: 0 });
const pane = (up: number, depth: number, mx: number, my: number, o: { color?: number; tint?: number; refl?: number; day?: number } = {}) =>
  cu(RB.pane, [up, depth, mx, my, o.refl ?? 1, o.day ?? 0.14], { color: o.color ?? 0x56646c, color2: o.tint ?? 0xffffff, reflect: 0.6, roughness: 0.1 });
const lamp = (color: number, day = 0.15) => cu(RB.lamp, [0, day], { color: 0x8a8478, glow: { mode: 'emit', color, intensity: 1 } });
const TEAL = 0xc8f0ec;

function palette() {
  return {
    frame: clad(0xcccbc6, { cell: [3, 1.5], seam: 0.8, vary: 0.14 }),
    head: clad(0xcccbc6, { cell: [4.5, 1.7], density: 0.7 }),
    reveal: clad(0xc4c3be, { cell: [3, 1.5], density: 0.8 }),
    pale: clad(0xd2d2d0, { cell: [1.5, 1.2], vary: 0.12 }),
    course: clad(0xc8c8c4, { cell: [3.0, 1.25], seam: 0.8, vary: 0.14, metal: 0.1, rough: 0.45 }),
    solid: clad(0xd0c8bc, { cell: [2.4, 1.2], stagger: 0.5, scan: 'cast-stone', wash: 1.2 }),
    spandrel: clad(0xa4aaac, { cell: [2.2, 1.1], metal: 0.35, rough: 0.4, vary: 0.2 }),
    dark: clad(0x3c3f43, { cell: [2, 1.2], metal: 0.4, rough: 0.45, fill: 0.3 }),
    stone: clad(0xb0a898, { cell: [1.5, 0.75], scan: 'cast-stone', rough: 0.7 }),
    granite: clad(0x5c5a57, { scan: 'granite', fill: 0.2 }),
    concrete: clad(0x9a978f, { scan: 'concrete', rough: 0.85, density: 0.7 }),
    wood: clad(0x80684e, { scan: 'timber', fill: 0.2 }),
    soffit: cu(RB.soffit, [0, 0, 1], { color: 0xb8b4ac, roughness: 0.6, scan: 'metal-painted', scanStrength: 0.4, scanMacro: 0.3, bake: baked(0.6) }),
    pave: cu(RB.pave, [0, 0, 1], { color: 0x9a968e, roughness: 0.6, scan: 'granite', scanStrength: 0.6, scanMacro: 0.5, bake: baked(0.8) }),
    tiles: cu(RB.tiles, [0, 0, 1], { color: 0xd4d6d6, roughness: 0.45, metalness: 0.15, bake: { inherit: true, emit: none } }),
    tilesFar: cu(RB.tiles, [1, 0, 1], { color: 0xd4d6d6, roughness: 0.45, metalness: 0.15, bake: baked(0.8) }),
    slot: clad(0x6a6e72, { fill: 0.1 }),
    louvre: cu(RB.louvre, [0, 0, 1, 0, 0, 0.15], { color: 0x8a8c8c, roughness: 0.6, metalness: 0.2 }),
    canopy: cu(RB.canopy, [], { color: 0xa8acac, roughness: 0.4 }),
    mullion: trim(0x9a9fa2, 0.05),
    mullionDark: trim(0x303336, 0.3),
    tee: trim(0x3a3e42, 0.1),
    rib: trim(0x8a8c8c, 0.0),
    strut: trim(0xc0c1c0, 0.1, 0.5, 0.15),
    lattice: trim(0xb4b6b6, 0.22, 0.5, 0.15),
    brass: trim(0x8a7658, 0.3, 0.4, 0.5),
    void: trim(0x1c1e20, 0, 0.9, 0),
    artTrim: trim(0x6a7078, 0.1),
    glass: surface({ color: 0x8f9ea4, roughness: 0.07, metalness: 0.6, opacity: 0.08, variation: 0 }),
    glassUp: surface({ color: 0x7f8e96, roughness: 0.07, metalness: 0.8, opacity: 0.16, variation: 0 }),
    // modelled rooms
    wall: inside(RB.wall, 0xb0a898),
    ceil: inside(RB.ceil, 0xc0b8ac),
    floor: inside(RB.floor, 0xb4b0a8),
    obj: inside(RB.obj),
    lamp: lamp(0xffc890),
    lampGold: lamp(0xff9a30),
    lampWhite: lamp(0xfff0e0),
    lampBlue: lamp(0x8090ff, 0.05),
    // glazing with a room behind it
    paneLow: pane(0, 8, 0, 0, { color: 0x3a444a }),
    paneLowFar: pane(0, 8, 2.4, 0, { color: 0x3a444a }),
    paneUp: pane(1, 9, 0, 0, { refl: 1.0 }),
    paneUpFar: pane(1, 9, 0, 1.4, { refl: 1.0 }),
    paneTeal: pane(1, 9, 0, 0, { color: 0x5a7c7c, tint: TEAL, refl: 1.0 }),
    paneTealFar: pane(1, 9, 2.2, 1.4, { color: 0x5a7c7c, tint: TEAL, refl: 1.0 }),
    paneHall: pane(0, 14, 0, 0),
    paneHallFar: pane(0, 14, 2.4, 1.5),
    paneDeck: pane(0, 9, 0, 0, { color: 0x30343a }),
    poster: cu(RB.poster, [0], { color: 0x808080 }),
    sign: cu(RB.poster, [1], { color: 0x202020 }),
    artFace: cu(RB.artUp, [0], { color: 0xa8b0b8, roughness: 0.3, metalness: 0.6 }),
    artFin: cu(RB.artUp, [1], { color: 0x98a4b4, roughness: 0.15, metalness: 0.6 }),
    artBack: cu(RB.artUp, [2], { color: 0x505860, roughness: 0.4, metalness: 0.4 }),
    artLow: cu(RB.artLow, [], { color: 0x10165a }),
    // link bridge
    bridgeGlass: cu(RB.bridgeGlass, [], { color: 0x7e9294, reflect: 0.5 }),
    bridge: cu(RB.bridge, [0], { color: 0xc8c7c2 }),
    bridgeSoffit: cu(RB.bridge, [1], { color: 0xb4b0a8, roughness: 0.6 }),
    bridgeTrim: cu(RB.bridge, [0], { color: 0x8a8e92, metalness: 0.5 }),
    // plant house
    screen: cu(RB.screen, [1], { color: 0x9a9c9c, roughness: 0.6, metalness: 0.2 }),
    screenSide: cu(RB.screen, [0], { color: 0x9a9c9c, roughness: 0.6, metalness: 0.2 }),
    screenTop: cu(RB.screen, [2], { color: 0x9a9c9c, roughness: 0.6, metalness: 0.2 }),
    fascia: cu(RB.plant, [0.08], { color: 0xb4b5b4, cell: [3, 2.2] }),
    band: cu(RB.plant, [0.05, 1], { color: 0xc0c0bc, cell: [3, 2.2] }),
    post: cu(RB.plant, [0.08], { color: 0xa8aaaa, metalness: 0.3 }),
    plantEnd: cu(RB.plant, [0.2], { color: 0x6a6d70, cell: [1.5, 3], metalness: 0.2 }),
    plantDark: cu(RB.plant, [0.2], { color: 0x3a3d41, metalness: 0.4 }),
    plantBase: cu(RB.plant, [0.1], { color: 0x8e8c86, roughness: 0.85 }),
    footSoffit: cu(RB.foot, [0], { color: 0xc8c0b4, roughness: 0.6 }),
    footEdge: cu(RB.foot, [1], { color: 0xb8b6b0, roughness: 0.5 }),
  } satisfies Record<string, Surface>;
}
export type RMats = ReturnType<typeof palette>;
let cache: RMats | undefined;
export const rmats = (): RMats => (cache ??= palette());
