import { roomCode, scanCode } from './scans';
import type { RoomSet, Scan } from './scans';
import { GLOW_MODES, INTERIORS, MATERIALS, PATTERNS } from './types';
import type { GlowMode, Hex, Interior, Material, Params, Pattern, RoofMat, WallMat } from './types';

export const FACADE_TEXELS = 12;
export const FACADE_FLOATS = FACADE_TEXELS * 4;
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const LUT = new Float32Array(256).map((_, i) => lin(i));

export const matId = (m: Material) => Math.max(0, MATERIALS.indexOf(m));
export const wallMaterial = (m: WallMat): Material => (m === 'glass' ? 'metal' : m);
export const roofMaterial = (m: RoofMat): Material => (m === 'green' ? 'grass' : m);

/** Everything the facade shader needs. Coordinates: u along the wall, v up from `v = 0`, both metres. */
export interface FacadeSpec {
  pattern: Pattern; mat: Material;
  bay: number; floor: number; win: [number, number]; sill: number;
  recess: number; split: [number, number]; group: number;
  wall: Hex; trim: Hex; frame: Hex; glass: Hex; wear: number;
  lit: number; warm: number; glow: Hex; glowMode: GlowMode; interior: Interior;
  groundY: number; height: number; seed: number;
  /** width of the wall this spec is used on, for edge glow; 0 = unknown */
  span?: number;
  /** frame thickness multiplier, default 1 */
  frameW?: number;
  /** 0..1 share of blinds/curtains */
  blinds?: number;
  /** glass reflectivity multiplier, default 1 */
  reflect?: number;
  /** room depth for parallax, metres */
  depth?: number;
  /** per-panel glass wobble 0..1 */
  wobble?: number;
  /** multiplier on night interior emission, default 1 */
  emit?: number;
  /** balustrade drawn by the `balcony` pattern */
  balustrade?: 'glass' | 'solid';
  /** open bays with no glazing or mullions (car park decks) */
  open?: boolean;
  /** width in bays of one tenant zone sharing lights and blinds */
  zone?: number;
  /** number of consecutive floors sharing office occupancy, default 3 */
  floorRun?: number;
  /** 0..1 per-panel tone variation of glazing, default about 0.3 on curtain walls; 0 turns it off */
  panelVar?: number;
  /** 0..1 share of panels carrying scattered frit dashes in the trim colour */
  frit?: number;
  /** one seed for all walls using this spec, for curved runs with continuous u */
  continuous?: boolean;
  /** honour win[1] below 0.8 on the `mullion` pattern */
  freeSpandrel?: boolean;
  /** draw spandrels as reflective coated glass; automatic on dark curtain-wall spandrels, false opts out */
  glassSpandrel?: boolean;
  /** projection of mullion caps from the glass, 0..1 m */
  capDepth?: number;
  /** heavier vertical pier every N bays (2..15); 0 = off. Default about every 12 m on tall towers */
  structure?: number;
  /** every Nth floor (8..31) is an unlit louvred plant floor; 0 = off (default) */
  mechEvery?: number;
  /** -1..1 vertical gradient of glass reflectance; positive brightens toward the top */
  gradient?: number;
  /** 0..1 amount of neighbouring towers in reflections; default more in the downtown core */
  neighbours?: number;
  /** 0..2 multiplier on reveal depth, recess occlusion and reveal shadow, default 1 */
  relief?: number;
  /** 0..2 multiplier on weathering and breakup, default 1 */
  grime?: number;
  /** 0..3 multiplier on `glowMode` glow, default 1 */
  glowK?: number;
  /** 0..1 how strongly lights group into tenant blocks (office, default 0.7) or units (home and hotel, default 0.5) */
  cluster?: number;
  /** 0..1 spread of colour temperature between tenants, default 0.5 */
  tempMix?: number;
  /** plain surfaces sharing this slot ignore `glowMode` */
  plainNoGlow?: boolean;
  /** 0..1 share of glazing covered by irregular, row-staggered opaque strips several bays long, in the trim colour */
  strips?: number;
  /** 0..1 strength of zigzag vertical frames in the trim colour, bending every two floors */
  zigzag?: number;
  /** scanned surface for the wall, tinted to `wall`; 'none' keeps the procedural texture. Default follows `mat` */
  scan?: Scan | 'none';
  /** interior image set seen through the glazing up close; 'none' keeps procedural rooms */
  rooms?: RoomSet | 'none';
  /** false stops core from modelling this facade's windows in the close tier */
  autoRelief?: boolean;
  /** arrangement of distant lit windows at night. Default follows `interior` and `cluster`; 'runs' (long lit bars) is opt-in only */
  nightLayout?: NightLayout;
  /** 0..1 cover of climbing plants grown up the facade from each floor line, default 0 */
  climbers?: number;
  /** 0..1 share of glass reflection taken away from dusk on, for glazing fitted to one building; default 0 */
  duskDim?: number;
}

/** Baked arrangements of distant night windows, in layer order. */
export const NIGHT_LAYOUTS = ['clustered', 'scattered', 'homes', 'runs'] as const;
export type NightLayout = (typeof NIGHT_LAYOUTS)[number];

export function facadeFrom(p: Params, groundY: number, height: number, seed: number, over: Partial<FacadeSpec> = {}): FacadeSpec {
  return {
    pattern: p.mat === 'glass' && p.pattern === 'punched' ? 'grid' : p.pattern, mat: wallMaterial(p.mat),
    bay: p.bay, floor: p.floor, win: p.win, sill: p.sill, recess: p.recess, split: p.split, group: p.group,
    wall: p.wall, trim: p.trim, frame: p.frame, glass: p.glass, wear: p.wear,
    lit: p.lit, warm: p.warm, glow: p.glow, glowMode: p.glowMode, interior: p.interior,
    groundY, height, seed, ...over,
  };
}

const rgbCache = new Map<string, [number, number, number]>();
export function rgbOf(h: Hex): [number, number, number] {
  let c = rgbCache.get(h);
  if (!c) {
    let s = h.charCodeAt(0) === 35 ? h.slice(1) : h;
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const v = Number.isFinite(parseInt(s, 16)) ? parseInt(s, 16) : 0x808080;
    c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    if (rgbCache.size > 20000) rgbCache.clear();
    rgbCache.set(h, c);
  }
  return c;
}

const num = (v: number | undefined, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** Quantise v in [lo, hi] to an integer code of `bits` bits. */
const qz = (v: number | undefined, d: number, lo: number, hi: number, bits: number) => Math.round(Math.min(1, Math.max(0, (num(v, d) - lo) / (hi - lo))) * ((1 << bits) - 1));

/** Share of office windows lit for a `lit` value. */
export function officeShare(lit: number): number {
  if (!(lit > 0)) return 0;
  const x = lit * 0.62;
  const s = 0.065 * Math.min(1, lit / 0.05) + Math.max(0, x - 0.05) * (0.8 + Math.min(0.12, Math.max(0, (x - 0.25) * 0.6)));
  return Math.min(0.7, s <= 0.12 ? s : 0.12 + (s - 0.12) * 0.65);
}

/** Head-on reflectance of the glazing. Follows the authored glass value so near-black, silver and saturated tints stay distinct. */
function glassF0(f: FacadeSpec, gl: number, curtain: boolean, pat: number, inter: number, rk: number): number {
  if (inter >= 3 && inter <= 5) return Math.min(0.5, 0.08 * rk);
  const coat = Math.min(0.6, Math.max(0.035, 0.04 + (gl - 0.03) * 2.0));
  const flush = pat === 4 || pat === 5 || pat === 8;
  const k = curtain ? 1 : flush ? 0.8 : inter === 0 || inter === 6 ? 0.62 : inter === 2 ? 0.55 : 0.45;
  const rkc = rk <= 1 ? rk : 1 + (rk - 1) * 0.5;
  let v = coat * k * rkc;
  if (inter === 8) v = Math.min(v, 0.1) * Math.min(rk, 1);
  return Math.min(0.75, Math.max(0.015, v * (1 - 0.5 * deepOf(f, curtain, pat))));
}
function deepOf(f: FacadeSpec, curtain: boolean, pat: number) {
  if (curtain) return 0;
  const t = Math.min(1, Math.max(0, (Math.max(0, f.recess) + (pat >= 11 ? 1 : 0) - 0.12) / 0.43));
  return t * t * (3 - 2 * t);
}

export function packFacade(f: FacadeSpec, out: Float32Array, o: number) {
  const put = (i: number, a: number, b: number, c: number, d: number) => { const k = o + i * 4; out[k] = a; out[k + 1] = b; out[k + 2] = c; out[k + 3] = d; };
  const col = (i: number, h: Hex, d: number) => { const c = rgbOf(h); put(i, LUT[c[0]], LUT[c[1]], LUT[c[2]], d); };
  const bay = Math.max(0.3, f.bay), pat = Math.max(0, PATTERNS.indexOf(f.pattern)), mat = matId(f.mat), inter = Math.max(0, INTERIORS.indexOf(f.interior));
  const frameW = f.frameW ?? 1, reflect = f.reflect ?? 1;
  const metal = f.mat === 'metal', glassy = (pat === 4 || pat === 5) && (metal || f.mat === 'glass');
  const curtain = glassy || (metal && ((pat === 0 && f.win[0] * f.win[1] > 0.6) || pat === 1 || pat === 8));
  const wc = rgbOf(f.wall), wallL = LUT[Math.round((wc[0] + wc[1] + wc[2]) / 3)];
  // Automatic glass spandrels on curtain walls whose authored spandrel is dark or mid-toned.
  const spg = f.glassSpandrel ?? (glassy && wallL < 0.3 && !f.open && inter !== 7);
  // Extra controls ride in the high bits of small integer fields; the table keeps 12 texels.
  const tall = f.height > 45 && (inter === 0 || inter === 6 || (inter === 2 && curtain));
  const defStruct = tall && pat <= 6 && !f.open && Math.max(1, f.group || 1) === 1 ? Math.max(2, Math.min(15, Math.round(12 / bay))) : 0;
  const struct = Math.round(Math.min(15, num(f.structure, defStruct)));
  const mech = Math.round(Math.min(31, num(f.mechEvery, 0)));
  const nb = f.neighbours === undefined ? 0 : 1 + qz(f.neighbours, 1, 0, 1, 4) * 2;
  const defCap = f.pattern === 'fins' ? 0.35 : curtain ? Math.min(0.3, 0.1 * frameW) : 0.03 * Math.min(frameW, 2);
  const bitsA = (f.continuous ? 1 : 0) | (f.freeSpandrel ? 2 : 0) | (spg ? 4 : 0) | (curtain ? 8 : 0)
    | (qz(f.capDepth, defCap, 0, 1, 6) << 4) | ((struct >= 2 ? struct : 0) << 10) | ((mech >= 8 ? mech : 0) << 14) | (nb << 19);
  // Layout read everywhere: glow(3) plainNoGlow(1) grime(5) glowK(6) duskDim(4)
  const bitsG = Math.max(0, GLOW_MODES.indexOf(f.glowMode)) | (f.plainNoGlow ? 8 : 0) | (qz(f.grime, 1, 0, 31 / 15, 5) << 4) | (qz(f.glowK, 1, 0, 63 / 20, 6) << 9) | (qz(f.duskDim, 0, 0, 1, 4) << 15);
  const bitsB = (f.open ? 1 : 0) | (qz(f.gradient, 0, -1, 16 / 15, 5) << 1) | (qz(f.relief, 1, 0, 31 / 15, 5) << 6)
    | (qz(f.cluster, inter === 0 ? 0.7 : 0.5, 0, 1, 4) << 11) | (qz(f.tempMix, 0.5, 0, 1, 4) << 15)
    | ((f.nightLayout ? NIGHT_LAYOUTS.indexOf(f.nightLayout) + 1 : 0) << 19) | (qz(f.climbers, 0, 0, 1, 2) << 22);
  put(0, bay, Math.max(0.5, f.floor), f.win[0], f.win[1]);
  put(1, f.sill, f.recess, Math.max(1, Math.round(f.split[0])), Math.max(1, Math.round(f.split[1])));
  const gc = rgbOf(f.glass), gl = 0.3 * LUT[gc[0]] + 0.5 * LUT[gc[1]] + 0.2 * LUT[gc[2]];
  col(2, f.wall, pat);
  col(3, f.trim, mat);
  col(4, f.frame, f.wear);
  col(5, f.glass, f.lit);
  // Office occupancy keeps the shape kits were tuned against, eased down at the top so more facade stays dark.
  if (inter === 0) out[o + 23] = officeShare(f.lit);
  col(6, f.glow, bitsG);
  put(7, f.groundY, f.height, (f.seed % 997) + 0.5, f.warm);
  const defBlinds = f.interior === 'office' ? 0.45 : f.interior === 'home' || f.interior === 'hotel' ? 0.7 : 0.15;
  put(8, Math.max(1, Math.round(f.group)), inter, f.span ?? 0, f.blinds ?? defBlinds);
  put(9, frameW, glassF0(f, gl, curtain, pat, inter, reflect), f.depth ?? (f.interior === 'office' ? 7 : f.interior === 'lobby' ? 10 : 4.5), f.wobble ?? (f.interior === 'office' ? 0.5 : 0.2));
  const sc = scanCode(f.scan);
  put(10, f.emit ?? 1, (f.balustrade === 'glass' ? 1 : f.balustrade === 'solid' ? 2 : 0) | (qz(f.strips, 0, 0, 1, 4) << 2) | (qz(f.zigzag, 0, 0, 1, 4) << 6)
    | ((sc & 31) << 10) | (roomCode(f.rooms) << 15) | (f.autoRelief === false ? 1 << 19 : 0) | ((sc >> 5) << 20), bitsB, f.zone ?? 3);
  const defVar = curtain ? 0.35 : inter === 0 ? 0.15 : 0.1;
  put(11, f.floorRun ?? 0, Math.min(1, Math.max(0, num(f.panelVar, defVar))), f.frit ?? 0, bitsA);
}

/** Window layout of a packed facade, matching the shader. Fractions are of one cell. */
export interface FacadeLayout {
  bay: number; floor: number; pat: number; mat: number; inter: number;
  /** opening inside the cell, before grouping */
  x0: number; x1: number; y0: number; y1: number;
  group: number; split: [number, number]; recess: number; relief: number;
  /** half width of a frame bar and projection of its cap, metres */
  frame: number; cap: number;
  curtain: boolean; flush: boolean; glassSpandrel: boolean; openBay: boolean;
  struct: number; mech: number; decorated: boolean; auto: boolean; scan: number;
  wall: Hex; trim: Hex; frameCol: Hex;
  /** the balcony pattern draws a glass balustrade */
  glassBal: boolean; seed: number; wear: number;
}
const toHex = (r: number, g: number, b: number): Hex => '#' + [r, g, b].map((c) => {
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
}).join('');

export function facadeLayout(t: Float32Array, slot: number): FacadeLayout {
  const o = slot * FACADE_FLOATS, A = Math.round(t[o + 47]), B = Math.round(t[o + 42]), C = Math.round(t[o + 41]);
  const bay = t[o], floor = t[o + 1], pat = Math.round(t[o + 11]);
  let wx = t[o + 2], wy = t[o + 3];
  if (pat === 1) wx = Math.max(wx, 0.97);
  if (pat === 2) wy = Math.max(wy, 0.94);
  if (pat === 4) { wx = Math.max(wx, 0.93); wy = Math.max(wy, A & 2 ? 0.3 : 0.8); }
  if (pat === 5) { wx = Math.max(wx, 0.96); wy = Math.max(wy, 0.86); }
  if (pat === 6) { wx = 0.98; wy = Math.min(wy, 0.5); }
  if (pat === 10) wx = wy = 0;
  const sill = pat === 2 || pat === 4 || pat === 5 ? (1 - wy) * 0.5 : Math.min(t[o + 4], 1 - wy);
  wx = Math.min(1, Math.max(0, wx)); wy = Math.min(1, Math.max(0, wy));
  const sx = pat === 1 || pat === 6 ? Math.max(t[o + 6], Math.floor(bay / 1.6)) : t[o + 6], sy = pat === 2 ? Math.max(t[o + 7], 2) : t[o + 7];
  const hex = (i: number) => toHex(t[o + i * 4], t[o + i * 4 + 1], t[o + i * 4 + 2]);
  return {
    bay, floor, pat, mat: Math.round(t[o + 15]), inter: Math.round(t[o + 33]),
    x0: 0.5 - wx / 2, x1: 0.5 + wx / 2, y0: sill, y1: sill + wy, group: t[o + 32], split: [sx, sy],
    recess: Math.max(0, t[o + 5]), relief: ((B >> 6) & 31) / 15,
    frame: B & 1 ? 0 : (pat === 4 ? 0.03 : 0.035) * Math.max(0, t[o + 36]) * (pat === 5 ? 0.5 : 1), cap: ((A >> 4) & 63) / 63,
    curtain: !!(A & 8), flush: pat === 4 || pat === 5 || pat === 8, glassSpandrel: !!(A & 4), openBay: !!(B & 1),
    struct: (A >> 10) & 15, mech: (A >> 14) & 31, decorated: (C & 0x3fc) !== 0 || t[o + 46] > 0 || (B >> 22) > 0, auto: !(C & (1 << 19)), scan: ((C >> 10) & 31) | (((C >> 20) & 3) << 5),
    wall: hex(2), trim: hex(3), frameCol: hex(4),
    glassBal: (C & 3) === 2 ? false : (C & 3) === 1 || Math.round(t[o + 15]) === 6 || t[o + 19] < 0.25, seed: t[o + 30], wear: t[o + 19],
  };
}
