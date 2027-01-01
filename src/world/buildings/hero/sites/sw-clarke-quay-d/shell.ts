// Roofs and the side and rear elevations of the tall block.
import type { HeroFrame, HeroSurface } from '../../api';
import { shopfront } from './ground';
import { clip, dOf, on, run, sOf } from './kit';
import type { Hole, Kit, P2, Run } from './kit';
import { BAYS, CLAY_ROOF, CLAY_ROOF_DARK, CREAM_TRIM, DECK, FIN, REAR_TENANTS, RIDGE, hash, paint, plaster, trimOf, win } from './look';
import type { Tenant } from './look';
import { blockSign, frenchWindow, pier, shutter, streetPlate } from './parts';
import { BW, D, E, E1, EAVE, F2, F3, G1, NB, PROFILE, R0, R1, ROW, SPLIT, TALL, WALK, roofAt, roofH, rowPt } from './plan';

const TONES = ['#96604c', '#8e5c4a', '#9a6450', '#925e4c', '#8a5a4c'];
/** Span of the tall block along the row at depth q. */
function span(q: number): [number, number] {
  const ss = roofClip(strip(-1, ROW.len + 5, q - 0.05, q + 0.05), 0).map((p) => sOf(ROW, p));
  return ss.length ? [Math.min(...ss), Math.max(...ss)] : [0, 0];
}

/** Clip a roof polygon in row coordinates to the tall block, keeping the front overhang. */
function roofClip(poly: P2[], over = 0.35): P2[] {
  let p = poly;
  for (let i = 1; i < TALL.length; i++) p = clip(p, TALL[i], TALL[(i + 1) % TALL.length], i === TALL.length - 1 ? 0 : over);
  return p;
}
const strip = (s0: number, s1: number, q0: number, q1: number): P2[] => [rowPt(s0, q0), rowPt(s1, q0), rowPt(s1, q1), rowPt(s0, q1)];
function slope(k: Kit, poly: P2[], lift = 0) {
  if (poly.length < 3) return;
  k.roof(poly.map((p) => k.w(p, roofH(p) + lift)));
}

export function roof(k: Kit) {
  const f = ROW.f;
  for (let j = 0; j + 1 < PROFILE.length; j++) {
    const q0 = PROFILE[j][0], q1 = PROFILE[j + 1][0];
    if (k.lod === 0 && j <= 2) {
      for (let i = 0; i < NB; i++) {
        const s0 = i * BW, s1 = i === NB - 1 ? s0 + BW + 3 : s0 + BW;
        k.use({ ...CLAY_ROOF, tint: TONES[(i * 3) % 5] });
        slope(k, roofClip(strip(s0, s1, q0, q1)));
      }
    } else if (k.near) {
      for (let i = 0; i < NB; i++) {
        const s0 = i * BW, s1 = s0 + BW;
        k.use({ ...CLAY_ROOF_DARK, tint: ['#8a5a48', '#845848', '#8f5e4a', '#875c4c'][(i * 7) % 4] });
        slope(k, roofClip(strip(s0, s1, q0, q1)));
      }
    } else { k.use(j >= 3 ? CLAY_ROOF_DARK : CLAY_ROOF); slope(k, roofClip(strip(-1, ROW.len + 5, q0, q1), k.far ? 0 : 0.35)); }
  }
  if (k.far) return;
  // ridge capping
  for (const q of [8, 27]) {
    const seg = roofClip(strip(0, ROW.len + 5, q - 0.1, q + 0.1), 0), ss = seg.map((p) => sOf(ROW, p));
    k.use(RIDGE); k.box(f, 0, roofAt(q) - 0.1, -q - 0.18, Math.max(...ss), roofAt(q) + 0.14, -q + 0.18, 19);
  }
  // raised party-wall fins
  for (let i = 0; i < NB; i++) {
    const s = i * BW + 0.2;
    for (const [q0, q1] of [[0.2, 8], [8, 16]]) {
      if (roofClip(strip(s, s + 0.3, q1 - 0.1, q1), 0).length < 3) continue;
      fin(k, f, s, q0, q1, i === 0 ? CREAM_TRIM : FIN);
    }
    if (k.near && roofClip(strip(s, s + 0.3, 8, 8.1), 0).length > 2) {
      k.use(i === 0 ? CREAM_TRIM : FIN); k.box(f, s - 0.25, roofAt(8) + 0.3, -8.5, s + 0.25, roofAt(8) + 0.85, -7.5, 31);
      k.box(f, s - 0.22, roofAt(8) + 0.85, -8.3, s + 0.22, roofAt(8) + 1.1, -7.7, 31);
      k.box(f, s - 0.15, roofAt(8) + 1.1, -8.15, s + 0.15, roofAt(8) + 1.3, -7.85, 31);
      k.light(k.p(f, s + 0.9, roofAt(0.5) + 0.5, -0.5), '#ffb060', i % 2 ? 1.3 : 1.9, 11, [-f.n[0], 0.45, -f.n[1]], 0.7);
    }
  }
  // rear range: party walls, skylights and plant in the valley
  for (let i = 1; i < NB; i++) {
    const s = i * BW + 0.2, [lo, hi] = span(27.2);
    if (s > lo + 0.5 && s < hi - 0.5) { if (i % 2 === 0) { fin(k, f, s, 16, 27, FIN, 0.35); } }
  }
  if (!k.near) return;
  const [v0, v1] = span(16);
  k.use(DECK); k.box(f, v0, EAVE - 0.1, -17.2, v1 - 1.2, EAVE + 0.36, -15.2, 31);
  for (let i = 0; i < NB; i++) {
    const c = (i + 0.5) * BW, r = hash(i, 31);
    const inside = (q: number, m = 1.6) => { const [a, b] = span(q); return c - m > a && c + m < b; };
    if (inside(23.5) && i % 3 !== 1) {
      for (const o of [-1.2, 0.2]) {
        k.use({ mat: 'aluminium', tint: '#b8b8b4' }); slope(k, strip(c + o, c + o + 1.1, 21, 23), 0.06);
        k.use({ mat: 'spandrel', tint: '#3a4650', rough: 0.15 }); slope(k, strip(c + o + 0.1, c + o + 1.0, 21.12, 22.88), 0.09);
      }
    }
    if (inside(17.5, 2.2) && r.chance(0.6)) {
      const y = EAVE + 0.36, n = r.int(1, 3);
      for (let j = 0; j < n; j++) {
        const x = c - 1.8 + j * 1.3;
        k.use({ mat: 'aluminium', tint: '#b4b6b4' }); k.box(f, x, y, -16.8, x + 1.0, y + 0.9, -15.9, 31);
        k.use({ mat: 'louvre', tint: '#5a5c5c' }); k.flat(f, x + 0.15, x + 0.85, -16.7, -16.0, y + 0.92);
      }
    }
    if (inside(26) && i % 4 === 2) {
      k.use({ mat: 'steel-brushed', tint: '#9a9c9c' });
      const [x, , z] = k.p(f, c, 0, -25);
      k.cyl(x, z, 0.3, roofAt(25) - 0.3, roofAt(25) + 1.2, 8); k.cyl(x, z, 0.5, roofAt(25) + 1.2, roofAt(25) + 1.5, 8, 0.1);
    }
    if (inside(33, 2.4) && i % 2 === 0) {
      k.use({ mat: 'spandrel', tint: '#46525a' }); slope(k, strip(c - 1.8, c + 1.8, 29.5, 32.5), 0.08);
    }
  }
  // duct run along the valley
  k.use({ mat: 'aluminium', tint: '#9a9c9a' }); k.box(f, v0 + 6, EAVE + 0.36, -15.75, v1 - 10, EAVE + 0.8, -15.35, 31);
}

function fin(k: Kit, f: HeroFrame, s: number, q0: number, q1: number, surf: HeroSurface = FIN, h = 0.5) {
  const a = roofAt(q0), b = roofAt(q1), w = 0.2;
  k.use(surf);
  k.quad(k.p(f, s - w, a + h, -q0), k.p(f, s + w, a + h, -q0), k.p(f, s + w, b + h, -q1), k.p(f, s - w, b + h, -q1));
  k.quad(k.p(f, s + w, a - 0.1, -q0), k.p(f, s + w, b - 0.1, -q1), k.p(f, s + w, b + h, -q1), k.p(f, s + w, a + h, -q0));
  k.quad(k.p(f, s - w, b - 0.1, -q1), k.p(f, s - w, a - 0.1, -q0), k.p(f, s - w, a + h, -q0), k.p(f, s - w, b + h, -q1));
  if (q0 < 1) k.rect(f, s - w, a - 0.1, s + w, a + h, -q0);
}

/** Positions along a run where the roof profile breaks. */
function breaks(r: Run, s0: number, s1: number): number[] {
  const qa = -dOf(ROW, on(r, s0)), qb = -dOf(ROW, on(r, s1)), out = [s0];
  const mid = PROFILE.map(([q]) => (q - qa) / (qb - qa)).filter((t) => t > 0.001 && t < 0.999).sort((x, y) => x - y);
  for (const t of mid) out.push(s0 + (s1 - s0) * t);
  out.push(s1); return out;
}
const topAt = (r: Run, s: number) => roofH(on(r, s));
/** Wall from h0 up to the roofline. */
function gable(k: Kit, r: Run, s0: number, s1: number, h0: number) {
  const bs = breaks(r, s0, s1), f = r.f;
  for (let i = 0; i + 1 < bs.length; i++) {
    const a = bs[i], b = bs[i + 1];
    k.quad(k.p(f, a, h0, 0), k.p(f, b, h0, 0), k.p(f, b, topAt(r, b), 0), k.p(f, a, topAt(r, a), 0));
    if (k.near) {
      const cur = k.m.current; k.use(paint('#e4e0d8'));
      k.bar(f, a, topAt(r, a) - 0.12, b, topAt(r, b) - 0.12, 0.28, 0, 0.4);
      k.use(cur);
    }
  }
}

export function sides(k: Kit) {
  const blue = BAYS[NB - 1];
  // chamfer carrying the D BLOCK sign
  const ch = run(R1, E1), wall = plaster(blue.wall), trim = trimOf(blue.accent);
  k.use(wall); gable(k, ch, 0, ch.len, G1);
  if (k.near) {
    pier(k, ch.f, ch.len - 0.3, 0.6, G1, -0.6, 0, wall, trim);
    k.use(wall); k.box(ch.f, 0, G1 - 0.45, -0.5, ch.len, G1, 0, 35);
    k.use(trim); for (const y of [F2, F3 - 0.3]) k.mould(ch.f, 0, ch.len, [[0, y], [0.12, y + 0.08], [0.12, y + 0.25], [0, y + 0.3]]);
    k.use(wall); k.box(ch.f, 0.1, F2 + 0.3, 0, 0.6, EAVE, 0.15, 13); k.box(ch.f, ch.len - 0.6, F2 + 0.3, 0, ch.len - 0.1, EAVE + 1, 0.15, 13);
    blockSign(k, ch.f, ch.len / 2, F3 + 1.0, 0.02, 1.3);
    streetPlate(k, ch.f, ch.len / 2, F2 + 0.6, 0, 'CLARKE STREET', 1.6);
    // shuttered window pair on the chamfer
    for (const o of [-0.85, 0.85]) {
      const x = ch.len / 2 + o, y0 = F2 + 1.3, y1 = F2 + 3.5;
      k.pane(ch.f, x - 0.5, y0, x + 0.5, y1, 0.03, { room: 'restaurant', lit: 0.5, kelvin: 2800, seed: 88, reflect: 0.5, tint: '#a8b4b8' });
      k.use(paint(blue.shutter)); k.box(ch.f, x - 0.04, y0, 0, x + 0.04, y1, 0.1, 13); k.box(ch.f, x - 0.5, y0 + 0.8, 0, x + 0.5, y0 + 0.88, 0.1, 49);
      k.use(trim); k.box(ch.f, x - 0.62, y0 - 0.12, 0, x + 0.62, y0, 0.16, 61); k.box(ch.f, x - 0.62, y1, 0, x + 0.62, y1 + 0.14, 0.14, 61);
      k.box(ch.f, x - 0.62, y0, 0, x - 0.5, y1, 0.12, 13); k.box(ch.f, x + 0.5, y0, 0, x + 0.62, y1, 0.12, 13);
      shutter(k, ch.f, x + (o < 0 ? -0.62 : 0.62), 0.12, o < 0 ? -1 : 1, 0.5, y0, y1, 0.6, blue.shutter);
    }
    // corner return of the Huone shopfront
    const ret = run(rowPt(ROW.len - 1.6, WALK), rowPt(ROW.len - 1.6, 5.3)).f;
    k.use(paint('#b8743c')); k.rect(ret, 0, -0.3, ret.len, G1, 0);
    k.pane(ret, 0.35, 0.5, ret.len - 0.35, G1 - 0.7, 0.03, { room: 'cafe', lit: 0.8, kelvin: 2800, seed: 77, bars: [2, 1] });
    k.use(paint('#6a3c20')); k.box(ret, 0.3, 0.42, 0, ret.len - 0.3, 0.5, 0.1, 61); k.box(ret, ret.len / 2 - 0.04, 0.5, 0, ret.len / 2 + 0.04, G1 - 0.7, 0.08, 13);
    k.use(wall); k.rect(run(rowPt(ROW.len - 1.6, 5.2), rowPt(ROW.len + 0.4, 5.2)).f, 0, -0.4, 2.0, G1, 0);
    // close the end of the loggia behind the chamfer
    k.use(wall); k.side(ROW.f, ROW.len, F2, roofAt(0), -0.35, 0, 1); k.rect(ROW.f, ROW.len - 0.05, F2, ROW.len + 0.05, EAVE, 0); k.side(ROW.f, ROW.len, G1 - 0.45, F2, -0.5, 0, 1);
    k.side(ROW.f, ROW.len, F3, EAVE, -0.4, 0.05, 1);
  } else k.rect(ch.f, 0, -0.4, ch.len, G1, -0.3);

  elevation(k, run(E1, D), 0, true);
  elevation(k, run(D, E), 3, false);
  elevation(k, run(E, SPLIT), 6, false);
  // party wall rising above the classical block
  const pw = run(SPLIT, R0);
  k.use(plaster('#e2d8b8', 0.5)); gable(k, pw, 0, pw.len, 8.5);
}

function elevation(k: Kit, r: Run, seed: number, east: boolean) {
  const f = r.f, n = Math.max(1, Math.round(r.len / 6.2)), w = r.len / n, TOP = 11.2;
  for (let i = 0; i < n; i++) {
    const s0 = i * w, s1 = s0 + w, c = (s0 + s1) / 2, rng = hash(seed, i, 9);
    const b = east && i < 2 ? BAYS[NB - 1] : BAYS[(i * 5 + seed * 3 + 1) % (NB - 1)];
    const wall = plaster(b.wall), trim = trimOf(b.accent), t: Tenant = REAR_TENANTS[(i + seed) % REAR_TENANTS.length];
    const lit = rng.chance(0.3) ? 0.6 : 0;
    k.use(wall); gable(k, r, s0, s1, TOP);
    if (!k.near) {
      k.rect(f, s0, -0.4, s1, TOP, 0);
      k.pane(f, s0 + 0.8, F2 + 0.6, s1 - 0.8, TOP - 0.4, 0.04, { room: 'restaurant', lit: 0.6, kelvin: 2900, cell: [(w - 1.6) / 2, (TOP - F2 - 1) / 2], litShare: 0.3, frame: [0.5, 0.3], frameColor: b.wall, bars: [2, 2], seed: seed * 10 + i });
      k.pane(f, s0 + 0.6, 0.1, s1 - 0.6, G1 - 0.6, 0.04, { room: t.room, lit: 0.7, kelvin: 2900, bars: [3, 1], seed: seed * 10 + i });
      continue;
    }
    const holes: Hole[] = [];
    for (const y of [F2 + 0.7, F3 + 0.1]) for (const o of [-1.3, 1.3]) holes.push([c + o - 0.55, y, c + o + 0.55, y + (y > F3 ? 2.0 : 2.4)]);
    k.use(wall); k.wall(f, s0, G1, s1, TOP, 0, holes);
    k.wall(f, s0, -0.4, s1, G1, 0, [[s0 + 0.6, -0.4, s1 - 0.6, G1 - 0.3]]);
    k.side(f, s0 + 0.6, -0.4, G1 - 0.3, -0.8, 0, 1); k.side(f, s1 - 0.6, -0.4, G1 - 0.3, -0.8, 0, -1); k.flat(f, s0 + 0.6, s1 - 0.6, -0.8, 0, G1 - 0.3, true);
    k.use(trim);
    k.mould(f, s0, s1, [[0, G1], [0.15, G1 + 0.1], [0.15, G1 + 0.35], [0, G1 + 0.4]]);
    k.mould(f, s0, s1, [[0, F3 - 0.5], [0.1, F3 - 0.42], [0.1, F3 - 0.28], [0, F3 - 0.24]]);
    k.use(wall); k.box(f, s0, G1 + 0.4, 0, s0 + 0.45, TOP, 0.14, 13);
    const detailed = east && i < 3;
    holes.forEach((o, j) => {
      const wv = win(rng, j < 2 ? lit : lit * 0.5, i % 2 ? 'home' : 'restaurant', 300 + seed * 20 + i);
      if (detailed) frenchWindow(k, f, o[0], o[1], o[2], o[3], 0, wall, b.shutter, wv, rng, { open: 0.35 });
      else plainWindow(k, f, o, wall, b.shutter, wv);
    });
    if (detailed && i > 0) shopfront(k, f, s0 + 0.6, s1 - 0.6, G1 - 0.3, -0.8, 4.5, t, rng);
    else {
      k.pane(f, s0 + 0.6, 0, s1 - 0.6, G1 - 1.0, -0.8, { room: t.room, lit: 0.75, kelvin: 2800, seed: 500 + seed * 10 + i, bars: [4, 1], frame: [0.06, 0.12], frameColor: t.joinery });
      k.use(paint(t.board)); k.rect(f, s0 + 0.6, G1 - 1.0, s1 - 0.6, G1 - 0.3, -0.75);
      k.sign(f, c - 1.6, G1 - 0.9, c + 1.6, G1 - 0.42, -0.72, t.name, t.ink, 1.0, t.font);
    }
    k.light(k.p(f, c, G1 - 0.6, 0.8), t.warm, 1.0, 7);
  }
}

function plainWindow(k: Kit, f: HeroFrame, o: Hole, wall: HeroSurface, col: string, wv: ReturnType<typeof win>) {
  k.use(wall); k.reveal(f, o[0], o[1], o[2], o[3], -0.25, 0);
  k.pane(f, o[0], o[1], o[2], o[3], -0.25, { ...wv, bars: [2, 2] });
  k.use(paint(col)); const lw = (o[2] - o[0]) / 2;
  k.box(f, o[0] - lw, o[1], 0, o[0], o[3], 0.06, 29); k.box(f, o[2], o[1], 0, o[2] + lw, o[3], 0.06, 29);
}
