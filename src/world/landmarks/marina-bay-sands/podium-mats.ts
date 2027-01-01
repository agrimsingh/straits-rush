import { surface, type BakeSurface, type Glow, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';
import { IN } from './podium-interior';
import { K, uber } from './podium-shader';

// Night scheme after the June 2026 view from across the bay: deep blue roofs over a warm podium.
const BLUE = 0x1430ff, WARM = 0xffb070, COOL = 0xc8d4ff;

/** Builds the podium palette. LOD2 uses plain kit surfaces so it adds no draw call. */
function palette(far: boolean) {
  const std = (s: SurfaceSpec) => surface(far ? s : { ...s, uber });
  const cu = (kind: number, s: SurfaceSpec, alt: SurfaceSpec) => far ? surface(alt)
    : surface({ roughness: 0.5, metalness: 0, cell: [1, 1], fill: [0, 0], grime: 0, seed: 3, ...s, pattern: 'plain', shift: kind, uber });
  const glow = (color: number, intensity: number, o: Glow = {}): Glow => ({ mode: 'emit', color, intensity, floor: 0.1, ...o });
  const farGlow = (color: number, intensity: number): Glow => ({ mode: 'flood', color, intensity, reach: 1e4 });

  /** Cladding lit from a fixture line at v = base. */
  const lit = (color: number, light: number, k: number, o: { cell?: [number, number]; base?: number; reach?: number; floor?: number; spacing?: number; rough?: number; metal?: number; grime?: number; scan?: ScanId; bake?: BakeSurface | false } = {}) =>
    cu(K.lit, { color, ...(o.scan ? { scan: o.scan } : {}), ...(o.bake !== undefined ? { bake: o.bake } : {}), roughness: o.rough ?? 0.55, metalness: o.metal ?? 0, cell: o.cell ?? [0, 1], fill: [o.spacing ?? 0, 1], grime: o.grime ?? 0.25, relief: o.cell ? 0 : 1,
      glow: glow(light, k, { base: o.base ?? 0, reach: o.reach ?? 8, floor: o.floor ?? 0.15 }) },
    { color, glow: farGlow(light, k * 0.35) });
  const room = (color: number, size: [number, number], pane: [number, number], o: { depth?: number; lit?: number; c1?: number; c2?: number; k?: number; vary?: number; slab?: number; frame?: number; reflect?: number; seed?: number; day?: number }) =>
    cu(K.crystal, { color, color2: o.frame ?? 0x4a4e52, cell: size, fill: pane, relief: o.depth ?? 8, reflect: o.reflect ?? 0.55, seed: o.seed ?? 5,
      glow: glow(o.c1 ?? 0xffa050, o.k ?? 1, { color2: o.c2 ?? 0xffe0c0, lit: o.lit ?? 0.6, cluster: o.vary ?? 0.7, speed: o.slab ?? 0, day: o.day ?? 0.12 }) },
    { color, color2: o.frame ?? 0x6a6e72, pattern: 'curtain', coated: true, cell: [3, size[1]], panes: 3, glow: { mode: 'windows', lit: Math.min(0.8, o.lit ?? 0.6), color: o.c1 ?? 0xffb070, intensity: (o.k ?? 1) * 0.8 } });
  const roof = (color: number, k: number, reach: number, floor: number, spacing: number) =>
    cu(K.roof, { color, roughness: 0.6, metalness: 0.15, fill: [spacing, 0], glow: glow(BLUE, k, { reach, floor }) }, { color, glow: { mode: 'flood', color: BLUE, intensity: k * 0.9, base: 0, reach: reach * 0.8, floor: 0.04 } });
  const truss = (w: number, h: number, k: number, floor: number, light = BLUE) =>
    cu(K.truss, { color: 0x3a4450, color2: 0xc4c6c6, cell: [w, h], glow: glow(light, k, { floor }) }, { color: 0x5a6070, glow: { mode: 'emit', color: light, intensity: k * 0.3 } });
  const soffit = (color: number, pitch: [number, number], k: number, slat = 0, floor = 0.3, lamps = 1) =>
    cu(K.soffit, { color, roughness: 0.6, cell: pitch, fill: [slat, lamps], glow: glow(WARM, k, { floor }) }, { color, glow: farGlow(WARM, k * 0.6) });
  const screen = (color: number, behind: number, bay: [number, number], pitch: number, light: number, k: number) =>
    cu(K.screen, { color, color2: behind, cell: bay, fill: [pitch, 1], metalness: 0.2, roughness: 0.6, glow: glow(light, k, { base: 0, reach: 6, floor: 0.2 }) },
      { color, glow: { mode: 'emit', color: light, intensity: k * 0.3 } });
  const pave = (color: number, cell: [number, number], k: number, o: { spill?: boolean; reach?: number; floor?: number; vary?: number; rough?: number } = {}) =>
    cu(K.pave, { color, cell, fill: [o.spill ? 1 : 0, 1], variation: o.vary ?? 0.15, roughness: o.rough ?? 0.6, glow: glow(WARM, k, { reach: o.reach ?? 5, floor: o.floor ?? 0.1 }) }, { color });
  const portal = (hw: number, hs: number, k: number, depth = 60) =>
    cu(K.portal, { color: 0x56646c, color2: 0x3c4044, cell: [hw, hs], fill: [3, 1.5], relief: depth, reflect: 0.5, glow: glow(0xffb468, k, { day: 0.15 }) },
      { color: 0x56646c, pattern: 'curtain', coated: true, cell: [3, 3], glow: { mode: 'emit', color: 0xffc890, intensity: k * 0.4 } });

  return {
    // structure
    white: lit(0xc4c3be, COOL, 0.25, { cell: [3, 1.5], reach: 10, floor: 0.2 }),
    pier: lit(0xcccbc6, 0xffd8b0, 0.45, { cell: [3, 3], base: 0.3, reach: 8, floor: 0.12 }),
    beam: lit(0xcccbc6, COOL, 0.4, { cell: [4.5, 1.6], base: 18, reach: 2.5, floor: 0.3, spacing: 9 }),
    steel: lit(0xc4c6c6, 0xffd0a0, 0.35, { rough: 0.4, metal: 0.2, base: 20, floor: 0.15, reach: 6, grime: 0.1 }),
    steelWarm: lit(0xc8c4bc, WARM, 0.5, { rough: 0.45, base: 16, floor: 0.25, reach: 6, grime: 0.1 }),
    mast: lit(0xc0c0be, 0xffd8b0, 0.5, { rough: 0.45, base: 21, reach: 5, floor: 0.08 }),
    lip: lit(0xc6c8c8, WARM, 0.25, { rough: 0.4, metal: 0.3, floor: 0.4 }),
    eave: lit(0x7a7e82, 0xe8e4e0, 0.18, { rough: 0.4, metal: 0.3, floor: 0.4 }),
    dark: lit(0x3a3d41, WARM, 0.3, { rough: 0.45, metal: 0.5, floor: 0.4 }),
    metal: lit(0x7c8084, COOL, 0.2, { rough: 0.4, metal: 0.6, floor: 0.4 }),
    stone: lit(0xa89f90, WARM, 0.4, { cell: [1.5, 0.75], rough: 0.7, reach: 5 }),
    concrete: lit(0x8e8c86, WARM, 0.15, { rough: 0.85, grime: 0.5, reach: 4 }),
    wall: lit(0xb4b2ac, WARM, 0.3, { cell: [3, 1.5], reach: 8, floor: 0.15, spacing: 12 }),
    clad: cu(K.clad, { relief: 0, color: 0xc2c2be, color2: 0x3c4850, cell: [3, 1.4], fill: [14, 1], grime: 0.25, roughness: 0.5, glow: glow(0xffc890, 0.25, { base: 7, reach: 5, floor: 0.12 }) },
      { color: 0xc2c2be, glow: farGlow(COOL, 0.1) }),
    gable: lit(0xc4c4c0, 0xffc890, 0.22, { cell: [3, 1.5], base: 21, reach: 4, floor: 0.06, spacing: 14 }),
    // roofs
    roof: roof(0xbcbdb9, 4.2, 14, 0.02, 6),
    apron: roof(0xb6b7b4, 4.0, 20, 0.02, 9),
    truss: truss(6, 6, 2.2, 0.2),
    trussLow: truss(8, 4, 1.5, 0.25),
    canopy: std({ color: 0xb0b3b4, pattern: 'panels', cell: [3, 7.5], roughness: 0.6, metalness: 0.2, variation: 0.3, glow: farGlow(0xc8cce8, 0.04) }),
    deck: std({ color: 0x77756f, pattern: 'concrete', cell: [4, 4] }),
    // glazing
    shop: cu(K.shop, { color: 0x3e484e, color2: 0x2e3033, cell: [7.5, 4.7], reflect: 0.45, seed: 11, glow: glow(0xffffff, 1.0, { lit: 0.75, day: 0.16 }) },
      { color: 0x4c585e, pattern: 'curtain', coated: true, cell: [2.5, 5], panes: 4, glow: { mode: 'windows', lit: 0.6, color: 0xffb070, intensity: 0.9 } }),
    portalMain: portal(12.5, 17, 0.9),
    portalNorth: portal(9, 15, 0.85, 45),
    portalBay: portal(19.2, 19, 0.85, 50),
    portalEnd: portal(11, 14, 0.8, 50),
    foyer: room(0x4a5860, [11, 6.5], [2.2, 3.25], { depth: 12, lit: 0.55, k: 0.7, slab: 0.4, frame: 0x6e7276 }),
    bridge: room(0x7e9294, [12, 4], [2, 4], { depth: 6.5, lit: 1, c1: 0xffc088, c2: 0xf0e4d4, k: 0.5, reflect: 0.5, frame: 0xb8bcbc }),
    // Double skin of the Crystal Pavilion.
    crystalFrit: cu(K.frit, { color: 0x8098b4, color2: 0x3a4048, cell: [1.4, 1.1], fill: [0.025, 0.4], roughness: 0.1, reflect: 0.75, params: [0.6], glow: glow(0xe4ecf0, 0.2, { day: 0.04 }) },
      { color: 0x8098b4, pattern: 'curtain', coated: true, cell: [2.8, 4.4], panes: 3, glow: { mode: 'windows', lit: 0.8, color: 0xf0ece0, intensity: 0.35 } }),
    shell: cu(K.atrium, { color: 0x5c7478, color2: 0x5e6466, cell: [7.5, 12.5], reflect: 0.6, seed: 4, glow: glow(0xffffff, 1.0, { day: 0.1 }) },
      { color: 0x5a6870, pattern: 'curtain', coated: true, cell: [2.5, 6], panes: 6, glow: { mode: 'windows', lit: 0.6, color: 0xffd8b0, intensity: 0.7 } }),
    // Pale matte granite. params: matte finish, distance over which it fades into the surrounding paving.
    graniteWalk: cu(K.pave, { color: 0xa4a29c, cell: [1.2, 0.6], fill: [1, 1], variation: 0.08, roughness: 0.66, params: [1, 9], glow: glow(0xffe8d4, 0.16, { reach: 3, floor: 0.01 }) }, { color: 0xa4a29c }),
    eaveSoffit: cu(K.soffit, { color: 0x9a9c9e, roughness: 0.5, cell: [3.75, 2.4], fill: [0, 1], glow: glow(0xffe8d4, 0.22, { floor: 0.05 }) }, { color: 0xa8a8a6 }),
    meshPost: lit(0x9a9c9c, WARM, 0.15, { rough: 0.55, metal: 0.3, floor: 0.4 }),
    crystalBase: lit(0x6e7478, 0xd8e0f0, 0.12, { cell: [3, 1.5], rough: 0.4, metal: 0.4, base: -2, reach: 3 }),
    dome: cu(K.dome, { color: 0x4a5662 }, { color: 0x3c444c, glow: { mode: 'emit', color: 0xffd8b0, intensity: 0.05 } }),
    vault: cu(K.vault, { color: 0x6a7884, color2: 0xc4c4c0, cell: [3, 3], fill: [0, 0], reflect: 0.6, glow: glow(0xffb468, 0.8, { day: 0.08 }) },
      { color: 0x8794a0, glow: { mode: 'emit', color: 0xffc890, intensity: 0.35 } }),
    vaultUnder: cu(K.vault, { color: 0x6e6a64, color2: 0xc8c4bc, cell: [3, 3], fill: [1, 0], glow: glow(0xffb060, 0.45) }, { color: 0x8a847a }),
    // screens and soffits
    plant: screen(0x9a9c9c, 0x242628, [4.5, 2.25], 0.12, 0xffd8b0, 0.12),
    plantEnd: lit(0x55585b, 0xffe0c0, 0.4, { cell: [1.5, 3], rough: 0.6, metal: 0.2, grime: 0.6, base: 0, reach: 6, floor: 0.15, spacing: 7.5 }),
    plantCore: lit(0x26282b, WARM, 0.5, { rough: 0.8, base: 14, reach: 3, floor: 0.2, spacing: 15 }),
    // lmU0.x holds back the response to nearby floodlights after dusk.
    fascia: cu(K.lit, { color: 0xb4b5b4, cell: [3, 2], fill: [0, 1], grime: 0.25, relief: 1, roughness: 0.5, metalness: 0.1, params: [0.45], glow: glow(0xe8d8c8, 0.12, { base: 0, reach: 5, floor: 0.1 }) },
      { color: 0xb4b5b4, glow: farGlow(0xe8d8c8, 0.04) }),
    soffit: soffit(0xb8b4ac, [3, 2.5], 0.5),
    soffitDim: soffit(0xa8a8a4, [5, 4], 0.35, 0, 0.25),
    slats: cu(K.soffit, { color: 0xbcbcb8, roughness: 0.6, cell: [7.5, 5], fill: [0.6, 0.4], glow: glow(0xffc890, 0.6, { floor: 0.12 }) }, { color: 0xbcbcb8, glow: farGlow(0xffc890, 0.25) }),
    rib: lit(0xc8c8c6, 0xffc890, 0.4, { rough: 0.5, base: 15, floor: 0.2, reach: 4, grime: 0.1 }),
    board: cu(K.board, { color: 0x808080 }, { color: 0x606870 }),
    // ground and planting
    spill: pave(0x8a867e, [1.2, 0.6], 0.9, { spill: true, reach: 4, rough: 0.45 }),
    pave: pave(0x8e8a82, [1.2, 0.6], 0.6),
    timber: pave(0x7e6650, [3, 0.2], 0.6, { vary: 0.35, rough: 0.7, floor: 0.15 }),
    riser: lit(0x8a8074, WARM, 0.25, { cell: [2, 0.5], rough: 0.7, reach: 3, floor: 0.2 }),
    lawn: std({ color: 0x46592c, pattern: 'foliage', cell: [0.6, 0.6] }),
    led: std({ color: 0x403830, glow: { mode: 'emit', color: 0xffd0a0, intensity: 2.2 } }),
    ledCool: std({ color: 0x383a40, glow: { mode: 'emit', color: 0xe0e6ff, intensity: 1.8 } }),
    artFar: std({ color: 0x1c2468, glow: { mode: 'emit', color: 0x3048ff, intensity: 0.7 } }),
    ledBlue: std({ color: 0x202440, glow: { mode: 'emit', color: BLUE, intensity: 1.2 } }),
  } satisfies Record<string, Surface>;
}

export type Mats = ReturnType<typeof palette>;
let near: Mats | undefined, far: Mats | undefined;
export const mats = (lod: number): Mats => (lod === 2 ? (far ??= palette(true)) : (near ??= palette(false)));

/** Surfaces of the baked Bayfront frontage. Only used at LOD0 and LOD1. */
function frontPalette() {
  const cu = (kind: number, s: SurfaceSpec) => surface({ roughness: 0.5, metalness: 0, cell: [1, 1], fill: [0, 0], grime: 0, seed: 3, ...s, pattern: 'plain', shift: kind, uber });
  const glow = (color: number, intensity: number, o: Glow = {}): Glow => ({ mode: 'emit', color, intensity, floor: 0.1, ...o });
  const none = { color: 0, intensity: 0 };
  const clad = (color: number, k: number, scan: ScanId, o: { cell?: [number, number]; rough?: number; metal?: number; base?: number; reach?: number; floor?: number; keep?: number; density?: number; strength?: number; macro?: number; grime?: number } = {}) =>
    cu(K.lit, { color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0, cell: o.cell ?? [0, 1], fill: [0, 1], grime: o.grime ?? 0.35, relief: 1, scan, scanStrength: o.strength ?? (scan === 'render' ? 0.6 : 0.8), scanMacro: o.macro ?? 0.5,
      glow: glow(0xffc890, k * 0.6, { base: o.base ?? 0.3, reach: o.reach ?? 8, floor: (o.floor ?? 0.2) * 0.6 }),
      bake: { keep: (o.keep ?? 0.35) * 0.7, density: o.density ?? 1, emit: none } });
  /** Unbaked trim lit by the rooms behind it. */
  const trim = (color: number, k: number, rough = 0.4, metal = 0.5) =>
    cu(K.lit, { color, roughness: rough, metalness: metal, cell: [0, 1], relief: 1, glow: glow(0xffc890, k, { floor: 1, reach: 10 }), bake: false });
  const inside = (fin: number, color: number, o: { h?: number; k?: number; t0?: number; tv?: number; day?: number; cell?: [number, number]; rough?: number } = {}) =>
    cu(K.inside, { color, roughness: o.rough ?? 0.7, cell: [o.cell?.[0] ?? 1, o.h ?? 5], fill: [o.cell?.[1] ?? 1, 0], wet: 0,
      glow: glow(0xffffff, o.k ?? 1), params: [fin, o.day ?? 1, o.tv ?? 0.35, o.t0 ?? 0.2], bake: false });
  const lamp = (color: number, k: number, day = 1) => cu(K.lamp, { color: 0x8a8478, glow: glow(color, k), params: [0, day], bake: false });
  const pane = (size: [number, number], storey: number, o: { lit?: number; k?: number; depth?: number; mun?: number; t0?: number; color?: number } = {}) =>
    cu(K.pane, { color: o.color ?? 0x56646c, color2: 0x8a8e90, cell: size, relief: o.depth ?? 10, reflect: 0.6, glow: glow(0xffffff, o.k ?? 1, { lit: o.lit ?? 0.7, day: 0.14 }),
      params: [storey, o.mun ?? 0, 0.4, o.t0 ?? 0.25], bake: false });
  const soffit = (color: number, pitch: [number, number], k: number, slat = 0) =>
    cu(K.soffit, { color, roughness: 0.6, cell: pitch, fill: [slat, 1], scan: 'metal-painted', scanStrength: 0.4, scanMacro: 0.4, glow: glow(WARM, k * 0.8, { floor: 0.15 }), bake: { keep: 0.55, light: 0.6, density: 0.6, emit: none } });
  const art = (part: number, color: number, k: number, day: number, o: SurfaceSpec = {}) =>
    cu(K.artwall, { color, ...o, glow: glow(0x0c1cff, k, { color2: 0x98acff }), params: [part, day], bake: false });
  return {
    frame: clad(0xcac9c4, 0.4, 'metal-painted', { cell: [3, 3], reach: 9, floor: 0.15, keep: 0.3, strength: 0.3, macro: 0.2, rough: 0.55 }),
    head: clad(0xcac9c4, 0.3, 'metal-painted', { strength: 0.3, macro: 0.2, cell: [4.5, 1.7], base: 18, reach: 4, floor: 0.3, keep: 0.4, density: 0.7 }),
    pale: clad(0xd0d2d2, 0.25, 'metal-painted', { cell: [1.5, 1.2], base: 6.6, reach: 5, floor: 0.3, strength: 0.3, macro: 0.2 }),
    reveal: clad(0xc2c1bc, 0.35, 'metal-painted', { strength: 0.3, macro: 0.2, cell: [3, 1.5], base: 6, reach: 8, floor: 0.3, keep: 0.4, density: 0.8 }),
    panel: clad(0xb9bcbc, 0.2, 'metal-painted', { cell: [3, 1.5], rough: 0.5, metal: 0.25, base: 6.6, reach: 5, strength: 0.5 }),
    spandrel: clad(0x9da2a4, 0.2, 'metal-painted', { cell: [2, 1], rough: 0.4, metal: 0.35, base: 6.6, floor: 0.4 }),
    darkPanel: clad(0x3a3d40, 0.4, 'metal-painted', { cell: [2, 1.2], rough: 0.45, metal: 0.4, floor: 0.5 }),
    wood: clad(0x74604c, 0.5, 'timber', { rough: 0.6, floor: 0.6, keep: 0.5 }),
    stone: clad(0xa89f90, 0.45, 'cast-stone', { cell: [1.5, 0.75], rough: 0.7, floor: 0.4, keep: 0.5 }),
    granite: clad(0x5c5a57, 0.4, 'granite', { rough: 0.5, floor: 0.5, keep: 0.5 }),
    concrete: clad(0x9a978f, 0.25, 'concrete', { rough: 0.85, grime: 0.4, density: 0.7, strength: 0.5 }),
    deckEdge: clad(0xc8c7c2, 0.2, 'concrete', { cell: [6, 1.2], rough: 0.7, floor: 0.5, strength: 0.7 }),
    soffit: soffit(0xb4b0a8, [4, 3.5], 0.28),
    canopy: soffit(0xb4b0a8, [3.5, 3], 0.38),
    slats: soffit(0x9a846c, [2.5, 2], 0.6, 0.3),
    floor: cu(K.pave, { color: 0x9a968e, cell: [1.2, 0.6], fill: [1, 1], variation: 0.15, roughness: 0.62, scan: 'granite', scanStrength: 0.6, scanMacro: 0.6, glow: glow(WARM, 0.5, { reach: 3.5, floor: 0.06 }), bake: { keep: 0.35, light: 0.8, density: 0.8, emit: none } }),
    lawn: surface({ color: 0x3e4a2a, pattern: 'foliage', cell: [0.6, 0.6], uber, bake: false }),
    mullion: trim(0x9a9fa2, 0.12, 0.48, 0.4),
    mullionPale: trim(0xc8cccc, 0.1, 0.5, 0.2),
    mullionDark: trim(0x2e3134, 0.35),
    stainless: cu(K.lit, { color: 0x9a9ea2, roughness: 0.4, metalness: 0.5, cell: [0, 1], relief: 1, glow: glow(0xf0ece8, 0.04, { floor: 1, reach: 10 }), bake: false }),
    shopPier: cu(K.lit, { color: 0xb8bab8, roughness: 0.5, metalness: 0.2, cell: [0, 1], relief: 1, glow: glow(0xf0ece8, 0.05, { floor: 1, reach: 10 }), bake: false }),
    brass: trim(0x6e6252, 0.2, 0.45, 0.5),
    lightbox: art(0, 0x10165a, 0.95, 0.06, { cell: [0.9, 5.04] }),
    artPanel: art(1, 0x98a0a8, 0.45, 0.01, { cell: [1.3, 3.5], roughness: 0.3, metalness: 0.6 }),
    finGlass: art(2, 0x7c8aa0, 0.45, 0.01, { roughness: 0.12, metalness: 0.6 }),
    fin: art(3, 0xa8acb0, 0.3, 0, { roughness: 0.3, metalness: 0.75 }),
    artTrim: cu(K.lit, { color: 0x6a7078, roughness: 0.4, metalness: 0.5, cell: [0, 1], relief: 1, glow: glow(0x6070ff, 0.12, { floor: 1, reach: 10 }), bake: false }),
    tee: trim(0x8c9296, 0.1, 0.45, 0.4),
    louvre: trim(0x8a8a88, 0.12, 0.6, 0.15),
    void: trim(0x1c1e20, 0.1, 0.9, 0),
    strut: trim(0xc4c5c4, 0.08, 0.5, 0.15),
    glass: surface({ color: 0x8f9ea4, roughness: 0.07, metalness: 0.6, opacity: 0.14, variation: 0 }),
    glassUp: surface({ color: 0x7f8e96, roughness: 0.07, metalness: 0.8, opacity: 0.34, variation: 0 }),
    glassExpo: surface({ color: 0xa8b6be, roughness: 0.12, metalness: 0.7, opacity: 0.62, variation: 0 }),
    paneExpo: pane([12, 12], 5.6, { lit: 0.5, k: 0.6, mun: 1.2, t0: 0.6, color: 0x9aa8b0 }),
    pane: pane([12, 12], 5.6, { lit: 0.5, k: 0.85 }),
    paneFar: pane([12, 12], 5.6, { mun: -1, lit: 0.5, k: 0.85 }),
    lowFar: pane([12, 5], 5, { lit: 0.85, k: 1.0, depth: 7, mun: 2.4 }),
    openFar: pane([12, 5], 5, { lit: 0.9, k: 0.9, depth: 10, mun: -1, color: 0x2c343a }),
    deckFar: pane([16, 3.4], 3.4, { lit: 0.75, k: 0.6, depth: 9, t0: 0.5, color: 0x30343a }),
    // rooms
    ceil: inside(IN.ceiling, 0xb8b0a4, { k: 0.8 }),
    ceilDark: inside(IN.ceiling, 0x4a4038, { k: 0.9, t0: 0.05, tv: 0.2 }),
    ceilStrip: inside(IN.strips, 0xc8c4bc, { k: 0.8, t0: 0.45 }),
    ceilDeck: inside(IN.deck, 0x8a8884, { k: 0.7, t0: 0.45, tv: 0.45, day: 0.6 }),
    floorWood: inside(IN.floor, 0x7a5c42, { cell: [2.4, 0.3], k: 0.8 }),
    floorPale: inside(IN.floor, 0xb0a898, { cell: [1.2, 1.2], k: 0.7, t0: 0.4 }),
    floorDeck: inside(IN.floor, 0x6a6864, { cell: [5, 5], k: 0.6, t0: 0.5, day: 0.6 }),
    wallSlats: inside(IN.slats, 0x8c7058, { k: 1.1, t0: 0.25, tv: 0.25 }),
    wallShelf: inside(IN.shelves, 0xc0b4a4, { k: 0.8, t0: 0.35 }),
    wallBright: inside(IN.shelves, 0xd8d6d0, { k: 2.3, t0: 0.65, tv: 0.2 }),
    wallBar: inside(IN.bar, 0x4a3c32, { k: 1.1, t0: 0.05, tv: 0.25 }),
    wallStone: inside(IN.stone, 0xb8ae9c, { t0: 0.3 }),
    wallDark: inside(IN.stone, 0x5a5048, { k: 1.1, t0: 0.1 }),
    wallGallery: inside(IN.gallery, 0xa89c8a, { h: 5.6, k: 0.9, t0: 0.25 }),
    wallUp: inside(IN.stone, 0xa8a094, { h: 5.6, k: 0.8, t0: 0.3 }),
    glassFront: surface({ color: 0x6a7c86, roughness: 0.07, metalness: 0.8, opacity: 0.45, variation: 0 }),
    wallDeck: inside(IN.stone, 0x8a8884, { h: 3, k: 0.7, t0: 0.5, tv: 0.4, day: 0.6 }),
    blind: inside(IN.blind, 0xc8c0b0, { k: 0.6 }),
    obj: inside(IN.plain, 0xffffff, { k: 0.9 }),
    art: inside(IN.art, 0x808080, { k: 1.1 }),
    cloth: inside(IN.fabric, 0xffffff, { k: 0.9, rough: 0.9 }),
    glowWarm: lamp(0xffb870, 2.4),
    glowSoft: lamp(0xffc080, 1.2),
    // Neutral finishes for the promenade restaurants and the quieter boutiques.
    glassSouth: surface({ color: 0x6c787e, roughness: 0.07, metalness: 0.5, opacity: 0.1, variation: 0 }),
    wallCool: inside(IN.stone, 0x55585a, { k: 1.3, t0: 0.85, tv: 0.15 }),
    ceilCool: inside(IN.ceiling, 0x44464a, { k: 1.2, t0: 0.85, tv: 0.15 }),
    floorCool: inside(IN.floor, 0x6a6866, { cell: [1.2, 0.6], k: 1.0, t0: 0.85, tv: 0.15 }),
    objCool: inside(IN.plain, 0xffffff, { k: 1.0, t0: 0.8, tv: 0.2 }),
    wallPale: inside(IN.stone, 0xd4d2cc, { k: 2.0, t0: 0.65, tv: 0.25 }),
    wallMid: inside(IN.stone, 0x8c8882, { k: 1.2, t0: 0.5, tv: 0.3 }),
    // Deeper, darker foyers behind the open ground-floor glazing.
    wallFoyer: inside(IN.stone, 0x6e6a66, { k: 1.2, day: 0.25, t0: 0.45, tv: 0.3 }),
    backFoyer: inside(IN.gallery, 0x8a847c, { k: 1.7, day: 0.3, t0: 0.45 }),
    ceilFoyer: inside(IN.ceiling, 0x6a6660, { k: 1.2, day: 0.3, t0: 0.45 }),
    floorFoyer: inside(IN.floor, 0x8a8680, { cell: [1.2, 1.2], k: 1.1, day: 0.28, t0: 0.5 }),
    wallDine: inside(IN.slats, 0x6e6a66, { k: 1.0, t0: 0.8, tv: 0.2 }),
    ceilDine: inside(IN.ceiling, 0x8c8a86, { k: 1.0, t0: 0.8, tv: 0.2 }),
    glowNeutral: lamp(0xffe6cc, 2.2),
    glowBlue: lamp(0x3040ff, 2.0, 0.2),
  } satisfies Record<string, Surface>;
}
export type FrontMats = ReturnType<typeof frontPalette>;
let front: FrontMats | undefined;
export const frontMats = (): FrontMats => (front ??= frontPalette());
