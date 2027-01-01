import { at, LOCAL, type HeroSurface } from '../../api';
import type { Vec2 } from '../../../core/types';
import { bulb, CLEAR, DARK, frames, inner, lamp, ledge, P2, SHELL, tube, y3, type K } from './kit';

const LINK: Vec2[] = [[-45.3, -90], [8.3, -72.5], [12.1, -83.9], [-41.5, -101.4]];
const Y0 = 5.4, Y1 = 9.9;
const FRAME: HeroSurface = { mat: 'aluminium', tint: '#55595e', rough: 0.4 };
const SKIN: HeroSurface = { mat: 'spandrel', tint: '#2c3036', rough: 0.2 };
const SOFFIT: HeroSurface = { mat: 'paint', tint: '#a4a6a8', rough: 0.6, ao: 1.4 };

/** OUE Link: enclosed footbridge over Collyer Quay. */
export function link({ m, g, lod }: K) {
  const F = frames(LINK), y0 = g + Y0, y1 = g + Y1, fl = y0 + 0.8, cl = y1 - 0.8, H = cl - fl;
  const L = F[0].len, W = F[1].len, f = F[0], n = 26, w = L / n;
  m.use(SOFFIT); m.cap(LINK, y0, true);
  m.use('roof'); m.cap(LINK, y1);
  const mod = lod === 0 ? m.module('link-bay', (q) => {
    q.use(SKIN); q.rect(LOCAL, 0, 0, w, 0.8); q.rect(LOCAL, 0, 0.8 + H, w, Y1 - Y0);
    q.use(CLEAR); q.rect(LOCAL, 0, 0.8, w, 0.8 + H, -0.06);
    q.use(FRAME);
    q.box(LOCAL, -0.04, 0, 0, 0.04, Y1 - Y0, 0.08, SHELL);
    for (const h of [0.8, 0.8 + H]) q.box(LOCAL, 0, h - 0.04, -0.06, w, h + 0.04, 0.06, 1 | 16 | 32);
  }) : null;
  for (const s of [F[0], F[2]]) {
    if (mod) {
      for (let i = 0; i < n; i++) m.place(mod, s, i * w, y0, 0);
      m.use(FRAME); ledge(m, s, 0, L, y1 - 0.05, y1 + 0.1, -0.3, 0.1, 0.03, false);
    } else {
      m.use(SKIN); m.rect(s, 0, y0, L, fl); m.rect(s, 0, cl, L, y1);
      m.pane(s, 0, fl, L, cl, 0, { room: 'office', tint: '#4a5058', reflect: 0.25, lit: 0.5, kelvin: 3800, cell: [w * 2, H], litShare: 0.8, seed: 5, bars: [2, 1], frameColor: '#55595e' });
    }
  }
  m.use(SKIN); for (const s of [F[1], F[3]]) m.rect(s, 0, y0, s.len, y1);
  // Columns stand clear of the carriageway.
  m.use({ mat: 'paint', tint: '#b4b6b8', rough: 0.4 });
  for (const s of [3, 40, 53]) for (const d of [-2, -W + 2]) { const p = P2(f, s, d); tube(m, y3(p, g - 0.2), y3(p, y0), 0.45, 0.45, [14, 8, 4][lod]); }
  if (lod) return;
  // Soffit joints and downlights.
  m.use({ mat: 'paint', tint: '#6c6e70' });
  for (let s = 2; s < L; s += 2) m.box(f, s, y0 - 0.02, -W, s + 0.05, y0, 0, 32);
  m.use(lamp('#ffe6c8', 1.2));
  for (let s = 3; s < L - 2; s += 4) for (const d of [-3, -W + 3]) m.box(f, s, y0 - 0.04, d - 0.2, s + 0.4, y0, d + 0.2, 32);
  for (const s of [14, 28]) m.light({ pos: at(f, s, y0 - 1, -W / 2), color: '#ffe6c8', intensity: 0.8, range: 14, live: s === 14 });
  // Interior: a dim walkway.
  m.use(inner('granite', '#4a4a4c')); m.box(f, 0.2, fl - 0.1, -W + 0.2, L - 0.2, fl, -0.2, 16);
  m.use(inner('plaster', '#3a3a3c')); m.box(f, 0.2, cl, -W + 0.2, L - 0.2, cl + 0.1, -0.2, 32);
  m.use(inner('plaster', '#3c3a38')); m.box(f, 4, fl, -W / 2 - 0.2, L - 4, cl, -W / 2 + 0.2, 15);
  m.use(bulb('#ffe2c0', 0.8));
  for (let s = 2; s < L - 1; s += 3) for (const d of [-2.5, -W + 2.5]) m.box(f, s, cl - 0.04, d - 0.15, s + 0.3, cl, d + 0.15, 32);
  for (let s = 8; s < L - 8; s += 9) {
    for (const sg of [1, -1]) {
      const d = -W / 2 + sg * 1.2;
      m.use(inner('timber', '#5a4230')); m.box(f, s, fl, d - 0.3, s + 3, fl + 0.45, d + 0.3, 31);
      m.use(bulb(s % 2 ? '#ffcf98' : '#ffe8cc', 0.25)); m.box(f, s + 4, fl + 1, -W / 2 + sg * 0.25 - 0.04, s + 6, fl + 2.4, -W / 2 + sg * 0.25 + 0.04, 3);
    }
    for (const d of [-3, -W + 3]) m.light({ pos: at(f, s + 2, cl - 0.6, d), color: '#ffe2c0', intensity: 0.35, range: 8 });
  }
  m.use(DARK); for (const s of [F[1], F[3]]) m.box(s, 0, y1, -0.2, W, y1 + 0.3, 0, 1 | 2 | 16);
}
