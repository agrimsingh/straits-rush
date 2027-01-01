import type { SignSpec } from '../../_kit/kit';
import type { Part } from '../parts';
import { D3, P3, ROOMS, SHOPS } from './layout';
import bake from './bake';
import { oneFullerton } from './one';
import { SIGN_Y, sideFace } from './rooms';
import { at } from './mesh';

const serif = '"Georgia", "Times New Roman", serif', sans = '"Helvetica Neue", Arial, sans-serif';
const signs: SignSpec[] = SHOPS.map((text, i) => ({ text, color: '#efe8da', glowColor: i % 3 === 2 ? '#ffd9a8' : '#fff0dc', glow: 1.2, heightM: 0.3, font: i % 2 ? sans : serif, weight: 600, spacing: 0.1 }));

export const part: Part = {
  build: (b) => b.bakePart('one', bake, () => oneFullerton(b)),
  signs,
  placeSigns(atlas, idx, lod) {
    if (lod > 0) return;
    for (const r of ROOMS) {
      if (r.sign === undefined) continue;
      const f = sideFace(r, r.open[0]), p = at(f, f.L / 2, SIGN_Y, 0.29), w = P3(p[0], p[1], p[2]), n = D3(f.n[0], 0, f.n[1]);
      atlas.place(idx(r.sign), w[0], w[1], w[2], Math.atan2(-n[0], -n[2]), Math.min(4.8, f.L - 1.4));
    }
  },
};
