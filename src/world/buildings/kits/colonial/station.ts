// Two-storey brick station on a wedge site: arcaded ground floor, white dressings, and a chamfered
// entrance corner under a domed tower.
import { clamp, inset, mixHex, orient, safeInset, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Part, Vec2, Vec3 } from '../../core/types';
import { M, W2, dirOf, faces, meet, ringOf, tube } from './fitted';
import { BACK, TOPCAP, UNDER, archPt, bx, disc, fan, hz, litQuad, ring, side } from './kit';
import { HORZ, VERT, annulus, archivolt, balusters, blk, columnRings, courses, dentils, joinery, reveal4 } from './relief';
import { slope } from './roof';

/** The two long exposed edges either side of the corner facing `front`. */
function corner(part: Part, front: number): [Edge, Edge] | null {
  const d = dirOf(front), es = part.edges, N = es.length;
  const long = es.filter((e) => e.len > 14 && e.ctx.abut < 2);
  let best: [Edge, Edge] | null = null, bs = 0.2;
  for (const a of long) for (const b of long) {
    if (a === b) continue;
    let gap = 0; for (let i = (a.i + 1) % N; i !== b.i; i = (i + 1) % N) gap += es[i].len;
    if (gap > 12) continue;
    const x = a.n[0] + b.n[0], z = a.n[1] + b.n[1], l = Math.hypot(x, z) || 1, sc = (x * d[0] + z * d[1]) / l;
    if (sc > bs) { bs = sc; best = [a, b]; }
  }
  return best;
}
const pairOf = (part: Part, front: number) => corner(part, front) ?? corner(part, front + 120) ?? corner(part, front + 240);
export const isStation = (part: Part) => part.p.x.hall === 'station' && part.onGround && part.area > 250 && !!pairOf(part, 0);

export function station(ctx: BuildCtx, part: Part, front: number) {
  const m = new M(ctx, part, { grime: 1.3, wear: 0.55, autoRelief: false }), g = m.g, lod = m.lod, gy = m.gy, p = m.p;
  const [A, B] = pairOf(part, front)!, X = meet(A.a, A.b, B.a, B.b);
  const H = part.top - p.roofH, G = H * 0.52, RH = p.roofH;
  // cut a chamfer of fixed width across the apex
  const cosA = -(A.t[0] * B.t[0] + A.t[1] * B.t[1]), half = Math.acos(Math.max(-0.99, Math.min(0.99, cosA))) / 2;
  const CW = 6.4, cut = Math.min(CW / 2 / Math.max(0.3, Math.sin(half)), 9);
  const ca: Vec2 = [X[0] - A.t[0] * cut, X[1] - A.t[1] * cut], cb: Vec2 = [X[0] + B.t[0] * cut, X[1] + B.t[1] * cut];
  const fa = frameBetween(A.a, ca, gy), fc = frameBetween(ca, cb, gy), fb = frameBetween(cb, B.b, gy);
  const rest: Edge[] = []; for (let i = (B.i + 1) % part.edges.length; i !== A.i; i = (i + 1) % part.edges.length) rest.push(part.edges[i]);
  const outline: Vec2[] = orient([A.a, ca, cb, B.b, ...rest.slice(1).map((e) => e.a)]);
  const white = m.trim;

  const far = m.spec({ pattern: 'punched', bay: 3.6, floor: G, win: [0.4, 0.62], sill: 0.15, split: [2, 3], lit: p.lit, glowMode: m.on ? 'wash' : 'none', glowK: 1.5 });
  // roof over the wedge
  const roof = () => {
    const inner = safeInset(outline, Math.min(5, RH / 0.45)), rise = RH, out = lod ? outline : inset(outline, -0.5), yo = gy + H - (lod ? 0 : 0.25);
    const V = (q: Vec2, y: number): Vec3 => [q[0], y, q[1]];
    m.s('clay', p.roof, 0.03);
    for (let i = 0; i < out.length; i++) { const j = (i + 1) % out.length; slope(g, V(out[i], yo), V(out[j], yo), V(inner[j], gy + H + rise), V(inner[i], gy + H + rise)); }
    g.cap(inner, gy + H + rise);
    if (!lod) { m.t(0.15, 0.7); g.cap(out, yo - 0.05, [], true); m.t(0.12); g.walls(out, yo - 0.2, yo); }
  };
  const TW = 2.5, TD = -TW - 1.2, TT = H + 4.6;
  if (lod === 2) {
    g.facade(far); g.walls(outline, ctx.skirtY, gy + H, 3.6, 1, 1, gy); roof();
    m.w(0.1); g.walls(ringOf(fc, fc.len / 2 - TW, fc.len / 2 + TW, TD - TW, TD + TW), gy + H, gy + TT + 1.5);
    const q = W2(fc, fc.len / 2, TD); m.s('metal', m.accent, 0.1); g.cyl(q[0], gy + TT + 1.5, q[1], 2.4, 2.6, 4, 0.6, false);
    return;
  }
  roof();
  const pane = m.spec({ interior: 'office', rooms: 'office', glass: p.glass, frame: m.frame, split: [2, 3], frameW: 1.6, lit: p.lit, warm: 1, emit: 1.6, blinds: 0.3, depth: 6 });
  const low = m.spec({ interior: 'food', rooms: 'restaurant', glass: p.glass, frame: m.frame, split: [3, 3], frameW: 1.5, lit: 0.9, warm: 1, emit: 1.2, blinds: 0.1, depth: 7 });

  for (const e of rest) {
    const f = frameBetween(e.a, e.b, gy);
    if (e.ctx.abut >= 2 || e.len < 4) { m.s('plaster', '#b7ab9c', 0); g.rect(f, 0, m.sk, f.len, H); }
    else m.cells(f, far, 3.6, G, 0, 0, f.len, H, Math.max(1, Math.round(f.len / 3.6)), 2);
  }

  const D = 2.6, T = 0.8, RV = 0.42;
  m.deep = 0.4;
  const stone = mixHex(white, '#a8a296', 0.45);
  // uplights wash each bay from below; the pools are baked into the wall's glow
  // weathering: soot under ledges, splash at the foot and slow drift along the wall
  const worn = (lo: number, hi: number) => (s: number, y: number): [number, number, number] => {
    const v = 0.95 - 0.14 * Math.exp(-Math.max(0, hi - y) / 0.8) - 0.12 * Math.exp(-Math.max(0, y - lo) / 0.7) - 0.07 * (0.5 + 0.5 * Math.sin(s * 0.9 + y * 0.6) * Math.sin(s * 0.37 + 1));
    return [v, v, v * 0.97];
  };
  const pools = (bw: number, h: number, base: number, peak: number) => ({ step: 0.9, tint: worn(h, H - 1), k: (s: number, y: number) => { const x = (((s / bw) % 1) + 1) % 1 - 0.5, u = Math.max(0, y - h); return base + peak * Math.exp(-(((x * bw) / (1.1 + u * 0.12)) ** 2)) * Math.exp(-u / 1.8); } });
  /** Strongly lit pale trim. Above the shader's toning threshold the colour is nudged to match toned trim. */
  const hot = (k: number, ao = 1) => { if (m.on) m.s('plaster', '#e8d6c0', Math.max(0.22, k), ao); else m.t(0, ao); };
  /** Warm fixture on a ledge. */
  const up = (f: Frame, s: number, h: number, d: number) => { if (lod || !m.on) return; g.light('#ffc27a', 3); hz(g, f, s - 0.15, s + 0.15, h, d, d + 0.14, true, 1, 1); g.rect(f, s - 0.15, h - 0.06, s + 0.15, h, d + 0.14); };
  for (const [f, flipEnd] of [[fa, false], [fb, true]] as [Frame, boolean][]) {
    const n = Math.max(3, Math.round(f.len / 3.55)), bw = f.len / n, crown = G - 0.8;
    // walkway
    m.wash(0, 0.4);
    m.walk(f, 0, f.len, crown + 0.3, D, '#e0c8a8', '#a8644c', 0.1);
    m.w(0.03, 0.95); m.face(f, 0, m.sk, f.len, crown + 0.3, -D, 1, 0.8);
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * bw;
      m.arched(f, c - 0.8, 0.8, c + 0.8, 3.6, { slot: low, d: -D, sw: 0.16, sd: 0.12, rc: white, bars: [3, 3], barCol: white, seed: 10 + i * 9 + (flipEnd ? 3 : 0) });
      m.lamp(f, c, crown + 0.3, -1.5, 0.3, '#ffc890');
      if (i % 4 === 1) m.spill(f, c, 3.2, -1.4, '#ffb870', 12, 10);
      if (!lod && i) { m.t(0.12, 0.8); blk(g, f, i * bw - 0.25, crown - 0.1, i * bw + 0.25, crown + 0.3, -D, -T); }
    }
    // arcade
    m.wash(0, 0);
    m.w(0.02);
    const PW = 1.15, { ow, hs } = m.arcade(f, 0, f.len, n, G, PW, crown, T, 'round', 0, 9, !lod);
    for (let i = 0; i < n; i++) {
      const l = i * bw + PW / 2, r = l + ow;
      m.t(0.14);
      if (lod) { ring(g, f, 'round', l, r, hs, crown, 0.24, 4, 0.05); continue; }
      // light thrown up over the arch from the imposts
      {
        const over = { step: 0.7, tint: worn(crown, G), k: (s: number, y: number) => 1.8 * Math.exp(-(((Math.abs(s - i * bw - bw / 2) - bw / 2) / 1.0) ** 2)) * Math.exp(-Math.max(0, y - hs) / 1.1) };
        m.w(0.02);
        m.pool(f, i * bw, crown, (i + 1) * bw, G, 0.01, over);
        for (let k = 0; k < 8; k++) {
          const A0 = archPt('round', l, r, hs, crown, k, 8), A1 = archPt('round', l, r, hs, crown, k + 1, 8);
          if (crown - Math.min(A0[1], A1[1]) < 0.02) continue;
          litQuad(g, [at(f, A0[0], A0[1], 0.01), at(f, A1[0], A1[1], 0.01), at(f, A1[0], crown, 0.01), at(f, A0[0], crown, 0.01)], [f.nx, 0, f.nz], [A0, A1, [A1[0], crown], [A0[0], crown]].map(([s, y]) => over.k(s, y) * m.on));
        }
      }
      m.t(0.08);
      archivolt(g, f, 'round', l, r, hs, crown, 0.2, 10, 0, 0.07);
      // alternating long voussoirs and keystone
      const P: Vec2 = [0, 0], Q: Vec2 = [0, 0], R: Vec2 = [0, 0], S2: Vec2 = [0, 0];
      for (let k = 0; k < 13; k += 2) {
        if (k === 6) continue;
        archPt('round', l - 0.04, r + 0.04, hs, crown + 0.04, k, 13, P); archPt('round', l - 0.04, r + 0.04, hs, crown + 0.04, k + 1, 13, Q);
        archPt('round', l - 0.32, r + 0.32, hs, crown + 0.32, k + 1, 13, R); archPt('round', l - 0.32, r + 0.32, hs, crown + 0.32, k, 13, S2);
        if (k < 3 || k > 9) hot(1.0); else m.s('plaster', shadeHex(white, 0.96), 0.08);
        g.extrude(f, [[...P], [...S2], [...R], [...Q]], 0, 0.11);
      }
      m.t(0.1); bx(g, f, (l + r) / 2 - 0.13, crown - 0.06, (l + r) / 2 + 0.13, crown + 0.42, 0, 0.16, TOPCAP | UNDER);
      // lit intrados
      m.s('plaster', '#e8c8a4', m.on ? 0.4 : 0, 0.95); side(g, f, l + 0.01, 0.2, hs, -T, -0.02, 1, 0.9, 1); side(g, f, r - 0.01, 0.2, hs, -T, -0.02, -1, 0.9, 1);
    }
    if (!lod) for (let i = 0; i <= n; i++) {
      const l = Math.max(0, i * bw - 0.65), r = Math.min(f.len, i * bw + 0.65), sc = i * bw;
      m.w(0.02); m.pool(f, Math.max(0, sc - PW / 2), 0.45, Math.min(f.len, sc + PW / 2), hs - 0.45, 0.01, { step: 0.6, tint: worn(0.45, hs - 0.45), k: (s, y) => 2.2 * Math.exp(-(((s - sc) / 0.5) ** 2)) * Math.exp(-Math.max(0, y - 0.45) / 0.9) });
      up(f, clamp(sc, 0.25, f.len - 0.25), 0.5, 0.02);
      hot(0.9); bx(g, f, l, hs - 0.2, r, hs, -T, 0.12, TOPCAP | UNDER);
      blk(g, f, l + 0.06, hs - 0.45, r - 0.06, hs - 0.35, 0, 0.07);
      up(f, clamp(sc, 0.25, f.len - 0.25), hs + 0.05, 0.02);
      m.s('stone', stone, 0.15); bx(g, f, l, -0.3, r, 0.45, -T, 0.12, TOPCAP);
      if (i > 0 && i < n && i % 2 === 0) { m.s('paint', white, 0.03); bx(g, f, i * bw - 0.08, 0.3, i * bw + 0.08, H - 0.9, 0.05, 0.24); bx(g, f, i * bw - 0.2, H - 1.5, i * bw + 0.2, H - 1.05, 0, 0.36, UNDER); }
    }
    // upper storey
    m.wash(G, 0);
    m.w(0.03); m.face(f, 0, G, f.len, H, 0, 1, 0.9, undefined, pools(bw, G + 0.2, 0, 2.4));
    m.t(0.05); m.cornice(f, 0, f.len, G + 0.22, 0, 0.4, 0.45);
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * bw, h0 = G + 0.45, h1 = H - 1.45, l = c - 0.62, r = c + 0.62;
      const seed = 50 + i * 7 + (flipEnd ? 5 : 0);
      if (lod) { g.pane(f, pane, l, h0, r, h1, 0.04, { bars: true, seed }); continue; }
      m.cut(f, l, h0, r, h1, 0, RV);
      m.s('plaster', '#e8d0b4', m.on ? 0.3 : 0); reveal4(g, f, l, h0, r, h1, 0, -RV, 0.6);
      g.pane(f, pane, l, h0, r, h1, -RV, { bars: false, seed });
      const tr = h1 - 0.85;
      m.s('paint', white, 0.1);
      blk(g, f, l, tr - 0.07, r, tr + 0.07, -RV, -RV + 0.1, HORZ); blk(g, f, c - 0.05, h0, c + 0.05, h1, -RV, -RV + 0.09, VERT);
      m.fine(f, c, () => joinery(g, f, { s0: l, h0, s1: r, h1 }, -RV, 1, 1, 0.07, 0.08));
      hot(0.4);
      if (i % 4 === 3 || i % 4 === 0 && i > 0) for (let q = 0; h0 + q * 0.5 < h1 - 0.2; q++) { const w = q % 2 ? 0.18 : 0.32; blk(g, f, l - w, h0 + q * 0.5, l, h0 + q * 0.5 + 0.43, 0, 0.08); blk(g, f, r, h0 + q * 0.5, r + w, h0 + q * 0.5 + 0.43, 0, 0.08); }
      else { blk(g, f, l - 0.18, h0, l, h1, 0, 0.1, VERT); blk(g, f, r, h0, r + 0.18, h1, 0, 0.1, VERT); }
      m.t(0.08); blk(g, f, l - 0.2, h1, r + 0.2, h1 + 0.24, 0, 0.13);
      bx(g, f, c - 0.13, h1 - 0.05, c + 0.13, h1 + 0.38, 0, 0.2, TOPCAP | UNDER);
      hot(1.1); blk(g, f, l - 0.3, h0 - 0.16, r + 0.3, h0, 0, 0.3);
      up(f, l - 0.3, G + 0.27, 0.2); up(f, r + 0.3, G + 0.27, 0.2);
      for (const sg of [-1, 1]) bx(g, f, c + sg * 0.8 - 0.14, h0 - 0.25, c + sg * 0.8 + 0.14, h0 + 0.25, 0, 0.24, TOPCAP);
      m.s('metal', '#5c6064', 0);
      blk(g, f, l, h0 + 0.85, r, h0 + 0.92, -0.14, -0.06, HORZ);
      for (let q = 0; q < 6; q++) g.rect(f, l + 0.08 + q * 0.21, h0, l + 0.13 + q * 0.21, h0 + 0.85, -0.1);
    }
    m.wash(H - 3, 0.3);
    m.t(0.12); g.rect(f, 0, H - 1.0, f.len, H, 0.06);
    if (!lod) { m.cornice(f, -0.1, f.len + 0.1, H + 0.05, 0, 0.65, 0.6); blk(g, f, 0, H - 1.08, f.len, H - 0.95, 0, 0.16, HORZ); m.fine(f, f.len / 2, () => dentils(g, f, 0.1, f.len - 0.1, H - 0.6, 0.06, 0.34, 0.14, 0.15, 0.12)); }
    // crest on the roofline
    if (p.label && flipEnd) for (const c of [Math.min(f.len * 0.35, 8), f.len * 0.8]) {
      m.t(0.1); bx(g, f, c - 1.3, H - 0.2, c + 1.3, H + 1.2, -0.8, 0.3, TOPCAP | BACK); fan(g, f, 'round', c - 1.1, c + 1.1, H + 1.2, H + 1.9, 8, 0.3);
      if (!lod) archivolt(g, f, 'round', c - 1.0, c + 1.0, H + 1.2, H + 1.8, 0.2, 8, 0.1, 0.35);
      m.sign(f, c - 0.9, H + 0.35, c + 0.9, H + 1.05, 0.3, { text: p.label, face: 'serif', fg: '#5a5048', glow: 0.2 });
    }
  }

  // ---- entrance corner
  const c = fc.len / 2, W = fc.len;
  m.wash(0, 1.4);
  m.walk(fc, 0, W, G - 0.5, 3, white, '#9a5a44', 0.16);
  m.w(0.12); g.rect(fc, 0, m.sk, W, G, -3);
  g.pane(fc, low, c - 1.2, 0.15, c + 1.2, 3.6, -2.96, { bars: true, seed: 3 });
  m.s('plaster', lod ? white : shadeHex(white, 0.8), 0.12, lod ? 1 : 0.7);
  const ow = 3.0, cr = G - 0.6, sp = cr - ow / 2;
  m.arcade(fc, 0, W, 1, G, W - ow, cr, 1.0);
  if (!lod) {
    m.t(0.14); archivolt(g, fc, 'round', c - ow / 2, c + ow / 2, sp, cr, 0.5, 10, 0, 0.2);
    bx(g, fc, c - 0.25, cr - 0.1, c + 0.25, cr + 0.6, 0, 0.35, TOPCAP | UNDER);
    for (const [a, b] of [[0, c - ow / 2], [c + ow / 2, W]]) {
      bx(g, fc, a, sp - 0.35, b, sp, -1, 0.28, TOPCAP | UNDER);
      courses(g, fc, a, b, 0.1, sp - 0.35, 0, 0.1, 0.55);
      const o = a ? b - 0.9 : a; courses(g, fc, o, o + 0.9, sp, G - 0.3, 0, 0.1, 0.55);
    }
    m.s('metal', '#a8874a', 0.1); blk(g, fc, c + ow / 2 + 0.95, 1.3, c + ow / 2 + 1.45, 2.2, 0.1, 0.14);
    // engaged columns either side of the door
    for (const sg of [-1, 1]) {
      const s = c + sg * (ow / 2 + 0.55), P = at(fc, s, 0.5, 0.25);
      m.t(0.18); tube(g, P[0], P[1], P[2], 0.2, sp - 0.85, 10, 0.18, 0.19 * m.on, 0.12 * m.on);
      m.t(0.16); bx(g, fc, s - 0.3, 0, s + 0.3, 0.5, 0, 0.55, TOPCAP); bx(g, fc, s - 0.3, sp - 0.4, s + 0.3, sp, 0, 0.55, TOPCAP | UNDER);
      columnRings(g, P[0], P[1], gy + sp - 0.45, P[2], 0.2);
    }
  }
  m.wash(G, 1.4);
  m.w(0.1); m.face(fc, 0, G, W, H, -0.6);
  m.t(0.14); bx(g, fc, -0.2, G - 0.25, W + 0.2, G + 0.2, -0.7, 0.6, TOPCAP | UNDER);
  m.win(fc, c - 0.8, G + 0.4, c + 0.8, H - 1.4, { slot: pane, d: -0.6, sw: 0.3, sd: 0.18, rc: white, bars: [2, 2], barCol: white, sill: false, seed: 99 });
  m.t(0.14);
  for (const sg of [-1, 1]) {
    const s = c + sg * (W / 2 - 0.85);
    bx(g, fc, s - 0.8, G + 0.2, s + 0.8, G + 1.3, -0.6, 0.55, TOPCAP);
    bx(g, fc, s - 0.85, H - 1.2, s + 0.85, H - 0.8, -0.6, 0.6, TOPCAP | UNDER);
    for (const o of lod ? [0] : [-0.38, 0.38]) {
      const q = at(fc, s + o, G + 1.3, 0.15); tube(g, q[0], q[1], q[2], lod ? 0.4 : 0.24, H - G - 2.5, lod ? 5 : 12, lod ? 0.36 : 0.2, 0.18 * m.on, 0.1 * m.on);
      if (!lod) { m.t(0.14); g.cyl(q[0], gy + H - 1.55, q[2], 0.2, 0.35, 10, 0.34, false); columnRings(g, q[0], q[1], gy + H - 1.62, q[2], 0.24); }
    }
    side(g, fc, sg < 0 ? 0 : W, G, H, -0.6, 0, -sg);
  }
  m.t(0.14);
  if (lod) g.rect(fc, c - 1.5, G + 0.2, c + 1.5, G + 1.2, 0.4);
  else {
    bx(g, fc, c - 1.6, G + 1.1, c + 1.6, G + 1.3, 0.2, 0.55, TOPCAP | UNDER | BACK);
    balusters(g, fc, c - 1.5, c + 1.5, G + 0.2, G + 1.1, 0.38, 0.33, 6);
    g.extrude(fc, [[c - 1.3, H - 1.05], [c + 1.3, H - 1.05], [c, H - 0.35]], -0.6, -0.25);
  }
  // segmental pediment
  m.wash(H - 2, 1.2); m.t(0.14);
  bx(g, fc, -0.3, H - 0.8, W + 0.3, H, -1, 0.6, TOPCAP | UNDER);
  m.t(0.1, 0.8); fan(g, fc, 'round', -0.2, W + 0.2, H, H + 1.5, lod ? 6 : 12, 0.45);
  if (!lod) { m.t(0.14); archivolt(g, fc, 'round', 0.1, W - 0.1, H, H + 1.2, 0.38, 12, -0.5, 1.35); m.s('plaster', shadeHex(white, 0.85), 0.1); annulus(g, fc, c, H + 0.65, 0.3, 0.15, 12, 0.45, 0.15); }

  // ---- tower: brick shaft with a framed panel, under a short stage crowned by a curved pediment
  const fs = faces(fc, c - TW, c + TW, TD - TW, TD + TW), L = TW * 2, q = W2(fc, c, TD);
  m.wash(H, 1.0); m.deep = 0.5;
  const ST = TT + 2.6;
  fs.forEach((f, i) => {
    m.w(0.1); m.face(f, 0, H - 1, L, TT, 0, 1, 1, [0.3, 0.12]);
    if (!lod) { m.t(0.12); for (const e of [0, L - 0.4]) for (let y = H + 0.6, n = 0; y < TT - 0.8; y += 0.6, n++) blk(g, f, n % 2 || e === 0 ? e : e - 0.2, y, n % 2 || e > 0 ? e + 0.4 : e + 0.6, y + 0.5, 0, 0.1); }
    // framed panel holding a round vent
    const pw = 1.15, p0 = H + 1.3, p1 = TT - 0.7, ph = (p0 + p1) / 2;
    if (i === 0 || !lod) {
      m.t(0.14);
      if (lod) g.rect(f, TW - pw, p0, TW + pw, p1, 0.08);
      else {
        m.s('plaster', shadeHex(white, 0.92), 0.12); g.rect(f, TW - pw, p0, TW + pw, p1, 0.06);
        m.t(0.16);
        blk(g, f, TW - pw, p0, TW - pw + 0.22, p1, 0, 0.22, VERT); blk(g, f, TW + pw - 0.22, p0, TW + pw, p1, 0, 0.22, VERT);
        blk(g, f, TW - pw - 0.1, p0 - 0.1, TW + pw + 0.1, p0 + 0.12, 0, 0.3); blk(g, f, TW - pw - 0.1, p1 - 0.12, TW + pw + 0.1, p1 + 0.1, 0, 0.3);
      }
      m.s('louvre', '#5e5a54', 0.05, 0.7); disc(g, f, TW, ph, 0.55, lod ? 8 : 14, 0.1);
      if (!lod) { m.t(0.16); annulus(g, f, TW, ph, 0.55, 0.18, 14, 0.06, 0.18); }
    }
    m.t(0.14); m.cornice(f, -0.3, L + 0.3, TT, 0, 0.45, 0.5);
    if (!lod) { m.t(0.12); const b = at(f, 0.35, TT, -0.35); bx(g, f, 0.05, TT, 0.65, TT + 0.6, -0.65, -0.05, TOPCAP | BACK); g.blob(b[0], b[1] + 0.85, b[2], 0.26, 0.3, 0.26, 6); }
  });
  m.t(0.1); hz(g, fs[0], 0, L, TT - 0.02, -L, 0);
  const SW = 1.9, ss = faces(fc, c - SW, c + SW, TD - SW, TD + SW), SL = SW * 2;
  ss.forEach((f, i) => {
    m.w(0.12); m.face(f, 0, TT, SL, ST, 0, 1, 1, [0.25, 0.12]);
    m.win(f, SW - 0.45, TT + 0.5, SW + 0.45, ST - 0.6, { fill: ['louvre', '#5e5a54', 0.05], sw: 0.2, sd: 0.15, depth: 0.3 });
    m.t(0.14);
    if (!lod) for (const e of [0, SL - 0.5]) blk(g, f, e, TT, e + 0.5, ST - 0.3, 0, 0.15, VERT);
    m.cornice(f, -0.2, SL + 0.2, ST, 0, 0.35, 0.35);
    if (i < 3) {
      m.t(0.1, 0.85); fan(g, f, 'round', 0.3, SL - 0.3, ST, ST + 1.1, lod ? 6 : 10, 0.1);
      if (!lod) { m.t(0.16); archivolt(g, f, 'round', 0.45, SL - 0.45, ST, ST + 0.95, 0.25, 10, -0.4, 0.7); }
    }
  });
  m.t(0.1); hz(g, ss[0], 0, SL, ST - 0.02, -SL, 0);
  const rot = Math.atan2(-fc.nz, fc.nx) + Math.PI / 8, seg = 8, DY = TT - 0.3;
  m.s('paint', m.accent, 0.1);
  const prof: [number, number][] = [[2.0, 0], [2.0, 0.9], [1.7, 1.6], [0.9, 2.1], [0.15, 2.3]];
  for (let i = 0; i < prof.length - 1; i++) tube(g, q[0], gy + DY + 3.3 + prof[i][1], q[1], prof[i][0], prof[i + 1][1] - prof[i][1], seg, prof[i + 1][0], 0.14 * m.on, 0.1 * m.on, true, rot);
  if (!lod) { m.s('metal', shadeHex(m.accent, 0.7), 0); for (let i = 0; i < 8; i++) { const t = rot + (i * Math.PI) / 4; for (let j = 0; j < 3; j++) g.beam([q[0] + Math.cos(t) * prof[j][0], gy + DY + 3.3 + prof[j][1], q[1] - Math.sin(t) * prof[j][0]], [q[0] + Math.cos(t) * prof[j + 1][0], gy + DY + 3.3 + prof[j + 1][1], q[1] - Math.sin(t) * prof[j + 1][0]], 0.07, 3); } }
  m.s('paint', white, 0.1); g.cyl(q[0], gy + DY + 5.4, q[1], 0.12, 3.6, 5, 0.08);
}
