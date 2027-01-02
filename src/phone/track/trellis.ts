/** The climber-covered steel trellis of supertree-loop: paired peaks on splayed legs, fine lattice and trailing growth. */
import { LEAF } from './atlas';
import { outDir, type Ctx } from './ctx';
import { add, cross, dist, mix, mul, norm, shade, sub, UP, up, type Mesh, type V } from './mesh';
import { paperLantern, shrub } from './props';

const IRON = 0x4a4040, EAVE = 5.4, RISE = 3.8, CLEAR = 4.2;
const GREEN = [0xb8c8a0, 0xa0b890, 0xc8d0a8, 0x98a888];
const CELLS = [LEAF.vine, LEAF.bush0, LEAF.crown1, LEAF.crown3];

function trellisSpan(c: Ctx): [number, number] | null {
  const A = c.d.paths[0].anchors;
  return A.sw !== undefined && A.w2 !== undefined ? [A.sw + 34, A.w2 + 6] : null;
}

export function planTrellis(c: Ctx) {
  const sp = trellisSpan(c);
  if (sp) for (let s = sp[0]; s <= sp[1]; s += 8) c.lamp(c.at(0, s, 0, 6), 14, 0.6);
}

export function buildTrellis(c: Ctx) {
  const sp = trellisSpan(c);
  if (!sp) return;
  const [from, to] = sp, R = c.R, bays = Math.max(1, Math.round((to - from) / 8)), step = (to - from) / bays;
  const jit = (k: number): V => [(R() - 0.5) * k, (R() - 0.5) * k, (R() - 0.5) * k];
  const tint = () => shade(GREEN[Math.floor(R() * 4)], 0.85 + R() * 0.2);
  const cell = () => CELLS[Math.floor(R() * 4)];
  /** A spray of leaves centred on o. */
  const spray = (g: Mesh, o: V, dir: V, size: number, face: V) => {
    const d = norm(add(dir, jit(1.2))), side = norm(cross(d, add(face, jit(1.2))));
    g.card(o, mul(side, size), mul(d, size), cell(), tint(), norm(add(jit(1), UP, 0.8)), 0.75, 0.2);
  };
  const climb = (g: Mesh, a: V, b: V, every: number, face: V, size = 0.7) => {
    const n = Math.max(1, Math.round(dist(a, b) / every)), d = norm(sub(b, a));
    for (let i = 0; i < n; i++) spray(g, add(mix(a, b, (i + R()) / n), jit(0.3)), d, size * (0.8 + R() * 0.5), face);
  };
  const hang = (g: Mesh, o: V, L: number, w: number, k: number, col: number) => {
    // A chain of shrinking clusters reads as trailing growth.
    const n = Math.max(1, Math.round(L / (w * 1.6)));
    for (let j = 0; j < n; j++) {
      const a = R() * 3.14, r = w * 1.3 * (1 - (0.5 * j) / n), q = add(up(o, -r - (j * (L - r)) / n), jit(0.2));
      for (let i = 0; i < 2; i++) g.card(q, [Math.cos(a + i * 1.57) * r, 0, Math.sin(a + i * 1.57) * r], [0, r, 0], k, col, norm(add(jit(1), UP, 0.6)), 0.8, 0.2);
    }
  };
  let prev: V[] | null = null;
  for (let i = 0; i <= bays; i++) {
    const s = from + i * step, f = c.f(0, s), g = c.g(0, s), mid = (f.L - f.R) / 2, half = (f.L + f.R) / 2 + 1.8, top = half - 1.2;
    const fw: V = [f.fx, 0, f.fz], at = (d: number, h: number, o = 0): V => [f.x + f.fz * (mid + d) + f.fx * o, f.y + h, f.z - f.fx * (mid + d) + f.fz * o];
    const ring = [at(top, EAVE), at(top * 0.5, EAVE + RISE), at(0, EAVE + 0.6), at(-top * 0.5, EAVE + RISE), at(-top, EAVE)];
    const iron = () => g.use(IRON);
    iron();
    for (let k = 0; k < 4; k++) g.beam(ring[k], ring[k + 1], 0.18, 0.24);
    g.beam(ring[0], ring[4], 0.1);
    g.wire(ring[2], at(0, EAVE), 0.04);
    for (const k of [1, 3]) {
      const foot = at((k === 1 ? 1 : -1) * top * 0.5, EAVE);
      g.wire(ring[k], foot, 0.04);
      for (const e of [k - 1, k + 1]) g.wire(foot, mix(ring[k], ring[e], 0.5), 0.03);
      if (i % 2 === 0) paperLantern(g, up(foot, -0.75), 0.26, 1.3, 0xffb060, 0.4);
    }
    for (const sg of [1, -1]) {
      const head = ring[sg > 0 ? 0 : 4], inward = outDir(f, -sg), knees = [-1, 1].map((o) => at(sg * half, 0.2, o));
      knees.forEach((knee, j) => {
        const o = j ? 1 : -1, tip = add(head, fw, o * 0.15);
        iron().beam([knee[0], Math.min(knee[1], c.floor(knee[0], knee[2])) - 0.4, knee[2]], knee, 0.18);
        g.beam(knee, tip, 0.18);
        climb(g, mix(knee, tip, 0.15), tip, 0.9, inward, 0.6);
      });
      const lace = (k: number, t: number) => mix(knees[k], add(head, fw, (k ? 1 : -1) * 0.15), t);
      iron();
      for (let k = 0; k < 4; k++) g.wire(lace(k % 2, 0.1 + k * 0.2), lace(1 - (k % 2), 0.3 + k * 0.2), 0.03);
      const lampAt = at(sg * (top - 0.6), EAVE - 0.15);
      g.use(0x26272a).beam(up(lampAt, 0.12), lampAt, 0.22);
      g.glow(0xffe0c0, 1).beam(lampAt, up(lampAt, -0.05), 0.18);
      climb(g, head, ring[sg > 0 ? 1 : 3], 0.9, fw);
      const base = at(sg * (half + 0.3), 0);
      if (!c.busy(base[0], base[1], base[2], 0.5)) shrub(c, g, up(base, -0.2), 1.1, 2);
      c.take(base, 1.5);
    }
    if (prev) {
      const P: V[] = prev;
      iron();
      for (let k = 0; k < 5; k++) g.beam(P[k], ring[k], k % 4 ? 0.12 : 0.2);
      for (let k = 0; k < 4; k++) {
        const Q = (u: number, v: number) => mix(mix(P[k], ring[k], u), mix(P[k + 1], ring[k + 1], u), v);
        iron();
        for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { const fl = (a + b) % 2; g.wire(Q(a / 3, (b + fl) / 2), Q((a + 1) / 3, (b + 1 - fl) / 2), 0.03); }
        g.wire(Q(0, 0.5), Q(1, 0.5), 0.035);
        // Growth lies over the crown and thins toward the eaves.
        const peak = k % 2 ? 0 : 1, face = norm(cross(sub(ring[k], P[k]), sub(P[k + 1], P[k]))), along = norm(sub(ring[k], P[k]));
        const n = Math.round(34 * (0.7 + 0.3 * Math.sin(i * 1.7 + (k < 2 ? 0 : 2))));
        for (let m = 0; m < n; m++) {
          const o = add(Q(R(), Math.abs(peak - R() ** 1.3)), jit(0.4)), flat = m % 3 > 0;
          spray(g, up(o, flat ? 0.05 : -0.3), flat ? along : add(jit(1), UP, -0.6), 0.9 + R() * 0.5, flat ? face : along);
        }
        for (let m = 0; m < 4; m++) {
          const o = Q(R(), R()), room = o[1] - f.y - CLEAR;
          if (room > 0.8) hang(g, o, Math.min(room, 1.2 + R() * 1.6), 0.4, LEAF.vine, tint());
        }
        if ((i + (k < 2 ? 0 : 1)) % 3 === 1) for (let m = 0; m < 4; m++) {
          const o = up(Q(0.15 + R() * 0.7, Math.abs(peak - 0.3 - R() * 0.5)), -0.5);
          hang(g, o, Math.min(o[1] - f.y - CLEAR, 0.9 + R() * 0.4), 0.4, LEAF.bloom0, 0xffb090);
        }
      }
      for (const sg of [1, -1]) {
        const k = sg > 0 ? 0 : 4, inward = outDir(f, -sg), m0 = mix(P[k], ring[k], 0.5), lo = (q: V) => add(up(q, -2.2), inward, -0.5);
        climb(g, P[k], ring[k], 0.8, inward);
        iron().wire(lo(P[k]), m0, 0.035); g.wire(lo(ring[k]), m0, 0.035);
        for (let m = 0; m < 3; m++) hang(g, add(mix(P[k], ring[k], R()), inward, -0.3), 1.5 + R() * 2, 0.45, LEAF.vine, tint());
      }
    }
    prev = ring;
  }
  c.claim(0, 0, from - 3, to + 3);
  c.count('pieces');
}
