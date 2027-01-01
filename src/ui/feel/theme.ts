/**
 * The one place that decides how the race-feel HUD looks.
 * To follow another menu direction, add a theme here (or call `registerTheme`) and point
 * `DEFAULT_THEME` at it. `?feelTheme=<id>` previews any registered theme.
 */
import shoulders from './fonts/big-shoulders.woff2?url';
import barlowSemi6 from './fonts/barlow-semi-600.woff2?url';
import barlowSemi from './fonts/barlow-semi-800.woff2?url';
import barlowBlack from './fonts/barlow-condensed-900i.woff2?url';
import barlowBold from './fonts/barlow-condensed-700i.woff2?url';

/** Fonts of the redesigned menus, once they share this checkout. Until then the bundled copies stand in. */
const shared = import.meta.glob<string>('../redesign/fonts/*.woff2', { eager: true, query: '?url', import: 'default' });
const font = (name: string, own: string) => shared[`../redesign/fonts/${name}.woff2`] ?? own;

export interface FontFaceDef { family: string; url: string; weight: string; style: 'normal' | 'italic' }
export interface TypeDef { family: string; weight: number; style: 'normal' | 'italic'; /** Extra slant in degrees, for upright faces. */ skew: number; /** Optical size correction between faces. */ scale: number; tracking: string }

/** A solid fill and the ink that reads on it. */
export type Swatch = [fill: string, ink: string];

export interface FeelTheme {
  id: string;
  fonts: FontFaceDef[];
  /** `digits` sets the speed figure; pick a face whose 1 has a clear flag. */
  type: { display: TypeDef; label: TypeDef; digits: TypeDef };
  color: {
    /** Free-standing numerals. */ text: string;
    /** Outline and drop behind free-standing type. */ edge: string;
    /** Dark solid surface. */ base: Swatch;
    /** Light solid surface. */ paper: Swatch;
    gain: Swatch; loss: Swatch; info: Swatch; boost: Swatch; lead: Swatch; podium: Swatch; final: Swatch; edgeRisk: Swatch;
    /** Numeral colours for second and third. */ silver: string; bronze: string;
    /** Drift tiers 1..3; keep them in the families of the spark effects. */ tiers: [Swatch, Swatch, Swatch];
    /** Empty meter track. */ track: string;
    /** Soft shade behind corner clusters. */ shade: string;
    /** Accent per race mode. */ modes: Record<string, string>;
  };
  shape: {
    /** Corner radius in design px (1600x900). */ radius: number;
    /** clip-path for paint blocks. */ block: string;
    /** clip-path for the item slot. */ slot: string;
    /** clip-path for meter segments. */ segment: string;
    /** Slant of meter segments in degrees. */ segmentSkew: number;
    /** Resting tilt of the corner clusters in degrees. */ tilt: number;
    /** Hard offset shadow under blocks, design px. */ drop: number;
    /** Sideways share of that offset, 0 = straight down. */ dropX: number;
    /** Outline width around free type, design px. */ outline: number;
    /** 0..1 strength of the worn-paint speckle. */ grain: number;
    /** Secondary labels and figures sit straight on the scene over a soft wash. */ openLabels: boolean;
    /** The meter sits on an asphalt strip with a painted edge and lane dashes. */ road: boolean;
    /** SVG path in a 0..100 box, flashed behind the position on a gain. */ burst: string;
  };
  motion: {
    /** Overshoot of entrances, 0 = none. */ overshoot: number;
    /** Seconds an entrance takes. */ enter: number;
    /** Distance callouts travel in, design px. */ travel: number;
    /** 0..1 amount of squash, wobble and stagger. */ play: number;
  };
  /** Swaps applied when the colour-safe setting is on. */
  colorSafe?: Partial<FeelTheme['color']>;
}

const tok = (name: string, v: string) => `var(--im-${name}, ${v})`;
const TAR = tok('tar', '#1C1C1E'), CHALK = tok('chalk', '#F4F0E6'), RED = tok('red', '#E8432A'), YEL = tok('yel', '#F2B705');
const BLUE = '#1E7FD8', GREEN = '#1FA36A', ORANGE = '#F07A1A';
const INK = '#0b0d14', BONE = '#f4f1ea';
const SAFE = { boost: ['#F0E442', '#000000'], gain: ['#56B4E9', '#000000'], loss: ['#FF8A3D', '#000000'], info: ['#CC79A7', '#000000'], edgeRisk: ['#F0E442', '#000000'], final: ['#FF8A3D', '#000000'] } satisfies Partial<FeelTheme['color']>;

const streaks = 'M0 22 L100 16 L100 28 Z M24 50 L100 43 L100 57 Z M8 78 L100 72 L100 84 Z';

export const THEMES: Record<string, FeelTheme> = {
  // Road paint on asphalt, matching the redesigned menus.
  impact: {
    id: 'impact',
    fonts: [
      { family: 'Feel Shoulders', url: font('shoulders', shoulders), weight: '700 900', style: 'normal' },
      { family: 'Feel Semi', url: font('barlow6', barlowSemi6), weight: '600', style: 'normal' },
      { family: 'Feel Semi', url: font('barlow8', barlowSemi), weight: '800', style: 'normal' },
    ],
    type: {
      display: { family: "var(--im-head, 'Feel Shoulders', Impact, sans-serif)", weight: 900, style: 'normal', skew: -7, scale: 1.12, tracking: '-0.005em' },
      label: { family: "var(--im-sans, 'Feel Semi', 'Arial Narrow', sans-serif)", weight: 800, style: 'normal', skew: 0, scale: 1, tracking: '0.1em' },
      digits: { family: "var(--im-sans, 'Feel Semi', 'Arial Narrow', sans-serif)", weight: 800, style: 'normal', skew: -7, scale: 1, tracking: '0' },
    },
    color: {
      text: CHALK, edge: '#140E0A', base: [TAR, CHALK], paper: [CHALK, TAR],
      gain: [GREEN, TAR], loss: [RED, '#FFFFFF'], info: ['#2E93F0', TAR], boost: [ORANGE, TAR],
      lead: [YEL, TAR], podium: [CHALK, TAR], final: [RED, '#FFFFFF'], edgeRisk: [YEL, TAR],
      silver: '#D3D8DC', bronze: '#E39A62',
      tiers: [[YEL, TAR], ['#F45C86', TAR], ['#2FD39A', TAR]],
      track: 'rgba(20,14,10,0.8)', shade: 'rgba(28,14,4,0.72)',
      modes: { race: RED, gp: YEL, timetrial: BLUE, freeroam: GREEN, knockout: '#E8E4DA' },
    },
    shape: { radius: 0, block: 'none', slot: 'none', segment: 'none', segmentSkew: 0, tilt: 0, drop: 3, dropX: 0, outline: 1.2, grain: 0.6, openLabels: true, road: true, burst: streaks },
    motion: { overshoot: 2.2, enter: 0.22, travel: 120, play: 1 },
    colorSafe: SAFE,
  },
  // Night meets under coloured light.
  nightshift: {
    id: 'nightshift',
    fonts: [
      { family: 'Feel Condensed', url: barlowBlack, weight: '900', style: 'italic' },
      { family: 'Feel Condensed', url: barlowBold, weight: '700', style: 'italic' },
    ],
    type: {
      display: { family: "'Feel Condensed', Impact, 'Arial Narrow', sans-serif", weight: 900, style: 'italic', skew: 0, scale: 1, tracking: '-0.01em' },
      label: { family: "'Feel Condensed', 'Arial Narrow', sans-serif", weight: 700, style: 'italic', skew: 0, scale: 1.12, tracking: '0.04em' },
      digits: { family: "'Feel Condensed', Impact, 'Arial Narrow', sans-serif", weight: 900, style: 'italic', skew: 0, scale: 1.1, tracking: '0' },
    },
    color: {
      text: BONE, edge: INK, base: [INK, BONE], paper: [BONE, INK],
      gain: ['#2fd0c8', INK], loss: ['#ff5a3c', INK], info: ['#5b8cff', INK], boost: ['#ffb02e', INK],
      lead: ['#ffb02e', INK], podium: ['#5b8cff', INK], final: ['#ff5a3c', INK], edgeRisk: ['#ffb02e', INK],
      silver: '#cfd6e6', bronze: '#ffb35c',
      tiers: [['#ffb02e', INK], ['#ff6fa8', INK], ['#2fd0c8', INK]],
      track: 'rgba(11,13,20,0.8)', shade: 'rgba(8,12,30,0.55)', modes: {},
    },
    shape: { radius: 0, block: 'none', slot: 'polygon(0 0, 100% 0, 100% 86%, 86% 100%, 0 100%)', segment: 'none', segmentSkew: -14, tilt: -3, drop: 6, dropX: 1, outline: 3, grain: 0.35, openLabels: false, road: false, burst: streaks },
    motion: { overshoot: 1.2, enter: 0.18, travel: 140, play: 0.5 },
    colorSafe: SAFE,
  },
};

export const DEFAULT_THEME = 'impact';

export function registerTheme(t: FeelTheme) { THEMES[t.id] = t; }
export const pickTheme = (id?: string | null): FeelTheme => (id && THEMES[id]) || THEMES[DEFAULT_THEME];
export const modeAccent = (t: FeelTheme, mode: string) => t.color.modes[mode] ?? t.color.lead[0];

/** CSS custom properties for a theme. Sizes are in design px via `--p`. */
export function themeVars(t: FeelTheme, o: { colorSafe?: boolean; highContrast?: boolean } = {}): Record<string, string> {
  const c = { ...t.color, ...(o.colorSafe ? t.colorSafe : null) };
  if (o.highContrast) {
    Object.assign(c, { text: '#FFFFFF', edge: '#000000', base: ['#000000', '#FFFFFF'], paper: ['#FFFFFF', '#000000'], track: '#000000', shade: 'rgba(0,0,0,0.8)' });
    for (const k of ['gain', 'loss', 'info', 'boost', 'lead', 'podium', 'final', 'edgeRisk'] as const) if (c[k][1].toUpperCase() === '#FFFFFF') c[k] = ['#B3260F', '#FFFFFF'];
  }
  const s = t.shape, px = (n: number) => `calc(var(--p) * ${n})`;
  const v: Record<string, string> = {
    '--fh-text': c.text, '--fh-edge': c.edge, '--fh-track': c.track, '--fh-shade': c.shade, '--fh-silver': c.silver, '--fh-bronze': c.bronze,
    '--fh-radius': px(s.radius), '--fh-block': s.block, '--fh-slot': s.slot, '--fh-seg': s.segment,
    '--fh-segskew': `${s.segmentSkew}deg`, '--fh-tilt': `${s.tilt}deg`, '--fh-drop': px(s.drop), '--fh-dropx': px(s.drop * s.dropX),
    '--fh-line': px(o.highContrast ? Math.max(4, s.outline * 1.6) : s.outline), '--fh-soft': o.highContrast ? c.edge : `color-mix(in srgb, ${c.edge} 60%, transparent)`, '--fh-grain-a': String(o.highContrast ? 0 : s.grain),
  };
  const sw = (k: string, [f, i]: Swatch) => { v[`--fh-${k}`] = f; v[`--fh-${k}-ink`] = i; };
  for (const k of ['base', 'paper', 'gain', 'loss', 'info', 'boost', 'lead', 'podium', 'final'] as const) sw(k, c[k]);
  sw('risk', c.edgeRisk);
  c.tiers.forEach((x, i) => sw(`t${i + 1}`, x));
  for (const [k, f] of [['d', t.type.display], ['l', t.type.label], ['n', t.type.digits]] as const) {
    v[`--fh-${k}f`] = f.family; v[`--fh-${k}w`] = String(f.weight); v[`--fh-${k}s`] = f.style;
    v[`--fh-${k}k`] = `${f.skew}deg`; v[`--fh-${k}z`] = String(f.scale); v[`--fh-${k}t`] = f.tracking;
  }
  return v;
}

export const fontFaces = (t: FeelTheme) => t.fonts.map((f) => `@font-face{font-family:'${f.family}';src:url('${f.url}') format('woff2');font-weight:${f.weight};font-style:${f.style};font-display:swap}`).join('\n');
