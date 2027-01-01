// Width of each baked tower cell and its openings [s0, h0, s1, h1], matching the tile baker.
export const CELLS: Record<string, { w: number; ops: number[][] }> = {
  slotL: { w: 4.2, ops: [[1.68, 1.00, 2.52, 2.50]] },
  slotR: { w: 4.5, ops: [[1.16, 1.00, 2.00, 2.50]] },
  small: { w: 1.6, ops: [[0.15, 1.15, 1.45, 2.60]] },
  pair: { w: 5.6, ops: [[0.35, 1.45, 2.60, 2.60], [3.00, 1.45, 5.25, 2.60]] },
  wide: { w: 3.4, ops: [[0.50, 1.20, 2.90, 2.60]] },
  endA: { w: 5.3, ops: [[0.70, 1.20, 3.70, 2.60]] },
  endB: { w: 5.3, ops: [[1.60, 1.20, 4.60, 2.60]] },
  ret: { w: 5.0, ops: [[1.50, 1.30, 3.50, 2.60]] },
  core: { w: 9.0, ops: [[5.58, 1.20, 7.98, 2.60]] },
  back: { w: 3.3, ops: [[0.20, 0.10, 3.10, 2.75]] },
  gap: { w: 2.3, ops: [[0.40, 1.00, 1.90, 2.60]] },
};
