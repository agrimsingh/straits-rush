// Plan positions in metres along the row (see ROW in kit.ts) and heights above ground.
/** Party walls from 227 to 245. */
export const U = [0, 4.53, 9.36, 14.29, 19.4, 24.37, 29.39, 34.4, 39.42, 44.44, 49.14];
export const mid = (i: number) => (U[i] + U[i + 1]) / 2;
export const BACK = -27.6;
export const ARC = 2.5;
/** 237-243, the former OCBC South Branch. */
export const B0 = U[5], B1 = U[9], BW = (B1 - B0) / 4;
export const HB = { open: 3.6, sill: 5.35, head: 7.45, cornice: 8.05, top: 9.4, mid: 10.1, crown: 11.0 };

/** Per unit: arcade head, front wall top, roof eave, ridge, depth of the front block, rear block top. */
export interface Unit { open: number; top: number; eave: number; ridge: number; len: number; rear: number; tile: string }
const bank = (top: number, tile: string): Unit => ({ open: HB.open, top, eave: 8.4, ridge: 10.4, len: 13, rear: 7.4, tile });
export const HU: Unit[] = [
  { open: 3.25, top: 9.0, eave: 8.3, ridge: 10.8, len: 14.5, rear: 7.0, tile: '#8c6a5c' },
  { open: 3.25, top: 9.0, eave: 8.2, ridge: 10.4, len: 13, rear: 7.0, tile: '#82665c' },
  { open: 3.25, top: 9.0, eave: 8.2, ridge: 10.4, len: 13, rear: 7.0, tile: '#8a6658' },
  { open: 3.6, top: 8.6, eave: 7.9, ridge: 9.9, len: 12, rear: 6.8, tile: '#92705e' },
  { open: 3.5, top: 8.9, eave: 7.9, ridge: 10.0, len: 12, rear: 6.8, tile: '#846a60' },
  bank(HB.top, '#8a6658'), bank(HB.mid, '#8e6c5c'), bank(HB.mid, '#88685a'), bank(HB.top, '#82665c'),
  { open: 3.4, top: 12.2, eave: 11.6, ridge: 13.6, len: 12, rear: 10.0, tile: '#8a6658' },
];
export const WELL = 3.5;
