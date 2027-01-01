import { defineBuild, SignAtlas } from '../_kit/kit';
import { buildBridges } from './bridges';
import { TOWERS } from './layout';
import { buildSite, SIGNS, type Sign } from './site';
import { buildTower } from './tower';

export default defineBuild({
  build(b, lod) {
    for (const t of TOWERS) buildTower(b, t);
    buildBridges(b);
    const signs: Sign[] = [];
    buildSite(b, signs);
    if (lod > 0) return;
    const atlas = SignAtlas.create(SIGNS.map((text, i) => (i === 0
      ? { text, heightM: 0.6, color: '#f0f0ec', glowColor: '#ffe8c8', glow: 0.8, spacing: 0.15, weight: 600 }
      : i >= 7 ? { text, heightM: 0.4, color: '#e8e8e4', glow: 0.8 } : { text, heightM: 0.45, color: '#2e3a44', glowColor: 'black', glow: 0.1 })));
    if (!atlas) return;
    for (const s of signs) atlas.place(s.i, s.x, s.y, s.z, s.heading, s.w);
    b.add(atlas.mesh());
  },
});
