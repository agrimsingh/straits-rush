// Former cinema turned church on a rounded triangular site: glazed drum at the apex, louvred flank,
// and a blank auditorium wrapped by an open gallery.
import { condenser, downpipe } from '../../core/detail';
import { clamp, clipRing, mixHex, orient, safeInset, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween, subFrame } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Part, Vec2 } from '../../core/types';
import { M, Run, W2, dirOf, faces, lerp2, meet, ringOf } from './fitted';
import { BACK, TOPCAP, UNDER, bx, disc, hz, side } from './kit';
import { ALL5, HORZ, VERT, blk, joinery, reveal4 } from './relief';

const BLUE = '#2f4588', RED = '#a8342c';
interface Side { a: Vec2; b: Vec2; i0: number; i1: number }

/** The three long sides, apex side first: east flank, west flank, base. Near-collinear neighbours join each side. */
function sides(part: Part, front: number): [Side, Side, Side] | null {
  const es = part.edges, N = es.length;
  const L = es.slice().sort((a, b) => b.len - a.len).slice(0, 3);
  if (L.length < 3 || L[2].len < 18) return null;
  const d = dirOf(front), e = L.reduce((m, q) => (q.n[0] * d[0] + q.n[1] * d[1] > m.n[0] * d[0] + m.n[1] * d[1] ? q : m));
  const rest = L.filter((q) => q !== e).sort((a, b) => ((a.i - e.i + N) % N) - ((b.i - e.i + N) % N));
  const grow = (q: Edge): Side => {
    const s: Side = { a: q.a, b: q.b, i0: q.i, i1: q.i }, joins = (o: Edge) => !L.includes(o) && o.n[0] * q.n[0] + o.n[1] * q.n[1] > 0.985;
    for (let o = es[(s.i0 + N - 1) % N]; joins(o) && o.i !== q.i; o = es[(s.i0 + N - 1) % N]) { s.a = o.a; s.i0 = o.i; }
    for (let o = es[(s.i1 + 1) % N]; joins(o) && o.i !== q.i; o = es[(s.i1 + 1) % N]) { s.b = o.b; s.i1 = o.i; }
    return s;
  };
  return [grow(e), grow(rest[0]), grow(rest[1])];
}
export const isCinema = (part: Part) => part.p.x.hall === 'cinema' && part.onGround && part.area > 500 && !!sides(part, 0);

const along = (f: Frame, q: Vec2) => (q[0] - f.x) * f.tx + (q[1] - f.z) * f.tz;
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Cubic arc from a to b, tangent toward the corner X. */
function arc(a: Vec2, b: Vec2, X: Vec2, w: number, n: number): Vec2[] {
  const p1 = lerp2(a, X, w), p2 = lerp2(b, X, w), o: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    o.push([0, 1].map((j) => c[0] * a[j] + c[1] * p1[j] + c[2] * p2[j] + c[3] * b[j]) as Vec2);
  }
  return o;
}
/** Straight run from a to b in pieces no longer than `step`, without its end. */
function line(a: Vec2, b: Vec2, step: number): Vec2[] {
  const n = Math.max(1, Math.round(dist(a, b) / step));
  return Array.from({ length: n }, (_, i) => lerp2(a, b, i / n));
}

export function cinema(ctx: BuildCtx, part: Part, front: number) {
  const m = new M(ctx, part, { grime: 0.3, autoRelief: false }), g = m.g, lod = m.lod, gy = m.gy, p = m.p;
  if (m.wm === 'plaster') m.scan = 'paint';
  /** Soft fill standing in for light bounced off the street onto the pale render. */
  const pale = (col = m.wall, k = 0.1) => g.surf({ mat: 'plaster', color: col, glow: k, indoor: true, scan: m.scan });
  const [E, Wst, B] = sides(part, front)!;
  const H = part.top, k = H / 20.5;
  const G = 4.4 * k, F0 = 5.8 * k, FH = 3.8 * k, GH = 3.3 * k, TOPG = F0 + 2 * FH + GH, HALL = H - 0.8 * k, GAL = 9.3 * k, SB = TOPG + 1.2 * k, ST = H + 0.5;
  const peach = m.accent, yellow = m.trim, white = '#d8d8d2';
  const fe = frameBetween(E.a, E.b, gy), fw = frameBetween(Wst.a, Wst.b, gy), fb = frameBetween(B.a, B.b, gy);
  const seg = lod ? 5 : 12, step = lod ? 99 : 2;
  const sc = clamp(fe.len / 41.6, 0.6, 1.4);

  // ---- plan
  const X1 = meet(E.a, E.b, Wst.a, Wst.b), X2 = meet(Wst.a, Wst.b, B.a, B.b), X3 = meet(B.a, B.b, E.a, E.b);
  const mid = (a: Side, b: Side): Vec2 => { const c: Vec2[] = []; for (let i = (a.i1 + 1) % part.edges.length; i !== b.i0 && c.length < 40; i = (i + 1) % part.edges.length) c.push(lerp2(part.edges[i].a, part.edges[i].b, 0.5)); return c.length ? c[c.length >> 1] : lerp2(a.b, b.a, 0.5); };
  const pull = (a: Side, b: Side, X: Vec2) => { const ch = lerp2(a.b, b.a, 0.5); return clamp((dist(mid(a, b), ch) / (dist(X, ch) || 1)) / 0.75, 0.55, 0.95); };
  const slab1 = fe.len - 3.8 * sc, slab0 = slab1 - 13 * sc, IN = 2.4, REC = 2.3;
  // the windowed corner turns on a broad radius
  const r2 = Math.min(11 * sc, fw.len * 0.45), a2 = Math.min(fw.len, along(fw, X2) - r2), b2 = Math.max(0, along(fb, X2) + r2);
  const south0 = b2 + 0.8, l1 = a2 - 3.4 * sc, l0 = 1.8;
  const drumArc = arc(E.b, Wst.a, X1, pull(E, Wst, X1), seg);
  const drum = new Run([...line(W2(fe, slab1), E.b, step), ...drumArc], gy);
  const swArc = arc(W2(fw, a2), W2(fb, b2), X2, 0.72, seg);
  const small = new Run([W2(fw, l1), ...swArc, W2(fb, south0)], gy);
  const galArc = arc(B.b, E.a, X3, pull(B, E, X3), seg);
  const gal = new Run([W2(fb, south0), ...galArc, W2(fe, slab0)], gy);
  const outline = orient([...drum.p, ...swArc, ...galArc]);
  // chamfered end of the auditorium
  const cutE = Math.min(along(fe, X3) + 17 * sc, slab0 - 8), cutB = Math.max(along(fb, X3) - 17.5 * sc, south0 + 6);
  const hall = [W2(fb, south0, -IN), W2(fb, cutB, -IN), W2(fe, cutE, -IN), W2(fe, slab0, -IN)];
  const hallRun = new Run(hall, gy, false);

  const glass = m.spec({ pattern: 'mullion', mat: 'plaster', wall: white, bay: 0.75, floor: GH, win: [1, 1], sill: 0, recess: 0, split: [1, 4], frame: m.frame, frameW: 1.2, glass: p.glass, reflect: 1.6, interior: 'civic', rooms: 'lobby', lit: p.lit, warm: 0.4, emit: 0.4, blinds: 0.05, depth: 8, continuous: true, structure: 0, panelVar: 0.25 });
  const pane = m.spec({ interior: 'civic', rooms: 'lobby', glass: p.glass, frame: m.frame, split: [4, 3], frameW: 1.4, lit: 0.3, warm: 0.5, emit: 0.3, blinds: 0.1, reflect: 1.2, depth: 6 });
  const clere = m.spec({ interior: 'civic', rooms: 'none', glass: '#7a7e7c', frame: '#c8c4ba', split: [5, 1], frameW: 1.2, lit: 1, warm: 0.4, emit: 0.15, blinds: 1, depth: 4 });
  const backWin = m.spec({ interior: 'civic', rooms: 'none', glass: '#4a5054', frame: white, split: [3, 2], frameW: 1.4, lit: 0.5, warm: 0.4, emit: 0.15, blinds: 0.3, depth: 5 });
  const lobby = m.spec({ interior: 'lobby', rooms: 'lobby', glass: '#3e4c58', frame: white, split: [3, 3], frameW: 1.4, lit: 1, warm: 0.45, emit: 0.2, blinds: 0, depth: 8 });
  const breeze = m.spec({ pattern: 'punched', mat: 'plaster', wall: '#d2cfc6', bay: 0.3, floor: 0.3, win: [0.6, 0.6], sill: 0.2, recess: 0, split: [1, 1], frame: '#3a3632', glass: '#262626', interior: 'dark', lit: 0, blinds: 0, frameW: 0, reflect: 0.3 });
  const fin = mixHex(peach, m.wall, 0.55);

  if (lod === 2) {
    m.w(0.03); g.walls(part.poly, ctx.skirtY, gy + HALL);
    m.s('plaster', shadeHex(fin, 0.85), 0.02); g.rect(fw, l0, F0, l1, TOPG, 0.1);
    g.facade(glass); drum.wall(g, F0, TOPG, 0.1, { uv: [1, 1] });
    m.s('membrane', p.roof, 0); g.cap(part.poly, gy + HALL);
    return;
  }

  // ---- ground storey behind a colonnade
  const inner = safeInset(outline, REC);
  m.wash(0, 0.8, '#eef0f4');
  const LOW = 0.17;
  m.s('plaster', peach, LOW);
  const turn = (i: number) => { const N = inner.length, a = inner[(i + N - 1) % N], b = inner[i], c = inner[(i + 1) % N]; return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (dist(a, b) * dist(b, c) || 1) > 0.01; };
  const rim = inner.filter((_, i) => turn(i));
  rim.forEach((q, i) => { const f = frameBetween(q, rim[(i + 1) % rim.length], gy); m.face(f, 0, m.sk, f.len, G, 0, 1, 0.9); });
  m.s('plaster', '#d8d2c6', 0.1, 0.9); g.cap(outline, gy + G, [], true);
  if (!lod) { g.surf({ mat: 'paving', scan: 'terracotta-floor', color: '#b07a60' }); g.cap(outline, gy + 0.12); m.s('stone', '#8f857a', 0); g.walls(outline, ctx.skirtY, gy + 0.12); }
  const post = (q: Vec2, h1: number, r = 0.13) => { m.s('paint', white, 0.08); g.cyl(q[0], gy - 0.5, q[1], r, h1 + 0.5, lod ? 4 : 10, r, false); if (!lod) { m.s('granite', '#8a847c', 0.01); g.cyl(q[0], gy, q[1], r + 0.08, 0.4, 10, r + 0.08, true); } };
  const galCorner = new Run(galArc, gy), pre = dist(W2(fe, slab1), E.b);
  // slender round posts carry the canopy around the corner
  for (let i = 0; i < (lod ? 2 : 5); i++) post(galCorner.pt(((i + 0.5) / (lod ? 2 : 5)) * galCorner.len, -0.25), GAL, 0.12);
  for (const s of [slab0 + 0.8, slab1 - 3.6 * sc, slab1 + 0.2]) post(W2(fe, s, -0.3), G, 0.16);
  for (let i = 1; i <= (lod ? 2 : 4); i++) post(drum.pt(pre + ((drum.len - pre) * i) / (lod ? 2.5 : 4.5), -0.3), G, 0.15);
  for (let s = south0 + 4; s < fb.len - 1; s += lod ? 12 : 6.5) post(W2(fb, s, -0.3), G);
  for (let s = 3; s < 10; s += 6) post(W2(fw, s, -0.3), G);
  if (!lod) {
    const all = new Run([...outline, outline[0]], gy, false), n = Math.round(all.len / 4);
    for (let i = 0; i < n; i++) { const f = all.chord(i * (all.len / n), (i + 1) * (all.len / n)); m.lamp(f, f.len / 2, G, -1.2, 0.4, '#f4f0e6', 3); if (i % 5 === 2) m.spill(f, f.len / 2, 3.4, -0.8, '#eef0f2', 12, 10); }
  }
  {
    const n = lod ? 4 : 9, w = drum.len / n;
    for (let i = 1; i < n; i++) {
      const f = drum.tangent((i + 0.5) * w, w * 0.8, -REC);
      g.pane(f, lobby, 0.1, 1.1, f.len - 0.1, G - 0.35, 0.03, { bars: true, seed: 20 + i * 7 });
      if (!lod) { m.bars(f, 0.1, 1.1, f.len - 0.1, G - 0.35, 0.03, 3, 3, white, 0.08); m.s('plaster', shadeHex(peach, 0.95), LOW); blk(g, f, -0.1, 0.1, 0.12, G, -0.4, 0.3, VERT); blk(g, f, 0, 0.95, f.len, 1.1, -0.2, 0.25, HORZ); blk(g, f, 0, G - 0.35, f.len, G, -0.2, 0.3, HORZ); }
    }
  }
  const flankGround = (f: Frame, s0: number, s1: number, blocks: boolean) => {
    const n = Math.max(1, Math.round((s1 - s0) / 4.6)), w = (s1 - s0) / n, d = -REC + 0.04;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * w + 0.3, b = a + w - 0.6;
      m.win(f, a, G - 1.9, b, G - 0.45, { slot: clere, d: -REC, sw: 0, depth: 0.3, bars: [5, 1], barCol: '#b8b4aa', seed: 60 + i * 11 });
      if (blocks && i % 4 !== 2) {
        const back = m.cut(f, a + 0.1, 0.6, b - 0.1, 1.8, -REC, 0.25);
        if (back !== null) reveal4(g, f, a + 0.1, 0.6, b - 0.1, 1.8, -REC, back, 0.5);
        m.cells(f, breeze, 0.3, 0.3, a + 0.1, 0.6, b - 0.1, 1.8, Math.round((w - 0.8) / 0.3), 4, back ?? d);
        if (back !== null) { m.s('concrete', '#cfcbc2', 0.02); m.fine(f, a, () => joinery(g, f, { s0: a + 0.1, h0: 0.6, s1: b - 0.1, h1: 1.8 }, back, Math.round((w - 0.8) / 0.6), 2, 0.04, 0.12), false, 0.6); }
      }
      if (!lod) { m.s('plaster', shadeHex(peach, 0.95), LOW); bx(g, f, a - 0.55, 0, a - 0.05, G, -REC, -REC + 0.3); blk(g, f, a, G - 0.45, b, G - 0.3, -REC, -REC + 0.35, HORZ); }
    }
  };
  const door = (f: Frame, c: number) => {
    // white double door under a transom light
    m.win(f, c - 1.3, 0.15, c + 1.3, 3.0, { fill: ['paint', '#e6e8e8', 0.16], d: -REC, sw: 0.12, sd: 0.1, sc: '#e6e8e8', depth: 0.4, sill: false });
    m.win(f, c - 1.3, 3.2, c + 1.3, G - 0.4, { slot: lobby, d: -REC, sw: 0, depth: 0.4, bars: [3, 1], barCol: white, seed: 5 });
    if (!lod) {
      const b = -REC - 0.4;
      m.s('paint', '#9a9ea0', 0.05); blk(g, f, c - 0.03, 0.15, c + 0.03, 3.0, b, b + 0.03, VERT);
      for (const o of [-1, 1]) {
        const s = c + o * 0.65;
        m.s('glass', '#4a5a66', 0.1); g.rect(f, s - 0.25, 1.6, s + 0.25, 2.6, b + 0.02);
        m.s('paint', '#cfd2d4', 0.12); blk(g, f, s - 0.4, 0.4, s + 0.4, 1.3, b, b + 0.04);
        m.s('metal', '#8a8c8e', 0.05); blk(g, f, c + o * 0.15 - 0.03, 1.0, c + o * 0.15 + 0.03, 1.5, b, b + 0.1);
      }
      m.lamp(f, c, G, -REC + 0.6, 0.5, '#f4f4ff', 4);
    }
  };
  flankGround(fe, cutE + 3, slab1 - 4.2, true); door(fe, slab1 - 2.2);
  flankGround(fw, 8, a2 - 1, false); door(fw, 4.5);
  flankGround(fb, south0 + 2, cutB - 3, true); door(fb, cutB - 1);
  // two narrow windows and a side door on the plain stretch under the gallery
  for (const o of [0, 1.3]) m.win(fe, cutE - 0.6 + o, 2.5 * k, cutE + o, 3.9 * k, { fill: ['glass', '#2e3236', 0.02], d: -REC, sw: 0.08, sd: 0.06, sc: shadeHex(peach, 0.85), depth: 0.25, sill: false });
  m.win(fe, cutE + 1.9, 0.15, cutE + 2.9, 2.4, { fill: ['paint', '#e2e4e4', 0.12], d: -REC, sw: 0, depth: 0.2 });
  if (!lod) {
    // joints, a skirting and service fixtures on the curved ground wall
    const r = new Run(galArc, gy), n = Math.max(3, Math.round(r.len / 3.5));
    m.s('stone', '#9a8c80', 0.04); r.slab(g, 0.1, 0.45, -REC - 0.4, -REC + 0.08);
    for (let i = 1; i < n; i++) { const f = r.tangent((i / n) * r.len, 0.12, -REC); m.s('plaster', shadeHex(peach, 0.8), 0.05); blk(g, f, 0, 0.45, 0.12, G, -0.4, 0.04, VERT); }
    m.s('plaster', shadeHex(peach, 0.92), LOW); r.slab(g, G - 0.5, G - 0.38, -REC - 0.4, -REC + 0.1);
    for (let i = 0; i < n; i += 2) { const f = r.tangent(((i + 0.5) / n) * r.len, 1.4, -REC); m.cells(f, breeze, 0.3, 0.3, 0, 0.7, f.len, 1.3, 5, 2, 0.04); m.s('concrete', '#cfcbc2', 0.06); blk(g, f, -0.1, 0.6, f.len + 0.1, 0.7, -0.3, 0.14, HORZ); blk(g, f, -0.1, 1.3, f.len + 0.1, 1.4, -0.3, 0.14, HORZ); }
  }
  if (!lod) {
    // thin clerestory under the windowed corner
    const r = new Run(swArc, gy), n = 5;
    for (let i = 0; i < n; i++) { const f = r.tangent(((i + 0.5) / n) * r.len, (r.len / n) * 0.75, -REC); g.pane(f, clere, 0.1, G - 1.0, f.len - 0.1, G - 0.35, 0.03, { bars: true, seed: 30 + i }); }
  }

  // ---- fascia over the colonnade
  m.wash(G, 0.1, '#f4f2ee');
  m.w(0.02);
  drum.wall(g, G, F0, 0); drum.flat(g, F0, -0.6, 0);
  g.rect(fw, 0, G, l1, F0, 0);
  small.wall(g, G, F0, 0);

  // ---- glazed drum
  const GD = -0.7, nb = Math.max(3, Math.round(drum.len / 3.6)), cols = nb * 5;
  for (let j = 0; j < 3; j++) {
    const h0 = F0 + j * FH, h1 = h0 + GH;
    g.facade(glass); drum.wall(g, h0, h1, GD, { uv: [(cols * 0.75) / drum.len, 1, j * 6] });
    if (!lod) {
      // staggered glazing bars
      m.s('paint', m.frame, 0.02);
      const cw = drum.len / cols;
      for (let i = 0; i < cols; i++) {
        const f = drum.chord(i * cw, (i + 1) * cw, GD), o = (i % 2) * 0.35 + (i % 3) * 0.12;
        if (i % 5 === 0) bx(g, f, -0.09, h0, 0.09, h1, -0.1, 0.3);
        else blk(g, f, -0.035, h0, 0.035, h1, -0.05, 0.12, VERT);
        for (let r = 0; r < 4; r++) { const h = h0 + 0.4 + r * 0.7 * k + o * 0.7; blk(g, f, 0, h, f.len, h + 0.05, -0.05, 0.08, HORZ); }
      }
    }
    m.s('paint', yellow, 0.02); drum.slab(g, h1, h1 + 0.16, GD, 0.6);
    m.w(0.02); drum.wall(g, h1 + 0.16, j < 2 ? h0 + FH : SB, GD, { ao: [1, 0.75] });
  }
  if (!lod) {
    m.s('plaster', shadeHex(m.wall, 0.96), 0.02);
    for (let i = 0; i < 3; i++) { const f = drum.tangent(drum.len * (0.35 + i * 0.2), 3, 0); blk(g, f, 0, G + 0.3, f.len, G + 0.4, -0.3, 0.08, HORZ); blk(g, f, 0, F0 - 0.35, f.len, F0 - 0.25, -0.3, 0.08, HORZ); blk(g, f, 0, G + 0.3, 0.1, F0 - 0.25, -0.3, 0.08, VERT); blk(g, f, f.len - 0.1, G + 0.3, f.len, F0 - 0.25, -0.3, 0.08, VERT); }
    m.w(0.02); drum.slab(g, F0 - 0.12, F0 + 0.04, -0.2, 0.15);
    // air-con units on the ledge
    m.s('paint', '#c4c4be', 0.02);
    for (const t of [0.08, 0.14, 0.55]) { const f = drum.tangent(drum.len * t, 0.8, GD); bx(g, f, 0, F0, 0.8, F0 + 0.55, 0.05, 0.4, TOPCAP); }
  }
  // sign band
  m.wash(SB - 2, 0.6, '#f4f2ee');
  m.s('paint', yellow, 0.02); drum.slab(g, SB - 0.16, SB, GD, 0.75);
  m.w(0.04); drum.wall(g, SB, ST, 0.5); drum.flat(g, ST, -1.2, 0.5); drum.wall(g, HALL, ST, -1.2, { inward: true });
  for (const e of [0, drum.p.length - 1]) { const q = [drum.v(e, SB, -1.2), drum.v(e, SB, 0.5), drum.v(e, ST, 0.5), drum.v(e, ST, -1.2)]; e ? g.quad(q[1], q[0], q[3], q[2]) : g.quad(q[0], q[1], q[2], q[3]); }
  const words = (p.label || '').split(' ').filter(Boolean), centre = pre + (drum.len - pre) / 2;
  if (words.length) {
    const cw = Math.min(0.68, (drum.len - pre) / (p.label.length + 1)); let s = centre - (p.label.length * cw) / 2;
    for (const w of words) { const f = drum.tangent(s + (w.length * cw) / 2, w.length * cw, 0.5); m.sign(f, 0, H - 0.7 * k, f.len, H + 0.2 * k, 0.02, { text: w, face: 'bold', fg: BLUE, glow: 0.6, pad: 0.05 }); s += (w.length + 1) * cw; }
    const zh = ctx.b.src.names?.zh;
    if (zh) { const ch = [...zh], st = 1.2; ch.forEach((c, i) => { const f = drum.tangent(centre + (i - (ch.length - 1) / 2) * st, 0.9, 0.5); m.sign(f, 0, SB + 0.3 * k, f.len, SB + 0.3 * k + 0.85, 0.02, { text: c, face: 'bold', fg: RED, glow: 0.5, pad: 0.05 }); }); }
  }
  // roof antennas
  if (!lod) for (let i = 0; i < 7; i++) {
    const f = drum.tangent(pre + (drum.len - pre) * (0.12 + i * 0.12), 0.6, -1.6), q = at(f, 0.3, H, 0), t = H + 2.4 + (i % 3) * 0.5;
    m.s('metal', '#8d9092', 0); g.beam([q[0], gy + HALL, q[2]], [q[0], gy + t, q[2]], 0.06, 3);
    m.s('paint', '#c9c9c4', 0); bx(g, f, 0.1, t - 1.3, 0.5, t, -0.1, 0.1, TOPCAP | BACK);
  }

  // ---- cross-topped fin beside the drum
  m.s('plaster', mixHex(peach, m.wall, 0.3), 0.03); bx(g, fw, 0, G, 1.8, H + 2.6, -1.6, 0.7, TOPCAP | BACK);
  { const q = at(fw, 0.9, H + 2.6, 0); m.s('metal', '#c8c8c4', 0.5); m.mast(q[0], q[1], q[2], 3.2, fw.tx, fw.tz); }

  // ---- west flank: three louvred bands under a finned parapet
  m.wash(G, 0.1, '#f4f2ee');
  const LH = 2.6 * k, WT = HALL + 0.4;
  const LR = 0.9;
  m.w(0.02); g.rect(fw, 0, F0, l1, WT, -LR);
  for (let j = 0; j < 3; j++) {
    const h0 = F0 + 0.5 + j * FH, h1 = h0 + LH;
    m.w(0.03); g.rect(fw, l0, j ? h0 - FH + LH : F0, l1, h0, 0); if (j === 2) g.rect(fw, l0, h1, l1, WT, 0);
    hz(g, fw, l0, l1, h1, -LR, 0, false, 0.45, 0.75);
    m.s('plaster', shadeHex(fin, 0.85), 0.01, 0.9); g.rect(fw, l0, h0, l1, h1, -LR + 0.03);
    const n = Math.round((l1 - l0) / (lod ? 2.4 : 1.25)), w = (l1 - l0) / n;
    m.s('plaster', fin, 0.03);
    for (let i = 0; i < n; i++) { const s = l0 + i * w; if (lod) g.rect(fw, s, h0, s + w * 0.85, h1, -0.2); else { g.quad(at(fw, s + 0.14, h0, -0.05), at(fw, s + w, h0, -LR + 0.1), at(fw, s + w, h1, -LR + 0.1), at(fw, s + 0.14, h1, -0.05), [1, 0.85, 0.8, 1]); blk(g, fw, s, h0, s + 0.14, h1, -LR, -0.05, VERT, 0.5); } }
    m.s('paint', yellow, 0.02); m.box(fw, l0, h0 - 0.18, l1 + 0.4, h0, -LR, 0.5);
  }
  // finned screen along the parapet of the west flank and the far corner
  const screen = new Run([W2(fw, l0), ...swArc, W2(fb, south0)], gy), SH = WT + 2.5 * k;
  m.s('paint', yellow, 0.03); screen.slab(g, WT - 0.25, WT, -0.4, 0.3);
  m.s('paint', shadeHex(yellow, 0.8), 0.02); screen.slab(g, SH, SH + 0.12, -0.35, 0.05);
  if (lod) { m.s('plaster', shadeHex(m.wall, 0.92), 0.02); screen.wall(g, WT, SH, -0.15); }
  else {
    m.s('paint', shadeHex(m.wall, 0.96), 0.02);
    const n = Math.round(screen.len / 0.42);
    for (let i = 0; i < n; i++) { const f = screen.chord((i * screen.len) / n, ((i + 1) * screen.len) / n, -0.25); bx(g, f, 0, WT, 0.16, SH, 0, 0.22, BACK); }
  }

  // ---- rows of small windows round the far corner
  m.w(0.03); small.wall(g, F0, WT, 0); side(g, fw, l1, F0, WT, -LR, 0, -1);
  {
    const span = small.len - 2.8, n = clamp(Math.round(span / 1.55), 4, 14);
    for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {
      const f = small.tangent(2.0 + (span * (i + 0.5)) / n, 0.9), h = F0 + 1.9 * k + j * FH;
      m.win(f, 0.22, h, 0.68, h + 1.2, { fill: ['shutter', '#6e6454'], d: -0.02, sw: 0.11, sd: 0.22, sc: yellow, sill: false });
      if (!lod) blk(g, f, 0.08, h + 1.2, 0.82, h + 1.32, -0.1, 0.34);
    }
  }

  // ---- gallery wrapping the auditorium
  const RAIL = G + 1.5 * k;
  m.wash(G, 0.1, '#f4f2ee');
  m.w(0.02); gal.wall(g, G, RAIL, 0); gal.flat(g, RAIL, -0.3, 0); gal.wall(g, G + 0.4, RAIL, -0.3, { inward: true });
  if (!lod) { m.s('stone', '#c8c4ba', 0.02); gal.slab(g, RAIL - 0.1, RAIL + 0.03, -0.36, 0.08); }
  const deckG = orient([...gal.p, ...hall.slice().reverse()]);
  m.s('concrete', '#9a958c', 0.02); g.cap(deckG, gy + G + 0.4);
  m.s('plaster', '#e4ded2', 0.04, 1); g.cap(deckG, gy + GAL, [], true);
  m.s('membrane', p.roof, 0); g.cap(deckG, gy + GAL + 0.3);
  m.s('paint', yellow, 0.03); gal.slab(g, GAL + 0.05, GAL + 0.3, -0.3, 0.12);
  if (!lod) {
    const n = Math.max(3, Math.round(gal.len / 5)), w = gal.len / n;
    for (let i = 0; i < n; i++) {
      const o = gal.chord(i * w, (i + 1) * w, -0.15), s = i * w;
      m.s('paint', white, 0.03);
      if (i && (s < gal.s[1] || s > gal.s[gal.s.length - 2])) { g.beam(at(o, 0.1, RAIL, 0), at(o, 0.55, GAL, 0), 0.06, 4); g.beam(at(o, 0.1, RAIL, 0), at(o, -0.35, GAL, 0), 0.06, 4); }
      m.lamp(o, o.len / 2, GAL, -1.3, 0.4);
    }
    m.s('paint', white, 0.02); gal.slab(g, RAIL + 0.95, RAIL + 1.03, -0.18, -0.08, false);
    for (let s = 0.2; s < gal.len; s += 0.35) { const o = gal.chord(s, s + 0.035, -0.1); g.rect(o, 0, RAIL, o.len, RAIL + 0.95, 0); }
  }
  m.wash(GAL, 0);
  m.w(0.01);
  // end cheek of the gallery
  pale(); side(g, fb, south0, G, WT, -IN - 0.2, 0, 1);
  m.s('paint', yellow, 0.03); hallRun.slab(g, HALL - 0.18, HALL + 0.05, -0.2, 0.12);
  const ends = [frameBetween(hall[0], hall[1], gy), frameBetween(hall[1], hall[2], gy), frameBetween(hall[2], hall[3], gy)];
  m.box(ends[1], 0, GAL + 0.3, 0.3, HALL, -0.1, 0.15, 0); m.box(ends[1], ends[1].len - 0.3, GAL + 0.3, ends[1].len, HALL, -0.1, 0.15, 0);
  m.box(ends[2], -0.1, GAL + 0.3, 0.2, HALL, -0.1, 0.15, 0); m.box(ends[0], ends[0].len - 0.2, GAL + 0.3, ends[0].len + 0.1, HALL, -0.1, 0.15, 0);
  for (const f of ends) {
    m.w(0.05); m.face(f, 0, G, f.len, GAL + 0.2, 0, 1, 1);
    pale(); m.face(f, 0, GAL + 0.2, f.len, HALL);
    // windows along the back of the gallery
    const n = Math.max(2, Math.round(f.len / 3.2)), w = f.len / n;
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * w, hw = Math.min(1.1, w / 2 - 0.45);
      if (i % 4 === 1) m.win(f, c - 0.6, G + 0.45, c + 0.6, G + 2.8, { fill: ['paint', '#b9b6ae', 0.08], sw: 0.08, sd: 0.06, sc: white, depth: 0.3, sill: false });
      else m.win(f, c - hw, G + 1.3, c + hw, GAL - 1.0 * k, { slot: backWin, sw: 0.1, sd: 0.1, sc: white, depth: 0.3, bars: [3, 2], barCol: white, seed: 120 + i * 7 });
      if (!lod && i) { m.w(0.05); blk(g, f, i * w - 0.2, G + 0.4, i * w + 0.2, GAL, 0, 0.3, VERT); }
    }
    if (!lod) { m.s('metal', '#a8a8a4', 0.04); blk(g, f, 0.3, GAL - 0.45, f.len - 0.3, GAL - 0.35, 0.3, 0.4, HORZ); }
  }
  // the auditorium end is windowless: panel joints, varied panels, a capping band and services
  {
    const f = ends[1], y0 = GAL + 0.3, nx = Math.max(3, Math.round(f.len / 4)), ny = 3, w = f.len / nx, h = (HALL - 0.2 - y0) / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const v = (i * 7 + j * 5) % 6;
      if (lod && v > 1) continue;
      pale(shadeHex(m.wall, [0.96, 0.98, 1, 0.99, 0.97, 1][v]));
      if (lod) g.rect(f, i * w + 0.1, y0 + j * h + 0.1, (i + 1) * w - 0.1, y0 + (j + 1) * h - 0.1, 0.05);
      else blk(g, f, i * w + 0.04, y0 + j * h + 0.04, (i + 1) * w - 0.04, y0 + (j + 1) * h - 0.04, 0, v % 2 ? 0.07 : 0.05, ALL5, 0.8);
    }
    if (!lod) {
      m.s('plaster', '#b4b2ac', 0.02, 0.9); g.rect(f, 0.3, y0, f.len - 0.3, HALL - 0.2, 0.015);
      pale(); m.cornice(f, 0.3, f.len - 0.3, HALL - 0.5, 0.05, 0.3, 0.35);
      m.s('louvre', '#8a8a86', 0.03); for (const t of [0.72, 0.86]) { const s = f.len * t; blk(g, f, s - 0.6, y0 + 0.6, s + 0.6, y0 + 1.5, 0.05, 0.2); }
      downpipe(g, f, 0.7, y0, HALL - 0.9, 0.15, '#b8b6ae');
      condenser(g, f, f.len * 0.62, y0 + 0.1, 0.1);
    }
  }
  for (const f of [ends[0], ends[2]]) {
    const n = Math.max(2, Math.round((f.len - 2) / 3.6)), w = (f.len - 2) / n;
    for (let r = 0; r < 5; r++) {
      const h = GAL + 1.2 * k + (r * (HALL - GAL - 3.2 * k)) / 4;
      if (!lod) { m.w(0.01); blk(g, f, 0.3, h - 0.12, f.len, h - 0.04, 0, 0.06, HORZ); }
      for (let i = 0; i < n - (r % 2); i++) {
        const s = 1 + (i + 0.5 + (r % 2) * 0.5) * w;
        m.s('paint', (i * 7 + r * 3) % 5 === 1 ? '#c8c6bc' : yellow, 0.03);
        m.box(f, s - 0.3, h, s + 0.3, h + 0.28, 0, 0.4, UNDER | TOPCAP);
      }
    }
  }
  // plant room on the canopy
  { const f = subFrame(ends[1], ends[1].len * 0.3, 0, 0); m.w(0.02); bx(g, f, 0, GAL + 0.3, 4.5, GAL + 1.6, 0, 2.2, TOPCAP); }

  // ---- emblem slab
  const SD = 0.12, SW = slab1 - slab0, em = slab0 + SW * 0.36, eh = G + 9.4 * k;
  m.wash(G, 0, '#eef0f4');
  m.w(0.01);
  if (lod) bx(g, fe, slab0, G, slab1, ST, -IN - 0.2, SD, TOPCAP | UNDER | BACK);
  else { bx(g, fe, slab0 + 0.4, G + 0.01, slab1, ST - 0.01, -IN - 0.2, SD - 0.4, TOPCAP | UNDER | BACK); // a fan of cool light spreading up from the two fixtures
    const fanK = (s: number, h: number) => { const u = h - (eh - 5.0); if (u < 0) return 0; const half = 1.0 + u * 0.5; return clamp((half - Math.abs(s - em)) / 0.6, 0, 1) * clamp(u / 0.3, 0, 1) * clamp(1.4 - u / 5.5, 0, 1); };
    m.face(fe, slab0, G, slab1, ST, SD, 1, 1, undefined, { step: 0.6, k: (s, h) => 0.005 + 0.25 * fanK(s, h), tint: (s, h) => { const t = m.on ? fanK(s, h) : 0; return [1 - 0.05 * t, 1, 1 + 0.05 * t]; } }); hz(g, fe, slab0, slab1, ST, -IN - 0.2, SD); hz(g, fe, slab0, slab1, G, -IN - 0.2, SD, false); side(g, fe, slab1, G, ST, SD - 0.4, SD, 1); }
  m.s('plaster', mixHex(peach, m.wall, 0.3), 0.02); bx(g, fe, slab1, G + 0.02, slab1 + 0.4, ST - 0.02, -0.6, 0.02);
  // uplights under the emblem
  if (!lod && m.on) for (const o of [-1.2, 1.2]) g.spill.push({ pos: at(fe, em + o, eh - 4.6, 1.8), dir: [-fe.nx * 0.6 + fe.tx * o * 0.2, 1, -fe.nz * 0.6 + fe.tz * o * 0.2], color: '#b4d0ff', intensity: 40, range: 9 });
  if (!lod) {
    m.s('metal', '#3a3c3e', 0);
    for (const o of [-1.5, 1.5]) { const c = em + o, y = eh - 5.0; bx(g, fe, c - 0.28, y - 0.25, c + 0.28, y, 0.7, 1.05, TOPCAP | UNDER | BACK); g.beam(at(fe, c, y - 0.2, 0), at(fe, c, y - 0.2, 0.9), 0.04, 3); }
    m.s('metal', '#9a9c9c', 0); g.rect(fe, slab0, ST + 1, slab1, ST + 1.06, -0.1); for (let s = slab0; s <= slab1; s += 2.6) g.rect(fe, s, ST, s + 0.06, ST + 1, -0.1);
  }
  const ed = SD + 0.05;
  emblem(m, fe, em, eh, ed, 0.85);
  if (words.length) {
    m.sign(fe, em - 2.7, eh - 2.75, em + 2.7, eh - 1.95, ed, { text: words[0].split('').join(' '), face: 'bold', fg: BLUE, glow: 0.3, pad: 0.05 });
    if (words.length > 1) m.sign(fe, em - 2.7, eh - 3.4, em + 2.7, eh - 2.9, ed, { text: words.slice(1).join(' '), face: 'bold', fg: BLUE, glow: 0.3, pad: 0.05 });
  }
  if (ctx.b.src.names?.zh) m.sign(fe, em - 2, eh - 4.15, em + 2, eh - 3.55, ed, { text: ctx.b.src.names.zh, face: 'bold', fg: RED, glow: 0.3, pad: 0.05 });
  m.win(fe, slab1 - 4.0 * sc, F0 + 0.1, slab1 - 0.3, F0 + 2.7 * k, { slot: pane, d: SD, sw: 0.08, sd: 0.08, sc: white, depth: 0.35, bars: [8, 4], barCol: white, sill: false, seed: 77 });
  for (const h of [eh - 5.6, eh + 0.8]) m.win(fe, slab1 - 3.3 * sc, h, slab1 - 2.8 * sc, h + 0.5, { fill: ['glass', '#33383c'], d: SD + 0.02, sw: 0 });
  {
    const f = frameBetween(W2(fe, slab0, -IN - 0.2), W2(fe, slab0, SD), gy);
    if (!lod) { pale(); m.face(f, 0, G, f.len, ST); }
    for (const h of [GAL + 0.8, GAL + 3.6, GAL + 6.4]) m.win(f, 0.5, h, f.len - 0.5, h + 0.7, { slot: pane, sw: 0, depth: 0.3, seed: 90 + h, bars: [3, 1], barCol: white });
  }

  // ---- roof deck
  m.wash(0, 0);
  m.s('membrane', p.roof, 0);
  const deck = orient([...drum.p.map((_, i) => drum.q(i, -1)), W2(fw, 1, -0.6), ...small.p.map((_, i) => small.q(i, -0.2)), ...hall, W2(fe, slab0 + 0.2, -0.3)]);
  g.cap(deck, gy + HALL);
  if (!lod) {
    const back = subFrame(fw, 8, 0, -8);
    for (const f of faces(back, 0, 7, -5, 0)) { m.w(0); g.rect(f, 0, HALL, f.len, HALL + 3); }
    m.s('membrane', shadeHex(p.roof, 0.9), 0); g.cap(ringOf(back, 0, 7, -5, 0), gy + HALL + 3);
    const cut = clipRing(deck, ...W2(fw, 17), fw.tx, fw.tz);
    if (p.top !== 'none' && cut.length > 2) ctx.addRoof({ poly: safeInset(cut, 3), holes: [], y: gy + HALL, parapet: 0.3, part, blocked: [], kind: 'plant' });
  }
}

/** Shell of blue petals around a red heart, crowned by a cross. */
function emblem(m: M, f: Frame, s: number, h: number, d: number, z: number) {
  const g = m.g, n = m.lod ? 8 : 14;
  const petals: [number, number, number][] = [[-1.8, -0.4, 1.0], [1.8, -0.4, 1.0], [-1.3, 0.65, 1.0], [1.3, 0.65, 1.0], [0, 1.2, 1.05]];
  const R = (a: number, b: number, c: number, e: number, o: number) => g.rect(f, s + a * z, h + b * z, s + c * z, h + e * z, d + o);
  m.s('paint', BLUE, 0.3);
  for (const [x, y, r] of petals) disc(g, f, s + x * z, h + y * z, r * z, n, d);
  R(-1.8, -1.4, 1.8, 0, 0); R(-0.16, 1.9, 0.16, 3.9, 0); R(-0.65, 3.05, 0.65, 3.37, 0.005);
  m.s('paint', '#e4e6ea', 0.45);
  for (const [x, y, r] of petals) disc(g, f, s + x * z, h + y * z, (r - 0.3) * z, n, d + 0.02);
  R(-1.8, -1.1, 1.8, 0, 0.02);
  m.s('paint', '#c03a30', 0.5); disc(g, f, s, h - 0.15 * z, 1.3 * z, n, d + 0.04);
  if (!m.lod) { m.s('paint', '#ece8e2', 0.5); g.shape(f, ([[-0.8, 0.15], [-0.1, -0.65], [0.8, 0.05], [0.7, 0.35], [-0.05, -0.15], [-0.6, 0.4]] as Vec2[]).map(([x, y]) => [s + x * z, h + y * z] as Vec2), d + 0.06); }
}
