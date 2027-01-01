// Corrections along the race routes where the generated layout disagrees with photographs or drops
// surveyed markings. Merged over `PAINT_SITES`.
import type { PaintSite } from './sites';

export const ROUTE_SITES: Record<string, PaintSite> = {
  // Raffles Boulevard splitting toward Republic Boulevard
  'w174262763:0': { dividers: [[14, 1e3, 2, true]], rows: [[12, ['left', 'left', 'right', 'right']]] },
  'w303311928:0': { left: 'wideWhite', rows: [[4, ['right', 'right']]] },
  'w303311928:1': { left: 'wideWhite' },
  // Raffles Avenue before the Raffles Link split: the box covers two lanes
  'w479565612:0': { box: [37, 48], boxLanes: [2, 4] },
  // Temasek Avenue
  'w46595131:0': { left: 'yellow' },
  // Bayfront Avenue: surveyed white lines along the median
  'w718971944:0': { right: 'white' },
  'w676479279:0': { right: 'white' },
  'w687958772:0': { right: 'white' },
  'w687958773:0': { right: 'white' },
  'w635341765:0': { right: 'white' },
  'w763514665:0': { right: 'white', rows: [[58, ['left+through', null, null]]] },
  // Eu Tong Sen Street: a surveyed one-lane box that straddles two edges
  'w479187682:0': { box: [1, 15], boxLanes: [1, 2] },
  // McCallum Street
  'w633864736:0': { right: 'doubleYellow' },
  // South Canal Road
  'w633299535:0': { left: 'white' },
  // Cecil Street between McCallum Street and Boon Tat Street
  'w661928080:0': { crispZig: true, zigs: [[10, 110, 1, false], [119, 164, 1, false], [10, 102, -1, false], [129, 158, -1, false]] },
  'w459186767:1': { crispZig: true },
};
