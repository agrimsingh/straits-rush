// 35 Robinson Road: the 1927 Eastern Extension Telegraph building, now a hotel.
import { inset, orient, Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { defineHero, frameOn, LOCAL } from '../../api';
import type { HeroBuilding, HeroCtx, HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { Kit } from '../sw-great-eastern/kit';
import type { Hole } from '../sw-great-eastern/kit';

interface Look { stone: Hex; light: Hex; up: number; fill: number; win: number; share: number; shop: number; loggia: number; base: number }
const LOOK: Look = { stone: '#c2bcb0', light: '#ffcf9c', up: 0.3, fill: 0, win: 0.5, share: 0.6, shop: 0.45, loggia: 0.12, base: 0.04 };

// Source footprint: south-west, south-east, north-east, then around the curve.
const P: Vec2[] = [[-387.2, 351.3], [-359.2, 368.6], [-328.1, 318.5], [-343.8, 309.3], [-350.8, 309], [-357.6, 310.9], [-363.5, 315.1]];
const FLR = 0.45, HEAD = 3.75, G1 = 5.5, MID = 9.25, CAP = 12.9, COR = 14.9, ATT = 17.0, PAR = 17.8, CROWN = 19.2;
const CD = -0.7, WALL = -1.6, LOG = -3.4, REC = -1.3, AD = -0.5;

const xz = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
const mix = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Catmull-Rom through the curve, extended by the straight runs either side.
function curve(): Vec2[] {
  const q = [mix(P[3], P[2], 0.4), P[3], P[4], P[5], P[6], mix(P[6], P[0], 0.16)], o: Vec2[] = [];
  for (let i = 1; i < 4; i++) for (let j = 0; j < 12; j++) {
    const t = j / 12, c = (k: 0 | 1) => 0.5 * (2 * q[i][k] + (q[i + 1][k] - q[i - 1][k]) * t + (2 * q[i - 1][k] - 5 * q[i][k] + 4 * q[i + 1][k] - q[i + 2][k]) * t * t + (3 * q[i][k] - q[i - 1][k] - 3 * q[i + 1][k] + q[i + 2][k]) * t * t * t);
    o.push([c(0), c(1)]);
  }
  return [...o, P[6]];
}
const CURVE = curve();
const PATH: Vec2[] = [P[2], ...CURVE, P[0]];
const ACC = PATH.reduce<number[]>((a, p, i) => (a.push(i ? a[i - 1] + dist(PATH[i - 1], p) : 0), a), []);
const LEN = ACC[ACC.length - 1];
function along(s: number): Vec2 {
  let i = 1; while (i < ACC.length - 1 && ACC[i] < s) i++;
  return mix(PATH[i - 1], PATH[i], (s - ACC[i - 1]) / (ACC[i] - ACC[i - 1]));
}
const RING = orient([...PATH, P[1]]);

type Kind = 'pav' | 'log' | 'col';
interface Bay { f: HeroFrame; kind: Kind; i: number; arch: boolean; prev?: Kind; next?: Kind }
function layout(): Bay[] {
  const pav = 7.0, lb = 5.9, south = LEN - 2 * pav - 3 * lb, n = Math.round((south - pav) / 5.9), cb = (south - pav) / n;
  const seq: [Kind, number][] = [['pav', pav]];
  for (let i = 0; i < n; i++) seq.push(['col', cb]);
  seq.push(['pav', pav], ['log', lb], ['log', lb], ['log', lb], ['pav', pav]);
  let s = 0;
  return seq.map(([kind, w], i) => {
    const f = frameOn(along(s), along(s + w)); s += w;
    return { f, kind, i, arch: kind === 'pav' || i === 3, prev: seq[i - 1]?.[0], next: seq[i + 1]?.[0] };
  });
}

function build(c: HeroCtx, L: Look) {
  const k = new Kit(c, undefined, 1927), R = new Rng(35);
  const lit = (g: number, o: Partial<HeroSurface> = {}): Partial<HeroSurface> => (g > 0.005 ? { glow: +g.toFixed(3), glowColor: L.light, ...o } : {});
  const stone = (tile: string | undefined, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'limestone', tint: L.stone, ...(tile ? { sculpt: tile } : {}), rough: 0.82, detail: 0.4, wear: 0.12, age: 0.3, bounce: 0.35, weather: 0.4, ...lit(L.fill), ...o });
  const M = {
    rustic: stone('rustic', lit(L.fill + L.base)), ashlar: stone('ashlar'), trim: stone('smooth', lit(L.fill + L.base)),
    col: stone('smooth', lit(L.up * 0.6, { wash: [k.g + G1, 7] })),
    shaft: stone('shaft', { glow: L.up, glowColor: L.light }),
    pier: stone('pier', { glow: L.up * 0.7, glowColor: L.light }),
    cap: stone('smooth', lit(L.fill + L.up * 0.2)),
    ent: stone('smooth', lit(L.fill + L.up * 0.12)),
    attic: stone('smooth', lit(L.fill + L.up * 0.25, { wash: [k.g + COR, 3.5] })),
    soffit: stone('smooth', { bounce: 0.6, ...lit(L.fill + L.up * 0.3) }),
    back: stone('ashlar', { tint: shadeHex(L.stone, 0.93), ...lit(L.fill + L.up * 0.12) }),
    rec: { mat: 'limestone', tint: shadeHex(L.stone, 0.8), sculpt: 'rustic', rough: 0.85, detail: 0.3, glow: +(0.015 + L.shop * 0.06).toFixed(3), glowColor: '#ffc080' } as HeroSurface,
    plinth: { mat: 'granite', tint: '#8c8a86', rough: 0.7, wear: 0.2 } as HeroSurface,
    step: { mat: 'granite', tint: '#7c7a76', rough: 0.6 } as HeroSurface,
    loggia: { mat: 'plaster', tint: '#bdb5a8', sculpt: 'loggia', rough: 0.85, glow: L.loggia, glowColor: '#ffc080', bounce: 0.3, ao: 0.85 } as HeroSurface,
    logSide: { mat: 'plaster', tint: '#aaa296', rough: 0.85, bounce: 0.3, ao: 0.85, ...lit(L.loggia * 0.4) } as HeroSurface,
    iron: { mat: 'paint', tint: '#232325', rough: 0.5, metal: 0.3, detail: 0.1 } as HeroSurface,
    gold: { mat: 'bronze', tint: '#c8a050', rough: 0.35, metal: 0.8, glow: 0.15, glowColor: '#ffc060' } as HeroSurface,
    stripes: { mat: 'fabric', tint: '#77746e', sculpt: 'stripes', rough: 0.9, ...lit(0.08 + L.loggia * 0.3) } as HeroSurface,
    fret: stone('fret', lit(L.fill + L.up * 0.15)),
    lamp: { mat: 'emissive', tint: '#e8dcc4', glow: 1.6, glowColor: '#ffc080' } as HeroSurface,
    roof: { mat: 'roof', tint: '#8a8884', wear: 0.4 } as HeroSurface,
    leaf: { mat: 'foliage', tint: '#4c5a40', rough: 0.9 } as HeroSurface,
  };

  const room = (share = L.share): HeroWindow => ({ room: 'hotel', tint: '#3c4044', lit: R.chance(share) ? +(L.win * R.range(0.6, 1.1)).toFixed(2) : 0, kelvin: 2900, blind: +R.range(0.15, 0.6).toFixed(2), depth: 4, reflect: 0.35, bars: [3, 3], frameColor: '#1c1c1e', grade: { gain: 0.8, bar: 0.11 } });
  const shop = (): HeroWindow => ({ room: R.chance(0.5) ? 'restaurant' : 'lobby', tint: '#3a3632', lit: +(L.shop * R.range(0.7, 1.05)).toFixed(2), kelvin: 2800, depth: 7, reflect: 0.25, bars: [5, 2], frameColor: '#1c1c1e', grade: { gain: 0.8, bar: 0.12 } });

  /** Window in a reveal. */
  const win = (f: HeroFrame, o: Hole, d: number, w: HeroWindow, m: HeroSurface = M.trim, depth = 0.3) => {
    if (k.far) { k.pane(f, ...o, d + 0.05, w); return; }
    k.use(m); k.reveal(f, ...o, d - depth, d); k.pane(f, ...o, d - depth, w);
  };
  const wall = (f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[], m: HeroSurface) => { k.use(m); k.wall(f, s0, h0, s1, h1, d, k.far ? [] : holes); };

  /** Continuous moulding along the street front. */
  const sweep = (prof: [number, number][], step = 1) => {
    const pts = PATH.filter((_, i) => i % step === 0 || i === PATH.length - 1 || i === 1);
    const N = pts.map((_, i): Vec2 => {
      const a = frameOn(pts[Math.max(0, i - 1)], pts[Math.max(1, i)]), b = frameOn(pts[Math.min(i, pts.length - 2)], pts[Math.min(i + 1, pts.length - 1)]);
      const x = a.n[0] + b.n[0], z = a.n[1] + b.n[1], l = Math.hypot(x, z); return [x / l, z / l];
    });
    for (let j = 0; j + 1 < prof.length; j++) {
      const [da, ha] = prof[j], [db, hb] = prof[j + 1], l = Math.hypot(db - da, hb - ha) || 1, od = (hb - ha) / l, oh = -(db - da) / l;
      const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = []; let u = 0;
      pts.forEach((p, i) => {
        if (i) u += dist(pts[i - 1], p);
        const n = N[i];
        pos.push([p[0] + n[0] * da, k.g + ha, p[1] + n[1] * da], [p[0] + n[0] * db, k.g + hb, p[1] + n[1] * db]);
        nn.push([n[0] * od, oh, n[1] * od], [n[0] * od, oh, n[1] * od]); uv.push([u, ha], [u, ha + l]);
        if (i) { const q = i * 2; idx.push(q - 2, q, q + 1, q - 2, q + 1, q - 1); }
      });
      k.m.raw(pos, nn, uv, idx);
    }
  };

  /** Raised convex outline, counter-clockwise seen from outside. */
  const slab = (f: HeroFrame, q: [number, number][], d: number) => {
    k.m.poly(q.map(([s, h]) => k.p(f, s, h, d)));
    if (k.near) q.forEach((p, i) => { const r = q[(i + 1) % q.length]; k.quad(k.p(f, ...p, 0), k.p(f, ...r, 0), k.p(f, ...r, d), k.p(f, ...p, d)); });
  };

  const column = (f: HeroFrame, s: number) => {
    const r = 0.5, [x, , z] = k.p(f, s, 0, CD);
    if (k.far) { k.use(M.col); k.rect(f, s - r, G1, s + r, CAP, CD + r); return; }
    k.use(M.col);
    if (!k.near) { k.cyl(x, z, r, G1, CAP, 8, 0.43, false); return; }
    k.box(f, s - 0.64, G1, CD - 0.64, s + 0.64, G1 + 0.2, CD + 0.64, 31);
    k.cyl(x, z, 0.6, G1 + 0.2, G1 + 0.36, 16, 0.58, false); k.cyl(x, z, 0.58, G1 + 0.36, G1 + 0.5, 16, r, false);
    // shaft, u = 0.5 toward the street
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], S = 16, V = 8, h0 = G1 + 0.5, h1 = CAP - 0.6;
    for (let j = 0; j <= V; j++) for (let i = 0; i <= S; i++) {
      const t = j / V, a = (i / S - 0.5) * Math.PI * 2, rr = r - 0.07 * t * t;
      const n: Vec3 = [f.n[0] * Math.cos(a) + f.t[0] * Math.sin(a), 0, f.n[1] * Math.cos(a) + f.t[1] * Math.sin(a)];
      pos.push([x + n[0] * rr, k.g + h0 + (h1 - h0) * t, z + n[2] * rr]); nn.push(n); uv.push([i / S, t]);
      if (i < S && j < V) { const q = j * (S + 1) + i; idx.push(q, q + 1, q + S + 2, q, q + S + 2, q + S + 1); }
    }
    k.use(M.shaft); k.m.raw(pos, nn, uv, idx);
    // Ionic capital
    k.use(M.cap); k.cyl(x, z, 0.43, h1, h1 + 0.3, 16, 0.56, false);
    k.box(f, s - 0.68, CAP - 0.16, CD - 0.6, s + 0.68, CAP, CD + 0.6, 47);
    k.box(f, s - 0.5, CAP - 0.36, CD - 0.45, s + 0.5, CAP - 0.16, CD + 0.45, 35);
    for (const e of [-1, 1]) {
      const q = s + e * 0.46;
      k.use(M.cap); k.stick(f, [q, CAP - 0.36, CD - 0.45], [q, CAP - 0.36, CD + 0.5], 0.2, 10);
      k.use(stone('volute', lit(L.fill + L.up * 0.25)));
      const cp: Vec3[] = [k.p(f, q, CAP - 0.36, CD + 0.5)], cu: Vec2[] = [[0.5, 0.5]], ci: number[] = [];
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 2; cp.push(k.p(f, q + Math.cos(a) * 0.2, CAP - 0.36 + Math.sin(a) * 0.2, CD + 0.5)); cu.push([0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5]); if (i) ci.push(0, i, i + 1); }
      k.m.raw(cp, cp.map((): Vec3 => [f.n[0], 0, f.n[1]]), cu, ci);
    }
    k.use(M.lamp); for (const e of [-1, 1]) k.box(f, s + e * 0.5 - 0.07, G1 + 0.2, CD + 0.5, s + e * 0.5 + 0.07, G1 + 0.32, CD + 0.62, 29);
  };

  const topiary = (f: HeroFrame, s: number) => {
    if (!k.near) return;
    const m = k.mod('topiary', (q) => {
      q.use(M.iron); q.post(LOCAL, 0, 0, 0.24, 0, 0.55, 8, 0.32); q.post(LOCAL, 0, 0, 0.03, 0.5, 2, 4);
      q.use(M.leaf);
      for (const [y, r] of [[0.95, 0.3], [1.5, 0.26], [2.0, 0.24]]) { q.post(LOCAL, 0, 0, r * 0.4, y - r * 0.8, y, 8, r, false); q.post(LOCAL, 0, 0, r, y, y + r * 0.8, 8, r * 0.3); }
    });
    k.put(m, f, s, FLR, -0.95);
  };

  const ground = (b: Bay) => {
    const f = b.f, w = f.len, c = w / 2, hw = b.arch ? 1.75 : Math.min(1.8, w / 2 - 1.05), a = c - hw, e = c + hw, top = HEAD + 1.15, sp = 2.35, crown = b.arch ? sp + hw : HEAD;
    const g = shop();
    if (k.far) { k.use(M.rustic); k.rect(f, 0, -0.5, w, G1); k.pane(f, a, FLR, e, crown, 0.05, g); return; }
    // piers
    k.use(M.plinth); k.box(f, -0.05, -0.6, -0.3, a, 0.8, 0.08, 29); k.box(f, e, -0.6, -0.3, w + 0.05, 0.8, 0.08, 29);
    const cut = !b.arch && k.near ? 2.5 - hw : 0;
    k.use(M.rustic); k.rect(f, -0.05, 0.8, a, HEAD); k.rect(f, e, 0.8, w + 0.05, HEAD); k.rect(f, -0.05, HEAD, a - cut, top); k.rect(f, e + cut, HEAD, w + 0.05, top);
    if (b.arch) {
      const N = k.near ? 12 : 6, arc: [number, number][] = [];
      for (let i = 0; i <= N; i++) { const t = Math.PI * (1 - i / N); arc.push([c + Math.cos(t) * hw, sp + Math.sin(t) * hw]); }
      k.fill(f, [[a, top], ...arc, [e, top]], 0);
      k.use(M.rec);
      const edge: [number, number][] = [[a, 0], ...arc, [e, 0]];
      for (let i = 0; i + 1 < edge.length; i++) { const [p, q] = [edge[i], edge[i + 1]]; k.quad(k.p(f, p[0], p[1], 0), k.p(f, p[0], p[1], REC), k.p(f, q[0], q[1], REC), k.p(f, q[0], q[1], 0)); }
      if (k.near) {
        k.use(M.trim);
        for (let i = 0; i < 11; i++) {
          if (i === 5) continue;
          const t0 = (Math.PI * i) / 11 + 0.012, t1 = (Math.PI * (i + 1)) / 11 - 0.012, o = (t: number, r: number): [number, number] => [c + Math.cos(t) * r, Math.min(top, sp + Math.sin(t) * r)];
          slab(f, [o(t0, hw), o(t0, hw + 0.7), o(t1, hw + 0.7), o(t1, hw)], 0.05);
        }
      }
    } else {
      k.use(M.rustic);
      if (k.near) { k.use(stone('fan', lit(L.fill + L.base))); k.rect(f, c - 2.5, HEAD, c + 2.5, top); } else k.rect(f, a, HEAD, e, top);
      k.use(M.rec); k.reveal(f, a, 0, e, HEAD, REC, 0);
    }
    k.use(M.trim); slab(f, [[c - 0.24, crown - 0.15], [c + 0.24, crown - 0.15], [c + 0.4, top], [c - 0.4, top]], 0.18);
    k.pane(f, a, FLR, e, crown, REC, g);
    k.use(M.step);
    if (k.near) for (let i = 0; i < 3; i++) k.box(f, a, -0.5, REC, e, 0.15 * (i + 1), -0.02 - i * 0.28, 17);
    else k.box(f, a, -0.5, REC, e, FLR, -0.3, 17);
    if (k.near) {
      k.use(M.lamp); k.box(f, c - 0.2, crown - 0.3, -0.8, c + 0.2, crown - 0.15, -0.4, 47);
      k.light(k.p(f, c, crown - 0.6, -0.6), '#ffc080', 1.0 * L.shop + 0.3, 4.5);
      if (!b.arch || b.kind === 'col') { topiary(f, a + 0.4); topiary(f, e - 0.4); }
      // wall lantern on the pier
      const lx = b.kind === 'pav' ? a - 0.75 : 0;
      k.use(M.iron); k.box(f, lx - 0.1, 2.7, 0, lx + 0.1, 3.15, 0.16, 61);
      k.use(M.lamp); k.box(f, lx - 0.07, 2.78, 0.1, lx + 0.07, 3.07, 0.18, 13);
      k.light(k.p(f, lx, 2.9, 0.5), '#ffc080', 0.35, 2.5);
      if (b.kind === 'pav') { k.use({ ...M.gold, tint: '#8a7040', glow: 0 }); k.rect(f, e + 0.5, 1.3, e + 1.1, 1.9, 0.02); }
    }
  };

  const attic = (b: Bay) => {
    const f = b.f, w = f.len, c = w / 2, holes: Hole[] = [[c - 1.55, COR + 0.25, c - 0.45, ATT - 0.45], [c + 0.45, COR + 0.25, c + 1.55, ATT - 0.45]];
    wall(f, -0.1, COR, w + 0.1, ATT, AD, holes, M.attic);
    for (const o of holes) win(f, o, AD, { ...room(), bars: [2, 3] }, M.attic, 0.25);
    if (k.far) return;
    // pilaster over each pair of columns
    k.use(M.attic); k.box(f, -0.95, COR, AD, 0.95, PAR + 0.15, AD + 0.25, 61);
    if (k.near) { k.use(stone('panel', lit(L.fill + L.up * 0.2, { wash: [k.g + COR, 3.5] }))); k.rect(f, -0.8, COR + 0.1, 0.8, ATT - 0.1, AD + 0.27); }
  };

  const colonnade = (b: Bay) => {
    const f = b.f, w = f.len, c = w / 2, holes: Hole[] = [[c - 1.35, G1 + 0.45, c + 1.35, G1 + 3.0], [c - 1.35, MID + 0.75, c + 1.35, CAP - 0.3]];
    wall(f, -0.3, G1, w + 0.3, CAP, WALL, holes, M.back);
    for (const o of holes) win(f, o, WALL, room(), M.back);
    if (k.near) {
      k.use(M.back);
      for (const o of holes) { k.box(f, o[0] - 0.15, o[1] - 0.14, WALL, o[2] + 0.15, o[1], WALL + 0.14, 61); k.box(f, o[0], o[1] - 0.5 > G1 ? o[1] - 0.6 : G1, WALL, o[2], o[1] - 0.14, WALL + 0.06, 13); }
      k.box(f, c - 1.5, MID - 0.35, WALL, c + 1.5, MID - 0.2, WALL + 0.16, 61);
    }
  };

  const loggia = (b: Bay) => {
    const f = b.f, w = f.len, c = w / 2;
    for (const [y0, y1] of [[G1, MID - 0.4], [MID, CAP]]) {
      const holes: Hole[] = [[c - 1.9, y0 + 0.9, c - 0.7, y0 + 2.4], [c + 0.3, y0, c + 1.7, y0 + 2.7]];
      if (k.near) {
        k.use(M.loggia); k.mapped([0, 0, 1, 1], [0, y0, w, y1], () => k.wall(f, 0, y0, w, y1, LOG, holes));
      } else wall(f, 0, y0, w, y1, LOG, holes, M.logSide);
      for (const o of holes) win(f, o, LOG, { ...room(0.85), bars: [2, 4] }, M.logSide, 0.2);
      k.use(M.logSide); k.floor(f, 0, LOG, w, -0.9, y1, true); k.floor(f, 0, LOG, w, -0.9, y0);
      if (k.far) continue;
      k.use(M.stripes); k.rect(f, 0.9, y1 - 0.9, w - 0.9, y1, -1.15);
      if (k.near) {
        k.use(M.iron); k.box(f, c - 0.01, y1 - 0.9, -2.3, c + 0.01, y1, -2.28, 5);
        k.use(M.lamp); k.box(f, c - 0.14, y1 - 1.35, -2.43, c + 0.14, y1 - 0.95, -2.15, 47);
        k.light(k.p(f, c, y1 - 1.6, -2.3), '#ffc080', 0.2 + L.loggia * 2, 4.5);
        k.use({ mat: 'fabric', tint: '#6a5e54', rough: 0.9 }); k.box(f, c - 1.6, y0, -2.8, c - 0.8, y0 + 0.8, -2.0, 31);
      }
    }
    // bowed balcony
    const N = k.near ? 8 : 2, bow = (i: number): [number, number] => { const t = i / N; return [0.8 + (w - 1.6) * t, -1.1 + 0.45 * Math.sin(Math.PI * t)]; };
    for (let i = 0; i < N; i++) {
      const [p, q] = [bow(i), bow(i + 1)];
      k.use(M.ent); k.quad(k.p(f, p[0], MID - 0.4, p[1]), k.p(f, q[0], MID - 0.4, q[1]), k.p(f, q[0], MID + 0.1, q[1]), k.p(f, p[0], MID + 0.1, p[1]));
      k.quad(k.p(f, p[0], MID + 0.1, p[1]), k.p(f, q[0], MID + 0.1, q[1]), k.p(f, q[0], MID + 0.1, LOG), k.p(f, p[0], MID + 0.1, LOG));
      k.quad(k.p(f, p[0], MID - 0.4, LOG), k.p(f, q[0], MID - 0.4, LOG), k.p(f, q[0], MID - 0.4, q[1]), k.p(f, p[0], MID - 0.4, p[1]));
      if (k.far) continue;
      k.use(M.iron); k.stick(f, [p[0], MID + 1.05, p[1] - 0.08], [q[0], MID + 1.05, q[1] - 0.08], 0.04, 4);
      if (k.near) for (let j = 0; j < 3; j++) { const t = j / 3, s = p[0] + (q[0] - p[0]) * t, d = p[1] + (q[1] - p[1]) * t - 0.08; k.box(f, s - 0.02, MID + 0.1, d - 0.02, s + 0.02, MID + 1.05, d + 0.02, 5); }
    }
    k.use(M.ent); k.box(f, 0, MID - 0.4, LOG, 0.8, MID + 0.1, -1.1, 49); k.box(f, w - 0.8, MID - 0.4, LOG, w, MID + 0.1, -1.1, 49);
    if (k.near) {
      k.use(M.gold);
      for (let i = 0; i < 12; i++) { const t0 = (i / 12) * Math.PI * 2, t1 = ((i + 1) / 12) * Math.PI * 2; k.stick(f, [c + Math.cos(t0) * 0.3, MID + 0.58 + Math.sin(t0) * 0.3, -0.68], [c + Math.cos(t1) * 0.3, MID + 0.58 + Math.sin(t1) * 0.3, -0.68], 0.04, 4); }
    }
    k.use(M.logSide);
    if (b.prev !== 'log') k.side(f, 0, LOG, 0, G1, CAP, 1);
    if (b.next !== 'log') k.side(f, w, LOG, 0, G1, CAP, -1);
  };

  const pavilion = (b: Bay) => {
    const f = b.f, w = f.len, c = w / 2, pw = 1.75, D = 0.1;
    const holes: Hole[] = [[c - 1.3, G1, c + 1.3, G1 + 3.1], [c - 1.3, MID + 0.6, c + 1.3, CAP - 0.45]];
    for (const [s0, s1] of [[0, pw], [w - pw, w]]) {
      k.use(M.ashlar); k.box(f, s0, G1, -2, s1, CAP, D, 12);
      k.use(k.near ? M.pier : M.ashlar); k.rect(f, s0, G1, s1, CAP, D);
    }
    wall(f, pw, G1, w - pw, CAP, -0.3, holes, M.back);
    for (const o of holes) win(f, o, -0.3, room(0.8), M.back);
    if (k.near) { k.use(M.back); k.box(f, c - 1.5, MID + 0.45, -0.3, c + 1.5, MID + 0.6, -0.15, 61); k.box(f, c - 1.5, MID - 0.3, -0.3, c + 1.5, MID - 0.15, -0.12, 61); }
    // broken-forward entablature
    k.use(M.ent); k.box(f, 0, CAP, -2, w, COR, 0.3, 45);
    if (!k.far) { k.mould(f, -0.1, w + 0.1, [[0.3, COR - 0.75], [0.6, COR - 0.6], [1.1, COR - 0.45], [1.1, COR], [-1, COR]], b.prev ? 0.6 : 0, b.next ? 0.6 : 0); k.box(f, -0.1, G1 - 0.6, -1, w + 0.1, G1, 0.48, 61); }
    if (k.near) for (let s = 0.1; s < w; s += 0.5) k.box(f, s, COR - 0.75, 0.3, s + 0.2, COR - 0.5, 0.9, 45);
    // attic with a lunette
    const r = 1.0, arc: [number, number][] = [];
    for (let i = 0; i <= 8; i++) { const t = Math.PI * (1 - i / 8); arc.push([c + Math.cos(t) * r, COR + 0.2 + Math.sin(t) * r]); }
    k.use(M.attic); k.box(f, 0.2, COR, -2.5, w - 0.2, PAR, 0, 28);
    k.fill(f, [[0.2, COR], [c - r, COR], ...arc, [c + r, COR], [w - 0.2, COR], [w - 0.2, PAR], [0.2, PAR]], 0);
    k.use(M.rec); k.rect(f, c - r, COR, c + r, COR + 1.3, -0.3);
    for (let i = 0; i < 8; i++) k.quad(k.p(f, ...arc[i], 0), k.p(f, ...arc[i], -0.3), k.p(f, ...arc[i + 1], -0.3), k.p(f, ...arc[i + 1], 0));
    k.pane(f, c - r, COR, c + r, COR + 1.25, -0.25, { ...room(0.8), bars: [4, 2] });
    k.use(M.attic);
    for (const s0 of [0.2, w - 1.8]) { k.box(f, s0, COR, -1.2, s0 + 1.6, CROWN - 0.5, 0.2, 61); if (!k.far) k.box(f, s0 - 0.1, CROWN - 0.7, -1.3, s0 + 1.7, CROWN - 0.45, 0.32, 63); }
    k.box(f, c - 1.1, PAR, -1, c + 1.1, CROWN, 0.1, 61);
    if (!k.far) {
      k.box(f, c - 1.25, CROWN, -1.1, c + 1.25, CROWN + 0.25, 0.25, 63);
      k.use(stone('roundel', lit(L.fill + L.up * 0.15))); k.rect(f, c - 0.7, PAR, c + 0.7, PAR + 1.4, 0.12);
    }
    if (k.near) { k.use({ mat: 'paint', tint: '#d8d8d4', rough: 0.5 }); k.post(f, c, -0.5, 0.07, CROWN, CROWN + 5, 6, 0.04); }
  };

  const bays = layout();
  for (const b of bays) {
    const f = b.f;
    ground(b);
    if (b.kind === 'pav') { pavilion(b); continue; }
    if (b.kind === 'log') loggia(b); else colonnade(b);
    attic(b);
    column(f, b.prev === 'pav' ? 0.75 : 0.8); column(f, f.len - (b.next === 'pav' ? 0.75 : 0.8));
    if (k.near && b.i % 2 === 0) {
      // hanging banner, seen edge-on from the street
      const g = frameOn(xz(f, 0, 1.15), xz(f, 0, 0.45)), h = frameOn(xz(f, -0.02, 0.45), xz(f, -0.02, 1.15));
      k.use({ mat: 'fabric', tint: '#1e1e20', sculpt: 'banner' }); k.rect(g, 0, 3.6, 0.7, 5.35); k.rect(h, 0, 3.6, 0.7, 5.35);
      k.use(M.iron); k.box(f, -0.03, 5.35, 0.3, 0.03, 5.4, 1.2, 63);
    }
    if (k.near && b.i % 3 === 1) k.spill(k.p(f, f.len / 2, 3.5, 1.2), '#ffc080', 1.0, 8);
  }

  const st = k.near ? 1 : k.far ? 6 : 3;
  k.use(M.trim); sweep([[-0.1, G1 - 0.62], [0.2, G1 - 0.5], [0.35, G1 - 0.35], [0.35, G1], [-1.8, G1]], st);
  k.use(M.soffit); sweep([[-1.8, CAP], [0, CAP]], st);
  k.use(M.ent);
  if (k.far) sweep([[0, CAP], [0, COR - 0.6], [0.8, COR - 0.5], [0.8, COR], [AD, COR]], st);
  else sweep([[0, CAP], [0, CAP + 0.5], [0.1, CAP + 0.55], [0.1, CAP + 0.7], [0.04, CAP + 0.75], [0.04, COR - 0.8], [0.3, COR - 0.65], [0.85, COR - 0.45], [0.85, COR], [AD - 0.1, COR]], st);
  if (k.near) for (let s = 0.3; s < LEN - 0.2; s += 0.5) { const f = frameOn(along(s), along(s + 0.2)); k.box(f, 0, COR - 0.75, 0, 0.2, COR - 0.5, 0.65, 45); }
  // parapet
  k.use(M.fret); sweep([[AD + 0.05, ATT], [AD + 0.05, PAR]], st);
  k.use(M.attic); sweep([[AD - 0.3, PAR], [AD - 0.3, ATT - 0.6]], st);
  if (!k.far) sweep([[AD - 0.3, PAR], [AD + 0.15, PAR], [AD + 0.15, PAR + 0.15], [AD - 0.35, PAR + 0.15]], st);
  sweep([[AD, ATT - 0.25], [AD + 0.15, ATT - 0.2], [AD + 0.15, ATT]], st);

  // core and roof
  const core = inset(RING, 4);
  k.use(M.roof); k.cap(inset(RING, 0.7), ATT - 0.4);
  k.use({ mat: 'paint', tint: '#55524e', rough: 0.9 }); k.prism(core, 0, G1, false);
  // rear wing on Boon Tat Link, a plain modern block rising above the old front
  const B = frameOn(P[1], P[2]), E = frameOn(P[0], P[1]), TOPW = 21.5, WD = 9;
  const rear: HeroSurface = { mat: 'plaster', tint: '#a9b0ae', rough: 0.85, wear: 0.25, age: 0.3 };
  const wing = [xz(B, 0, 0), xz(B, B.len - 0.5, 0), xz(B, B.len - 0.5, -WD), xz(B, 0, -WD)];
  k.use(rear); k.prism(wing, -0.5, TOPW, false); k.use(M.roof); k.cap(wing, TOPW);
  for (let y = 5.6; y < TOPW - 3; y += 3.4) {
    k.pane(B, 1, y, B.len - 1, y + 3.4, 0.04, { room: 'hotel', tint: '#4a5458', lit: L.win * 0.7, kelvin: 3000, cell: [4.2, 3.4], litShare: 0.5, frame: [0.3, 0.3], frameColor: '#a9b0ae', bars: [3, 1] });
  }
  k.pane(B, 1, 0.3, B.len - 1, 4, 0.04, { room: 'shop', lit: 0.3, kelvin: 3200, cell: [6, 3.7], litShare: 0.5, frame: [0.4, 0.1], frameColor: '#8a8c8a' });
  k.use(M.ashlar); k.rect(E, 0, -0.5, E.len - WD, ATT - 0.4);
  k.use(M.ashlar); k.rect(B, B.len - 3, -0.5, B.len, PAR, 0.05);
  // close the ends of the swept mouldings
  for (const [f, s, dir] of [[bays[0].f, 0, -1], [bays[bays.length - 1].f, bays[bays.length - 1].f.len, 1]] as [HeroFrame, number, number][]) { k.use(M.ent); k.side(f, s, -2, 0.3, CAP, COR, dir); }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'the-ogilvy-centre',
  replaces: ['w47345019'],
  sculpt: 'r1/sculpt.json',
  finish: { probes: [], combine: true, glass: { gain: 1.0, distort: 0.4, grime: 0.2, blinds: 0, see: 0.9, falloff: 0.6 }, weather: 0.5 },
  shadowInset: 0.12,
  relief: false,
  build: (c) => build(c, LOOK),
})];
