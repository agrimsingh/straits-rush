// District wall colours measured from street photos (`calib.py kit-priors`), for unfitted towers of kits nobody owns.
// District palettes are shrunk halfway to the city-wide one; districts with fewer than five measured buildings use `all`.
import { hashStr, hexToRgb, mixHex, shadeHex } from './geom';
import type { Hex, KitId, Params, SrcBuilding } from './types';

interface Prior { pull: number; trim: number; pal: Record<string, Hex[]> }

export const CALIB_PRIORS: Partial<Record<KitId, Prior>> = {
  hdb: {
    pull: 0.85, trim: 0.93,
    pal: {
      all: ['#c3c4c0', '#d2cfcb', '#d3d2ce', '#d7d5d0', '#d8d4cf'],
      chinatown: ['#c1c3c3', '#d2cfcd', '#d4d3cf', '#d7d4d1', '#d6d5cd'],
      'tanjong-pagar': ['#d4d1c8', '#d0d4d0', '#d4d6d3', '#dcd4cb', '#d8d5cf'],
    },
  },
  condo: {
    pull: 0.65, trim: 1.06,
    pal: {
      all: ['#b4b7b3', '#bebfbb', '#bdc4c5', '#c1c7c5', '#c8ccc9'],
      bugis: ['#aeb3ac', '#b7bbb8', '#b7bfbb', '#bdc2c3', '#bfc6c3'],
      outram: ['#c2c2bc', '#bec8c6', '#c7ccca', '#c7cdc9', '#c9cfca'],
      other: ['#b2b5b7', '#b3b6b4', '#bfc0bd', '#bdc3c5', '#c6c8c7'],
    },
  },
};

const lum = (c: Hex) => { const [r, g, b] = hexToRgb(c); return r * 0.3 + g * 0.59 + b * 0.11; };

/** Pulls a generic tower's wall and light trim toward its district's measured colours. */
export function withPrior(p: Params, s: SrcBuilding, seed: number): Params {
  const P = CALIB_PRIORS[p.kit];
  // Pinnacle@Duxton is being built as a landmark
  if (!P || /pinnacle/i.test(s.name ?? '') || p.mat === 'glass' || p.style === 'lowrise' || p.style === 'walkup') return p;
  const pal = P.pal[s.district] ?? P.pal.all;
  const key = s.site || (p.kit === 'condo' && s.name) || '';
  const target = pal[((key ? hashStr(key) : seed) >>> 0) % pal.length];
  const wall = mixHex(p.wall, target, P.pull);
  // dark feature trim is a design choice of the palette
  const trim = lum(p.trim) < 140 ? p.trim : mixHex(p.trim, shadeHex(wall, P.trim), P.pull);
  return { ...p, wall, trim };
}
