// Extra geometry for the high and ultra tiers, added over the baked body.
import type { MeshBuilder } from '../../_kit/kit';
import { H } from '../plan';
import { doors } from './facade';
import { BASE, BAY, ELEVS, TER, Zone, hash, type Elev } from './layout';
import { Hz, b, box, disc, mull, onElev, setB, soft, with_ } from './model';
import { K } from './palette';
import { bouquet, palm, tableLamp } from './rooms';

function baseDetail(e: Elev) {
  const zg = BASE.out - BASE.reveal;
  doors(e).forEach((d, i) => {
    const [x0, x1, y0, y1] = d.h;
    if (y0 > 0.7 || d.kind === 'entry') return;
    const yt = Math.min(y1 - 0.8, y0 + 3.2), w = x1 - x0, n = w > 3.5 ? 4 : 6;
    // Glazing bars in the fanlight, hinges and a door closer.
    for (let k = 1; k < n; k++) { const x = x0 + (w * k) / n; box(K.bronze, x - 0.02, x + 0.02, yt + 0.14, y1 - 0.1, zg, zg + 0.05, 'flr'); }
    box(K.bronze, x0 + 0.1, x1 - 0.1, (yt + y1) / 2, (yt + y1) / 2 + 0.04, zg, zg + 0.045, 'ftb');
    for (const x of [x0 + 0.1, x1 - 0.13]) for (const y of [0.6, 1.7, 2.8]) box(K.steel, x, x + 0.03, y0 + y, y0 + y + 0.14, zg + 0.06, zg + 0.1, 'flr');
    box(K.steel, (x0 + x1) / 2 - 0.2, (x0 + x1) / 2 + 0.2, yt - 0.12, yt - 0.04, zg + 0.06, zg + 0.12);
    // Mat inside the threshold.
    if (d.real && hash(e.i + i) > 0.3) Hz(K.iron, x0 + 0.3, x1 - 0.3, zg + 0.25, zg + 0.7, y0 + 0.008);
    // Keystone over the opening.
    const cx = (x0 + x1) / 2;
    if (!e.hero) box(K.baseTrim, cx - 0.2, cx + 0.2, y1, y1 + 0.55, 0, BASE.out + 0.08);
  });
}

function loggiaDetail(e: Elev) {
  const z = -e.depth, zg = z - BAY.reveal;
  for (const x of e.mids) {
    const x0 = x - e.w / 2, x1 = x + e.w / 2;
    // Finer glazing bars and handles.
    for (const y of [BAY.sill + 1.2, BAY.sill + 1.85]) box(K.frame, x0 + 0.1, x1 - 0.1, y, y + 0.04, zg, zg + 0.04, 'ftb');
    for (let i = 0; i < 3; i++) { const h = x0 + (e.w * (i + 0.85)) / 3; box(K.steel, h, h + 0.03, BAY.sill + 1.0, BAY.sill + 1.3, zg + 0.05, zg + 0.1, 'flr'); }
    // Coffers in the ceiling.
    for (const dz of [0.5]) box(K.inner, x0 - 0.6, x1 + 0.6, H.colTop + 0.28, H.colTop + 0.4, z + dz, z + dz + 0.15, 'fbk');
    if (!e.hero && e.zone === Zone.Colon) {
      // Seating on the side fronts.
      Hz(K.timber, x - 1.6, x + 1.6, z + 0.1, z + 1.6, H.base + 0.03);
      b.cylinder(K.wood, x, H.base + 0.68, z + 0.85, 0.4, 0.05, 12, { bottom: true });
      b.cylinder(K.iron, x, H.base, z + 0.85, 0.04, 0.68, 6, { top: false });
      for (const k of [-1, 1]) { soft(K.cushion, x + k * 0.85, H.base + 0.3, z + 0.85, 0.55, 0.15, 0.55); soft(K.wood, x + k * 1.12, H.base, z + 0.85, 0.1, 0.9, 0.55, 0.04, 1); }
    }
  }
  for (const x of e.cols) {
    // Plinth blocks and a moulded neck ring.
    b.lathe(K.trim, [[e.r * 1.02, 0], [e.r * 1.06, 0.03], [e.r * 1.02, 0.06]], x, H.base + 0.5, e.cz, 24);
  }
}

function entDetail(e: Elev) {
  // Bead course under the corona and guttae over each fitting.
  if (e.zone === Zone.Plain) return;
  for (let x = 0.3; x < e.L - 0.2; x += 0.6) mull(K.bit, x - 0.1, x + 0.1, 18.5, 18.62, 0, 0.05);
}

/** Build the extra tier detail into `g`. */
export function bodyDetail(g: MeshBuilder) {
  setB(g);
  for (const e of ELEVS) onElev(e, () => {
    if (e.f!.tag !== 'nw') baseDetail(e);
    if (e.zone >= Zone.Colon && e.zone <= Zone.Entry) loggiaDetail(e);
    entDetail(e);
  });
}

/** Further dressing for ultra: terrace furniture, ornament and more planting indoors. */
export function bodyUltra(g: MeshBuilder) {
  setB(g);
  for (const e of ELEVS) onElev(e, () => {
    if (e.zone === Zone.Colon) e.mids.forEach((x, i) => {
      const z = TER.wall + 1.1, y = H.deck;
      if (hash(i * 3 + e.i) < 0.35) return;
      b.cylinder(K.wood, x, y + 0.7, z, 0.4, 0.05, 14, { bottom: true });
      b.cylinder(K.iron, x, y, z, 0.04, 0.7, 6, { top: false });
      for (const k of [-1, 1]) {
        soft(K.cushion, x + k * 0.85, y + 0.35, z, 0.5, 0.12, 0.5);
        soft(K.wood, x + k * 1.1, y, z, 0.08, 0.9, 0.5, 0.03, 1);
        soft(K.wood, x + k * 0.85, y, z, 0.4, 0.35, 0.4, 0.05, 1);
      }
    });
    if (e.zone >= Zone.Colon && e.zone <= Zone.Entry) {
      // Rosettes in the roundels.
      for (const x of e.cols) if (x > 0.7 && x < e.L - 0.7 && e.zone === Zone.Colon) {
        disc(K.bit, x, 19.85, 0.22, 0.14, 0.06, 12);
        for (let k = 0; k < 8; k++) { const a = k * 0.785; b.ellipsoid(K.bit, [x + Math.cos(a) * 0.22, 19.85 + Math.sin(a) * 0.22, 0.23], [0.05, 0.05, 0.03], 5, 3); }
      }
    }
    doors(e).forEach((d, i) => {
      if (!d.real || d.kind === 'dim' || d.kind === 'entry' || d.kind === 'lobby' || d.h[2] > 0.7) return;
      const x = (d.h[0] + d.h[1]) / 2, y = d.h[2], zg = BASE.out - BASE.reveal;
      with_({ glow: 0.8, ao: 0.7 }, () => {
        if (hash(e.i * 7 + i) > 0.5) palm(x - 1.7, y, zg - 0.8, 1.0, i + 40);
        else tableLamp(x - 1.6, y, zg - 0.7, 1.4, 1.2);
        if (d.kind === 'lounge') bouquet(x, y + 0.42, zg - 2.82, 0.8);
      });
    });
  });
}
