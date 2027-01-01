import { inset } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { back } from './facade';
import { BAND, grade } from './look';
import { CORE, FIN, GLASS, H, LEDGE, M, ROOF, beam, coated, face, frames, out, wall, xz } from './kit';
import type { K } from './kit';

const F = H.floor, DECK = ROOF - 3;
const LINING: HeroSurface = { mat: 'paint', tint: '#55637a', wear: 0, glow: 0.03, glowColor: '#c8d4f0' };
const STEEL: HeroSurface = { mat: 'paint', tint: '#7c8794', wear: 0, glow: 0.06, glowColor: '#d0dcf4' };
const RED: HeroSurface = { mat: 'emissive', tint: '#a02020', glow: 3, glowColor: '#ff2a1a' };
const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#4a80c0', rough: 0.24 };

type Open = (c: number, r: number, n: number) => boolean;

/** One wall of the hollow crown screen, its top running from `t0` at s=0 to `t1` at s=len. */
function screen(k: K, f: HeroFrame, t0: number, t1: number, open: Open, id: number) {
  const m = k.m, n = Math.round(f.len / 1.5), w = f.len / n, o = back(k), base = k.g + ROOF;
  const top = (s: number) => k.g + t0 + ((t1 - t0) * s) / f.len;
  const rows = Math.ceil((Math.max(t0, t1) - ROOF) / F - 0.01);
  const quad = (s0: number, s1: number, y: number, a: number, b: number, d: number): Vec3[] => [at(f, s0, y, d), at(f, s1, y, d), at(f, s1, Math.max(b, y + 0.01), d), at(f, s0, Math.max(a, y + 0.01), d)];
  const pane = (s0: number, s1: number, y: number, a: number, b: number, seed: number) => {
    const [p, q, r, s] = quad(s0, s1, y, a, b, o);
    // The crown screen carries a denser run of horizontal lines than the shaft.
    const full = Math.abs(a - b) < 0.01 && a - y > 2;
    m.window(p, q, r, s, { ...coated(seed, GLASS), lit: 0.1, kelvin: 4500, crop: [0, 0, 1, 1], bars: [Math.max(1, Math.round((s1 - s0) / w)), full ? 3 : 1], frameColor: BAND, grade: grade(0.16) });
    if (k.lod < 2) face(m.use(LINING), quad(s0, s1, y, a, b, -0.5), out(f, -1));
  };
  for (let r = 0; r < rows; r++) {
    const y = base + r * F;
    // 0 nothing, 1 full panel, 2 clipped by the slope, 3 opening.
    const kind = (c: number) => {
      const lo = Math.min(top(c * w), top(c * w + w)), hi = Math.max(top(c * w), top(c * w + w));
      if (hi - y < 0.05) return 0;
      if (lo < y + F - 0.01) return 2;
      return k.lod < 2 && lo > y + F + 3 && open(c, r, n) ? 3 : 1;
    };
    let e0 = f.len, e1 = 0;
    for (let c = 0; c < n;) {
      const t = kind(c);
      let e = c + 1;
      if (t === 1 || t === 3) while (e < n && kind(e) === t) e++;
      const s0 = c * w, s1 = e * w, seed = id * 500 + r * 20 + c;
      if (t === 1) pane(s0, s1, y, y + F, y + F, seed);
      if (t === 2) pane(s0, s1, y, Math.min(y + F, top(s0)), Math.min(y + F, top(s1)), seed);
      if (t === 3) {
        pane(s0, s1, y, y + 0.9, y + 0.9, seed);
        m.use(M.aluDark).reveal(f, s0, y + 0.9, s1, y + F, -0.5, o);
        if (!k.lod) {
          m.use(CLEAR).rect(f, s0, y + 0.9, s1, y + F, 0);
          m.use(M.mullion).box(f, s0, y + 0.87, 0, s1, y + 0.93, 0.06, LEDGE);
        }
      }
      if (t) { e0 = Math.min(e0, s0); e1 = Math.max(e1, s1); }
      c = e;
    }
    if (e1 > e0) {
      // Stop the fin where the slope crosses it.
      if (t0 !== t1) { const sx = ((y + 0.2 - k.g - t0) / (t1 - t0)) * f.len; if (t1 > t0) e0 = Math.max(e0, sx); else e1 = Math.min(e1, sx); }
      if (e1 > e0 + 0.1 && k.lod < 2) m.use(M.fin).rect(f, e0, y - 0.05, e1, y + 0.25, o + 0.04);
    }
  }
  // Coping and the lining below the roof line.
  m.use(M.fin);
  const cp = (s: number, d: number, dy = 0) => at(f, s, top(s) + dy, d);
  face(m, [cp(0, 0.1), cp(f.len, 0.1), cp(f.len, -0.6), cp(0, -0.6)], [0, 1, 0]);
  face(m, [cp(0, 0.1, -0.3), cp(f.len, 0.1, -0.3), cp(f.len, 0.1), cp(0, 0.1)], out(f));
  face(m, [cp(0, -0.6, -0.3), cp(f.len, -0.6, -0.3), cp(f.len, -0.6), cp(0, -0.6)], out(f, -1));
  face(m, [cp(0, 0.1, -0.3), cp(f.len, 0.1, -0.3), cp(f.len, -0.6, -0.3), cp(0, -0.6, -0.3)], [0, -1, 0]);
  if (k.lod < 2) face(m.use(LINING), quad(0, f.len, k.g + DECK, base, base, -0.5), out(f, -1));
}

function beacon(k: K, p: Vec2, y: number) {
  const s = [0.25, 0.4, 0.7][k.lod], f = frameOn([p[0] - s, p[1]], [p[0] + s, p[1]]);
  if (k.lod < 2) k.m.use(M.dark).box(f, s - 0.06, y - 0.2, -0.06, s + 0.06, y + 0.3, 0.06, 13);
  k.m.use(RED).box(f, 0, y + 0.3, -s, 2 * s, y + 0.3 + 2 * s, s, 63);
}

export function crown(k: K) {
  const m = k.m, g = k.g, ring = [CORE[2], CORE[3], CORE[4], CORE[5]], [se, ne, nw, bk] = frames(ring), deck = g + DECK;
  const closed: Open = () => false;
  screen(k, se, H.heel, H.apex, closed, 1);
  screen(k, ne, H.apex, H.apex, (c, r, n) => r >= 2 && r <= 5 && c >= 2 && c < n - 2, 2);
  screen(k, nw, H.apex, H.heel, closed, 3);
  screen(k, bk, H.heel, H.heel, closed, 4);
  // The back wall shows from the main roof deck up.
  if (k.lod < 2) m.pane(bk, 0, deck, bk.len, g + ROOF, back(k), { ...coated(77), lit: 0.1, kelvin: 4500 });

  // Roof decks and parapet backs.
  const low = [CORE[0], CORE[1], CORE[2], CORE[5]];
  m.use(M.roof).cap(low, deck); m.cap(ring, deck);
  const inner = inset(CORE, 0.4);
  if (k.lod < 2) wall(m.use(M.aluGrey), [inner[5], inner[0], inner[1], inner[2]], deck, g + ROOF, -1);
  if (k.lod < 2) {
    for (const i of [5, 0, 1]) {
      const j = (i + 1) % 6, y = g + ROOF;
      face(m.use(M.alu), [[CORE[i][0], y, CORE[i][1]], [CORE[j][0], y, CORE[j][1]], [inner[j][0], y, inner[j][1]], [inner[i][0], y, inner[i][1]]], [0, 1, 0]);
    }
  }

  // Plant rooms.
  m.use(M.aluDark).box(ne, 5, deck, -15, ne.len - 5, deck + 8, -6, 31);
  m.use(M.concrete);
  const lf = frameOn(CORE[1], CORE[2]);
  m.box(lf, 8, deck, -15, 20, deck + 4.5, -8, 31);
  beacon(k, xz(ne, ne.len / 2, -0.2), g + H.apex);
  beacon(k, xz(lf, 0.6, -0.6), g + ROOF);
  beacon(k, inner[0], g + ROOF);
  if (k.lod === 2) return;

  // Steel frame inside the screen.
  m.use(STEEL);
  const bw = k.lod ? 0.45 : 0.25, sd = k.lod ? 3 : 4, step = k.lod ? 6 : 4.5;
  const posts = Math.round(ne.len / step);
  for (let i = 1; i < posts; i++) {
    const s = (i * ne.len) / posts;
    beam(m, at(ne, s, deck, -1.5), at(ne, s, g + H.apex - 1, -1.5), bw, sd);
    if (i < posts - 1) for (let y = g + ROOF + 2 * F; y < g + H.apex - 8; y += 2 * F) beam(m, at(ne, s, y, -1.5), at(ne, s + ne.len / posts, y + 2 * F, -1.5), bw * 0.6, 3);
  }
  for (let r = 2; r <= 6; r++) beam(m, at(ne, 1, g + ROOF + r * F, -1.2), at(ne, ne.len - 1, g + ROOF + r * F, -1.2), bw, sd);
  for (const [f, up] of [[se, true], [nw, false]] as [HeroFrame, boolean][]) {
    const cnt = Math.round(f.len / step);
    for (let i = 1; i < cnt; i++) {
      const s = (i * f.len) / cnt, u = up ? s / f.len : 1 - s / f.len, t = g + H.heel + (H.apex - H.heel) * u;
      beam(m, at(f, s, deck, -1.5), at(f, s, t - 1, -1.5), bw, sd);
    }
    beam(m, at(f, 1, g + (up ? H.heel : H.apex) - 1, -1.5), at(f, f.len - 1, g + (up ? H.apex : H.heel) - 1, -1.5), bw, sd);
  }
  // Cross trusses tie the two sides together.
  for (const u of [0.35, 0.65]) {
    const y = g + H.heel + (H.apex - H.heel) * u - 3, a = at(se, se.len * u, y, -1.5), b = at(nw, nw.len * (1 - u), y, -1.5);
    beam(m, a, b, bw, sd);
    if (!k.lod) {
      beam(m, [a[0], y - 2.5, a[2]], [b[0], y - 2.5, b[2]], bw * 0.8, 3);
      for (let i = 0; i < 8; i++) {
        const P = (t: number, dy: number): Vec3 => [a[0] + (b[0] - a[0]) * t, y + dy, a[2] + (b[2] - a[2]) * t];
        beam(m, P(i / 8, i % 2 ? -2.5 : 0), P((i + 1) / 8, i % 2 ? 0 : -2.5), 0.15, 3);
      }
    }
  }
  // Cooling plant and a parked cleaning gantry on the main roof.
  for (let i = 0; i < 3; i++) {
    const s = 10 + i * 4, c = xz(lf, s, -11.5);
    m.use(M.aluGrey).box(lf, s - 1.5, deck + 4.5, -13, s + 1.5, deck + 5.5, -10);
    m.use(M.dark).cyl(c[0], c[1], 1.2, deck + 5.5, deck + 6, k.lod ? 6 : 14);
  }
  m.use(M.alu).box(lf, 4, deck + 0.3, -5, 8, deck + 2.6, -2.8, 31);
  beam(m, at(lf, 6, deck + 2.6, -4), at(lf, 6, deck + 4.6, -4), 0.5);
  beam(m, at(lf, 2, deck + 4.6, -4), at(lf, 11, deck + 4.6, -4), 0.45);
  if (k.lod) return;
  m.use(M.dark);
  for (const d of [-3, -5]) m.box(lf, 2, deck, d, 24, deck + 0.3, d + 0.2, FIN);
  m.use(M.steel).box(lf, 20, deck + 0.6, -12, 26, deck + 1.6, -11, 31);
  for (let i = 0; i < 4; i++) { const c = xz(lf, 10 + i * 3, -18); m.use(M.steel).cyl(c[0], c[1], 0.45, deck, deck + 1.8, 8); m.cyl(c[0], c[1], 0.7, deck + 1.8, deck + 2.2, 8, 0.2); }
  m.use({ mat: 'emissive', tint: '#9aa4b0', glow: 0.16, glowColor: '#c8d4f0' });
  for (let i = 1; i < posts; i++) { const s = (i * ne.len) / posts; m.box(ne, s - 0.4, g + ROOF + 2 * F, -2.2, s + 0.4, g + ROOF + 2 * F + 0.2, -1.8, 31); }
}
