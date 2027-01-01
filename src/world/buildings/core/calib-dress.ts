// Facade detail for hand-fitted calibrated buildings that plain override fields cannot carry.
// An entry applies only while the calibrated override for the building is in force (`x.calibDress`).
import type { Survey } from '../kits/concrete/survey';

export const CALIB_DRESS: Record<string, Survey> = {
  // F1 Pit Building: grey and white bands.
  w49890775: { scheme: 'bands', wall: '#c4c8ca', trim: '#d4d6d8', accent: '#6a7076', glass: '#3a4046', frame: '#8a9094', f0: 0.14, mat: 'metal', scan: 'paint',
    bay: 6, win: [0.97, 0.6], sill: 0.22, split: [4, 1], dep: 0.8, v: 0.9, margin: 0.5, ac: 0, ground: '#b8bcbe', groundMat: 'metal' },
  // Marina Barrage pump house: glazed hall under a grass roof.
  w150819013: { scheme: 'lattice', wall: '#a8a8a2', trim: '#b4b4ae', accent: '#6a6e70', glass: '#3e464a', frame: '#7a7e80', f0: 0.14, mat: 'concrete',
    pat: 'grid', bay: 6, win: [0.92, 0.85], sill: 0.08, split: [3, 1], dep: 0.4, v: 0.5, margin: 0.5, every: 12, pier: 1.2, ac: 0, fx: { blinds: 0 }, ground: '#a0a09a', groundMat: 'concrete', round: true },
};
