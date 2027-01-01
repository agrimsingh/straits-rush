// South Indian mosque: a gateway flanked by two tiered minarets with small domes, a pierced parapet between
// them, and a prayer hall behind under a hipped roof.
import { clamp, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameOf, subFrame } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Building, Edge, Part } from '../../core/types';
import { balusterSlot, litPier, uplights } from './dress';
import { M, dirOf, faces, frontOf, ringOf } from './fitted';
import { BACK, TOPCAP, UNDER, bx, flip, hz, side, spandrel } from './kit';
import { HORZ, VERT, archivolt, blk, lathe } from './relief';
import { depthBehind, skirtRoof } from './roof';

const isGate = (q: Part) => q.onGround && q.area > 8 && q.area < 80 && q.obb.hu > 2.4;
export const isGatehouse = (b: Building, part: Part) => part.p.x.hall === 'gatehouse' && part.onGround && ((isGate(part) && b.parts.length > 1) || (part.area >= 80 && part.top > 4));

function gate(m: M, f: Frame, D: number, H: number) {
  const g = m.g, lod = m.lod, gy = m.gy, W = f.len, c = W / 2, pw = clamp(W * 0.27, 1.4, 2.0), G = 6.2;
  const ow = W - 2 * pw, crown = Math.min(4.9, 3.0 + ow / 2), hs = crown - ow / 2, l = pw, r = W - pw;
  const green = m.wall, white = m.trim;
  m.wash(0, 1.1);
  // piers
  for (const a of [0, W - pw]) {
    m.w(0.12); bx(g, f, a, m.sk, a + pw, G, -D, 0, BACK);
    if (lod === 2) continue;
    if (!lod) litPier(m, f, a, a + pw, 0.4, G, 0.01, 0.19, 0.1);
    m.t(0.14);
    for (const y of lod ? [2.4] : [1.5, 2.8, 4.1]) bx(g, f, a - 0.06, y, a + pw + 0.06, y + 0.16, -D, 0.08, TOPCAP | UNDER);
    if (!lod) {
      m.s('stone', '#8c8a80', 0.06); bx(g, f, a - 0.08, m.sk, a + pw + 0.08, 0.4, -D, 0.1, TOPCAP);
      m.s('metal', m.accent, 0.1); blk(g, f, a + pw / 2 - 0.25, 1.85, a + pw / 2 + 0.25, 2.5, 0, 0.06);
    }
  }
  // arch
  m.t(0.14);
  spandrel(g, f, 'round', l, r, hs, crown, lod ? 6 : 12, -0.25, lod === 2 ? 0 : D - 0.25);
  g.rect(f, l, crown, r, G, -0.25);
  spandrel(g, flip(f), 'round', -r, -l, hs, crown, 6, D);
  g.rect(flip(f), -r, crown, -l, G, D);
  if (lod < 2) {
    m.w(0.14); bx(g, f, -0.1, G - 0.9, W + 0.1, G, -D - 0.1, 0.15, TOPCAP | UNDER | BACK);
    m.t(0.16); bx(g, f, -0.25, G - 0.15, W + 0.25, G + 0.12, -D - 0.25, 0.3, TOPCAP | UNDER | BACK);
    if (!lod) {
      archivolt(g, f, 'round', l, r, hs, crown, 0.28, 12, -0.25, 0.18);
      blk(g, f, l - 0.28, 0.4, l, hs, -0.25, -0.07, VERT); blk(g, f, r, 0.4, r + 0.28, hs, -0.25, -0.07, VERT);
      m.s('paving', '#a09c92', 0.1); hz(g, f, l, r, 0.12, -D, 0.4);
      m.lamp(f, c, crown - 0.1, -D / 2, 0.4, '#fff0d8'); m.spill(f, c, 3.2, 0.6, '#fff0d8', 16, 11);
    }
    if (m.p.label) m.sign(f, c - 1.8, G - 0.78, c + 1.8, G - 0.25, 0.15, { text: m.p.label, face: 'serif', fg: '#f4f2e8', glow: 0.7, pad: 0.1 });
    // pierced parapet
    const pd = -0.5;
    m.t(0.14);
    bx(g, f, l, G + 0.1, r, G + 0.45, pd - 0.35, pd, TOPCAP | BACK);
    bx(g, f, l, G + 1.7, r, G + 1.95, pd - 0.4, pd + 0.05, TOPCAP | UNDER | BACK);
    const bal = balusterSlot(m, white), nb = Math.max(2, Math.round(ow / 0.3));
    m.cells(f, bal, 0.3, 1, l, G + 0.45, r, G + 1.7, nb, 3, pd - 0.15);
    m.cells(flip(f), bal, 0.3, 1, -r, G + 0.45, -l, G + 1.7, nb, 3, -(pd - 0.2));
    if (!lod) { m.t(0.14); for (const s of [c - ow / 4, c, c + ow / 4]) { const [x, y, z] = at(f, s, G + 1.95, pd - 0.18); lathe(g, x, y, z, [[0.14, 0], [0.24, 0.25], [0.18, 0.45], [0, 0.7]], 8); } }
  }
  // tiered minarets
  const N = 8, md = -Math.min(D / 2, 1.3), tier = (H - G - 1.8) / N, r0 = pw / 2 - 0.08;
  for (const s of [pw / 2, W - pw / 2]) {
    let y = G + 0.1, hw = r0;
    if (lod === 2) {
      m.w(0.15); g.loft(ringOf(f, s - r0, s + r0, md - r0, md + r0), gy + y, ringOf(f, s - r0 * 0.65, s + r0 * 0.65, md - r0 * 0.65, md + r0 * 0.65), gy + y + tier * N);
      const [x, yy, z] = at(f, s, y + tier * N, md); g.cyl(x, yy, z, r0 * 0.65, 1.6, 6, 0.05);
      continue;
    }
    for (let i = 0; i < N; i++) {
      const k = 0.18 - i * 0.008, top = y + tier;
      m.s('plaster', green, k); bx(g, f, s - hw, y, s + hw, top, md - hw, md + hw, BACK);
      m.t(k); bx(g, f, s - hw - 0.1, top - 0.16, s + hw + 0.1, top, md - hw - 0.1, md + hw + 0.1, TOPCAP | UNDER | BACK);
      for (const q of faces(f, s - hw, s + hw, md - hw, md + hw)) {
        for (const o of lod ? [0] : [-0.42, 0.42]) {
          const u = hw + o * hw, w = lod ? 0.3 : 0.13, h0 = y + tier * 0.28, h1 = y + tier * 0.68;
          if (lod) { m.s('paint', '#2c3228', 0.02); g.rect(q, u - w, h0, u + w, h1, 0.03); }
          else { m.s('paint', '#262c24', 0.02, 0.7); g.rect(q, u - w, h0, u + w, h1, 0.02); m.t(k); blk(g, q, u - w - 0.06, h1, u + w + 0.06, h1 + 0.1, 0, 0.1, HORZ); }
        }
      }
      y = top; hw -= (r0 * 0.36) / N;
    }
    const [x, yy, z] = at(f, s, y, md), R = hw + 0.12;
    m.t(0.12); g.cyl(x, yy, z, R + 0.08, 0.25, 8);
    m.s('plaster', green, 0.14); lathe(g, x, yy + 0.25, z, [[R * 0.85, 0], [R * 1.05, 0.35], [R, 0.7], [R * 0.65, 1.05], [R * 0.2, 1.35], [0.05, 1.6]], lod ? 6 : 12);
    m.t(0.12); g.cyl(x, yy + 1.7, z, 0.07, 0.6, 4, 0.02);
  }
}

export function gatehouse(ctx: BuildCtx, part: Part, front: number) {
  const m = new M(ctx, part, { grime: 0.5, autoRelief: false }), g = m.g, lod = m.lod, gy = m.gy, p = m.p, b = ctx.b;
  const H = Math.max(12, (b.parts[b.main]?.top ?? part.top) * 1.9);
  if (isGate(part)) { const f = frontOf(part, front, gy); gate(m, f, Math.max(2.4, part.obb.hv * 2), H); return; }
  const d = dirOf(front), dot = (e: Edge) => e.n[0] * d[0] + e.n[1] * d[1];
  const mapped = b.parts.length > 1 ? b.parts.find(isGate) : undefined;
  // the hall face behind the gate, or the front that carries one
  let entry = part.edges.filter((e) => e.len > 4.5).reduce((a, e) => (dot(e) > dot(a) ? e : a), part.edges[0]);
  if (mapped) { const dist = (e: Edge) => Math.hypot((e.a[0] + e.b[0]) / 2 - mapped.obb.c[0], (e.a[1] + e.b[1]) / 2 - mapped.obb.c[1]); entry = part.edges.reduce((a, e) => (dist(e) < dist(a) ? e : a)); }
  const RH = Math.min(2.6, part.top * 0.25), E = part.top - RH, FL = E / 2;
  const look = { roof: () => m.s('clay', p.roof, 0.03), ridge: () => m.s('clay', shadeHex(p.roof, 0.8), 0.03), gable: () => m.w(0.05), under: () => m.t(0.12, 0.7), fascia: () => m.t(0.1), vent: () => m.s('louvre', '#777777', 0) };
  const far = m.spec({ pattern: 'arched', bay: 3.8, floor: FL, win: [0.4, 0.62], sill: 0.2, split: [2, 3], frame: m.frame, lit: p.lit, glowMode: m.on ? 'wash' : 'none', glowK: 1.2 });
  skirtRoof(g, part, gy + E, RH, 4.5, look, lod ? 0 : 0.6, lod);
  if (!mapped && part.area > 400 && entry.len > 9 && depthBehind(part, (entry.a[0] + entry.b[0]) / 2, (entry.a[1] + entry.b[1]) / 2, entry.n[0], entry.n[1]) > 6) gate(m, subFrame(frameOf(entry, gy), entry.len / 2 - 3.2, 0, 1.2, 6.4), 3, H);
  if (lod === 2) { g.facade(far); g.walls(part.poly, ctx.skirtY, gy + E, 3.8, 1, 1, gy); return; }
  const pane = m.spec({ interior: 'civic', rooms: 'lobby', glass: '#3e4a44', frame: m.frame, split: [2, 3], frameW: 1.5, lit: p.lit, warm: 0.7, emit: 0.8, blinds: 0.1, depth: 8 });
  for (const e of part.edges) {
    if (e.hole) continue;
    const f = frameOf(e, gy), L = f.len, isEntry = !!mapped && e === entry;
    if (L < 3.4 || (e.ctx.abut >= E && !e.ctx.exposed && !isEntry)) {
      m.w(0.06); g.rect(f, 0, m.sk, L, E);
      if (!lod) { m.t(0.1); blk(g, f, 0, FL - 0.15, L, FL + 0.15, 0, 0.15, HORZ); blk(g, f, 0, E - 0.35, L, E, 0, 0.3, HORZ); }
      continue;
    }
    const rich = isEntry || e.ctx.roadClass >= 3 || dot(e) > 0.7, n = isEntry ? 1 : Math.max(1, Math.round(L / (rich ? 3.8 : 4.6))), bw = L / n;
    if (lod) { m.cells(f, far, 3.8, FL, 0, 0, L, E, n, 2, 0, e.i); m.w(0.05); g.rect(f, 0, m.sk, L, 0); if (rich) { m.t(0.1); m.box(f, 0, E - 0.35, L, E, 0, 0.35); } continue; }
    m.wash(0, 0.7);
    m.w(0.08); m.face(f, 0, m.sk, L, E, 0, 1, 0.92, undefined, rich ? uplights(bw, 0.3, 0.05, 0.14, 3.5, 2) : undefined);
    for (let i = 0; i <= n; i++) {
      const a = clamp(i * bw - 0.3, 0, L - 0.6);
      m.t(0.1); side(g, f, a, m.sk, E, 0, 0.25, -1, 0.6); side(g, f, a + 0.6, m.sk, E, 0, 0.25, 1, 0.6);
      litPier(m, f, a, a + 0.6, m.sk, E, 0.25, 0.19, 0.06);
      if (rich) blk(g, f, a - 0.08, E - 0.7, a + 0.68, E - 0.45, 0, 0.33);
    }
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * bw, hw = Math.min(0.8, bw * 0.24);
      if (isEntry) {
        const w = Math.min(1.8, bw / 2 - 0.7);
        m.arched(f, c - w, 0.1, c + w, Math.min(4.4, E - 1), { arch: 'round', slot: pane, sw: 0.3, sd: 0.25, depth: 1.6, rc: m.trim, sc: m.trim, bars: [3, 2], seed: 9, sill: false });
        continue;
      }
      for (let j = 0; j < 2; j++) {
        const h0 = j * FL + 0.85, h1 = (j + 1) * FL - 0.6;
        if (rich) m.arched(f, c - hw, h0, c + hw, h1, { arch: 'round', slot: pane, sw: 0.14, sd: 0.12, depth: 0.35, rc: m.trim, sc: m.trim, bars: [2, 1], seed: e.i * 13 + i * 5 + j });
        else m.win(f, c - hw, h0, c + hw, h1, { slot: pane, sw: 0, depth: 0.3, seed: e.i * 13 + i * 5 + j });
      }
      if (rich && i % 4 === 1) m.spill(f, c, 3, 1.2, '#fff0d8', 10, 10);
    }
    m.s('stone', '#8c8a80', 0.05); if (!isEntry) blk(g, f, 0, m.sk, L, 0.5, 0, 0.1, HORZ);
    m.t(0.12);
    if (!isEntry) m.cornice(f, 0, L, FL + 0.15, 0, 0.35, 0.3);
    m.cornice(f, 0, L, E, 0, 0.5, 0.45);
  }
}
