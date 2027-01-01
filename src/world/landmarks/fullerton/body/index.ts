import type { Part } from '../parts';
import { eastF, southF, westF } from '../plan';
import bake from './bake';
import { bodyDetail, bodyUltra } from './detail';
import { body } from './hotel';

// Gilt letters: gold by day with a dark edge, warm white at night.
const gilt = { color: '#c9982e', glowColor: '#ffd9a0', edge: '#5a4314', font: '"Avenir Next", "Gill Sans", "Helvetica Neue", Arial, sans-serif', weight: 800 };

export const part: Part = {
  build: (b) => b.bakePart('body', bake, () => { body(b); b.detail('high', bodyDetail); b.detail('ultra', bodyUltra); }),
  signs: [
    { ...gilt, text: 'THE FULLERTON HOTEL', heightM: 0.75, spacing: 0.12, glow: 1.4 },
    { ...gilt, text: 'FULLERTON BUILDING', heightM: 0.5, spacing: 0.1, glow: 1.2 },
  ],
  placeSigns(atlas, at, lod) {
    if (lod === 2) return;
    const put = (i: number, f: typeof westF, y: number, o: number, w: number) => { const [x, z] = f.at(0, o); atlas.place(at(i), x, y, z, f.rot + Math.PI, w); };
    put(0, westF, 19.85, 0.12, 11);
    put(0, southF, 19.85, 0.22, 7.5);
    put(1, eastF, 6.0, 0.2, 9);
  },
};
