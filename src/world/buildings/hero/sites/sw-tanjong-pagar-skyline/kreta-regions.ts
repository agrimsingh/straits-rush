// Generated with the facade atlas: region [u0, v0, u1, v1], size in metres, foot height, emission gain and tint.
import type { Hex } from '../../../core/types';
import type { HeroRect } from '../../api';

export interface Region { r: HeroRect; w: number; h: number; y: number; k: number; g: Hex; cut?: boolean }

export const KRETA = {
  wallA: { r: [0.007812, 0.926758, 0.682617, 0.992188], w: 28.8, h: 2.8, y: 0, k: 0.907, g: '#f9fbff' },
  wallB: { r: [0.007812, 0.845703, 0.682617, 0.911133], w: 28.8, h: 2.8, y: 0, k: 0.3, g: '#f9fbff' },
  wallC: { r: [0.007812, 0.764648, 0.682617, 0.830078], w: 28.8, h: 2.8, y: 0, k: 1.092, g: '#f9fbff' },
  flatA: { r: [0.007812, 0.683594, 0.682617, 0.749023], w: 28.8, h: 2.8, y: 0, k: 0.656, g: '#f9fbff' },
  flatB: { r: [0.007812, 0.602539, 0.682617, 0.667969], w: 28.8, h: 2.8, y: 0, k: 0.661, g: '#f9fbff' },
  slot: { r: [0.698242, 0.926758, 0.735352, 0.992188], w: 1.6, h: 2.8, y: 0, k: 0.3, g: '#f9fbff' },
  soff: { r: [0.007812, 0.544922, 0.682617, 0.586914], w: 28.8, h: 1.8, y: 0, k: 0.3, g: '#f9fbff' },
} satisfies Record<string, Region>;
