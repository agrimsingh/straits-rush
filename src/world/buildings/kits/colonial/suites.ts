// Long inter-war police block: four storeys between rusticated piers, louvred shutters swung open,
// a tall arched carriage entrance and a hipped clay roof.
import { clamp, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Part } from '../../core/types';
import { leaf, litPier, rustic, steel, uplights } from './dress';
import { M, dirOf } from './fitted';
import { TOPCAP, UNDER, bx, hz, side, spandrel } from './kit';
import { HORZ, archivolt, blk, courses } from './relief';
import { skirtRoof } from './roof';

export const isSuites = (part: Part) => part.p.x.hall === 'suites' && part.onGround && part.area > 400 && part.top > 10;

export function suites(ctx: BuildCtx, part: Part, front: number) {
  const m = new M(ctx, part, { grime: 0.75, autoRelief: false }), g = m.g, lod = m.lod, gy = m.gy, p = m.p;
  const RH = Math.min(p.roofH || 2.6, part.top * 0.25), H = part.top - RH, N = 4, FL = (H - 0.5) / N;
  const look = { roof: () => m.s('clay', p.roof, 0.03), ridge: () => m.s('clay', shadeHex(p.roof, 0.8), 0.03), gable: () => m.w(0.05), under: () => m.t(0.12, 0.7), fascia: () => m.t(0.08), vent: () => m.s('louvre', '#777777', 0) };
  const far = m.spec({ pattern: 'shutter', bay: 5.4, floor: FL, win: [0.46, 0.58], sill: 0.24, split: [4, 3], frame: m.frame, lit: p.lit, glowMode: m.on ? 'wash' : 'none', glowK: 1.2 });
  if (lod === 2) { g.facade(far); g.walls(part.poly, ctx.skirtY, gy + H, 5.4, 1, 1, gy); skirtRoof(g, part, gy + H, RH, 5, look, 0, 2); return; }
  skirtRoof(g, part, gy + H, RH, 6, look, lod ? 0.4 : 1.0, lod);
  const pane = m.spec({ interior: 'office', rooms: 'meeting', glass: p.glass, frame: '#8a8074', split: [4, 4], frameW: 1.5, lit: p.lit, warm: 0.8, emit: 0.75, blinds: 0.3, depth: 6 });
  const low = m.spec({ interior: 'food', rooms: 'cafe', glass: p.glass, frame: '#6e6458', split: [4, 3], frameW: 1.5, lit: 0.8, warm: 0.85, emit: 0.8, blinds: 0.1, depth: 7 });
  const d = dirOf(front), face = (e: { n: [number, number] }) => e.n[0] * d[0] + e.n[1] * d[1];
  const mains = part.edges.filter((e) => face(e) > 0.9 && e.len > 30);
  const gate = mains.length ? mains.reduce((a, b) => (b.len > a.len ? b : a)) : part.edges.reduce((a, b) => (b.len > a.len ? b : a));
  const OUT = 0.45, shutter = m.frame;

  const elevation = (f: Frame, rich: boolean, gateAt: boolean, seed: number) => {
    const L = f.len, n = Math.max(1, Math.round(L / 5.6)), bw = L / n, ww = Math.min(2.7, bw * 0.5), pw = Math.min(1.25, bw * 0.24);
    const mid = gateAt && n >= 3 ? n >> 1 : -1;
    if (lod) {
      m.cells(f, far, 5.4, FL, 0, 0, L, H, n, N, 0, seed);
      m.w(0.05); g.rect(f, 0, m.sk, L, 0);
      if (rich) { m.t(0.1); m.box(f, 0, 3 * FL + 0.2, L, 3 * FL + 0.6, 0, 0.5); }
      if (mid >= 0) { m.s('paint', '#3a3632', 0.1); g.rect(f, (mid + 0.5) * bw - 1.6, 0, (mid + 0.5) * bw + 1.6, 2 * FL - 0.8, 0.1); }
      return;
    }
    m.wash(0, 0.9);
    m.w(0.08); m.face(f, 0, m.sk, L, H, 0, 1, 0.92, undefined, rich ? uplights(bw, 0.4, 0.05, 0.14, 5, 2.8, bw / 2) : undefined);
    m.s('stone', m.accent, 0.05); blk(g, f, 0, m.sk, L, 0.45, 0, 0.12, HORZ);
    for (let i = 0; i <= n; i++) {
      const a = clamp(i * bw - pw / 2, 0, L - pw), b = a + pw;
      m.w(0.08); side(g, f, a, m.sk, H, 0, OUT, -1, 0.6); side(g, f, b, m.sk, H, 0, OUT, 1, 0.6);
      m.s('plaster', shadeHex(m.wall, 0.86), 0.06); g.rect(f, a, m.sk, b, H, OUT - 0.06);
      m.w(0.16);
      if (rich) {
        // rusticated courses up to the string course, plainer above
        rustic(m, f, a, b, 0.45, 3 * FL + 0.2, OUT - 0.06, 0.06, 0.75, false);
        litPier(m, f, a, b, 3 * FL + 0.6, H, OUT, 0.14, 0.05);
        m.t(0.12); blk(g, f, a - 0.1, 3 * FL - 0.15, b + 0.1, 3 * FL + 0.2, 0, OUT + 0.12);
      } else g.rect(f, a, 0, b, H, OUT);
      m.s('stone', m.accent, 0.06); blk(g, f, a - 0.06, m.sk, b + 0.06, 0.5, 0, OUT + 0.1);
    }
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * bw, l = c - ww / 2, r = c + ww / 2;
      for (let j = 0; j < N; j++) {
        if (i === mid && j < 2) continue;
        const h0 = j * FL + (j ? 0.95 : 0.75), h1 = (j + 1) * FL - 0.45, tr = h1 - 0.6;
        steel(m, f, l, h0, r, h1, 0, 0.35, j ? pane : low, seed + i * 7 + j * 29, rich ? 2 : 1, (tr - h0) / (h1 - h0), '#7a7064', 0.06);
        m.t(0.08); blk(g, f, l - 0.12, h0 - 0.15, r + 0.12, h0, 0, 0.2, HORZ);
        if (!rich) { m.s('shutter', shutter, 0.04); g.rect(f, l - 0.6, h0, l - 0.05, tr, 0.05); g.rect(f, r + 0.05, h0, r + 0.6, tr, 0.05); continue; }
        const open = 0.35 + ((i * 5 + j * 3 + seed) % 4) * 0.22, lw = Math.min(0.68, (bw - pw - ww) / 2 - 0.1);
        leaf(m, f, l, 0.06, h0 + 0.03, tr - 0.05, lw, -1, open, shutter, 0.05);
        leaf(m, f, r, 0.06, h0 + 0.03, tr - 0.05, lw, 1, open, shutter, 0.05);
        if (j === 0 && i % 4 === 1) m.spill(f, c, 3, 1.2, '#ffd4a0', 12, 11);
      }
      if (i === mid) entrance(f, c, Math.min(1.7, bw / 2 - pw / 2 - 0.3));
    }
    // string course under the top storey and the eaves cornice
    m.wash(3 * FL - 2, 0.7);
    m.t(0.12); m.cornice(f, 0, L, 3 * FL + 0.65, 0, OUT + 0.3, 0.45);
    m.cornice(f, 0, L, H, 0, OUT + 0.25, 0.4);
  };

  /** Carriage arch rising through two storeys. */
  const entrance = (f: Frame, c: number, hw: number) => {
    const top = 2 * FL - 0.5, hs = top - hw, D = 4;
    const back = m.cut(f, c - hw, 0, c + hw, top, 0, D) ?? -D;
    m.w(0.14); spandrel(g, f, 'round', c - hw, c + hw, hs, top, 12, 0, D);
    side(g, f, c - hw, 0, hs, back, 0, 1, 0.6); side(g, f, c + hw, 0, hs, back, 0, -1, 0.6);
    g.pane(f, low, c - hw, 0, c + hw, top, back, { bars: true, seed: 3 });
    m.s('paving', '#8e8a82', 0.05); hz(g, f, c - hw, c + hw, 0.05, back, 0.6);
    m.t(0.16); archivolt(g, f, 'round', c - hw, c + hw, hs, top, 0.4, 12, 0, 0.3);
    for (const sg of [-1, 1]) { const a = sg < 0 ? c - hw - 0.4 : c + hw; courses(g, f, a, a + 0.4, 0.1, hs - 0.3, 0, 0.25, 0.6); blk(g, f, a - 0.1, hs - 0.3, a + 0.5, hs, 0, 0.4); }
    bx(g, f, c - 0.25, top - 0.1, c + 0.25, top + 0.7, 0, 0.45, TOPCAP | UNDER);
    m.lamp(f, c, hs - 0.7, -0.55, 0.1); m.spill(f, c, 3.5, -1, '#ffd4a0', 18, 12);
    if (p.label) {
      m.s('paint', '#3a3630', 0.05); blk(g, f, c - hw, hs - 0.7, c + hw, hs, -0.6, -0.5, HORZ);
      m.sign(f, c - hw + 0.1, hs - 0.65, c + hw - 0.1, hs - 0.05, -0.5, { text: p.label, face: 'serif', fg: '#e8dcc0', glow: 0.6, pad: 0.1 });
    }
  };

  for (const e of part.edges) {
    if (e.hole) continue;
    const f = frameOf(e, gy);
    if (e.len < 4.5 || (e.ctx.abut > 3 && !e.ctx.exposed)) {
      m.w(0.06); g.rect(f, 0, m.sk, f.len, H);
      if (!lod && e.len > 1.5) { m.t(0.1); blk(g, f, 0, 3 * FL + 0.2, f.len, 3 * FL + 0.6, 0, 0.3, HORZ); }
      continue;
    }
    elevation(f, face(e) > -0.5, e === gate, e.i * 23);
  }
}
