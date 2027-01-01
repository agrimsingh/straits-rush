// Plan and storey heights of the Airview Building. The Maxwell Road front runs 2.3 m past the coarse mapped tip
// and its end wall turns back toward the lot line, as the photos show.
import { orient } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { F, Q } from './kit';

const SW: Vec2 = [-910.4, 467.8], SE: Vec2 = [-887.6, 472.0], APEX: Vec2 = [-881.1, 432.0], NW: Vec2 = [-900.5, 406.2];
const unit = (a: Vec2, b: Vec2): Vec2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const add = (a: Vec2, t: Vec2, k: number): Vec2 => [a[0] + t[0] * k, a[1] + t[1] * k];
const tp = unit(SE, APEX), tm = unit(APEX, NW);
const nm: Vec2 = [-tm[1], tm[0]], np: Vec2 = [-tp[1], tp[0]];
/** Where the two street fronts would meet. */
export const O = APEX;
/** Point `l` from the apex along a street and `i` inward. */
export const mx = (l: number, i = 0) => add(add(O, tm, l), nm, -i);
export const ps = (l: number, i = 0) => add(add(O, tp, -l), np, -i);

export const LEN_P = Math.hypot(O[0] - SE[0], O[1] - SE[1]);
export const LEN_M = 34.6;
/** How far the northwest end wall falls back per metre inward. */
export const SKEW = 0.85;
export const endM = (i: number) => LEN_M - SKEW * i;
/** Cut back of each wing from the apex, and depth of the returns into the corner recess. */
export const CUT = 5.0, RET = 3.7;
/** Depth of the Maxwell wing at its gable and of the Peck Seah wing. */
export const DEP_M = 8.4, DEP_P = 9.0;

export const PECK: HeroFrame = F(ps(LEN_P), ps(CUT));
export const MAXW: HeroFrame = F(mx(CUT), mx(LEN_M));
export const RET_P: HeroFrame = F(ps(CUT), ps(CUT, RET));
export const RET_M: HeroFrame = F(mx(CUT, RET), mx(CUT));
export const BACKF: HeroFrame = F(ps(CUT, RET), mx(CUT, RET));
export const CHORD: HeroFrame = F(ps(CUT), mx(CUT));
export const GABLE: HeroFrame = F(mx(LEN_M), mx(endM(DEP_M), DEP_M));

/** Ground-floor front of the corner, bowed out from the chord. */
export const BOW = 1.1;
export const bow = (u: number, d = 0) => Q(CHORD, u * CHORD.len, BOW * Math.sin(Math.PI * u) + d);

export const REAR: Vec2 = SW;
export const outline = () => orient([ps(LEN_P), ps(CUT), bow(0.25), bow(0.5), bow(0.75), mx(CUT), mx(LEN_M), mx(endM(DEP_M), DEP_M), SW]);
/** Outline above the ground floor, with the corner recess. */
export const upper = () => orient([ps(LEN_P), ps(CUT), ps(CUT, RET), mx(CUT, RET), mx(CUT), mx(LEN_M), mx(endM(DEP_M), DEP_M), SW]);

// heights above ground
export const FLR = 0.15, STONE = 1.5, SPRING = 3.05, RISE = 0.8, CEIL = 4.2, CORN = 4.55, DECK = 5.0;
export const W2 = 5.75, W2H = 2.55, W3 = 9.75, W3H = 1.95, W3R = 0.32, W4 = 13.55, W4H = 1.6;
export const SLAB = 15.95, TERR = 16.35, PARA = 17.25, W5 = 16.9, W5H = 1.5, EAVE = 19.1;
export const HW = 0.8, REV = 0.3;
export const THICK = 0.55, WALK = 2.7;
/** Projection of the top balcony, setback of the fifth floor and overhang of the eave. */
export const BALC = 1.0, SET5 = 1.1, OVER = 0.9;
