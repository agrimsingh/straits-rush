/** How each ACT value of the crowd seam moves a relief figure. Node-safe. */
import { ACT } from '../../../world/crowds/shared/contract';
import { armsUp, STYLE, type Style } from './rig';

export interface ActMotion {
  /** Target excitement 0..1 before `energy` scales it. */
  hot: number;
  /** Rhythm used when the figure's limbs allow it. */
  style?: Style;
  /** Multiplier on amplitude. */
  size: number;
  /** Share of idle weight shifting that remains. */
  loose: number;
  /** Added forward lean. */
  lean: number;
  /** 0..1 how closely the head follows karts. */
  follow: number;
  /** Holds the gaze aside, toward a companion. */
  aside: number;
}

const A = (hot: number, o: Partial<ActMotion> = {}): ActMotion => ({ hot, size: 1, loose: 1, lean: 0, follow: 1, aside: 0, ...o });

export const ACT_MOTION: Record<number, ActMotion> = {
  [ACT.watch]: A(0),
  [ACT.cheer]: A(0.8, { style: STYLE.cheer }),
  [ACT.cheerBig]: A(1, { style: STYLE.cheer, size: 1.35 }),
  [ACT.clap]: A(0.75, { style: STYLE.clap }),
  [ACT.film]: A(0.3, { style: STYLE.film, loose: 0.4 }),
  [ACT.selfie]: A(0.3, { style: STYLE.film, loose: 0.4, follow: 0.2, aside: 0.5 }),
  [ACT.wave]: A(0.8, { style: STYLE.wave }),
  [ACT.point]: A(0.6, { style: STYLE.gesture, size: 0.5, lean: 0.05, loose: 0.5 }),
  [ACT.fistPump]: A(0.85, { style: STYLE.pump }),
  [ACT.leanRail]: A(0, { loose: 0.3, lean: 0.06 }),
  [ACT.leanRailFilm]: A(0.25, { style: STYLE.film, loose: 0.25, lean: 0.05 }),
  [ACT.armsFolded]: A(0, { loose: 0.6, lean: -0.02 }),
  [ACT.handsHips]: A(0, { loose: 0.8 }),
  [ACT.talk]: A(0.2, { style: STYLE.gesture, follow: 0.3, aside: 0.8 }),
  [ACT.crouch]: A(0, { loose: 0.3, lean: 0.05 }),
  [ACT.sitGround]: A(0, { loose: 0.4 }),
  [ACT.flag]: A(0.9, { style: STYLE.wave, size: 1.2 }),
  [ACT.drink]: A(0.1, { style: STYLE.gesture, follow: 0.6, size: 0.6 }),
};
export const ACT_COUNT = 19;

/** Excitement asked for by an act and the seam's energy. Without energy the act's own level holds. */
export function actLevel(a: ActMotion, energy: number) {
  if (a.hot >= 0.6) return energy > 0 ? Math.max(0.5, Math.min(1, a.hot * (0.6 + 0.5 * energy))) : a.hot;
  return Math.max(a.hot, energy > 0.6 && a.hot > 0 ? energy * 0.6 : 0);
}

/** The rhythm an act gives a figure whose excited pose has style `own`. */
export function rhythm(own: number, a?: ActMotion) {
  const w = a?.style;
  if (w === undefined || !armsUp(own) || !armsUp(w)) return own;
  return w === STYLE.cheer ? own : w;
}

/** The behaviour layer's ROLE values as acts. */
export const ROLE_ACT = [ACT.watch, ACT.cheer, ACT.cheerBig, ACT.clap, ACT.film, ACT.wave, ACT.fistPump, ACT.point, ACT.flag];
