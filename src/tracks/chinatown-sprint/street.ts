import type { LocalLightDesc } from '../../render/lighting/shared';
import { clearanceMask, type Track } from '../../sim/track';
import type { CrowdSpot } from '../../world/crowds/api';
import { served } from '../../world/crowds/shared/served';
import { SIGN, at, child, frame, mix, P, up, v3, type F, type Mesh, type V } from './kit';
import { bed, lampPost } from './facade';
import { bench, bin, condenser, face, lantern, pot, rng, shopfront, SHUT, stall, storey, table, WALLS, WHITE, type Win } from './props';

const pos = (p: V) => ({ x: p[0], y: p[1], z: p[2] });
export type Occupied = (x: number, z: number) => boolean;
export interface Site { occupied: Occupied; ground(x: number, z: number, y: number): number; rich: boolean; tree?(x: number, z: number): boolean; /** Span of the main route that an authored stretch dresses. */ skip?: [number, number]; /** True where the trackside kit has placed nothing. */ free?(x: number, y: number, z: number, r: number): boolean; /** Seats and standing spots for people. */ people?: CrowdSpot[] }

const windows = (W: number, R: () => number, n = 3): Win[] => Array.from({ length: n }, (_, i) => {
  const lit = R() < 0.7, sp = (W - 0.5) / n;
  return { x: (i - (n - 1) / 2) * sp, w: Math.min(0.95, sp * 0.62), lit: lit ? 1.1 + R() * 0.8 : 0.05, open: lit ? 1.6 + R() * 1.2 : R() < 0.5 ? 0 : 1.2 };
});
export { windows };

const FLOORS: [number, number][] = [[P.clay, 0x9a6450], [P.peranakan, 0xd8d0c8], [P.tile, 0x8c8880], [P.peranakan, 0xd0c8bc], [P.checker, 0xb8b2a6], [P.clay, 0x8a6a58]];

/** Someone standing or seated at p, facing along (dx, dz). */
export function person(site: Site, p: V, [dx, dz]: number[], pose: string, seatHeight?: number, style?: string) {
  site.people?.push({ pos: pos(p), heading: Math.atan2(-dx, -dz), pose, seatHeight, style });
}
/** Diners on two of the stools that `table` builds for the same seed. */
function diners(site: Site, f: F, seed: number) {
  const c = at(f, 0, 0.765, 0); served.table(c[0], c[1], c[2], 0.45);
  for (const i of [0, 2]) { const a = (i * Math.PI) / 2 + seed, p = at(f, Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72); person(site, p, [f.x - p[0], f.z - p[2]], i ? 'drink' : 'eat', 0.46); }
}

/** A row of two-storey shophouses whose upper floors roof a widened five-foot way. */
export function arcade(g: Mesh, track: Track, site: Site, yard: Mesh = g) {
  const lights: LocalLightDesc[] = [];
  const path = track.data.paths.find((p) => p.id === 'arcade');
  if (!path || !path.branch) return lights;
  const cov = path.samples.filter((q) => q.style === 'arcade');
  if (cov.length < 4) return lights;
  const pi = path.index, s0 = cov[0].s + 4, s1 = cov[cov.length - 1].s - 2, rich = site.rich, R = rng(11);
  const bays = Math.max(3, Math.round((s1 - s0) / 5)), L = (s1 - s0) / bays;
  const back = path.branch.side, open = -back; // shophouses on the side away from the main road
  const CEIL = 5.2, TOP = 9.4, DEPTH = 7, mask = clearanceMask(track);
  const hwAt = (s: number) => track.sampleAt(pi, s).halfWidth;
  const Pt = (s: number, d: number, h: number) => v3(track.pointAt(pi, s, d, h));
  const E = (s: number, side: number, e: number, h: number) => Pt(s, side * (hwAt(s) + e), h);
  const lit = Array.from({ length: bays }, (_, i) => Pt(s0 + (i + 0.5) * L, 0, 4.2));
  g.fillAt = null;
  for (let i = 0; i < bays; i++) {
    const a = s0 + i * L, b = a + L, ha = hwAt(a), hb = hwAt(b);
    const col = WALLS[i % WALLS.length], sh = SHUT[(i * 3) % SHUT.length];
    const mid = Pt((a + b) / 2, 0, 2.5);
    // Each house lays its own floor inside a stone border, as along a real five-foot way.
    g.cover = 0.7;
    g.fillAt = (p) => { let v = 0.22; for (const l of lit) { const q = (p[0] - l[0]) ** 2 + (p[2] - l[2]) ** 2; if (q < 80) v += 1.9 * Math.exp(-q / 4); } return v; };
    const strip = (d0: number, d1: number, e0: number, e1: number, k0: number, k1: number, pat: number, hex: number) => {
      g.m(hex, pat); g.seed = i % 4 === 3 ? 0.8 : 0.2;
      for (let j = 0; j < 4; j++) {
        const u = a + (L * j) / 4, v = a + (L * (j + 1)) / 4;
        const V4 = (s: number, t: number, d: number, k: number) => g.vert(Pt(s, d, 0.06), [0, 1, 0], d, s, k);
        const k = V4(u, j, d0 + (e0 - d0) * (j / 4), k0); V4(u, j, d1 + (e1 - d1) * (j / 4), k1); V4(v, j + 1, d1 + (e1 - d1) * ((j + 1) / 4), k1); V4(v, j + 1, d0 + (e0 - d0) * ((j + 1) / 4), k0);
        g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    };
    const [fp, fc] = FLOORS[i % FLOORS.length];
    strip(ha + 0.5, ha - 0.2, hb + 0.5, hb - 0.2, 0.6, 0.9, P.tile, 0x5e5a54);
    strip(ha - 0.2, 0, hb - 0.2, 0, 0.85, 1, fp, fc);
    strip(0, -ha + 0.2, 0, -hb + 0.2, 1, 0.85, fp, fc);
    strip(-ha + 0.2, -ha - 0.9, -hb + 0.2, -hb - 0.9, 0.9, 0.8, P.tile, 0x5e5a54);
    g.m(0x5e5a54, P.stone).quad(Pt(a, ha - 0.2, 0.075), Pt(a, -ha + 0.2, 0.075), Pt(a + 0.3, -ha + 0.2, 0.075), Pt(a + 0.3, ha - 0.2, 0.075), Pt(a, 0, -5));
    g.fillAt = null;
    g.m(0x6a645a, P.stone).quad(E(a, open, 0.9, -0.5), E(b, open, 0.9, -0.5), E(b, open, 0.9, 0.06), E(a, open, 0.9, 0.06), Pt(a, 0, 0));
    // Ceiling, joists and cross beams.
    g.fill = 0.75;
    g.m(0x6a5040, P.boards).quad(E(a, open, 0.7, CEIL), E(b, open, 0.7, CEIL), E(b, back, 0.4, CEIL), E(a, back, 0.4, CEIL), up(mid, 10));
    g.m(0x5a3a24, P.wood);
    const nj = rich ? 10 : 7;
    for (let j = 1; j < nj; j++) g.beam(E(a + (L * j) / nj, open, 0.6, CEIL - 0.08), E(a + (L * j) / nj, back, 0.4, CEIL - 0.08), 0.1, 0.16, rich ? 4 : 3);
    g.m(WHITE, P.plaster).beam(E(a, open, 0.6, CEIL - 0.25), E(a, back, 0.4, CEIL - 0.25), 0.45, 0.5);
    for (const d of [-1, 1]) {
      const p = Pt(a + L / 2, d * 1.1, CEIL - 0.85);
      g.m(0x151515).beam(up(p, 0.85), p, 0.02, 0.02, 3);
      lantern(g, p, 0.3, d > 0 ? 0xe8683a : 0xf0b060, rich ? 12 : 8, 1.5, rich);
    }
    if (i % 2 === 0) lights.push({ position: pos(Pt(a + L / 2, 0, CEIL - 1.2)), preset: 'interior', mode: 'always', color: 0xffdcc0, intensity: 12, range: 14 });

    // Upper storey over the way and the house behind.
    const B = [E(a, open, 0.6, CEIL), E(b, open, 0.6, CEIL), E(b, back, DEPTH, CEIL), E(a, back, DEPTH, CEIL)];
    const T = B.map((p) => up(p, TOP - CEIL)), cen = mix(B[0], T[2], 0.5);
    g.cover = 0.2; g.fill = 0.4;
    g.m(col, P.plaster);
    g.quad(B[2], B[3], T[3], T[2], cen, 0.8, 1);
    g.quad(up(B[2], -CEIL - 0.5), up(B[3], -CEIL - 0.5), B[3], B[2], cen, 0.6, 0.9);
    for (const [j, k] of [[0, 3], [1, 2]]) if ((j === 0 && i === 0) || (j === 1 && i === bays - 1)) {
      g.quad(B[j], B[k], T[k], T[j], cen, 0.8, 1);
      const s = j === 0 ? a : b, e = E(s, back, 0.4, CEIL);
      g.quad(up(e, -CEIL - 0.5), up(B[k], -CEIL - 0.5), B[k], e, cen, 0.6, 0.9);
    }
    // Pitched tiled roof with rafters.
    g.cover = 0; g.fill = 0.1;
    const rA = up(mix(T[0], T[3], 0.5), 3), rB = up(mix(T[1], T[2], 0.5), 3);
    const eA = E(a, open, 1.6, TOP - 0.35), eB = E(b, open, 1.6, TOP - 0.35), fA = E(a, back, DEPTH + 0.6, TOP - 0.3), fB = E(b, back, DEPTH + 0.6, TOP - 0.3);
    g.m(0x9c5a40, P.roof).quad(eA, eB, rB, rA, cen); g.quad(fA, fB, rB, rA, cen);
    g.m(0x7a4a38, P.stone).beam(rA, rB, 0.3, 0.25);
    g.m(0x4a3020, P.wood).quad(up(eA, -0.08), up(eB, -0.08), up(T[1], -0.1), up(T[0], -0.1), up(cen, 20));
    g.beam(up(eA, -0.08), up(eB, -0.08), 0.06, 0.2);
    for (let j = 0; j < (rich ? 10 : 5); j++) { const t = (j + 0.5) / (rich ? 10 : 5); g.beam(up(mix(eA, eB, t), -0.16), up(mix(T[0], T[1], t), -0.18), 0.08, 0.12, 3); }
    if (i === 0) g.m(col, P.plaster).tri(T[0], T[3], rA, cen);
    if (i === bays - 1) g.m(col, P.plaster).tri(T[1], T[2], rB, cen);

    // Outer facade.
    g.cover = 0.15; g.fill = 0.55;
    const [ff, fw] = face(B[0], B[1], Pt((a + b) / 2, open * 30, CEIL));
    storey(g, ff, fw, TOP - CEIL, windows(fw, R), col, WHITE, sh, rich);
    g.m(WHITE, P.plaster).box(ff, 0, -0.5, 0.12, fw + 0.05, 0.6, 0.4);
    g.box(ff, -fw / 2, 0.1, 0.3, 0.36, TOP - CEIL - 0.5, 0.14, 1, 0);
    // Pier with plinth, capital and an arched spandrel.
    for (const s of i === bays - 1 ? [a, b] : [a]) {
      const pf = frame(E(s, open, 0.5, 0), track.sampleAt(pi, s).heading);
      g.fill = 0.8;
      g.contact(up(at(pf, 0, 0, 0), 0.06), 0.9); g.m(0x8a8478, P.stone).prism(pf, 0, -0.4, 0, 0.85, 1.2, 0.85, 0.1, 0.6);
      g.m(WHITE, P.plaster).prism(pf, 0, 0.8, 0, 0.72, 0.14, 0.72, 0.08);
      g.m(col, P.plaster).prism(pf, 0, 0.94, 0, 0.58, CEIL - 2.4, 0.58, 0.08, 0.8);
      g.m(0x8a4a3a, P.brick); for (let k = 0; k < 4; k++) g.panel(child(pf, 0, 0, 0, (k * Math.PI) / 2), 0, 1.2, 0.3, 0.36, 0.9);
      g.m(WHITE, P.plaster).prism(pf, 0, CEIL - 1.5, 0, 0.7, 0.12, 0.7, 0.08); g.prism(pf, 0, CEIL - 1.38, 0, 0.84, 0.2, 0.84, 0.08);
      g.m(col, P.plaster).box(pf, 0, CEIL - 1.2, 0, 0.6, 1.2, 0.6, 1, 0);
    }
    g.fill = 0.6;
    const NA = rich ? 12 : 8;
    const sp = (t: number, z: number, o = 0) => { const x = 2 * t - 1; return at(ff, (t - 0.5) * fw, -1.3 + 0.75 * Math.sqrt(Math.max(0, 1 - x * x)) + o, z); };
    for (let j = 0; j < NA; j++) {
      const t0 = j / NA, t1 = (j + 1) / NA, inside = at(ff, ((t0 + t1) / 2 - 0.5) * fw, -0.3, -0.05);
      g.m(col, P.plaster);
      for (const z of [0.2, -0.3]) g.quad(sp(t0, z), sp(t1, z), sp(t1, z, 0.9), sp(t0, z, 0.9), inside);
      g.quad(sp(t0, 0.2), sp(t1, 0.2), sp(t1, -0.3), sp(t0, -0.3), up(inside, 2), 0.7, 0.7);
      g.m(WHITE, P.plaster); for (const z of [0.24, -0.34]) g.quad(sp(t0, z), sp(t1, z), sp(t1, z, 0.14), sp(t0, z, 0.14), inside);
    }
    // Shopfront inside.
    g.cover = 0.8; g.fill = 0.9;
    const [sf, sw] = face(E(a, back, 0.4, 0), E(b, back, 0.4, 0), mid);
    shopfront(g, sf, sw + 0.04, CEIL, col, sh, i + 1, rich, 3.2);
    if (i % 2) pot(g, at(sf, sw / 2 - 0.3, 0.05, 0.25), 0.8, i, rich);

    if (i === 0 || i === bays - 1) {
      const sE = i === 0 ? a : b, toward = Pt(sE + (i === 0 ? -10 : 10), 0, CEIL);
      const [ef, ew] = face(E(sE, open, 0.6, CEIL), E(sE, back, 0.6, CEIL), toward);
      g.cover = 0.2; g.fill = 0.7;
      const [wf, ww] = face(E(sE, back, 0.6, CEIL), E(sE, back, DEPTH, CEIL), toward);
      if (i === 0) {
        // Lit sign in the fascia band over the opening, with the upper windows kept above it.
        storey(g, ef, ew, TOP - CEIL, windows(ew, R, 4), col, WHITE, sh, rich, 1.75, 1.9);
        g.m(WHITE, P.plaster).box(ef, 0, -0.5, 0.1, ew + 0.3, 0.7, 0.5);
        const bw = Math.min(8.0, ew - 0.6), bh = 1.45, y0 = -0.15;
        g.m(0x2a1a12, P.lacquer).box(ef, 0, y0 - 0.1, 0.4, bw + 0.24, bh + 0.2, 0.3);
        g.m(0xa08450, P.lacquer, 0.3).box(ef, 0, y0 + bh + 0.1, 0.45, bw + 0.4, 0.08, 0.42);
        g.sign(SIGN.way, 1.3).panel(ef, 0, y0, 0.56, bw, bh);
      } else {
        storey(g, ef, ew, TOP - CEIL, windows(ew, R, 4), col, WHITE, sh, rich, 1.95, 1.7);
        g.m(WHITE, P.plaster).box(ef, 0, -0.5, 0.1, ew + 0.3, 0.7, 0.5);
        const bw = Math.min(6.4, ew - 0.3);
        g.m(0x2a1a12, P.lacquer).box(ef, 0, 0.25, 0.32, bw + 0.2, 1.4, 0.2);
        g.sign(SIGN.arcade, 1.0).panel(ef, 0, 0.33, 0.43, bw, 1.24);
      }
      storey(g, wf, ww, TOP - CEIL, windows(ww, R), col, WHITE, sh, rich);
      const gf = child(wf, 0, -CEIL, 0, 0);
      g.m(0xffffff, P.peranakan).panel(gf, 0, 0.1, 0.02, ww, 1.1);
      g.m(WHITE, P.plaster).box(gf, 0, CEIL - 0.3, 0.1, ww, 0.35, 0.3);
      for (const x of [-1.5, 1.5]) {
        g.m(0x3a2416, P.wood).box(gf, x, 0.9, 0.06, 1.5, 2.4, 0.12, 1, 1);
        g.m(0xffc890, P.window, 1.2).panel(gf, x, 1.05, 0.13, 1.2, 2.1);
        g.m(sh, P.shutters); for (const s of [-1, 1]) g.box(gf, x + s * 1.0, 1.05, 0.06, 0.5, 2.1, 0.06, 1, 0);
      }
      condenser(g, gf, -0.3, 3.6);
      for (const x of [-1.5, 1.5]) pot(g, at(gf, x, 0, 0.8), 1.2, i + 40 + x * 2, rich);
    }
  }
  for (const d of [-1.8, 0, 1.8]) lantern(g, Pt(s0 - 0.5, d, CEIL - 0.95), 0.36, 0xe85a34, rich ? 12 : 8, 1.7, rich);

  // Dress the apron between the arcade and the main road.
  g = yard; g.cover = 0; g.fill = 0.55;
  const spot = (s: number, side: number, e: number, need: number) => {
    const p = E(s, side, e, 0);
    if (site.skip && track.locateOn(0, p[0], 5, p[2]).s < site.skip[1]) return null;
    if (mask.distance(p[0], p[2], 20) < need || site.occupied(p[0], p[2]) || site.tree?.(p[0], p[2])) return null;
    p[1] = site.ground(p[0], p[2], p[1]);
    const q = Pt(s, 0, 0);
    return frame(p, Math.atan2(q[0] - p[0], q[2] - p[2]));
  };
  let n = 0;
  for (let s = s0 - 4; s < s1 + 8; s += 6, n++) {
    const f = spot(s, open, 3.6, 2.6);
    if (f && n % 2 === 0) { table(g, f, n, rich); diners(site, f, n); }
    else if (f) { bench(g, f); person(site, at(f, 0.3, 0, 0), [f.s, f.c], 'sit', 0.46); }
    const h = spot(s + 3, open, 8, 3.2);
    if (h && n % 2 === 0) { stall(g, h, n + 5, rich); bin(g, at(h, 1.8, 0, -0.2)); person(site, at(h, 0.2, 0, -0.95), [h.s, h.c], 'work', undefined, 'hawker'); person(site, at(h, -0.5, 0, 1.2), [-h.s, -h.c], 'browse'); }
    else if (h) bed(g, h, 4, 1.6, n, rich);
    const k = spot(s + 1, open, 13, 3.4);
    if (k && n % 2) bed(g, k, 4.5, 1.8, n + 9, rich);
    else if (k && rich) { table(g, k, n + 3, rich); diners(site, k, n + 3); }
  }
  // Planted beds and lamps on the open ground beside the approach and behind the row.
  for (let s = 8; s < s0 - 4; s += 7, n++) for (const side of [open, back]) {
    const f = spot(s, side, 3.4, 2.6);
    if (f) bed(g, f, 4.5, 1.5, n + side, rich);
    const l = spot(s + 3.5, side, 2.2, 1.6);
    if (l && n % 2 === 0) { const head = lampPost(g, at(l, 0, 0, 0), 4.2); lights.push({ position: pos(head), preset: 'street', color: 0xffe6cc, intensity: 14, range: 14 }); }
  }
  for (let s = s0 + 4; s < s1; s += 9, n++) { const f = spot(s, back, DEPTH + 3, 2.6); if (f) bed(g, f, 5, 1.6, n, rich); }
  g.cover = 0; g.fill = 0;
  return lights;
}
