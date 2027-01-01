import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { FIN, LEDGE, M, beam, column, door, face, indoors, railing, shell, shrub, table, tree, xz } from './kit';
import type { K } from './kit';

const fab = (tint: Hex): HeroSurface => ({ mat: 'fabric', tint });

/** Glazed front of a ground-floor room. Returns true when the caller should model the interior. */
export function front(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, room: HeroRoom, kelvin: number, doors: number[] = [], seed = 1) {
  const m = k.m, n = Math.max(1, Math.round((s1 - s0) / 1.8)), w = (s1 - s0) / n;
  if (k.lod) {
    m.pane(f, s0, y0, s1, y1, d - 0.2, { room, tint: '#6f8296', lit: 0.9, kelvin, reflect: 0.3, cell: [w * 3, y1 - y0], litShare: 1, seed, bars: [3, 2], frameColor: '#8a929a' });
    return false;
  }
  m.use(M.clear).rect(f, s0, y0, s1, y1, d);
  m.use(M.alu);
  for (let i = 0; i <= n; i++) m.box(f, s0 + i * w - 0.04, y0, d - 0.12, s0 + i * w + 0.04, y1, d + 0.1, 15);
  for (const y of [y0, y0 + 3, y1 - 0.1]) m.box(f, s0, y, d - 0.06, s1, y + 0.1, d + 0.08, 51);
  for (const s of doors) {
    door(k, f, s, y0, d + 0.03, 2.4, 2.85);
    m.use(fab('#34363a')).box(f, s - 1.2, y0, d + 0.15, s + 1.2, y0 + 0.02, d + 1.5, 16);
  }
  return true;
}

function sofa(k: K, f: HeroFrame, s: number, y: number, d: number, len: number, c: Hex) {
  const m = k.m.use(fab(c));
  m.box(f, s, y + 0.1, d, s + len, y + 0.45, d + 0.85, 31);
  m.box(f, s, y + 0.45, d, s + len, y + 0.85, d + 0.22, 31);
  for (const e of [s, s + len - 0.18]) m.box(f, e, y + 0.45, d + 0.22, e + 0.18, y + 0.65, d + 0.85, 31);
}

/** Escalator climbing away from the glazing. */
function escalator(k: K, f: HeroFrame, s: number, y0: number, y1: number, d0: number) {
  const m = k.m, run = (y1 - y0) * 1.73, d1 = d0 - run, P = (a: number, y: number, d: number) => at(f, s + a, y, d);
  const prof: [number, number][] = [[d0 + 1.2, y0], [d0, y0], [d1, y1], [d1 - 1.2, y1]];
  for (let i = 0; i < 3; i++) {
    const [da, ya] = prof[i], [db, yb] = prof[i + 1];
    face(m.use(M.dark), [P(0.2, ya + 0.05, da), P(1.2, ya + 0.05, da), P(1.2, yb + 0.05, db), P(0.2, yb + 0.05, db)], [0, 1, 0]);
    face(m.use(M.steel), [P(0, ya - 0.8, da), P(1.4, ya - 0.8, da), P(1.4, yb - 0.8, db), P(0, yb - 0.8, db)], [0, -1, 0]);
    for (const a of [0, 1.4]) {
      face(m.use(M.steel), [P(a, ya - 0.8, da), P(a, yb - 0.8, db), P(a, yb + 0.2, db), P(a, ya + 0.2, da)], [f.t[0] * (a ? 1 : -1), 0, f.t[1] * (a ? 1 : -1)]);
      face(m, [P(a, ya - 0.8, da), P(a, yb - 0.8, db), P(a, yb + 0.2, db), P(a, ya + 0.2, da)], [f.t[0] * (a ? -1 : 1), 0, f.t[1] * (a ? -1 : 1)]);
      const b = a ? 1.3 : 0.1;
      m.use(M.clear).quad(P(b, ya + 0.2, da), P(b, yb + 0.2, db), P(b, yb + 1, db), P(b, ya + 1, da));
      beam(m.use(M.dark), P(b, ya + 1, da), P(b, yb + 1, db), 0.08);
    }
  }
  if (k.lod === 0) for (let i = 0; i < 24; i++) { const t = i / 24; m.use(M.aluDark).rect(f, s + 0.2, y0 + (y1 - y0) * t, s + 1.2, y0 + (y1 - y0) * t + 0.2, d0 - run * t); }
}

/** Double-height residential lobby. */
export function lobby(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d1: number, d0: number) {
  const m = k.m, P = (s: number, y: number, d: number) => at(f, s, y, d), mid = (s0 + s1) / 2;
  indoors(k, () => {
    shell(m, f, s0, s1, y0, y1, d0, d1, M.marble, M.travertine, M.soffit);
    // Dark stone border and skirting.
    m.use(M.graniteDark).box(f, s0, y0, d1 - 1.4, s1, y0 + 0.01, d1, 16);
    m.box(f, s0, y0, d0, s1, y0 + 0.5, d0 + 0.03, 17);
    // Vertical bronze inlays in the travertine.
    const r = new Rng(18);
    m.use({ mat: 'bronze', tint: '#5a4a3a' });
    for (let s = s0 + 0.8; s < s1 - 0.5; s += r.range(0.7, 1.6)) { const y = y0 + r.range(1, y1 - y0 - 2); m.rect(f, s, y, s + 0.05, y + r.range(0.6, 1.6), d0 + 0.02); }
    // Timber ceiling over the entrance with downlights.
    m.use(M.walnut).box(f, mid - 5, y0 + 4.6, d1 - 4, mid + 5, y0 + 5, d1 - 0.1, 61);
    m.use(M.lamp);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) m.box(f, mid - 4 + i * 1.6, y0 + 4.58, d1 - 3 + j * 1.8, mid - 3.8 + i * 1.6, y0 + 4.6, d1 - 2.8 + j * 1.8, 32);
    for (let s = s0 + 1.5; s < s1 - 1; s += 2.5) for (let d = d1 - 1.5; d > d0 + 1; d -= 2.5) m.box(f, s, y1 - 0.02, d, s + 0.25, y1, d + 0.25, 32);
    // Mezzanine along the back, reached by escalators that climb toward the right.
    const my = y0 + 4.8, md = d0 + 3;
    m.use(M.soffit).box(f, s0 + 12, my - 0.6, d0, s1, my, md + 3.4, 53);
    m.use(M.soffit).box(f, s0, my - 0.6, d0, s0 + 12, my, md, 49);
    m.use(M.marble).box(f, s0 + 12, my, d0, s1, my + 0.01, md + 3.4, 16);
    m.box(f, s0, my, d0, s0 + 12, my + 0.01, md, 16);
    m.use(M.lamp).box(f, s0 + 12.5, my - 0.62, md + 3, s1 - 0.5, my - 0.6, md + 3.15, 32);
    railing(k, [xz(f, s0, md - 0.1), xz(f, s0 + 12, md - 0.1)], my);
    railing(k, [xz(f, s0 + 12.1, md + 3.3), xz(f, s1, md + 3.3)], my);
    // In this frame -d runs toward +s of the lobby.
    const ef = frameOn(xz(f, 0, -1), xz(f, 0, 0)), run = 4.8 * 1.73;
    for (const a of [md + 1.1, md + 2.7]) escalator(k, ef, a, y0, my, -(s0 + 12 - 1.2 - run));
    // Round columns.
    for (const s of [mid - 6.5, mid + 6.5]) { const c = xz(f, s, d1 - 2.6); m.use({ mat: 'plaster', tint: '#ddd8cf' }); column(k, c[0], c[1], 0.75, y0, y1, 20); }
    // Reception desk and the name wall behind it.
    const q = d0 + 8.6, c0 = mid - 2;
    m.use({ mat: 'timber', tint: '#b08a60' }).box(f, c0, y0 + 0.1, q, c0 + 4.5, y0 + 1.05, q + 0.8, 15);
    m.use(M.marble).box(f, c0 - 0.05, y0 + 1.05, q - 0.05, c0 + 4.55, y0 + 1.12, q + 0.85, 63);
    m.use(M.lamp).box(f, c0 + 0.1, y0, q + 0.6, c0 + 4.4, y0 + 0.1, q + 0.7, 1);
    m.sign(f, mid - 1, my + 2.6, mid + 7, my + 3.5, d0 + 0.04, { text: 'MARINA BAY RESIDENCES', color: '#4a3c2c', glow: 0.6, font: 'serif', weight: 400 });
    // Lift doors under the mezzanine.
    for (const s of [s1 - 7, s1 - 4]) {
      m.use(M.dark).rect(f, s - 0.15, y0, s + 1.75, y0 + 2.9, d0 + 0.04);
      m.use(M.steel).rect(f, s, y0, s + 0.78, y0 + 2.7, d0 + 0.06); m.rect(f, s + 0.82, y0, s + 1.6, y0 + 2.7, d0 + 0.06);
    }
    // Lounge.
    m.use(fab('#6b6258')).box(f, s1 - 6.5, y0, d1 - 7.5, s1 - 1, y0 + 0.02, d1 - 4.2, 16);
    sofa(k, f, s1 - 5.2, y0, d1 - 7.3, 3, '#2e3034');
    for (const s of [s1 - 6.3, s1 - 2]) sofa(k, f, s, y0, d1 - 6, 0.9, '#2e3034');
    m.use(M.walnut).box(f, s1 - 4.5, y0, d1 - 6, s1 - 2.9, y0 + 0.4, d1 - 5.2, 31);
    for (const [s, d] of [[c0 - 1, q + 0.4], [s1 - 1.2, d1 - 1.8], [s0 + 1, d1 - 1.8]]) {
      const c = xz(f, s, d); m.use(M.graniteDark).cyl(c[0], c[1], 0.4, y0, y0 + 0.7, 12, 0.55); shrub(k, c[0], y0 + 0.7, c[1], 0.8);
    }
    { const c = xz(f, s0 + 3.5, d1 - 3.5); m.use(M.graniteDark).cyl(c[0], c[1], 0.8, y0, y0 + 0.6, 14); tree(k, c[0], y0 + 0.6, c[1], 5); }
    // Pendant cluster.
    for (let i = 0; i < 9; i++) {
      const c = xz(f, mid + r.range(-2, 2), d1 - 7 + r.range(-1.5, 1.5)), y = y0 + r.range(5.5, 8);
      m.use(M.dark).cyl(c[0], c[1], 0.01, y, y1, 3, 0.01, false);
      m.use(M.lamp).cyl(c[0], c[1], 0.15, y - 0.5, y, 8, 0.15, false);
    }
    for (const t of [0.2, 0.5, 0.8]) m.light({ pos: P(s0 + (s1 - s0) * t, y0 + 7.5, d1 - 5), color: '#ffe4c4', intensity: 1.1, range: 16 });
    for (const t of [0.35, 0.7]) m.light({ pos: P(s0 + (s1 - s0) * t, y0 + 3.5, d0 + 8), color: '#ffd8a8', intensity: 0.8, range: 10 });
  });
}

/** Restaurant or bar behind a shopfront. */
export function eatery(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d1: number, d0: number, seed: number, wallC: Hex, seat: Hex) {
  const m = k.m, r = new Rng(seed), P = (s: number, y: number, d: number): Vec3 => at(f, s, y, d);
  indoors(k, () => {
    shell(m, f, s0, s1, y0, y1, d0, d1, { mat: 'timber', tint: '#7a5c44' }, { mat: 'plaster', tint: wallC }, { mat: 'paint', tint: '#3c3834' });
    m.use(M.walnut);
    for (let s = s0 + 0.4; s < s1 - 0.2; s += 0.6) m.box(f, s, y1 - 0.5, d0 + 0.2, s + 0.08, y1, d1 - 0.2, 44);
    // Bar counter and backlit shelves.
    const b0 = s0 + 1.5, b1 = s1 - 1.5;
    m.use({ mat: 'tile', tint: '#3e4a48' }).box(f, b0, y0, d0 + 1.6, b1, y0 + 1.05, d0 + 2.3, 13);
    m.use(M.marble).box(f, b0 - 0.05, y0 + 1.05, d0 + 1.55, b1 + 0.05, y0 + 1.12, d0 + 2.45, 63);
    m.use({ mat: 'emissive', tint: '#8a6a48', glow: 0.5, glowColor: '#ffc890', indoor: 0.6 }).rect(f, b0, y0 + 1.3, b1, y0 + 3.1, d0 + 0.02);
    for (let j = 0; j < 3; j++) {
      const y = y0 + 1.4 + j * 0.55;
      m.use(M.walnut).box(f, b0, y, d0, b1, y + 0.05, d0 + 0.35, LEDGE);
      for (let s = b0 + 0.2; s < b1 - 0.2; s += r.range(0.25, 0.6)) m.use({ mat: 'paint', tint: r.pick(['#3d5a3a', '#6a3a24', '#a08a50', '#2c3440']) }).box(f, s, y + 0.05, d0 + 0.1, s + 0.09, y + 0.37, d0 + 0.19, FIN);
    }
    for (let s = b0 + 0.5; s < b1; s += 1.1) { const c = xz(f, s, d0 + 2.9); m.use(M.dark).cyl(c[0], c[1], 0.03, y0, y0 + 0.72, 4, 0.03, false); m.use(fab(seat)).cyl(c[0], c[1], 0.2, y0 + 0.72, y0 + 0.8, 8); }
    for (let s = s0 + 1.8; s < s1 - 1.2; s += 2.8) {
      const c: Vec2 = xz(f, s, d1 - 2.2);
      table(k, c[0], y0, c[1], 3);
      m.use(M.dark).cyl(c[0], c[1], 0.012, y0 + 2.6, y1, 3, 0.012, false);
      m.use(M.lamp).cyl(c[0], c[1], 0.25, y0 + 2.3, y0 + 2.6, 10, 0.1, false);
      if (d1 - d0 > 9) { const e = xz(f, s + 0.6, d1 - 4.8); table(k, e[0], y0, e[1], 2); }
    }
    const n = Math.max(1, Math.round((s1 - s0) / 7));
    for (let i = 0; i < n; i++) m.light({ pos: P(s0 + ((i + 0.5) * (s1 - s0)) / n, y1 - 1, (d0 + d1) / 2), color: '#ffd6a6', intensity: 1, range: 11 });
  });
}
