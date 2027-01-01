import type { CrowdSpot } from '../../../crowds/api';
import { M, Rng, S, Xf, lerp, scaleHex, sub, type G, type V } from '../../stretch/dress/geo';
import { roadLight } from '../../stretch/dress/props';
import type { Site } from '../../stretch/dress/site';
import { sweep } from '../../stretch/dress/trackside';
import { grow, type BedSpec, type TreeSpec } from './foliage';

// Straits View on skyline-glide, from the waterfront to the turn onto Central Boulevard.
export const SYSTEM = 'lookdev-stretch-straitsview';
/** The nine foliage files, bundled into one archive. */
export const ASSETS = 'lookdev/straitsview.pack.bin/';

/** Metres along the main route. The resurfaced street starts where the waterfront promenade ends. */
export const R0 = 3890, R1 = 4150;
/** Length over which the surface dissolves into the track's own at the far end. */
export const FADE = 14;

/** Straits View: three one-way lanes. They share the fixed width of the race corridor, `MARGIN` in from each kerb. */
export const LANES = 3, MARGIN = 1.1;

/** Stations along the route. */
export const AT = {
  street0: 3928, // just past the Marina Boulevard crossing
  turn0: 4090, turn1: 4140,
  // Surveyed markings, in metres along the route.
  paint0: 3932, box0: 4003, box1: 4019, approach: 4059, stop: 4099,
};
/** Surveyed rows of lane arrows. Before the yellow box they point ahead, after it to the right. */
export const ARROWS = [3941, 3978, 4023, 4039, 4054, 4071, 4085];
/** One surveyed lane line of Central Boulevard in world x, z; the others run parallel at 3.55 m. */
export const CENTRAL = { o: [9.8, 407.1], dir: [-0.8415, -0.5402], pitch: 3.55 };

/** Along the planted street the route's onlookers give way to groups placed in bays. The corner keeps its own crowd. */
export const OWN0 = 3924, OWN1 = 4062;

/** Bays where spectators stand behind barriers: [s0, s1, side]. +1 is left. */
export const BAYS: [number, number, 1 | -1][] = [
  [3934, 3946, 1], [3968, 3984, 1], [3986, 3998, -1], [4018, 4030, 1], [4048, 4060, 1],
];
/** True where the resurfaced street wholly covers the track's own road. `outside` is 0 anywhere inside the corridor. */
export const underRoad = (l: { s: number; y: number; offset: number; halfWidth: number }, y: number) =>
  l.s > R0 + 5 && l.s < R1 - FADE - 3 && Math.abs(l.offset) < l.halfWidth - 0.1 && Math.abs(y - l.y) < 1;
export const inBay = (s: number, side: number, pad = 0) => BAYS.some(([a, b, d]) => d === side && s > a - pad && s < b + pad);

export interface Probe {
  /** Free metres outside the barrier line before a building. */
  free(s: number, side: number): number;
  ground(x: number, z: number): number;
  /** True on a carriageway or on the branch across the lawn. */
  busy(x: number, z: number, r: number): boolean;
  /** True where the route has a collision wall. */
  walled(s: number, side: number): boolean;
  wall: { s0: number; s1: number; h: number } | null;
  /** Where the left barrier past the corner ends. */
  leftEnd?: number;
  /** True when the baked streetscape builds the verges, barriers, beds and crowd. */
  baked?: boolean;
  /** Draws the wall ride's ramp elsewhere when another layer replaces it. */
  apart?: (draw: () => void) => void;
  /** Draws the wall ride's face elsewhere when another layer replaces it. */
  faceApart?: (draw: () => void) => void;
  ramp: { s0: number; s1: number; d: number; hw: number; bl: number; br: number; at(u: number, x: number): number } | null;
}

export interface Dressed { trees: TreeSpec[]; beds: BedSpec[]; fans: CrowdSpot[] }

export const KERB = 0.16;
const UP: V = [0, 1, 0];
const POSES = ['cheer', 'cheer', 'clap', 'watch', 'photo', 'cheer', 'clap', 'watch'];

function face(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const n = (uy * vz - uz * vy) * toward[0] + (uz * vx - ux * vz) * toward[1] + (ux * vy - uy * vx) * toward[2];
  if (n >= 0) g.quadW(a, b, c, d, ao0, ao1); else g.quadW(b, a, d, c, ao0, ao1);
}

type BayKind = 'board' | 'guide' | 'banner' | 'slats' | 'ribbed' | 'plain';
/** Bays of the riding wall from its entry, with relative widths. The last ones are what the camera sees near its end. */
const WALL_BAYS: [BayKind, number][] = [
  ['guide', 0.9], ['board', 1.5], ['ribbed', 0.8], ['banner', 0.9], ['guide', 0.9], ['slats', 0.9],
  ['board', 1.5], ['plain', 0.9], ['ribbed', 0.8], ['guide', 0.9], ['banner', 0.8], ['board', 1.3], ['guide', 0.8],
];
/** Cladding of the bays: scanned surface and tint. */
const CLADDING: [number, number][] = [
  [M['concrete-board'], 0x85827b], [M['plaster-rough'], 0x9a948a], [M.panel, 0x5d6670], [M.concrete, 0x74726e], [M['timber-painted'], 0x8c8a84],
];
const FOOT = 1.0, BACK = 0.2;

/**
 * The wall ride as a temporary riding wall on steel trestles. Its outermost faces stay on the collision
 * line and the relief is cut back behind it, so nothing stands in a kart's way. A negative surface
 * parameter marks a face for weathering and holds the height of the ledge above it.
 */
function ridingWall(site: Site, s0: number, s1: number, h: number) {
  const R = site.route, side = -1, r = new Rng(77), top = h - 0.32;
  const Q = (s: number, y: number, o = 0) => R.out(s, side, o, y);
  const total = WALL_BAYS.reduce((t, b) => t + b[1], 0), DN: V = [0, -1, 0];
  let a = s0, boards = 0, flags = 0;
  WALL_BAYS.forEach(([kind, share], i) => {
    const L = ((s1 - s0) * share) / total, b = a + L, m = a + L / 2;
    site.at(a); const g = site.g('facade');
    const inward = sub(Q(m, 0, -1), Q(m, 0)), fwd = sub(Q(b, 0), Q(a, 0)), back: V = [-fwd[0], 0, -fwd[2]];
    const flat = (u0: number, u1: number, y0: number, y1: number, o: number, ao0 = 1, ao1 = 1) => face(g, Q(u0, y0, o), Q(u1, y0, o), Q(u1, y1, o), Q(u0, y1, o), inward, ao0, ao1);
    const worn = (ledge: number) => { g.par = -(1 + ledge); return g; };
    /** A block whose front lies `o` behind the riding line. */
    const block = (u0: number, u1: number, y0: number, y1: number, o: number, d = BACK, ao = 1) => {
      flat(u0, u1, y0, y1, o, ao * 0.85, ao);
      const par = g.par; g.par = 0;
      face(g, Q(u0, y0, o), Q(u0, y0, d), Q(u0, y1, d), Q(u0, y1, o), back, 0.55, 0.65);
      face(g, Q(u1, y0, o), Q(u1, y0, d), Q(u1, y1, d), Q(u1, y1, o), fwd, 0.55, 0.65);
      face(g, Q(u0, y1, o), Q(u1, y1, o), Q(u1, y1, d), Q(u0, y1, d), UP, 1, 0.8);
      face(g, Q(u0, y0, o), Q(u1, y0, o), Q(u1, y0, d), Q(u0, y0, d), DN, 0.4, 0.3);
      g.par = par;
    };
    const [mat, tint] = CLADDING[(i * 2) % CLADDING.length]!;
    const clad = (u0: number, u1: number, y0: number, y1: number, o: number, ledge = y1, surf = mat, col = tint) => {
      g.m(surf, scaleHex(col, r.r(0.88, 1.08))); worn(ledge); block(u0 + 0.025, u1 - 0.025, y0 + 0.02, y1 - 0.02, o);
    };
    const steel = (col = 0x3a3e42) => g.m(M['steel-dark'], col);
    /** A printed face in a raised steel frame, standing off the cladding at `from`. */
    const framed = (u0: number, u1: number, y0: number, y1: number, group: string, k: number, from: number, w = 0.09) => {
      steel(0x2e3236);
      block(u0 - w, u1 + w, y0 - w, y0, 0, from); block(u0 - w, u1 + w, y1, y1 + w, 0, from);
      block(u0 - w, u0, y0, y1, 0, from); block(u1, u1 + w, y0, y1, 0, from);
      g.img(site.img(group, k), 0.1, S.atlas, 0xc8c8c8); worn(y1); flat(u0, u1, y0, y1, 0.04, 0.9, 0.95);
    };
    const u0 = a + 0.2, u1 = b - 0.2, o = 0.13;

    // Plinth, backing and the steel posts between bays.
    g.m(M.concrete, scaleHex(0x6c6a65, r.r(0.9, 1.05))); worn(FOOT); block(a + 0.01, b - 0.01, -0.1, FOOT, 0, BACK, 0.9);
    g.flat(0x242424, 0.9); flat(a, b, FOOT, top, BACK, 0.6, 0.6);
    steel(0x565b60); worn(top); block(a, u0, FOOT, top, 0.01); block(u1, b, FOOT, top, 0.01);

    if (kind === 'board') {
      const y0 = r.r(2.2, 2.7), y1 = y0 + 2.5;
      clad(u0, m, FOOT, y0 - 0.2, o, y0); clad(m, u1, FOOT, y0 - 0.2, o - 0.03, y0);
      clad(u0, u1, y0 - 0.2, top, o + 0.01);
      framed(u0 + 0.4, u1 - 0.4, y0, y1, 'hoard', boards++, o);
    } else if (kind === 'guide') {
      clad(u0, u1, FOOT, 2.4, 0.08, 2.4, M['concrete-board'], 0x85827b); clad(u0, u1, 4.4, top, 0.1, top, M['concrete-board'], 0x85827b);
      framed(u0 + 0.2, u1 - 0.2, 2.55, 4.25, 'guide', 0, 0.12, 0.07);
    } else if (kind === 'banner') {
      clad(u0, u1, FOOT, 3.8, o); clad(u0, u1, 3.8, top, o - 0.04);
      const w = Math.min(0.72, (u1 - u0) / 4 - 0.25);
      for (const k of [1, -1]) framed(m + k * (w + 0.25) - w, m + k * (w + 0.25) + w, 1.8, 6.1, 'flag', flags++, o);
    } else if (kind === 'slats') {
      clad(u0, u1, FOOT, 4.3, 0.07, 4.3, M['plaster-rough'], 0x9a948a);
      for (let y = 4.4; y < top - 0.25; y += 0.38) { g.m(M.timber, scaleHex(0x8a6c50, r.r(0.85, 1.08))); worn(top); block(u0 + 0.03, u1 - 0.03, y, y + 0.3, 0.05); }
    } else if (kind === 'ribbed') {
      g.m(M.corrugated, 0x66707a); worn(top); flat(u0, u1, FOOT, top, 0.16, 0.8, 0.95);
      const n = Math.round((u1 - u0) / (site.hi ? 0.6 : 0.9)), p = (u1 - u0) / n;
      for (let k = 0; k < n; k++) { const c = u0 + (k + 0.5) * p; g.m(M.paint, scaleHex(0x7a828a, r.r(0.92, 1.05))); worn(top); block(c - 0.1, c + 0.1, FOOT, top, 0.03, 0.16); }
      steel(); block(u0, u1, 3.6, 3.75, 0.01, 0.16);
    } else {
      const cut = u0 + (u1 - u0) * r.r(0.38, 0.6), y = r.r(3.0, 4.0);
      clad(u0, cut, FOOT, y, 0.03, y, M.concrete, 0x8a867e); clad(cut, u1, FOOT, y + 0.9, 0.14, y + 0.9, M['concrete-board'], 0x76746f);
      clad(u0, cut, y, top, 0.13, top, M['concrete-board'], 0x807d77); clad(cut, u1, y + 0.9, top, 0.02, top, M.panel, 0x7c4a40);
    }
    // Coping and the back of the wall.
    steel(0x4a4e52);
    sweep(site, g, a, b, side, [[0, top], [0, h + 0.1], [0.6, h + 0.1], [0.6, -0.2]], 3.1);
    face(g, Q(a, top, 0), Q(b, top, 0), Q(b, top, BACK), Q(a, top, BACK), DN, 0.5, 0.4);
    g.glow(0xc8b8f0, 1.5); flat(a, b, h - 0.2, h - 0.12, -0.01);
    g.metal(0x6c7074, 0.5);
    g.barW(Q(a, h - 0.5, 0.6), Q(a, 0, 3.6), 0.14); g.barW(Q(a, 0.3, 0.6), Q(a, 0.3, 3.6), 0.14); g.barW(Q(a, 3, 0.6), Q(a, 3, 2.2), 0.1);
    g.m(M.concrete, 0x8a8884).barW(Q(a - 0.6, 0.4, 3.6), Q(a + 0.6, 0.4, 3.6), 0.8);
    a = b;
  });
  for (const [s, k] of [[s0, 1], [s1, -1]] as const) {
    site.at(s); const g = site.g('facade'), d = sub(Q(s - k, 0), Q(s, 0));
    g.m(S.hazard, 0xc8a020); face(g, Q(s, -0.1, 0), Q(s, -0.1, 0.6), Q(s, h + 0.1, 0.6), Q(s, h + 0.1, 0), d);
  }
}

export function buildStreet(site: Site, P: Probe): Dressed {
  const R = site.route, out: Dressed = { trees: [], beds: [], fans: [] };
  site.seed(3950);
  const r = site.rng, pr = new Rng(507);
  const pen = (s: number, layer: Parameters<Site['g']>[0], f?: Xf) => { site.at(s); const g = site.g(layer); if (f) g.f = f; return g; };
  const inward = (s: number, side: number): V => { const a = R.out(s, side, 0), b = R.out(s, side, -1); return [b[0] - a[0], 0, b[2] - a[2]]; };
  const onWall = (s: number, side: number, pad = 0) => side < 0 && !!P.wall && s > P.wall.s0 - pad && s < P.wall.s1 + pad;
  const open = (s: number, side: number) => P.walled(s, side) && !onWall(s, side);
  const planted = (s: number, side: number) => s > AT.street0 + 2 && s < OWN1 && open(s, side) && !inBay(s, side);
  const span = (a: number, b: number, side: number, e: number): [Xf, number] => {
    const p = R.out(a, side, e), q = R.out(b, side, e), m = lerp(p, q, 0.5), n = inward((a + b) / 2, side);
    return [Xf.facing(m, n[0], n[2]), Math.hypot(q[0] - p[0], q[2] - p[2])];
  };
  const seat = (s: number, side: number, e: number) => { const f = R.face(s, side, e); f.o[1] = Math.max(P.ground(f.o[0], f.o[2]), f.o[1] + (s < OWN1 + 30 ? KERB - 0.02 : 0)); return f; };

  // ---- Kerbs, verges and footways beside the street.
  const own = !P.baked;
  const depth = (s: number, side: number) => (side > 0 ? Math.max(1, Math.min(7, P.free(s, side) + 0.3)) : 5);
  for (const side of [1, -1]) {
    const end = side > 0 ? 4094 : 4045;
    for (let s = AT.street0; s < end; s += 1) {
      if (!open(s + 0.5, side)) continue;
      const g = pen(s, 'barrier');
      g.m(M.paint, scaleHex(Math.round(s) % 2 ? 0xb8b6ae : 0x2e2e30, r.r(0.88, 1.03)), 0, 0.7);
      sweep(site, g, s, s + 1, side, [[0, -0.15], [0, KERB - 0.03], [0.03, KERB], [0.22, KERB]], 1, [0.55, 0.95, 1, 1]);
    }
    if (own) for (let s = AT.street0; s < end; s += 2) {
      if (!open(s + 1, side)) continue;
      const g = pen(s, 'ground'), b = s + 2, at = (q: number, o: number, h = KERB - 0.01) => R.out(q, side, o, h);
      const va = Math.min(3.4, depth(s, side)), vb = Math.min(3.4, depth(b, side));
      if (inBay(s + 1, side)) g.m(M.paving, 0x8a8780); else g.m(M.soil, 0x4e4032);
      face(g, at(s, 0.2), at(b, 0.2), at(b, vb), at(s, va), UP, 0.8, 0.8);
      g.m(side > 0 ? M.paving : M.foliage, side > 0 ? 0x8a8780 : 0x55663a);
      const da = Math.max(va, depth(s, side)), db = Math.max(vb, depth(b, side));
      if (da > va + 0.05) face(g, at(s, va), at(b, vb), at(b, db, -0.02), at(s, da, -0.02), UP);
      const n = inward(s, side);
      face(g, at(s, da, -0.4), at(b, db, -0.4), at(b, db, -0.02), at(s, da, -0.02), [-n[0], 0, -n[2]]);
    }
  }

  // ---- Hedges and tree rows.
  if (own) for (const side of [1, -1]) {
    let run: number[] = [];
    const flush = () => {
      if (run.length > 2) {
        const w = side > 0 ? Math.max(1.0, Math.min(2.2, Math.min(...run.map((s) => P.free(s, side))) - 1.5)) : 2.2;
        const edge = (o: number) => run.map((s) => R.out(s, side, o, KERB - 0.03));
        out.beds.push({ kind: 'hedge', height: side > 0 ? 0.85 : 0.95, inner: edge(0.3), outer: edge(0.3 + w), at: run[0]! });
        if (side < 0 || Math.min(...run.map((s) => P.free(s, side))) > 5) out.beds.push({ kind: 'broad', height: 0.7, inner: edge(0.3 + w), outer: edge(1.5 + w), at: run[0]! });
      }
      run = [];
    };
    for (let s = AT.street0; s <= OWN1 + 2; s += 2) { if (planted(s, side) && planted(s + 1, side)) run.push(s); else flush(); }
    flush();
  }
  let seed = 1;
  const tree = (s: number, side: number, e: number, h: number, crown: number, clear: number, lean: number) => {
    const p = R.out(s, side, e, KERB - 0.05), n = inward(s, side);
    if (P.busy(p[0], p[2], 1.5)) return;
    p[1] = Math.max(p[1], P.ground(p[0], p[2]));
    out.trees.push(grow(p, h, crown, clear, pr.p(0.5) ? 'tree' : 'tree2', [n[0] * lean, 0, n[2] * lean], seed++, s));
  };
  for (let s = AT.street0 + 4; s < 4100; s += pr.r(8.5, 10.5)) {
    const room = P.free(s, 1);
    if (room < 3.5) continue;
    const bay = inBay(s, 1, 1) || s > OWN1, e = bay ? Math.min(room - 1, 5.2) : Math.min(2.4, room - 1);
    if (bay && e < 4.5) continue;
    tree(s, 1, e, pr.r(13, 15.5), Math.min(pr.r(4.3, 5.0), (room - e) * 0.8 + 2), pr.r(6.2, 7), bay ? 3 : 2.4);
  }
  for (let s = (P.wall?.s1 ?? AT.street0) + 3; s < 4084; s += pr.r(8.5, 10.5)) {
    // Crowns lift toward the corner so the turn stays in view.
    const late = s > 4048, bay = inBay(s, -1, 1) || s > OWN1;
    tree(s, -1, bay ? 5.5 : 2.6, late ? pr.r(17, 19) : pr.r(13.5, 15.5), pr.r(4.8, 5.5), late ? 10 : pr.r(6.2, 7), bay ? 4 : 3.6);
  }
  for (let s = 4090; s < 4112; s += 11) tree(s, -1, 9, pr.r(16, 18), 5, 9, 2);
  // Beside the branch the row steps back behind it.
  for (let s = 4012; s < 4046; s += 9) tree(s, -1, 6 + (s - 4012) * 0.36, pr.r(14, 16), 5.5, 6.5, 3);
  // Trees behind the wall ride, their crowns reaching over it.
  if (P.wall) for (let s = AT.street0 + 6; s < P.wall.s1; s += 10) tree(s, -1, 5, pr.r(16, 18), 5.8, 9.5, 4);

  // ---- Race barriers where people watch.
  const barrier = (a0: number, b0: number, side: number, heavy: boolean) => {
    // The padded nose at the fork stays either way.
    if (!own && !(side < 0 && a0 === 4045)) return;
    const n = Math.max(1, Math.round((b0 - a0) / 3)), L = (b0 - a0) / n;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * L, b = a + L;
      if (!open(a + L / 2, side)) continue;
      const g = pen(a, 'barrier'), [f, w] = span(a, b, side, 0); g.f = f;
      const h = w / 2;
      if (heavy) {
        g.m(M.paint, scaleHex(Math.floor(i / 2) % 2 ? 0xc4c4c0 : 0x9c302a, r.r(0.92, 1.04)), 0, 0.7);
        sweep(site, g, a + 0.02, b - 0.02, side, [[0, -0.1], [0, 0.25], [0.08, 0.4], [0.12, 0.95], [0.18, 1.0], [0.5, 1.0], [0.56, 0.95], [0.6, -0.1]], 1.6, [0.5, 0.8, 0.9, 1, 1, 1, 0.9, 0.6]);
        if (i % 4 === 1) g.img(site.img('board', (i >> 2) + (side > 0 ? 0 : 2)), 0.1, S.atlas, 0xc8c8c8).panel(-1.1, 0.45, 1.1, 0.93, -0.08);
        continue;
      }
      g.m(M.concrete, scaleHex(0xa8a6a0, r.r(0.92, 1.04)));
      sweep(site, g, a + 0.01, b - 0.01, side, [[0, -0.1], [0, 0.22], [0.1, 0.38], [0.16, 0.9], [0.4, 0.9], [0.46, 0.38], [0.56, 0.22], [0.56, -0.1]], 3.1, [0.5, 0.85, 0.9, 1, 1, 0.9, 0.8, 0.5]);
      if ((i + (side > 0 ? 0 : 1)) % 3 !== 2) {
        g.flat(0x262626).bx(-h + 0.12, 0.36, -0.1, h - 0.12, 0.98, -0.07);
        g.img(site.img('board', Math.floor(a0) + (i >> 1)), 0.1, S.atlas, 0xc8c8c8).panel(-h + 0.14, 0.38, h - 0.14, 0.96, -0.065);
      }
      // Debris fence.
      g.metal(0x7c8288, 0.55);
      g.rod([h, 0.8, -0.3], [h, 3.0, -0.3], 0.04, 5);
      g.bar([h, 3.0, -0.3], [h, 3.5, 0.1], 0.06);
      for (const [y, z] of [[3.0, -0.3], [3.5, 0.1], [1.1, -0.3]] as const) g.bar([-h, y, z], [h, y, z], 0.03);
      if (site.hi) {
        for (let y = 1.4; y < 3; y += 0.32) g.bar([-h, y, -0.3], [h, y, -0.3], 0.012);
        for (let x = -h + 0.3; x < h - 0.1; x += 0.3) g.bar([x, 1.1, -0.3], [x, 3.0, -0.3], 0.012);
      } else for (let y = 1.6; y < 3; y += 0.5) g.bar([-h, y, -0.3], [h, y, -0.3], 0.015);
    }
  };
  for (const [a, b, side] of BAYS) {
    barrier(a, b, side, false);
    for (let s = a + 0.6; s < b - 0.4; s += r.r(0.65, 0.95)) for (let row = 0; row < 3; row++) {
      const e = 1.3 + row * 0.85 + r.r(-0.1, 0.15);
      if (e > P.free(s, side) - 0.4 || r.p(0.12 + row * 0.2)) continue;
      const f = seat(s + row * 0.3, side, e), p = f.o;
      out.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading((side > 0 ? -0.3 : 0.3) + r.r(-0.3, 0.3)), pose: r.pick(POSES) });
    }
  }
  barrier(R0, AT.street0, 1, false);
  barrier(R0, P.wall?.s0 ?? AT.street0, -1, false);
  barrier(OWN1, AT.turn0, 1, false); barrier(OWN1, R1, -1, false);
  barrier(AT.turn0, P.leftEnd ?? R1, 1, true);
  for (let s = AT.turn0 + 4, i = 0; s < R1 - 4; s += 1.5, i++) {
    const g = pen(s, 'barrier');
    g.m(M.paint, scaleHex(i % 2 ? 0xc8c8c4 : 0xa82c28, r.r(0.9, 1.03)), 0, 0.75);
    sweep(site, g, s, s + 1.5, -1, [[-1.0, 0.035], [-0.45, 0.08], [0, 0.12]], 1.5);
  }

  // ---- Signs and banners.
  const sign = (s: number, side: number, e: number, group: string, i: number, w: number, h: number, y: number, back = 30) => {
    const p = R.out(s, side, e), c = R.p(s - back, 0), g = pen(s, 'barrier', Xf.facing(p, c[0] - p[0], c[2] - p[2]));
    g.metal(0x808488, 0.5); for (const x of [-w * 0.35, w * 0.35]) g.rod([x, -0.3, -0.06], [x, y + h, -0.06], 0.045, 6);
    g.flat(0x3a3c3e).bx(-w / 2, y, -0.04, w / 2, y + h, 0);
    g.img(site.img(group, i), 0.3, S.atlas, 0xd0d0d0).panel(-w / 2 + 0.03, y + 0.03, w / 2 - 0.03, y + h - 0.03, 0.005);
  };
  for (let s = AT.turn0 + 12; s < AT.turn1; s += 12) sign(s, 1, 1.1, 'chev', 0, 3.4, 0.8, 1.5, 26);
  sign(4001, -1, 1.6, 'chev', 0, 2.6, 0.62, 1.5);
  [150, 100, 50].forEach((d, i) => sign(AT.turn0 - d, 1, 1.0, 'dist', i, 1.1, 0.82, 1.4));
  // Padded nose where the branch forks off.
  barrier(4045, own ? 4062 : 4052, -1, true);
  const flag = (s: number, side: number, i: number) => {
    const g = pen(s, 'barrier', seat(s, side, 0.9));
    g.metal(0x9aa0a6, 0.5).cyl(0, -0.2, 0, 0.06, 6.2, 8, 0.04);
    g.in(g.f.at(0, 0, 0, Math.PI / 2), () => {
      g.metal(0x9aa0a6, 0.5).rod([0, 5.8, 0], [1.0, 5.8, 0], 0.02, 4); g.rod([0, 3.0, 0], [1.0, 3.0, 0], 0.02, 4);
      g.img(site.img('flag', i), 0.2, S.atlas, 0xc0c0c0).grid(4, 4, (u, v) => [0.1 + u * 0.9, 3.05 + v * 2.7, Math.sin(u * 5 + v * 3) * 0.04]);
      g.grid(4, 4, (u, v) => [1.0 - u * 0.9, 3.05 + v * 2.7, Math.sin((1 - u) * 5 + v * 3) * 0.04 - 0.005]);
    });
  };
  BAYS.forEach(([a, b, side], i) => { flag(a + 0.2, side, i); if (b - a > 13) flag(b - 0.2, side, i + 1); });
  for (let s = OWN1 + 8, i = 0; s < R1 - 6; s += 22, i++) flag(s, -1, i);

  // ---- Street lights, staggered as along the route before.
  [[3896, 1], [3936, 1], [3966, 1], [3983, -1], [4012, 1], [4042, 1], [4094, -1], [4134, 1]].forEach(([s, side]) => roadLight(site, pen(s!, 'barrier', seat(s!, side!, 1.0)), 8.5));

  if (P.wall) { const w = P.wall, draw = () => ridingWall(site, w.s0, w.s1, w.h); if (P.faceApart) P.faceApart(draw); else draw(); }
  const ride = () => {
  if (P.ramp) {
    const m = P.ramp, g = pen(m.s0, 'facade'), N = 8;
    const xs = [-m.hw - m.br, -m.hw - m.br / 2, -m.hw, 0, m.hw, m.hw + m.bl / 2, m.hw + m.bl];
    const pt = (u: number, x: number, lift = 0.03) => R.p(m.s0 + (m.s1 - m.s0) * u, m.d + x, m.at(u, x) + lift);
    g.m(S.asphalt, 0x5a5a5a);
    for (let i = 0; i < N; i++) for (let j = 0; j < xs.length - 1; j++) if (xs[j + 1]! > xs[j]!) face(g, pt(i / N, xs[j]!), pt(i / N, xs[j + 1]!), pt((i + 1) / N, xs[j + 1]!), pt((i + 1) / N, xs[j]!), UP);
    const fwd = sub(pt(1, 0), pt(0, 0));
    g.m(M.concrete, 0x6a6a68);
    for (let j = 0; j < xs.length - 1; j++) if (xs[j + 1]! > xs[j]!) face(g, R.p(m.s1, m.d + xs[j]!, 0), R.p(m.s1, m.d + xs[j + 1]!, 0), pt(1, xs[j + 1]!), pt(1, xs[j]!), fwd);
    // Painted guide chevrons on the ramp.
    g.m(M.paint, 0xc8c0e0, 0.2);
    for (const u of [0.35, 0.7]) for (const k of [-1, 1]) face(g, pt(u - 0.15, k * 1.4, 0.05), pt(u - 0.05, k * 1.4, 0.05), pt(u + 0.15, 0, 0.05), pt(u + 0.05, 0, 0.05), UP);
  }
  };
  if (P.apart) P.apart(ride); else ride();
  return out;
}
