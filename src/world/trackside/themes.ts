import type { TrackData, TrackKind } from './contract';
import type { Palette, BarrierStyle, DressingLayer, KerbStyle, LightStyle, Sponsor, StructureStyle, StyleHints, SurfaceStyle, ThemeId, WaterMarkerStyle } from './types';

/** Gameplay colour language. Identical in every theme. */
export const SIGNALS = {
  boost: 0x19e3c1,
  glide: 0xffc21a,
  traverse: 0x9b6bff,
  danger: 0xe8362a,
  caution: 0xff8a1a,
  white: 0xf2efe8,
} as const;

export const BRAND = { ink: '#0C1B21', deep: '#12343D', channel: '#0FA3A0', beacon: '#FFB21E', coral: '#FF6A4D', sail: '#F3EDE1', mist: '#9FB3B5', canopy: '#3F8F5A' };

/** Invented sponsors. */
export const SPONSORS: Sponsor[] = [
  { name: 'KOPI CORNER', bg: '#6b2f1c', fg: '#f6e7c8', tag: 'ROASTED SINCE DAWN' },
  { name: 'SQUALL TYRES', bg: '#15171c', fg: '#d2b45e', tag: 'WET SEASON GRIP' },
  { name: 'TIDEWELL', bg: '#34466e', fg: '#ffffff', tag: 'MARINE SUPPLY' },
  { name: 'BANDEKO', bg: '#e9e4d8', fg: '#96403a', tag: 'MOTORWORKS' },
  { name: 'NINEKNOT', bg: '#9a5446', fg: '#fff4e6', tag: 'ROPE AND RIGGING' },
  { name: 'LUMIRAH', bg: '#2b1f4d', fg: '#f0d9ff', tag: 'FLOODLIGHT SYSTEMS' },
  { name: 'OLLA FUEL', bg: '#c8a85a', fg: '#1a1a1a', tag: 'CHARGE AHEAD' },
  { name: 'TEKTALA', bg: '#dedcd6', fg: '#16464f', tag: 'TIMING' },
  { name: 'PALMWRIGHT', bg: '#24543a', fg: '#f1ead2', tag: 'TOOLS' },
  { name: 'SAMPAN AIR', bg: '#3c6684', fg: '#ffffff', tag: '' },
];

export interface Theme {
  id: ThemeId;
  accent: number;
  asphalt: number;
  kerb: [number, number];
  edgeLine: number;
  concrete: number;
  metal: number;
  trim: number;
  foam: [number, number];
  seat: number;
  roof: number;
  cloth: number[];
  light: number;
  /** Faked fill strength. */
  fill: number;
  road: SurfaceStyle;
  deck: SurfaceStyle;
  bridge: SurfaceStyle;
  shoulder: SurfaceStyle;
  barrier: BarrierStyle;
  deckBarrier: BarrierStyle;
  bridgeBarrier: BarrierStyle;
  interiorBarrier: BarrierStyle;
  impact: BarrierStyle;
  structure: StructureStyle;
  bridgeStructure: StructureStyle;
  lights: LightStyle;
  lightSpacing: number;
  kerbs: KerbStyle;
  water: WaterMarkerStyle;
  crowd: number;
  painted: boolean;
  /** Default catch fencing only guards crowds and impact zones. */
  openSides?: boolean;
  /** Lay race tarmac over city roads. */
  resurface?: boolean;
  /** Irradiance that aimed real lights hold along the route. */
  lux?: number;
  /** Per-surface colour overrides. */
  surfaces?: Partial<Record<SurfaceStyle, number>>;
  chevron?: [number, number];
}

export const THEMES: Record<ThemeId, Theme> = {
  'night-circuit': {
    id: 'night-circuit', accent: 0xa83a38, asphalt: 0x555452, kerb: [0x9c403c, 0xc4c1ba], edgeLine: 0xb4944a,
    concrete: 0x9c988f, metal: 0x6f7479, trim: 0x1d2228, foam: [0x7c3b38, 0xa9a7a2], seat: 0x34496e, roof: 0xb8babd,
    cloth: [0x8e3a38, 0x2a3c44, 0xcfcbc2, 0x3a4c6e], light: 0xfff1e2, fill: 1.1,
    road: 'asphalt', deck: 'deck', bridge: 'deck', shoulder: 'runoff', barrier: 'fence', deckBarrier: 'wall', bridgeBarrier: 'wall',
    interiorBarrier: 'wall', impact: 'foam', structure: 'scaffold', bridgeStructure: 'steel', lights: 'tower', lightSpacing: 40,
    kerbs: 'race', water: 'buoy', crowd: 1, painted: true, openSides: true, resurface: true, lux: 1.1,
  },
  garden: {
    id: 'garden', accent: 0x8a7378, asphalt: 0x807a70, kerb: [0x8c8a84, 0x7a7873], edgeLine: 0xc4c1ba,
    concrete: 0x97948d, metal: 0x54463a, trim: 0x5e4c3e, foam: [0x62705a, 0xc9c5b8], seat: 0x7d5a3c, roof: 0xd8cfb8,
    cloth: [0x5a6e4c, 0x5a4636, 0x9a6878, 0xbfae8c], light: 0xfff0e0, fill: 1.0,
    road: 'resin', deck: 'timber', bridge: 'timber', shoulder: 'grass', barrier: 'hedge', deckBarrier: 'railing', bridgeBarrier: 'railing',
    interiorBarrier: 'balustrade', impact: 'hedge', structure: 'trestle', bridgeStructure: 'trestle', lights: 'pole', lightSpacing: 28,
    kerbs: 'race', water: 'lantern', crowd: 0.7, painted: false,
  },
  river: {
    id: 'river', accent: 0x9c6a4c, asphalt: 0x6a6967, kerb: [0x2c2c2c, 0xc8c5be], edgeLine: 0xe8e3d6,
    concrete: 0x8a8884, metal: 0x2c3135, trim: 0x36444f, foam: [0x3e4c58, 0xcac6bc], seat: 0x3c4c5a, roof: 0xd8d4c8,
    cloth: [0xa8704e, 0x3a4854, 0xd8d3c8, 0xae9462], light: 0xffe6c8, fill: 1.0,
    road: 'stone', deck: 'timber', bridge: 'timber', shoulder: 'paving', barrier: 'quay', deckBarrier: 'balustrade', bridgeBarrier: 'balustrade',
    interiorBarrier: 'wall', impact: 'tyre', structure: 'pontoon', bridgeStructure: 'trestle', lights: 'pole', lightSpacing: 30,
    kerbs: 'race', water: 'lane', crowd: 0.85, painted: true,
  },
  heritage: {
    id: 'heritage', accent: 0x8a4a42, asphalt: 0x5f5e5c, kerb: [0x2a2a2a, 0xd2cfc8], edgeLine: 0xdcd9d2,
    concrete: 0x9c9486, metal: 0x3a463f, trim: 0x6a3e38, foam: [0x86504a, 0xcbc2ae], seat: 0x6e4a42, roof: 0xcfc2a8,
    cloth: [0x94524a, 0xb49a68, 0x46584f, 0xded6c6], light: 0xffeee0, fill: 1.0,
    road: 'worn', deck: 'timber', bridge: 'deck', shoulder: 'brick', barrier: 'street', deckBarrier: 'timber', bridgeBarrier: 'balustrade',
    interiorBarrier: 'street', impact: 'street', structure: 'trestle', bridgeStructure: 'trestle', lights: 'lantern', lightSpacing: 24,
    kerbs: 'city', water: 'lantern', crowd: 0.9, painted: false,
  },
  skyline: {
    id: 'skyline', accent: 0x56688a, asphalt: 0x6c6862, kerb: [0x9a4a42, 0xd2d0ca], edgeLine: 0xd6d7d8,
    concrete: 0xa4a7ab, metal: 0x9aa1a8, trim: 0x1c2026, foam: [0x94504a, 0xcac7c0], seat: 0x30363f, roof: 0xc8ccd2,
    cloth: [0x56688a, 0x1c262b, 0xd6d7d8, 0xb07868], light: 0xe4ecff, fill: 1.05,
    road: 'asphalt', deck: 'deck', bridge: 'steel', shoulder: 'paving', barrier: 'wall', deckBarrier: 'glass', bridgeBarrier: 'glass',
    interiorBarrier: 'glass', impact: 'foam', structure: 'solid', bridgeStructure: 'steel', lights: 'tower', lightSpacing: 40,
    kerbs: 'race', water: 'buoy', crowd: 0.6, painted: true,
  },
};

const BY_TRACK: Record<string, ThemeId> = {
  'marina-night': 'night-circuit', floodlight_bay: 'night-circuit', flyer_lights: 'night-circuit',
  'supertree-loop': 'garden', canopy_run: 'garden', canopy_afterglow: 'garden', canning_climb: 'garden',
  'river-run': 'river', quay_run: 'river', bumboat_bend: 'river',
  'chinatown-sprint': 'heritage', five_foot_dash: 'heritage',
  'skyline-glide': 'skyline', skyline_leap: 'skyline',
};

export function themeFor(track: Pick<TrackData, 'id' | 'identityId'>): ThemeId {
  const known = BY_TRACK[track.id] ?? BY_TRACK[track.identityId];
  if (known) return known;
  const id = `${track.id} ${track.identityId ?? ''}`.toLowerCase();
  if (/garden|canopy|supertree|park|hill/.test(id)) return 'garden';
  if (/river|quay|boat|water/.test(id)) return 'river';
  if (/chinatown|heritage|five|civic/.test(id)) return 'heritage';
  if (/sky|roof|glide|leap/.test(id)) return 'skyline';
  return 'night-circuit';
}

const ALL: DressingLayer[] = ['all'];

/** Named presets for the `style` field. */
export const STYLE_PRESETS: Record<string, StyleHints> = {
  hidden: { suppress: ALL },
  bare: { suppress: ['signs', 'lights', 'stands', 'crowd', 'flags', 'gantries', 'props'] },
  quiet: { suppress: ['stands', 'flags', 'props', 'gantries'], density: 0.4 },
  scenic: { barrier: 'balustrade', suppress: ['fence', 'stands', 'gantries', 'props'], density: 0.5 },
  vista: { barrier: 'glass', suppress: ['fence', 'stands', 'gantries', 'props', 'flags'] },
  city: { surface: 'markings' },
  'asphalt-night': { theme: 'night-circuit', surface: 'asphalt' },
  circuit: { theme: 'night-circuit' },
  pit: { theme: 'night-circuit', suppress: ['stands'] },
  straight: { density: 1.4 },
  festival: { density: 2 },
  stadium: { density: 1.6, barrier: 'fence' },
  'event-deck': { surface: 'deck', structure: 'scaffold', barrier: 'wall' },
  plaza: { surface: 'paving', barrier: 'balustrade' },
  rooftop: { surface: 'deck', barrier: 'glass', structure: 'none', lights: 'bollard' },
  skyway: { surface: 'steel', barrier: 'glass', structure: 'none', lights: 'bollard', suppress: ['stands', 'props'] },
  boardwalk: { surface: 'timber', barrier: 'timber' },
  'barge-hull': { defaultSurface: 'steel', structure: 'hull', barrier: 'hull', impact: 'hull', kerbs: 'none' },
  pontoon: { surface: 'deck', structure: 'pontoon', barrier: 'balustrade' },
  flyover: { barrier: 'wall', structure: 'concrete', lights: 'pole' },
  'market-hall': { surface: 'markings', barrier: 'none' },
  hall: { surface: 'markings', barrier: 'none' },
  viaduct: { barrier: 'wall', structure: 'concrete' },
  tunnel: { surface: 'asphalt', barrier: 'wall' },
  concourse: { surface: 'markings', barrier: 'glass' },
  shophouse: { theme: 'heritage', barrier: 'street', lights: 'lantern' },
  'night-street': {},
  'start-straight': { density: 1.5 },
  'city-bridge': { barrier: 'wall', suppress: ['stands', 'crowd', 'props', 'gantries'] },
  causeway: { barrier: 'balustrade', impact: 'balustrade', structure: 'steel', lights: 'bollard', suppress: ['stands', 'props', 'gantries', 'flags'] },
  'plaza-deck': { surface: 'paving', structure: 'embankment', barrier: 'wall' },
  'landing-deck': { surface: 'deck', structure: 'embankment', barrier: 'balustrade' },
  'five-foot': { surface: 'markings', barrier: 'none', lights: 'none', suppress: ['stands', 'gantries', 'props', 'flags', 'kerbs'] },
  park: { shoulder: 'grass', barrier: 'railing' },
  existing: { surface: 'markings', barrier: 'none', structure: 'none' },
  narrow: { suppress: ['stands', 'props'], density: 0.5 },
};

const TOKENS: [RegExp, StyleHints][] = [
  [/^(night|fenced?|catch)$/, { barrier: 'fence' }],
  [/^nofence$/, { suppress: ['fence'] }],
  [/^(nomarkings|nomarks)$/, { suppress: ['markings', 'kerbs'] }],
  [/^(nokerbs?|nocurbs?)$/, { suppress: ['kerbs'] }],
  [/^(nosigns?|nobanners?)$/, { suppress: ['signs'] }],
  [/^(nolights?|dark)$/, { lights: 'none' }],
  [/^(nostands?)$/, { suppress: ['stands'] }],
  [/^(nocrowds?)$/, { suppress: ['crowd', 'stands'] }],
  [/^(nosurface|invisible)$/, { surface: 'none' }],
  [/^(nobarriers?|nowalls?|open)$/, { barrier: 'none' }],
  [/^(nosupports?|floating)$/, { structure: 'none' }],
  [/^(nogantr(y|ies))$/, { suppress: ['gantries'] }],
  [/^(noprops)$/, { suppress: ['props'] }],
  [/^hull$/, { structure: 'hull', barrier: 'hull', impact: 'hull' }],
  [/^(garden)$/, { theme: 'garden' }], [/^river$/, { theme: 'river' }], [/^quay$/, { theme: 'river', barrier: 'quay' }], [/^(heritage)$/, { theme: 'heritage' }], [/^(skyline)$/, { theme: 'skyline' }],
  [/^(wood|wooden|plank)$/, { surface: 'timber' }],
];
const BARRIERS: BarrierStyle[] = ['hedge', 'wall', 'hoarding', 'foam', 'tyre', 'glass', 'balustrade', 'railing'];
const SURFS: SurfaceStyle[] = ['asphalt', 'worn', 'steel', 'markings', 'paving', 'brick', 'stone', 'resin'];
const STRUCTS: StructureStyle[] = ['scaffold', 'concrete', 'solid', 'trestle', 'embankment'];
const LIGHTS: LightStyle[] = ['tower', 'pole', 'lantern', 'bollard', 'lowbollard'];

/**
 * Parse `style`: a preset, named hint set, or tokens joined by space, comma, '+' or '-'
 * e.g. "timber glass nosigns" or "barrier:glass surface:steel".
 */
export function parseStyle(style: string, custom: Record<string, StyleHints> = {}): StyleHints {
  if (!style) return {};
  const s = style.toLowerCase().trim();
  const whole = custom[style] ?? custom[s] ?? STYLE_PRESETS[s];
  if (whole) return { ...whole };
  const out: StyleHints & Record<string, unknown> = {};
  const merge = (h: StyleHints) => {
    const sup = [...(out.suppress ?? []), ...(h.suppress ?? [])], sl = [...(out.suppressLeft ?? []), ...(h.suppressLeft ?? [])], sr = [...(out.suppressRight ?? []), ...(h.suppressRight ?? [])];
    Object.assign(out, h);
    if (sup.length) out.suppress = sup;
    if (sl.length) out.suppressLeft = sl;
    if (sr.length) out.suppressRight = sr;
  };
  for (const part of s.split(/[\s,;+|]+/).filter(Boolean)) {
    const named = custom[part] ?? STYLE_PRESETS[part];
    if (named) { merge(named); continue; }
    const kv = /^(\w+)[:=]([\w.-]+)$/.exec(part);
    if (kv) {
      const key = ({ barrierleft: 'barrierLeft', barrierright: 'barrierRight', defaultsurface: 'defaultSurface', lightspacing: 'lightSpacing', lightgain: 'lightGain', cutground: 'cutGround', hidepaint: 'hidePaint' } as Record<string, string>)[kv[1]!] ?? kv[1]!;
      if (key === 'density' || key === 'lift' || key === 'lightSpacing' || key === 'lightGain') out[key] = Number(kv[2]);
      else if (key === 'cutGround' || key === 'hidePaint') out[key] = kv[2] === 'true' || kv[2] === '1';
      else out[key] = kv[2];
      continue;
    }
    for (const t of part.split(/[-_.]/)) {
      const n2 = custom[t] ?? STYLE_PRESETS[t];
      if (n2) { merge(n2); continue; }
      const tok = TOKENS.find(([re]) => re.test(t));
      if (tok) merge(tok[1]);
      else if (t === 'timber') merge({ surface: 'timber', barrier: 'timber' });
      else if ((BARRIERS as string[]).includes(t)) merge({ barrier: t as BarrierStyle });
      else if (t === 'tyres' || t === 'tires') merge({ barrier: 'tyre' });
      else if ((SURFS as string[]).includes(t)) merge({ surface: t as SurfaceStyle });
      else if ((STRUCTS as string[]).includes(t)) merge({ structure: t as StructureStyle });
      else if ((LIGHTS as string[]).includes(t)) merge({ lights: t as LightStyle });
      else if (t === 'buoy' || t === 'lane') merge({ water: t });
    }
  }
  return out;
}

export function defaultSurface(theme: Theme, kind: TrackKind): SurfaceStyle {
  switch (kind) {
    case 'road': return theme.road;
    case 'deck': return theme.deck;
    case 'bridge': return theme.bridge;
    case 'interior': return theme.road;
    case 'water': case 'glide': case 'gap': case 'rail': case 'scripted': return 'none';
    default: { const never: never = kind; return never; }
  }
}

export function defaultBarrier(theme: Theme, kind: TrackKind): BarrierStyle {
  switch (kind) {
    case 'road': return theme.barrier;
    case 'deck': return theme.deckBarrier;
    case 'bridge': return theme.bridgeBarrier;
    case 'interior': return theme.interiorBarrier;
    case 'water': case 'glide': case 'gap': case 'rail': case 'scripted': return 'none';
    default: { const never: never = kind; return never; }
  }
}

/** A copy of `t` with the given colours replaced. */
export function withPalette(t: Theme, p: Palette, hex: (c: string | number) => number): Theme {
  const o = { ...t };
  for (const k of ['accent', 'asphalt', 'edgeLine', 'concrete', 'metal', 'trim', 'seat', 'roof', 'light'] as const) if (p[k] !== undefined) o[k] = hex(p[k]!);
  for (const k of ['kerb', 'foam'] as const) if (p[k]) o[k] = [hex(p[k]![0]), hex(p[k]![1])];
  if (p.cloth?.length) o.cloth = p.cloth.map(hex);
  if (p.chevron) o.chevron = [hex(p.chevron[0]), hex(p.chevron[1])];
  if (p.surfaces) o.surfaces = { ...t.surfaces, ...Object.fromEntries(Object.entries(p.surfaces).map(([k, c]) => [k, hex(c!)])) };
  return o;
}
