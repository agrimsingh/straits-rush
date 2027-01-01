// Permanent-looking venue structure: a grandstand with a hospitality tier.
import { I, M, S, scaleHex, type Xf } from '../../../lookdev/stretch/dress/geo';
import { ALU, LAMP, Line, board, cloth, conc, galv, girder, paint, rail, rod, type Yard } from './kit';

const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'watch'];
const WARM = 0xffe2c0;
// Interior sets: lobby, cafe, restaurant, meeting.
const ROOMS = [12, 24, 20, 8, 24, 12];

/** Glazed bays set back behind mullions, with a lit room behind each. */
export function glazing(Y: Yard, x0: number, x1: number, y0: number, y1: number, z: number, bay = 3, gain = 1.8, rooms = ROOMS) {
  const g = Y.g, R = Y.rng, n = Math.max(1, Math.round((x1 - x0) / bay)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, dim = R.p(0.12);
    g.m(S.room, dim ? 0x9aa0a8 : 0xffe6cc, dim ? 0.5 : gain * R.r(0.8, 1.2), R.pick(rooms) + R.i(4) + R.r(0.5, 0.95)).panel(a, y0, a + w, y1, z);
  }
  g.flat(0x2c3036, 0.45);
  const m = n * 2;
  for (let i = 0; i <= m; i++) { const x = x0 + ((x1 - x0) * i) / m, t = i % 2 ? 0.035 : 0.07; g.bx(x - t, y0, z, x + t, y1, z + 0.14, 12 | 32); }
  g.bx(x0, y1 - 0.6, z, x1, y1 - 0.54, z + 0.1, 32 | 3); g.bx(x0, y0, z, x1, y0 + 0.1, z + 0.16, 32 | 8);
}

export interface VenueOpts { w: number; side: number; rows?: number; y0?: number; brand?: string; fascia?: string; fill?: number; tier?: boolean }

/**
 * Long grandstand after the bay's permanent stands: a rake of coloured seats under a glazed
 * hospitality tier, closed by a deep lit soffit with a banded fascia.
 */
export function venue(Y: Yard, f: Xf, o: VenueOpts) {
  const g = Y.g, R = Y.rng; g.f = f;
  const { w, side } = o, h = w / 2, rows = o.rows ?? 5, y0 = o.y0 ?? 1.2, run = 0.85, rise = 0.4, up = Line.up(side);
  const brand = o.brand ?? 'b1', fill = o.fill ?? 0.7, tier = o.tier ?? true;
  const D = rows * run + 0.6, top = y0 + (rows - 1) * rise;
  const nb = Math.max(1, Math.round(w / 6)), bw = w / nb, B = (i: number) => -h + i * bw;
  const deck = top + 2.3, ceil = tier ? deck + 2.8 : top + 3.0, back = tier ? -D - 4.2 : -D - 0.4, zf = 0.6;

  // Plinth and rake, bay by bay.
  for (let i = 0; i < nb; i++) {
    const a = B(i), b = B(i + 1);
    conc(g, 0x8f8d87).panel(a, 0, b, y0, 0.05, 0.6, 1);
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * rise, z = -r * run, z1 = r === rows - 1 ? -D : z - run;
      g.flat(0x77797c, 0.7).top(a, z1, b, z, y, 0.75);
      g.flat(0x5d6066, 0.75).panel(a, y - rise, b, y, z + (r ? 0 : 0.06), 0.6, 0.95);
    }
    // Seats in blocks of colour.
    const c = [0xc9a227, 0x2f5fa8, 0xc9a227, 0xa8322c, 0x2f5fa8][(i + (brand.charCodeAt(1) | 0)) % 5];
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * rise, z = -r * run, x0 = a + 0.55, x1 = b - 0.55;
      g.flat(scaleHex(c, R.r(0.9, 1.05)), 0.45);
      g.bx(x0, y + 0.36, z - 0.72, x1, y + 0.43, z - 0.38, 8);
      g.bx(x0, y + 0.43, z - 0.78, x1, y + 0.76, z - 0.73, 8);
      for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.62) {
        if (!R.p(fill)) continue;
        const yaw = R.r(-0.25, 0.25) + up * 0.3;
        if (R.p(r === 0 ? 0.5 : 0.2)) Y.person(f, x, y, z - 0.28, yaw, R.pick(POSES));
        else Y.person(f, x, y, z - 0.5, yaw, R.p(0.35) ? 'sitCheer' : 'sit', 'spectator', 0.43);
      }
      if (r && i) g.flat(0x85878a, 0.7).bx(a - 0.5, y - rise, z, a + 0.5, y - rise / 2, z + run / 2, 8 | 32);
    }
    board(g, Y.img(brand), a + 0.12, 0.12, b - 0.12, Math.min(y0 - 0.1, 0.12 + (bw - 0.24) / 4), 0.14, 0.12);
    // Back wall of the seating.
    paint(g, 0x3d5a86).panel(a, top, b, deck, -D, 0.6, 1);
    if (tier) cloth(g, Y.img(brand), a + 0.9, top + 0.7, b - 0.9, top + 0.7 + (bw - 1.8) / 4.2, -D + 0.02, { em: 0.12, sag: 0 });
    Y.lamp(f.p((a + b) / 2, deck - 0.4, -D + 2.2), 16, 9);
  }
  galv(g); rail(g, [-h, y0, 0.02], [h, y0, 0.02], 1.05, false);
  for (let i = 1; i < nb; i++) { const x = B(i); rod(g, [x, y0 + 0.95, -0.4], [x, top + 0.95, -D + 0.8], 0.03); for (let r = 0; r < rows; r += 2) rod(g, [x, y0 + r * rise, -r * run - 0.4], [x, y0 + r * rise + 0.95, -r * run - 0.4], 0.025); }

  // Open steel flanks: a raker on braced standards under a stepped cheek.
  for (const s of [-1, 1]) {
    const x = s * h;
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * rise, z = -r * run, z1 = r === rows - 1 ? -D : z - run;
      paint(g, 0x3d5a86).bx(x - 0.06, y - rise - 0.1, z1, x + 0.06, y + 0.35, z + 0.02, 8, 0.8);
    }
    g.flat(0x24272c, 0.9).bx(x - s * 0.5 - 0.02, 0, -D, x - s * 0.5 + 0.02, y0, -0.1, 8);
    galv(g, 0xa2a6aa);
    const nk = Math.max(2, Math.round(D / 1.8));
    for (let j = 0; j <= nk; j++) {
      const z = -0.1 - ((D - 0.2) * j) / nk, yt = y0 - 0.3 + (-z / run) * rise;
      g.tube([[x, 0, z], [x, yt, z]], 0.05, 4);
      if (j === nk) continue;
      const z2 = -0.1 - ((D - 0.2) * (j + 1)) / nk, yt2 = y0 - 0.3 + (-z2 / run) * rise;
      rod(g, [x, 0.2, z], [x, yt2 - 0.1, z2], 0.035); rod(g, [x, yt - 0.1, z], [x, 0.2, z2], 0.035);
      rod(g, [x, 0.2, z], [x, 0.2, z2], 0.035);
    }
    galv(g); rod(g, [x, y0 + 1.05, 0], [x, top + 1.05, -D + 0.5], 0.04);
    for (let r = 0; r < rows; r += 2) rod(g, [x, y0 + r * rise, -r * run - 0.2], [x, y0 + r * rise + 1.1, -r * run - 0.2], 0.03);
    // Clad end of the block behind the seating, with a banner and a window.
    const len = -D - back;
    if (len > 2) g.in(f.at(x + s * 0.17, 0, (back - D) / 2, (s * Math.PI) / 2), () => {
      const hw = len / 2;
      g.m(M.corrugated, 0x6f7680).panel(-hw, 0, hw, tier ? ceil : deck, 0, 0.6, 1);
      paint(g, 0x3a4048);
      for (const u of [-hw, 0, hw]) g.bx(u - 0.08, 0, 0, u + 0.08, tier ? ceil : deck, 0.1, 32);
      if (tier) {
        glazing(Y, -hw + 0.4, hw - 0.4, deck + 0.5, ceil - 0.5, 0.02, 3.4, 1.6);
        cloth(g, Y.img(brand), -hw + 0.3, deck - 1.5, hw - 0.3, deck - 1.5 + (len - 0.6) / 4, 0.12, { em: 0.12, sag: 0 });
        paint(g, 0x2c3036).bx(-0.6, 0, 0, 0.6, 2.2, 0.06, 32);
      }
    });
  }
  g.f = f;

  if (tier) {
    // Hospitality floor cantilevered over the back rows.
    const edge = -D + 1.6, glass = -D - 0.6;
    for (let i = 0; i < nb; i++) {
      const a = B(i), b = B(i + 1);
      paint(g, 0xc4c2bb).bx(a, deck - 0.35, back, b, deck, edge, 3, 0.8);
      paint(g, 0xc7a02a).panel(a, deck - 0.33, b, deck - 0.03, edge + 0.012);
      g.glow(LAMP, 4).under(a + 1, edge - 0.9, b - 1, edge - 0.8, deck - 0.36);
      for (let x = a + 0.8; x < b - 0.5; x += R.r(0.9, 1.8)) Y.person(f, x, deck, edge - R.r(0.4, 1.0), R.r(-0.3, 0.3) + up * 0.3, R.pick(POSES));
    }
    glazing(Y, -h, h, deck, ceil, glass, 3, 2.0);
    paint(g, 0xb9b7b0).bx(-h, 0, back, h, deck - 0.35, -D - 0.05, 4 | 8 | 16, 0.6);
    for (const s of [-1, 1]) paint(g, 0x8d8b85).bx(s * h - 0.15, deck, back, s * h + 0.15, ceil, glass + 0.3, 12);
    paint(g, 0x8d8b85).back(-h, deck, h, ceil, back);
    galv(g, 0xc8cbce); rail(g, [-h, deck, edge - 0.08], [h, deck, edge - 0.08], 1.05, false);
    for (const x of [-h, h]) rail(g, [x, deck, edge - 0.08], [x, deck, glass], 1.05, false);
  } else {
    paint(g, 0x8d8b85).bx(-h, 0, back, h, deck, -D - 0.02, 8 | 16, 0.6);
  }

  // Columns on the bay lines and the roof slab.
  for (let i = 0; i <= nb; i++) {
    const x = Math.max(-h + 0.2, Math.min(h - 0.2, B(i)));
    paint(g, 0xc9c7c0);
    if (tier) g.bx(x - 0.16, deck, -D + 1.15, x + 0.16, ceil, -D + 1.47, 12);
    g.bx(x - 0.18, top, -D - 0.1, x + 0.18, tier ? deck - 0.35 : ceil, -D + 0.25, 12);
    // Tapered truss rafter under the soffit.
    galv(g, ALU); girder(g, [x, ceil - 1.0, -D + 1.3], [x, ceil - 0.3, zf - 0.1], [x, ceil - 0.08, -D + 1.3], [x, ceil - 0.08, zf - 0.1], 5, 0.12, 0.06);
  }
  for (let i = 0; i < nb; i++) {
    const a = B(i), b = B(i + 1);
    paint(g, 0xc8c6bf).under(a, back, b, zf, ceil, 0.85);
    g.m(M.roof, 0x6f7378).top(a, back, b, zf, ceil + 0.5);
    for (const z of [-D + 0.4, -1.6]) { g.glow(LAMP, 4.5).under(a + bw * 0.25, z - 0.07, b - bw * 0.25, z + 0.07, ceil - 0.02); }
    Y.lamp(f.p((a + b) / 2, ceil - 1.4, -D + 0.8), 14, 8, WARM);
    Y.lamp(f.p((a + b) / 2, ceil - 1.6, -1.0), 14, 9);
    // Banded fascia.
    paint(g, 0xc8c6bf).bx(a, ceil - 0.3, zf, b, ceil + 0.8, zf + 0.25, 3);
    cloth(g, Y.img(o.fascia ?? brand), a + 0.5, ceil - 0.25, b - 0.5, ceil + 0.75, zf + 0.262, { em: 0.14, sag: 0 });
    paint(g, 0xa52a24).panel(a, ceil - 0.3, a + 0.5, ceil + 0.8, zf + 0.262); g.panel(b - 0.5, ceil - 0.3, b, ceil + 0.8, zf + 0.262);
    if (i % 2 === 0) Y.head(f.at((a + b) / 2, ceil + 1.15, zf, up * 0.35), 0.7, 1.1);
    g.f = f;
  }
  for (const s of [-1, 1]) {
    paint(g, 0x8a8d90).bx(s * h - 0.12, ceil - 0.25, back, s * h + 0.12, ceil + 0.75, zf + 0.25);
    g.in(f.at(s * (h + 0.13), 0, (back + zf) / 2, (s * Math.PI) / 2), () => {
      const L = (zf - back) / 2, n = Math.max(1, Math.round((2 * L) / 3.8)), w = (2 * L) / n;
      for (let i = 0; i < n; i++) cloth(g, Y.img(o.fascia ?? brand), -L + i * w + 0.1, ceil - 0.2, -L + (i + 1) * w - 0.1, ceil + 0.7, 0.01, { em: 0.12, sag: 0 });
    });
    Y.lamp(f.p(s * (h + 4), 5, -D / 2), 30, 12);
  }
  paint(g, 0x8a8d90);
  g.back(-h, ceil, h, ceil + 0.75, back);
  g.f = I;
}
