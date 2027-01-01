// Main body of Marina Square: the bronze-screened south block, the ochre-canopied west wing and the rear fronts.
import { centroid, pointInPoly, simplify } from '../../../buildings/core/geom';
import { eastWing } from './east';
import { ALL, B, F, L, Mesh, R, T, at, bearing, edges, frame, slice, xz, type Frame, type Q4, type V2, type V3 } from './mesh';
import { COOL, GLASS_BLUE, NEUTRAL, WARM, canopy, glass, glow, hedge, shops, sign } from './parts';
import { C, G, K, SHAPE, SIGN, type Shape } from './plan';
import { powerhouse } from './powerhouse';
import { ATRIUM, BODY, CAP, CAP2, CORE, CRESCENT, EAST, LINK, NORTH, SCREEN, SKY, type Mass } from './site';

const GF = 5.2;
const near = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5;

function slats(m: Mesh, f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, wash = 0.5) {
  m.use(K.slats, C.bronze, wash, h0).light(glow(WARM, 0.08)).rect(f, s0, h0, s1, h1, d);
  if (d > 0 && m.lod < 2) m.use(K.metal, '#5a5048').box(f, s0, h0, 0, s1, h1, d, L | R | T | B);
  m.light(0);
}
function band(m: Mesh, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, col: string, k = 0.12) {
  m.use(K.metal, col, 0.45).light(glow(WARM, k));
  if (m.lod === 2) m.rect(f, s0, h0, s1, h1, 0.05); else m.box(f, s0, h0, 0, s1, h1, d, ALL);
  m.light(0);
}
function ribbon(m: Mesh, f: Frame, s0: number, h0: number, s1: number, h1: number, seed: number, style: number = G.ribbon) {
  glass(m, f, style, s0, h0, s1, h1, 0, seed);
}

/** The tall south block. `wrap` is the share at the right end where the screen drops over a white base. */
function southBlock(m: Mesh, f: Frame, top: number, seed: number, main: boolean, wrap = 0) {
  const len = f.len, cut = len * (1 - wrap), D = m.lod === 2 ? 0 : 0.5;
  shops(m, f, 0, len, GF, 4, C.pale, seed);
  slats(m, f, 0, GF, cut, 9.4, D, 0.7);
  ribbon(m, f, 0, 9.4, cut, 11.4, seed, G.shop);
  band(m, f, 0, 11.4, cut, 12.9, 0.7, C.champ, 0.16);
  ribbon(m, f, 0, 12.9, cut, 16.2, seed + 1);
  band(m, f, -0.6, 16.2, cut + (wrap ? 0 : 0.6), 17.0, 1.6, C.pale, 0.2);
  if (m.lod < 2) m.use(K.soffit, C.soffit, 3, 0.6).box(f, 0, 16.18, 0, cut, 17, 1.6, B);
  slats(m, f, 0, 17.0, len, top, D, 0.45);
  if (wrap) {
    slats(m, f, cut, 11.4, len, 17.0, D, 0.3);
    m.use(K.render, C.white).light(glow(NEUTRAL, 0.1)).rect(f, cut, GF, len, 11.4, 0.2);
    m.light(0);
  }
  band(m, f, 0, top, len, top + 0.5, 0.7, '#5e564e', 0.05);
  if (m.near) {
    // fine mullions standing proud of the upper ribbon
    m.use(K.metal, C.steel);
    for (let s = 9; s < cut - 3; s += 9) m.box(f, s - 0.1, 12.9, 0, s + 0.1, 16.2, 0.2, F | L | R);
    hedge(m, f, 1, cut - 1, 9.4, 0.5, 1.6, 0.7);
    m.use(K.metal, C.champ).box(f, 0.5, 9.1, 0.5, cut - 0.5, 9.5, 1.7, F | B);
  }
  if (main) {
    const w = 24, cx = 3 + w / 2;
    if (m.lod < 2) m.use(K.metal, '#3a3430').box(f, cx - w / 2, top - 3.6, D, cx + w / 2, top - 1.0, D + 0.1, ALL);
    sign(m, f, SIGN.name, 2, cx, top - 3.6, w, 2.6, D + 0.14, '#3a3430');
  }
}

/** Folded entrance canopy over the steps. */
function entrance(m: Mesh, f: Frame, x: number) {
  if (m.lod === 2) return;
  const P = (s: number, h: number, d: number) => at(f, x + s, h, d), d = 12;
  const quads: Q4[] = [
    [P(-10, 6.2, 0), P(-10, 6.2, d * 0.7), P(0, 8.6, d), P(0, 8.0, 0)],
    [P(0, 8.0, 0), P(0, 8.6, d), P(4, 8.6, d), P(4, 8.0, 0)],
    [P(4, 8.0, 0), P(4, 8.6, d), P(11, 6.4, d * 0.75), P(11, 6.4, 0)],
  ];
  for (const q of quads) {
    const dn = q.map((p) => [p[0], p[1] - 0.45, p[2]] as V3) as Q4;
    m.use(K.metal, '#b9b8b4').light(glow(NEUTRAL, 0.1)).face(q, [0, 1, 0]);
    m.use(K.soffit, C.soffit, 2.5, 1.2).light(glow(WARM, 0.3)).face(dn, [0, -1, 0], [0, 0, 10, 10]);
    m.use(K.metal, '#b9b8b4').light(glow(WARM, 0.2)).face([dn[1], dn[2], q[2], q[1]], [f.n[0], 0, f.n[1]]);
  }
  m.use(K.render, C.white).light(glow(WARM, 0.3));
  for (const [s, dd, h] of [[-9, 7, 6.2], [1, 9.5, 8.2], [10, 7.5, 6.3]]) { const p = P(s, 0, dd); m.cyl(p[0], p[2], 0.35, -1, h, m.near ? 10 : 6, 0, 0, false); }
  m.light(0);
}

/** Lower west wing: a ribbon between bronze bands over a deep ochre canopy. */
function westWing(m: Mesh, f: Frame, top: number, seed: number, signed: boolean) {
  const len = f.len;
  shops(m, f, 0, len, GF, 4, C.pale, seed);
  slats(m, f, 0, GF, len, 8.0, 0, 0.6);
  const n = Math.max(1, Math.round(len / 24)), w = len / n;
  for (let i = 0; i < n; i++) {
    const a = i * w, g = len > 20 ? w * 0.68 : w;
    ribbon(m, f, a, 8.0, a + g, top - 2.2, seed + i, i % 2 ? G.shop : G.ribbon);
    if (g < w) slats(m, f, a + g, 8.0, a + w, top - 2.2, m.lod === 2 ? 0 : 0.4, 0.2);
  }
  slats(m, f, 0, top - 2.2, len, top, m.lod === 2 ? 0 : 0.3, 0.1);
  band(m, f, 0, top, len, top + 0.4, 0.6, C.champ);
  hedge(m, f, 1, len - 1, top, -3, -0.6);
  if (m.lod < 2 && len > 12) {
    canopy(m, f, 0.3, len - 0.3, GF, 1.3, 0, 5, C.ochre, K.timber);
    if (signed) sign(m, f, SIGN.name, 0, len * 0.5, GF + 0.15, 11, 1.0, 5.04);
    if (m.near) m.use(K.metal, C.steel).box(f, 0.5, GF + 2.2, 4.8, len - 0.5, GF + 2.28, 4.9, ALL);
  }
}

/** Dark glazed end of the west wing. */
function glassEnd(m: Mesh, f: Frame, top: number, seed: number) {
  const len = f.len;
  shops(m, f, 0, len, GF, 3, C.dark, seed, G.lobby);
  glass(m, f, G.curtain, 0, GF, len, top - 0.6, 0, seed);
  band(m, f, 0, top - 0.6, len, top + 0.4, 0.5, C.dark, 0.05);
  if (m.near) { m.use(K.metal, C.steel); for (let s = 0; s <= len; s += 9) m.box(f, s - 0.25, GF, 0, s + 0.25, top, 0.4, F | L | R); }
  if (m.lod < 2 && len > 12) canopy(m, f, 0.5, len - 0.5, GF, 0.6, 0, 3.5, '#55524e');
}

function plain(m: Mesh, f: Frame, y0: number, y1: number, style: number, col: string) {
  const h = y1 - y0; if (h < 0.3) return;
  if (h < 3 || f.len < 6) { m.use(style === 1 ? K.slats : K.render, col).light(glow(WARM, 0.05)).rect(f, 0, y0, f.len, y1); m.light(0); return; }
  const rows = Math.max(1, Math.round(h / 4.6)), n = Math.max(1, Math.round(f.len / 9));
  m.use(K.grid, col, f.len / n, h / rows, style).light(glow(WARM, 0.06)).rect(f, 0, y0, f.len, y1, 0, [0, 0, f.len, h]);
  m.light(0);
}

/** Barrel-vaulted glass entrance on the north front. */
function vault(m: Mesh) {
  const r = ATRIUM.ring, f = frame(r[3], r[2]), D = Math.hypot(r[0][0] - r[3][0], r[0][1] - r[3][1]);
  const g = f.n[1] < 0 ? f : frame(r[2], r[3]);
  const H = ATRIUM.y1, y0 = ATRIUM.y0, spring = 15, n = m.lod === 2 ? 3 : 8;
  const prof: V2[] = [[0, y0], [0, spring]];
  for (let i = 1; i <= n; i++) { const t = (i / n) * Math.PI * 0.5; prof.push([-D * 0.8 * (1 - Math.cos(t)), spring + Math.sin(t) * (H - spring)]); }
  let acc = 0;
  for (let i = 0; i < prof.length - 1; i++) {
    const [d0, h0] = prof[i], [d1, h1] = prof[i + 1], l = Math.hypot(d1 - d0, h1 - h0);
    m.use(K.grid, C.dark, 2.2, 2.4, 3).quad([at(g, 0, h0, d0), at(g, g.len, h0, d0), at(g, g.len, h1, d1), at(g, 0, h1, d1)], [0, acc, g.len, acc + l]);
    acc += l;
  }
  m.use(K.roof, C.roof).quad([at(g, 0, H, -D * 0.8), at(g, g.len, H, -D * 0.8), at(g, g.len, H, -D), at(g, 0, H, -D)]);
  m.use(K.render, C.white).box(g, 0, y0, -D, g.len, H, 0, 2);
  const side: V2[] = [...prof, [-D, H], [-D, y0]];
  for (const s of [0, g.len]) {
    const o: V3 = s ? [g.t[0], 0, g.t[1]] : [-g.t[0], 0, -g.t[1]];
    m.use(K.render, '#cfc8b8').light(glow(WARM, 0.1));
    for (let i = 0; i < side.length - 2; i++) m.tri(at(g, s, y0, -D), at(g, s, side[i][1], side[i][0]), at(g, s, side[i + 1][1], side[i + 1][0]), o);
  }
  m.light(0);
  if (m.lod < 2) sign(m, g, SIGN.name, 2, g.len / 2, y0 + 0.2, g.len * 0.8, 1.6, 0.3);
}

const MASSES: Mass[] = [BODY, SCREEN, CORE, CAP, CAP2, SKY, LINK, NORTH, CRESCENT];
/** Height of whatever stands against the outside of an edge. */
function abut(self: Mass, f: Frame) {
  let h = Infinity;
  for (const t of [0.2, 0.5, 0.8]) {
    const p = at(f, f.len * t, 0, 1.5);
    let k = 0;
    for (const q of MASSES) if (q !== self && q.y0 < 14 && pointInPoly(p[0], p[2], q.ring)) k = Math.max(k, q.y1);
    h = Math.min(h, k);
  }
  return h;
}

export function buildSite(lod: number, gy = 4, S: Shape = SHAPE): Mesh {
  const m = new Mesh(gy, lod);
  const top = BODY.y1, scr = SCREEN.ring;
  const isScreen = (f: Frame) => near(xz(at(f, f.len, 0)), scr[1]) || near(f.o, scr[1]);

  edges(BODY.ring).forEach((f, i) => {
    const br = bearing(f), mid = at(f, f.len / 2, 0), seed = i * 5 + 1;
    const south = br > 70 && br < 265 && mid[2] > -930;
    if (isScreen(f)) {
      if (near(f.o, scr[1])) {
        southBlock(m, slice(f, 0, 55.7), SCREEN.y1, seed, false, 0.45);
        plain(m, slice(f, 55.7, f.len), 0, top, 1, C.bronze);
      } else {
        const cut = f.len - 75.3;
        westWing(m, slice(f, 0, cut), top, seed, false);
        const g = slice(f, cut, f.len);
        southBlock(m, g, SCREEN.y1, seed + 2, true);
        entrance(m, g, 36);
        if (lod < 2) { canopy(m, g, 0.5, 24, GF, 0.7, 0, 4, '#8a8070'); canopy(m, g, 49, g.len - 0.5, GF, 0.7, 0, 4, '#8a8070'); }
      }
      return;
    }
    if (south) {
      if (f.len > 60) { glassEnd(m, slice(f, 0, 30), top, seed); westWing(m, slice(f, 30, f.len), top, seed + 1, true); }
      else if (f.len < 12) glassEnd(m, f, top, seed);
      else westWing(m, f, top, seed, false);
      return;
    }
    // Rear fronts on Raffles Boulevard.
    if (f.len > 40 && lod < 2) {
      shops(m, f, 0, f.len, GF, 3, C.pale, seed);
      plain(m, f, GF, top, 1, C.bronze);
      if (f.len > 80) sign(m, f, SIGN.name, 0, f.len / 2, 11.6, 14, 1.4, 0.15);
    } else plain(m, f, -1, top, 1, C.bronze);
  });
  m.use(K.roof, C.roof).cap(BODY.ring, top);

  for (const q of [SCREEN, CORE, CAP, CAP2, SKY]) {
    const y0 = q === SCREEN || q === CORE ? top : 16.9;
    for (const f of edges(q.ring)) {
      if (q === SCREEN && isScreen(f)) continue;
      const lo = Math.max(y0, abut(q, f));
      if (lo >= q.y1 - 0.2) continue;
      if (q === SKY) glass(m, f, G.curtain, 0, lo, f.len, q.y1, 0, 3);
      else plain(m, f, lo, q.y1, 1, C.bronze);
    }
    m.use(q === SKY ? K.solar : K.roof, C.roof).cap(q.ring, q.y1);
  }
  // Link bridge and the north drum in pale render.
  for (const f of edges(LINK.ring)) if (abut(LINK, f) < 10) plain(m, f, LINK.y0, LINK.y1, 2, C.white);
  m.use(K.soffit, C.soffit, 4, 0.8).light(glow(WARM, 0.2)).cap(LINK.ring, LINK.y0, true);
  m.light(0).use(K.roof, C.roof).cap(LINK.ring, LINK.y1);
  for (const q of [NORTH, CRESCENT]) {
    const ring = (lod === 2 ? simplify(q.ring, 4) : q.ring) as V2[];
    for (const f of edges(ring)) {
      if (q === NORTH && abut(q, f) > 10) continue;
      m.use(K.grid, C.white, 6, q === NORTH ? 4.43 : 3.6, 2).light(glow(COOL, 0.06)).rect(f, 0, Math.max(q.y0, q === NORTH ? -1 : top), f.len, q.y1, 0, [0, 0, f.len, q.y1 - Math.max(q.y0, q === NORTH ? -1 : top)]);
    }
    m.light(0).use(K.leaf, C.leaf).cap(ring, q.y1);
  }
  vault(m);
  if (lod === 0) {
    // skylight pyramid
    const c = centroid(SKY.ring);
    m.use(K.solar, GLASS_BLUE);
    for (let i = 0; i < 4; i++) { const a = SKY.ring[i], b = SKY.ring[(i + 1) % 4]; m.tri([a[0], SKY.y1, a[1]], [b[0], SKY.y1, b[1]], [c[0], SKY.y1 + 4, c[1]], [0, 1, 0]); }
  }
  eastWing(m, S);
  powerhouse(m, S.plant);
  return m;
}

/** Whether a point of the landed roof overlay lies on the east wing, whose roof this build replaces. */
export const onEastWing = (x: number, z: number) => x > 600 && z > -862 && pointInPoly(x, z, EAST.ring);
