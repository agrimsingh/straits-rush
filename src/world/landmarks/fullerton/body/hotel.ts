// The Fullerton Hotel: classical body, colonnades, mansards and turrets.
import { offsetRing, type MeshBuilder } from '../../_kit/kit';
import { H, OUTLINE } from '../plan';
import { base, entablature, loggia, solid } from './facade';
import { BASE, ELEVS, PORTAL, Zone, nearestElev, type Elev } from './layout';
import { Hz, b, box, globe, lod, onElev, rod, setB, with_ } from './model';
import { CANOPY, K } from './palette';
import { flag, porticoTop, terrace, turrets, wingAttic } from './upper';

function entrance(e: Elev) {
  const L = e.L, cx = L / 2;
  if (lod < 2) {
    [0.5, 1.4, 2.4, L - 2.4, L - 1.4, L - 0.5].forEach((x, i) => {
      const y = H.base + 1.0 + (i % 3) * 0.5;
      box(K.iron, x - 0.08, x + 0.08, y - 0.2, y + 0.2, 0, 0.12, 'flr');
      b.strut(K.steel, [x, y, 0.1], [x, y + 2.6, 1.6], 0.03, 4);
      flag(x, y + 2.55, 1.57, 1.3, 1.6, 0.8, -0.6, i);
    });
  }
  // Suspended porte-cochère: a dense steel grid under glass.
  const y = 6.25, D = 11, X0 = -4, X1 = L + 4;
  const S = K.steel;
  with_({ glow: 3 }, () => {
    box(S, X0, X1, y - 0.25, y + 0.2, D - 0.25, D, 'flrtbk');
    for (const x of [X0, X1 - 0.25]) box(S, x, x + 0.25, y - 0.25, y + 0.2, 0, D - 0.25, 'lrtb');
    if (lod === 2) { Hz(S, X0, X1, 0, D, y, false); Hz(S, X0, X1, 0, D, y + 0.1); return; }
    const nx = lod ? 7 : 18, nz = lod ? 4 : 9;
    for (let i = 1; i < nx; i++) { const x = X0 + ((X1 - X0) * i) / nx; box(S, x - 0.06, x + 0.06, y - 0.2, y + 0.12, 0, D - 0.25, 'lrtb'); }
    for (let j = 1; j < nz; j++) { const z = (D * j) / nz; box(S, X0, X1, y - 0.12, y + 0.1, z - 0.05, z + 0.05, 'ftbk'); }
    for (const x of [0.8, 2.6, L - 2.6, L - 0.8]) for (const [dx, z] of [[(x - cx) * 0.5, D - 0.2], [(x - cx) * 0.3, D * 0.55]]) {
      b.strut(S, [x, 13.0, 0.05], [x + dx, y + 0.15, z], 0.035, 4);
      if (!lod) box(S, x - 0.15, x + 0.15, 12.8, 13.2, 0, 0.1, 'flrtb');
    }
  });
  if (lod < 2) Hz(CANOPY, X0, X1, 0, D, y + 0.14);
  if (lod < 2) for (let i = 0; i < 6; i++) for (const z of [3.5, 8]) Hz(K.bulb, X0 + 2 + i * 3.5, X0 + 2.3 + i * 3.5, z, z + 0.3, y - 0.22, false);

  if (!lod) for (const x of [cx - PORTAL.globe, cx + PORTAL.globe]) {
    // Globe on a scrolled iron bracket.
    const y = 3.6, z = BASE.out + 0.08, g = 0.6;
    box(K.iron, x - 0.06, x + 0.06, y - 0.58, y - 0.16, z, z + 0.04);
    b.tube(K.iron, [[x, y - 0.5, z], [x, y - 0.46, z + 0.18], [x, y - 0.36, g - 0.08], [x, y - 0.24, g]], 0.02, { radial: 5, caps: false });
    b.strut(K.iron, [x, y - 0.2, z], [x, y - 0.36, g - 0.08], 0.015, 4);
    rod(K.iron, x, y - 0.26, y - 0.18, g, 0.05);
    b.lathe(K.iron, [[0.03, 0], [0.1, 0.07], [0.11, 0.1]], x, y - 0.24, g, 8);
    globe(K.bulb, x, y, g, 0.18, 10);
  }
}

export function body(g: MeshBuilder) {
  setB(g);
  // Floors of the loggias and the main deck.
  b.shade({ phase: (x, _y, z) => nearestElev(x, z) }, () => {
    b.cap(K.pave, offsetRing(OUTLINE, 0.42), H.base);
    b.cap(K.deck, offsetRing(OUTLINE, lod ? 0.15 : 0.3), H.deck);
  });
  for (const e of ELEVS) onElev(e, () => {
    base(e);
    if (e.zone >= Zone.Colon && e.zone <= Zone.Entry) loggia(e); else solid(e);
    entablature(e);
    if (e.zone === Zone.Colon) terrace(e);
    else if (e.zone === Zone.Portico) porticoTop(e);
    else if (e.zone === Zone.Wing) wingAttic(e);
    else if (e.zone === Zone.Entry) entrance(e);
  });
  turrets();
}
