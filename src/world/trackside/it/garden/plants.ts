// Planting of the Gardens by the Bay edges, grown straight into the merged mesh.
import { Leaf, type Cell } from '../../../lookdev/stretch/nature/assets';
import { forgiving } from '../../../lookdev/stretch/nature/species';
import { add, arc, BLADE, dirOf, Geo, lift, mix, mul, norm, outward, PLAIN, Rng, SCAN, sideOf, UP, type V } from './geo';

export type Plant = (g: Geo, R: Rng, o: V, k: number, far: boolean) => void;
const jit = (R: Rng, a: number): V => [R.r(-a, a), R.r(-a, a), R.r(-a, a)];

export function makePlants(atlases: Record<string, Cell>[]): Record<string, Plant> {
  const C = atlases.map(forgiving), U = C[Leaf.Under], P = C[Leaf.Palm], H = C[Leaf.Hedge];
  const frond = (g: Geo, cell: Cell, o: V, az: number, el: number, L: number, droop: number, segs: number, nrm: (p: V) => V, wide = 1, vee = 0.3, ao0 = 0.45) => {
    const sp = arc(o, dirOf(az, el), L, droop, segs), w = L * (cell.sizeM[0] / cell.sizeM[1]) * wide;
    for (const half of [1, -1]) g.ribbon(sp, sideOf(az), () => w, cell, nrm, { half, vee, ao0, ao1: 1 });
  };

  /** Strappy clump: spider lily, dianella, liriope. */
  const straps = (n: number, L: number, w: number, c0: V, c1: V, droop: number, far: Cell, farTone: V, bloom?: V): Plant => (g, R, o, k, lod) => {
    const nrm = outward(lift(o, -0.35 * k), 0.9);
    g.use(BLADE, c1);
    const N = lod ? 5 : Math.round(n * 0.7);
    for (let i = 0; i < N; i++) {
      const az = i * 2.4 + R.r(-0.3, 0.3), t = i / N, v = R.r(0.8, 1.2), sd = norm(add(sideOf(az), UP, R.r(-0.5, 0.5)));
      const sp = arc(add(o, dirOf(az, 0), 0.07 * k), dirOf(az, 1.35 - t * 0.75), L * k * R.r(0.75, 1.2), droop * (0.5 + t), lod ? 2 : 3);
      g.ribbon(sp, sd, (q) => w * k * (lod ? 2.2 : 1) * (0.8 + 0.5 * Math.sin(q * 2.6)) * (1 - q ** 3) + 0.003, null, nrm, { ao0: 0.3, ao1: 1, c0: mul(c0, v), c1: mul(c1, v) });
    }
    for (let i = 0; i < 2; i++) {
      const a = R.r(0, 3.14);
      g.c = mul(farTone, R.r(0.7, 0.95));
      g.card(far, lift(o, -0.05), UP, dirOf(a, 0.25), L * k * 1.05, nrm, 0.35, 0.9);
    }
    if (bloom && !lod) for (let i = 0; i < 3; i++) {
      const az = R.r(0, 6.28), top = add(lift(o, L * k * 0.85), dirOf(az, 0), 0.2 * k);
      g.use(BLADE, bloom);
      for (let j = 0; j < 4; j++) g.ribbon([top, add(top, dirOf(j * 1.57 + az, 0.5), 0.1)], sideOf(j * 1.57 + az), (q) => 0.025 * (1 - q * 0.7), null, nrm, { ao0: 1, ao1: 1 });
    }
  };

  /** Bromeliad or agave rosette with cupped leaves. */
  const rosette = (n: number, L: number, w: number, c0: V, c1: V, droop: number, heart?: V): Plant => (g, R, o, k, lod) => {
    const nrm = outward(lift(o, -0.2 * k), 0.8), N = lod ? 7 : Math.round(n * 0.75);
    g.use(BLADE, c1);
    for (let i = 0; i < N; i++) {
      const az = i * 2.4, t = i / N, v = R.r(0.85, 1.15);
      const sp = arc(o, dirOf(az, 1.3 - t * 0.95), L * k * (0.6 + 0.5 * t) * R.r(0.85, 1.1), droop * (0.4 + t), lod ? 2 : 3);
      const a = heart && t < 0.35 ? heart : c0;
      g.ribbon(sp, sideOf(az), (q) => w * k * (lod ? 1.4 : 1) * (0.75 + 0.5 * Math.sin(q * 2.4 + 0.3)) * (1 - q ** 2.5) + 0.003, null, nrm, { vee: 0, ao0: 0.35, ao1: 1, c0: mul(a, v), c1: mul(c1, v) });
    }
  };

  /** Leafy shrub of many sprigs around a darker heart. */
  const shrub = (cells: Cell[], far: Cell, r: number, h: number, n: number, tone: V, size = 0.55): Plant => (g, R, o, k, lod) => {
    const c = lift(o, h * k * 0.45), nrm = outward(lift(o, h * k * 0.15), 0.6), N = lod ? 5 : Math.round(n * 0.7), ph = R.r(0, 6);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / N) * 1.3, a = i * 2.4 + ph, q = Math.sqrt(Math.max(0, 1 - y * y)), u: V = [Math.cos(a) * q, y, Math.sin(a) * q];
      const lump = (0.82 + 0.18 * Math.sin(a * 1.7 + ph)) * R.r(0.75, 1.0);
      const p = add(c, [u[0] * r * k * lump, u[1] * h * k * 0.55 * lump, u[2] * r * k * lump]);
      const cell = lod ? far : R.pick(cells), s = (lod ? Math.max(r, h * 0.6) * 1.35 : size * 1.15) * k * R.r(0.8, 1.25);
      const face = norm(add(add(u, jit(R, 0.6)), UP, 0.3));
      let d = norm(add(add(u, UP, 0.7), jit(R, 0.5)));
      if (Math.abs(d[0] * face[0] + d[1] * face[1] + d[2] * face[2]) > 0.85) d = norm(add(sideOf(a), UP, 0.5));
      g.c = mul(tone, R.r(0.8, 1.2));
      const ao = 0.35 + 0.65 * Math.min(1, Math.max(0, (p[1] - o[1]) / (h * k)));
      g.card(cell, add(p, d, -s * (0.5 - cell.pivot[1])), d, face, s, nrm, ao * 0.8, ao, !lod && i % 2 ? 0.18 : 0);
    }
  };

  /** Low ground cover. */
  const cover = (cells: Cell[], far: Cell, tone: V): Plant => (g, R, o, k, lod) => {
    const nrm = outward(lift(o, -0.5), 1.2);
    if (lod) { g.c = tone; g.card(far, lift(o, -0.05), UP, dirOf(R.r(0, 6.28), 0.5), 0.6 * k, nrm, 0.4, 1); g.card(far, lift(o, 0.2 * k), dirOf(R.r(0, 6.28), 0.1), UP, 0.9 * k, nrm, 0.8, 0.9); return; }
    for (let i = 0; i < 6; i++) {
      const az = i * 2.4 + R.next(), r = 0.5 * k * Math.sqrt((i + 0.5) / 6), cell = R.pick(cells);
      g.c = mul(tone, R.r(0.8, 1.2));
      g.card(cell, add(lift(o, R.r(0.05, 0.3) * k), dirOf(az, 0), r), dirOf(az, R.r(0.3, 0.9)), norm(add(dirOf(az, 1.1), jit(R, 0.4))), 0.62 * k, nrm, 0.45, 1);
    }
  };

  /** Broad leaves on stalks: philodendron, alocasia, fern. */
  const leafy = (cells: Cell[], far: Cell, n: number, L: number, stalk: number, el: [number, number], droop: number, tone: V, wide = 1): Plant => (g, R, o, k, lod) => {
    const nrm = outward(lift(o, -0.3), 0.9);
    if (lod) { for (let i = 0; i < 2; i++) { g.c = tone; g.card(far, lift(o, -0.05), UP, dirOf(i * 1.57 + R.next(), 0.2), (L + stalk) * k * 1.1, nrm, 0.4, 1); } return; }
    const M = Math.ceil(n * 0.7);
    for (let i = 0; i < M; i++) {
      const t = i / M, az = i * 2.4 + R.r(-0.2, 0.2), d = dirOf(az, el[1] + (el[0] - el[1]) * t);
      let b = add(o, dirOf(az, 0), 0.06);
      if (stalk > 0) {
        const sp = arc(b, norm([d[0] * 0.6, d[1] + 0.5, d[2] * 0.6]), stalk * k * R.r(0.7, 1.2), 0.3, 2);
        g.use(PLAIN, [0.06, 0.09, 0.03]).tube(sp, 0.014 * k, 3, () => 0.5); b = sp[2];
      }
      const cell = R.pick(cells), l = L * k * R.r(0.75, 1.2), w = ((l * cell.sizeM[0]) / cell.sizeM[1]) * 0.5 * wide;
      g.c = mul(tone, R.r(0.8, 1.15));
      g.ribbon(arc(b, d, l, droop * R.r(0.8, 1.2), 3), sideOf(az), () => w, cell, nrm, { vee: w > 0.2 ? 0.25 : 0, ao0: 0.4, ao1: 1 });
    }
  };

  /** Cycad: stiff dark fronds in a crown on a scaly trunk. */
  const cycad = (trunk: number, L: number, n: number, tone: V): Plant => (g, R, o, k, lod) => {
    const T = trunk * k, lean = dirOf(R.r(0, 6.28), 0), top = add(lift(o, T), lean, T * 0.12);
    g.use(SCAN.bark, [0.75, 0.62, 0.5]);
    g.tube([lift(o, -0.2), lift(o, T * 0.5), top, lift(top, 0.15 * k)], (i) => [0.24, 0.2, 0.22, 0.08][i] * Math.min(1.3, k), lod ? 5 : 8, (i) => 0.5 + i * 0.15);
    const nrm = outward(lift(top, -0.5 * k), 0.7), N = lod ? 9 : n;
    for (let i = 0; i < N; i++) {
      const t = i / N;
      g.c = mul(tone, R.r(0.85, 1.15));
      frond(g, i % 2 ? P.mac : P.alex, top, i * 2.4, 1.15 - t * 1.05 + R.r(-0.1, 0.1), L * k * R.r(0.85, 1.1), 0.5 + t * 0.5, lod ? 2 : 3, nrm, lod ? 0.8 : 0.6, 0.35);
    }
  };

  /** Song of India: branching canes wrapped in tufts of yellow-edged leaves. */
  const dracaena = (H0: number, stems: number, c0: V, c1: V, tone: V, far: Cell): Plant => (g, R, o, k, lod) => {
    const nrm = outward(lift(o, H0 * k * 0.3), 0.5);
    for (let s = 0; s < (lod ? 3 : stems); s++) {
      const a = s * 2.4 + R.next(), h = H0 * k * R.r(0.6, 1.05), top = add(lift(o, h), dirOf(a, 0), h * R.r(0.15, 0.35));
      const mid = mix(o, top, 0.5);
      g.use(SCAN.palm, [0.7, 0.65, 0.55]).tube([lift(o, -0.2), mid, top], (i) => 0.06 - i * 0.015, 4, () => 0.6);
      const tiers = lod ? 2 : 3;
      for (let j = 0; j < tiers; j++) {
        const t = 1 - j * (lod ? 0.3 : 0.22), p = mix(o, top, t), ao = 0.45 + 0.55 * t;
        g.c = mul(tone, R.r(0.85, 1.15));
        const az = R.r(0, 6.28);
        g.card(far, lift(p, -0.35 * k), norm(add(UP, dirOf(a, 0), 0.4)), dirOf(az, 0.3), (lod ? 1.5 : 1.0) * k, nrm, ao * 0.7, ao);
        if (!lod) {
          g.card(far, lift(p, -0.2 * k), dirOf(az, 0.4), UP, 0.9 * k, nrm, ao * 0.7, ao);
          g.use(BLADE, c1);
          for (let i = 0; i < 5; i++) {
            const b = i * 0.9 + az, v = R.r(0.8, 1.2);
            g.ribbon(arc(p, dirOf(b, R.r(0.2, 1.1)), 0.6 * k * R.r(0.8, 1.2), 1.0, 2), sideOf(b), (q) => 0.05 * k * (1 - q * 0.8), null, nrm, { ao0: ao * 0.6, ao1: ao, c0: mul(c0, v), c1: mul(c1, v) });
          }
        }
      }
    }
  };

  /** Clumping cane palm. */
  const cane = (H0: number, stems: number, tone: V): Plant => (g, R, o, k, lod) => {
    const nrm = outward(lift(o, H0 * k * 0.45), 0.5);
    for (let s = 0; s < (lod ? 4 : stems); s++) {
      const a = s * 2.4 + R.next(), h = H0 * k * R.r(0.55, 1.05), sp = arc(add(o, dirOf(a, 0), 0.15), dirOf(a, R.r(1.3, 1.5)), h, 0.15, 3), top = sp[3];
      g.use(PLAIN, [0.16, 0.15, 0.05]).tube([lift(sp[0], -0.2), ...sp], (i) => 0.04 - i * 0.004, 4, (i) => 0.5 + i * 0.1);
      const N = lod ? 3 : 5;
      for (let i = 0; i < N; i++) {
        g.c = mul(tone, R.r(0.85, 1.15));
        frond(g, P.cane, top, a + (i - N / 2) * 1.1, 1.1 - (i % 3) * 0.35, 1.7 * k * R.r(0.8, 1.15), 1.5, lod ? 2 : 3, nrm, 0.8, -0.3);
      }
    }
  };

  /** Lady palm clump. */
  const lady: Plant = (g, R, o, k, lod) => {
    const nrm = outward(lift(o, 0.2), 0.6), N = lod ? 7 : 18;
    for (let i = 0; i < N; i++) {
      const az = R.r(0, 6.28), r = R.r(0.1, 0.7), h = R.r(0.5, 2.0), top = add(lift(o, h * k), dirOf(az, 0), r * (0.6 + h * 0.4) * k);
      if (!lod && i % 4 === 0) g.use(PLAIN, [0.07, 0.07, 0.04]).tube([add(o, dirOf(az, 0), r * 0.5), top], 0.015, 3, () => 0.4);
      g.c = mul([0.9, 1.0, 0.9], R.r(0.8, 1.15));
      const ao = 0.4 + 0.6 * (h / 2);
      g.card(P.fan0, top, dirOf(az, R.r(0.1, 1.0)), add(dirOf(az, 1.0), jit(R, 0.5)), (lod ? 1.1 : R.r(0.7, 0.95)) * k, nrm, ao * 0.8, ao);
    }
  };

  /** Fan palm on a trunk of height T. */
  const fan = (T0: number, size: number, n: number, tone: V, bark: V): Plant => (g, R, o, k, lod) => {
    const T = T0 * k, c = lift(o, T), S = size * k;
    g.use(SCAN.palm, bark).tube([lift(o, -0.4), lift(o, 0.5), lift(o, T * 0.6), c], (i) => [0.4, 0.3, 0.27, 0.3][i] * Math.min(1.2, 0.6 + size * 0.3), lod ? 5 : 9, (i) => 0.6 + i * 0.12, 0.8);
    const nrm = outward(lift(c, -0.4), 0.35), N = lod ? Math.ceil(n / 2) : n;
    for (let i = 0; i < N; i++) {
      const t = i / N, az = i * 2.4, d = dirOf(az, 1.3 - t * 2.1), at = add(c, d, S * 0.7);
      if (!lod) g.use(PLAIN, [0.12, 0.13, 0.08]).tube([c, at], 0.035, 3, () => 0.6);
      g.c = mul(tone, R.r(0.85, 1.15));
      const grow = norm(add(d, UP, 0.3));
      let face = norm(add(add(d, UP, 0.8), sideOf(az), R.r(-0.8, 0.8)));
      if (Math.abs(grow[0] * face[0] + grow[1] * face[1] + grow[2] * face[2]) > 0.93) face = sideOf(az);
      g.card(P.fan0, at, grow, face, S * (lod ? 1.3 : 1), nrm, 0.55, 1, lod ? 0 : 0.22);
    }
  };

  /** Feather palm. */
  const feather = (T0: number, L: number, n: number, tone: V, lean: number, cells: Cell[]): Plant => (g, R, o, k, lod) => {
    const T = T0 * k, a = R.r(0, 6.28), pts: V[] = [];
    for (let i = 0; i <= 5; i++) { const t = i / 5; pts.push(add(lift(o, -0.4 + (T + 0.4) * t), dirOf(a, 0), lean * T * (t * 1.5 - t * t * 0.6))); }
    g.use(SCAN.palm, [1.0, 0.97, 0.92]).tube(pts, (i) => 0.17 + 0.1 * Math.exp(-i), lod ? 5 : 8, (i) => 0.7 + i * 0.05, 0.8);
    const c = pts[5], nrm = outward(lift(c, -1.2), 0.4), N = lod ? 9 : n;
    g.use(PLAIN, [0.1, 0.11, 0.05]).tube([lift(c, -0.5), c, lift(c, 0.4)], (i) => [0.17, 0.24, 0.08][i], 6);
    for (let i = 0; i < N; i++) {
      const t = i / N;
      g.c = mul(tone, R.r(0.85, 1.12));
      frond(g, R.pick(cells), c, i * 2.4, 1.3 - t * 1.7, L * k * R.r(0.85, 1.1), 1.2 + t * 0.6, lod ? 3 : 5, nrm, 0.9, -0.5, 0.55);
    }
  };

  /** Frangipani: forking limbs with rosettes. */
  const frangi: Plant = (g, R, o, k, lod) => {
    const tips: V[] = [];
    const fork = (p: V, d: V, L: number, r: number, depth: number) => {
      const e = add(p, d, L);
      g.use(SCAN.palm, [1.2, 1.25, 1.35]).tube([p, e], (i) => (i ? r * 0.8 : r), lod ? 3 : 5, () => 0.7 + depth * 0.1);
      if (depth === 2) { tips.push(e); return; }
      const a0 = R.r(0, 6.28);
      for (let i = 0; i < 3; i++) fork(e, norm(add(add(mul(d, 0.6), dirOf(a0 + i * 2.1, 0.5), 0.9), UP, 0.2)), L * R.r(0.7, 0.9), r * 0.72, depth + 1);
    };
    fork(lift(o, -0.3), norm([0.15, 1, 0.05]), 1.6 * k, 0.16 * k, 0);
    const nrm = outward(lift(o, 1.8 * k), 0.5);
    tips.forEach((p, i) => {
      g.c = mul([1.1, 1.15, 1.0], R.r(0.85, 1.15));
      g.card(i % 2 ? P.ros0 : P.ros1, lift(p, 0.15), sideOf(i * 2.4), norm(add(UP, jit(R, 0.4))), 1.5 * k, nrm, 0.75, 1, lod ? 0 : -0.15);
      g.card(P.side0, lift(p, -0.2), UP, dirOf(i * 1.7, 0), 1.1 * k, nrm, 0.6, 1);
      if (!lod && i % 2) { g.c = [1, 1, 1]; g.card(P.bloom1, add(p, dirOf(i, 0.8), 0.5), UP, dirOf(i, 0.2), 0.5, nrm, 1, 1); }
    });
  };

  /** Heliconia or ginger: upright paddle leaves. */
  const ginger = (far: Cell, tone: V, bract?: Cell): Plant => (g, R, o, k, lod) => {
    const nrm = outward(lift(o, 0), 0.8);
    if (lod) { for (let i = 0; i < 2; i++) { g.c = tone; g.card(far, lift(o, -0.05), UP, dirOf(i * 1.57 + R.next(), 0.1), 1.5 * k, nrm, 0.4, 1); } return; }
    for (let i = 0; i < 7; i++) {
      const az = i * 2.4 + R.r(-0.3, 0.3), b = add(lift(o, R.r(0.2, 0.6) * k), dirOf(az, 0), 0.15 * k);
      g.use(PLAIN, [0.07, 0.1, 0.03]).tube([o, b], 0.015, 3, () => 0.4);
      g.c = mul(tone, R.r(0.85, 1.15));
      g.ribbon(arc(b, dirOf(az, R.r(0.9, 1.35)), R.r(0.8, 1.2) * k, 0.8, 3), sideOf(az), () => 0.14 * k, i % 2 ? U.paddle0 : U.paddle1, nrm, { ao0: 0.4, ao1: 1 });
    }
    if (bract) for (let i = 0; i < 2; i++) { g.c = [1, 1, 1]; g.card(bract, add(lift(o, 0.9 * k), dirOf(i * 3, 0), 0.25), UP, dirOf(i * 2, 0), 0.45 * k, nrm, 0.9, 1); }
  };

  /** Cordyline: upright burgundy straps on short stems. */
  const cordyline: Plant = (g, R, o, k, lod) => {
    const nrm = outward(lift(o, 0.1), 0.7);
    for (let s = 0; s < (lod ? 2 : 3); s++) {
      const a = s * 2.1 + R.next(), top = add(lift(o, R.r(0.5, 1.0) * k), dirOf(a, 0), 0.2 * k);
      g.use(PLAIN, [0.08, 0.05, 0.04]).tube([o, top], 0.025, 3, () => 0.5);
      for (let i = 0; i < (lod ? 5 : 8); i++) {
        const az = i * 2.4;
        g.c = mul([0.62, 0.6, 0.62], R.r(0.8, 1.2));
        g.ribbon(arc(lift(top, -0.1), dirOf(az, 1.3 - (i / 10) * 0.9), 0.65 * k, 0.7, 2), sideOf(az), () => 0.08 * k, U.ti, nrm, { ao0: 0.5, ao1: 1 });
      }
    }
  };

  return {
    lily: straps(16, 0.75, 0.035, [0.03, 0.06, 0.02], [0.1, 0.17, 0.04], 1.4, U['lod-cluster.strap'], [1.1, 1.15, 1.0], [0.6, 0.6, 0.55]),
    strap: straps(16, 0.75, 0.035, [0.03, 0.06, 0.02], [0.1, 0.17, 0.04], 1.4, U['lod-cluster.strap'], [1.1, 1.15, 1.0]),
    grass: straps(14, 0.55, 0.022, [0.03, 0.055, 0.02], [0.09, 0.14, 0.04], 1.6, U.turf0, [1.1, 1.2, 1.0]),
    silvergrass: straps(14, 0.6, 0.025, [0.06, 0.08, 0.06], [0.24, 0.28, 0.22], 1.5, U.turf1, [1.5, 1.7, 1.7]),
    goldgrass: straps(14, 0.55, 0.025, [0.08, 0.09, 0.02], [0.26, 0.26, 0.06], 1.5, U.turf0, [1.8, 1.7, 0.8]),
    bromeliad: rosette(14, 0.55, 0.06, [0.06, 0.1, 0.03], [0.16, 0.2, 0.06], 1.0, [0.2, 0.08, 0.05]),
    redbrom: rosette(14, 0.5, 0.06, [0.07, 0.04, 0.03], [0.12, 0.09, 0.05], 1.0, [0.2, 0.07, 0.05]),
    agave: rosette(20, 1.3, 0.1, [0.05, 0.08, 0.08], [0.13, 0.18, 0.18], 0.35),
    snake: rosette(10, 0.8, 0.05, [0.03, 0.06, 0.03], [0.12, 0.15, 0.05], 0.1),
    shrub: shrub([U.deep0, H.murraya0, H.murraya1, U.broad0], U['lod-cluster.deep0'], 0.8, 1.2, 22, [1.1, 1.15, 1.0], 0.7),
    gold: shrub([U.gold0, H.duranta0, H.duranta1], U['lod-cluster.gold0'], 0.6, 0.8, 16, [1.2, 1.25, 0.9], 0.55),
    ixora: shrub([H.ixora0, H.ixora1], U['lod-cluster.ixR0'], 0.55, 0.8, 14, [1.1, 1.1, 1.1], 0.55),
    purple: shrub([H.phyl0, H.phyl1], U['lod-cluster.purple0'], 0.5, 0.6, 12, [1.1, 1.1, 1.1], 0.5),
    white: shrub([U.murrayaW0, H.murraya0], U['lod-cluster.murrayaW0'], 0.6, 0.85, 14, [1.15, 1.15, 1.05], 0.55),
    hedge: shrub([H.murraya0, H.murraya1, U.deep0, U.broad0], H['lod-cluster.murraya0'], 1.1, 2.2, 34, [1.05, 1.1, 1.0], 0.95),
    cover: cover([H.murraya0, U.deep0, U.broad0], U['lod-cluster.deep0'], [1.2, 1.25, 1.05]),
    coverg: cover([U.gold0, H.duranta1], U['lod-cluster.gold0'], [1.2, 1.2, 1.0]),
    coverr: cover([H.phyl0, H.phyl1], U['lod-cluster.purple0'], [1.1, 1.0, 1.05]),
    fern: leafy([U.fern, U.fern1], U['lod-cluster.fern'], 12, 0.9, 0, [0.5, 1.3], 1.3, [1.15, 1.2, 1], 1.3),
    philo: leafy([U.split0, U.split1], U['lod-cluster.split0'], 8, 0.75, 0.6, [0.0, 0.8], 0.9, [1.05, 1.1, 1.0]),
    alo: leafy([U.alo0, U.alo1], U['lod-cluster.alo0'], 7, 0.9, 0.9, [0.1, 0.9], 1.0, [1.05, 1.1, 1.0]),
    heart: leafy([U.heart0, U.heart1], U['lod-cluster.heart0'], 9, 0.5, 0.4, [0.1, 0.9], 0.9, [1.1, 1.15, 1.0]),
    cycad: cycad(0.5, 1.3, 16, [0.85, 1.0, 0.8]),
    bigcycad: cycad(1.3, 1.9, 20, [0.85, 1.0, 0.8]),
    dracaena: dracaena(3.0, 5, [0.06, 0.1, 0.02], [0.3, 0.32, 0.07], [1.35, 1.4, 0.8], U['lod-cluster.lime']),
    dracaenag: dracaena(2.6, 5, [0.04, 0.08, 0.03], [0.12, 0.18, 0.06], [1.2, 1.3, 1.0], U['lod-cluster.strap']),
    cane: cane(3.6, 5, [1.05, 1.1, 0.85]),
    lady, cordyline, frangi,
    ginger: ginger(U['lod-cluster.heli0'], [1.1, 1.15, 0.95], U.bract0),
    ginger2: ginger(U['lod-cluster.heli1'], [1.1, 1.15, 0.95], U.bract1),
    fanpalm: fan(3.6, 1.9, 24, [1.0, 1.05, 0.9], [0.7, 0.66, 0.6]),
    lowfan: fan(1.0, 1.5, 20, [1.0, 1.05, 0.9], [0.7, 0.66, 0.6]),
    bismarck: fan(3.4, 2.2, 26, [1.5, 1.9, 3.4], [0.75, 0.72, 0.7]),
    coco: feather(6.0, 3.6, 18, [0.95, 1.0, 1.0], 0.22, [P.coco0, P.coco1]),
    alex: feather(4.5, 2.6, 12, [0.95, 1.05, 0.95], 0.03, [P.alex, P.royal0]),
  };
}
