// Bridge furniture of a race night, after the Esplanade Bridge crossing: concrete barriers, debris
// fencing, a planted strip and footway behind them, and a one-sided lighting truss.
import { Ranges, brakeCell, chevronCell, wanted, type Cue } from '../../../trackside/it/circuit-b/record';
import { G, M, S, Xf, add, cross, len, lerp, norm, scaleHex, sub, up, type Buf, type V } from '../../stretch/dress/geo';
import type { Site } from '../../stretch/dress/site';
import { perSpan } from './flood';
import { BEND, S1, TRUSS_H, TRUSS_OUT, WALK, trussPosts, type Deck, type Run } from './plan';

const CONCRETE = 0xb9b7b1, GALV = 0xa4a8ab, LAMP = 0xfff4e8, WALK_Y = 0.18;
/** Galvanised steel, kept mostly diffuse so the baked floodlight shows on it. */
const steel = (g: G, hex = GALV) => g.flat(hex, 0.5);

export interface Glow { p: V; size: number; k: number; c: V }
export interface Works { fence: G; glows: Glow[]; spots: { from: V; to: V }[]; paths: V[][]; /** Edge hardware another system may swap at runtime. */ swap: Ranges<Buf> | null; cues: Cue[] }

/** Sweep [out, up] along an edge. `o` may be scaled by the footway width. */
function sweep(D: Deck, g: G, r: Run, s0: number, s1: number, prof: [number, number][], step = 3, ao: number[] = [], taper = false) {
  const n = Math.max(1, Math.ceil((s1 - s0) / step));
  const at = (s: number, o: number, h: number) => D.out(s, r.side, taper ? Math.min(o, 0.7) + Math.max(0, o - 0.7) * D.walk(r, s) : o, h);
  let acc = 0;
  for (let k = 0; k + 1 < prof.length; k++) {
    const [o0, h0] = prof[k], [o1, h1] = prof[k + 1], l = Math.hypot(o1 - o0, h1 - h0);
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
      const A0 = at(a, o0, h0), B0 = at(b, o0, h0), A1 = at(a, o1, h1), B1 = at(b, o1, h1), k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
      if (r.side > 0) g.quadW(A0, B0, B1, A1, k0, k1, [a, acc, b, acc, b, acc + l, a, acc + l]);
      else g.quadW(B0, A0, A1, B1, k0, k1, [b, acc, a, acc, a, acc + l, b, acc + l]);
    }
    acc += l;
  }
}

/** Frame on an edge with +z toward the road. */
function facing(D: Deck, s: number, side: number, e: number, h = 0) {
  const a = D.out(s, side, e, h), b = D.out(s, side, e - 1, h);
  return Xf.facing(a, b[0] - a[0], b[2] - a[2]);
}

/** Box truss between two world points. */
function truss(g: G, a: V, b: V, size: number, hi: boolean) {
  const d = norm(sub(b, a)), L = len(sub(b, a)), n = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), m = cross(d, n), h = size / 2;
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(add([0, 0, 0], n, i * h), m, j * h));
  for (const c of C) g.tubeW([add(a, c), add(b, c)], 0.045, hi ? 6 : 4);
  const k = Math.max(1, Math.round(L / (hi ? 0.7 : 1.2)));
  for (let i = 0; i < k; i++) for (let f = 0; f < 4; f++) {
    if (!hi && f % 2) continue;
    const p = add(lerp(a, b, i / k), C[i % 2 ? f : (f + 1) % 4]), q = add(lerp(a, b, (i + 1) / k), C[i % 2 ? (f + 1) % 4 : f]);
    g.tubeW([p, q], hi ? 0.02 : 0.028, 3);
  }
}

/** A pair of floodlight heads hung under the truss. */
function floodlight(g: G, f: Xf, tilt: number, W: Works) {
  g.in(f, () => {
    steel(g, 0x55585a).bx(-0.04, -0.3, -0.04, 0.04, 0, 0.04, 12);
    g.bx(-0.75, -0.34, -0.03, 0.75, -0.28, 0.03);
    // Turned a little up the track, as the real heads are staggered.
    g.in(f.at(0, -0.62, 0, -0.35).tilt(0, 0, 0, tilt), () => {
      for (const x of [-0.38, 0.38]) {
        steel(g, 0x8e9296).bx(x - 0.34, -0.27, -0.14, x + 0.34, 0.27, 0.06);
        g.glow(LAMP, 10).panel(x - 0.3, -0.23, x + 0.3, 0.23, 0.065);
      }
      W.glows.push({ p: g.f.p(0, 0, 0.3), size: 2.6, k: 0.55, c: [1, 0.96, 0.9] });
    });
  });
}

function boards(s: number, side: number) {
  if (side > 0) return s > BEND[0] - 30 ? 6 : s > 1334 && s < 1374 ? 3 : s > 1410 && s < 1450 ? 5 : -1;
  return s < 1326 ? 2 : s > 1386 && s < 1450 ? 4 : s > 1520 ? 2 : -1;
}

function barrier(D: Deck, site: Site, r: Run) {
  const { side } = r, step = r.s1 - r.s0;
  const n = Math.max(1, Math.round(step / 4)), L = step / n;
  for (let i = 0; i < n; i++) {
    const a = r.s0 + i * L, b = a + L; site.at(a);
    const g = site.g('barrier');
    // Flat-faced precast blocks with a joint between them and lifting notches at the foot.
    g.m(M.concrete, scaleHex(CONCRETE, site.rng.r(0.92, 1.03)));
    sweep(D, g, r, a + 0.015, b - 0.015, [[0, -0.1], [0.02, 0.35], [0.06, 0.96], [0.1, 1.0], [0.56, 1.0], [0.6, 0.96], [0.66, 0.1]], 4, [0.6, 0.95, 1, 1, 1, 1, 0.8]);
    g.m(M.concrete, 0x6a6864);
    sweep(D, g, r, b - 0.03, b + 0.03, [[0.02, -0.1], [0.08, 0.98], [0.58, 0.98]], 1);
    g.flat(0x2a2927, 0.9);
    for (const u of [0.25, 0.75]) g.quadW(...quadOn(D, side, a + L * u - 0.14, a + L * u + 0.14, -0.005, 0.02, 0.13));
    // Hoarding runs, one sponsor to a run.
    const board = boards(a, side);
    if (board >= 0) g.img(site.img('race', board), 0, S.atlas, 0xb8b8b8).quadW(D.out(a + 0.06, side, -0.005, 0.2), D.out(b - 0.06, side, -0.005, 0.2), D.out(b - 0.06, side, 0.05, 0.95), D.out(a + 0.06, side, 0.05, 0.95));
  }
}

function quadOn(D: Deck, side: number, a: number, b: number, o: number, h0: number, h1: number): [V, V, V, V] {
  const [u, v] = side > 0 ? [a, b] : [b, a];
  return [D.out(u, side, o, h0), D.out(v, side, o, h0), D.out(v, side, o, h1), D.out(u, side, o, h1)];
}

function fence(D: Deck, site: Site, r: Run, W: Works) {
  const { side } = r, n = Math.max(1, Math.round((r.s1 - r.s0) / 4)), L = (r.s1 - r.s0) / n;
  const top = 3.0, o = 0.33;
  for (let i = 0; i <= n; i++) {
    const a = r.s0 + i * L, b = a + L; site.at(a);
    const g = site.g('barrier');
    steel(g);
    g.tubeW([D.out(a, side, o, 1.0), D.out(a, side, o, top), D.out(a, side, o - 0.45, top + 0.6)], 0.04, 6);
    if (i === n) break;
    g.tubeW([D.out(a, side, o, top), D.out(b, side, o, top)], 0.025, 4);
    g.tubeW([D.out(a, side, o, 2.0), D.out(b, side, o, 2.0)], 0.02, 4);
    // Red marker plates on the fence.
    if (i % 9 === 4) g.flat(0xb3261e, 0.6).quadW(...quadOn(D, side, a + 1.7, a + 2.3, o - 0.03, 2.05, 2.65));
    g.tubeW([D.out(a, side, o - 0.45, top + 0.6), D.out(b, side, o - 0.45, top + 0.6)], 0.02, 4);
    const F = W.fence;
    F.quadW(D.out(a, side, o, 1.05), D.out(b, side, o, 1.05), D.out(b, side, o, top), D.out(a, side, o, top), 1, 1, [a, 1.05, b, 1.05, b, top, a, top]);
    F.quadW(D.out(a, side, o, top), D.out(b, side, o, top), D.out(b, side, o - 0.45, top + 0.6), D.out(a, side, o - 0.45, top + 0.6), 1, 1, [a, top, b, top, b, top + 0.75, a, top + 0.75]);
  }
}

const POSTS: [number, number][] = [[1440, -1], [1474, 1]];
const GANTRY = 1350;
/** Temporary grandstands on platforms outside the footway: centre, side, width. */
const STANDS: [number, number, number][] = [[1406, -1, 24], [1510, 1, 20], [1546, 1, 20]];
/** Raised viewing decks set into gaps of the planter. */
const DECKS: [number, number][] = [[1338, -1], [1368, -1], [1378, 1], [1442, 1]];
const deckAt = (s: number, side: number) => DECKS.some(([c, k]) => k === side && Math.abs(c - s) < 7);
const standAt = (s: number, side: number) => STANDS.some(([c, k, w]) => k === side && Math.abs(c - s) < w / 2 + 4);
const near = (s: number, side: number) => Math.abs(s - GANTRY) < 4 || deckAt(s, side) || POSTS.some(([p, k]) => k === side && Math.abs(p - s) < 8);

function footway(D: Deck, site: Site, r: Run, W: Works, plants: boolean) {
  const { side } = r;
  for (let c = r.s0; c < r.s1 - 0.01; c += 30) {
    const e = Math.min(r.s1, c + 30); site.at(c);
    const g = site.g('ground');
    g.m(M.concrete, 0x8f8c86); sweep(D, g, r, c, e, [[0.6, WALK_Y], [0.8, WALK_Y], [0.8, 0.5], [0.95, 0.5]], 3, [0.6, 0.7, 0.9, 1], true);
    g.m(M.soil, 0x3a3028); sweep(D, g, r, c, e, [[0.95, 0.45], [2.0, 0.45]], 3, [], true);
    g.m(M.concrete, 0x8f8c86); sweep(D, g, r, c, e, [[2.0, 0.5], [2.15, 0.5], [2.15, WALK_Y]], 3, [1, 1, 0.7], true);
    g.m(M.paving, 0xa39a8c); sweep(D, g, r, c, e, [[2.15, WALK_Y], [WALK, WALK_Y]], 3, [0.8, 1], true);
    // Fascia and soffit of the widened deck.
    g.m(M['concrete-board'], 0x8a8882); sweep(D, g, r, c, e, [[WALK, WALK_Y], [WALK + 0.08, WALK_Y - 0.08], [WALK + 0.08, -0.7], [WALK - 0.3, -1.0], [0, -1.3]], 3, [1, 1, 0.8, 0.6, 0.5], true);
  }
  const at = (s: number, o: number, h: number) => D.out(s, side, Math.min(o, 0.7) + Math.max(0, o - 0.7) * D.walk(r, s), h);
  const n = Math.max(1, Math.round((r.s1 - r.s0) / 3)), L = (r.s1 - r.s0) / n;
  for (let i = 0; i < n; i++) {
    const a = r.s0 + i * L, b = a + L; site.at(a);
    const g = site.g('props'), o = WALK - 0.15;
    steel(g, 0xa8acb0);
    g.tubeW([at(a, o, WALK_Y), at(a, o, 1.25)], 0.035, 5);
    g.tubeW([at(a, o, 1.25), at(b, o, 1.25)], 0.04, 6);
    for (const h of site.hi ? [0.45, 0.7, 0.95] : [0.55, 0.9]) g.tubeW([at(a, o, h), at(b, o, h)], 0.015, 3);
    if (D.walk(r, a + L / 2) < 0.8) continue;
    // Bougainvillea in the planter, as along the Esplanade Bridge.
    const deck = deckAt(a + L / 2, side);
    if (plants && !deck) for (let k = 0; k < (site.hi ? 2 : 1); k++) {
      const s = a + (site.hi ? 0.75 + k * 1.5 : 1.5);
      site.plants.push({ species: (i * 2 + k) % 5 === 4 ? 'ixora' : 'bougainvillea', position: at(s, 1.48, 0.4), height: site.rng.r(0.95, 1.15), crown: site.hi ? 2.0 : 3.0 });
    }
    if (!plants && !deck) {
      const d = site.g('detail'); d.f = facing(D, a + L / 2, side, 1.48, 0.4);
      d.img(site.img('leaf', i % 3 ? 2 : 0), 0, S.leaf, 0xa0a890);
      for (const x of [-0.8, 0.8]) { d.quad2([x - 0.9, 0, 0], [x + 0.9, 0, 0], [x + 0.9, 1.0, 0], [x - 0.9, 1.0, 0]); }
    }
    // Tall curved street lamps of the Esplanade Bridge.
    if (i % 10 === 4 && !deck && !standAt(a, side) && Math.abs(a - GANTRY) > 6) {
      const p = site.g('overhead'); p.f = facing(D, a + 1.5, side, 2.4, WALK_Y);
      const arc: V[] = [[0, 0, 0], [0, 5, 0]];
      for (let k = 1; k <= 6; k++) { const t = (k / 6) * 1.45; arc.push([0, 5 + Math.sin(t) * 4.2, (1 - Math.cos(t)) * 3.0]); }
      steel(p, 0xb4b8bc).tube(arc, (t) => 0.13 - t * 0.08, 6);
      p.glow(0xffe2bc, 5).bx(-0.12, 9.1, 2.6, 0.12, 9.18, 3.3, 4);
      W.glows.push({ p: p.f.p(0, 9.05, 2.95), size: 1.2, k: 0.3, c: [1, 0.85, 0.65] });
      site.lamp(p.f.p(0, 7.5, 1.5), 0xffe2bc, 30, 16);
    }
    // Small groups watching from the footway.
    if (site.rng.p(site.hi ? 0.4 : 0.22) && !near(a, side) && (side < 0 || trussPosts().every((p) => Math.abs(p - a - 1.5) > 3))) {
      const f = facing(D, a + 1.5, side, 2.75, WALK_Y), m = 1 + site.rng.i(4);
      for (let k = 0; k < m; k++) site.person(f, k * 0.75 - 1.1 + site.rng.r(-0.1, 0.1), site.rng.r(-0.6, 0.15), site.rng.r(-0.5, 0.5), ['watch', 'cheer', 'photo', 'clap', 'look'][site.rng.i(5)], { style: 'spectator' });
    }
  }
  let path: V[] = [];
  for (let s = r.s0; s <= r.s1; s += 6) {
    if (D.walk(r, s) > 0.9 && !near(s, side)) path.push(at(s, 3.6, WALK_Y));
    else { if (path.length > 6) W.paths.push(path); path = []; }
  }
  if (path.length > 6) W.paths.push(path);
  // End caps.
  for (const s of [r.s0, r.s1]) {
    site.at(s); const g = site.g('ground'); g.m(M.concrete, 0x8a8882);
    const q: [V, V, V, V] = [at(s, 0, -1.2), at(s, WALK, -1.2), at(s, WALK, 1.0), at(s, 0, 1.0)];
    g.quadW(...q); g.quadW(q[1], q[0], q[3], q[2]);
  }
}

function lighting(D: Deck, site: Site, W: Works) {
  const posts = trussPosts(), heads = posts.map((s) => D.out(s, 1, TRUSS_OUT - 0.9, TRUSS_H));
  posts.forEach((s, i) => {
    site.at(s); const g = site.g('overhead'), f = facing(D, s, 1, TRUSS_OUT, WALK_Y); g.f = f;
    g.m(M.concrete, 0x8c8a84).cbox(0, -1.2, 0.2, 1.2, 1.7, 1.2, 0.05, 0.7);
    steel(g).cyl(0, 0.5, 0, 0.17, TRUSS_H + 1.6, 10, 0.12);
    g.rod([0, TRUSS_H - 0.2, 0], [0, TRUSS_H - 0.2, 1.2], 0.08, 6);
    g.rod([0, TRUSS_H - 1.6, 0], [0, TRUSS_H - 0.3, 0.9], 0.05, 5);
    g.m(M.paint, 0x9a9c9a).cbox(0.0, 1.0, -0.3, 0.5, 0.7, 0.25, 0.02);
    if (i % 3 === 1) {
      // Digital marshal panel.
      g.in(f.at(0, 3.9, 0.2, -1.1), () => {
        g.flat(0x151515).bx(-0.45, -0.35, -0.08, 0.45, 0.35, 0.08);
        g.glow(0x30e060, 1.6).panel(-0.38, -0.28, 0.38, 0.28, 0.085);
      });
    } else {
      // Event banner on the mast.
      g.in(f.at(0, 0, 0, -Math.PI / 2), () => {
        steel(g).bx(0.1, 4.6, -0.02, 1.05, 4.65, 0.02); g.bx(0.1, 7.35, -0.02, 1.05, 7.4, 0.02);
        g.img(site.img('flag', i), 0.15, S.atlas, 0xc8c8c8).panel(0.15, 4.65, 1.05, 7.35, 0.005);
        g.back(0.15, 4.65, 1.05, 7.35, -0.005);
      });
    }
    if (i + 1 === posts.length) return;
    const a = heads[i], b = heads[i + 1], mid = (s + posts[i + 1]) / 2;
    site.at(mid); const t = site.g('overhead');
    steel(t, 0xb0b4b8); truss(t, a, b, 0.55, site.hi);
    const topA = D.out(s, 1, TRUSS_OUT, WALK_Y + TRUSS_H + 2), topB = D.out(posts[i + 1], 1, TRUSS_OUT, WALK_Y + TRUSS_H + 2);
    t.tubeW([topA, up(lerp(a, b, 0.3), 0.25)], 0.015, 3); t.tubeW([topB, up(lerp(a, b, 0.7), 0.25)], 0.015, 3);
    const n = perSpan(s, posts[i + 1]);
    for (let j = 0; j < n; j++) {
      const p = up(lerp(a, b, (j + 0.5) / n), -0.25), c = D.p(s + ((j + 0.5) / n) * (posts[i + 1] - s), 0);
      floodlight(t, Xf.facing(p, c[0] - p[0], c[2] - p[2]), j % 2 ? 0.5 : 0.8, W);
    }
    for (const u of [0.25, 0.75]) { const q = s + (posts[i + 1] - s) * u; W.spots.push({ from: D.p(q, D.hw(q) - 3, TRUSS_H + 1), to: D.p(q, -2) }); }
  });
}

function marshalPost(D: Deck, site: Site, s: number, side: number) {
  site.at(s); const g = site.g('props'), f = facing(D, s, side, 3.1, WALK_Y); g.f = f;
  g.m(M.paint, 0xc8c6c0).cbox(0, 0, 0, 2.2, 1.3, 1.5, 0.04, 0.7);
  g.m(M.paint, 0xb8642c).panel(-1.1, 0.6, 1.1, 0.9, 0.76);
  steel(g, 0x888c90); for (const x of [-1.05, 1.05]) for (const z of [-0.7, 0.7]) g.rod([x, 1.3, z], [x, 3.5, z], 0.04, 5);
  g.m(M.paint, 0xb8642c).bx(-1.3, 3.5, -0.95, 1.3, 3.62, 0.95);
  steel(g, 0x888c90).bx(-1.1, 2.2, 0.68, 1.1, 2.25, 0.72);
  for (let k = 0; k < 3; k++) g.gloss(0xa82018).cyl(1.5 + k * 0.28, 0, 0.3, 0.1, 0.6, 8);
  site.person(f.at(0, 1.3, 0), -0.3, 0.1, 0, 'watch', { style: 'staff' });
}

function chevrons(D: Deck, site: Site, cues: Cue[]) {
  for (let s = BEND[0] + 6; s < S1 - 6; s += 9) {
    cues.push({ s, side: 1, cell: chevronCell(-1) });
    site.at(s); const g = site.g('signs'), p = D.out(s, 1, 0.2, 0), c = D.p(s - 30, 0);
    g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
    g.flat(0x222222).bx(-1.3, 1.25, -0.05, 1.3, 2.1, 0);
    g.img(site.img('chevR', 0), 0.12, S.atlas, 0xc0c0c0).panel(-1.27, 1.28, 1.27, 2.07, 0.01);
  }
  // Braking boards on the approach: three, two and one bar.
  [60, 40, 20].forEach((dist, i) => {
    const s = BEND[0] + 4 - dist; site.at(s); cues.push({ s, side: 1, cell: brakeCell(150 - i * 50) });
    const g = site.g('signs'), p = D.out(s, 1, 0.25, 0), c = D.out(s - 20, 1, -3, 0);
    g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
    g.flat(0x1c1c1c).bx(-0.55, 1.3, -0.05, 0.55, 2.5, 0);
    g.flat(0xd8d8d4, 0.6, 0.08).panel(-0.5, 1.35, 0.5, 2.45, 0.005);
    const n = 3 - i;
    for (let k = 0; k < n; k++) { const y = 1.9 + (k - (n - 1) / 2) * 0.32; g.flat(0xa8231c).panel(-0.38, y - 0.1, 0.38, y + 0.1, 0.012); }
  });
}

/** A truss gantry with an event banner before the hop. */
function gantry(D: Deck, site: Site, W: Works, s: number) {
  site.at(s); const g = site.g('overhead'), H = 8.4;
  const c = D.p(s, 0), back = D.p(s - 1, 0), f = Xf.facing(c, back[0] - c[0], back[2] - c[2]); g.f = f;
  const X = D.hw(s) + 3.1;
  for (const k of [-1, 1]) {
    g.m(M.concrete, 0x8c8a84).cbox(k * X, -1.0, 0, 1.3, 1.8, 1.3, 0.05);
    steel(g, 0xb0b4b8); truss(g, f.p(k * X, 0.8, 0), f.p(k * X, H + 0.35, 0), 0.6, site.hi);
  }
  steel(g, 0xb0b4b8); truss(g, f.p(-X, H, 0), f.p(X, H, 0), 0.7, site.hi);
  g.flat(0x1a1c22).bx(-X + 1, H - 0.75, 0.36, X - 1, H + 0.75, 0.42);
  const n = 3, w = (2 * (X - 1)) / n;
  for (let i = 0; i < n; i++) g.img(site.img('race', 2), 0.35, S.atlas, 0xc8c8c8).panel(-X + 1 + i * w + 0.05, H - 0.7, -X + 1 + (i + 1) * w - 0.05, H + 0.7, 0.43);
  for (let x = -8; x <= 8; x += 4) {
    g.glow(LAMP, 8).bx(x - 0.3, H - 0.95, -0.5, x + 0.3, H - 0.8, -0.1, 4);
    W.glows.push({ p: f.p(x, H - 1.0, -0.3), size: 1.4, k: 0.35, c: [1, 0.96, 0.9] });
  }
}

/** Two scaffold steps where spectators stand above the barrier. */
function viewingDeck(D: Deck, site: Site, s: number, side: number) {
  site.at(s); const g = site.g('props'), f = facing(D, s, side, 2.9, WALK_Y); g.f = f;
  for (let k = 0; k < 2; k++) {
    const y = 0.55 + k * 0.5, z = 0.7 - k * 0.9;
    g.flat(0x7d8186, 0.6).bx(-5, 0, z - 0.9, 5, y, z, 8, 0.7);
    for (let x = -4.6; x < 4.7; x += site.rng.r(0.7, 1.5) * (site.hi ? 1 : 1.4)) if (site.rng.p(0.85)) site.person(f.at(0, y, 0), x, z - site.rng.r(0.35, 0.6), site.rng.r(-0.6, 0.6), ['cheer', 'clap', 'watch', 'photo', 'cheer'][site.rng.i(5)], { style: 'spectator' });
  }
  g.img(site.img('race', side > 0 ? 1 : 5), 0, S.atlas, 0xb8b8b8).panel(-1.1, 0.05, 1.1, 0.55, 0.71);
  steel(g).bx(-5, 1.5, 0.62, 5, 1.55, 0.68);
  for (let x = -5; x <= 5; x += 2.5) g.rod([x, 0.5, 0.65], [x, 1.5, 0.65], 0.03, 4);
}

/** Open scaffold grandstand with blue and yellow seats, on a deck carried by piers. */
function stand(D: Deck, site: Site, W: Works, s: number, side: number, w: number) {
  site.at(s); const g = site.g('facade'), f = facing(D, s, side, WALK + 0.6, WALK_Y); g.f = f;
  const h = w / 2, rows = 7, rise = 0.42, run = 0.85, y0 = 1.3, depth = rows * run;
  g.m(M['concrete-board'], 0x8a8882).bx(-h - 0.5, -1.2, -depth - 0.6, h + 0.5, 0, 0.8, 0);
  for (const x of [-h + 2, h - 2]) g.bx(x - 0.8, -16, -depth / 2 - 1.5, x + 0.8, -1.2, -depth / 2 + 1.5, 12);
  // Skirt with hoardings.
  g.flat(0x2c3440, 0.8).bx(-h, 0, -0.1, h, y0, 0.05, 8);
  const nb = Math.round(w / 4.6);
  for (let i = 0; i < nb; i++) g.img(site.img('race', side > 0 ? 0 : 4), 0.1, S.atlas, 0xc0c0c0).panel(-h + (i * w) / nb + 0.1, 0.15, -h + ((i + 1) * w) / nb - 0.1, 1.2, 0.06);
  for (let k = 0; k < rows; k++) {
    const y = y0 + k * rise, z = -k * run;
    g.flat(0x8d9196, 0.6).bx(-h, y - rise, z - run, h, y, z, 8 | 32, 0.7);
    for (let x = -h + 0.3; x < h - 0.3; x += 4) {
      const x1 = Math.min(h - 0.3, x + 3.2);
      g.flat((Math.round((x + h) / 4) + (k > 3 ? 1 : 0)) % 3 === 0 ? 0xc9a23a : 0x2f5d9c, 0.5);
      g.bx(x, y + 0.32, z - 0.72, x1, y + 0.42, z - 0.36, 8);
      g.bx(x, y + 0.42, z - 0.78, x1, y + 0.72, z - 0.72, 8);
      for (let q = x + 0.3; q < x1 - 0.2; q += site.hi ? 0.62 : 0.9) if (site.rng.p(site.hi ? 0.6 : 0.45)) site.person(f.at(0, y, 0), q, z - 0.5, site.rng.r(-0.25, 0.25), site.rng.p(0.35) ? 'sitCheer' : 'sit', { seat: 0.42, style: 'spectator' });
    }
  }
  const top = y0 + rows * rise;
  g.flat(0x3a4250, 0.8).bx(-h, top - 0.5, -depth - 0.1, h, top + 1.0, -depth, 8);
  steel(g, 0x80848a);
  for (let x = -h; x <= h + 0.01; x += w / 8) {
    g.rod([x, 0, -depth], [x, top - 0.5, -depth], 0.05, 4);
    g.rod([x, 0, -depth / 2], [x, y0 + (rows / 2) * rise - 0.4, -depth / 2], 0.05, 4);
    if (x < h - 0.1) g.rod([x, 0, -depth], [x + w / 8, top - 0.5, -depth], 0.03, 3);
  }
  steel(g, 0x9a9ea2);
  g.bx(-h, y0 + 0.9, 0, h, y0 + 0.96, 0.06);
  for (const x of [-h, h]) { g.rod([x, y0 + 0.95, 0], [x, top + 0.55, -depth], 0.04, 4); for (let k = 0; k <= 3; k++) { const z = (-depth * k) / 3; g.rod([x, 0, z], [x, y0 + 0.95 + (top - y0 - rise) * (k / 3), z], 0.05, 4); } }
  for (let i = 0; i <= 4; i++) g.rod([-h + (w * i) / 4, y0, 0.03], [-h + (w * i) / 4, y0 + 0.95, 0.03], 0.04, 4);
  // Light masts behind the top row.
  for (const x of [-h * 0.6, h * 0.6]) {
    steel(g).rod([x, top, -depth - 0.3], [x, top + 4.5, -depth - 0.3], 0.1, 6);
    g.flat(0x55585a).bx(x - 0.8, top + 4.3, -depth - 0.4, x + 0.8, top + 4.8, -depth - 0.2);
    g.glow(LAMP, 8).panel(x - 0.7, top + 4.35, x + 0.7, top + 4.75, -depth - 0.19);
    W.glows.push({ p: f.p(x, top + 4.5, -depth), size: 1.8, k: 0.4, c: [1, 0.96, 0.9] });
    site.lamp(f.p(x, top + 3, -1.5), LAMP, 40, 16);
    if (site.hi) W.spots.push({ from: f.p(x, top + 5, 3), to: f.p(x, y0 + 1, -3) });
  }
  if (!site.hi) W.spots.push({ from: f.p(0, top + 5, 3), to: f.p(0, y0 + 1, -3) });
}

/** Face under the lip of the hop. */
function lip(D: Deck, site: Site) {
  if (!D.hop) return;
  const s = D.hop.s1, hw = D.hw(s); site.at(s);
  const g = site.g('ground'); g.m(S.hazard, 0xb89a40);
  g.quadW(D.p(s, -hw, 0), D.p(s, hw, 0), D.p(s, hw, D.hop.h + 0.03), D.p(s, -hw, D.hop.h + 0.03));
  g.quadW(D.p(s, hw, 0), D.p(s, -hw, 0), D.p(s, -hw, D.hop.h + 0.03), D.p(s, hw, D.hop.h + 0.03));
}

export function buildWorks(D: Deck, site: Site, plants: boolean): Works {
  const W: Works = { fence: new G(), glows: [], spots: [], paths: [], cues: [], swap: wanted() ? new Ranges<Buf>(() => [...site.chunks.values()].map((c) => c.g.b)) : null };
  const edge = (draw: () => void) => { if (W.swap) W.swap.during(draw); else draw(); };
  site.seed(1290);
  for (const r of D.runs) {
    edge(() => { barrier(D, site, r); fence(D, site, r, W); });
    if (r.s1 - r.s0 > 60) footway(D, site, r, W, plants);
    else { site.at(r.s0); const g = site.g('ground'); g.m(M.concrete, 0x8a8882); sweep(D, g, r, r.s0, r.s1, [[0.7, 0.1], [0.7, -0.8], [0, -0.8]]); }
  }
  lighting(D, site, W);
  gantry(D, site, W, GANTRY);
  for (const [s, side] of DECKS) viewingDeck(D, site, s, side);
  for (const [s, side, w] of STANDS) stand(D, site, W, s, side, w);
  for (const [s, side] of POSTS) marshalPost(D, site, s, side);
  edge(() => chevrons(D, site, W.cues));
  lip(D, site);
  return W;
}
