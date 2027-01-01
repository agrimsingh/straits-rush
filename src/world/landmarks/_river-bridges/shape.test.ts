import { expect, it } from 'vitest';
import { flippedIn } from './check';
import { bar, bx, disc, iSection, plate, rect, ring, rod, skin, type P3 } from './shape';

it('emits outward faces', () => {
  const s = { color: 0x888888 };
  const r = flippedIn((b) => {
    bx(b, s, 0, 0, 0, 1, 2, 3);
    bar(b, s, [0, 0, 0], [2, 3, 0], 0.3, 0.2, [0, 0, 1], 'full');
    rod(b, s, [0, 0, 0], [1, 2, 3], 0.1); rod(b, s, [0, 0, 0], [0, 4, 0], 0.1, 3);
    ring(b, s, [0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 0.1, 0.1);
    disc(b, s, [0, 0, 0], 1, 1, 'x'); disc(b, s, [0, 0, 0], 1, 1, 'z');
    plate(b, s, rect(2, 2), [rect(1, 1)], 0.2);
    const rows = [0, 1, 2].map((z) => iSection(1, 1).map(([x, y]): P3 => [x, y, z]));
    skin(b, s, rows, { closed: true, hard: true }); skin(b, s, rows.reverse(), { closed: true });
  });
  expect(r.bad).toBe(0);
});
