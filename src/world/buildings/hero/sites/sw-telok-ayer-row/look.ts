// Plan and materials of Ying Fo Fui Kun and the four shophouses across Cross Street.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { F, Q } from './kit';
import type { Hole } from './kit';

export const G = 4;
export const WARM: Hex = '#ffcf98';

/** The edge of a footprint that starts at `a`, after orienting the ring. */
function edge(ring: Vec2[], a: Vec2): HeroFrame {
  const r = orient(ring), i = r.findIndex((p) => p[0] === a[0] && p[1] === a[1]);
  return F(r[i], r[(i + 1) % r.length]);
}
export const W = (f: HeroFrame, s: number, h: number, d: number): Vec3 => { const [x, z] = Q(f, s, d); return [x, G + h, z]; };
/** Frame turned to face +t (dir 1) or -t of `f`, starting at (s, d). */
export const across = (f: HeroFrame, s: number, d: number, dir: 1 | -1, len = 1): HeroFrame => ({ o: Q(f, s, d), t: [-f.n[0] * dir, -f.n[1] * dir], n: [f.t[0] * dir, f.t[1] * dir], len });

const TEMPLE: Vec2[] = [[-520.2, 51.2], [-501.7, 65], [-494.6, 55.6], [-513.1, 41.8]];
/** Temple front on Telok Ayer Street; s runs north-east from the Cross Street corner. */
export const TF = edge(TEMPLE, [-501.7, 65]);
export const TLEN = 23.08;
/** Temple side on Cross Street; s runs from the back to the front corner. */
export const TS = across(TF, 0, -TLEN, -1, TLEN);

/** Row front; s runs north-east from 116 to the corner of 110. */
export const RF = F([-528.2, 114], [-520, 100.5]);
export const BAYS = [0, 4.29, 8.55, 12.29, RF.len];
export const DEPTH = [23.9, 23.5, 20.6, 19.4];
/** Side of 110 on Cross Street; s runs back from the front corner. */
export const RS = across(RF, RF.len, 0, 1, 19.4);

export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, detail: 0.15, bounce: 0.35, ...o });
export const plaster = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, sculpt: 'plaster', bounce: 0.3, age: 0.25, ...o });
/** Soft lamplight on a wall, strongest at height h. */
export const lit = (s: HeroSurface, glow: number, h: number, r: number, glowColor: Hex = WARM): HeroSurface => ({ ...s, glow, glowColor, wash: [G + h, r] });
export const art = (sculpt: string, glow: number, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#808080', sculpt, wear: 0, weather: 0, bounce: 0.3, ...(glow ? { glow, glowColor: '#ffffff' } : {}), ...o });

/** Glow on the gable of 110 where its mask is full. Six night photos put the upper wall near the level of the
 * service block beside it and the wall under the walkway near twice as bright. */
export const GABLE = 0.06;

export const WOOD: HeroSurface = { mat: 'timber', tint: '#3e2c24', rough: 0.6, detail: 0.4, bounce: 0.4 };
export const IRON: HeroSurface = { mat: 'steel-dark', tint: '#1e1e20', rough: 0.5, metal: 0.5, bounce: 0.3 };
export const GOLD: HeroSurface = { mat: 'bronze', tint: '#c8963a', rough: 0.35, metal: 0.6, bounce: 0.5, glow: 0.12, glowColor: '#ffc060' };
export const STONE: HeroSurface = { mat: 'granite', tint: '#a8a49c', rough: 0.7, detail: 0.4, bounce: 0.4 };
export const TILEF: HeroSurface = { mat: 'terracotta-floor', tint: '#a0603e', rough: 0.6, wear: 0.3, bounce: 0.5 };
export const CLAY: HeroSurface = { mat: 'clay-roof', tint: '#9a5a44', wear: 0.4, bounce: 0.3 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#efe6d6', glow: 1.6, glowColor: WARM };

export const win = (room: HeroWindow['room'], seed: number, l: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room, tint: '#3a3c40', lit: l, kelvin: 3000, depth: 6, seed, reflect: 0.4, ...o });

const px = (x0: number, y0: number, x1: number, y1: number): Hole => [(x0 + 3) / 1024, 1 - (y1 - 3) / 768, (x1 - 3) / 1024, 1 - (y0 + 3) / 768];
export const SIGN = {
  plaque: px(0, 0, 512, 224), doors: px(512, 0, 768, 448), gold: px(896, 0, 1024, 192),
  mugung: px(0, 224, 512, 448), board: px(768, 192, 1024, 448), marukyu: px(0, 448, 512, 640),
  plate: px(0, 640, 256, 704), blade: px(256, 640, 512, 768),
  valance: (i: number) => px(512, 448 + i * 64, 1024, 512 + i * 64),
};
