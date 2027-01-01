import { TUNES } from './fit';
import type { Tune } from './fit';
import { arcade, chevron } from './north';
import type { Ctx } from './parts';
import { Shell, Table } from './shell';
import type { Vec3 } from './shell';
import { ascott, finlayson, rafflesQuay6 } from './south';

export const ORIGIN: Vec3 = [-140, 0, 0];
export interface Group { name: string; ids: string[]; at: [number, number]; r: number; build: ((c: Ctx) => void)[] }
/** Two groups 200 m apart share one mesh; each picks its own level of detail. */
export const GROUPS: Group[] = [
  { name: 'north', ids: ['w106193388', 'w171999284'], at: [-105, -95], r: 50, build: [arcade, chevron] },
  { name: 'south', ids: ['w47345004', 'w314352312', 'w463857989', 'w47345005', 'w463857986'], at: [-170, 110], r: 40, build: [rafflesQuay6, finlayson, ascott] },
];
export const IDS = GROUPS.flatMap((g) => g.ids);

export interface Span { start: number; count: number }
/** All levels of every group in one vertex buffer; `spans[group][lod]` index into it. */
export function model(tune: Tune = TUNES['1'], groups: Group[] = GROUPS, lods: (0 | 1 | 2)[] = [0, 1, 2]) {
  const t = new Table(), m = new Shell(t, 0, ORIGIN);
  const spans: Span[][] = groups.map((g) => lods.map((lod) => {
    const start = m.idx.length;
    m.lod = lod;
    for (const b of g.build) { m.ao = 1; m.sky = 1; m.aoTop = -1; m.wash = null; b({ m, T: tune, lod }); }
    return { start, count: m.idx.length - start };
  }));
  return { m, spans, tris: lods.map((_, l) => spans.reduce((s, g) => s + g[l].count / 3, 0)) };
}
