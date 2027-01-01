import { defineBuild, ringEdges, SignAtlas } from '../_kit/kit';
import bake from './bake';
import { grounds } from './grounds';
import { F2, FP, PAVILION, type TowerFrame } from './layout';
import { podium } from './podium';
import { tower1, tower2, tower3 } from './towers';
import { dayAndNightTowers } from './mbfc-rebuild';

export default defineBuild({
  bake,
  build(b) {
    dayAndNightTowers(b, () => { tower1(b); tower2(b); tower3(b); });
    b.shade({ ao: (_x, y) => Math.min(1, 0.7 + Math.max(0, y) / 30) }, () => podium(b));
    grounds(b);
    if (!b.near) return;
    const signs = SignAtlas.create([
      { text: 'MARINA BAY FINANCIAL CENTRE', heightM: 0.7, color: '#e8e6e0', glowColor: '#ffe6c4' },
      { text: 'MARINA BAY LINK MALL', heightM: 1.1, color: '#e8e6e0', glowColor: '#ffe6c4' },
    ]);
    if (!signs) return;
    const put = (i: number, F: TowerFrame, s: number, y: number, t: number, h: number, w: number) => signs.place(i, ...F.at3(s, y, t), h + F.rot, w);
    put(0, F2, 19, 8.2, -12.2, 0, 20);
    const e = ringEdges(PAVILION.ring).reduce((p, q) => (q.n[0] > p.n[0] && q.mid[1] > -30 ? q : p));
    put(1, FP, e.mid[0] + e.n[0] * 0.3, 10.6, e.mid[1] + e.n[1] * 0.3, e.heading, 10);
    b.add(signs.mesh());
  },
});
