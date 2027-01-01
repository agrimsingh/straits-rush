import type { Hex } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { M, door, indoors, shell, shrub, xz } from './kit';
import type { K } from './kit';

const fab = (tint: Hex): HeroSurface => ({ mat: 'fabric', tint });

/** Glazed front of a ground-floor room. Returns true when the caller should model the interior. */
export function front(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, room: HeroRoom, kelvin: number, doors: number[] = [], seed = 1, lit = 0.5) {
  const m = k.m, n = Math.max(1, Math.round((s1 - s0) / 1.8)), w = (s1 - s0) / n;
  if (k.lod) {
    m.pane(f, s0, y0, s1, y1, d - 0.2, { room, tint: '#3e4a54', lit, kelvin, reflect: 0.5, cell: [w * 3, y1 - y0], litShare: 1, seed, bars: [3, 2], frameColor: '#4c5258' });
    return false;
  }
  m.use({ mat: 'glass-clear', tint: '#8a9aa4' });
  for (let i = 0; i < n; i++) m.rect(f, s0 + i * w, y0, s0 + (i + 1) * w, y1, d);
  m.use(M.aluDark);
  for (let i = 0; i <= n; i++) m.box(f, s0 + i * w - 0.04, y0, d - 0.12, s0 + i * w + 0.04, y1, d + 0.1, 15);
  for (const y of y1 - y0 > 4.2 ? [y0, y0 + 3, y1 - 0.1] : [y0, y1 - 0.1]) m.box(f, s0, y, d - 0.06, s1, y + 0.1, d + 0.08, 51);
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
/** Residential lobby: pale stone walls and piers, a dark polished band along the glass, reception and lifts. */
export function lobby(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d1: number, d0: number) {
  const m = k.m, mid = (s0 + s1) / 2, P = (s: number, y: number, d: number) => at(f, s, y, d);
  indoors(k, () => {
    shell(m, f, s0, s1, y0, y1, d0, d1, M.granite, { ...M.travertine, tint: '#9a8a70' }, { ...M.plaster, tint: '#a09c96' });
    m.use(M.graniteDark).box(f, s0, y0, d1 - 2.6, s1, y0 + 0.01, d1, 16);
    m.use(M.travertine);
    for (let s = s0 + 3; s < s1 - 2; s += 6) m.box(f, s - 0.6, y0, d1 - 1.2, s + 0.6, y1, d1 - 0.3, 15);
    m.use(M.lamp);
    for (let s = s0 + 1.5; s < s1 - 1; s += 2.4) for (let d = d1 - 2; d > d0 + 1; d -= 2.4) m.box(f, s, y1 - 0.02, d, s + 0.22, y1, d + 0.22, 32);
    m.box(f, s0 + 0.5, y1 - 0.25, d0 + 0.3, s1 - 0.5, y1 - 0.2, d0 + 0.45, 33);
    // Reception.
    m.use(M.walnut).box(f, mid - 2.5, y0 + 0.1, d0 + 1.8, mid + 2.5, y0 + 1.05, d0 + 2.6, 15);
    m.use(M.marble).box(f, mid - 2.55, y0 + 1.05, d0 + 1.75, mid + 2.55, y0 + 1.12, d0 + 2.65, 63);
    m.use(M.lamp).box(f, mid - 2.4, y0, d0 + 2.4, mid + 2.4, y0 + 0.1, d0 + 2.5, 1);
    m.use({ mat: 'bronze', tint: '#6a5440' }).box(f, mid - 3.5, y0, d0, mid + 3.5, y1, d0 + 0.08, 13);
    m.sign(f, mid - 2.8, y0 + 2.4, mid + 2.8, y0 + 3, d0 + 0.12, { text: 'MARINA BAY SUITES', color: '#e8dcc4', glow: 0.6, font: 'sans', weight: 500 });
    for (const s of [s0 + 1.5, s0 + 4, s1 - 5.6, s1 - 3.1]) {
      m.use(M.dark).rect(f, s - 0.15, y0, s + 1.75, y0 + 2.9, d0 + 0.04);
      m.use(M.steel).rect(f, s, y0, s + 0.78, y0 + 2.7, d0 + 0.06); m.rect(f, s + 0.82, y0, s + 1.6, y0 + 2.7, d0 + 0.06);
    }
    const q = Math.min(d1 - 4.5, d0 + 4.2);
    for (const s of [s0 + 2, s1 - 5]) {
      m.use(fab('#77706a')).box(f, s - 0.6, y0, q - 0.4, s + 3.6, y0 + 0.02, q + 2.2, 16);
      sofa(k, f, s, y0, q, 3, '#d8d2c6');
      m.use(M.graniteDark).box(f, s + 0.8, y0, q + 1.3, s + 2.2, y0 + 0.4, q + 2, 31);
    }
    for (const s of [mid - 3.6, mid + 3.6]) { const c = xz(f, s, d0 + 2.2); m.use(M.graniteDark).cyl(c[0], c[1], 0.35, y0, y0 + 0.7, 10, 0.45); shrub(k, c[0], y0 + 0.7, c[1], 0.7); }
    const n = Math.max(2, Math.round((s1 - s0) / 7));
    for (let i = 0; i < n; i++) m.light({ pos: P(s0 + ((i + 0.5) * (s1 - s0)) / n, y1 - 0.8, (d0 + d1) / 2 + 1), color: '#ffe6cc', intensity: 0.8, range: 12 });
  }, 0.12);
}
