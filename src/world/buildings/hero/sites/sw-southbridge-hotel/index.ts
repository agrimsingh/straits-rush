// 198-210 South Bridge Road: the Terra Hotel block between Mosque Street and Upper Cross Street.
import type { Vec3 } from '../../../core/types';
import { HeroMesh, defineHero } from '../../api';
import type { HeroBuilding, HeroSurface } from '../../api';
import { sculptMesh } from '../../sculpt/api';
import { LEVELS } from './model';

const DIR = 'st-southbridge-c-r1';

const WHITE = new Set(['#ffe2c0', '#ffe6cc']);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Balances the facade wash: the white corner block stays pale and neutral, the painted houses and signs sit lower. */
function calm(s: HeroSurface): HeroSurface {
  if (!s.glow || (s.indoor ?? 0) > 0.3) return s;
  if (!s.mat.startsWith('plaster')) return { ...s, glow: r3(s.glow * 0.88) };
  if (WHITE.has(s.glowColor ?? '')) {
    const tile = typeof s.sculpt === 'string' ? { sculpt: { tile: s.sculpt, ao: 0.6 }, age: 0.1 } : {};
    return { ...s, ...tile, glow: r3(s.glow * 1.5), glowColor: '#eef0f4' };
  }
  return { ...s, glow: r3(s.glow * 0.6), wear: 0.15 };
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-southbridge-hotel',
  replaces: ['w172768839', 'w172768810', 'w172768836'],
  sculpt: `${DIR}/sculpt.json`,
  atlas: { fallback: '#c4c4c2', maxSize: 2048 },
  relief: false, shadowInset: 0.3,
  build({ m, lod }) {
    const L = LEVELS[lod], all = new HeroMesh();
    sculptMesh(all, `${DIR}/lod${lod}.mesh`, { mat: 'plaster' }, {});
    for (const [v0, nv, i0, ni, s] of L.g) {
      m.use(calm(s));
      const slot = m.surfs.indexOf(m.current), base = m.pos.length / 3, start = m.idx.length;
      for (let i = v0 * 3; i < (v0 + nv) * 3; i++) { m.pos.push(all.pos[i]); m.nrm.push(all.nrm[i]); }
      for (let i = v0 * 2; i < (v0 + nv) * 2; i++) m.uv.push(all.uv[i]);
      for (let i = i0; i < i0 + ni; i++) m.idx.push(all.idx[i] - v0 + base);
      m.faces.push({ start, count: ni, surf: slot, win: -1, size: [1, 1] });
    }
    for (const [q, w] of L.w) {
      const c = (i: number): Vec3 => [q[i * 3], q[i * 3 + 1], q[i * 3 + 2]];
      m.window(c(0), c(1), c(2), c(3), w);
    }
    for (const l of L.l) m.light(l);
  },
})];
