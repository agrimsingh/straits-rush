// Tunable levels shared by the three buildings.
export interface Look {
  /** Scale on every baked night wash. */
  wash: number;
  /** Scale on lit rooms. */
  win: number;
  /** Scale on glowing fittings. */
  glow: number;
  sign: number;
  /** Share of Pan Pacific rooms lit. */
  ppLit: number;
  ccLit: number;
  /** How much denser Pan Pacific's rooms are lit above the recess. */
  ppHigh: number;
  /** Scale on each hotel's lit rooms. */
  ppWin: number; ccWin: number;
  /** Night light colour of Pan Pacific's rooms and wash on its crown. */
  ppLight: string; ppCrown: number;
  /** Colour of Pan Pacific's wash, and its scale on the blank walls and on the bands between windows. */
  ppWash: string; ppWall: number; ppBand: number; ppSpill: number;
  /** Multiplier on the wash of each building. */
  pp: number; cc: number; mw: number;
  amber: string;
  /** Night light colour in Conrad's curtain wall and on its stone. */
  amberG: string; ccWash: string;
  pyr: number;
  white: string; glass: string; stone: string; curtain: string; granite: string;
}

export const BASE: Look = {
  wash: 1, win: 1.6, glow: 1, sign: 1,
  ppLit: 0.16, ccLit: 0.36, ppHigh: 1.3, ppWin: 2.3, ccWin: 1.15, ppLight: '#ffd09c', ppCrown: 0.014,
  ppWash: '#f4ece4', ppWall: 1.15, ppBand: 0.7, ppSpill: 1.8,
  amber: '#ffc678', amberG: '#ffbc64', ccWash: '#ffead6',
  pp: 6.8, cc: 6.0, mw: 2.2, pyr: 2.0,
  white: '#d9d9d4', glass: '#454c52', stone: '#cfc0aa', curtain: '#5f8496', granite: '#94736a',
};
export const look: Look = BASE;
