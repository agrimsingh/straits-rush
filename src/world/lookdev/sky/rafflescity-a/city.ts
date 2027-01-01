// Raffles City (I. M. Pei, 1986): the cylindrical Swissôtel with its T-shaped coffers, the banded office tower,
// the two Fairmont towers and the podium that joins them.
import { inset, shadeHex, simplify } from '../../../buildings/core/geom';
import type { Building } from '../../../buildings/core/types';
import { edges, hash, kelvin, orient } from './kit';
import type { HeroFrame, HeroWindow, Hex, Kit, Surf, Vec2, Vec3 } from './kit';
import type { Look } from './look';

const A = (-10 * Math.PI) / 180, CU = Math.cos(A), SU = Math.sin(A);
/** Local plan: u east, v south, turned to the grid the towers share. */
const plan = (cx: number, cz: number) => (u: number, v: number): Vec2 => [cx + u * CU - v * SU, cz + u * SU + v * CU];

/** Whether a face is seen from the race routes, which lie south, east and west of the site. */
const seen = (f: HeroFrame) => f.n[1] > -0.55;

interface Bay { f: HeroFrame; kind: 'bay' | 'solid' }

/** Outline of a drum with one squared corner. `su`, `sv` pick the quadrant of the corner. */
function drum(P: (u: number, v: number) => Vec2, R: number, E: number, su: number, sv: number, flat: number, arc: number, pier: number) {
  // Built for the north-east corner (u > 0, v < 0) and mirrored.
  const pts: Vec2[] = [], kinds: Bay['kind'][] = [];
  const put = (u: number, v: number, k: Bay['kind']) => { pts.push(P(u * su, v * -sv)); kinds.push(k); };
  const c = Math.sqrt(R * R - E * E), ch = 1.2;
  // east face, from south to north
  put(E, c, 'solid');
  for (let i = 0; i < flat; i++) put(E, c - pier + ((-E + ch + pier * 0.6 - (c - pier)) * i) / flat, 'bay');
  put(E, -E + ch + pier * 0.6, 'solid');
  put(E, -E + ch, 'solid');
  put(E - ch, -E, 'solid');
  for (let i = 0; i < flat; i++) put(E - ch - pier * 0.6 + ((-c + pier - (E - ch - pier * 0.6)) * i) / flat, -E, 'bay');
  put(-c + pier, -E, 'solid');
  // arc from the west end of the north face round the south
  const a0 = Math.atan2(-E, -c), a1 = Math.atan2(c, E) - Math.PI * 2;
  for (let i = 0; i < arc; i++) { const a = a0 + ((a1 - a0) * i) / arc; put(R * Math.cos(a), R * Math.sin(a), 'bay'); }
  if (su * -sv < 0) {
    pts.reverse(); kinds.reverse(); kinds.push(kinds.shift()!);
  }
  const E2 = edges(pts);
  return { ring: pts, bays: E2.map((f, i): Bay => ({ f, kind: kinds[i] })) };
}

function square(P: (u: number, v: number) => Vec2, h: number, ch: number, n: number) {
  const pts: Vec2[] = [], kinds: Bay['kind'][] = [];
  const side = (k: number, s: number, d: number): Vec2 => { const q: Vec2[] = [[s, d], [d, -s], [-s, -d], [-d, s]]; return P(...q[k]); };
  for (let k = 0; k < 4; k++) {
    const L = h - ch;
    for (let i = 0; i < n; i++) { pts.push(side(k, -L + (2 * L * i) / n, h)); kinds.push('bay'); }
    pts.push(side(k, L, h)); kinds.push('solid');
  }
  return { ring: pts, bays: edges(pts).map((f, i): Bay => ({ f, kind: kinds[i] })) };
}

interface Mats {
  clad: Surf; cladLow: Surf; spandrel: Surf; inner: Surf; soffit: Surf; jamb: Surf; sill: Surf; dark: Surf; roof: Surf; mull: Surf; seam: Surf; lamps: Surf[];
}

function mats(L: Look, k = 1, far = false): Mats {
  const al = (tint: Hex, o: Partial<Surf> = {}): Surf => ({ mat: 'aluminium', tint, metal: L.metal, rough: L.rough, detail: 0.35, wear: 0.08, ...o });
  const g = (x: number, c = L.body) => ({ glow: +(x * k).toFixed(3), glowColor: c });
  return {
    clad: al(L.clad, g(far ? L.farBody : L.bodyK)),
    lamps: [0, 0.3, 0.62, 1].map((t) => L.dim + (1.3 - L.dim) * t).map((q, j): Surf => ({ mat: 'emissive', tint: '#4a4c4c', glow: +(L.room * q).toFixed(3), glowColor: j === 3 ? L.lampHi : j === 0 ? L.lampLo : L.lamp })),
    cladLow: al(L.clad, { ...g(L.bodyK), painted: [L.body, 0.08 * k, 0] }),
    spandrel: al(L.clad, g(L.bodyK * L.spandrel)),
    inner: al(L.inner, { ...g(L.coffer * 0.15, L.amber), occ: 0.6 }),
    soffit: al(L.inner, { ...g(L.coffer, L.amber), occ: 0.45 }),
    jamb: al(L.inner, { ...g(L.coffer * L.jamb, L.amber), occ: 0.55 }),
    sill: al(L.inner, { ...g(L.coffer * 0.2, L.amber), occ: 0.8 }),
    dark: { mat: 'louvre', tint: '#2a2c2e', metal: 0.2, rough: 0.6, occ: 0.6 },
    roof: { mat: 'roof', tint: '#8d8c88', wear: 0.4 },
    mull: { mat: 'paint', tint: '#b8babb', metal: 0.3, rough: 0.4, detail: 0, ...g(L.bodyK) },
    seam: { mat: 'paint', tint: '#6d6f70', rough: 0.6, detail: 0 },
  };
}

/** Brightness step of a lit room, or -1 when dark. */
function room(i: number, n: number, salt: number, share: number, clump: number) {
  const zone = hash(Math.floor(i / 3), Math.floor(n / 5), salt + 7) - 0.5;
  return hash(i, n, salt) < share * (1 + clump * zone) ? Math.floor(hash(i, n, salt + 1) * 4) : -1;
}

const farRows = (L: Look, nf: number) => Math.max(1, Math.round(nf / L.farPitch));

/** Light of each distant cell [bay][row], 0 when dark. Exactly `share` of the cells are lit, and fewer of them touch another. */
function farRooms(L: Look, bays: Bay[], nf: number, salt: number, share: number): number[][] {
  const out = bays.map(() => new Array<number>(nf).fill(0)), all: [number, number, number][] = [];
  bays.forEach((b, i) => {
    if (b.kind !== 'bay') return;
    for (let n = 0; n < nf; n++) all.push([hash(i, n, salt + 50) + L.farClump * (hash(Math.floor(i / 3), Math.floor(n / 5), salt + 57) - 0.5), i, n]);
  });
  const want = Math.round(share * all.length);
  all.sort((p, q) => p[0] - q[0]);
  const on = (i: number, n: number) => (out[i]?.[n] ?? 0) > 0;
  let got = 0;
  // A second pass fills in whatever the first held back.
  for (const apart of [L.farApart, 0]) for (const [, i, n] of all) {
    if (got >= want) return out;
    if (on(i, n)) continue;
    const near = +on(i, n - 1) + +on(i, n + 1) + +on(i - 1, n) + +on(i + 1, n);
    if (hash(i, n, salt + 52) < 1 - (1 - apart) ** near) continue;
    out[i][n] = [0.65, 0.95, 1.3][Math.floor(hash(i, n, salt + 51) * 3)]; got++;
  }
  return out;
}

/** A column of T-shaped coffers on one bay. */
function coffers(k: Kit, L: Look, M: Mats, f: HeroFrame, i: number, h0: number, nf: number, FH: number, salt: number, share = L.share, lit?: number[][]) {
  const W = f.len, top = h0 + nf * FH;
  const pier = W * 0.1, a = pier, b = W - pier, ow = b - a;
  const sp = FH * 0.27, bar = FH * 0.42, stem = ow * 0.2, D = L.depth;
  const detail = !k.far && seen(f);
  if (!detail) {
    // Filtered cells on a slightly coarser pitch, so the grid survives at a kilometre.
    const nc = farRows(L, nf), P = (top - h0) / nc;
    const w: HeroWindow = { room: 'hotel', tint: L.farGlass, lit: 0, kelvin: L.farK, litShare: 1, depth: 5, seed: salt + i, reflect: 0.15, frame: [L.farPier, L.farWall], frameColor: L.farClad, cell: [W, P] };
    // The shader scales each lit cell by 0.85 on average.
    const open = (1 - L.farPier) * (1 - L.farWall) * 0.85, level = (t: number) => +(t / open).toFixed(3);
    const rooms = lit?.[i];
    // Faces turned away from the routes on the nearer models.
    if (!rooms) { k.pane(f, 0, h0, W, top, 0, { ...w, lit: level(L.farFill + L.farRoom), litShare: +(L.farShare * (share / L.share || 1)).toFixed(3) }); return; }
    // Every row is a slice of the same grid, so the facade reads whole by day.
    const fill = kelvin(L.farFillK), lamp = kelvin(L.farK);
    for (let n = 0; n < nc;) {
      let e = n + 1; while (e < nc && rooms[e] === rooms[n]) e++;
      const a = L.farFill, b = rooms[n] * L.farRoom, t = a + b;
      const c = [0, 1, 2].map((q) => +((fill[q] * a + lamp[q] * b) / (t || 1)).toFixed(3)) as Vec3;
      k.litPane(f, 0, h0 + n * P, W, h0 + e * P, { ...w, lit: level(t), crop: [0, n / nc, 1, e / nc] }, c);
      n = e;
    }
    return;
  }
  const back: HeroWindow = { room: 'hotel', tint: L.glass, lit: 0, kelvin: L.kelvin, depth: 5, seed: salt + (i % 5), reflect: L.reflect, cell: [ow, FH] };
  if (!k.near) k.pane(f, a, h0, b, top, -D, back);
  // piers
  k.use(M.clad);
  k.wall(f, 0, h0, a, top, 0, 50); k.wall(f, b, h0, W, top, 0, 50);
  k.use(M.jamb);
  k.side(f, a, -D, 0, h0, top, 1); k.side(f, b, -D, 0, h0, top, -1);
  const drop = k.near ? 0.35 : L.drop;
  for (let n = 0; n < nf; n++) {
    const y = h0 + n * FH, y0 = y + sp, y1 = y + FH, ym = y1 - bar;
    // spandrel and the shoulders that narrow the opening into a T
    k.use(M.spandrel);
    k.poly(f, [[a, y], [b, y], [b, ym], [b - stem, ym], [b - stem, y0], [a + stem, y0], [a + stem, ym], [a, ym]]);
    // soffit, sloped so it reads from the street
    k.use(M.soffit);
    k.quad(k.p(f, a, y1 - drop, -D), k.p(f, b, y1 - drop, -D), k.p(f, b, y1, 0), k.p(f, a, y1, 0));
    const w = room(i, n, salt, share, L.clump);
    if (k.near) {
      k.use(M.sill); k.floor(f, a + stem, -D, b - stem, 0, y0);
      k.use(M.inner); k.side(f, a + stem, -D, 0, y0, ym, 1); k.side(f, b - stem, -D, 0, y0, ym, -1);
      k.pane(f, a, y0, b, y1 - drop, -D, { room: 'hotel', tint: L.glass, lit: 0, depth: 5, seed: 1 + Math.floor(hash(i, n, 5) * 6), reflect: L.reflect, blind: hash(i, n, 6) < 0.2 ? 0.6 : 0, bars: [4, 1], frameColor: '#4a4c4e' });
    }
    if (w >= 0) {
      const l = a + stem * (1 - L.lampW), r = b - stem * (1 - L.lampW), c = hash(i, n, salt + 3), cut = (r - l) * L.curtain * hash(i, n, salt + 4);
      k.use(M.lamps[w]); k.rect(f, c < 0.5 ? l + cut : l, y0, c < 0.5 ? r : r - cut, y1 - drop - 0.1, -D + 0.05);
    }
  }
}

function swissotel(k: Kit, L: Look) {
  const P = plan(46.5, -1140), R = 24, E = 21.8;
  const { ring, bays } = drum(P, R, E, 1, -1, 5, 16, 2.6);
  const M = mats(L, 1, k.far);
  const FH = 3.0, H0 = 11, NF = 65, TOP = H0 + NF * FH; // 206
  const COL = TOP + 6.4, GLA = COL + 8, CAP = 226;
  k.block(inset(ring, 2.5), 0, CAP);
  k.round = [46.5, -1140, R];
  const lit = k.far ? farRooms(L, bays, farRows(L, NF), 11, L.farShare) : undefined;

  bays.forEach(({ f, kind }, i) => {
    const W = f.len;
    // foot of the tower
    k.use(M.cladLow); k.rect(f, 0, -1, W, H0);
    if (kind === 'bay' && !k.far && seen(f)) {
      k.pane(f, W * 0.14, 6.5, W * 0.86, 10.2, 0.05, { room: 'lobby', lit: 0.8, kelvin: 2800, seed: i, bars: [4, 1], frameColor: '#55585a' });
      k.pane(f, W * 0.14, 0.3, W * 0.86, 4.8, 0.05, { room: 'lobby', lit: 0.9, kelvin: 2800, seed: i + 3, bars: [4, 1], frameColor: '#55585a' });
    }
    if (kind === 'bay') coffers(k, L, M, f, i, H0, NF, FH, 11, L.share, lit);
    else { k.use(M.clad); k.wall(f, 0, H0, W, TOP, 0, 40); }

    // collar with its vent slot
    k.use(M.clad); k.rect(f, 0, TOP, W, COL);
    if (kind === 'bay') {
      k.use(M.dark);
      if (seen(f) || f.n[1] > -0.9) k.rect(f, 0.3, COL - 2.3, W - 0.3, COL - 1.5, 0.06);
      else for (const y of [COL - 3.6, COL - 2]) k.rect(f, 0.6, y, W - 0.6, y + 0.8, 0.06);
    }
    // glazed crown
    const gw: HeroWindow = { room: 'meeting', tint: L.crownGlass, lit: +(L.crownLit * [0.7, 0.85, 1, 1.15][Math.floor(hash(i, 5, 1) * 4)]).toFixed(2), kelvin: L.kelvin, depth: 8, seed: 3, reflect: 0.85, bars: [Math.max(1, Math.round(W / 1.6)), 2], frameColor: '#a9acae' };
    const crown = (d: number) => {
      if (L.crownRow <= 0) { k.pane(f, 0, COL, W, GLA, d, gw); return; }
      // One thin row of lamps in otherwise dim glass. Slices share the pane, so it reads whole by day.
      const hh = L.crownH * (k.far ? 2.2 : 1), v0 = k.far ? 0.25 : 0.2, v1 = v0 + hh / (GLA - COL), r = hash(i, 9, 4);
      const step = (k.far ? [0.8, 0.9, 1, 1.1] : [0.45, 0.7, 1, 1.2])[Math.floor(hash(i, 9, 5) * 4)];
      const row = k.far || r < L.crownShare ? +(L.crownRow * (k.far ? 2.2 : 1) * step).toFixed(2) : gw.lit;
      for (const [p, q, lit] of [[0, v0, gw.lit], [v0, v1, row], [v1, 1, gw.lit]]) k.pane(f, 0, COL + p * (GLA - COL), W, COL + q * (GLA - COL), d, { ...gw, lit, crop: [0, p, 1, q] });
    };
    if (kind === 'solid' && W > 2) { k.use(M.clad); k.rect(f, 0, COL, W, GLA); }
    else if (k.far) crown(0);
    else {
      const d = -0.5;
      crown(d);
      k.use(M.clad); k.box(f, -0.25, COL, d, 0.25, GLA, 0, 13);
      k.use(M.mull); k.box(f, 0, COL + 3.85, d, W, COL + 4.15, d + 0.2, 33);
      k.use(M.soffit); k.ceil(f, 0, d, W, 0, GLA);
      k.use(M.clad); k.floor(f, 0, d, W, 0, COL);
      if (k.near) { k.use(M.mull); for (let j = 1; j < 4; j++) k.box(f, (W * j) / 4 - 0.06, COL, d, (W * j) / 4 + 0.06, GLA, d + 0.15, 13); }
    }
    k.use(M.clad); k.rect(f, 0, GLA, W, CAP);
    if (k.near && kind === 'bay') { k.use(M.seam); k.rect(f, -0.05, GLA, 0.05, CAP, 0.03); k.rect(f, -0.05, TOP, 0.05, COL, 0.03); }
  });
  k.round = null;
  // roof, parapet and plant
  const inn = inset(ring, 1.2);
  k.use(M.clad); k.ledge(ring, inn, CAP);
  k.use(M.roof); k.cap(inn, CAP - 0.8);
  k.use(M.clad); for (const f of edges(inn.slice().reverse())) k.rect(f, 0, CAP - 0.8, f.len, CAP);
  const core: Vec2[] = orient([P(-10, -12), P(12, -12), P(12, 8), P(-10, 8)]);
  k.use({ mat: 'louvre', tint: '#8e9092', metal: 0.3 }); k.prism(core, CAP - 0.8, CAP + 2.2);
  if (!k.far) {
    k.use({ mat: 'steel-dark', tint: '#55585b' });
    for (const [u, v] of [[-14, 4], [0, 14], [10, 12], [-6, -16]]) { const c = P(u, v); k.prism(orient([[c[0] - 2, c[1] - 1.5], [c[0] + 2, c[1] - 1.5], [c[0] + 2, c[1] + 1.5], [c[0] - 2, c[1] + 1.5]]), CAP - 0.8, CAP + 1.2); }
  }
  k.use({ mat: 'emissive', tint: '#aa2222', glow: 0.4, glowColor: '#ff2010' });
  for (const i of [0, 6, 12, 20, 26]) { const f = bays[i % bays.length].f; k.box(f, -0.25, CAP, -0.8, 0.25, CAP + 0.5, -0.3, 31); }
}

function fairmont(k: Kit, L: Look) {
  const gk = 0.7, M = mats(L, gk, k.far), FH = 3.1, H0 = 30, NF = 17, TOP = H0 + NF * FH;
  const shapes = [square(plan(62.5, -1246), 19.5, 3.2, 6), drum(plan(107, -1215), 24.3, 20, -1, -1, 5, 17, 2)];
  shapes.forEach(({ ring, bays }, t) => {
    k.block(inset(ring, 2.5), H0, TOP + 5);
    k.round = t ? [107, -1215, 24.3] : null;
    const lit = k.far ? farRooms(L, bays, farRows(L, NF), 40 + t * 9, L.farShare * L.fairShare) : undefined;
    bays.forEach(({ f, kind }, i) => {
      if (kind === 'bay') coffers(k, L, M, f, i, H0, NF, FH, 40 + t * 9, L.share * L.fairShare, lit);
      else { k.use(M.clad); k.rect(f, 0, H0, f.len, TOP); }
      k.use(M.clad); k.rect(f, 0, TOP, f.len, TOP + 4.5);
    });
    k.round = null;
    const inn = inset(ring, 1);
    k.use(M.clad); k.ledge(ring, inn, TOP + 4.5);
    k.use(M.roof); k.cap(inn, TOP + 4.5);
    if (!k.far) { k.use({ mat: 'louvre', tint: '#8a8c8e', metal: 0.3 }); k.prism(inset(ring, 9), TOP + 4.5, TOP + 7.5); }
  });
  // link between the two towers
  const P = plan(107, -1215);
  k.use(M.clad); k.prism([P(-23, -23), P(-17, -23), P(-17, -17), P(-23, -17)], H0, TOP + 4);
}

function office(k: Kit, L: Look) {
  const P = plan(-2, -1235.2), h = 19.4, ch = 3.4;
  const ring = orient([P(-h + ch, h), P(h - ch, h), P(h, h - ch), P(h, -h + ch), P(h - ch, -h), P(-h + ch, -h), P(-h, -h + ch), P(-h, h - ch)]);
  const FH = 3.9, H0 = 30, NF = 30, TOP = H0 + NF * FH, CAP = 158;
  k.block(inset(ring, 1.5), H0, CAP);
  const band: Surf = { mat: 'aluminium', tint: L.band, metal: L.metal, rough: L.rough, detail: 0.35, wear: 0.08, glow: L.bodyK * 1.6, glowColor: L.body };
  const under: Surf = { mat: 'aluminium', tint: L.inner, metal: L.metal, rough: 0.5, detail: 0.2, occ: 0.5, glow: L.bodyK * 2, glowColor: L.amber };
  const glass = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: L.officeGlass, lit, kelvin: L.officeK, depth: 8, seed, reflect: 0.3, ...o });
  const gl = 0.45, D = 0.35;
  const inner = inset(ring, D), EI = edges(inner);
  // Order in which floors switch on; grouping gathers them into stretches of three.
  const key = Array.from({ length: NF }, (_, n) => hash(n, 77, 3) * (1 - L.officeGroup) + hash(Math.floor(n / 3), 78, 3) * L.officeGroup);
  const order = key.map((_, n) => n).sort((a, b) => key[a] - key[b]), rank: number[] = [];
  order.forEach((n, j) => { rank[n] = L.officeGroup > 0 ? (j + 0.5) / NF : key[n]; });
  edges(ring).forEach((f, e) => {
    const g = EI[e], W = f.len;
    if (k.far) {
      k.pane(f, 0, H0, W, TOP, 0, glass(20 + e, L.officeRoom, { cell: [Math.min(W, 6.4), FH], litShare: L.officeShare, frame: [0, 1 - gl], frameColor: L.band }));
    } else {
      k.pane(g, 0, H0, g.len, TOP, 0, glass(20 + (e % 3), 0, { cell: [Math.min(g.len, 6.4), FH], bars: [4, 1], frameColor: '#3a3d40' }));
      const nb = Math.max(1, Math.round(g.len / 6.4)), bw = g.len / nb;
      for (let n = 0; n < NF; n++) {
        const y = H0 + n * FH, y0 = y + FH * (1 - gl);
        k.use(band); k.rect(f, 0, y, W, y0);
        k.use(under); k.ceil(f, 0, -D, W, 0, y);
        if (k.near) { k.use(band); k.floor(f, 0, -D, W, 0, y0); }
        const fl = hash(n, 77, 3);
        if (rank[n] > (L.officeShare * 1.43) / L.officeFill) continue;
        const sh = L.officeRun > 2 ? Math.floor(hash(n, e, 12) * L.officeRun) : 0;
        for (let i = 0; i < nb; i++) {
          if (hash(Math.floor((i + e * 5 + sh) / L.officeRun), n, 9) > L.officeFill) continue;
          const r = hash(i, n, e);
          k.pane(g, i * bw, y0, (i + 1) * bw, y + FH, 0.05, glass(1 + Math.floor(r * 5), +(L.officeRoom * (r < 0.4 ? 0.5 : 1)).toFixed(2), { kelvin: fl < 0.15 ? L.officeK + 1200 : L.officeK, bars: [4, 1], frameColor: '#3a3d40' }));
        }
      }
    }
    k.use(band); k.rect(f, 0, TOP, W, TOP + 2.2);
    // louvred plant crown
    const lv: Surf = { mat: 'louvre', tint: L.crown, metal: 0.35, rough: 0.5, scale: 2, glow: L.bodyK, glowColor: L.body };
    k.use(lv);
    if (k.far) k.rect(f, 0, TOP + 2.2, W, CAP - 1.2);
    else {
      k.rect(g, 0, TOP + 2.2, g.len, CAP - 1.2);
      k.use(band); k.floor(f, 0, -D, W, 0, TOP + 2.2);
      k.use(under); k.ceil(f, 0, -D, W, 0, CAP - 1.2);
      const rib: Surf = { mat: 'paint', tint: shadeHex(L.crown, 0.8), rough: 0.5, metal: 0.3, detail: 0 };
      k.use(rib);
      for (let y = TOP + 4; y < CAP - 2; y += k.near ? 0.9 : 1.8) k.box(g, 0, y, 0, g.len, y + 0.3, 0.25, 33);
      if (W > 10) { k.use(band); k.box(f, -0.3, TOP + 2.2, -D, 0.3, CAP - 1.2, 0, 13); k.box(f, W - 0.3, TOP + 2.2, -D, W + 0.3, CAP - 1.2, 0, 13); }
    }
    k.use(band); k.rect(f, 0, CAP - 1.2, W, CAP);
  });
  k.use({ mat: 'roof', tint: '#85847f', wear: 0.4 }); k.cap(ring, CAP);
  k.use({ mat: 'concrete', tint: '#9a9a96' }); k.prism(inset(ring, 8), CAP, CAP + 2.5);
  k.use({ mat: 'emissive', tint: '#aa2222', glow: 0.4, glowColor: '#ff2010' });
  for (const f of edges(ring)) if (f.len < 10) k.box(f, 2, CAP, -1, 2.8, CAP + 0.8, -0.2, 31);
}

function podium(k: Kit, L: Look, b: Building) {
  const base = b.parts.find((p) => p.onGround) ?? b.parts[0];
  const H = base.top;
  // The drum stands proud of the podium, so the podium tucks in behind its south half.
  const ring = orient(simplify([[-58.1, -1186.5], [-50.4, -1177], [22, -1136], [30, -1140], [60, -1140], [68, -1136], [115.1, -1191.8], [127.4, -1193], [135, -1206.2], [137.9, -1223.2], [133.4, -1233.4], [123.7, -1241.6], [118.3, -1240.7], [72.9, -1275.3], [43.9, -1296.3], [33.1, -1302.1], [18.3, -1302.3], [9, -1297.3], [-58.9, -1203.5], [-59.7, -1195.6]], k.far ? 4 : 1));
  k.block(inset(ring, 3), 0, H - 0.5);
  const clad: Surf = { mat: 'panel', tint: '#c3c5c5', rough: 0.45, metal: 0.15, scale: 3, glow: L.bodyK, glowColor: L.body, painted: [L.body, 0.06, 0] };
  const E = edges(ring);
  E.forEach((f, e) => {
    const m = k.p(f, f.len / 2, 0);
    if (Math.hypot(m[0] - 46.5, m[2] + 1140) < 24) return;
    const W = f.len;
    k.use(clad); k.rect(f, 0, 6, W, H);
    k.pane(f, 0, 0, W, 6, k.far ? 0 : -1.5, { room: e % 2 ? 'shop' : 'lobby', lit: 0.8, kelvin: 3200, seed: e, cell: [8, 6], litShare: 0.9, frame: [0.12, 0.05], frameColor: '#8d8f90' });
    if (!k.far) {
      k.use({ mat: 'paint', tint: '#b0b0ac', rough: 0.6, glow: 0.08, glowColor: L.amber, occ: 0.6 }); k.ceil(f, 0, -1.5, W, 0, 6);
      if (W > 20) {
        k.pane(f, 3, 12, W - 3, 17, 0.06, { room: 'office', tint: '#5f7690', lit: 0.8, kelvin: 3400, seed: e + 5, reflect: 0.6, cell: [6, 5], litShare: 0.8, bars: [3, 1], frameColor: '#9a9c9d' });
        k.use({ mat: 'louvre', tint: '#3c3f42', metal: 0.2 }); k.rect(f, W * 0.3, H - 5, W * 0.7, H - 3.6, 0.06);
      }
    }
  });
  k.use({ mat: 'roof', tint: '#8a8984', wear: 0.5 }); k.cap(ring, H);
  if (k.far) return;
  // roof garden, tennis courts and skylights
  const box = (x: number, z: number, w: number, d: number, a: number): Vec2[] => {
    const c = Math.cos(a), s = Math.sin(a);
    return orient([[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => [x + u * c - v * s, z + u * s + v * c] as Vec2));
  };
  const court: Surf = { mat: 'paint', tint: '#a8503c', rough: 0.8, detail: 0.2 }, lawn: Surf = { mat: 'paint', tint: '#5d7a45', rough: 0.9, detail: 0.3 };
  for (const [x, z] of [[14.2, -1167.5], [-6.8, -1199.7], [8.2, -1202.4], [-0.7, -1165.1], [-26.5, -1196.3], [-41.5, -1193.9]]) { k.use(court); k.cap(box(x, z, 11.5, 5.2, 1.39), H + 0.1); }
  k.use(lawn); k.cap(box(70, -1180, 14, 12, 0.6), H + 0.12);
  k.use({ mat: 'paint', tint: '#4f8fa8', rough: 0.15, detail: 0, glow: 0.1, glowColor: '#60c0ff' }); k.cap(box(72, -1180, 8, 4, 0.6), H + 0.2);
  k.use({ mat: 'spandrel', tint: '#6f8494', rough: 0.2, metal: 0.5, glow: 0.1, glowColor: '#ffd8a0' }); k.prism(box(35, -1200, 12, 6, -0.17), H, H + 3);
}

export function city(k: Kit, L: Look, b: Building[]) {
  swissotel(k, L); fairmont(k, L); office(k, L); podium(k, L, b[0]);
}
