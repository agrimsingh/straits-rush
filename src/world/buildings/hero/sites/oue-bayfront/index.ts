// OUE Bayfront is built offline by facade.py in this folder: photo-derived facade maps on simplified geometry.
import { defineHero, type HeroBuilding } from '../../api';
import { link } from './link';

export const SITE: HeroBuilding[] = [
  defineHero({ id: 'oue-bayfront', replaces: ['w679032154'], prebuilt: 'c1/baked.json', build() {} }),
  defineHero({ id: 'oue-bayfront-link', replaces: ['w407951337'], build: ({ lod, m, b }) => link({ m, lod, g: b[0]?.groundY ?? 4 }) }),
];
