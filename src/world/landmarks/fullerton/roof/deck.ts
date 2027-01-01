// Roofscape of the upper storey: seamed metal slopes, clerestory strips, the courtyard skylight and plant.
import type { Surface, Vec3 } from '../../_kit/kit';
import { H, eastF, inFrame, nwF, swF, westF, type Fr, type V } from '../plan';
import { Bx, F, Hz, K, P3, Q, dist, mould, offsetKeep, on, poly, walls, type G } from './geo';
import { CT, RING, SET, WELL, Y } from './layout';
import { R } from './mat';
import { antennas, condenser } from './props';

const y0 = Y.roof;

/** Sloped panel in the current frame, rising from (z0, a) to (z1, c). */
function slope(b: G, s: Surface, x0: number, x1: number, z0: number, a: number, z1: number, c: number, ends = true) {
  const l = Math.hypot(z1 - z0, c - a);
  Q(b, s, [[x0, a, z0], [x1, a, z0], [x1, c, z1], [x0, c, z1]], [0, 1, 0], [[x0, 0], [x1, 0], [x1, l], [x0, l]]);
  if (ends) for (const [x, k] of [[x0, -1], [x1, 1]]) poly(b, R.whiteDim, [[x, y0, z0], [x, y0, z1], [x, c, z1], [x, a, z0]], [k, 0, 0]);
}
/** Cross ribs over a slope, one per structural bay. */
function ribs(b: G, x0: number, x1: number, z0: number, a: number, z1: number, c: number, step = 5.7) {
  if (!b.near) return;
  const n = Math.max(1, Math.round((x1 - x0) / step));
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; b.beam(R.plant, [x, a + 0.03, z0], [x, c + 0.03, z1], 0.12, 0.08); }
}

/** East wing: low outer slope, a louvred clerestory and an upper slope falling to the court. */
function eastWing(b: G) {
  const zo = SET.east - 0.9, zc = -16.0, zi = CT.east + 1.2;
  for (const k of [-1, 1]) {
    const sp = (a: number, c: number): [number, number] => (k < 0 ? [-c, -a] : [a, c]);
    const [x0, x1] = sp(8.6, 42.2);
    slope(b, R.seam, x0, x1, zo, y0 + 0.12, zc, y0 + 0.6);
    K(b, R.whiteDim, x0, x1, y0, y0 + 0.6, zc);
    ribs(b, x0, x1, zo, y0 + 0.12, zc, y0 + 0.6);
    const [c0, c1] = sp(9.6, 35.5), t = y0 + 1.7;
    F(b, R.louvre, c0, c1, y0 + 0.4, t, zc);
    if (b.near) for (let x = c0; x <= c1 + 0.01; x += (c1 - c0) / 18) Bx(b, R.whiteDim, x - 0.05, x + 0.05, y0 + 0.5, t, zc, zc + 0.08, '');
    Bx(b, R.whiteDim, c0 - 0.2, c1 + 0.2, t, t + 0.14, zc - 0.3, zc + 0.35, 'tbk');
    slope(b, R.seam, c0, c1, zc - 0.3, t + 0.1, zi, y0 + 0.8);
    ribs(b, c0, c1, zc - 0.3, t + 0.1, zi, y0 + 0.8);
    K(b, R.clere, c0, c1, y0, y0 + 0.8, zi);
    condenser(b, k * 39, y0, -18.2);
  }
  antennas(b, 40.5, y0 + 0.3, -13.4, 3);
  antennas(b, -40.5, y0 + 0.3, -13.6, 11);
}

/** Flank wing: outer slope and a tall glazed clerestory looking into the court. */
function flank(b: G, f: Fr, out: number, inn: number, x0: number, x1: number, e0: number, e1: number) {
  on(b, f, () => {
    const zo = out - 0.9, zm = inn + 5.6, t = H.top + 2.0;
    slope(b, R.seam, e0, e1, zo, y0 + 0.12, zm, y0 + 0.6);
    K(b, R.whiteDim, e0, e1, y0, y0 + 0.6, zm);
    ribs(b, e0, e1, zo, y0 + 0.12, zm, y0 + 0.6, 5);
    slope(b, R.seam, x0, x1, zm, y0 + 0.6, inn + 0.2, t);
    ribs(b, x0, x1, zm, y0 + 0.6, inn + 0.2, t, 5);
    K(b, R.clere, x0, x1, CT.y, t, inn + 0.2);
    Bx(b, R.whiteDim, x0 - 0.2, x1 + 0.2, t - 0.05, t + 0.2, inn - 0.5, inn + 0.4, 'tbk');
    if (b.near) {
      const n = Math.round((x1 - x0) / 3.6);
      for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; Bx(b, R.whiteDim, x - 0.1, x + 0.1, CT.y, t, inn - 0.1, inn + 0.2, 'kf'); }
    }
  });
}

/** Tall white screen closing the west side of the court. */
export const SCREEN_TOP = H.top + 3.2;
function screen(b: G) {
  const a = WELL[WELL.length - 1], c = WELL[0];
  const [sa] = inFrame(westF, a), [sc] = inFrame(westF, c);
  // Faceted, bowed toward the court.
  const path: V[] = [westF.at(sa - 3.5, -22.6), westF.at(sa + 0.5, -25.2), westF.at(sc - 0.5, -25.2), westF.at(sc + 3.5, -22.6)];
  const back = path.map((p) => { const [s, o] = inFrame(westF, p); return westF.at(s, o + 1.2); });
  const mid = westF.at((sa + sc) / 2, -24);
  for (let i = 0; i < 3; i++) {
    const p = path[i], q = path[i + 1], r = back[i + 1], s = back[i];
    const out: Vec3 = [p[0] - s[0], 0, p[1] - s[1]];
    Q(b, R.screen, [P3(p, CT.y), P3(q, CT.y), P3(q, SCREEN_TOP), P3(p, SCREEN_TOP)], out, [[0, CT.y], [dist(p, q), CT.y], [dist(p, q), SCREEN_TOP], [0, SCREEN_TOP]]);
    Q(b, R.whiteDim, [P3(s, y0), P3(r, y0), P3(r, SCREEN_TOP - 0.3), P3(s, SCREEN_TOP - 0.3)], [-out[0], 0, -out[2]]);
    Q(b, R.seam, [P3(p, SCREEN_TOP), P3(q, SCREEN_TOP), P3(r, SCREEN_TOP - 0.3), P3(s, SCREEN_TOP - 0.3)], [0, 1, 0]);
  }
  for (const i of [0, 3]) Q(b, R.whiteDim, [P3(path[i], y0), P3(back[i], y0), P3(back[i], SCREEN_TOP - 0.3), P3(path[i], SCREEN_TOP)], [path[i][0] - mid[0], 0, path[i][1] - mid[1]]);
  // Roof between the screen and the west parapet.
  on(b, westF, () => {
    // Hipped cover over the west wedge.
    const ring: V[] = [[-4.4, -11.2], [5.2, -11.2], [9.5, -14], [9.5, -23.6], [-11, -23.6], [-11, -19.5]];
    const top: V[] = [[-3, -18], [4, -18], [6, -19.5], [6, -22], [-7.5, -22], [-7.5, -21]];
    ring.forEach((p, i) => {
      const j = (i + 1) % ring.length, q = ring[j];
      Q(b, R.seam, [[p[0], y0 + 0.1, p[1]], [q[0], y0 + 0.1, q[1]], [top[j][0], y0 + 1.1, top[j][1]], [top[i][0], y0 + 1.1, top[i][1]]], [0, 1, 0]);
    });
    b.cap(R.seam, top, y0 + 1.1);
  });
}

function court(b: G) {
  walls(b, R.whiteDim, WELL, CT.y - 0.2, y0, true);
  mould(b, R.whiteDim, WELL, [[0.3, y0], [0.3, y0 + 0.25], [0, y0 + 0.25], [0, y0]]);
  // Low hipped glazing.
  const inner = offsetKeep(WELL, -3.2), lo = CT.y, hi = CT.y + 0.55;
  const uv = (p: Vec3): [number, number] => inFrame(eastF, [p[0], p[2]]);
  WELL.forEach((p, i) => {
    const j = (i + 1) % WELL.length, pts = [P3(p, lo), P3(WELL[j], lo), P3(inner[j], hi), P3(inner[i], hi)];
    Q(b, R.skylight, pts, [0, 1, 0], pts.map(uv));
  });
  poly(b, R.skylight, inner.map((p) => P3(p, hi)), [0, 1, 0], uv);
  if (b.near) {
    // Main rafters across the glazing.
    const hit = (s: number) => {
      let best = 0;
      const w = WELL.map((p) => inFrame(eastF, p));
      w.forEach((p, i) => { const q = w[(i + 1) % w.length]; if ((p[0] - s) * (q[0] - s) <= 0 && p[0] !== q[0]) best = Math.min(best, p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0])); });
      return best;
    };
    for (let s = -21; s <= 21; s += 4.2) {
      const e = Math.abs(s) < 8.2 ? -25.4 : CT.east, w = hit(s);
      if (e - w < 3) continue;
      const at = (o: number, y: number) => P3(eastF.at(s, o), y);
      b.tube(R.plant, [at(e, lo + 0.08), at(e - 3.2, hi + 0.08), at(w + 3.2, hi + 0.08), at(w, lo + 0.08)], 0.09, { radial: 4, caps: false });
    }
  }
}

function plant(b: G) {
  if (b.lod === 2) return;
  // Louvred enclosures on the end decks.
  const pen = (x0: number, x1: number, z0: number, z1: number, h = 1.4) => {
    Bx(b, R.louvre, x0, x1, y0, y0 + h, z0, z1, 'k');
    Bx(b, R.whiteDim, x0 - 0.1, x1 + 0.1, y0 + h, y0 + h + 0.12, z0 - 0.1, z1 + 0.1, 'bk');
    Hz(b, R.seam, x0 - 0.1, x1 + 0.1, z0 - 0.1, z1 + 0.1, y0 + h + 0.12);
  };
  pen(-38, -31, -25.5, -22);
  pen(26.5, 36.5, -27, -22);
  pen(26.5, 33, -32.5, -28.5, 2.2);
  F(b, R.dark, 29, 30, y0, y0 + 2.0, -28.48);
  if (b.near) b.tube(R.steel, [[26.5, y0 + 0.5, -24], [25.2, y0 + 0.5, -24], [25.2, y0 + 0.5, -21.4], [12, y0 + 0.5, -21.4]], 0.12, { radial: 5, caps: false });
}

export function deck(b: G) {
  b.cap(R.membrane, offsetKeep(RING, -0.25), y0, false, [WELL]);
  court(b);
  on(b, eastF, () => { eastWing(b); plant(b); });
  const s0 = inFrame(swF, WELL[0])[0], s1 = inFrame(swF, WELL[1])[0];
  const n0 = inFrame(nwF, WELL[7])[0], n1 = inFrame(nwF, WELL[8])[0];
  flank(b, swF, SET.sw, CT.sw, s0 + 4.5, s1 - 9, 3, 40);
  flank(b, nwF, SET.nw, CT.nw, n0 - 1, n1 - 4, 3, 30);
  screen(b);
}
