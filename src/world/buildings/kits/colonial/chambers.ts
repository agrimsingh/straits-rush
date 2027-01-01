// Inter-war customs house: a deep colonnade under two storeys divided by giant pilasters, medallions between
// the floors, a recessed attic band and a domed rotunda on the rounded corner.
import { clamp, safeInset, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Part, Vec2 } from '../../core/types';
import { balusterSlot, litPier, steel, uplights } from './dress';
import { M, Run, W2, dirOf, tube } from './fitted';
import { BACK, TOPCAP, UNDER, bx, disc, hz, side } from './kit';
import { HORZ, VERT, annulus, balusters, blk, corniceP, courses } from './relief';
import { depthBehind, skirtRoof } from './roof';

export const isChambers = (part: Part) => part.p.x.hall === 'chambers' && part.onGround && part.area > 400 && part.top > 10 && part.edges.some((e) => e.len > 14);

/** The long edge facing `front`, and the run of short edges that rounds the corner before it. */
function plan(part: Part, front: number) {
  const es = part.edges, N = es.length, d = dirOf(front), dot = (e: Edge) => e.n[0] * d[0] + e.n[1] * d[1];
  const main = es.filter((e) => e.len > 14).reduce((a, b) => (dot(b) * Math.min(b.len, 40) > dot(a) * Math.min(a.len, 40) ? b : a));
  let first = main, turn: Edge[] = [];
  for (let i = (main.i + N - 1) % N, n = 0; n < 8 && es[i].len < 10; i = (i + N - 1) % N, n++) {
    if (!turn.length && dot(es[i]) > 0.97) first = es[i]; else turn.unshift(es[i]);
  }
  // drop the short edges that run back into the side wing
  while (turn.length > 2 && turn[0].n[0] * turn[1].n[0] + turn[0].n[1] * turn[1].n[1] < 0.5) turn = turn.slice(1);
  return { main, first, turn: turn.length >= 2 ? turn : [] };
}

export function chambers(ctx: BuildCtx, part: Part, front: number) {
  const m = new M(ctx, part, { grime: 0.55, autoRelief: false }), g = m.g, lod = m.lod, gy = m.gy, p = m.p;
  const k = part.top / 18, G = 4.7 * k, FL = 3.75 * k, C = G + 0.6 * k + 2 * FL, A = C + 3.1 * k, RH = part.top - A;
  const { main, first, turn } = plan(part, front);
  const look = { roof: () => m.s('clay', p.roof, 0.03), ridge: () => m.s('clay', shadeHex(p.roof, 0.8), 0.03), gable: () => m.w(0.05), under: () => m.t(0.1, 0.7), fascia: () => m.t(0.08), vent: () => m.s('louvre', '#777777', 0) };
  const far = m.spec({ pattern: 'punched', bay: 4.6, floor: FL, win: [0.5, 0.58], sill: 0.22, split: [3, 3], frame: m.frame, lit: p.lit, glowMode: m.on ? 'wash' : 'none', glowK: 1.2 });
  const farLow = m.spec({ pattern: 'punched', bay: 4.6, floor: G, win: [0.7, 0.78], sill: 0.02, split: [2, 1], interior: 'lobby', lit: 0.8, warm: 0.8 });
  const IN = 0.9, attic = safeInset(part.poly, IN);
  const roofPart = { ...part, poly: attic };
  if (lod === 2) {
    g.facade(far); g.walls(part.poly, ctx.skirtY, gy + A, 4.6, 1, 1, gy);
    skirtRoof(g, part, gy + A, RH, 4, look, 0, 2);
    return;
  }
  skirtRoof(g, roofPart, gy + A, RH, 5, look, lod ? 0 : 0.5, lod);
  const pane = m.spec({ interior: 'office', rooms: 'meeting', glass: p.glass, frame: m.frame, split: [6, 4], frameW: 1.3, lit: p.lit, warm: 0.7, emit: 0.7, blinds: 0.35, depth: 6 });
  const low = m.spec({ interior: 'lobby', rooms: 'lobby', glass: '#3a3e40', frame: '#3e3a36', split: [3, 2], frameW: 1.4, lit: 0.85, warm: 0.85, emit: 0.8, blinds: 0.1, depth: 8 });
  const att = m.spec({ interior: 'office', rooms: 'office', glass: '#6c7c84', frame: '#b8bcbc', split: [4, 2], frameW: 1.2, lit: p.lit, warm: 0.6, emit: 0.5, blinds: 0.4, reflect: 1.2, depth: 5 });
  const bal = balusterSlot(m, m.trim);
  const PIER = 0.4, D = 3.2, T = 1.0;

  const medal = (f: Frame, s: number, h: number, d: number) => {
    m.s('plaster', shadeHex(m.wall, 0.8), 0.03, 0.7); disc(g, f, s, h, 0.42, 10, d + 0.02);
    m.t(0.1); annulus(g, f, s, h, 0.24, 0.13, 10, d, 0.14);
    m.fine(f, s, () => { annulus(g, f, s, h, 0.06, 0.08, 8, d, 0.12); }, false, 0.7);
  };
  const rail = (f: Frame, s0: number, s1: number, h: number, d: number, H = 0.75) => {
    m.t(0.08); blk(g, f, s0, h + H - 0.14, s1, h + H, d, d + 0.22, HORZ); blk(g, f, s0, h, s1, h + 0.12, d, d + 0.2, HORZ);
    m.cells(f, bal, 0.3, 1, s0, h + 0.12, s1, h + H - 0.14, Math.max(1, Math.round((s1 - s0) / 0.3)), 1, d + 0.1);
  };

  /** One straight elevation. `walk` opens a colonnade at street level. */
  const elevation = (f: Frame, walk: boolean, rich: boolean, seed: number) => {
    const L = f.len, n = Math.max(1, Math.round(L / 4.7)), bw = L / n, ww = Math.min(2.3, bw * 0.52), pw = Math.min(1.3, bw - ww - 0.5);
    const top = G - 0.75;
    if (lod) {
      m.cells(f, walk ? farLow : far, 4.6, walk ? G : FL, 0, 0, L, G, n, 1);
      m.cells(f, far, 4.6, FL, 0, G, L, C, n, 2, 0, seed);
      m.w(0.05); g.rect(f, 0, m.sk, L, 0);
      m.t(0.1); m.box(f, 0, C - 0.4, L, C + 0.1, 0, 0.6); g.rect(f, 0, G - 0.2, L, G + 0.2, 0.1);
      if (rich) for (let i = 0; i <= n; i++) { const s = clamp(i * bw, pw / 2, L - pw / 2); g.rect(f, s - pw / 2, G, s + pw / 2, C - 0.4, 0.3); }
      return;
    }
    // ground storey
    if (walk) {
      m.wash(0, 1.2);
      m.walk(f, 0, L, top, D, '#d8d4cc', '#9c988f', 0.16);
      m.w(0.12, 0.9); m.face(f, 0, m.sk, L, top, -D, 1, 0.85);
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) * bw, hw = Math.min(1.6, bw / 2 - 0.6);
        steel(m, f, c - hw, 0.2, c + hw, top - 0.35, -D, 0.3, low, seed + i * 13, 3, 0.78, '#3e3a36', 0.1);
        m.lamp(f, c, top, -D / 2 - 0.3, 0.4, '#ffdcae', 3);
        if (i % 3 === 1) m.spill(f, c, top - 0.6, -1.6, '#ffd4a0', 14, 11);
        if (i) { m.t(0.12, 0.8); blk(g, f, i * bw - 0.3, top - 0.35, i * bw + 0.3, top, -D, -T, VERT); hz(g, f, i * bw - 0.3, i * bw + 0.3, top - 0.35, -D, -T, false, 0.6, 0.8); }
      }
      m.wash(0, 0.5);
      m.w(0.08); bx(g, f, 0, top, L, G, -T, 0, UNDER | BACK);
      for (let i = 0; i <= n; i++) {
        const a = Math.max(0, i * bw - pw / 2), b = Math.min(L, i * bw + pw / 2);
        m.w(0.1); bx(g, f, a, m.sk, b, top, -T, -0.02, BACK);
        litPier(m, f, a, b, 0.8, top, 0, 0.19, 0.06);
        m.s('stone', m.accent, 0.08); bx(g, f, a - 0.08, m.sk, b + 0.08, 0.8, -T - 0.08, 0.1, TOPCAP | BACK);
        m.w(0.12);
        if (rich) { courses(g, f, a, b, 0.8, top, 0, 0.05, 0.62); blk(g, f, a - 0.06, top - 0.25, b + 0.06, top, -T, 0.12); }
      }
    } else {
      m.wash(0, 0.6); m.w(0.08); m.face(f, 0, m.sk, L, G, 0, 1, 1, undefined, rich ? uplights(bw, 0.5, 0.04, 0.15) : undefined);
      for (let i = 0; i < n; i++) { const c = (i + 0.5) * bw; steel(m, f, c - ww / 2, i % 4 === 1 ? 0.2 : 0.9, c + ww / 2, G - 1.0, 0, 0.4, low, seed + i * 5, rich ? 2 : 1, 0.75, '#3e3a36'); }
      m.s('stone', m.accent, 0.05); blk(g, f, 0, m.sk, L, 0.6, 0, 0.1, HORZ);
    }
    // two storeys between giant pilasters
    const y0 = G + 0.6 * k;
    m.wash(G, 0.4);
    m.s('plaster', shadeHex(m.wall, 0.88), 0.04, 0.9); m.face(f, 0, G, L, C, -0.25, 1, 0.9, undefined, rich ? uplights(bw, G + 0.3, 0.03, 0.12, 3.5, 2.4, bw / 2) : undefined);
    m.t(0.1); m.cornice(f, 0, L, G + 0.25, -0.25, 0.6, 0.5);
    for (let i = 0; i <= n; i++) {
      const a = Math.max(0, i * bw - pw / 2), b = Math.min(L, i * bw + pw / 2);
      m.w(0.08); side(g, f, a, G, C, -0.25, PIER - 0.25, -1, 0.6); side(g, f, b, G, C, -0.25, PIER - 0.25, 1, 0.6);
      litPier(m, f, a, b, G, C, PIER - 0.25, 0.19, 0.04);
      if (rich) { m.t(0.1); blk(g, f, a - 0.08, C - 1.25, b + 0.08, C - 1.0, -0.25, PIER - 0.15); blk(g, f, a - 0.06, G + 0.25, b + 0.06, G + 0.9, -0.25, PIER - 0.17); }
    }
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * bw, l = c - ww / 2, r = c + ww / 2;
      for (let j = 0; j < 2; j++) {
        const h0 = y0 + j * FL + 0.75 * k, h1 = h0 + 2.15 * k;
        steel(m, f, l, h0, r, h1, -0.25, 0.3, pane, seed + i * 7 + j * 31, rich ? 3 : 1, rich ? 0.7 : 0, m.frame, 0.06);
        if (rich) { m.t(0.08); blk(g, f, l - 0.1, h0 - 0.14, r + 0.1, h0, -0.25, -0.05, HORZ); }
      }
      if (rich) { medal(f, c, y0 + FL + 0.32 * k, -0.25); rail(f, i * bw + pw / 2, (i + 1) * bw - pw / 2, G + 0.25, -0.25, 0.7); }
    }
    // entablature and cornice
    m.wash(C - 3, 0.8);
    m.w(0.1); g.rect(f, 0, C - 1.0, L, C - 0.5, PIER - 0.2); hz(g, f, 0, L, C - 1.0, -0.25, PIER - 0.2, false, 0.5, 0.8);
    m.t(0.12); m.cornice(f, -0.2, L + 0.2, C + 0.15, PIER - 0.2, 0.7, 0.7);
    hz(g, f, 0, L, C + 0.1, -IN - 0.6, 0.3);
    m.w(0.08); blk(g, f, 0, C + 0.1, L, C + 0.55, -0.3, 0.05, HORZ);
  };

  // attic band set back behind the cornice
  const atticFace = (f: Frame, rich: boolean, seed: number) => {
    const L = f.len, n = Math.max(1, Math.round(L / 4.7)), bw = L / n;
    if (lod || L < 3) { if (L < 3) { m.w(0.06); g.rect(f, 0, C, L, A); } else m.cells(f, far, 4.6, FL, 0, C, L, A, n, 1, 0, seed); return; }
    m.wash(C, 0.6); m.w(0.07); m.face(f, 0, C, L, A);
    for (let i = 0; i < n; i++) {
      const a = i * bw + 0.55, b = (i + 1) * bw - 0.55;
      steel(m, f, a, C + 0.95 * k, b, A - 0.6 * k, 0, 0.3, att, seed + i * 3, rich ? 3 : 1, 0, '#a8acac', 0.06);
      if (rich && i) { m.t(0.1); blk(g, f, i * bw - 0.3, C + 0.5, i * bw + 0.3, A - 0.3, 0, 0.2, VERT); }
    }
    m.t(0.1); m.cornice(f, 0, L, A, 0, 0.35, 0.35);
  };

  const fr = frameBetween(first.a, main.b, gy), d = dirOf(front);
  const used = new Set<number>([main.i, first.i, ...turn.map((e) => e.i)]);
  elevation(fr, true, true, 11);
  for (const e of part.edges) {
    if (used.has(e.i) || e.hole) continue;
    const f = frameOf(e, gy);
    if (e.len < 3.2 || (e.ctx.abut > 3 && !e.ctx.exposed)) { m.w(0.05); g.rect(f, 0, m.sk, f.len, C); hz(g, f, -0.5, f.len + 0.5, C + 0.1, -IN - 0.8, 0); continue; }
    const rich = e.ctx.roadClass >= 3 || e.n[0] * d[0] + e.n[1] * d[1] > -0.5;
    elevation(f, e.len > 18 && rich && [0.15, 0.5, 0.85].every((t) => depthBehind(part, e.a[0] + e.t[0] * e.len * t, e.a[1] + e.t[1] * e.len * t, e.n[0], e.n[1]) > 14), rich, 100 + e.i * 17);
  }
  attic.forEach((q, i) => atticFace(frameBetween(q, attic[(i + 1) % attic.length], gy), true, 300 + i * 9));
  if (!lod) { m.w(0.05); g.cap(part.poly, gy + C + 0.08); }

  // ---- rotunda
  let c: Vec2, R: number, a0: number, sweep: number;
  if (turn.length) {
    const pts = [turn[0].a, ...turn.map((e) => e.b)], P0 = pts[0], P1 = pts[pts.length - 1], mid = pts[pts.length >> 1];
    c = circle(P0, mid, P1) ?? [(P0[0] + P1[0]) / 2, (P0[1] + P1[1]) / 2];
    R = clamp(Math.hypot(mid[0] - c[0], mid[1] - c[1]), 4, 7.5);
    a0 = Math.atan2(P0[1] - c[1], P0[0] - c[0]); sweep = Math.atan2(P1[1] - c[1], P1[0] - c[0]) - a0;
    if (sweep > 0) sweep -= Math.PI * 2;
    // close the gaps either side of the drum
    m.w(0.06);
    for (const [u, v] of [[P0, at2(c, R - 0.2, a0)], [at2(c, R - 0.2, a0 + sweep), P1]]) { const f = frameBetween(u, v, gy); if (f.len > 0.3) g.rect(f, 0, m.sk, f.len, C); }
  } else {
    R = 5; c = W2(fr, R + 0.5, -R + 1.5); a0 = Math.atan2(fr.nz, fr.nx) + 1.4; sweep = -2.8;
  }
  const RT = A + 1.2 * k, seg = lod ? 8 : 24, ring = (r: number, from = 0, sw = -Math.PI * 2, n = seg) => Array.from({ length: n + 1 }, (_, i) => at2(c, r, from + (sw * i) / n));
  const full = new Run(ring(R), gy), arcR = new Run(ring(R, a0, sweep, lod ? 5 : 14), gy);
  m.wash(0, 0.7);
  m.w(0.08); full.wall(g, m.sk, RT, 0, { glow: [0.12 * m.on, 0.05 * m.on] });
  m.t(0.12); full.slab(g, G - 0.2, G + 0.25, -0.2, 0.4, false);
  g.sweep(ring(R).slice(0, -1), gy + RT - 0.6, corniceP(0.6, 0.6));
  m.s('stone', m.accent, 0.06); full.slab(g, m.sk, 0.5, -0.2, 0.12, false);
  const nb = clamp(Math.round((Math.abs(sweep) * R) / 3.8), 2, 6), span = arcR.len / nb, ww = Math.min(2.2, span * 0.55);
  for (let i = 0; i < nb; i++) {
    const f = arcR.tangent((i + 0.5) * span, ww, -0.05), s0 = 0, s1 = f.len;
    for (let j = 0; j < 3; j++) {
      const h0 = j < 2 ? G + 0.6 * k + j * FL + 0.75 * k : C + 0.5 * k, h1 = h0 + (j < 2 ? 2.15 : 1.7) * k;
      m.win(f, s0, h0, s1, h1, { slot: pane, sw: 0.14, sd: 0.25, depth: 0.3, sc: m.trim, bars: [3, 2], seed: 500 + i * 11 + j });
    }
    if (!lod) medal(f, s1 / 2, G + 0.6 * k + FL + 0.32 * k, 0.08);
    if (i === nb >> 1) {
      m.win(f, -0.1, 0.5, s1 + 0.1, 3.4 * k, { slot: low, sw: 0.2, sd: 0.3, sc: m.trim, bars: [2, 1], barCol: '#3e3a36', seed: 7, sill: false });
      m.s('fabric', '#5a2e2a', 0.1); bx(g, f, -0.6, 3.6 * k, s1 + 0.6, 4.0 * k, -0.2, 1.3, TOPCAP | UNDER);
      if (!lod) { m.s('granite', '#8e8c88', 0.05); for (let q = 0; q < 3; q++) bx(g, f, -1.2 + q * 0.2, m.sk, s1 + 1.2 - q * 0.2, 0.5 - q * 0.16, -0.3, 0.8 + q * 0.4, TOPCAP); }
      m.spill(f, s1 / 2, 3.4, 1.2);
    } else m.win(f, 0.2, 1.1, s1 - 0.2, 3.4 * k, { slot: low, sw: 0.14, sd: 0.25, sc: m.trim, bars: [2, 2], barCol: '#3e3a36', seed: 20 + i });
    if (!lod && i) {
      const q = arcR.tangent(i * span, 1.1, -0.1);
      m.w(0.12); blk(g, q, 0, G + 0.25, 1.1, RT - 2.0 * k, -0.2, 0.3, VERT);
      m.t(0.1); blk(g, q, -0.08, RT - 2.3 * k, 1.18, RT - 2.0 * k, -0.2, 0.4);
    }
  }
  if (!lod) {
    m.t(0.1); arcR.slab(g, G + 0.9, G + 1.05, 0.1, 0.4);
    for (let s = 0.5; s < arcR.len - 2.5; s += 3) { const q = arcR.chord(s, s + 2.4, 0.25); m.t(0.1); m.fine(q, 1, () => balusters(g, q, 0, q.len, G + 0.25, G + 0.9, 0, 0.3)); }
  }
  if (p.label) {
    const words = p.label.split(' '), cw = 0.62, tot = p.label.length * cw; let s = arcR.len / 2 - tot / 2;
    for (const w of words) { const q = arcR.tangent(s + (w.length * cw) / 2, w.length * cw, 0.02); m.sign(q, 0, RT - 1.75 * k, q.len, RT - 0.85 * k, 0.02, { text: w, face: 'serif', fg: '#26282c', glow: 0.2, pad: 0.05 }); s += (w.length + 1) * cw; }
  }
  // shallow dome and finial
  m.wash(RT, 1.0); m.w(0.1);
  const prof: Vec2[] = [[R - 0.3, 0], [R - 0.3, 0.5], [R * 0.82, 1.3], [R * 0.6, 2.1], [R * 0.32, 2.7], [0.9, 3.0]];
  for (let i = 0; i < prof.length - 1; i++) tube(g, c[0], gy + RT + prof[i][1] * k, c[1], prof[i][0], (prof[i + 1][1] - prof[i][1]) * k, seg, prof[i + 1][0], 0.14 * m.on, 0.1 * m.on);
  m.t(0.1); g.cyl(c[0], gy + RT + 3.0 * k, c[1], 1.1, 0.3, 10); g.cyl(c[0], gy + RT + 3.3 * k, c[1], 0.35, 3.2 * k, 8, 0.12);
  if (!lod) {
    m.s('plaster', shadeHex(m.wall, 0.85), 0.08);
    for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; for (let j = 1; j < 5; j++) g.beam([c[0] + Math.cos(t) * prof[j][0], gy + RT + prof[j][1] * k, c[1] + Math.sin(t) * prof[j][0]], [c[0] + Math.cos(t) * prof[j + 1][0], gy + RT + prof[j + 1][1] * k, c[1] + Math.sin(t) * prof[j + 1][0]], 0.07, 3); }
  }
}

const at2 = (c: Vec2, r: number, a: number): Vec2 => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
function circle(a: Vec2, b: Vec2, c: Vec2): Vec2 | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-6) return null;
  const A = a[0] ** 2 + a[1] ** 2, B = b[0] ** 2 + b[1] ** 2, C = c[0] ** 2 + c[1] ** 2;
  return [(A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d];
}
