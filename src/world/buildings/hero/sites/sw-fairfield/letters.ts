// Individually set letters, so that spacing is exact and each character keeps its size on a curve.
import type { Hex } from '../../../core/types';
import type { HeroFrame } from '../../api';
import type { Kit } from './kit';
import { paint } from './look';
import { OUTLINES } from './outlines';

type Box = [number, number, number, number, number];
export type Face = 'bold' | 'serif' | 'condensed' | 'han' | 'hanSerif';
/** Advance and ink bounds [adv, x0, y0, x1, y1] in 1/1000 em, read from the shared glyph pack. */
const G: Record<Face, Record<string, Box>> = {
  bold: { 'F': [547, 87, 0, 499, 714], 'A': [700, 0, 0, 700, 717], 'I': [401, 32, 0, 368, 714], 'R': [661, 83, 0, 664, 714], 'E': [557, 87, 0, 501, 714], 'L': [565, 83, 0, 531, 714], 'D': [733, 83, 0, 679, 714], ' ': [260, 0, 0, 0, 0], 'M': [949, 87, 0, 862, 714], 'T': [581, 21, 0, 560, 714], 'H': [765, 87, 0, 678, 714], 'O': [792, 54, -10, 738, 725], 'S': [557, 46, -10, 519, 724], 'C': [644, 54, -10, 613, 724], 'U': [756, 82, -10, 674, 714] },
  serif: { 'F': [538, 22, 0, 513, 660], 'A': [650, 8, 0, 637, 662], 'I': [301, 22, 0, 279, 660], 'R': [628, 22, 0, 618, 660], 'E': [555, 22, 0, 527, 660], 'L': [540, 22, 0, 517, 660], 'D': [648, 22, 0, 628, 660] },
  condensed: { 'M': [695, 58, 0, 637, 810], 'E': [438, 61, 0, 416, 810], 'T': [438, 12, 0, 426, 810], 'H': [600, 63, 0, 536, 810], 'O': [576, 49, -11, 527, 820], 'D': [573, 61, 0, 525, 810], 'I': [290, 63, 0, 227, 810], 'S': [505, 41, -11, 479, 820], ' ': [250, 0, 0, 0, 0], 'C': [553, 49, -11, 513, 820], 'U': [578, 54, -11, 524, 810], 'R': [583, 61, 0, 546, 810] },
  han: { '衛': [1000, 11, -90, 971, 850], '理': [1000, 24, -58, 975, 807], '公': [1000, 38, -90, 972, 834], '會': [1000, 25, -89, 987, 858], '花': [1000, 35, -89, 975, 850], '菲': [1000, 40, -89, 962, 850], '教': [1000, 17, -94, 980, 850], '堂': [1000, 57, -64, 947, 851] },
  hanSerif: { '卫': [1000, 22, -15, 989, 845], '理': [1000, 10, -59, 995, 844], '公': [1000, 15, -90, 989, 838], '会': [1000, 21, -96, 982, 862], '花': [1000, 14, -93, 979, 854], '菲': [1000, 37, -95, 968, 856], '教': [1000, 12, -95, 993, 853], '堂': [1000, 26, -52, 978, 857] },
};
/** Em units from the baseline to the top of the line, and the unit height that `size` measures. */
const UNIT: Record<Face, [number, number]> = { bold: [0, 714], serif: [0, 660], condensed: [0, 810], han: [-90, 940], hanSerif: [-95, 950] };
const FONT = { bold: 'sans', serif: 'serif', condensed: 'condensed', han: 'sans', hanSerif: 'serif' } as const;

export interface Line { size: number; width: number; color: Hex; glow?: number; face: Face; stretch?: number;
  /** Metres the capitals stand off the wall. */
  depth?: number }

/** Set `t` across `width` metres, centred on `mid`, with its baseline at h. `at` gives the frame for a letter centred at s. */
export function letters(k: Kit, at: (s: number) => [HeroFrame, number], mid: number, h: number, d: number, t: string, o: Line) {
  const g = [...t].map((c) => G[o.face][c]), [base, unit] = UNIT[o.face], u = o.size / unit, ux = u * (o.stretch ?? 1);
  const first = g[0], last = g[g.length - 1];
  let ink = last[3] - first[1]; for (let i = 0; i + 1 < g.length; i++) ink += g[i][0];
  const track = (o.width - ink * ux) / (g.length - 1);
  let pen = mid - o.width / 2 - first[1] * ux;
  [...t].forEach((c, i) => {
    const [adv, x0, y0, x1, y1] = g[i];
    if (x1 > x0) {
      const w = (x1 - x0) * ux, [f, s] = at(pen + ((x0 + x1) / 2) * ux);
      k.sign(f, s - w / 2, h + (y0 - base) * u, s + w / 2, h + (y1 - base) * u, d, c, o.color, o.glow ?? 0.05, FONT[o.face], o.stretch ?? 1);
      const cs = o.depth && k.near ? OUTLINES[o.face]?.[c] : undefined;
      if (cs) {
        // Side walls of the raised letter behind its face.
        k.use(paint(o.color, { rough: 0.45, wear: 0.05, detail: 0.2 }));
        const X = (v: number) => s + (v - (x0 + x1) / 2) * ux, Y = (v: number) => h + (v - base) * u, b = d - o.depth!;
        for (const q of cs) for (let j = 0; j < q.length; j += 2) {
          const n = (j + 2) % q.length, ax = X(q[j]), ay = Y(q[j + 1]), bx = X(q[n]), by = Y(q[n + 1]);
          k.quad(k.p(f, ax, ay, b), k.p(f, bx, by, b), k.p(f, bx, by, d - 0.005), k.p(f, ax, ay, d - 0.005));
        }
      }
    }
    pen += adv * ux + track;
  });
}
export const flat = (f: HeroFrame) => (s: number): [HeroFrame, number] => [f, s];
