import type { BuildingIndex } from '../../../buildings/api';
import type { Override } from '../../../buildings/core/types';

const quiet = { glowMode: 'none', roofline: 'flat', roofH: 0, wear: 0.1, label: '' } as const;
const plain = { plant: 0, terrace: 0, glassSide: 0, frit: 0.3, canopy: 3 };

/** Frontages restyled after street photos. Visual only. */
export const LOOKS: Record<string, Override> = {
  // 21 Merchant Road: green-blue curtain wall.
  w172021054: { ...quiet, kit: 'glass', style: 'mullion', mat: 'glass', pattern: 'mullion', glass: '#4f9a9c', wall: '#3f7a7c', frame: '#b8c4c4', trim: '#e0e2e0', floor: 4, win: [0.98, 0.8], base: 'lobby', interior: 'office', x: plain },
  // Park Regis: green glass in white framing.
  w699163968: { ...quiet, kit: 'glass', style: 'framed', mat: 'plaster', pattern: 'grid', glass: '#4a8c88', wall: '#e2e3e0', frame: '#8a9898', trim: '#ececea', bay: 4.5, win: [0.86, 0.78], sill: 0.12, split: [3, 2], recess: 0.15, base: 'lobby', interior: 'hotel', label: 'PARK REGIS', x: { ...plain, canopy: 6 } },
  // Havelock II: green glass bands between white cladding.
  w44414594: { ...quiet, kit: 'glass', style: 'framed', mat: 'plaster', pattern: 'ribbon', glass: '#4c948c', wall: '#e0e2e0', frame: '#7c8a8a', trim: '#eaeae8', floor: 3.6, win: [0.98, 0.55], sill: 0.25, base: 'lobby', interior: 'office', top: 'none', roofMat: 'membrane', roof: '#8a8884', x: plain },
  // The Central: pale blue glazing above the white block.
  w934538830: { ...quiet, glass: '#6a8aa8', wall: '#8a9aa8', trim: '#d8dadc', x: plain },
};

/** Replaced by models in structures.ts. */
export const HIDDEN = ['w147104298', 'w739087866'];

export function restyle(b: BuildingIndex): () => void {
  for (const [id, o] of Object.entries(LOOKS)) b.setLook(id, o);
  for (const id of HIDDEN) b.setBuildingOverride(id, { hideVisual: true });
  return () => {
    for (const id of Object.keys(LOOKS)) b.setLook(id, null);
    for (const id of HIDDEN) b.setBuildingOverride(id, null);
  };
}
