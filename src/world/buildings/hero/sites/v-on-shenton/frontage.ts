// Layout of the Shenton Way frontage of V on Shenton. Free of imports, so the planting declaration can read it at
// runtime. Axes as in kit.ts; heights are above GY.
export type UV = [number, number];
export const GY = 4;
export const at = (u: number, v: number): UV => [-403.9357 + u * 0.530268 + v * 0.84783, 617.3775 + u * -0.84783 + v * 0.530268];

export const FACE = -15.8, FLOOR = 1.2, VERGE = 0.15;
export const POT_H = 0.8;

export interface Pot { u: number; v: number; h: number; species: string; crown: number }
/** Dark square planters, each with one tree. */
export const POTS: Pot[] = [
  { u: -13, v: FACE + 0.3, h: 6.2, species: 'young-street-tree', crown: 3.2 }, { u: -27, v: FACE + 0.3, h: 6.4, species: 'young-street-tree', crown: 3.2 },
  { u: -40, v: FACE + 0.3, h: 6.8, species: 'young-street-tree', crown: 3.4 },
  { u: 27.5, v: FACE + 1.6, h: 6.6, species: 'bucida', crown: 4 }, { u: 43.5, v: FACE + 1.6, h: 6.4, species: 'young-street-tree', crown: 3.2 },
  { u: 11.5, v: FACE + 1.6, h: 6.4, species: 'young-street-tree', crown: 3.2 },
];
