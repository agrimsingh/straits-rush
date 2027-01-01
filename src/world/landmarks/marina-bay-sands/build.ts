import { defineBuild, SignAtlas } from '../_kit/kit';
import { loadDeckPhotos } from './deckphoto';
import { PORTE, SOUTH } from './forecourt';
import { hullLamps } from './hull-light-lamps';
import { tagDecks } from './mbs-day-rebuild';
import { podiumSigns } from './podium-signs';
import { buildPodium } from './podium';
import { buildSkyPark } from './skypark';
import towerBake from './towerbake';
import { buildTowers } from './towers';

export default defineBuild({
  async build(b, lod) {
    await loadDeckPhotos(b);
    const towers = () => { buildTowers(b); buildSkyPark(b); hullLamps(b); };
    if (lod === 0) b.bakePart('towers', towerBake, towers); else towers();
    tagDecks();
    buildPodium(b);
    if (lod === 2) return;
    const atlas = SignAtlas.create([{ text: 'MARINA BAY SANDS', heightM: 3, weight: 400, spacing: 0.25 }, { text: 'THE SHOPPES', heightM: 3, weight: 400, spacing: 0.25 }]);
    if (!atlas) return;
    podiumSigns(atlas, 1);
    const p = SOUTH.F.at(0, PORTE.y + 2.2, PORTE.z1 + 0.3), o = SOUTH.F.out;
    if (lod === 0) atlas.place(0, p[0], p[1], p[2], Math.atan2(-o[0], -o[2]), 26);
    b.add(atlas.mesh());
  },
});
