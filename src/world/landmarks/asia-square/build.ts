// Asia Square: two stepped glass towers over one shared base.
import { defineBuild, SignAtlas } from '../_kit/kit';
import { fitOn, loadFit, withFit } from './asia-square-fit';
import { ENTRY_X, PZ, WESTIN_X, geoBase } from './asia-square-geo-base';
import { GEO_GAP, geoTower } from './asia-square-geo-tower';
import bake from './bake';
import { GX, HX, HZ, TOWERS, X1, Z0, Z1, cellX, cellZ } from './plan';

const E = -Math.PI / 2, S = Math.PI, N = 0;

export default defineBuild({
  bake: { ...bake, folder: 'asia-square/geo1' },
  async build(b, lod) {
    const all = () => { for (const t of TOWERS) geoTower(b, t); geoBase(b); };
    if (fitOn) { await loadFit(); withFit(b, all); } else all();
    if (lod === 2) return;
    const signs = SignAtlas.create([
      { text: 'citi', heightM: 9, color: '#2c4a8c', weight: 700, glow: 2.5, glowColor: '#e8f0ff' },
      { text: 'WESTIN', heightM: 2.6, color: '#d8d8d4', weight: 600, glow: 2.2, glowColor: '#fff4e4' },
      { text: 'MIZUHO', heightM: 2.6, color: '#d8d8d4', weight: 700, glow: 2.2, glowColor: '#fff4e4' },
      { text: 'KPMG', heightM: 4.2, color: '#2c4a8c', weight: 800, glow: 1.2, glowColor: '#c8d8ff' },
      { text: 'mandiri', heightM: 3.6, color: '#2c4a8c', weight: 700, glow: 1.2, glowColor: '#c8d8ff' },
      { text: 'citi', heightM: 3.4, color: '#2c4a8c', weight: 700, glow: 1.2, glowColor: '#c8d8ff' },
      { text: 'ASIA SQUARE', heightM: 0.6, color: '#e0e0dc', weight: 600, glow: 1, glowColor: '#fff4e4' },
      { text: '8 Marina View', heightM: 0.45, color: '#e0e0dc', weight: 500, glow: 0.8, glowColor: '#fff4e4' },
      { text: '12 Marina View', heightM: 0.45, color: '#e0e0dc', weight: 500, glow: 0.8, glowColor: '#fff4e4' },
    ]);
    if (!signs) return;
    const [t1, t2] = TOWERS;
    const mx = (i: number) => (cellX(i) + cellX(i + 1)) / 2, mz = (t: typeof t1, j: number) => (cellZ(t, j) + cellZ(t, j + 1)) / 2;
    signs.place(0, HX + 0.3, 220, mz(t1, 0), E, 15);
    signs.place(0, mx(2) + GEO_GAP / 2, 220, t1.cz - HZ - 0.3, N, 16);
    signs.place(0, -HX - 0.3, 216, mz(t1, 1), Math.PI / 2, 14);
    signs.place(1, mx(0), 218.3, t2.cz + HZ + 0.3, S, 15);
    signs.place(1, cellX(1) - GEO_GAP + 0.3, 213.5, mz(t2, 1), E, 13);
    signs.place(2, mx(2), 209.8, t2.cz + HZ + 0.3, S, 15);
    signs.place(3, X1 + 0.25, 15, 72, E, 16);
    signs.place(4, 30, 15.5, Z1 + 0.25, S, 22);
    signs.place(5, 20, 15, Z0 - 0.3, N, 10);
    signs.place(6, GX + 8.05, 5.4, -57, E, 10);
    signs.place(6, GX + 8.05, 5.4, 53, E, 10);
    signs.place(7, GX + 0.85, 3.4, -56.25, E, 5);
    signs.place(8, GX + 0.85, 3.4, 53.25, E, 5);
    signs.place(6, ENTRY_X, 6.2, PZ + 0.2, S, 8);
    signs.place(1, WESTIN_X, 3.2, PZ + 0.4, S, 2.6);
    b.add(signs.mesh());
  },
});
