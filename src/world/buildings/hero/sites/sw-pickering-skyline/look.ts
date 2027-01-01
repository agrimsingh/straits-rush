// Levels and materials of the Central Telephone Exchange.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroSurface, HeroWindow } from '../../api';
import { TUNE } from './baked';
import { Plan } from './kit';

const RING = orient([[-529.1, -303.6], [-491.6, -285.3], [-482.4, -303.9], [-519.9, -322.2]]);
/** The front faces South Canal Road; s runs west from the north-east corner. */
const FRONT = RING.map((a, i) => frameOn(a, RING[(i + 1) % 4])).reduce((m, f) => (f.n[1] < m.n[1] ? f : m));
export const plan = new Plan(FRONT.o, FRONT.t, FRONT.n);
export const LEN = FRONT.len, DEP = 20.75;
export const P = (s: number, d: number): Vec2 => plan.p(s, d);
export const D3 = (s: number, h: number, d: number): Vec3 => plan.dir(s, h, d);
export const face = (s0: number, d0: number, s1: number, d1: number) => plan.face(s0, d0, s1, d1);
export const ring = (pts: Vec2[]): Vec2[] => plan.ring(pts);

export const BAY = 1.5, VW = 0.78, SH = TUNE.sh;
export const SOF = 7.2, ROOF = SOF + SH, CORE_TOP = ROOF + 4.2;
export const FACE = -0.8, END = -0.7, SLOT_D = 1.8, R = 2.8, MARGIN = 3.2;
export const PORTAL = 7.8, PORTAL_D = 5;
export const LAMPW: Hex = '#ffe6c8';
const NIGHT: Hex = '#e4e6ee';

const lit = { glow: TUNE.exGlow, glowColor: NIGHT };
export const tile = (sculpt: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', sculpt, bounce: TUNE.bounce, age: 0.08, wear: 0, ...lit, ...o });
export const farTile = (atlas: string): HeroSurface => ({ mat: 'panel', atlas, rough: 0.55, metal: 0, wear: 0, glow: TUNE.farExGlow, glowColor: NIGHT });
export const farSolid = (tint: Hex): HeroSurface => ({ mat: 'panel', tint, rough: 0.55, metal: 0, detail: 0, wear: 0, glow: TUNE.farExGlow, glowColor: NIGHT });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, detail: 0.1, bounce: TUNE.bounce, ...o });

export const CLAD = tile('clad');
export const CLAD_EDGE = paint(TUNE.clad as Hex, { mat: 'panel', rough: 0.5, metal: 0, detail: 0, wear: 0, ...lit });
export const CORE = tile('core', { mat: 'aluminium', metal: TUNE.coreMetal, bounce: TUNE.bounce + 0.2 });
export const CORE_MID = tile('coref', { mat: 'aluminium', metal: TUNE.coreMetal, bounce: TUNE.bounce + 0.2 });
export const LOUVRE = tile('louvre', { mat: 'louvre', glow: 0, age: 0.2 });
export const POST = paint('#c3c8cc', { rough: 0.4, metal: 0.2 });
export const SLOTW = paint('#9a9fa5', { rough: 0.8, metal: 0, ...lit });
export const FRAME = paint('#3a3d41', { rough: 0.45, metal: 0.4, bounce: 0.3 });
export const DARK = paint('#25272a', { rough: 0.8, detail: 0.05, bounce: 0.3 });
export const SOFFIT: HeroSurface = { mat: 'concrete', tint: '#a3a5a6', rough: 0.85, bounce: 0.7, ao: 0.85 };
export const CONC: HeroSurface = { mat: 'concrete', tint: '#b6b8b9', rough: 0.85, bounce: 0.65, wear: 0.3, age: 0.35 };
export const BLOCK: HeroSurface = { mat: 'tile', sculpt: 'block', bounce: 0.6, age: 0.35 };
export const SHUTTER: HeroSurface = { mat: 'corrugated', sculpt: 'shutter', metal: 0.2, bounce: 0.8, age: 0.3 };
export const STONE: HeroSurface = { mat: 'granite', tint: '#77736e', rough: 0.5, bounce: 0.45, wear: 0.4 };
export const ROOFM: HeroSurface = { mat: 'roof', tint: '#85868a', rough: 0.9, wear: 0.3 };
export const BRONZE: HeroSurface = { mat: 'bronze', tint: '#6e5246', rough: 0.35, metal: 0.45, detail: 0.2, bounce: 0.4, age: 0.15 };
export const UNDER = paint('#6b5446', { bounce: 0.6 });
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#c4c6c6', rough: 0.3, metal: 0.6, bounce: 0.35 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#efe6d6', glow: 1.2, glowColor: LAMPW };

export const VENT = paint('#1f2226', { rough: 0.6, metal: 0, detail: 0, wear: 0, bounce: 0.1 });
export const lobby = (seed: number): HeroWindow => ({ room: 'lobby', tint: '#34383c', lit: 0.35, kelvin: 3800, depth: 7, seed, reflect: 0.45 });
