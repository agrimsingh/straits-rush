// Three-light windows with louvred transoms and rose timber shutters.
import { LOCAL } from '../../api';
import type { HeroFrame } from '../../api';
import { F, Q } from './kit';
import type { Kit } from './kit';
import { DARK, JOINERY, PANEL, REVEAL, ROSES, SLAT, STAINED, TRIM, glass } from './look';
import { HW, REV } from './plan';

export type Kind = 'low' | 'mid' | 'high' | 'top';
export interface Win { kind: Kind; /** opening of each leaf in degrees, 0 closed */ open: [number, number, number]; lit?: number; blind?: number; seed: number; hw?: number; bare?: boolean }

/** Deterministic 0..1 noise. */
export const rnd = (a: number, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

/** One shutter leaf hinged at the origin, running along +s, centred on d = 0. */
function leaf(k: Kit, w: number, h: number, tone: number, rich: boolean) {
  const f = LOCAL, t = 0.025, g0 = h * 0.64, g1 = h - 0.1, m = 0.09;
  k.use(ROSES[tone]);
  k.box(f, 0, 0, -t, w, h, t, rich ? 63 : 15);
  for (const sg of [1, -1]) {
    const G: HeroFrame = sg > 0 ? f : { o: [w, 0], t: [-1, 0], n: [0, -1], len: w };
    const d = t + 0.006;
    k.use(STAINED[tone]); k.rect(G, m, g0, w - m, g1, d);
    k.use(ROSES[tone]);
    if (rich) {
      for (const i of [1, 2]) { const x = m + ((w - 2 * m) * i) / 3; k.rect(G, x - 0.014, g0, x + 0.014, g1, d + 0.006); }
      for (const y of [g0 + (g1 - g0) * 0.22, g0 + (g1 - g0) * 0.8]) k.rect(G, m, y - 0.016, w - m, y + 0.016, d + 0.008);
      // raised stiles around the glazing and a sunk lower panel
      k.box(G, m - 0.03, g0 - 0.03, t, w - m + 0.03, g0 + 0.01, t + 0.018, 49);
      k.use(PANEL); k.rect(G, m, 0.12, w - m, g0 - 0.12, d);
      k.use(ROSES[tone]); k.box(G, m + 0.04, 0.16, t, w - m - 0.04, g0 - 0.16, t + 0.016, 29);
    } else { const x = w / 2; k.rect(G, x - 0.02, g0, x + 0.02, g1, d + 0.006); k.use(PANEL); k.rect(G, m, 0.12, w - m, g0 - 0.12, d); }
  }
}

/** Place a leaf hinged at (s, d) of f. `dir` 1 runs toward +s when closed. */
export function shutter(k: Kit, f: HeroFrame, s: number, y: number, d: number, w: number, h: number, deg: number, dir: 1 | -1, tone: number, rich = true) {
  const a = (deg * Math.PI) / 180, cs = Math.cos(a) * dir, sn = Math.sin(a);
  const o = Q(f, s, d), e = Q(f, s + cs, d + sn);
  const g = F(o, e);
  const W = +w.toFixed(2), H = +h.toFixed(2);
  k.inst(`leaf${W}_${H}_${tone}_${rich ? 1 : 0}`, g, 0, y, 0, (q) => leaf(q, W, H, tone, rich));
}

function slats(k: Kit, f: HeroFrame, a: number, e: number, y0: number, y1: number, d: number, n: number) {
  k.use(SLAT);
  const p = (y1 - y0) / n;
  for (let i = 0; i < n; i++) { const y = y0 + i * p; k.quad(k.p(f, a, y + p * 0.2, d + 0.04), k.p(f, e, y + p * 0.2, d + 0.04), k.p(f, e, y + p * 0.8, d + 0.01), k.p(f, a, y + p * 0.8, d + 0.01)); }
}

/** Height of the rectangular part and rise of the arch. */
export const dims = (kind: Kind): [number, number] => (kind === 'low' ? [2.55, 0] : kind === 'mid' ? [1.95, 0.32] : kind === 'high' ? [1.6, 0] : [1.5, 0]);

export function window3(k: Kit, f: HeroFrame, c: number, y: number, w: Win, rich = true) {
  const hw = w.hw ?? HW, [h, rise] = dims(w.kind), a = c - hw, e = c + hw, d = -REV;
  const louvre = w.kind === 'low' || w.kind === 'mid';
  const tr = w.kind === 'low' ? y + 1.85 : w.kind === 'mid' ? y + 1.6 : y + h;
  const top = y + h;
  k.use(REVEAL);
  k.jamb(f, a, y, top, d, 0, 1); k.jamb(f, e, y, top, d, 0, -1); k.flat(f, a, e, d, 0, y);
  if (rise) k.segSoffit(f, k.segPts(c, top, hw, rise, rich ? 6 : 4), d, 0); else k.flat(f, a, e, d, 0, top, true);
  k.pane(f, a, y, e, tr, d, glass(w.seed, w.lit ?? 0, { room: w.kind === 'top' ? 'restaurant' : rnd(w.seed, 3) < 0.5 ? 'office' : 'home', blind: w.blind ?? 0, kelvin: w.kind === 'top' ? 3400 : 3000 }));
  if (louvre) { k.use(DARK); k.rect(f, a, tr, e, top + rise, d); }
  const lw = (2 * hw) / 3, t = 0.07, dd = d + 0.06;
  k.use(JOINERY);
  k.box(f, a, y, d, a + t, top, dd, 9); k.box(f, e - t, y, d, e, top, dd, 5);
  k.box(f, a + t, y, d, e - t, y + t, dd, 17);
  if (!rise) k.box(f, a + t, top - t, d, e - t, top, dd, 33);
  else { const p = k.segPts(c, top, hw, rise, 6); for (let i = 0; i < 6; i++) k.shape(f, [p[i + 1], p[i], [p[i][0], p[i][1] + 0.01], [p[i + 1][0], p[i + 1][1] + 0.01]].map(([s, q], j) => [s, j < 2 ? q - t : q] as [number, number]), dd); }
  for (const i of [1, 2]) k.box(f, a + i * lw - 0.04, y + t, d, a + i * lw + 0.04, rise ? top + rise - 0.05 : top - t, dd, 13);
  if (louvre) {
    k.box(f, a + t, tr - 0.05, d, e - t, tr + 0.05, dd + 0.01, 49);
    for (let i = 0; i < 3; i++) {
      const x0 = a + i * lw + 0.04, x1 = a + (i + 1) * lw - 0.04;
      k.use(JOINERY); k.rect(f, x0, y + 1.2, x1, y + 1.25, dd - 0.01);
      slats(k, f, x0, x1, tr + 0.06, rise ? top + (i === 1 ? rise - 0.08 : 0.12) : top - t, d, rich ? 7 : 5);
    }
  } else for (let i = 0; i < 3; i++) k.rect(f, a + i * lw + 0.04, y + h * 0.62, a + (i + 1) * lw - 0.04, y + h * 0.62 + 0.05, dd - 0.01);

  if (w.kind === 'mid') {
    k.use(TRIM);
    k.ledge(f, a - 0.12, y - 0.15, 0, e + 0.12, y + 0.02, 0.18);
    if (rich) k.box(f, a - 0.04, y - 0.22, 0, e + 0.04, y - 0.15, 0.08, 45);
    k.slab(f, [[c - 0.09, top + rise - 0.02], [c + 0.09, top + rise - 0.02], [c + 0.13, top + rise + 0.32], [c - 0.13, top + rise + 0.32]], 0, 0.08);
  }
  if (w.bare) return;
  const lh = (louvre ? tr - 0.06 : top - 0.04) - y - 0.02, tone = Math.floor(rnd(w.seed, 9) * 3);
  const hd = -0.06;
  shutter(k, f, a + 0.03, y + 0.03, hd, lw - 0.04, lh, w.open[0], 1, tone, rich);
  shutter(k, f, a + lw + 0.01, y + 0.03, hd, lw - 0.03, lh, w.open[1], 1, tone, rich);
  shutter(k, f, e - 0.03, y + 0.03, hd, lw - 0.04, lh, w.open[2], -1, tone, rich);
}

/** Distant stand-in. */
export function farWindow(k: Kit, f: HeroFrame, c: number, y: number, w: Win) {
  const hw = w.hw ?? HW, [h, rise] = dims(w.kind), a = c - hw, e = c + hw, d = -REV;
  const louvre = w.kind === 'low' || w.kind === 'mid', tr = w.kind === 'low' ? y + 1.85 : w.kind === 'mid' ? y + 1.6 : y + h;
  k.use(REVEAL); k.reveal(f, a, y, e, y + h + rise, d, 0);
  k.pane(f, a, y, e, tr, d, glass(w.seed, w.lit ?? 0, { room: w.kind === 'top' ? 'restaurant' : 'office', kelvin: 3000, bars: [3, 1], frameColor: '#c9c6be', grade: { gain: 0.7, bar: 0.08 } }));
  if (louvre) { k.use({ mat: 'paint', tint: '#5a5956' }); k.rect(f, a, tr, e, y + h + rise, d); }
  if (w.kind === 'mid') { k.use(TRIM); k.box(f, a - 0.12, y - 0.14, 0, e + 0.12, y, 0.17, 49); }
  if (w.bare) return;
  k.use(ROSES[0]);
  const lw = (2 * hw) / 3;
  w.open.forEach((o, i) => {
    const x = i === 2 ? e - 0.03 : a + i * lw + 0.03, dir = i === 2 ? -1 : 1;
    // open leaves are drawn foreshortened on the wall plane
    const wd = o > 30 ? lw * 0.45 : lw - 0.04, x0 = Math.min(x, x + dir * wd);
    k.rect(f, x0, y, x0 + wd, tr - 0.05, o > 30 ? 0.02 : -0.06);
  });
}
