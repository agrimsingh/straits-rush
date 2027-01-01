import { fanBack, keepsClear, tentBack } from '../../world/roads/iterate/cross-fit/plan';
import { clearanceMask, type Track } from '../../sim/track';
import type { CrowdSpot } from '../../world/crowds/api';
import { pos, tally, type Extras } from './festive';
import { SIGN, at, child, frame, mix, P, up, v3, type F, type Mesh, type V } from './kit';
import { bin, pick, rng } from './props';
import { person, type Site } from './street';

/** Stretches of the main route that authored lookdev dressing owns. */
export const OWNED: [number, number][] = [[390, 975], [1740, 2040]];
export const owned = (s: number) => OWNED.some(([a, b]) => s > a && s < b);

const CLOTH = [0x8a3a32, 0x2c3c48, 0xa8843c, 0x3c5448];
const STEEL = 0x9a9c9e, DARK = 0x2a2c2e;
const yawOf = (f: F) => Math.atan2(f.s, f.c);
const both = (g: Mesh, a: V, b: V, c: V, d: V) => { g.quad(a, b, c, d); g.quad(b, a, d, c); };

/** White peaked marquee with a valance, a trestle table and a lamp under the roof. Open side faces +z. */
function marquee(g: Mesh, f: F, k: number, rich: boolean, food = false) {
  const W = 1.7, H = 2.5, A = (x: number, y: number, z: number) => at(f, x, y, z), cloth = CLOTH[k % CLOTH.length];
  g.contact(A(0, 0, 0), 2.6, 2.6, yawOf(f), 0.55);
  const C: [number, number][] = [[-W, W], [W, W], [W, -W], [-W, -W]];
  for (const [x, z] of C) {
    g.m(STEEL, P.iron).beam(A(x, 0, z), A(x, H, z), 0.06, 0.06, rich ? 4 : 3);
    g.m(0x6a665e, P.awning).prism(f, x, 0, z, 0.34, 0.22, 0.34, 0.08, 0.7);
  }
  // Tensioned roof, curving in toward the peak.
  const prof: [number, number][] = rich ? [[1, 0], [0.72, 0.22], [0.46, 0.55], [0.24, 0.98], [0.08, 1.45], [0.01, 1.75]] : [[1, 0], [0.6, 0.36], [0.28, 0.9], [0.02, 1.7]];
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = C[i], [x1, z1] = C[(i + 1) % 4];
    g.m(0xc8c6c0, P.awning, 0.08);
    for (let j = 0; j < prof.length - 1; j++) {
      const [s0, h0] = prof[j], [s1, h1] = prof[j + 1], q = [A(x0 * s0, H + h0, z0 * s0), A(x1 * s0, H + h0, z1 * s0), A(x1 * s1, H + h1, z1 * s1), A(x0 * s1, H + h1, z0 * s1)];
      g.quad(q[0], q[1], q[2], q[3]); g.quad(q[1], q[0], q[3], q[2], undefined, 0.8, 0.8);
    }
    const v = i ? 0.3 : 0.45; g.m(cloth, P.awning, 0.1); both(g, A(x0, H - v, z0), A(x1, H - v, z1), A(x1, H, z1), A(x0, H, z0));
  }
  g.m(0xb8b4ac, P.awning, 0.1); both(g, A(-W, 0.05, -W), A(W, 0.05, -W), A(W, H - 0.3, -W), A(-W, H - 0.3, -W));
  g.sign(food ? k % 6 : SIGN.race + (k % SIGN.raceN), 0.7).panel(f, 0, H - 0.42, W + 0.02, 2.2, 0.39);
  const keep = g.fill; g.fill = 1.3;
  g.m(0xfff0dc, P.glow, 5).box(f, 0, H + 0.1, 0, 0.8, 0.06, 0.12, 1, 2);
  // Trestle table with a skirt.
  g.m(cloth, P.awning, 0.05).box(f, 0, 0.08, 0.9, 2.4, 0.72, 0.7, 0.7, 0);
  g.m(0xc8c4bc, P.lacquer).box(f, 0, 0.8, 0.9, 2.46, 0.04, 0.76);
  if (food) {
    g.m(STEEL, P.iron).box(f, -0.5, 0.84, 0.9, 0.9, 0.18, 0.5);
    g.m(0x8a4a24, P.lacquer, 0.2).box(f, -0.5, 1.02, 0.9, 0.8, 0.03, 0.4, 1, 1);
    g.m(0xe8e4dc, P.lacquer, 0.1); for (let i = 0; i < 3; i++) g.shell(A(0.4 + i * 0.25, 0.84, 0.9), [[0.1, 0], [0.12, 0.2], [0.01, 0.2]], 8);
  } else for (let i = 0; i < 4; i++) g.m(i % 2 ? 0x3a5a7a : 0xc8a050, P.lacquer, 0.05).box(f, -0.9 + i * 0.6, 0.84, 0.9, 0.36, 0.1 + (i % 3) * 0.05, 0.3, 1, 1);
  if (rich) { g.m(0x3a4a5a, P.lacquer).prism(f, 1.1, 0, -1.1, 0.7, 0.45, 0.45, 0.04, 0.7); g.m(0xd8d8d4, P.lacquer).box(f, 1.1, 0.45, -1.1, 0.72, 0.08, 0.47); }
  g.fill = keep;
}

/** Feather flag on a weighted cross foot. The cloth lies in the frame's xy plane. */
function feather(g: Mesh, f: F, k: number, rich: boolean) {
  g.contact(at(f, 0, 0, 0), 0.5);
  g.m(DARK, P.iron); g.box(f, 0, 0, 0, 0.9, 0.05, 0.08, 1, 1); g.box(f, 0, 0, 0, 0.08, 0.05, 0.9, 1, 1);
  const n = rich ? 10 : 6, H = 3.0, y0 = 0.9;
  const spine = (t: number) => 0.75 * Math.pow(Math.max(0, t - 0.6) / 0.4, 2.2) * 0.9;
  const edge = (t: number) => Math.max(spine(t) + 0.02, 0.62 + 0.2 * Math.sin(t * 2.6));
  const P_ = (t: number, u: number): V => { const x = spine(t) + (edge(t) - spine(t)) * u; return at(f, x, y0 + t * H - u * 0.25 * (1 - t), 0.07 * Math.sin(t * 7 + k) * u); };
  g.m(DARK, P.iron).beam(at(f, 0, 0, 0), P_(0, 0), 0.035, 0.035, 3);
  for (let i = 0; i < n; i++) g.beam(P_(i / n, 0), P_((i + 1) / n, 0), 0.03, 0.03, 3);
  g.m(CLOTH[k % CLOTH.length], P.fabric, 0.22);
  for (const s of [1, -1]) {
    const i0 = g.pos.length / 3, nn: V = [f.s * s, 0, f.c * s];
    for (let i = 0; i <= n; i++) { g.vert(P_(i / n, 0), nn, 0, i / n); g.vert(P_(i / n, 1), nn, 1, i / n); }
    for (let i = 0; i < n; i++) { const a = i0 + i * 2; if (s > 0) g.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else g.idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
  }
}

/** Pair of printed banners on a slim pole. */
function poleBanner(g: Mesh, f: F, k: number) {
  const o = at(f, 0, 0, 0);
  g.contact(o, 0.5);
  g.m(0x55585a, P.stone).prism(f, 0, -0.2, 0, 0.6, 0.5, 0.6, 0.06, 0.7);
  g.m(DARK, P.iron).shell(o, [[0.07, 0.3], [0.05, 5.6], [0.01, 5.7]], 6);
  for (const y of [2.9, 5.3]) g.beam(at(f, -0.85, y, 0), at(f, 0.85, y, 0), 0.04, 0.04, 3);
  g.m(CLOTH[k % CLOTH.length], P.fabric, 0.25);
  for (const x of [-0.47, 0.47]) { g.panel(f, x, 2.92, 0.01, 0.7, 2.36); g.panel(f, x, 2.92, -0.01, 0.7, 2.36, -1); }
}

/** Extinguishers on a stand. */
function extinguishers(g: Mesh, f: F) {
  g.contact(at(f, 0, 0, 0), 0.6);
  g.m(DARK, P.iron).box(f, 0, 0, 0, 0.7, 0.05, 0.4, 1, 1);
  for (const x of [-0.3, 0.3]) g.beam(at(f, x, 0, -0.15), at(f, x, 1.5, -0.15), 0.03, 0.03, 3);
  g.m(0x9a2e26, P.lacquer, 0.15).box(f, 0, 1.2, -0.15, 0.6, 0.3, 0.03);
  for (const x of [-0.14, 0.14]) {
    g.m(0xa82a22, P.lacquer, 0.08).shell(at(f, x, 0.3, 0), [[0.08, 0], [0.09, 0.45], [0.03, 0.55]], 8);
    g.m(0x151515).beam(at(f, x, 0.85, 0), at(f, x, 0.95, 0), 0.04, 0.04, 3);
  }
}

/** Marshal post: a small shelter with a signal lamp, a board and extinguishers. */
function marshalPost(g: Mesh, f: F, site: Site) {
  g.contact(at(f, 0, 0, 0), 1.8, 1.4, yawOf(f), 0.6);
  g.m(0x8a8884, P.stone).prism(f, 0, -0.3, 0, 2.2, 0.6, 1.6, 0.05, 0.7);
  g.m(0xc8c6c0, P.lacquer, 0.08).box(f, 0, 0.3, -0.72, 2.1, 2.2, 0.08, 0.8, 1);
  g.m(0x8a3a32, P.lacquer, 0.1).box(f, 0, 0.3, 0.72, 2.1, 0.9, 0.08, 0.8, 1);
  g.m(STEEL, P.iron); for (const x of [-1.02, 1.02]) g.beam(at(f, x, 0.3, 0.72), at(f, x, 2.5, 0.72), 0.06);
  g.m(0xb8b6b0, P.iron).hexa([at(f, -1.25, 2.5, -0.95), at(f, 1.25, 2.5, -0.95), at(f, 1.25, 2.6, 1.0), at(f, -1.25, 2.6, 1.0)], [at(f, -1.25, 2.6, -0.95), at(f, 1.25, 2.6, -0.95), at(f, 1.25, 2.7, 1.0), at(f, -1.25, 2.7, 1.0)]);
  g.sign(SIGN.marshal, 0.8).panel(f, 0, 0.55, 0.77, 1.8, 0.4);
  g.m(0xfff0dc, P.glow, 4).box(f, 0, 2.48, 0, 0.7, 0.05, 0.1, 1, 2);
  g.m(DARK, P.iron).box(f, 0.8, 1.2, 0.6, 0.4, 0.5, 0.15);
  g.m(0x40e080, P.glow, 4).panel(f, 0.8, 1.3, 0.68, 0.28, 0.3);
  extinguishers(g, child(f, 1.7, 0, 0.2, 0));
  person(site, at(f, -0.2, 0.3, 0.1), [f.s, f.c], 'watch', undefined, 'staff');
}

/** Stacked cones beside a bin and a cable protector. */
function clutter(g: Mesh, f: F, k: number) {
  if (k % 3 === 0) { bin(g, at(f, -0.4, 0, 0)); g.m(0x2a4a6a, P.lacquer).prism(f, 0.4, 0, 0, 0.6, 1.0, 0.65, 0.05, 0.7); g.m(0x22384e, P.lacquer).box(f, 0.4, 1.0, 0.02, 0.64, 0.06, 0.72); g.contact(at(f, 0.4, 0, 0), 0.6); return; }
  if (k % 3 === 1) { extinguishers(g, f); return; }
  for (let i = 0; i < 3; i++) {
    const o = at(f, -0.5 + i * 0.5, 0, (i % 2) * 0.2);
    g.contact(o, 0.35);
    g.m(DARK).box(f, -0.5 + i * 0.5, 0, (i % 2) * 0.2, 0.36, 0.04, 0.36, 1, 1);
    g.m(0xc85a24, P.lacquer, 0.1).shell(o, [[0.14, 0.04], [0.1, 0.3]], 8); g.shell(o, [[0.075, 0.46], [0.035, 0.7], [0.005, 0.7]], 8);
    g.m(0xd8d8d4, P.glow, 0.25).shell(o, [[0.1, 0.3], [0.075, 0.46]], 8);
  }
  g.m(0x1c1c1c).beam(at(f, -2, 0.03, -0.6), at(f, 2, 0.03, -0.6), 0.05, 0.05, 3);
}

/** Road column with a single LED head. Returns the head. */
function roadLamp(g: Mesh, f: F, H = 8.5): V {
  const o = at(f, 0, 0, 0);
  g.contact(o, 0.5);
  g.m(0x8a8e92, P.iron).shell(up(o, -0.3), [[0.17, 0], [0.14, 0.9], [0.11, 1.1], [0.07, H]], 8);
  const arm = [at(f, 0, H - 0.4, 0), at(f, 0, H, 0.5), at(f, 0, H + 0.15, 2.0)];
  g.beam(arm[0], arm[1], 0.09, 0.09, 3); g.beam(arm[1], arm[2], 0.09, 0.09, 3);
  g.m(0x7a7e82, P.iron).box(f, 0, H + 0.1, 2.3, 0.34, 0.1, 0.8);
  g.m(0xfff4e8, P.glow, 6).box(f, 0, H + 0.05, 2.3, 0.26, 0.05, 0.66, 1, 2);
  return at(f, 0, H, 2.3);
}

export interface EventOut { crowds: { id: string; spots: CrowdSpot[] }[]; hedges: { species: string; points: V[]; flip: boolean }[] }

type Run = [number, number, 1 | -1];
/** Loose groups of spectators where the kit has no line. */
const FANS: Run[] = [
  [2, 38, 1], [128, 176, 1], [150, 196, -1], [214, 284, 1], [300, 370, -1], [318, 380, 1],
  [1112, 1180, 1], [1236, 1300, -1], [1300, 1370, 1], [1420, 1490, -1], [1560, 1610, -1], [1622, 1650, 1], [1680, 1725, -1],
  [2204, 2236, -1], [2244, 2296, 1],
];
/** Marquees: [s, side, count, food]. */
const TENTS: [number, 1 | -1, number, boolean][] = [[60, 1, 3, false], [30, -1, 2, false], [222, 1, 3, true], [262, 1, 2, false], [1000, -1, 3, true], [1150, -1, 2, true], [1520, -1, 3, false], [1440, -1, 2, false], [2270, 1, 2, false]];
const MARSHALS: [number, 1 | -1][] = [[140, 1], [290, -1], [1012, 1], [1190, -1], [1470, 1], [1615, 1], [2225, 1]];
const HEDGES: Run[] = [[1036, 1046, -1], [1100, 1112, 1], [1210, 1262, 1], [1300, 1370, -1], [1376, 1396, 1], [1626, 1656, -1], [1660, 1676, -1], [2262, 2296, -1], [200, 212, 1], [352, 384, -1]];

/** Race-day dressing outside the authored stretches: marquees, flags, marshal posts, spectators and roadside hedges. */
export function eventDressing(meshAt: (s: number) => Mesh, track: Track, site: Site, x: Extras, taken: (s: number, side: number) => boolean): EventOut {
  const rich = site.rich, R = rng(77), mask = clearanceMask(track), L = track.data.paths[0].length;
  const out: EventOut = { crowds: [], hedges: [] }, mine: [number, number, number][] = [];
  const wrap = (s: number) => ((s % L) + L) % L;
  const edge = (s: number, side: number) => { const q = track.sampleAt(0, wrap(s)); return q.halfWidth + (side > 0 ? q.shoulderL : q.shoulderR); };
  const pt = (s: number, side: number, e: number, h = 0) => v3(track.pointAt(0, wrap(s), side * (edge(s, side) + e), h));
  const open = (p: V, r: number) => !site.occupied(p[0], p[2]) && !site.tree?.(p[0], p[2]) && (site.free?.(p[0], p[1], p[2], r) ?? true)
    && !mine.some(([a, b, c]) => Math.hypot(a - p[0], b - p[2]) < c + r);
  /** Frame beside the road facing it, or null. */
  const spot = (s: number, side: number, e: number, r: number, turn = 0): F | null => {
    if (owned(wrap(s)) || keepsClear(wrap(s), side, e, rich)) return null;
    const p = pt(s, side, e);
    if (mask.distance(p[0], p[2], 12) < Math.min(e, r + 0.9) - 0.2 || !open(p, r)) return null;
    const y = site.ground(p[0], p[2], p[1]);
    if (Math.abs(y - p[1]) > 0.8) return null;
    p[1] = y;
    const c = v3(track.pointAt(0, wrap(s), 0));
    mine.push([p[0], p[2], r]);
    return frame(p, Math.atan2(c[0] - p[0], c[2] - p[2]) + turn);
  };
  const near = (s: number, side: number, es: number[], r: number, turn = 0) => { for (const d of [0, 3, -3, 6, -6, 10]) for (const e of es) { const f = spot(s + d, side, e, r, turn); if (f) return f; } return null; };
  const pen = (s: number) => { const g = meshAt(wrap(s)); g.cover = 0; g.fill = 0.55; return g; };
  // Turned toward approaching drivers.
  const toward = (side: number, a = 0.9) => -side * a;

  // Softer road lighting on the Kreta Ayer sweep, in place of the kit's poles.
  [978, 1000, 1022, 1044].forEach((s, i) => {
    const side = i % 2 ? -1 : 1, f = near(s, side, [1.6, 2.2], 0.4) ?? near(s, -side, [1.6, 2.2], 0.4);
    const to = v3(track.pointAt(0, s, 0));
    const head = f ? roadLamp(pen(s), f) : up(to, 9);
    if (f) tally(x, 'sweepLamps');
    x.fixtures.push({ position: head, target: mix([head[0], to[1], head[2]], to, 0.8), lux: 0.65, range: 26, cone: 1.15, color: 0xfff0e4 });
    if (i % 2 === 0) x.lights.push({ position: pos(head), preset: 'street', color: 0xfff0e4, intensity: 30, range: 24 });
  });
  if (!site.skip) for (let s = 870; s < 970; s += 25) x.fixtures.push({ position: v3(track.pointAt(0, s, 0, 9)), target: v3(track.pointAt(0, s, 0)), lux: 0.7, range: 26 });

  for (const [s, side] of MARSHALS) {
    const f = near(s, side, [2.6, 3.4], 1.6, toward(side, 0.3));
    if (f) { marshalPost(pen(s), f, site); tally(x, 'marshalPosts'); }
  }
  TENTS.forEach(([s, side, n, food], k) => {
    const back = tentBack(s, side, rich) || (taken(s, side) ? 9 : 7.5);
    for (let i = 0; i < n; i++) {
      const f = near(s + i * 4.2, side, [back, back + 2, back - 1.5], 2.0);
      if (!f) continue;
      marquee(pen(s), f, food ? k + i : k, rich, food); tally(x, 'marquees');
      person(site, at(f, 0.3, 0, 0.1), [f.s, f.c], 'work', undefined, food ? 'hawker' : 'staff');
      if (food) for (const dx of [-0.7, 0.5]) person(site, at(f, dx, 0, 2.1 + R() * 0.4), [-f.s, -f.c], dx < 0 ? 'queue' : 'browse');
      if (i === 0 && (rich || k % 2 === 0)) x.lights.push({ position: pos(at(f, 0, 2.6, 2.2)), preset: 'shop', intensity: 14, range: 12 });
    }
  });

  // Flags and pole banners along the start straight and before the big corners.
  let k = 0;
  for (const [a, b, side, gap] of [[0, 120, 1, 16], [8, 120, -1, 16], [130, 380, 1, 30], [145, 380, -1, 30], [985, 1030, -1, 15], [1130, 1180, -1, 16], [1250, 1380, 1, 32], [1265, 1380, -1, 32], [1490, 1560, -1, 15], [1600, 1720, -1, 40], [2210, 2300, 1, 18]] as [number, number, 1 | -1, number][]) {
    for (let s = a; s < b; s += gap, k++) {
      if (!rich && k % 3 === 2) continue;
      const f = near(s, side, taken(s, side) ? [1.3, 6.5] : [2.0, 3.0], 0.4, toward(side, 1.1));
      if (!f) continue;
      if (k % 3 === 0) { poleBanner(pen(s), f, k / 3); tally(x, 'poleBanners'); } else { feather(pen(s), f, k, rich); tally(x, 'featherFlags'); }
    }
  }
  for (let s = 20, i = 0; s < L; s += rich ? 38 : 60, i++) {
    const side = i % 2 ? 1 : -1;
    if (owned(s) || taken(s, side) || (s > 2040 && s < 2210)) continue;
    const f = near(s, side, [2.2], 0.9);
    if (f) { clutter(pen(s), f, i >> 1); tally(x, 'clutter'); }
  }

  FANS.forEach(([a, b, side], i) => {
    const spots: CrowdSpot[] = [];
    for (let s = a + R() * 4; s < b;) {
      const n = 4 + Math.floor(R() * 8);
      for (let j = 0; j < n && s < b; j++) {
        const second = j % 3 === 2, u = second ? s - 0.5 : s, e = (second ? 2.3 : 1.5) + R() * 0.25, back = fanBack(u, rich);
        let p = pt(u, side, e + back);
        if (back && !open(p, 0.3)) p = pt(u, side, e);
        if (!second) s += 0.75 + R() * 0.35;
        if (owned(wrap(u)) || mask.distance(p[0], p[2], 6) < 1.2 || !open(p, 0.3)) continue;
        const y = site.ground(p[0], p[2], p[1]);
        if (Math.abs(y - p[1]) > 0.8) continue;
        const c = v3(track.pointAt(0, wrap(u - 6), 0));
        spots.push({ pos: { x: p[0], y, z: p[2] }, heading: Math.atan2(p[0] - c[0], p[2] - c[2]) + (R() - 0.5) * 0.5, pose: pick(['cheer', 'clap', 'watch', 'cheer', 'photo', 'clap', 'watch'], R()) });
      }
      s += 6 + R() * 14;
    }
    if (spots.length) { out.crowds.push({ id: `fans-${i}`, spots }); tally(x, 'spectators', spots.length); }
  });

  HEDGES.forEach(([a, b, side], i) => {
    let run: V[] = [];
    const flush = () => { if (run.length > 2) { out.hedges.push({ species: i % 3 === 1 ? 'bed-layered' : 'hedge-low', points: run, flip: side > 0 }); tally(x, 'hedgeRuns'); } run = []; };
    for (let s = a; s <= b; s += 2) {
      const p = pt(s, side, 3.6);
      if (owned(s) || taken(s, side) || mask.distance(p[0], p[2], 8) < 2.5 || !open(p, 0.6)) { flush(); continue; }
      run.push([p[0], site.ground(p[0], p[2], p[1]) - 0.05, p[2]]);
    }
    flush();
  });
  return out;
}
