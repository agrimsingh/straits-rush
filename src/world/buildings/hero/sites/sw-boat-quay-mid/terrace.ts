// Riverside dining terraces: a deck along the quay edge under one continuous steel pergola.
import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Shop } from './ground';
import { shift } from './kit';
import type { Kit } from './kit';
import { cloth, lamp, M, paint, S, wood } from './look';
import { signboard } from './parts';
import { bulb, chair, globe, menu, planter, setting, tableTop } from './props';

/** The quay edge in front of 68-75, with its bend opposite 72. */
const SHORE: Vec2[] = [[-393.33, -531.97], [-389.91, -559.91], [-394.31, -577.88]];
/** Metres inland from the water for the river edge and the walkway edge of the deck. */
const OUT = 0.6, DEPTH = 5.2, DECK = 0.08, BASE = -1.7;
/** Trees the city plants inside the deck. */
const TRUNKS: Vec2[] = [[-395.3, -563.7], [-394.6, -573.0]];
/** Height of each bay's frame; neighbouring bays step as in the photographs. */
const RISE = [3.85, 4.3, 3.8, 4.35, 3.9, 4.4, 3.85, 4.25];

const runs = [frameOn(SHORE[0], SHORE[1]), frameOn(SHORE[1], SHORE[2])];
const xz = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
const CUTS = [[0.5, 5.8, 11.1, 16.4, 21.7, 27.0], [1.2, 7.0, 12.4, 17.8]];

/** Frame on the river edge of the bay serving lot `no`, facing the water. */
export function bay(no: number): HeroFrame {
  const i = no - 68, r = i < 5 ? 0 : 1, c = CUTS[r], j = r ? i - 5 : i;
  return shift(runs[r], c[j], -OUT, c[j + 1] - c[j]);
}
export const BAYS = [68, 69, 70, 71, 72, 73, 74, 75].map((no) => {
  const f = bay(no);
  return [xz(f, 0, 0), xz(f, f.len, 0), xz(f, f.len, -DEPTH), xz(f, 0, -DEPTH)];
});

const plinth = S('granite', '#77726a', { wear: 0.7, rough: 0.92, scale: 2, bounce: 0.3 });
const boards = (c: Hex): HeroSurface => S('timber-painted', c, { wear: 0.45, rough: 0.85 });

/** Close the wedge where the two runs meet. */
export function wedge(k: Kit) {
  const a = bay(72), b = bay(73);
  const ring = [xz(a, a.len, 0), xz(b, 0, 0), xz(b, 0, -DEPTH), xz(a, a.len, -DEPTH)];
  k.use(plinth); k.prism(ring, BASE, DECK - 0.02, false);
  k.use(boards('#4a4642')); k.cap(ring, DECK);
}

export function terrace(k: Kit, no: number, o: Shop) {
  const F = bay(no), W = F.len, i = no - 68, r = new Rng(no * 71), lo = RISE[i], col = o.awn ?? '#7c4c48';
  const G = frameOn(xz(F, W, -DEPTH), xz(F, 0, -DEPTH)); // walkway side
  const trunks = TRUNKS.map((p): [number, number] => {
    const x = p[0] - F.o[0], z = p[1] - F.o[1];
    return [x * F.t[0] + z * F.t[1], x * F.n[0] + z * F.n[1]];
  }).filter(([s, d]) => s > -1 && s < W + 1 && d < 1 && d > -DEPTH - 1);
  const clear = (s: number, d: number, m: number) => trunks.every(([a, b]) => Math.hypot(a - s, b - d) > m);

  // Deck on a plinth that fills the lowered riverwalk.
  const sides = 1 | (i === 0 ? 4 : 0) | (i === 7 ? 8 : 0);
  k.use(plinth); k.box(F, 0, BASE, -DEPTH, W, DECK, 0, sides | (k.far ? 0 : 2));
  k.use(boards(i % 2 ? '#4a4642' : '#524a44')); if (k.near) k.fineFloor(F, 0, -DEPTH, W, 0, DECK, false, 1.3); else k.floor(F, 0, -DEPTH, W, 0, DECK);
  if (!k.far) k.box(F, 0, -0.25, 0, W, DECK, 0.04, 17);
  const top = lo - 0.1, low = lo - 0.62;
  if (!k.near) {
    k.use(cloth(col)); k.sheet(F, [0, lo - 0.2, 0], [W, lo - 0.2, 0], [W, lo - 0.2, -DEPTH], [0, lo - 0.2, -DEPTH]);
    if (k.far) return;
    k.use(M.galv);
    for (const s of [0.08, W - 0.08]) for (const d of [0, -DEPTH]) k.box(F, s - 0.05, DECK, d - 0.05, s + 0.05, lo, d + 0.05, 15);
    for (const d of [0, -DEPTH]) for (const y of [top - 0.04, low]) k.box(F, 0, y, d - 0.04, W, y + 0.14, d + 0.04, 3);
  } else {
    k.use(S('granite', '#8a867e', { wear: 0.5, rough: 0.8 })); k.box(G, 0, -0.1, -0.05, W, DECK + 0.03, 0.15, 17);
    k.use(M.galv);
    for (const s of [0.08, W - 0.08]) {
      for (const d of [-0.08, -DEPTH + 0.08]) {
        k.box(F, s - 0.045, DECK, d - 0.045, s + 0.045, lo + 0.2, d + 0.045, 31);
        k.box(F, s - 0.09, DECK, d - 0.09, s + 0.09, DECK + 0.03, d + 0.09);
      }
      k.box(F, s - 0.035, top, -DEPTH, s + 0.035, lo, 0, 60);
      k.box(F, s - 0.03, low, -DEPTH, s + 0.03, low + 0.09, 0, 60);
    }
    for (const d of [-0.08, -DEPTH + 0.08]) {
      k.box(F, 0, top, d - 0.04, W, lo + 0.02, d + 0.04, 51);
      k.box(F, 0, low, d - 0.04, W, low + 0.11, d + 0.04, 51);
    }
    // Scalloped fabric slung between bars that run across the deck.
    const n = 8, tone = shadeHex(col, r.range(0.95, 1.05)), du = (W - 0.2) / n;
    for (let q = 0; q < n; q++) {
      const s0 = 0.1 + q * du, sag = r.range(0.18, 0.24);
      k.use(M.galv); k.rod(k.p(F, s0, lo - 0.06, -0.1), k.p(F, s0, lo - 0.06, -DEPTH + 0.1), 0.022, 3);
      // Leave the canopy open around a trunk.
      if (trunks.some(([a]) => Math.abs(a - (s0 + du / 2)) < 1.1)) continue;
      k.use({ ...cloth(shadeHex(tone, [1, 0.96, 1.03][q % 3]), [0.4, 0.55, 0.45][q % 3]), bounce: 0.3 });
      const row = (d: number, dy = 0) => Array.from({ length: 5 }, (_, x) => k.p(F, s0 + (du * x) / 4, lo - 0.06 - sag * Math.sin((x / 4) * Math.PI) + dy, d));
      k.grid([row(-DEPTH + 0.15), row(-DEPTH / 2, -0.03), row(-0.15)], [0, 1, 0]);
      k.grid([row(-0.15, -0.1), row(-0.15)], [F.n[0], 0, F.n[1]]);
      k.grid([row(-DEPTH + 0.15, -0.1), row(-DEPTH + 0.15)], [-F.n[0], 0, -F.n[1]]);
    }
    // Guard rail on the river side and the open ends.
    k.use(M.iron);
    const rail = (g: HeroFrame, len: number) => {
      k.box(g, 0.1, 1.05, -0.14, len - 0.1, 1.11, -0.08, 51);
      k.box(g, 0.1, 0.3, -0.13, len - 0.1, 0.34, -0.09, 19);
      for (let s = 1.2; s < len - 0.5; s += 1.3) k.box(g, s - 0.025, DECK, -0.135, s + 0.025, 1.05, -0.085, 15);
    };
    rail(F, W);
    if (i === 0) rail(frameOn(xz(F, 0, -DEPTH), xz(F, 0, 0)), DEPTH);
    if (i === 7) rail(frameOn(xz(F, W, 0), xz(F, W, -DEPTH)), DEPTH);
  }

  const drop = o.screen ?? (o.valance ? 0.5 : 0);
  if (drop) {
    const y1 = low, y0 = Math.max(DECK + 0.3, y1 - drop), col2 = o.valance ?? '#d6d3cc';
    k.use(cloth(col2, 0.45));
    if (k.near) {
      // Canvas hanging in soft folds, bellied by the breeze, with weighted hems.
      const N = 28, R = drop > 1 ? 5 : 2, ph = r.range(0, 6), H = y1 - y0;
      const P = (u: number, v: number, lift = 0): Vec3 => {
        const free = 1 - v, fold = Math.sin(u * Math.PI * 7 + ph) * 0.6 + Math.sin(u * Math.PI * 13 + ph * 2) * 0.4;
        const belly = 0.16 * Math.sin(u * Math.PI) * Math.sin(Math.min(1, free * 0.8) * Math.PI);
        return k.p(F, 0.16 + (W - 0.32) * u, y0 + H * v + free * 0.04 * Math.sin(u * 9 + ph), -0.02 + belly + fold * 0.11 * (0.35 + free) + lift);
      };
      const sheet = (v0: number, v1: number, rows: number, lift = 0) => k.grid(Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: N + 1 }, (_, q) => P(q / N, v0 + ((v1 - v0) * j) / rows, lift))), [F.n[0], 0, F.n[1]]);
      const hem = 0.1 / H;
      k.use({ ...cloth(col2, 0.4), bounce: 0.2, glow: 0.1 * (o.level ?? 1), glowColor: o.glow }); sheet(hem, 1 - hem * 0.7, R);
      k.use({ ...cloth(shadeHex(col2, 0.86), 0.6), bounce: 0.3 }); sheet(0, hem, 1); sheet(1 - hem * 0.7, 1, 1);
      if (drop > 1) {
        // Welded seams between panels.
        k.use({ ...cloth(shadeHex(col2, 0.92), 0.5), bounce: 0.2 });
        for (const u of [1 / 3, 2 / 3]) k.grid(Array.from({ length: R + 1 }, (_, j) => [P(u - 0.006, hem + ((1 - hem * 1.7) * j) / R, 0.012), P(u + 0.006, hem + ((1 - hem * 1.7) * j) / R, 0.012)]), [F.n[0], 0, F.n[1]], false);
      }
      k.use(M.galv); k.stick(F, [0.1, y1 - 0.03, -0.08], [W - 0.1, y1 - 0.03, -0.08], 0.05, 6);
    } else k.sheet(F, [0.2, y0, -0.04], [W - 0.2, y0, -0.04], [W - 0.2, y1, -0.04], [0.2, y1, -0.04], [F.n[0], 0, F.n[1]]);
  }

  // Tenant boards hang from the frame.
  if (o.sign && !k.far) {
    const [name, asp] = o.sign, ht = asp < 5 ? 0.6 : 0.48, half = Math.min(W / 2 - 0.5, (ht * asp) / 2);
    signboard(k, G, W / 2 - half, low - ht, W / 2 + half, low, -0.08, name, o.bg, 1.3);
    if (!drop) signboard(k, F, W / 2 - half, low - ht, W / 2 + half, low, -0.08, name, o.bg, 1.3);
  }
  if (!k.near) return;

  // String lighting under the frame.
  const cols: Hex[] = ['#9a5a50', '#c8b48a', '#5a7088', '#b09058', '#6a7e64'];
  const party: Hex[] = ['#ff6a50', '#ffc060', '#70c080', '#6090ff', '#ff80c0'];
  const style = o.lights ?? 'festoon', lv = o.level ?? 1;
  const cord = (p: [number, number], q: [number, number], sag: number, n: number, fn: (g: HeroFrame, h: number, j: number, Q: (u: number) => Vec3, u: number) => void, y = low - 0.05) => {
    if (trunks.some(([a, b]) => Math.min(Math.hypot(a - p[0], b - p[1]), Math.hypot(a - q[0], b - q[1]), Math.hypot(a - (p[0] + q[0]) / 2, b - (p[1] + q[1]) / 2)) < 1.0)) return;
    const Q = (u: number): Vec3 => k.p(F, p[0] + (q[0] - p[0]) * u, y - sag * Math.sin(u * Math.PI), p[1] + (q[1] - p[1]) * u);
    k.use(M.iron); for (let j = 0; j < 4; j++) k.rod(Q(j / 4), Q((j + 1) / 4), 0.012, 3);
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) / n, [x, yy, z] = Q(u);
      fn({ o: [x, z], t: F.t, n: F.n, len: 1 }, yy - k.g, j, Q, u);
    }
  };
  const along = (d: number): [[number, number], [number, number]] => [[0.1, d], [W - 0.1, d]];
  if (o.bunting) for (const d of [-0.3, -DEPTH + 0.3]) cord(...along(d), 0.3, 12, (g, h, j, Q, u) => {
    k.use(cloth(cols[j % 5], 0.2));
    const T: Vec3[] = [Q(u - 0.022), Q(u + 0.022), k.p(g, 0, h - 0.24, 0)];
    k.polyT(T, [F.n[0], 0, F.n[1]]); k.polyT(T, [-F.n[0], 0, -F.n[1]]);
  });
  if (style === 'festoon') for (const d of [-0.7, -DEPTH / 2, -DEPTH + 0.7]) cord(...along(d), 0.3, 9, (g, h) => bulb(k, g, 0, h - 0.08, 0, o.glow, 1.2));
  else if (style === 'zigzag') for (let j = 0; j < 4; j++) cord([0.15 + ((W - 0.3) * j) / 4, j % 2 ? -DEPTH + 0.2 : -0.3], [0.15 + ((W - 0.3) * (j + 1)) / 4, j % 2 ? -0.3 : -DEPTH + 0.2], 0.25, 8, (g, h) => bulb(k, g, 0, h - 0.05, 0, '#ffb870', 0.8));
  else if (style === 'colour') for (const d of [-0.8, -2.6, -DEPTH + 0.8]) cord(...along(d), 0.35, 10, (g, h, j) => bulb(k, g, 0, h - 0.07, 0, party[j % 5], 1.1));
  else if (style === 'curtain') {
    for (const d of [-1.6, -3.6]) cord(...along(d), 0.2, 8, (g, h) => bulb(k, g, 0, h - 0.06, 0, o.glow));
    // Drops of small bulbs along the walkway edge.
    for (let s = 0.4; s < W - 0.3; s += 0.45) { const len = 0.3 + 0.35 * Math.abs(Math.sin(s * 1.7)); for (let y = 0.08; y < len; y += 0.16) bulb(k, F, s, low - y, -DEPTH + 0.12, '#ffd8a0', 0.6); }
  } else if (style === 'pendant') {
    for (const [s, d] of [[W * 0.27, -1.3], [W * 0.73, -1.3], [W * 0.27, -3.6], [W * 0.73, -3.6]]) if (clear(s, d, 1)) globe(k, F, s, 2.6, d, lo - 0.1, o.glow, 0.14);
    cord(...along(-DEPTH + 0.3), 0.15, 12, (g, h) => bulb(k, g, 0, h - 0.04, 0, '#ffc890', 0.7));
  } else {
    k.use(lamp(o.glow, 1.1)); for (const d of [-0.14, -DEPTH + 0.14]) k.box(F, 0.2, low - 0.04, d - 0.02, W - 0.2, low, d + 0.02, 35);
    cord([0.2, -0.3], [W - 0.2, -DEPTH + 0.3], 0.3, 12, (g, h, j) => bulb(k, g, 0, h - 0.06, 0, j % 3 ? o.glow : '#ff9a60'));
  }
  for (const u of [0.3, 0.7]) k.light(k.p(F, W * u, low - 0.3, -DEPTH / 2), style === 'colour' && u > 0.5 ? '#ffb0a0' : o.glow, 1.1 * lv, 4.5);
  if (o.live) k.light(k.p(F, W / 2, 2.8, -DEPTH - 0.6), o.glow, 0.9 * lv, 8, [G.n[0] * 0.4, -1, G.n[1] * 0.4], 1.0, true);
  else if (o.spill) k.spill(k.p(G, W / 2, 2.8, 0.6), o.glow, 1.0, 8);

  // Service station on the walkway side.
  const st = i % 2 ? 0.7 : W - 0.7;
  if (clear(st, -DEPTH + 0.5, 1.2)) {
    k.use(wood('#5e4a3a')); k.bevel(F, st - 0.45, DECK, -DEPTH + 0.25, st + 0.45, 1.05, -DEPTH + 0.75, 0.03, 31);
    k.use(paint('#b8b4ac')); k.box(F, st - 0.5, 1.05, -DEPTH + 0.2, st + 0.5, 1.1, -DEPTH + 0.8, 63);
    k.use(paint('#e0dcd4')); k.post(F, st - 0.2, -DEPTH + 0.5, 0.12, 1.1, 1.25, 7); k.use(paint('#4a6a4a')); k.post(F, st + 0.2, -DEPTH + 0.5, 0.04, 1.1, 1.38, 5, 0.02);
  }
  if (o.menu) menu(k, G, i % 2 ? W - 0.6 : 0.6, 0, 0.45, o.menu, r.range(-0.3, 0.3), i === 3 || i === 6);
  else if (clear(0.5, -0.5, 1)) planter(k, F, W - 0.45, DECK, -DEPTH + 0.4);

  const kind = o.kind ?? 'cloth', tops = [0, 1, 2].map((v) => tableTop(k, o.top2, kind, false, v, o.over)), seat = chair(k, o.seat, o.tub), mix = (o.seats ?? []).map((c) => chair(k, c, o.tub));
  const spots: [number, number][] = kind === 'round'
    ? [[W * 0.27, -1.4], [W * 0.73, -1.5], [W * (i % 2 ? 0.68 : 0.32), -3.7]]
    : [0, 1, 2].flatMap((j) => [0, 1].map((q): [number, number] => [W * (0.27 + q * 0.46), -0.95 - j * 1.5]));
  spots.forEach(([s, d], q) => {
    if (!clear(s, d, 1.5)) return;
    const t2 = tops[(q + i) % 3];
    if (kind === 'round') { setting(k, F, s, DECK, d, t2, seat, 4, r.range(0, 1.5), 0.82); return; }
    if (d < -3.5 && Math.abs(s - st) < 1.6) return;
    setting(k, F, s + r.range(-0.1, 0.1), DECK, d + r.range(-0.06, 0.06), t2, mix.length ? mix[(q + i) % mix.length] : seat, 2, Math.PI / 2 + r.range(-0.12, 0.12), 0.6);
  });
}
