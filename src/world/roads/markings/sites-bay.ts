// Photographed marking layouts around Marina Bay, merged into `PAINT_SITES`.
import type { PaintSite } from './sites';
import type { ArrowKind } from './styles';

const ALL: [number, number] = [0, 1e3];
const THROUGH: (ArrowKind | null)[] = [null, 'through', 'through', 'through'];

export const BAY_SITES: Record<string, PaintSite> = {
  // Esplanade Drive: the bus lane starts at the Nicoll Highway junction
  'w581766308:0': { bus: 'full', broken: [ALL] },
  // northbound Esplanade Bridge, continuous until shortly before the north end
  'w35037538:0': { bus: 'full', solid: [0, 255], broken: [[255, 1e3]], ticks: true, busText: 10, left: 'doubleYellow' },
  // Raffles Avenue westbound from Bayfront Avenue
  'w633340456:0': { right: 'doubleYellow' },
  'w842953325:0': { solid: ALL, broken: [], right: 'doubleYellow' },
  'w479565608:0': { right: 'doubleYellow', rows: [[5, THROUGH]] },
  'w633340452:0': { right: 'doubleYellow' },
  'w763531722:0': { right: 'doubleYellow' },
  'w767388315:0': { broken: [ALL], right: 'doubleYellow', rows: [[18, [null, 'through', 'through', 'through+right']]] },
  // Raffles Avenue curving away from the Singapore Flyer
  'w479304707:0': { rows: [[10, ['left+through', 'through']], [53, ['left+through', 'through']]] },
};
