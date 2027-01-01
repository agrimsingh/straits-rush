// The two-storey classical block at the Read Bridge end, with its rounded corner.
import { Rng } from '../../../core/geom';
import type { HeroFrame } from '../../api';
import { interior, shopfront } from './ground';
import { lerp2, on, run } from './kit';
import type { Hole, Kit, P2, Run } from './kit';
import { CLAY_ROOF, CREAM, CREAM_TRIM, FLOOR, LAMP, RIDGE, WEST_TENANTS, hash, paint, win, worn } from './look';
import { blockSign, shutter } from './parts';
import { CC, F0, R0, SPLIT, W0, cornerArc } from './plan';

const G = 4.0, TOP = 9.0, PAR = 9.7, ARC = 2.6, SH = '#d9c27a';

export function west(k: Kit) {
  const front = run(F0, R0), side = run(SPLIT, W0);
  arcade(k, front, 5, true);
  arcade(k, side, 7, false);
  if (k.near) {
    // two curved flanks either side of a flat entrance bay
    const a = cornerArc(16);
    corner(k, [a[0], a[3], a[5], a[11], a[13], a[16]]);
  } else corner(k, cornerArc(k.lod === 1 ? 4 : 2));
  hip(k, front);
}

function arcade(k: Kit, r: Run, n: number, main: boolean) {
  const f = r.f, w = r.len / n;
  if (!k.near) {
    k.use(CREAM); k.rect(f, 0, main && k.lod === 1 ? G : -0.4, r.len, PAR, 0);
    k.use(CREAM_TRIM); k.box(f, 0, G, 0, r.len, G + 0.5, 0.15, 49); k.box(f, 0, TOP - 0.3, 0, r.len, TOP + 0.1, 0.25, 49);
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * w;
      k.pane(f, c - 0.65, G + 1.1, c + 0.65, G + 3.9, 0.04, { room: 'restaurant', lit: (main ? i === 1 || i === 4 : i === 3) ? 0.6 : 0, kelvin: 2800, bars: [2, 3], frame: [0.15, 0.05], frameColor: SH });
      if (main && k.lod === 1) {
        k.use(CREAM); k.box(f, i * w, -0.4, -0.6, i * w + 0.9, G, 0, 13); k.rect(f, i * w, G - 0.9, (i + 1) * w, G, 0);
        k.pane(f, i * w, 0, (i + 1) * w, G, -ARC, { room: 'restaurant', lit: 0.8, kelvin: 2700, seed: 90 + (i >> 1), bars: [3, 1] });
      } else k.pane(f, i * w + 0.7, 0.1, (i + 1) * w - 0.7, G - 0.6, 0.04, { room: 'restaurant', lit: 0.7, kelvin: 2700, bars: [2, 1] });
    }
    if (main && k.lod === 1) { k.use(CREAM); k.flat(f, 0, r.len, -ARC, 0, G, true); k.use(FLOOR); k.flat(f, 0, r.len, -ARC, 0.3, 0.03); }
    return;
  }
  const holes: Hole[] = [];
  for (let i = 0; i < n; i++) { const c = (i + 0.5) * w; holes.push([c - 0.62, G + 1.0, c + 0.62, G + 4.0]); }
  k.use(CREAM); k.wall(f, 0, G, r.len, PAR, 0, holes);
  // entablature
  k.use(CREAM_TRIM);
  k.mould(f, 0, r.len, BAND);
  k.mould(f, 0, r.len, CORNICE);
  k.box(f, 0, PAR, -0.3, r.len, PAR + 0.12, 0.08, 51);
  k.use(CREAM); k.box(f, 0, TOP - 0.5, -0.3, r.len, PAR, -0.25, 2);

  for (let i = 0; i < n; i++) {
    const s0 = i * w, c = s0 + w / 2, rng = hash(main ? 1 : 2, i, 77), o = holes[i];
    // pilaster
    k.use(CREAM_TRIM); k.bevel(f, s0 - 0.22, G + 0.65, 0, s0 + 0.22, TOP - 0.45, 0.14, 0.03, 13);
    k.box(f, s0 - 0.28, TOP - 0.8, 0, s0 + 0.28, TOP - 0.6, 0.2, 61);
    k.box(f, s0 - 0.25, PAR, -0.3, s0 + 0.25, PAR + 0.45, 0.1, 31);
    upperWindow(k, f, o, rng, (main ? i === 1 || i === 4 : i === 3) ? 0.6 : 0, main);
    k.light(k.p(f, c, G + 0.8, 1.2), '#ffc27a', 0.7, 6.5, [-f.n[0] * 0.5, 1, -f.n[1] * 0.5], 1.0);

    // ground arch
    const a = s0 + 0.5, b = s0 + w - 0.5, spring = 2.5, rise = (b - a) / 2 * 0.85, dep = main ? 0.6 : 0.7;
    k.use(CREAM); k.rect(f, s0, -0.4, a, G, 0); k.rect(f, b, -0.4, s0 + w, G, 0);
    k.arch(f, a, b, spring, rise, G, -dep, 0, 10);
    k.side(f, a, -0.4, spring, -dep, 0, 1); k.side(f, b, -0.4, spring, -dep, 0, -1);
    k.use(CREAM_TRIM); k.archivolt(f, a, b, spring, rise, 0.2, 0, 0.08, 10);
    k.box(f, c - 0.16, spring + rise - 0.05, 0, c + 0.16, spring + rise + 0.38, 0.16, 61);
    // rusticated pier
    k.use(CREAM);
    for (let y = 0.45; y < spring - 0.2; y += 0.42) k.box(f, s0 - 0.42, y, 0, s0 + 0.42, y + 0.34, 0.07, 61);
    k.use(worn(CREAM_TRIM, 0.75)); k.box(f, s0 - 0.52, -0.4, -0.02, s0 + 0.52, 0.4, 0.12, 29); k.use(CREAM_TRIM); k.box(f, s0 - 0.56, spring - 0.12, -dep, s0 + 0.56, spring + 0.04, 0.14, 61);
    if (main) {
      k.use(CREAM); k.box(f, s0 - 0.5, -0.4, -dep, s0 + 0.5, G, -0.55, 2);
      k.box(f, s0, spring + rise, -dep, s0 + w, G, -0.55, 2);
      k.use(LAMP); k.box(f, c - 0.15, G - 0.3, -1.7, c + 0.15, G - 0.02, -1.4, 47);
      k.light(k.p(f, c, G - 0.6, -1.5), '#ffbe78', 1.3, 6.5);
    } else {
      const t = WEST_TENANTS[i % 2];
      k.pane(f, a, 0, b, spring + rise, -dep, { room: t.room, lit: 0.7, kelvin: 2800, seed: 120 + i, bars: [3, 2], frame: [0.08, 0.15], frameColor: t.joinery });
    }
  }
  if (main) {
    k.use({ mat: 'plaster', tint: '#d8ccb0', glow: 0.12, glowColor: '#ffc080' }); k.flat(f, -0.5, r.len, -ARC, -0.5, G, true);
    k.use(FLOOR); k.flat(f, -0.5, r.len, -ARC, 0.3, 0.03);
    const cut = w * 2;
    shopfront(k, f, 1.2, cut - 0.2, 3.4, -ARC, 4.5, WEST_TENANTS[0], hash(5, 5), false, 2);
    shopfront(k, f, cut + 0.2, r.len - 0.1, 3.4, -ARC, 6, WEST_TENANTS[1], hash(6, 5), false, 1);
    // signs hung inside the arch heads
    for (const [j, t] of [[1, WEST_TENANTS[0]], [3, WEST_TENANTS[1]]] as const) {
      const c = (j + 0.5) * w;
      k.use(paint(t.board)); k.box(f, c - 0.85, 2.85, -0.5, c + 0.85, 3.25, -0.42, 63);
      k.use(paint('#2c2d30')); for (const o of [-0.6, 0.6]) k.box(f, c + o - 0.015, 3.25, -0.47, c + o + 0.015, 3.7, -0.45, 5);
      k.sign(f, c - 0.78, 2.91, c + 0.78, 3.19, -0.4, t.name, t.ink, 1.1, t.font);
    }
    k.use(CREAM); k.rect(f, 1.2, 3.4, r.len, G, -ARC);
    k.box(f, cut - 0.2, -0.3, -ARC - 0.1, cut + 0.2, G, -ARC + 0.1, 13);
    k.rect(f, -1.5, -0.3, 1.2, G, -ARC); k.rect(f, r.len - 0.1, -0.3, r.len + 0.5, G, -ARC + 0.01);
    // end pilaster against the row
    k.use(CREAM_TRIM); k.box(f, r.len - 0.25, G + 0.65, 0, r.len, TOP - 0.45, 0.14, 5);
  } else blockSign(k, f, r.len - 0.1, G + 1.5, 0.16, 0.85);
}

function upperWindow(k: Kit, f: HeroFrame, o: Hole, rng: Rng, lit: number, main: boolean) {
  const [a, h0, b, h1] = o, rad = (b - a) / 2, rise = rad * 0.6, spring = h1 - rise, g = -0.25;
  k.use(CREAM); k.arch(f, a, b, spring, rise, h1, g, 0, 8);
  k.side(f, a, h0, spring, g, 0, 1); k.side(f, b, h0, spring, g, 0, -1); k.flat(f, a, b, g, 0, h0);
  k.pane(f, a, h0, b, h1, g, win(rng, lit, 'restaurant'));
  k.use(CREAM_TRIM); k.archivolt(f, a, b, spring, rise, 0.16, 0, 0.08, 8);
  k.box(f, a - 0.16, h0, 0, a, spring, 0.07, 13); k.box(f, b, h0, 0, b + 0.16, spring, 0.07, 13);
  k.box(f, a - 0.25, h0 - 0.14, 0, b + 0.25, h0, 0.18, 61);
  const c = (a + b) / 2;
  k.use(paint('#f0ece0'));
  k.box(f, c - 0.04, h0, g, c + 0.04, h1, g + 0.07, 13);
  for (const y of [h0 + 0.9, spring]) k.box(f, a, y, g, b, y + 0.07, g + 0.07, 49);
  if (main) {
    for (const o2 of [-0.5, 0.5]) k.box(f, c + o2 * rad - 0.03, spring, g, c + o2 * rad + 0.03, h1, g + 0.06, 13);
    shutter(k, f, a - 0.16, 0.06, -1, 0.58, h0, spring, 0.1 + rng.range(0, 0.25), SH, true);
    shutter(k, f, b + 0.16, 0.06, 1, 0.58, h0, spring, 0.1 + rng.range(0, 0.25), SH, true);
    // apron
    k.use(CREAM_TRIM); k.box(f, a, h0 - 0.3, 0, b, h0 - 0.14, 0.08, 13);
  } else {
    k.use({ mat: 'louvre', tint: SH, scale: 0.6 });
    k.box(f, a - 0.75, h0, 0, a - 0.18, spring, 0.06, 29); k.box(f, b + 0.18, h0, 0, b + 0.75, spring, 0.06, 29);
  }
}

const BAND: P2[] = [[0, G - 0.05], [0.1, G], [0.1, G + 0.4], [0.22, G + 0.5], [0.22, G + 0.62], [0, G + 0.68]];
const CORNICE: P2[] = [[0, TOP - 0.45], [0.12, TOP - 0.4], [0.14, TOP - 0.25], [0.32, TOP - 0.12], [0.34, TOP + 0.05], [0, TOP + 0.1]];

function corner(k: Kit, arc: P2[]) {
  const n = arc.length - 1, mid = n >> 1, PT = PAR + 0.4;
  for (let i = 0; i < n; i++) {
    const r = run(arc[i], arc[i + 1]), f = r.f, L = r.len;
    k.use(CREAM_TRIM);
    k.mould(f, 0, L, BAND, 0.35, 0.35);
    k.mould(f, 0, L, CORNICE, 0.35, 0.35);
    k.box(f, -0.03, PT, -0.3, L + 0.03, PT + 0.15, 0.1, 51);
    k.use(CREAM);
    if (!k.near) { k.rect(f, 0, -0.4, L, PT, 0); continue; }
    k.box(f, 0, TOP - 0.5, -0.3, L, PT, -0.25, 2);
    if (i === mid) { entrance(k, f, L, PT); continue; }
    k.rect(f, 0, -0.4, L, PT, 0);
    for (let y = 0.45; y < 2.6; y += 0.42) k.box(f, 0, y, 0, L, y + 0.34, 0.07, 49);
    k.use(worn(CREAM_TRIM, 0.75)); k.box(f, 0, -0.4, 0, L, 0.4, 0.12, 17); k.use(CREAM_TRIM);
    if (i === 1 || i === 4) {
      // flank pilaster with a paired ball finial
      k.box(f, -0.2, G + 0.68, -0.05, 0.2, TOP - 0.45, 0.14, 13);
      k.box(f, -0.3, PT + 0.15, -0.3, 0.3, PT + 0.4, 0.1, 31);
      for (const o of [-0.15, 0.15]) { const [x, , z] = k.p(f, o, 0, -0.1); k.lathe(x, z, [[0.08, PT + 0.4], [0.06, PT + 0.5], [0.14, PT + 0.62], [0.13, PT + 0.74], [0.03, PT + 0.82]], 8); }
    }
  }
  if (!k.near) {
    const ch = run(arc[0], arc[n]), c = ch.len / 2;
    k.use({ mat: 'paint', tint: '#c8202a', glow: 0.8, glowColor: '#ff3020' }); k.rect(ch.f, c - 1.3, TOP - 1.25, c + 1.3, TOP - 0.6, 1.95);
  }
}

function entrance(k: Kit, f: HeroFrame, L: number, PT: number) {
  const c = L / 2, a = 0.3, b = L - 0.3, spring = 2.6, rise = 0.6, dep = 0.7;
  const wa = c - 0.6, wb = c + 0.6, h0 = G + 1.0, h1 = G + 3.4;
  k.use(CREAM);
  k.wall(f, 0, G, L, PT, 0, [[wa, h0, wb, h1]]);
  k.rect(f, 0, -0.4, a, G, 0); k.rect(f, b, -0.4, L, G, 0);
  k.arch(f, a, b, spring, rise, G, -dep, 0, 10);
  k.side(f, a, -0.4, spring, -dep, 0, 1); k.side(f, b, -0.4, spring, -dep, 0, -1);
  for (let y = 0.45; y < spring - 0.2; y += 0.42) { k.box(f, 0, y, 0, a - 0.04, y + 0.34, 0.07, 57); k.box(f, b + 0.04, y, 0, L, y + 0.34, 0.07, 53); }
  k.use(CREAM_TRIM);
  k.archivolt(f, a, b, spring, rise, 0.18, 0, 0.08, 10);
  k.box(f, c - 0.15, spring + rise - 0.05, 0, c + 0.15, spring + rise + 0.35, 0.16, 61);
  k.box(f, 0, spring - 0.12, -dep, a + 0.06, spring + 0.04, 0.14, 61); k.box(f, b - 0.06, spring - 0.12, -dep, L, spring + 0.04, 0.14, 61);
  k.use(worn(CREAM_TRIM, 0.75)); k.box(f, 0, -0.4, 0, a, 0.4, 0.12, 25); k.box(f, b, -0.4, 0, L, 0.4, 0.12, 21);
  // upper window
  k.use(CREAM); k.reveal(f, wa, h0, wb, h1, -0.25, 0);
  k.pane(f, wa, h0, wb, h1, -0.25, { room: 'restaurant', lit: 0, kelvin: 2800, seed: 33, reflect: 0.5 });
  k.use(paint('#f0ece0')); k.box(f, c - 0.04, h0, -0.25, c + 0.04, h1, -0.18, 13); k.box(f, wa, h0 + 0.9, -0.25, wb, h0 + 0.97, -0.18, 49);
  for (let x = wa + 0.15; x < wb - 0.1; x += 0.18) k.box(f, x, h0, -0.1, x + 0.04, h0 + 0.9, -0.06, 13);
  k.use(CREAM_TRIM); k.box(f, wa - 0.2, h0 - 0.14, 0, wb + 0.2, h0, 0.16, 61);
  shutter(k, f, wa, 0.05, -1, 0.45, h0, h1, 0.1, SH, true); shutter(k, f, wb, 0.05, 1, 0.45, h0, h1, 0.1, SH, true);
  k.use({ mat: 'paint', tint: '#c8202a', glow: 0.8, glowColor: '#ff3020' }); k.box(f, 0.05, TOP - 1.1, 0, L - 0.05, TOP - 0.55, 0.14, 61);
  k.sign(f, 0.15, TOP - 1.02, L - 0.15, TOP - 0.63, 0.16, 'Haidilao Hot Pot', '#ffffff', 1.3, 'sans');
  // vestibule
  interior(k, f, a, b, spring + rise + 0.1, -dep, 2.8, WEST_TENANTS[0], hash(8, 8));
  k.use(FLOOR); k.flat(f, a, b, -dep, 0.2, 0.03);
  k.use(paint('#26221f')); k.box(f, c - 0.7, 2.6, -0.2, c + 0.7, 3.0, -0.12, 63);
  k.sign(f, c - 0.62, 2.67, c + 0.62, 2.93, -0.1, 'Hot Stones', '#f0b070', 1.1, 'condensed');
}

function hip(k: Kit, r: Run) {
  const y = TOP + 0.2, ridge = 12.6;
  const inset = (p: P2, t: number) => lerp2(p, CC, t);
  const outer: P2[] = [inset(W0, -0.0), ...cornerArc(4).slice(1, 4), F0, R0, SPLIT];
  const ra = on(r, 5, -7.5), rb = on(r, r.len, -7.5);
  k.use(CLAY_ROOF);
  // front slope
  k.roof([k.w(F0, y), k.w(R0, y), k.w(rb, ridge), k.w(ra, ridge)]);
  // back slope
  k.roof([k.w(SPLIT, y), k.w(W0, y), k.w(ra, ridge), k.w(rb, ridge)]);
  // rounded hip
  const h = outer.slice(0, 5);
  for (let i = 0; i + 1 < h.length; i++) k.roof([k.w(h[i], y), k.w(h[i + 1], y), k.w(ra, ridge)]);
  if (k.near) {
    k.use(RIDGE);
    k.rod(k.w(ra, ridge), k.w(rb, ridge), 0.16, 6);
    for (const p of [F0, W0]) k.rod(k.w(p, y), k.w(ra, ridge), 0.12, 5);
    // skylights on the rear slope
    const onBack = (t: number, s: number, lift: number) => k.w(lerp2(lerp2(W0, SPLIT, s), lerp2(ra, rb, s), t), y + (ridge - y) * t + lift);
    for (const s of [0.4, 0.7]) {
      k.use({ mat: 'spandrel', tint: '#3a4650', rough: 0.15 });
      k.quadT(onBack(0.45, s, 0.12), onBack(0.45, s + 0.1, 0.12), onBack(0.7, s + 0.1, 0.12), onBack(0.7, s, 0.12), [0, 1, 0]);
    }
  }
}
