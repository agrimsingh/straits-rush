// Lighter edges on McCallum Street (chinatown-sprint s 1740–1860). The bannered concrete blocks and large chevron
// boards of the authored Robinson stretch give way to one rail on a low precast sill outside the two bends, open
// steel rails elsewhere and compact chevron signs. Everything is drawn with the stretch's own material and baked light.
import * as THREE from 'three';
import { Buf, G, M, Rng, S, Xf, add, cross, dot, mergeBufs, norm, scaleHex, sub, type V } from '../../../lookdev/stretch/dress/geo';
import type { LightField, Site } from '../../../lookdev/stretch/dress/site';
import { sweep } from '../../../lookdev/stretch/dress/trackside';
import { END } from './flag';

type Kind = 'sill' | 'rail';
/** The first bend turns right and the second left. The left edge stops just short of the joint at `END`. */
const ZONES: [number, number, number, Kind][] = [
  [1740, 1768, 1, 'sill'], [1768, 1789, 1, 'rail'], [1789, 1846, 1, 'rail'], [1846, END - 0.15, 1, 'rail'],
  [1740, 1818, -1, 'rail'], [1818, 1852, -1, 'sill'], [1852, END, -1, 'rail'],
];
/** Compact chevron signs: [s, side, points left]. */
const SIGNS: [number, number, boolean][] = [[1756, 1, false], [1767, 1, false], [1829, -1, true], [1842, -1, true]];

const STEEL = 0x8a8e90, CONC = 0x96938c, O = 0.4;

function face(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1) {
  if (dot(cross(sub(b, a), sub(d, a)), toward) >= 0) g.quadW(a, b, c, d, ao0, ao1); else g.quadW(b, a, d, c, ao0, ao1);
}

type Base = (s: number, side: number) => number;

function draw(site: Site, base: Base, g: G) {
  const R = site.route, rng = new Rng(1740), seg = 10;
  const flat = (v: V): V => norm([v[0], 0, v[2]]);
  const inward = (s: number, side: number) => flat(sub(R.out(s, side, -1), R.out(s, side, 0)));
  const length = (a: number, b: number, side: number) => {
    let L = 0;
    for (let s = a; s < b; s += 1) L += Math.hypot(...sub(R.out(s, side, O), R.out(Math.min(b, s + 1), side, O)));
    return L;
  };
  const units = (a: number, b: number, side: number, each: number) => { const n = Math.max(1, Math.round(length(a, b, side) / each)); return [n, (b - a) / n] as const; };

  /** Jointed precast units with sloped faces, grimy toward the foot. Returns the offset of their crown. */
  const precast = (a: number, b: number, side: number, h0: number, H: number) => {
    const [n, L] = units(a, b, side, 3), f = h0 > 0 ? 0.22 : 0.12, w = 0.42;
    const half: [number, number][] = [[0, -0.2], [0, 0.1 * H], [0.3, 0.36 * H], [0.33, 0.66 * H], [0.36, H - 0.03], [0.39, H]];
    const ao = [0.4, 0.55, 0.8, 0.95, 1, 1];
    for (let i = 0; i < n; i++) {
      const p = a + i * L + 0.012, q = p + L - 0.024, j = f + rng.r(-0.01, 0.01), tone = scaleHex(CONC, rng.r(0.84, 1.02));
      const prof: [number, number][] = [...half.map(([o, h]) => [j + o * w, h0 + h] as [number, number]), ...[...half].reverse().map(([o, h]) => [j + (1 - o) * w, h0 + h] as [number, number])];
      g.m(M.concrete, tone);
      sweep(site, g, p, q, side, prof, 1.5, [...ao, ...[...ao].reverse()]);
      for (const [s, k] of [[p, -1], [q, 1]] as const) {
        const to = sub(R.out(s + k, side, O), R.out(s, side, O)), P = (t: number) => R.out(s, side, prof[t]![0], prof[t]![1]);
        for (let t = 0; t < 5; t++) face(g, P(t), P(11 - t), P(10 - t), P(t + 1), to, 0.6, 0.8);
      }
      const inn = inward((p + q) / 2, side);
      // A small reflector on every other unit keeps the line readable.
      if (i % 2 === 0) {
        const m = (p + q) / 2, y = h0 + H * 0.7, o = j + w * 0.33 - 0.008;
        g.m(S.flat, 0xd8a030, 0.3, 0.4);
        face(g, R.out(m - 0.14, side, o, y), R.out(m + 0.14, side, o, y), R.out(m + 0.14, side, o + 0.006, y + 0.07), R.out(m - 0.14, side, o + 0.006, y + 0.07), inn);
      }
    }
    return f + w / 2;
  };

  /** Tube rails on posts. */
  const rails = (a: number, b: number, side: number, h0: number, o: number, foot: number, heights: number[]) => {
    const [n, L] = units(a, b, side, 2.4), top = heights[heights.length - 1]!;
    g.flat(STEEL, 0.45);
    for (const h of heights) g.tubeW(Array.from({ length: n * 2 + 1 }, (_, i) => R.out(a + (i * L) / 2, side, o, h0 + h)), h === top ? 0.035 : 0.025, seg);
    for (let i = 0; i <= n; i++) {
      const s = a + i * L;
      g.flat(STEEL, 0.45).tubeW([R.out(s, side, o, h0 + foot), R.out(s, side, o, h0 + top)], 0.04, seg);
      if (foot < 0 && h0 === 0) g.flat(0x3a3c3e, 0.7).barW(R.out(s, side, o - 0.25, 0.03), R.out(s, side, o + 0.25, 0.03), 0.08, 0.06);
      if (i % 3 === 1) g.m(S.flat, 0xd8a030, 0.3, 0.4).tubeW([R.out(s, side, o, h0 + top - 0.2), R.out(s, side, o, h0 + top - 0.1)], 0.046, seg);
    }
  };

  for (const [z0, z1, side, kind] of ZONES) {
    // Break where the ground steps between footway and open junction.
    for (let a = z0; a < z1 - 0.01;) {
      const h0 = base(a + 0.25, side); let b = a + 0.5;
      while (b < z1 - 0.01 && base(b + 0.25, side) === h0) b += 0.5;
      b = Math.min(b, z1);
      if (kind === 'rail') rails(a, b, side, h0, O, -0.05, [0.5, 0.95]);
      else rails(a, b, side, h0, precast(a, b, side, h0, 0.45), 0.4, [0.92]);
      a = b;
    }
  }

  for (const [s, side, left] of SIGNS) {
    const h0 = base(s, side), inn = inward(s, side), along = flat(sub(R.out(s + 1, side, 0), R.out(s - 1, side, 0)));
    const c = R.p(s - 35, 0), want = flat(sub(c, R.out(s, side, 1)));
    // Turned toward drivers, but never so far that the board reaches over the road.
    const turn = Math.min(1.0, Math.max(0.45, Math.atan2(-dot(want, along), dot(want, inn))));
    const to = norm(add(add([0, 0, 0], inn, Math.cos(turn)), along, -Math.sin(turn)));
    const W = 1.05, y0 = 1.75, H = 0.66;
    g.f = Xf.facing(R.out(s, side, Math.max(1.3, W * Math.sin(turn) + 0.75), h0), to[0], to[2]);
    g.metal(STEEL, 0.5); for (const x of [-0.7, 0.7]) g.cyl(x, -0.2, -0.07, 0.04, y0 + H + 0.15, 8);
    g.flat(0x5e6062, 0.6).bx(-W - 0.03, y0 - 0.03, -0.03, W + 0.03, y0 + H + 0.03, 0);
    g.board(site.img(left ? 'chevL' : 'chevR', 0), 0.3, 0xc8c4c0).panel(-W, y0, W, y0 + H, 0.005);
  }
}

/** Takes over the event hardware on McCallum Street. In `dev` mode it exposes `__mccallumEdges.set(on)`. */
export function mccallumEdges(site: Site, mode: 'on' | 'dev') {
  const old = new G(); old.q = site.hi ? 1 : 0.55;
  let base: Base = () => 0;
  const make = () => { const g = new G(); g.q = old.q; draw(site, base, g); return g.b; };
  return {
    /** The pen for a piece of event hardware that starts at s. */
    pen(s: number, g: G, ground: Base) {
      if (s > END - 0.5) return g;
      base = ground; old.f = g.f;
      return old;
    },
    /** Adds the new edges to the stretch's meshes before they are baked. */
    merge() {
      if (mode === 'dev') return;
      site.at(1740);
      const g = site.g('barrier');
      g.b = mergeBufs([g.b, make()]);
    },
    /** Keeps both versions beside the stretch's meshes in `dev` mode. */
    bind(root: THREE.Object3D, mat: THREE.Material, field: LightField) {
      if (mode !== 'dev') return () => {};
      const mesh = (b: Buf) => { field.bake(b); const m = new THREE.Mesh(b.geometry(), mat); m.name = 'mccallum-edges'; m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m); return m; };
      const b = make(), before = mesh(old.b), after = mesh(b), stats = { before: old.b.tris, after: b.tris };
      const set = (on: boolean) => { before.visible = !on; after.visible = on; };
      set(true);
      const w = window as unknown as Record<string, unknown>;
      w.__mccallumEdges = { set, stats };
      return () => { delete w.__mccallumEdges; };
    },
  };
}
