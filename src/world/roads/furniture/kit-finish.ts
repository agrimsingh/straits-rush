// Finishes of the scanned prop kit, shared by geometry and material.
// Vertex uv carries (wear 0..1, height above the ground in metres).

/** Atlas cells: 0 painted metal, 1 bare metal, 2 concrete, 3 rust (wear mask), -1 none. `scale` is the scan's real size in metres. */
export interface Finish { cell: number; rough: number; metal: number; scale: number; bump: number; grime: number }
export const FINISHES = {
  paint: { cell: 0, rough: 0.46, metal: 0.1, scale: 1.0, bump: 0.5, grime: 0.8 },
  iron: { cell: 0, rough: 0.55, metal: 0.35, scale: 1.0, bump: 0.9, grime: 1 },
  galv: { cell: 1, rough: 0.46, metal: 0.55, scale: 2.0, bump: 0.35, grime: 0.6 },
  steel: { cell: 1, rough: 0.3, metal: 0.85, scale: 2.0, bump: 0.3, grime: 0.4 },
  concrete: { cell: 2, rough: 0.9, metal: 0, scale: 3.0, bump: 1.4, grime: 1 },
  plastic: { cell: 0, rough: 0.55, metal: 0, scale: 1.0, bump: 0.3, grime: 0.6 },
  rubber: { cell: 2, rough: 0.85, metal: 0, scale: 3.0, bump: 0.6, grime: 0.3 },
  wood: { cell: 1, rough: 0.72, metal: 0, scale: 1.2, bump: 0.8, grime: 0.5 },
  stone: { cell: 2, rough: 0.62, metal: 0, scale: 1.5, bump: 0.8, grime: 0.8 },
  clay: { cell: 2, rough: 0.85, metal: 0, scale: 1.2, bump: 1.0, grime: 0.9 },
  soil: { cell: 2, rough: 1, metal: 0, scale: 1.0, bump: 1.6, grime: 0 },
  glass: { cell: -1, rough: 0.1, metal: 0.5, scale: 1, bump: 0, grime: 0 },
  glow: { cell: -1, rough: 0.4, metal: 0, scale: 1, bump: 0, grime: 0 },
} satisfies Record<string, Finish>;
export type FinishName = keyof typeof FINISHES;
export const FINISH_NAMES = Object.keys(FINISHES) as FinishName[];
export const FIN = Object.fromEntries(FINISH_NAMES.map((n, i) => [n, i])) as Record<FinishName, number>;
