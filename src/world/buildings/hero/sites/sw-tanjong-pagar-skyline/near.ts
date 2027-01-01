// URA Centre East Wing: white panelled offices over open car-park decks, in shared materials.
import type { Building } from '../../../core/types';
import { clad, frames, insetFrame, lamp, ringOf, washed } from './kit';
import type { Kit } from './kit';

const ROOF = clad('#62615c', 0.6, 'roof');
const INNER = washed('#c8c8c4', 0.1, '#e4ecff'), TUBE = lamp('#e8f0ff', 0.9);

export function uraEast(k: Kit, b: Building) {
  const F = frames(b.parts[b.main].poly), W = clad('#dcdedc', 0.9, 'panel'), DECK = 22, TOP = 50;
  for (const f of F) {
    k.pane(f, 0, 0, f.len, 6, 0, { room: 'lobby', lit: 0.7, cell: [6, 6], litShare: 0.7, kelvin: 3800, tint: '#4a6a6a', frame: [0.15, 0.1], frameColor: '#c8ccca' });
    // Car-park decks.
    for (let y = 6; y < DECK; y += 3.2) {
      k.use(W); k.rect(f, 0, y, f.len, y + 1.3);
      if (k.far) { k.use(washed('#50565a', 0.5, '#e4ecff')); k.rect(f, 0, y + 1.3, f.len, y + 3.2); continue; }
      k.use(INNER); k.rect(f, 0, y + 1.3, f.len, y + 3.2, -2.5);
      k.use(W); k.flat(f, 0, f.len, -2.5, 0, y + 3.2, true); k.flat(f, 0, f.len, -2.5, 0, y + 1.3);
      for (let s = 0; s < f.len - 1; s += 8) { k.use(W); k.box(f, s, y + 1.3, -0.6, s + 0.8, y + 3.2, 0, 13); k.use(TUBE); k.rect(f, s + 3.5, y + 2.8, s + 5, y + 3, -2.4); }
    }
    k.pane(f, 0, DECK, f.len, TOP - 2.8, 0, { room: 'office', lit: 0.8, cell: [3, 4.2], litShare: 0.4, kelvin: 4300, tint: '#4a6a6a', frame: [0.35, 0.45], frameColor: '#dcdedc' });
    k.use(W); k.rect(f, 0, TOP - 2.8, f.len, TOP);
    if (!k.far) for (let s = 0; s < f.len - 1; s += 12) k.box(f, s, DECK, 0, s + 1.2, TOP, 0.5, 13);
  }
  k.use(ROOF); k.cap(ringOf(F), TOP);
  k.use(clad('#a8aaa8', 0.8)); k.prism(ringOf(F.map((f) => insetFrame(f, 10))), TOP, TOP + 3.5);
}
