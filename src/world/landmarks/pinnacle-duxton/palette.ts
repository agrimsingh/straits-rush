import { surface, type BakeSurface, type Glow, type ScanId, type SurfaceSpec } from '../_kit/kit';
import { LIT, STRIP_AT, STRIP_EDGE, TOP } from './layout';
import { pdGlass, pdUber, ROLE } from './look';

export const WARM = 0xffc98a;
const NONE = { color: 0, intensity: 0 };
const OFF: BakeSurface = { density: 0, emit: NONE };
const THIN: BakeSurface = { density: 0, opacity: 0, emit: NONE };

type Role = keyof typeof ROLE;
const fx = (role: Role, s: SurfaceSpec, p: number[] = [], g: Glow = {}): ReturnType<typeof surface> =>
  surface({ grime: 0.1, variation: 0.12, roughness: 0.75, seed: 5, ...s, params: [ROLE[role], ...p], glow: { mode: 'emit', color: WARM, intensity: 1, ...g }, uber: pdUber });
const bk = (scan: ScanId | undefined, keep = 0.4, more: BakeSurface = {}, strength = 0.6): SurfaceSpec =>
  ({ ...(scan ? { scan, scanStrength: strength, scanMacro: 0.5 } : {}), bake: { keep, emit: NONE, ...more } });
const solid = (color: number, scan?: ScanId, k = 0.12, s: SurfaceSpec = {}, more: BakeSurface = {}) => fx('wash', { color, ...bk(scan, 0.3, more), ...s }, [0], { intensity: k });
const trim = (color: number, k = 0.1, s: SurfaceSpec = {}) => fx('wash', { color, bake: { inherit: true, keep: 0.3, emit: NONE, opacity: 0.3 }, ...s }, [0], { intensity: k });

// Tones measured from close photographs of the towers.
const WHITE = 0xdcdfe2, GREY = 0xc6c8c9, GLASS = 0x3d5a5a, SPAN = 0x4b5054;
const core = (far: number) => fx('core', { color: 0x3a4048, roughness: 0.85, bake: { density: 0.2, emit: NONE, light: 0.3 } }, [far], { color: 0xffd8a8, intensity: 0.34 });
const WIN: Glow = { color: 0xffd6a0, color2: 0xdfe8ff, intensity: 0.95, lit: LIT };
const facade = (paint: number, bake: BakeSurface) => fx('facade', { color: GLASS, color2: SPAN, reflect: 0.4, variation: 0, bake }, [paint], WIN);
const inside = (color: number, s: SurfaceSpec = {}) => fx('room', { color, roughness: 0.7, wet: 0, indoor: 0.7, ambient: 0xffe6cc, ambientIntensity: 0.35, bake: { ...THIN, keep: 1 }, ...s }, [], { intensity: 0.6, color2: 0xe8f0ff, day: 0.08 });
const FIN: BakeSurface = { inherit: true, keep: 0.3, emit: NONE, opacity: 0.6 };
const relief = (color: number, roughness: number, metalness: number, scan?: ScanId, kind = 3) => fx('ledge', { color, roughness, metalness, ...bk(scan, 1, THIN, 0.6) }, [kind]);

export const M = {
  facade: facade(0, { density: 0.25, light: 0.2, emit: NONE }),
  facadePaint: facade(1, { density: 0.4, light: 0.2, keep: 1, emit: NONE, ao: 0.6 }),
  facadeMid: fx('facade', { color: GLASS, color2: SPAN, reflect: 0.4, variation: 0, bake: { density: 0.4, light: 0.2, keep: 1, emit: NONE, ao: 0.6 } }, [0, 1], WIN),
  mullion: relief(0x2e3234, 0.35, 0.5),
  bayGlass: facade(0, OFF),
  pier: fx('pier', { color: WHITE, roughness: 0.82, ...bk('render', 1, { density: 0, light: 0.5 }, 0.7), scanMacro: 0.9 }, [0], { intensity: 0.5 }),
  pierSide: fx('pier', { color: 0xcdd0d2, roughness: 0.88, ...bk('render', 1, { density: 0 }, 0.8) }, [1], { intensity: 0.5 }),
  ledge: relief(0x80848a, 0.5, 0.15, 'metal-painted'),
  ledgePale: relief(0xa6a8aa, 0.7, 0, 'cast-stone'),
  copingLine: relief(0xa6a8aa, 0.7, 0, 'cast-stone', 4),
  railFill: relief(0x6a6a68, 0.45, 0.3),
  railMetal: relief(0x8f8a80, 0.32, 0.6, 'metal-brushed'),
  clothA: trim(0xc8c4bc, 0.08, { roughness: 0.95 }), clothB: trim(0x8a3a3a, 0.08, { roughness: 0.95 }), clothC: trim(0x3e5a84, 0.08, { roughness: 0.95 }), clothD: trim(0xb09050, 0.08, { roughness: 0.95 }),
  planter: fx('green', { color: 0x4a5a30, roughness: 0.9, bake: THIN }, [], { intensity: 0.05 }),
  gable: fx('gable', { color: GREY, color2: 0x30383c, roughness: 0.88, ...bk('concrete', 1, { density: 0.3, light: 0.5 }, 0.7), scanMacro: 1 }, [STRIP_AT], { intensity: 0.7, lit: 0.15 }),
  gableEdge: fx('gable', { color: GREY, color2: 0x30383c, roughness: 0.88, ...bk('concrete', 1, { density: 0.3, light: 0.5 }, 0.7), scanMacro: 1 }, [STRIP_EDGE], { intensity: 0.7, lit: 0.15 }),
  gablePair: fx('gable', { color: GREY, color2: 0x30383c, roughness: 0.88, ...bk('concrete', 1, { density: 0.3, light: 0.5 }, 0.7), scanMacro: 1 }, [STRIP_AT, 1], { intensity: 0.7, lit: 0.15 }),
  gablePlain: fx('gable', { color: GREY, color2: 0x30383c, roughness: 0.88, ...bk('concrete', 1, { density: 0.3, light: 0.5 }, 0.7), scanMacro: 1 }, [-50], { intensity: 0.8, lit: 0 }),
  gableSide: fx('gable', { color: 0x9a9ea4, color2: 0x30383c, roughness: 0.9, ...bk('concrete', 1, { density: 0.3, light: 0.5 }, 0.6) }, [-100], { intensity: 0.8, lit: 0 }),
  slit: fx('gable', { color: GREY, color2: 0x30383c, roughness: 0.85, bake: { density: 0, keep: 1, emit: NONE } }, [999], { intensity: 0.7, lit: 0.15 }),
  boxGlass: fx('gable', { color: GREY, color2: 0x30383c, roughness: 0.85, bake: { density: 0, keep: 1, emit: NONE } }, [999, 0, 1], { intensity: 0.7, lit: 0.15 }),
  tank: fx('wash', { color: 0xc4c6c6, roughness: 0.6, bake: THIN }, [0, 5], { intensity: 0.12 }),
  crownTank: fx('wash', { color: 0x6c6e70, roughness: 0.6, bake: THIN }, [0, 5], { intensity: 0.06 }),
  core: core(0),
  coreMid: core(3), coreFar: core(1), coreFarBroad: core(2),
  broadSlab: fx('wash', { color: 0x969a9e, roughness: 0.85, bake: THIN }, [0, 1], { intensity: 0.03 }),
  coreSlab: fx('wash', { color: 0x7a8088, roughness: 0.85, bake: THIN }, [0, 1], { intensity: 0.03 }),
  band: fx('band', { color: 0x3a3c40, color2: 0x1c2224, reflect: 0.3, wet: 0, ...bk('render', 0.8, { density: 0.6 }, 0.8) }, [], { intensity: 3.6 }),
  bandSoffit: fx('soffit', { color: 0x55544f, wet: 0, bake: { density: 0.4, keep: 0.8, emit: NONE } }, [3.3], { intensity: 1.1 }),
  bandPanel: fx('ledge', { color: 0x454b53, roughness: 0.55, metalness: 0.15, ...bk('metal-painted', 0.8, { density: 0.3 }) }, [1]),
  bandEdge: fx('pier', { color: 0x444a52, roughness: 0.85, ...bk('concrete', 1, { density: 0, light: 0.5 }, 0.6) }, [2], { intensity: 0.3 }),
  crown: fx('crown', { color: WHITE, roughness: 0.8, ...bk('render', 0.8, { density: 0.5 }, 0.6) }, [0], { intensity: 0.4 }),
  crownSide: fx('crown', { color: 0xc8cbcd, roughness: 0.88, ...bk('concrete', 0.8, { density: 0.5 }, 0.6) }, [1], { intensity: 0.4 }),
  crownGlass: fx('crownGlass', { color: 0x4a5660, color2: 0x3a4044, reflect: 0.35, variation: 0, bake: { density: 0.3, light: 0.2, emit: NONE } }, [TOP, 4.4], { intensity: 0.35, lit: 0.12 }),
  crownPanel: fx('ledge', { color: 0x3c444e, roughness: 0.55, metalness: 0.15, ...bk('metal-painted', 0.8, { density: 0.3 }) }, [0]),
  galleryEdge: fx('wash', { color: 0xc8ccd0, bake: { density: 0.5, keep: 0.8, emit: NONE } }, [0], { intensity: 0.1 }),
  galleryGlass: fx('crownGlass', { color: 0x5e9496, color2: 0x8a9094, reflect: 0.55, variation: 0, bake: { density: 0.3, light: 0.2, emit: NONE } }, [TOP + 6.5, 6], { intensity: 0.5, lit: 0.5 }),
  gallerySoffit: fx('wash', { color: 0xc8c6c0, wet: 0, bake: { density: 0.5, keep: 1, emit: NONE } }, [0, 2], { intensity: 1.2 }),
  galleryPost: fx('wash', { color: 0xc8c6c0, bake: THIN }, [0, 3], { intensity: 0.12 }),
  fascia: fx('fascia', { color: 0x3e444c, metalness: 0.3, ...bk('metal-painted', 1, { density: 0.5 }, 0.5) }, [], { intensity: 0.6 }),
  bridgeSoffit: fx('soffit', { color: 0x4a4d52, roughness: 0.8, wet: 0, bake: { density: 0.3, keep: 1, emit: NONE } }, [6, 1], { intensity: 0.08 }),
  rib: fx('wash', { color: 0x3e4246, bake: THIN }, [0], { intensity: 0.05 }),
  garden: fx('garden', { color: 0x76604f, color2: 0x4a769c, variation: 0, ...bk('timber', 0.6, { density: 0.4 }, 0.4) }, [0], { intensity: 0.4 }),
  gardenMid: fx('garden', { color: 0x7a685c, color2: 0x4e86a8, variation: 0, bake: { density: 0.3, keep: 0.6, emit: NONE } }, [1], { intensity: 0.5 }),
  railWhite: fx('wash', { color: 0xb4b6b6, roughness: 0.5, bake: THIN }, [0], { intensity: 0.6 }),
  bridgeRail: fx('wash', { color: 0xb4b6b6, roughness: 0.5, bake: THIN }, [0, 4], { intensity: 0.9 }),
  railFar: fx('wash', { color: 0x7c7e80, roughness: 0.5, bake: THIN }, [0, 4], { intensity: 0.5 }),
  coping: fx('wash', { color: 0x9a9c9e, roughness: 0.5, bake: THIN }, [0, 4], { intensity: 0.6 }),
  ledgeKerb: solid(0xb4b4b0, 'concrete', 0.12),
  playPad: solid(0x4e86a8, undefined, 0.1, { roughness: 0.9 }),
  tunnel: fx('wash', { color: 0x1c1d1e, roughness: 0.95, bake: THIN }, [0], { intensity: 0.05 }),
  pipeRed: trim(0xc03a30, 0.1, { roughness: 0.35 }), pipeBlue: trim(0x2e6cb8, 0.1, { roughness: 0.35 }), pipeGreen: trim(0x3c9a50, 0.1, { roughness: 0.35 }), pipeYellow: trim(0xd0a830, 0.1, { roughness: 0.35 }),
  strip: fx('lamp', { color: 0xb0aca4, bake: THIN }, [0], { color: 0xffc070, intensity: 4.5 }),
  lounger: fx('wash', { color: 0xcacac6, roughness: 0.4, bake: THIN }, [0], { intensity: 0.12 }),
  loungerGrey: fx('wash', { color: 0x6e7478, roughness: 0.4, bake: THIN }, [0], { intensity: 0.12 }),
  rockHold: trim(0x2a2c2e, 0.05), timberDark: trim(0x4e3e34, 0.1),
  roof: fx('wash', { color: 0x8a8a86, roughness: 0.9, scan: 'membrane', scanStrength: 0.6, bake: { density: 0.2, emit: NONE } }, [0], { intensity: 0.02 }),
  plant: fx('wash', { color: 0x9a9a96, roughness: 0.6, metalness: 0.2, bake: THIN }, [0], { intensity: 0.05 }),
  // Podium and ground
  stripes: fx('stripes', { color: 0x9a9fa4, color2: 0x565c62, variation: 0, ...bk('render', 0.5, { density: 1 }, 0.4) }, [0], { intensity: 0.5 }),
  finWhite: fx('ledge', { color: 0xa6a7a5, roughness: 0.7, ...bk('render', 0.3, FIN) }, [2]),
  finGrey: fx('ledge', { color: 0x5e6266, roughness: 0.45, metalness: 0.2, ...bk('metal-painted', 0.3, FIN) }, [2]),
  finDark: fx('ledge', { color: 0x34373a, roughness: 0.35, metalness: 0.3, ...bk('metal-painted', 0.3, FIN) }, [2]),
  shade: fx('wash', { color: 0x24272a, roughness: 0.9, wet: 0, bake: { density: 0.3, keep: 0.5, emit: NONE } }, [0], { intensity: 0.5 }),
  deckEdge: solid(0xa8acae, 'render', 0.1),
  kerb: trim(0xc8a030, 0.12), red: trim(0xa83a30, 0.4), seat: trim(0x8e3a32, 0.15),
  beacon: fx('lamp', { color: 0x8a3a34, bake: THIN }, [0], { color: 0xff2a18, intensity: 3 }),
  creeper: fx('green', { color: 0x4a6230, roughness: 0.9, bake: THIN }, [1], { intensity: 0.25 }),
  greenWall: fx('green', { color: 0x34421f, roughness: 0.9, bake: { density: 0.6, keep: 0.5, emit: NONE } }, [], { intensity: 0.4 }),
  slab: solid(0x8c8e8e, 'concrete', 0.1),
  slabDark: solid(0x4a4e52, 'concrete', 0.1),
  concrete: solid(0x9c9a94, 'concrete', 0.12, { roughness: 0.9 }),
  whiteWall: solid(0xccccc6, 'render', 0.12, { roughness: 0.75 }),
  linkway: solid(0xccccc6, 'metal-painted', 0.15, { roughness: 0.5, metalness: 0.15 }, { density: 0.6 }),
  canopy: solid(0x55595c, 'metal-painted', 0.15, { metalness: 0.3, roughness: 0.5 }),
  post: trim(0x3a3d40, 0.15, { metalness: 0.4, roughness: 0.5 }),
  soffit: fx('soffit', { color: 0x8a8a86, wet: 0, bake: { density: 0.6, keep: 0.6, emit: NONE } }, [3], { intensity: 0.5, day: 0.5 }),
  soffitDark: fx('soffit', { color: 0x3c3e40, wet: 0, bake: { density: 0.5, keep: 0.6, emit: NONE } }, [3], { intensity: 1.0, day: 0.5 }),
  void: fx('wash', { color: 0x2a2c2e, roughness: 0.9, wet: 0, ...bk('concrete', 0.5) }, [0], { intensity: 0.6, color: 0xe0e8f0 }),
  shop: fx('shop', { color: 0x3a4446, color2: 0x3a3c3e, reflect: 0.35, variation: 0, bake: { density: 0.2, light: 0.15, emit: NONE } }, [6, 3.4], { color: 0xffd0a0, color2: 0xf0f0ff, intensity: 0.9, lit: 0.85, day: 0.15 }),
  roomWall: inside(0x74706a), roomCeil: inside(0x7a766e), roomFloor: inside(0x5e5a54, { roughness: 0.4 }),
  roomDim: inside(0x3a3a3a, { ambientIntensity: 0.15 }),
  garageVoid: fx('wash', { color: 0x121314, roughness: 0.9, wet: 0, bake: { density: 0.2, keep: 1, emit: NONE } }, [0], { intensity: 1.5, color: 0xe0e8f0 }),
  garageWall: fx('wash', { color: 0x2c2e30, roughness: 0.9, wet: 0, bake: { density: 0.3, keep: 0.8, emit: NONE } }, [0], { intensity: 0.5 }),
  roomWood: inside(0x8e6a4c), roomProp: inside(0x9c9890), roomDark: inside(0x4a4846),
  roomLamp: fx('lamp', { color: 0xe8e0d0, bake: THIN }, [0.6], { color: 0xffdcb0, intensity: 2.5 }),
  signDark: trim(0x26282a, 0.1),
  signBoard: trim(0xc8c8c4, 0.5),
  lamp: fx('lamp', { color: 0xd0c8b8, bake: THIN }, [0], { intensity: 3 }),
  paving: fx('ground', { color: 0x62666c, color2: 0x8e9296, roughness: 0.8, ...bk('granite', 0.3, { density: 0.6 }) }, [1], { intensity: 0.15 }),
  path: fx('ground', { color: 0x8a847a, color2: 0xa09a90, roughness: 0.85, ...bk('paving', 0.3, { density: 0.5 }) }, [0.3], { intensity: 0.12 }),
  promenade: fx('ground', { color: 0x695f55, color2: 0x5e413a, roughness: 0.85, ...bk('paving', 0.3, { density: 0.5 }) }, [0, 1], { intensity: 0.12 }),
  deckPath: fx('ground', { color: 0x6e7072, color2: 0x8c8c8a, roughness: 0.85, ...bk('granite', 0.3, { density: 0.5 }) }, [1, 2], { intensity: 0.15 }),
  checker: fx('checker', { color: 0x4a4d50, color2: 0x74777a, roughness: 0.8, variation: 0, bake: { density: 0.5, keep: 0.4, emit: NONE } }, [], { intensity: 0.12 }),
  asphalt: solid(0x55565a, 'concrete', 0.08, { roughness: 0.9 }),
  lawn: fx('green', { color: 0x56683a, roughness: 0.95, bake: { density: 0.4, keep: 0.4, emit: NONE } }, [], { intensity: 0.15 }),
  bed: fx('green', { color: 0x3e4e2a, roughness: 0.95, bake: { density: 0.3, keep: 0.4, emit: NONE } }, [], { intensity: 0.15 }),
  rubber: solid(0x34363a, undefined, 0.1, { roughness: 0.95 }),
  court: fx('court', { color: 0x56705e, color2: 0x5a7488, roughness: 0.8, bake: { density: 0.5, keep: 0.5, emit: NONE } }, [], { intensity: 0.4 }),
  play: fx('play', { color: 0x8a5444, color2: 0xa08a6a, roughness: 0.9, variation: 0, bake: { density: 0.5, keep: 0.4, emit: NONE } }, [], { intensity: 0.15 }),
  plaza: solid(0x55585a, 'concrete', 0.1, { roughness: 0.9 }),
  playBlue: trim(0x4a6e8a, 0.1), playRed: trim(0x9a4a3a, 0.1), yellow: trim(0xb89a40, 0.1),
  orange: trim(0xc06a30, 0.1), gym: trim(0x7aa040, 0.1), teal: trim(0x3e8a8a, 0.1), steel: trim(0x8a8e90, 0.1, { metalness: 0.6, roughness: 0.35 }),
  stone: trim(0x9a9c9c, 0.1, { roughness: 0.9 }), rockDark: trim(0x5a5e62, 0.1), rockBlue: trim(0x3e7cb8, 0.1), rockPink: trim(0xb88a78, 0.1), mulch: trim(0x5a4636, 0.05),
  timber: trim(0x7a5c44, 0.1, { roughness: 0.6, scan: 'timber', scanStrength: 0.6 }),
  // Transparent
  clear: surface({ color: 0x3c4c50, roughness: 0.06, metalness: 0.6, opacity: 0.35, variation: 0, uber: pdGlass, params: [0] }),
  tinted: surface({ color: 0x1e2426, roughness: 0.06, metalness: 0.6, opacity: 0.6, variation: 0, uber: pdGlass, params: [0] }),
  bars: surface({ color: 0xc8c8c4, opacity: 0.5, variation: 0, uber: pdGlass, params: [1, 0.16, 0.025], glow: { mode: 'emit', color: WARM, intensity: 0.9 } }),
  barsFine: surface({ color: 0x9a9488, opacity: 0.5, variation: 0, uber: pdGlass, params: [1, 0.11, 0.024], glow: { mode: 'emit', color: WARM, intensity: 0.12 } }),
  roofGlass: surface({ color: 0x8aa898, roughness: 0.1, metalness: 0.5, opacity: 0.55, variation: 0, uber: pdGlass, params: [0] }),
  barsDark: surface({ color: 0x3a3e40, opacity: 0.5, variation: 0, uber: pdGlass, params: [1, 0.14, 0.015], glow: { mode: 'emit', color: WARM, intensity: 0.1 } }),
};
