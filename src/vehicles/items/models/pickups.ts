import { Kit, PAT, mat, type KitResult } from '../kit';

export const STEEL = mat(0xc3c7ca, 0.34, 1, { p: PAT.brushed });

export const build = (lod: 0 | 1, size: number, fn: (k: Kit) => void, o?: Parameters<Kit['finish']>[1], density = 1): KitResult => { const k = new Kit(lod); k.density = density; fn(k); return k.finish(size, o); };
