// Remodelled UOB Plaza: continuous five-bay fronts, counted storeys and bays on every tier, full-width crown piers.
import { offsetRing, pointInRing, ringEdges, SignAtlas, type Edge, type MeshBuilder, type Ring, type Surface, type Vec2, type Vec3 } from '../_kit/kit';
import { lobbyOne, lobbyTwo, steps } from './base';
import { SIGNS, undercroft } from './build';
import { bar, front, onEdge, rect, seen } from './geom';
import { DECK2, H1, H2, LOBBY1, LOBBY2, POD, T2 } from './plan';
import { edgeOf, faceTo } from './shared-facade';
import { circle, headingOf, turn } from './shared-plan';
import { geoMats, type GeoMats, type Wall } from './uob-geo-shade';
import { BAY1, F1, F2, G1, G2, Q1, Q2, R1, R2 } from './uob-geo-plan';
import { podiumFront } from './uob-geo-podium';
import { band, eachEdge, isAxis, mid, run, wall, type Run } from './uob-geo-walls';

const rot4 = (b: MeshBuilder, fn: (i: number) => void) => { for (let i = 0; i < 4; i++) b.at(0, 0, 0, (i * Math.PI) / 2, () => fn(i)); };
const radial = (e: Edge) => Math.max(Math.abs(e.mid[0]), Math.abs(e.mid[1]));
const whole = (e: Edge, y0: number, y1: number, bays: number, o: Partial<Run> = {}): Run => ({ e, t0: 0, t1: e.len, y0, y1, bays, ...o });

/** Uplights stand in the inside corners of each tier. */
function cornerLight(e: Edge, c0: number, c1: number, inset = 1.2): (t: number) => number {
  if (c0 > 0 && c1 <= 0) return (t) => t - inset;
  if (c1 > 0 && c0 <= 0) return (t) => e.len - t - inset;
  return mid(e);
}

function kit(g: GeoMats) {
  const one = { cell: [2.8, F1] as [number, number], fill: [0.58, 0.5] as [number, number], fam: 11 };
  const two = { cell: [2.7, F2] as [number, number], fill: [0.64, 0.48] as [number, number], fam: 13, shift: G2.base % F2 };
  const rake = g.kind({ cell: [1.5, 3], fill: [0.93, 0.9], centre: 0.5, fam: 19 });
  return {
    shaft1: g.wall(one),
    base1: g.wall({ ...one, fill: [0.58, 0.52], centre: 0.5 }),
    tall1: g.wall({ ...one, cell: [2.8, 8], fill: [0.58, 0.74], centre: 0.51, shift: G1.tall % 8 }),
    fin1: g.wall({ ...one, cell: [2, F1], fill: [0.5, 0.45] }),
    up1: g.wall({ ...one, cell: [2.3, F1], fill: [0.58, 0.5], fam: 12 }),
    strip: g.kind({ cell: [1.15, 2], fill: [0.9, 0.92], centre: 0.5, fam: 18 }),
    rake,
    shaft2: g.wall(two),
    base2a: g.wall({ ...two, cell: [2.7, 3.6], fill: [0.64, 0.46], centre: 0.5, shift: (G2.base - 5) % 3.6 }),
    base2b: g.wall({ ...two, cell: [2.7, 5], fill: [0.64, 0.54], centre: 0.52, shift: (G2.base - 5) % 5 }),
    tall2: g.wall({ ...two, cell: [2.7, 2 * F2], fill: [0.64, 0.78], centre: 0.5, shift: G2.tall % (2 * F2) }),
    fin2: g.wall({ ...two, cell: [2, F2], fill: [0.5, 0.42] }),
    up2: g.wall({ ...two, cell: [2, F2], fill: [0.56, 0.5], fam: 14, shift: G2.oct % F2 }),
    up2b: g.wall({ ...two, cell: [2, F2], fill: [0.56, 0.5], fam: 14, shift: G2.d % F2 }),
    p1: g.plain(11), p2: g.plain(13), p3: g.plain(15), pier1: g.plain(16), pier2: g.plain(17),
    pod: g.wall({ cell: [4.1, 9], fill: [0.48, 0.25], centre: 0.6, shift: POD.soffit % 9, fam: 15 }),
    podUp: g.wall({ cell: [4.1, 5], fill: [0.5, 0.52], centre: 0.54, shift: POD.top % 5, fam: 15 }),
  };
}
type Kit = ReturnType<typeof kit>;
let K: Kit | undefined;

/** Cornice or parapet standing proud of a ring. */
function cornice(b: MeshBuilder, s: Surface, r: Ring, y: number, out: number, h: number, k = 0.3, next?: Ring) {
  if (b.lod === 2) return;
  const o = offsetRing(r, out);
  b.shade({ glow: k, phase: 3 }, () => {
    if (!next) { b.extrude(s, o, y, y + h, { bottom: true, smooth: 0, holes: [offsetRing(r, -0.4)] }); return; }
    for (const e of ringEdges(r)) if (!pointInRing(e.mid[0] + e.n[0] * 0.3, e.mid[1] + e.n[1] * 0.3, next))
      b.at(e.mid[0], 0, e.mid[1], e.rotY, () => b.box(s, [-e.len / 2 - out * 0.4, y, -0.4], [e.len / 2 + out * 0.4, y + h, out], { bottom: true }));
  });
}

/** Tip of the diagonal square standing out of a flat face, with one window per storey on each cheek. */
function fin(b: MeshBuilder, w: Wall, plain: Surface, face: number, tip: number, y0: number, y1: number, k = 0.5) {
  const h = tip - face;
  rot4(b, () => {
    for (const [a, c] of [[[-h, face], [0, tip]], [[0, tip], [h, face]]] as [Vec2, Vec2][]) {
      const e = edgeOf(a, c);
      run(b, w.s, whole(e, y0, y1, 1, { k, ph: () => 6 }));
    }
    b.shade({ glow: 0.2 }, () => faceTo(b, plain, [[-h, y0, face], [h, y0, face], [0, y0 + (b.lod < 2 ? 0.8 : 0), tip]], [0, -1, 0]));
  });
}

/** A tier of the stepped top. */
function tier(b: MeshBuilder, g: GeoMats, w: Wall, plain: Surface, r: Ring, y0: number, y1: number, bays: [number, number], next?: Ring, deep = 0, gain: [number, number] = [1, 0.8], cap = true) {
  eachEdge(r, (e, c0, c1) => {
    const ax = isAxis(e) ? 0 : 1;
    wall(b, w, whole(e, y0, y1, bays[ax], { c0, c1, k: gain[ax], ph: cornerLight(e, c0, c1) }), deep);
  }, 0.55);
  if (!cap) return;
  b.cap(g.m.roof, r, y1);
  cornice(b, plain, r, y1 - 0.5, 0.25, 1.3, 0.35, next);
}

interface Crown { tip: number; half: number; foot: number; deck: number; top: number; r: number; inner: number; bays: number; w: Wall; plain: Surface; pier: Surface; glass: Surface; at: Vec2; both: boolean }

/** Uppermost storeys, then four piers on the diagonal tips joined by an arched drum. */
function crown(b: MeshBuilder, g: GeoMats, signs: SignAtlas | null, c: Crown, ring: Ring, axisBays: number) {
  const m = g.m, H = c.top - c.deck, kk = c.half, k0 = c.tip - kk;
  const seg = b.pick(40, 20, 12);
  const rim = c.top - (c.both ? 0.6 : 1.6);
  const ya = c.deck + H * 0.28, ys = c.deck + H * 0.42, rise = H * 0.08;
  eachEdge(ring, (e, c0, c1) => {
    if (!isAxis(e)) return;
    wall(b, c.w, whole(e, c.foot, c.deck, axisBays, { c0, c1, k: 1, ph: cornerLight(e, c0, c1) }));
  }, 0.55);
  b.cap(m.roof, ring, c.deck);
  cornice(b, c.plain, ring, c.deck - 0.4, 0.2, 1.0, 0.3);
  // dark core behind the arches
  b.shade({ glow: 1, ao: 0.55 }, () => b.extrude(c.glass, circle(c.inner, seg), c.deck, ys + rise, { top: false, smooth: 50 }));
  const half = Math.atan2(kk, k0);
  const P = (a: number, r: number, y: number): Vec3 => [Math.cos(a) * r, y, -Math.sin(a) * r];
  const n = b.pick(12, 6, 3);
  const b0 = ys + rise + (rim - ys - rise) * 0.28, b1 = ys + rise + (rim - ys - rise) * 0.62;
  const shell = c.both ? c.pier : m.cap;
  for (let q = 0; q < 4; q++) {
    const s0 = q * Math.PI / 2 + half * 0.8, s1 = (q + 1) * Math.PI / 2 - half * 0.8;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, A0 = s0 + (s1 - s0) * t0, A1 = s0 + (s1 - s0) * t1;
      const h0 = ys + Math.sin(t0 * Math.PI) * rise, h1 = ys + Math.sin(t1 * Math.PI) * rise;
      const Q = (s: Surface, r: number, l0: number, l1: number, u0: number, u1: number) => b.quad(s, P(A0, r, l0), P(A1, r, l1), P(A1, r, u1), P(A0, r, u0), [A0 * r, l0, A1 * r, u0]);
      b.shade({ glow: (_x, y) => (c.both ? 0.6 : y < ys + rise + 0.5 ? 0.5 : 0.15), ao: 1, phase: 4 }, () => {
        Q(shell, c.r, h0, h1, b0, b0);
        Q(c.glass, c.r - 0.15, b0, b0, b1, b1);
        Q(shell, c.r, b1, b1, rim, rim);
        if (b.lod < 2) b.quad(shell, P(A0, c.r, rim), P(A1, c.r, rim), P(A1, c.r - 1, rim), P(A0, c.r - 1, rim));
      });
      b.shade({ glow: 1, ao: 0.7, phase: 0 }, () => b.quad(c.pier, P(A0, c.inner, h0), P(A1, c.inner, h1), P(A1, c.r, h1), P(A0, c.r, h0)));
    }
  }
  b.cap(m.roof, circle(c.r - 0.5, seg), rim - 0.4);
  if (!c.both) b.shade({ glow: 0.25 }, () => b.lathe(m.cap, [[c.r - 0.8, rim - 0.5], [c.r - 0.8, rim + 0.6], [c.r - 3.3, rim + 1.8], [0, rim + 1.8]], 0, 0, 0, seg));
  rot4(b, (q) => {
    const back = c.inner - 0.5;
    const pier: Vec2[] = [[-kk, k0], [0, c.tip], [kk, k0], [kk * 0.7, back], [-kk * 0.7, back]];
    for (const e of ringEdges(pier)) {
      if (e.n[1] > 0.5) {
        const ph = cornerLight(e, e.a[1] < e.b[1] ? 1 : 0, e.a[1] < e.b[1] ? 0 : 1);
        run(b, c.w.s, whole(e, c.foot, c.deck, c.bays, { k: 0.9, ph }));
        run(b, c.pier, whole(e, c.deck, c.top, e.len / 3, { k: 0.9, ph }), 3);
      } else run(b, c.pier, whole(e, c.deck, c.top, e.len / 3, { k: 0.6, ph: () => 2 }), 3);
    }
    b.cap(m.roof, pier, c.top);
    // raked glazing between the piers, rising toward them
    for (const sg of [-1, 1]) {
      const z = k0 - 0.4, xa = sg * (kk + 0.1), xb = sg * (k0 - 0.4);
      const top = (x: number) => ya - (Math.abs(x) - kk) / (k0 - 0.4 - kk) * (ya - c.deck - 1);
      b.shade({ glow: 0.5, ao: 0.9 }, () => faceTo(b, c.glass, [[xa, c.deck, z], [xb, c.deck, z], [xb, top(xb), z], [xa, top(xa), z]], [0, 0, 1]));
    }
    for (const sgn of [-1, 1]) {
      const e = sgn > 0 ? edgeOf([0, c.tip], [kk, k0]) : edgeOf([-kk, k0], [0, c.tip]);
      const sz = Math.min(e.len * 0.66, H * 0.24), ey = c.top - H * 0.1 - sz / 2;
      const emblem = c.both || sgn < 0;
      b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
        if (!emblem) { if (b.lod < 2) for (const x of [-0.6, 0.6]) front(b, m.bandDark, x - 0.15, x + 0.15, ey - 1.1, ey + 1.1, 0.06); return; }
        if (b.lod === 2) front(b, m.red, -sz / 2, sz / 2, ey - sz / 2, ey + sz / 2, 0.1);
        else {
          for (let i = 0; i < 4; i++) b.box(m.red, [-sz / 2 + (i + 0.15) * sz / 4, ey - sz / 2, -0.05], [-sz / 2 + (i + 0.7) * sz / 4, ey + sz / 2, 0.25]);
          b.box(m.red, [-sz * 0.6, ey - sz * 0.07, 0.1], [sz * 0.6, ey + sz * 0.07, 0.3]);
        }
      });
      if (signs && emblem) {
        const [p, d] = turn([[e.mid[0] + e.n[0] * 0.15, e.mid[1] + e.n[1] * 0.15], [e.n[0], e.n[1]]], (q * Math.PI) / 2);
        signs.place(0, c.at[0] + p[0], ey - sz / 2 - H * 0.1, c.at[1] + p[1], headingOf(d[0], d[1]), e.len * 0.8);
      }
    }
  });
}

function towerOne(b: MeshBuilder, g: GeoMats, K: Kit, signs: SignAtlas | null) {
  const m = g.m, { core, floor } = LOBBY1;
  const open = (e: Edge) => e.n[0] > 0.9 || e.n[1] < -0.9;
  lobbyOne(b, m, R1.bay, core, floor, G1.lobby, open);
  if (b.lod < 2) {
    for (const e of ringEdges(R1.bay)) if (open(e) && e.len > 12) onEdge(b, e, () => {
      b.box(m.step, [-5.2, -0.5, -0.3], [5.2, floor, 0.9]);
      b.at(0, 0, 0.9, 0, () => steps(b, m, 10.4, floor, 0.15, 5));
    });
    b.cap(m.soffit, offsetRing(R1.bay, 0.35), G1.lobby, true);
  }
  const isFront = (e: Edge) => isAxis(e) && radial(e) > 20;
  const isStrip = (e: Edge) => !isAxis(e) && radial(e) > BAY1.at;
  const bays = (e: Edge) => (isFront(e) ? 5 : isAxis(e) ? 3 : 1);
  const deep = (e: Edge) => (b.lod === 0 ? (seen(e) ? 84 : 36) : 0);
  // low wash on the faces toward the river and the bay
  const low = (e: Edge) => (isAxis(e) ? 1 : 0.6);

  // two-storey base, a little proud of the shaft
  const base = offsetRing(R1.bay, b.lod < 2 ? 0.35 : 0);
  band(b, K.p1, base, G1.lobby, 16, 1);
  eachEdge(base, (e, c0, c1) => wall(b, K.base1, whole(e, 16, G1.base, bays(e), { c0, c1, k: 1 }), deep(e), 0.5));
  cornice(b, K.p1, base, G1.base - 0.3, 0.5, 0.8, 0);
  if (b.lod < 2) b.cap(m.roof, base, G1.base);

  eachEdge(R1.bay, (e, c0, c1) => {
    const o = { c0, c1, k: low(e) };
    if (isStrip(e)) {
      run(b, K.strip, whole(e, G1.base, G1.bay - 1, 3, { ...o, o: b.lod < 2 ? -0.25 : 0 }));
      run(b, K.p1, whole(e, G1.bay - 1, G1.bay, 1, o));
      if (b.lod < 2) onEdge(b, e, () => b.shade({ glow: 0 }, () => {
        for (const s of [-1, 1]) bar(b, K.p1, s * e.len / 2 - 0.2, s * e.len / 2 + 0.2, G1.base, G1.bay - 1, -0.3, 0.05, false);
        if (b.near && seen(e)) {
          for (const x of [-e.len / 6, e.len / 6]) bar(b, m.frame, x - 0.05, x + 0.05, G1.base, 84, -0.25, -0.1, false);
          for (let y = G1.base + 4; y < 84; y += 4) bar(b, m.frame, -e.len / 2, e.len / 2, y - 0.08, y + 0.08, -0.25, -0.12);
        }
      }));
      return;
    }
    const n = bays(e);
    if (isAxis(e)) {
      wall(b, K.shaft1, whole(e, G1.base, G1.tall, n, o), deep(e), 0.4);
      wall(b, K.tall1, whole(e, G1.tall, G1.tall + 8, n, o));
      wall(b, K.shaft1, whole(e, G1.tall + 8, G1.bay, n, o));
    } else wall(b, K.shaft1, whole(e, G1.base, G1.bay, n, o), deep(e), 0.4);
  });
  fin(b, K.fin1, K.p1, BAY1.front, Q1.d1, G1.fin, G1.bay);
  b.cap(m.roof, R1.bay, G1.bay);
  cornice(b, K.p1, R1.bay, G1.bay - 0.5, 0.25, 1.3, 0.3, R1.s1);

  tier(b, g, K.up1, K.p1, R1.s1, G1.bay, G1.s1, [4, 5], R1.d1);
  tier(b, g, K.up1, K.p1, R1.d1, G1.s1, G1.d1, [3, 6], R1.s2);
  tier(b, g, K.up1, K.p1, R1.s2, G1.d1, G1.s2, [3, 4], undefined, 0, [1, 0.8], false);
  crown(b, g, signs, { tip: Q1.d3, half: Q1.d3 - Q1.s2, foot: G1.s2, deck: G1.deck, top: H1, r: 15.6, inner: 11, bays: 4, w: K.up1, plain: K.p1, pier: K.pier1, glass: K.rake, at: [0, 0], both: false }, R1.s2, 3);
}

function towerTwo(b: MeshBuilder, g: GeoMats, K: Kit, signs: SignAtlas | null) {
  const m = g.m, { core, floor } = LOBBY2, oct = R2.oct;
  const open = (e: Edge) => e.n[0] < -0.5;
  lobbyTwo(b, m, oct, core, floor, G2.lobby, open);
  if (b.lod < 2) for (const e of ringEdges(oct)) if (open(e)) onEdge(b, e, () => steps(b, m, 7, floor, 0.12, 2));
  const bays = (e: Edge) => (isAxis(e) ? 5 : 6);
  const deep = (e: Edge) => (b.lod === 0 ? (e.n[0] + e.n[1] < -0.5 ? 70 : 26) : 0);
  const low = (e: Edge) => (e.n[1] < -0.5 ? 1 : 0.4);
  const base = offsetRing(oct, b.lod < 2 ? 0.3 : 0), y1 = G2.base - 5, y0 = y1 - 10.8;
  band(b, K.p2, base, G2.lobby, y0, 1);
  eachEdge(base, (e) => {
    const n = bays(e);
    wall(b, K.base2a, whole(e, y0, y1, n, { k: 1 }), deep(e), 0.5);
    wall(b, K.base2b, whole(e, y1, G2.base, n, { k: 1 }), deep(e), 0.5);
  });
  cornice(b, K.p2, base, G2.base - 0.3, 0.5, 0.8, 0);
  if (b.lod < 2) { b.cap(m.roof, base, G2.base); b.cap(m.soffit, base, G2.lobby, true); }
  eachEdge(oct, (e) => {
    const n = bays(e), o = { k: low(e) };
    wall(b, K.shaft2, whole(e, G2.base, G2.tall, n, o), deep(e), 0.4);
    wall(b, K.tall2, whole(e, G2.tall, G2.tall + 2 * F2, n, o));
    wall(b, K.shaft2, whole(e, G2.tall + 2 * F2, G2.oct, n, o));
  });
  fin(b, K.fin2, K.p2, Q2.a, Q2.d2, G2.fin, G2.oct);
  b.cap(m.roof, oct, G2.oct);
  cornice(b, K.p2, oct, G2.oct - 0.5, 0.25, 1.3, 0.3, R2.d);
  tier(b, g, K.up2, K.p2, R2.d, G2.oct, G2.d, [2, 6], R2.s);
  tier(b, g, K.up2b, K.p2, R2.s, G2.d, G2.s, [4, 2], undefined, 0, [1, 0.8], false);
  crown(b, g, signs, { tip: Q2.d4, half: Q2.d4 - Q2.s3, foot: G2.s, deck: G2.s, top: H2, r: 12.2, inner: 9.2, bays: 2, w: K.up2b, plain: K.p2, pier: K.pier2, glass: K.rake, at: T2, both: true }, R2.s, 4);
  // take-off deck on the roof, running north
  const { r, from, to } = DECK2;
  b.extrude(m.roof, circle(r, b.pick(32, 16, 10)), H2 - 0.5, H2);
  if (b.lod < 2) {
    const y = H2 + 0.03, paint = (a0: number, c: number, d0: number, e: number) => b.cap(m.mark, rect(a0, c, d0, e), y);
    for (const x of [-3.6, 3.3]) paint(x, to + 0.5, x + 0.3, from);
    paint(-3.6, to, 3.6, to + 0.8);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const z = from - 3 - i * 4;
      b.cap(m.mark, [[0, z - 1.2], [s * 2.4, z + 0.6], [s * 2.4, z + 1.4], [0, z - 0.4]], y);
    }
  }
}

export function buildGeo(b: MeshBuilder, lod: number) {
  const g = geoMats();
  K ??= kit(g);
  const s1 = lod < 2 ? SignAtlas.create(SIGNS) : null;
  towerOne(b, g, K, s1);
  b.at(T2[0], 0, T2[1], 0, () => towerTwo(b, g, K!, s1));
  podiumFront(b, g, K);
  undercroft(b, g.m, s1);
  if (s1) b.add(s1.mesh());
}
