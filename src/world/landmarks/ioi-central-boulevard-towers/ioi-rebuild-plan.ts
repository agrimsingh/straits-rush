// Measured levels and tower storeys for the rebuilt IOI shell. Footprints, deck and launch roof follow layout.ts.
import { EAST, L, WEST, type Tower } from './layout';

export const PANE = 1.5;
/** Main podium: skin foot, raised foot over the east plaza, louvre base, first office floor, deck. */
export const LV = { foot: 3.7, raised: 5.4, vent: 12.8, ventHigh: 17.6, office: 20, deck: L.deck, wing: 5.1 };
export const OFFICE = (LV.deck - LV.office) / 2;
export const STOREY = (LV.deck - LV.wing) / 5;
/** West limit of the raised plaza and of the full louvre band. */
export const PLAZA_X = 48.5, VENT_X = -10;

export interface Storey { y: number; h: number; i: number; tall?: boolean }
export interface Shell { t: Tower; base: number; top: number; floors: Storey[]; crown: number; fh: number }

function stack(t: Tower, base: number, top: number, fh: number, runs: [number, number][]): Shell {
  const floors: Storey[] = [];
  let y = base;
  for (const [n, h] of runs) for (let i = 0; i < n; i++) { floors.push({ y, h, i: floors.length, tall: h > fh }); y += h; }
  return { t, base, top, floors, crown: y, fh };
}

/** West Tower 238 m (CTBUH 237.9): L8–L22, two tall floors at L23–24, L25–L48, 12.8 m crown. */
export const WEST_SHELL = stack(WEST, WEST.base, 238, 4.4, [[15, 4.4], [2, 5.3], [24, 4.4]]);
/** East Tower: nine floors from 45 m under a 14 m crown; the roof keeps the launch height. */
export const EAST_SHELL = stack(EAST, 45, EAST.top, 4.55, [[9, 4.55]]);
export const SHELLS = [EAST_SHELL, WEST_SHELL];
