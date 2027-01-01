// Style table and default parameters for Singapore office towers.
import { Rng, area, clamp, hashStr, jitterHex, mixHex, shadeHex } from '../../core/geom';
import type { GlowMode, Knob, Override, Params, Pattern, Roofline, SrcBuilding, WallMat } from '../../core/types';

export const STYLES = ['mullion', 'flush', 'fins', 'framed', 'sunshade', 'sky-garden'] as const;
export type Style = (typeof STYLES)[number];
export const asStyle = (s: string | undefined): Style => (STYLES as readonly string[]).includes(s ?? '') ? (s as Style) : 'mullion';

export const KNOBS: Record<string, Knob> = {
  plant: { min: 0, max: 3, default: 1, doc: 'mechanical louvre floors: 1 above the lobby, 2-3 add mid-shaft bands' },
  terrace: { min: 0, max: 4, default: 0, doc: 'recessed planted sky terraces; sky-garden wraps them round corners' },
  frit: { min: 0, max: 1, default: 0.3, doc: 'per-panel glass variation; 0.5+ adds scattered frit' },
  canopy: { min: 0, max: 12, default: 4, doc: 'entrance canopy depth in m; 7+ is a drop-off canopy where there is room' },
  crest: { values: ['auto', 'frame', 'screen', 'colonnade', 'hood', 'lantern'], default: 'auto', doc: 'treatment of a crown roofline' },
  glassSide: { min: 0, max: 1, default: 0, doc: 'share of faces with the secondary facade (fins or solid spine)' },
};

interface Look {
  pal: string[]; // "wall trim frame glass accent"
  pat: Pattern; mat: WallMat; floor: number; gf: number; bay: number; win: [number, number]; sill: number;
  recess: number; fins: number; ledge: number; split: [number, number]; wear: number; arcade: number; warm: number;
  roofs: Roofline[]; x: [number, number, number, number, number]; // plant terrace frit canopy glassSide
  /** shader response */
  reflect: number; frameW: number; wobble: number; blinds: number;
  crest: 'frame' | 'screen' | 'colonnade' | 'hood' | 'lantern';
}

export const LOOK: Record<Style, Look> = {
  flush: {
    pal: ['#3f4d63 #9aa0a6 #8d98a6 #5f7592 #a9adb0', '#2c3036 #4a4e53 #565b62 #3c434c #6f757b', '#4a4036 #9a9084 #8a8074 #6a5c4c #8a8074', '#3a4a5c #a8b0b8 #9aa4b0 #5c7696 #a0a6ac'],
    pat: 'mullion', mat: 'glass', floor: 4.0, gf: 7, bay: 3, win: [0.99, 0.84], sill: 0.08, recess: 0.02, fins: 0, ledge: 0, split: [2, 1], wear: 0.15, arcade: 2.4, warm: 0.4,
    roofs: ['flat', 'slanted', 'curved', 'parapet', 'crown'], x: [1, 0, 0.25, 4, 0], reflect: 1.25, frameW: 0.6, wobble: 0.12, blinds: 0.2, crest: 'lantern',
  },
  mullion: {
    pal: ['#42526a #a8b0b6 #b4bcc2 #587492 #c4c9cc', '#46545a #a0a6aa #b0b6ba #5e7882 #b8bec1', '#2a2d31 #33363a #474b50 #3a4048 #8a8e92', '#5a5e62 #b8babc #c0c2c4 #7a8086 #8e9094', '#2e3e5e #a0a8b4 #aab2be #3e5c90 #b5bdbb'],
    pat: 'mullion', mat: 'glass', floor: 4.2, gf: 9, bay: 3, win: [0.98, 0.78], sill: 0.11, recess: 0.05, fins: 0.12, ledge: 0, split: [2, 1], wear: 0.12, arcade: 3.5, warm: 0.35,
    roofs: ['crown', 'stepped', 'parapet', 'slanted', 'crown', 'curved'], x: [1, 0, 0.3, 5, 0], reflect: 1.05, frameW: 1.1, wobble: 0.16, blinds: 0.25, crest: 'screen',
  },
  fins: {
    pal: ['#38504f #9a9ea0 #bcc0bc #4c6e70 #b49c66', '#30343a #a8aaac #c6c8c4 #444a52 #6b7a55', '#46453f #a09680 #b0a284 #5a6a70 #8c7a5c', '#3a4652 #9aa0a6 #acb2b6 #5a7290 #a0a4a6'],
    pat: 'fins', mat: 'glass', floor: 4.2, gf: 9, bay: 3, win: [0.97, 0.88], sill: 0.06, recess: 0.05, fins: 0.6, ledge: 0, split: [2, 1], wear: 0.12, arcade: 4, warm: 0.4,
    roofs: ['crown', 'crown', 'parapet', 'slanted', 'stepped'], x: [1, 0, 0.25, 5, 0.4], reflect: 1.05, frameW: 1, wobble: 0.15, blinds: 0.2, crest: 'frame',
  },
  framed: {
    pal: ['#7a7064 #6a6158 #3a3c3c #40605c #5b534b', '#b3a38d #a89880 #5a5650 #46555f #8c7c68', '#a6a39b #b4b1a9 #4a4e52 #4a5a66 #8e8b84', '#9a8f86 #aaa096 #4a4644 #44535e #7e7068', '#6c6e70 #7c7e80 #34373a #465a66 #5a5c5e', '#b4b6aa #c0c2b6 #59606a #587a78 #98938a'],
    pat: 'grid', mat: 'granite', floor: 3.8, gf: 6.5, bay: 3, win: [0.7, 0.58], sill: 0.22, recess: 0.3, fins: 0, ledge: 0, split: [2, 1], wear: 0.35, arcade: 2.6, warm: 0.5,
    roofs: ['parapet', 'stepped', 'crown', 'parapet', 'pyramidal', 'flat'], x: [1, 0, 0.2, 4, 0], reflect: 1.1, frameW: 0.9, wobble: 0.12, blinds: 0.3, crest: 'hood',
  },
  sunshade: {
    pal: ['#aeb6ba #c4c8c8 #a4acb0 #6c8698 #8a9499', '#c3c3bf #cac9c4 #98a0a6 #5c7490 #a6a6a2', '#6e665c #857a6c #4a4642 #4e5a66 #5c554c', '#9aa0a3 #aab0b2 #8a9296 #5a7480 #7a8286', '#3a3d41 #2e3135 #50555a #3c424a #6a6e72'],
    pat: 'ribbon', mat: 'glass', floor: 4.1, gf: 8.5, bay: 4.5, win: [0.98, 0.68], sill: 0.16, recess: 0.3, fins: 0, ledge: 0.5, split: [3, 1], wear: 0.2, arcade: 4, warm: 0.35,
    roofs: ['slanted', 'curved', 'crown', 'parapet', 'crown'], x: [1, 0, 0.25, 5, 0], reflect: 1.05, frameW: 0.7, wobble: 0.14, blinds: 0.25, crest: 'colonnade',
  },
  'sky-garden': {
    pal: ['#7d9092 #c4cccc #c8d0d0 #7a989c #a8433c', '#82908c #c6cac6 #c2c8c4 #78909a #8a6a4e', '#4c5a6a #b4bcc0 #b8c0c4 #5a6c84 #6f8a8a'],
    pat: 'mullion', mat: 'glass', floor: 4.3, gf: 10, bay: 3, win: [0.98, 0.74], sill: 0.13, recess: 0.08, fins: 0.2, ledge: 0, split: [2, 2], wear: 0.1, arcade: 4.5, warm: 0.45,
    roofs: ['crown', 'crown', 'stepped', 'crown'], x: [1, 3, 0.65, 6, 0], reflect: 1.05, frameW: 1.2, wobble: 0.15, blinds: 0.25, crest: 'frame',
  },
};

/** Sibling pieces of one named tower draw the same numbers. */
export const familySeed = (s: SrcBuilding, fallback: number) => (s.name && s.name.length > 5 ? hashStr(s.name.toLowerCase().replace(/\s+(north|south|east|west)$/, '')) : fallback);

/** Signature looks for well-known towers, so unfitted defaults stay recognisable. Fitted overrides still win. */
const KNOWN: [RegExp, Style, number, Partial<Params>][] = [
  [/Ocean Financial/i, 'sunshade', 0, { roofline: 'slanted', roofH: 30, glowMode: 'none', glass: '#5c7488', gf: 12, floor: 4.3, lit: 0.62, x: { canopy: 5 } }],
  [/Asia Square/i, 'mullion', 0, { roofline: 'flat', glowMode: 'none', floor: 4.3, gf: 11, x: { frit: 0.9, plant: 0 } }],
  [/CapitaGreen/i, 'sky-garden', 0, { roofline: 'crown', roofH: 28, glowMode: 'none', glow: '#a8c8ff', wall: '#8a9ca0', x: { crest: 'frame', terrace: 4, canopy: 8, plant: 0 } }],
  [/CapitaSpring/i, 'fins', 1, { roofline: 'crown', roofH: 20, glass: '#455a66', glowMode: 'none', x: { crest: 'frame', terrace: 3, glassSide: 0.1 } }],
  [/IOI Central/i, 'sky-garden', 2, { roofline: 'parapet', glass: '#54708a', wall: '#56636a', glowMode: 'none', x: { terrace: 2, frit: 0.4 } }],
  [/Six Battery/i, 'framed', 0, { roofline: 'flat', pattern: 'ribbon', bay: 4.5, win: [0.98, 0.42], sill: 0.3, split: [3, 1], glowMode: 'none' }],
  [/Millenia Tower/i, 'framed', 1, { roofline: 'pyramidal', roofH: 36, pattern: 'punched', win: [0.55, 0.55], sill: 0.25, split: [1, 1], glowMode: 'crown', glow: '#e6ecff', roofMat: 'metal', roof: '#a08c74' }],
  [/Centennial Tower/i, 'sunshade', 2, { roofline: 'flat', mat: 'metal', glowMode: 'crown', glow: '#ffd9a8' }],
  [/Suntec Tower/i, 'framed', 2, { roofline: 'flat', wall: '#9a9a94', trim: '#a8a79f', mat: 'metal', win: [0.72, 0.62], glowMode: 'none' }],
  [/NTUC|One Marina Boulevard/i, 'fins', 0, { roofline: 'crown', glowMode: 'none', roofH: 14, x: { crest: 'frame', terrace: 1, glassSide: 0.6 } }],
  [/Singapore Land Tower/i, 'flush', 0, { roofline: 'parapet', glowMode: 'crown', glow: '#a48cff', x: { canopy: 6 } }],
  [/Chevron House/i, 'sunshade', 1, { roofline: 'parapet', pattern: 'bands', win: [0.98, 0.5], glowMode: 'none' }],
  [/^Maybank( Tower)?$/i, 'framed', 5, { roofline: 'slanted', roofH: 22, pattern: 'vertical', win: [0.6, 0.94], glowMode: 'crown', glow: '#ffcf80' }],
  [/MYP Cent/i, 'flush', 2, { roofline: 'flat', glowMode: 'none' }],
  [/The Gateway/i, 'flush', 1, { roofline: 'flat', glowMode: 'none' }],
  [/^Hitachi|20 Collyer/i, 'framed', 1, { roofline: 'flat', pattern: 'vertical', bay: 2, win: [0.55, 0.94], wall: '#a9a7a1', trim: '#b5b3ad' }],
  [/Unity Tower|SGX/i, 'framed', 5, { roofline: 'curved', roofH: 14, mat: 'metal', glowMode: 'crown', glow: '#bcd4ff' }],
  [/Republic Plaza/i, 'framed', 3, { roofline: 'flat', mat: 'granite', wall: '#a08a7e', trim: '#ab968a', glass: '#4f6c92', pattern: 'ribbon', bay: 4.5, win: [0.98, 0.5], sill: 0.25, split: [3, 1], glowMode: 'crown', glow: '#50e890', x: { plant: 0 } }],
  [/UOB Plaza/i, 'framed', 2, { pattern: 'grid', mat: 'metal', wall: '#77797c', trim: '#8a8c8e', glowMode: 'crown', glow: '#f2f0ff' }],
  [/One Raffles Place Tower 2/i, 'mullion', 0, { roofline: 'flat', floor: 4.2, glowMode: 'crown', glow: '#9cc4ff', x: { plant: 1, terrace: 0, frit: 0.3, canopy: 4 } }],
  [/One Raffles Place$/i, 'framed', 5, { mat: 'metal', pattern: 'grid', glowMode: 'crown', glow: '#d6e4ff' }],
  [/OCBC Cent/i, 'framed', 2, { mat: 'concrete', wall: '#a39f96', glowMode: 'wash' }],
  [/Hong Leong|MAS Building|International Plaza|People.s Park|Chinatown|Shenton House|Pickering Operation|Telephone Exchange/i, 'framed', 2, { roofline: 'parapet', glowMode: 'none' }],
  [/Marina Bay Financial Centre Tower 1/i, 'mullion', 0, { roofline: 'crown', roofH: 30, floor: 4.3, glass: '#3a6a94', wall: '#2c4a68', frame: '#8aa0b4', glowMode: 'crown', glow: '#d8e6ff', x: { crest: 'frame', terrace: 1, frit: 0.2 } }],
  [/Marina Bay Financial Centre Tower 2/i, 'mullion', 0, { roofline: 'slanted', roofH: 22, floor: 4.3, glass: '#3c5c84', wall: '#2e4460', frame: '#8496aa', glowMode: 'none', x: { frit: 0.2 } }],
  [/Marina Bay Financial/i, 'flush', 0, { roofline: 'slanted', roofH: 24, floor: 4.3, glass: '#34588a', wall: '#2a4468', frame: '#9aa8b8', glowMode: 'none', x: { frit: 0.2 } }],
  [/Marina One/i, 'sunshade', 3, { roofline: 'flat', mat: 'metal', glass: '#3a4c5a', wall: '#7c8488', trim: '#8c9498', frame: '#5a6268', win: [0.98, 0.6], sill: 0.2, ledge: 0.8, glowMode: 'none' }],
  [/Capital Tower/i, 'framed', 3, { roofline: 'flat', mat: 'granite', wall: '#b09088', trim: '#bca098', glass: '#3e5270', pattern: 'ribbon', bay: 4.5, win: [0.98, 0.55], sill: 0.22, split: [3, 1], glowMode: 'none', x: { plant: 0 } }],
  [/Guoco Tower/i, 'fins', 3, { roofline: 'crown', roofH: 20, glass: '#4a5a6c', wall: '#3a4654', frame: '#a0a6ac', trim: '#c2c4c4', glowMode: 'none', x: { crest: 'colonnade', glassSide: 0, terrace: 0 } }],
  [/OUE Bayfront/i, 'sunshade', 4, { roofline: 'crown', roofH: 10, mat: 'metal', glowMode: 'none', win: [0.98, 0.62], sill: 0.2, x: { crest: 'colonnade', plant: 0, frit: 0.1 } }],
  [/Prudential Tower/i, 'framed', 5, { roofline: 'slanted', roofH: 12, wall: '#a9bcae', trim: '#b8c8bc', glass: '#5f8a84', bay: 2, win: [0.66, 0.8], sill: 0.1, split: [1, 1], glowMode: 'none' }],
  [/One Raffles Quay/i, 'mullion', 1, { roofline: 'crown', roofH: 11, glass: '#3e6270', wall: '#2e4650', frame: '#9aa6a8', trim: '#a0aaac', ledge: 0.4, glowMode: 'none', x: { crest: 'lantern', frit: 0.2 } }],
  [/Frasers? Tower/i, 'mullion', 3, { roofline: 'crown', roofH: 14, x: { terrace: 2, crest: 'frame', plant: 2 } }],
  [/18 Robinson/i, 'mullion', 3, { roofline: 'slanted', pattern: 'diagrid', bay: 6, split: [1, 1] }],
  [/^BOC|Bank of China/i, 'framed', 5, { mat: 'metal', wall: '#b8b8b4' }],
  [/Parkview Square/i, 'framed', 0, { roofline: 'stepped', roofH: 14, wall: '#6b4a3a', trim: '#7a5a48', pattern: 'vertical', win: [0.5, 0.94], glowMode: 'crown', glow: '#ffcf90' }],
  [/South Beach Tower/i, 'sunshade', 4, { glowMode: 'none', trim: '#8a8e92' }],
];

export const isKnown = (name: string) => KNOWN.some((q) => q[0].test(name));
export const knownGlow = (name: string) => { const k = KNOWN.find((q) => q[0].test(name)); return !!k?.[3].glowMode && k[3].glowMode !== 'none'; };

function pickStyle(s: SrcBuilding, h: number, r: Rng): Style {
  const y = s.year || parseInt(s.era ?? '', 10) || 0, m = s.mat ?? s.parts.find((p) => p.mat)?.mat ?? '';
  if (/stone|concrete|granite/.test(m)) return 'framed';
  const pool: Style[] = y && y < 2000 ? ['framed', 'framed', 'framed', 'flush', 'sunshade']
    : y >= 2012 ? ['mullion', 'mullion', 'fins', 'fins', 'sky-garden', 'sunshade', 'flush']
    : y >= 2000 ? ['mullion', 'mullion', 'fins', 'sunshade', 'flush', 'framed']
    : (s.name ? 150 : h) > 140 && h > 100 ? ['framed', 'framed', 'mullion', 'fins', 'flush', 'sunshade'] : ['framed', 'framed', 'mullion', 'flush', 'sunshade', 'fins'];
  const st = r.pick(pool);
  return st === 'sky-garden' && h < 120 ? 'mullion' : st === 'framed' && m === 'glass' ? 'mullion' : st;
}

export function defaultRoofH(kind: Roofline, h: number): number {
  const k: Partial<Record<Roofline, number>> = { crown: 0.07, stepped: 0.12, slanted: 0.13, curved: 0.09, spire: 0.18, pyramidal: 0.16, mansard: 0.1, dome: 0.08 };
  return k[kind] ? Math.round(clamp(h * k[kind]!, 4, 36)) : /gable|hip|sawtooth/.test(kind) ? clamp(h * 0.06, 3, 10) : 0;
}

export function glassDefaults(s: SrcBuilding, h: number, r0: Rng, hint: Override): Partial<Params> {
  const r = new Rng(familySeed(s, r0.s));
  const name = s.name ?? '';
  const known = KNOWN.find((k) => k[0].test(name));
  const guess = pickStyle(s, h, r);
  const d = r.fork(1);
  const style = hint.style !== undefined ? asStyle(hint.style) : known?.[1] ?? guess;
  const L = LOOK[style], use = known && known[1] === style ? known : undefined;
  const pi = r.int(0, L.pal.length - 1);
  const [wall, trim, frame, glass, accent] = L.pal[use ? use[2] : pi].split(' ');
  const hotel = s.type === 'hotel' || /hotel/i.test((s.use ?? '') + name) || /Ritz|Pan Pacific|Ascott|Serviced|Mercure|Shangri|Marriott|Hilton/i.test(name + (s.site ?? ''));
  const civic = /hospital|university|\bcivic\b|\bpublic\b|library/i.test(`${s.type} ${name}`);

  // Multi-part towers already carry their own silhouette.
  let tall = 0, widest = 0;
  for (const q of s.parts) { if (q.y1 > s.h * 0.75) tall++; if (q.y1 > s.h * 0.6) widest = Math.max(widest, area(q.poly)); }
  const low: Roofline = r.pick(['parapet', 'flat'] as const), high = r.pick(L.roofs);
  let roofline: Roofline = tall > 2 || h < 70 || (widest < 400 && h < 120) ? low : high;
  if (h < 110 && /pyramidal|curved|spire/.test(roofline)) roofline = 'parapet';
  if (use?.[3].roofline) roofline = use[3].roofline;
  const crownKind = hint.roofline ?? roofline;

  const extra = r.chance(0.12), small = h < 60, o: Partial<Params> = {
    style, mat: L.mat, pattern: L.pat, floor: L.floor, gf: Math.min(L.gf + r.int(0, 2), h < 60 ? Math.max(4.5, h * 0.2) : 99), bay: L.bay,
    win: L.win, sill: L.sill, recess: L.recess, split: L.split, group: 1, fins: [0, L.fins], ledge: L.ledge,
    wall: jitterHex(wall, r, 4), trim, frame, glass: jitterHex(glass, r, 5), accent, roof: r.pick(['#84827c', '#77787a', '#8e8b84']), roofMat: 'membrane',
    wear: L.wear + r.range(0, 0.1), arcade: r.chance(0.25) ? (small ? 0.6 : 0.8) : small ? 0.6 : L.arcade, base: 'lobby', top: 'auto',
    roofline, roofH: defaultRoofH(crownKind, h),
    lit: r.range(0.32, 0.48), warm: clamp(L.warm + r.range(-0.15, 0.2), 0.1, 0.9),
    glowMode: ((): GlowMode => { const q = r.next(); return h < 90 ? 'none' : q < (/flat|parapet/.test(crownKind) ? 0.45 : 0.7) ? 'crown' : q < 0.85 ? 'edges' : 'none'; })(),
    glow: style === 'framed' ? r.pick(['#ffd9a8', '#f0e6d6', '#ffc070', '#cfe0ff']) : r.pick(['#cfe0ff', '#7fa8ff', '#eef2ff', '#a48cff', '#60d8c8', '#ffc888', '#ff5a48', '#90c0ff']),
    interior: 'office', label: name,
    x: { plant: h > 90 ? L.x[0] + (h > 210 && !use && d.chance(0.4) ? 1 : 0) : 0, terrace: h > 80 ? (L.x[1] || (extra && !use && style !== 'framed' && style !== 'flush' ? 1 : 0)) : 0,
      frit: style === 'mullion' && r.chance(0.3) ? 0.7 : L.x[2],
      canopy: (r.chance(0.25) && s.area > 1500 ? (small ? 2.5 : 9) : small ? 2.5 : L.x[3]), crest: L.crest === 'screen' && r.chance(0.35) ? 'colonnade' : 'auto', glassSide: L.x[4] || (r.chance(0.15) && !use ? 0.25 : 0) },
  };
  if (style === 'framed' && !use) {
    const v = r.int(0, 3);
    if (v === 0) Object.assign(o, { pattern: 'ribbon', bay: 6, win: [0.98, 0.5], sill: 0.28, split: [4, 1] });
    else if (v === 1) Object.assign(o, { pattern: 'punched', win: [0.6, 0.55], sill: 0.25, split: [1, 1] });
    else if (v === 2) Object.assign(o, { pattern: 'vertical', bay: 2.2, win: [0.62, 0.94], sill: 0.03, split: [1, 2] });
    if ((s.mat ?? '') === 'metal' || r.chance(0.25)) o.mat = 'metal';
  }
  const darkGlass = parseInt(glass.slice(1, 3), 16) < 0x40 && parseInt(glass.slice(3, 5), 16) < 0x48;
  // charcoal glass reads best with heavier opaque bands
  if (darkGlass && style === 'mullion') Object.assign(o, { win: [0.98, 0.66], sill: 0.17, x: { ...o.x, frit: 0.15 } });
  if (style === 'sunshade' && !use && !darkGlass && r.chance(0.35)) Object.assign(o, { pattern: 'bands', win: [0.98, 0.5], sill: 0.25 });
  if (L.mat === 'glass' && style !== 'sunshade' && !darkGlass) o.wall = mixHex(o.wall!, shadeHex(o.glass!, 0.75), 0.5);
  if (hotel) Object.assign(o, { interior: 'hotel', floor: 3.4, lit: 0.5, warm: 0.8 });
  if (civic) Object.assign(o, { interior: 'civic', lit: s.type === 'hospital' ? 0.5 : 0.2 });
  if (use) { const { x, ...k } = use[3]; Object.assign(o, k); Object.assign(o.x!, x); }
  if (hint.roofline !== undefined && (!use || hint.roofline !== use[3].roofline)) o.roofH = defaultRoofH(hint.roofline, h);
  else if (use?.[3].roofline && use[3].roofH === undefined) o.roofH = defaultRoofH(use[3].roofline, h);
  // A fitter who only changes the pattern on a glass style gets sensible proportions.
  if (hint.pattern && hint.pattern !== o.pattern && L.mat === 'glass' && !hint.win) {
    if (hint.pattern === 'punched') Object.assign(o, { win: [0.7, 0.6], sill: 0.2 });
    if (hint.pattern === 'ribbon') Object.assign(o, { win: [0.98, 0.62], sill: 0.2 });
    if (hint.pattern === 'bands') Object.assign(o, { win: [0.98, 0.5], sill: 0.25 });
    if (hint.pattern === 'vertical') Object.assign(o, { win: [0.65, 0.94], sill: 0.03 });
  }
  if ((hint.bay ?? 0) >= 4.5 && !hint.split) o.split = [Math.round(hint.bay! / 1.5), 1];
  return o;
}
