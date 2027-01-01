// Rear podium under Chevron House, with the Raffles Place entrance.
import type { HeroFrame } from '../../api';
import type { Vec2 } from '../../../core/types';
import { shop } from './interior';
import { CANOPY, LEDGE, LOCAL, REAR, S, bx, cap, grid, lf, light, louvreAt, place, pn, rc, rv, toLocal, y, P } from './kit';
import type { C } from './kit';
import { MID, OUTLINE, alley, northU, pillar } from './podium';

const GF = 5.0;

/** Coffered concrete grid, as on the podium faces around Chevron House. */
function coffers(c: C, f: HeroFrame, h0: number, h1: number, seed: number) {
  const m = c.m, nx = Math.max(1, Math.round(f.len / 1.8)), ny = Math.max(1, Math.round((h1 - h0) / 1.8)), w = f.len / nx, h = (h1 - h0) / ny;
  if (c.lod) { pn(m, f, 0, h0, f.len, h1, -0.3, { room: 'office', tint: '#4a5a68', lit: 0.5, kelvin: 3600, cell: [w, h], litShare: 0.12, seed, frame: [0.35, 0.4], frameColor: '#cfcac0' }); return; }
  const mod = m.module(`coffer-${w.toFixed(2)}-${h.toFixed(2)}`, (q) => {
    q.use(S.stone);
    q.rect(LOCAL, 0, 0, w, 0.4); q.rect(LOCAL, 0, h - 0.3, w, h); q.rect(LOCAL, 0, 0.4, 0.3, h - 0.3); q.rect(LOCAL, w - 0.3, 0.4, w, h - 0.3);
    q.reveal(LOCAL, 0.3, 0.4, w - 0.3, h - 0.3, -0.4, 0);
    q.box(LOCAL, 0.2, 0.3, 0, w - 0.2, 0.4, 0.15, LEDGE);
    q.pane(LOCAL, 0.3, 0.4, w - 0.3, h - 0.3, -0.4, { room: 'office', tint: '#4a5a68', lit: 0, reflect: 0.4 });
  });
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const on = (Math.floor(i / 4) * 7 + j * 3 + seed) % 8 === 0;
    place(m, mod, f, i * w, h0 + j * h, 0, { win: { lit: on ? 0.5 : 0, kelvin: 3200 + (j % 3) * 600, seed: seed + j * 50 + (i >> 1), blind: ((i * 13 + j * 7) % 5) / 6 } });
  }
}

function westFront(c: C) {
  const m = c.m, f = lf(...OUTLINE[4], ...OUTLINE[5]), L = f.len, rec = 6;
  // Upper fritted curtain wall.
  const n = 10, w = L / n;
  // One continuous hall per storey, so the glazing reads as a single atrium.
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const a = GF + 0.6 + j * 5, b = a + 5, g = Math.floor(i / 5);
    pn(m, f, i * w, a, (i + 1) * w, b, c.lod ? -0.2 : -0.1, { room: 'office-open', tint: '#4f6a78', lit: (i + j) % 4 ? 0.4 : 0, kelvin: 3600 + g * 600, reflect: 0.7, depth: 10, seed: 700 + g + j * 20, crop: [(i % 5) / 5, 0, ((i % 5) + 1) / 5, 1], ...(c.lod ? { bars: [3, 3] as [number, number], frameColor: '#b8c2ca' } : {}) });
  }
  grid(c, f, 0, GF + 0.6, L, GF + 10.6, -0.1, 1.45, 0.08, 0.14, S.steel);
  if (!c.lod) { m.use(S.frost); for (let i = 0; i < n; i += 3) rc(m, f, i * w, GF + 5.6, (i + 1) * w, GF + 10.6, -0.02); }
  m.use(S.white); bx(m, f, 0, GF + 10.6, -0.6, L, REAR + 0.4, 0.1, 51);
  m.use(S.blue); bx(m, f, 0, GF + 0.6, -0.6, L, GF + 0.9, 0.12, LEDGE);
  // Canopy.
  m.use(S.steel); bx(m, f, 1, CANOPY - 0.4, 0, L - 1, CANOPY, 3, c.lod === 2 ? 49 : 61);
  m.sign(f, 12, y(CANOPY + 0.05), 26, y(CANOPY + 1.2), 3.05, { text: '30 RAFFLES PLACE', color: '#f2f2f0', glow: 1.5, font: 'sans', weight: 700 });
  m.use(S.white2); rc(m, f, 0, GF, L, GF + 0.6);
  // Arcade.
  m.use(S.soffit); bx(m, f, 0, GF, -rec, L, GF + 0.1, 0, 32);
  m.use(S.paveA); bx(m, f, 0, 0, -rec, L, 0.1, 1, 17);
  m.use(S.stone); rv(m, f, 0, 0.1, L, GF, -rec, 0);
  for (let i = 0; i <= 5; i++) { const p = P(f, Math.min(L - 0.6, Math.max(0.6, (L * i) / 5)), 0, -0.6); pillar(c, ...toLocal([p[0], p[2]]), GF); }
  shop(c, f, { s0: 0.4, s1: 3.6, h: GF, d: -rec, depth: 5, fit: 'retail', seed: 41 });
  alley(c, f, 4, 10, GF, 12);
  shop(c, f, { s0: 10.6, s1: 26, h: GF, d: -rec, depth: 8, fit: 'lobby', name: 'Chevron House', color: '#1d3f7a', live: true, seed: 42 });
  shop(c, f, { s0: 26.6, s1: L - 0.4, h: GF, d: -rec, depth: 7, fit: 'cafe', name: 'Toast Box', color: '#6a3a1e', seed: 43 });
  m.use(S.stone);
  for (const [a, b] of [[0, 0.4], [3.6, 4], [10, 10.6], [26, 26.6], [L - 0.4, L]]) rc(m, f, a, 0, b, GF, -rec);
  if (!c.lod) {
    m.use(S.lamp); for (let s = 2; s < L - 1; s += 3) for (const d of [-1.5, -4.5, 1.5]) bx(m, f, s, (d > 0 ? CANOPY - 0.4 : GF) - 0.03, d, s + 0.3, d > 0 ? CANOPY - 0.4 : GF, d + 0.3, 32);
    light(m, P(f, 8, GF - 0.6, -3), '#fff0dc', 1.2, 14, true);
  }
}

export function rear(c: C) {
  const m = c.m, o5 = OUTLINE[5], o6 = OUTLINE[6];
  const s0: Vec2 = [o6[0] + ((o5[0] - o6[0]) * (MID - o6[1])) / (o5[1] - o6[1]), MID];
  const pts: Vec2[] = [s0, [northU(MID) - 0.1, MID], OUTLINE[2], OUTLINE[3], OUTLINE[4], o5];
  m.use(S.roof); cap(m, pts, REAR);
  westFront(c);
  // Party walls against Singapore Land Tower's podium.
  m.use(S.concrete);
  for (const i of [1, 2, 3]) { const f = lf(...pts[i], ...pts[i + 1]); rc(m, f, 0, -0.3, f.len, REAR); }
  const sf = lf(...o5, ...s0);
  m.use(S.stone); rc(m, sf, 0, -0.3, sf.len, GF, c.lod ? -0.3 : 0);
  coffers(c, sf, GF, REAR - 0.6, 3);
  m.use(S.stone); bx(m, sf, 0, REAR - 0.6, -0.5, sf.len, REAR, 0, 17);
  for (let s = 6; s < sf.len - 10; s += 16) {
    louvreAt(c, sf, s, 2.6, s + 6, 4.4, c.lod ? -0.25 : 0.16);
    m.use(S.dark); rc(m, sf, s + 8, 0, s + 10.4, 2.8, c.lod ? -0.27 : 0.03);
  }
  if (c.lod < 2) for (const [u, v] of [[30, 44], [40, 46], [24, 80]]) { m.use(S.plant); bx(m, lf(u, v, u + 5, v), 0, REAR, -6, 5, REAR + 2.2, 0, 31); }
}
