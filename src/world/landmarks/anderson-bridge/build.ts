import { defineBuild, SignAtlas } from '../_kit/kit';
import bake from './bake';
import { balustrade, deck, SIGN_Z } from './deck';
import { beds, landing } from './landing';
import { deckY, EDGE, GIRDERS, PZ } from './layout';
import { abutment, endMasonry, NAME_D, NAME_Y } from './masonry';
import { braces, truss } from './steel';

export default defineBuild({
  bake,
  build(b, lod) {
    deck(b);
    balustrade(b);
    for (const x of GIRDERS) truss(b, x);
    braces(b);
    for (const e of [-1, 1]) {
      const rot = e > 0 ? 0 : Math.PI;
      b.at(0, 0, 0, rot, () => abutment(b, PZ + 1));
      landing(b, e);
      b.at(0, 0, e * PZ, rot, () => endMasonry(b, e < 0));
    }
    beds(b);
    const signs = lod === 0 ? SignAtlas.create([
      { text: 'ANDERSON BRIDGE', color: '#1c1c1c', heightM: 0.13, font: '"Arial Narrow", Arial, sans-serif', weight: 600, spacing: 0.06, glow: 0, glowColor: 'black' },
      { text: 'ANDERSON BRIDGE', color: '#1c1c1c', heightM: 0.16, font: 'Arial, sans-serif', weight: 700, glow: 0.3, glowColor: '#c06080' },
    ]) : null;
    if (signs) {
      for (const e of [-1, 1]) signs.place(0, 0, NAME_Y, e * (PZ + NAME_D + 0.012), e > 0 ? Math.PI : 0, 1.25);
      for (const s of [-1, 1]) for (const z of SIGN_Z) signs.place(1, s * (EDGE + 0.062), deckY(z) - 0.15, z, s > 0 ? -Math.PI / 2 : Math.PI / 2, 1.4);
      b.add(signs.mesh());
    }
  },
});
