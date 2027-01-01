import { setSlot, sharedUniforms, slotIndex } from '../lighting/shared/state';
import { longExpWeight, lxAny, lxParams, LX, lx, lxW } from './config';

if (lxAny) sharedUniforms.uLxP = lxParams;

export function updateLongExp(hours: number, indoor: number, x: number, z: number, fwdX = 0): void {
  const c = Math.min(1, Math.max(0, (-fwdX + 0.1) / 0.6));
  lx.cbd = LX.cbd * c * c * (3 - 2 * c);
  lx.weight = longExpWeight(hours, x, z) * (1 - Math.min(1, Math.max(0, indoor || 0)));
  setSlot(slotIndex('water', 0), lxW('water'), lxW('mbs'), lxW('artscience'), lxW('city'));
  setSlot(slotIndex('water', 1), lxW('sky'), lx.weight);
}

export function lxGrade(L: object): void {
  const w = lxW('grade');
  if (w <= 0) return;
  const o = L as Record<string, number>;
  for (const k in LX.look) o[k] = o[k]! + (LX.look[k]! - o[k]!) * w;
}

export const lxBloom = () => 1 + (LX.bloom - 1) * lxW('glow');
export const lxScatter = () => LX.scatter * lxW('glow');
