/** Vehicles placed by authored content, drawn with the fleet. Visual only: no collision. */
export interface StagedVehicle { cls: number; seed: number; x: number; y: number; z: number; h: number; /** Lamps on and driver inside, waiting in a queue. */ waiting?: boolean }

export const staged: StagedVehicle[][] = [];
export const STAGED_ID_BASE = 990000;

export function stageVehicles(list: StagedVehicle[]): () => void {
  staged.push(list);
  return () => { const i = staged.indexOf(list); if (i >= 0) staged.splice(i, 1); };
}
