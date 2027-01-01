// The climber-covered steel trellis of Supertree Grove, and helpers shared by the garden planting.
import { add, cross, len, lift, mix, mul, norm, rng, sub, UP, type V } from './mesh';
import { LEAF, MAT } from './shading';
import type { Site } from './site';

type Rnd = () => number;
export const onGround = (S: Site, p: V, h = 0): V => [p[0], S.land(p[0], p[2]) + h, p[2]];
export const jitter = (r: Rnd, k: number): V => [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k];

/** A spray of leaves growing from `o` toward `dir`. */
function spray(S: Site, r: Rnd, o: V, dir: V, size: number, color: number, n: V, face?: V) {
  const d = norm(dir), side = norm(cross(d, face ? add(face, jitter(r, 1.3)) : add([0.3, 0.9, 0.2], jitter(r, 2.4))));
  // Leaves stay about 12 cm long whatever the size of the card.
  S.leaf(o).use(LEAF.dense, color, Math.round(size / (S.level ? 0.12 : 0.16)), r()).card(add(o, d, -size * 0.4), d, side, size, size * 1.1, norm(add(add(n, UP, 0.6), jitter(r, 0.8))));
}

const VINE = [0x35501c, 0x3f5a20, 0x2a4218, 0x4a5e24];

/** Climber growth along a member. */
function climb(S: Site, r: Rnd, a: V, b: V, every: number, n: V) {
  const L = len(sub(b, a)), k = Math.max(1, Math.round(L / every));
  for (let i = 0; i < k; i++) spray(S, r, add(mix(a, b, (i + r()) / k), jitter(r, 0.4)), add(jitter(r, 2), UP, -0.5), 1.2 + r() * 0.6, VINE[Math.floor(r() * 4)], n);
}

/** Two crossed cards of one shape hanging from `o`. */
function hang(S: Site, r: Rnd, o: V, shape: number, color: number, L: number, w: number, n: V) {
  const a = r() * 3.14, d = norm(add([0, -1, 0], jitter(r, 0.12))), N = norm(add(n, UP, 0.5));
  for (let k = 0; k < (S.level ? 2 : 1); k++) S.leaf(o).use(shape, color, Math.round(L / 0.13), r()).card(o, d, [Math.cos(a + k * 1.57), 0, Math.sin(a + k * 1.57)], L, w, N);
}

/** Open frame of dark steel: splayed legs, steep peaks and dense fine bracing under a heavy canopy of climbers. */
export function climberTrellis(S: Site, from: number, to: number) {
  const r = rng(977), bays = Math.round((to - from) / 8), step = (to - from) / bays;
  const IRON = 0x4a3038, EAVE = 5.2, RISE = 3.8, every = [1.3, 0.8, 0.55, 0.45, 0.4][S.level];
  const dens = [0.2, 0.32, 0.65, 0.9, 1.1][S.level];
  let prev: V[] | null = null;
  for (let i = 0; i <= bays; i++) {
    const s = from + i * step, f = S.fwd(0, s), fr = S.t.frameAt(0, s), L = fr.L + 1.6, R = fr.R + 1.6, mid = (L - R) / 2, half = (L + R) / 2;
    const y = fr.y, at = (d: number, h: number, o = 0): V => { const p = S.at(0, s, mid + d); return add([p[0], y + h, p[2]], f, o); };
    const g = S.g(at(0, 0)); g.base = y;
    const top = half - 1.3;
    // Two steep peaks side by side, as the real frames stand in pairs.
    const ring: V[] = [at(top, EAVE), at(top * 0.5, EAVE + RISE), at(0, EAVE + 0.6), at(-top * 0.5, EAVE + RISE), at(-top, EAVE)];
    g.use(MAT.metal, IRON, 0.15, r());
    for (let k = 0; k < 4; k++) g.beam(ring[k], ring[k + 1], 0.18, 0.26);
    g.beam(ring[0], ring[4], 0.1, 0.12);
    g.strut(ring[2], at(0, EAVE), 0.05);
    for (const k of [1, 3]) {
      const foot = at((k === 1 ? 1 : -1) * top * 0.5, EAVE);
      g.strut(ring[k], foot, 0.05);
      for (const e of [k - 1, k + 1]) { g.strut(foot, mix(ring[k], ring[e], 0.5), 0.035); if (S.level) g.strut(mix(ring[k], ring[e], 0.5), mix(foot, at((k === 1 ? 1 : -1) * top * (e === 2 ? 0 : 1), EAVE), 0.6), 0.03); }
    }
    for (const sg of [1, -1]) {
      const head = sg > 0 ? ring[0] : ring[4], inward: V = mul(S.left(0, s), -sg);
      // Paired legs splay apart toward the ground, laced with fine struts.
      const knees: V[] = [];
      for (const o of [-1, 1]) {
        const foot = onGround(S, at(sg * half, 0, o * 1.1), -0.3), knee = at(sg * half, 0.2, o * 1.0);
        knees.push(knee);
        g.use(MAT.metal, IRON, 0.15, r()).beam(foot, knee, 0.18);
        g.beam(knee, add(head, f, o * 0.15), 0.18);
        if (S.level > 0 || o > 0) climb(S, r, mix(knee, head, 0.3), head, every, inward);
      }
      g.use(MAT.metal, IRON, 0.15, 0.5);
      const lace = (k: number, t: number) => mix(knees[k], add(head, f, (k ? 1 : -1) * 0.15), t);
      for (let k = 0; k < 4; k++) g.strut(lace(k % 2, 0.1 + k * 0.2), lace(1 - (k % 2), 0.3 + k * 0.2), 0.03);
      const c = at(sg * half, 0);
      S.take(c[0], c[2], 1.4);
      S.shade(onGround(S, c), 1.2);
      S.plant('fern-clump', onGround(S, c), 1.0);
      // Small downlight clamped under the eave.
      const lampAt = lift(at(sg * (top - 0.6), EAVE), -0.15);
      g.use(MAT.metal, 0x26272a, 0.4).beam(lift(lampAt, 0.1), lampAt, 0.22);
      g.use(MAT.glow, 0xffe6cc, 2.6).beam(lampAt, lift(lampAt, -0.03), 0.18);
      const main = (i % 2 === 0) === sg > 0;
      S.mounted.push({ p: lift(lampAt, -0.2), to: at(sg * half * 0.4, 0) });
      S.lamp(lift(lampAt, -0.2), at(sg * half * 0.4, 0), 0xffe8d2, main ? 1.1 : 0.5, 16, main && i % 2 === 0);
      climb(S, r, head, sg > 0 ? ring[1] : ring[3], every, inward);
    }
    if (prev) {
      const P: V[] = prev;
      g.use(MAT.metal, IRON, 0.15, r());
      for (let k = 0; k < 5; k++) g.beam(P[k], ring[k], k % 4 ? 0.12 : 0.2, k % 4 ? 0.16 : 0.28);
      for (let k = 0; k < 4; k++) {
        const Q = (u: number, v: number) => mix(mix(P[k], ring[k], u), mix(P[k + 1], ring[k + 1], u), v);
        // Fine lattice in each roof panel.
        const nu = S.rich ? 4 : S.level ? 3 : 2, nv = S.rich ? 3 : 2;
        for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
          const flip = (a + b) % 2;
          g.strut(Q(a / nu, (b + flip) / nv), Q((a + 1) / nu, (b + 1 - flip) / nv), 0.03);
          if (S.rich && b === 1) g.strut(Q(a / nu, (b + 1 - flip) / nv), Q((a + 1) / nu, (b + flip) / nv), 0.025);
        }
        for (let b = 1; b < nv; b++) g.strut(Q(0, b / nv), Q(1, b / nv), 0.035);
        // Heavy growth lies over the crown and thins toward the eaves.
        const peak = k % 2 ? 0 : 1, n: V = mul(S.left(0, s), k < 2 ? -0.6 : 0.6);
        const count = Math.round(110 * dens), size = 1.7 + (1 - Math.min(1, dens)) * 1.2;
        const face = norm(cross(sub(ring[k], P[k]), sub(P[k + 1], P[k]))), along = norm(sub(ring[k], P[k]));
        const patch = 0.7 + 0.3 * Math.sin(i * 1.7 + (k < 2 ? 0 : 2));
        for (let m = 0; m < count * patch; m++) {
          const v = Math.abs(peak - r() ** 1.3), o = add(Q(r(), v), jitter(r, 0.6));
          // Most of the growth lies on the lattice; the rest hangs below it.
          const flat = m % 3 > 0;
          spray(S, r, lift(o, flat ? 0.05 : -0.35), flat ? add(along, jitter(r, 2.5)) : add(jitter(r, 2), UP, -0.6), size * (0.8 + r() * 0.5), VINE[Math.floor(r() * 4)], n, flat ? face : undefined);
        }
        // Long strands trail from the canopy, kept above head height over the road.
        for (let m = 0; m < 26 * dens * patch + 3; m++) {
          const o = Q(r(), r()), room = o[1] - y - 3.9;
          if (room > 0.8) hang(S, r, o, LEAF.strand, VINE[m % 4], Math.min(room, 1.4 + r() * 2.6), 1.0, n);
        }
        // Scarlet jade vine flowers in a few bays.
        if ((i + (k < 2 ? 0 : 1)) % 3 === 1) for (let m = 0; m < 9 * dens + 3; m++) {
          const o = lift(Q(0.15 + r() * 0.7, Math.abs(peak - 0.35 - r() * 0.6)), -0.6);
          hang(S, r, o, LEAF.bloom, 0xd83a18, Math.min(o[1] - y - 3.9, 0.9 + r() * 0.5), 0.6, n);
        }
      }
      for (const sg of [1, -1]) {
        const k = sg > 0 ? 0 : 4, inward: V = mul(S.left(0, s), -sg), c = mix(P[k], ring[k], 0.5);
        climb(S, r, P[k], ring[k], every, inward);
        // Side bracing between the frames.
        g.use(MAT.metal, IRON, 0.15, 0.5);
        const lo = (p: V) => add(lift(p, -2.2), inward, -0.5);
        g.strut(lo(P[k]), c, 0.035); g.strut(lo(ring[k]), c, 0.035);
        for (let m = 0; m < 8 * dens + 1; m++) hang(S, r, add(mix(P[k], ring[k], r()), inward, -0.2), LEAF.strand, VINE[m % 4], 1.5 + r() * 2.5, 0.9, inward);
        if (i % 2 || S.rich) S.lights.push({ position: { x: c[0] + inward[0] * 5, y: c[1] - 1.5, z: c[2] + inward[2] * 5 }, color: 0xffe2c4, intensity: 45, range: 16, preset: 'window' });
        S.glow(add(lift(c, -1), inward, 5), 0xffe2c4, 30, 14);
      }
    }
    prev = ring;
  }
}

export function clearAround(S: Site, c: V, rad: number) {
  const polygon = Array.from({ length: 8 }, (_, i): [number, number] => [c[0] + Math.cos(i * 0.785) * rad, c[2] + Math.sin(i * 0.785) * rad]);
  S.clear.push({ polygon, affects: 'trees', margin: 0 });
}
