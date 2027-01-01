/** Per-track palettes and per-stretch looks, read from the same hints the desktop dressing uses. */
import type { TrackKind, TrackSurface } from '../../sim/track/def';
import type { TrackData } from '../../sim/track/types';
import { defaultBarrier, defaultSurface, parseStyle, SIGNALS, THEMES, themeFor, withPalette, type Theme } from '../../world/trackside/themes';
import type { DressingMeta, StyleHints, ThemeId } from '../../world/trackside/types';
import { T } from './atlas';
import { FINISH, type Look } from './material';
import { blend, hex, shade } from './mesh';

export { SIGNALS };

export type Barrier = 'wall' | 'fence' | 'hoarding' | 'foam' | 'tyre' | 'glass' | 'rail' | 'timber' | 'hedge' | 'planter' | 'quay' | 'hull' | 'kerb' | 'cable' | 'own';
export type Under = 'skirt' | 'bank' | 'piers' | 'steel' | 'trestle' | 'float' | 'hull' | 'none' | 'own';
export type Lamp = 'truss' | 'tower' | 'pole' | 'lantern' | 'bollard' | 'none';

export interface Surf { tile: number; col: number }
export interface Style {
  surf: Surf; shoulder: Surf;
  /** Road marking style understood by the shader. */
  marks: number;
  finish: number;
  kerb: 'race' | 'city' | 'none';
  wallL: Barrier; wallR: Barrier; impact: Barrier;
  under: Under; lamp: Lamp; spacing: number;
  /** Width of the verge laid outside the barriers at street level. */
  verge: number; vergeSurf: Surf;
  signs: boolean; stands: boolean; props: boolean;
  /** Edge light strip colour, 0 for none. */
  strip: number;
  gain: number;
}

export interface Kit {
  id: ThemeId; theme: Theme; look: Look; accent: number;
  concrete: number; metal: number; dark: number; wood: number; stone: number;
  water: number;
  dressing: DressingMeta;
}

const S = (tile: number, col: number): Surf => ({ tile, col });

const LOOKS: Record<ThemeId, { lamp: number; gain: number; tar: number; edge: number; strip: number; water: number; marks: number; verge: Surf; vergeW: number; wear: [number, number, number] }> = {
  'night-circuit': { lamp: 0xfff0e0, gain: 0.45, tar: 0x4e4e50, edge: 0xe6e4de, strip: 0xffd9a0, water: 0x16303a, marks: 1, verge: S(T.paving, 0x77746e), vergeW: 4, wear: [1.0, 1.3, 0.8] },
  garden: { lamp: 0xffdcb8, gain: 0.3, tar: 0x62605e, edge: 0xcfcac0, strip: 0xffc890, water: 0x1c3a34, marks: 0, verge: S(T.lawn, 0x56683e), vergeW: 9, wear: [0.8, 0.8, 1.0] },
  river: { lamp: 0xffe2c0, gain: 0.35, tar: 0x5c5c5e, edge: 0xe8e4da, strip: 0xffd9a0, water: 0x3d5a52, marks: 3, verge: S(T.paving, 0x9a948a), vergeW: 4, wear: [1.2, 1.0, 1.1] },
  heritage: { lamp: 0xffc890, gain: 0.4, tar: 0x54524f, edge: 0xe0dcd2, strip: 0xffa860, water: 0x1c3034, marks: 3, verge: S(T.paving, 0x8c8074), vergeW: 4, wear: [1.2, 1.0, 1.1] },
  skyline: { lamp: 0xe8f0ff, gain: 0.35, tar: 0x5c5c5e, edge: 0xe8e8e6, strip: 0xd0dcf0, water: 0x2c5a66, marks: 2, verge: S(T.paving, 0xa09c94), vergeW: 4, wear: [1.1, 1.0, 0.9] },
};

export function kitFor(d: TrackData): Kit {
  const dressing = ((d.meta?.dressing ?? {}) as DressingMeta);
  const id = dressing.theme && THEMES[dressing.theme] ? dressing.theme : themeFor(d);
  const theme = dressing.palette ? withPalette(THEMES[id], dressing.palette, hex) : THEMES[id];
  const L = LOOKS[id];
  const kerbB = id === 'garden' ? 0xb8b2a6 : theme.kerb[1];
  return {
    id, theme, dressing, accent: hex(d.accent || '#e8432a'),
    look: { lamp: L.lamp, lampGain: L.gain, edge: L.edge, kerbB, runoffB: [0xe4e4dc, 0xe0b030], wear: L.wear, dusk: id === 'garden' ? 0.6 : 0 },
    concrete: blend(theme.concrete, 0x9a9894, 0.4), metal: id === 'skyline' ? 0x9aa0a6 : 0x5c6268, dark: 0x2a2d31,
    wood: 0x7a5c44, stone: 0x9a948a, water: L.water,
  };
}

function surfOf(name: string, k: Kit): Surf {
  const tar = LOOKS[k.id].tar, own = (k.theme.surfaces as Record<string, number> | undefined)?.[name];
  const o = (tile: number, c: number) => S(tile, own ?? c);
  switch (name) {
    case 'worn': case 'alley': return o(T.asphalt, shade(tar, 1.1));
    case 'runoff': return o(T.asphalt, shade(tar, 1.18));
    case 'deck': return o(T.asphalt, shade(tar, 1.05));
    case 'resin': return o(T.gravel, k.id === 'heritage' ? 0x9a6a58 : 0x8a7a6a);
    case 'concrete': return o(T.slab, 0x8a8782);
    case 'steel': return o(T.plate, k.id === 'garden' ? 0x62646a : 0x74787e);
    case 'timber': return o(T.deck, 0x8a6c54);
    case 'paving': return o(T.flags, k.id === 'heritage' ? 0x9a8c7e : 0x96928a);
    case 'brick': return k.id === 'garden' ? S(T.setts, 0x6e6a68) : o(T.herring, 0x9a6e5c);
    case 'stone': return o(T.setts, 0x8a8680);
    case 'tile': return o(T.tile, 0xb0a898);
    case 'grass': return o(T.lawn, 0x5e7440);
    case 'dirt': return o(T.gravel, 0x8a6e56);
    case 'sand': return o(T.gravel, 0xbca47e);
    default: return S(T.asphalt, tar);
  }
}

const BARRIER: Record<string, Barrier> = { fence: 'fence', wall: 'wall', hoarding: 'hoarding', foam: 'foam', tyre: 'tyre', glass: 'glass', balustrade: 'rail', railing: 'rail', street: 'rail', timber: 'timber', hedge: 'hedge', quay: 'quay', hull: 'hull' };
const UNDER: Record<string, Under> = { scaffold: 'steel', steel: 'steel', concrete: 'piers', pontoon: 'float', solid: 'skirt', trestle: 'trestle', embankment: 'bank', hull: 'hull' };
const LAMP: Record<string, Lamp> = { tower: 'tower', pole: 'pole', lantern: 'lantern', bollard: 'bollard', lowbollard: 'bollard', none: 'none' };

type Over = Partial<Omit<Style, 'surf' | 'shoulder' | 'vergeSurf'>> & { s?: string | Surf; sh?: string | Surf; wall?: Barrier; v?: Surf };

/** Stretches the desktop set pieces dress themselves, and corrections for the lean kit. */
const OVER: Record<string, Record<string, Over>> = {
  'marina-night': {
    causeway: { under: 'piers', lamp: 'truss', wall: 'rail', strip: 0xffc070, signs: true },
    ledge: { under: 'steel', lamp: 'none', strip: 0xffb040 },
    'city-bridge': { under: 'piers' },
    underpass: { lamp: 'none', gain: 0.8, strip: 0xffe0b0 },
    cutroad: { s: 'dirt', lamp: 'bollard' }, cutdeck: { lamp: 'bollard' },
    'landing-deck': { under: 'skirt' },
  },
  'chinatown-sprint': {
    avenue: { wall: 'rail' }, startline: { wall: 'hoarding' },
    temples: { lamp: 'lantern', marks: 3, signs: true },
    lanterns: { s: S(T.herring, 0x8a7a6e), marks: 0, wall: 'kerb', lamp: 'none', gain: 1.1, kerb: 'none' },
    market: { s: S(T.flags, 0x867a70), marks: 0, wall: 'kerb', lamp: 'lantern' },
    arcade: { s: 'tile', marks: 0, wall: 'kerb', lamp: 'none', gain: 1.2, kerb: 'none', verge: 0, signs: false },
    lawncut: { v: S(T.lawn, 0x5c7a3c), verge: 6, lamp: 'bollard' },
    ironhall: { s: S(T.slab, 0x8a8078), marks: 0, wall: 'rail', lamp: 'none', gain: 1.1, verge: 0, under: 'none' },
  },
  'river-run': {
    '': { s: 'asphalt', wall: 'rail', impact: 'foam', sh: 'paving' },
    hokien: { marks: 4, lamp: 'lantern', kerb: 'city' },
    crestdeck: { under: 'piers', marks: 1 },
    slipway: { s: S(T.slab, 0x8a8780), under: 'skirt', wall: 'quay', marks: 0, verge: 0 },
    jetty: { s: S(T.deck, 0x8a6e56), under: 'float', wall: 'own', lamp: 'none', marks: 0, kerb: 'none' },
    barge: { s: S(T.plate, 0x56524e), under: 'hull', wall: 'own', marks: 0, kerb: 'none', signs: false },
  },
  'skyline-glide': {
    meadow: { v: S(T.lawn, 0x6a8444), verge: 10, marks: 1, under: 'bank' },
    'meadow-line': { marks: 0, v: S(T.lawn, 0x6a8444), verge: 6 },
    lawn: { v: S(T.lawn, 0x6a8444), verge: 6, marks: 0 },
    launchpad: { marks: 0, under: 'steel', strip: 0x8cc8c0 },
    skypark: { s: S(T.deck, 0x8e7258), marks: 1, finish: FINISH.roof, under: 'none', wall: 'cable', lamp: 'none', kerb: 'none', strip: 0xffd890 },
    slipway: { marks: 0, verge: 0 },
  },
  'supertree-loop': {
    shore: { s: S(T.slab, 0x74716e), finish: FINISH.garden, wallL: 'glass', wallR: 'planter', lamp: 'bollard', under: 'bank' },
    gardenpath: { s: S(T.slab, 0x74716e), finish: FINISH.garden, wall: 'planter', lamp: 'bollard', under: 'bank' },
    grove: { s: S(T.flags, 0x7a756e), finish: FINISH.garden, wall: 'planter', lamp: 'bollard', under: 'bank' },
    carousel: { s: 'asphalt', sh: 'runoff', wallL: 'foam', wallR: 'planter', lamp: 'pole', under: 'bank', marks: 1, kerb: 'race' },
    heritage: { wall: 'planter', lamp: 'lantern', under: 'bank' },
    lakecross: { s: 'timber', sh: 'timber', wall: 'timber', under: 'trestle', lamp: 'none', verge: 0 },
    silverpath: { s: S(T.slab, 0x807e7a), sh: S(T.slab, 0x807e7a), finish: FINISH.garden, wall: 'kerb', lamp: 'bollard', under: 'bank', verge: 12 },
    canopyramp: { s: S(T.plate, 0x4a4642), finish: FINISH.walk, wall: 'own', under: 'own', lamp: 'none', verge: 0, signs: false, kerb: 'none' },
    lawncut: { s: 'grass', wall: 'timber', lamp: 'bollard', under: 'bank' },
  },
};

const rough = (s: TrackSurface) => s === 'grass' || s === 'dirt' || s === 'sand';

export function hintsFor(k: Kit, style: string): StyleHints { return parseStyle(style, k.dressing.styles ?? {}); }

export function styleFor(k: Kit, track: string, style: string, kind: TrackKind, surface: TrackSurface, shSurf: TrackSurface, branch: boolean, extra?: StyleHints): Style {
  const h = { ...hintsFor(k, style), ...extra }, L = LOOKS[k.id];
  const th = h.theme && THEMES[h.theme] ? THEMES[h.theme] : k.theme;
  const off = new Set(h.suppress ?? []);
  let name: string = h.surface ?? h.defaultSurface ?? defaultSurface(th, kind);
  if (name === 'none' || name === 'markings') name = 'asphalt';
  if (k.id === 'river' && !h.surface && kind === 'road') name = 'asphalt';
  const o: Over = OVER[track]?.[style] ?? {};
  const pick = (x: string | Surf) => (typeof x === 'string' ? surfOf(x, k) : x);
  let surf = o.s ? pick(o.s) : surfOf(name, k);
  // Slow ground always looks slow, whatever the dressing says.
  if (rough(surface) && o.under === 'hull') surf = S(T.gravel, 0xa08c70);
  else if (rough(surface)) surf = surfOf(surface === 'sand' && (k.id === 'garden' || k.id === 'heritage') ? 'dirt' : surface, k);
  else if (surface === 'kerb') surf = surfOf('concrete', k);

  const shName = h.shoulder && h.shoulder !== 'none' && h.shoulder !== 'markings' ? h.shoulder : shSurf === 'kerb' ? (k.id === 'night-circuit' ? 'runoff' : 'paving') : shSurf === 'road' ? 'runoff' : shSurf;
  const shoulder = o.sh ? pick(o.sh) : surfOf(shName, k);

  const bar = (b: string | undefined, fb: Barrier): Barrier => (b && BARRIER[b]) || fb;
  const base = bar(h.barrier, bar(defaultBarrier(th, kind), 'wall'));
  let wallL = o.wallL ?? o.wall ?? bar(h.barrierLeft, base), wallR = o.wallR ?? o.wall ?? bar(h.barrierRight, base);
  if (extra?.barrier) wallL = wallR = bar(extra.barrier, base);
  const impact = extra?.impact ? bar(extra.impact, base) : o.wall || o.wallL ? wallL : bar(h.impact, bar(th.impact, base));

  const tar = surf.tile === T.asphalt;
  let marks = o.marks ?? (tar ? L.marks : 0);
  if (o.marks === undefined && (h.hidePaint || off.has('markings') || !tar)) marks = 0;
  if (branch && marks > 1) marks = 1;
  if (extra?.hidePaint) marks = 0;

  let under: Under = o.under ?? (h.structure && UNDER[h.structure]) ?? (kind === 'bridge' ? UNDER[th.bridgeStructure] ?? 'piers' : kind === 'deck' ? UNDER[th.structure] ?? 'skirt' : 'piers');
  if (under === 'float' && kind === 'bridge') under = 'piers';
  const lamp = o.lamp ?? (h.lights ? LAMP[h.lights] ?? 'pole' : off.has('lights') ? 'none' : LAMP[th.lights] ?? 'pole');
  const finish = o.finish ?? (tar ? (k.id === 'night-circuit' ? (kind === 'road' ? FINISH.circuit : FINISH.deck) : kind === 'bridge' ? FINISH.deck : FINISH.street) : k.id === 'garden' && (surf.tile === T.slab || surf.tile === T.flags) ? FINISH.path : FINISH.street);
  let kerb = o.kerb ?? h.kerbs ?? (k.id === 'garden' ? 'none' : k.id === 'river' || k.id === 'heritage' ? 'city' : 'race');
  if (!tar || (off.has('kerbs') && !o.kerb)) kerb = 'none';
  return {
    surf, shoulder, marks, finish, kerb, wallL, wallR, impact, under, lamp,
    spacing: o.spacing ?? h.lightSpacing ?? (lamp === 'bollard' ? 16 : lamp === 'tower' ? 40 : lamp === 'lantern' ? 18 : 30),
    verge: o.verge ?? L.vergeW, vergeSurf: o.v ?? L.verge,
    signs: o.signs ?? true, stands: !off.has('stands'), props: !off.has('props'),
    strip: o.strip ?? L.strip, gain: o.gain ?? h.lightGain ?? 1,
  };
}
