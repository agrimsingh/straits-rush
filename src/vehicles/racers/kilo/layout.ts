/** Shared landmarks between Kilo's geometry and his runtime motion. Kart space, right side authored. */
import { BONE_POS, type V3 } from '../../core/fit';
import type { ExtraBone } from '../../core/rig';

export const MODE = { enamel: 0, chevron: 1, plate: 2, visor: 3, lamp: 4, drum: 5, braid: 6, grille: 7, metal: 8, rubber: 9, panel: 10 } as const;
/** Lamp channels stored in the aux byte. */
export const LAMP = { left: 0, right: 1, beacon: 2, horn: 3, status: 4 } as const;

export const DRUM: V3 = [0, 0.572, 0.185];
export const DRUM_R = 0.104;
export const HEAD: V3 = [0, 1.02, 0.15];
/** Height of the visor centre line. */
export const VISOR = { y: 1.004 };
export const ANTENNA: V3[] = [[0.07, 1.122, 0.19], [0.074, 1.18, 0.197], [0.078, 1.232, 0.205]];

export interface Ram { id: string; a: string; pa: V3; b: string; pb: V3; r: number }
const S = BONE_POS.upperArmR;

/** Right-side rams; the left side mirrors them. `a` carries the barrel, `b` the rod. */
export const RAMS: Ram[] = [
  // Shoulder actuators from a lug under the chest to the rear of each pauldron.
  { id: 'sh', a: 'chest', pa: [0.176, 0.64, 0.285], b: 'pauldronR', pb: [0.262, 0.735, 0.285], r: 0.014 },
  // Elbow actuators run down the upper arm onto a crank lug on the forearm.
  { id: 'el', a: 'upperArmR', pa: [0.297, 0.673, 0.146], b: 'foreArmR', pb: [0.305, 0.627, 0.063], r: 0.0115 },
  // Waist stabilisers behind the drum.
  { id: 'wa', a: 'hips', pa: [0.08, 0.425, 0.305], b: 'chest', pb: [0.095, 0.68, 0.345], r: 0.013 },
];

const mx = (p: V3): V3 => [-p[0], p[1], p[2]];
export const flipName = (n: string) => n.replace(/R(_|$|\d)/, 'L$1');
export const allRams = (): Ram[] => [...RAMS.map((r) => ({ ...r, id: `ram_${r.id}R` })), ...RAMS.map((r) => ({ ...r, id: `ram_${r.id}L`, a: flipName(r.a), b: flipName(r.b), pa: mx(r.pa), pb: mx(r.pb) }))];

export function kiloExtras(): ExtraBone[] {
  const out: ExtraBone[] = [{ name: 'drum', parent: 'spine', pos: DRUM }];
  out.push({ name: 'ant0', parent: 'head', pos: ANTENNA[0] }, { name: 'ant1', parent: 'ant0', pos: ANTENNA[1] });
  out.push({ name: 'pauldronR', parent: 'clavicleR', pos: S }, { name: 'pauldronL', parent: 'clavicleL', pos: BONE_POS.upperArmL });
  for (const r of allRams()) {
    out.push({ name: `${r.id}_barrel`, parent: r.a, pos: r.pa }, { name: `${r.id}_mouth`, parent: `${r.id}_barrel`, pos: r.pa }, { name: `${r.id}_rod`, parent: r.b, pos: r.pb }, { name: `${r.id}_tip`, parent: `${r.id}_rod`, pos: r.pb });
  }
  return out;
}
/** Barrel length and the rod travel kept inside it, as fractions of the rest length. */
export const BARREL = 0.55, ROD_GAP = BARREL / 2;
