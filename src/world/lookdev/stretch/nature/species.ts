// Plants of the Heritage Gardens, after the operator's species lists and photos of the path.
import { Leaf, Scan, type Cell } from './assets';
import { BLADE, Mesh, SOLID, UP, arc, scale3, scanCode, v3, type C3, type V } from './mesh';
import { crossCards, model, outward, rosette, shrub, tree, type Model } from './plants';

type Cells = Record<string, Cell>[];
const dirOf = (az: number, el: number) => v3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
const sideOf = (az: number) => v3(-Math.sin(az), 0, Math.cos(az));

/** Two-sided pinnate frond. */
function frond(m: Mesh, cell: Cell, o: V, az: number, el: number, len: number, droop: number, segs: number, nrm: (p: V) => V, o2: { wide?: number; vee?: number; sway?: number; roll?: number } = {}) {
  const sp = arc(o, dirOf(az, el), len, droop, segs), w = len * (cell.sizeM[0] / cell.sizeM[1]) * (o2.wide ?? 1);
  const side = sideOf(az); side.y = o2.roll ?? 0; side.normalize();
  const sw = o2.sway ?? 0.15;
  for (const hf of [1, -1] as const) m.ribbon(sp, side, () => w, cell, nrm, { half: hf, vee: o2.vee ?? -0.4, ao0: 0.55, ao1: 1, sway0: sw, sway1: sw + 0.25 });
  return sp;
}

/** Coconut palm: slender curved ringed trunk leaning toward +X, full crown, nuts under it. */
export function coconut(C: Cells, name: string, H: number, lean: number, seed: number) {
  return model(name, true, (m, R, lod) => {
    const P = C[Leaf.Palm], n = lod ? 5 : 14, pts: V[] = [];
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(v3(lean * H * (t * 1.5 - t * t * 0.6), -0.5 + (H + 0.5) * t, 0)); }
    m.code = scanCode(Scan.Palm); m.tint = [1.15, 1.12, 1.08]; m.phase = R.next();
    m.tube(pts, pts.map((_, i) => 0.15 + 0.1 * Math.exp(-i / n * 9) - 0.03 * (i / n)), lod ? 5 : 10, { tile: 1.0, sway: pts.map((p) => (p.y / H) * 0.12), ao: pts.map((p) => 0.75 + 0.25 * (p.y / H)) });
    const top = pts[n].clone();
    m.code = SOLID; m.tint = [0.1, 0.1, 0.05];
    m.tube([top.clone().add(v3(0, -0.2, 0)), top.clone().add(v3(0, 0.3, 0)), top.clone().add(v3(0, 0.7, 0))], [0.13, 0.24, 0.08], lod ? 4 : 8, { sway: [0.12, 0.12, 0.12] });
    const c = top.clone().add(v3(0, 0.35, 0)), nrm = outward(c.clone().add(v3(0, -1.2, 0)), 0.5);
    const nf = lod ? 13 : 24;
    for (let i = 0; i < nf; i++) {
      const k = i / nf, az = i * 2.39996, el = 1.3 - k * 1.75;
      m.tint = scale3([0.95, 1.0, 1.0], R.r(0.85, 1.12));
      frond(m, P[i % 9 === 8 && k > 0.6 ? 'old' : i % 2 ? 'coco0' : 'coco1'], c, az, el, 3.8 * R.r(0.85, 1.1), 1.3 + k * 0.5, lod ? 4 : 8, nrm, { wide: lod ? 1.0 : 0.9, vee: -0.55, roll: R.r(-0.3, 0.3) });
    }
    if (!lod) for (let i = 0; i < 3; i++) {
      const az = i * 2.1, f = dirOf(az, 0);
      m.tint = [0.9, 0.9, 0.8];
      m.card(P.nuts, top.clone().addScaledVector(f, 0.3).add(v3(0, 0.2, 0)), UP, f, 0.6, nrm, { ao0: 0.6, ao1: 0.7, sway0: 0.12, sway1: 0.12 });
    }
  }, seed);
}

/** Fan palm. Palmyra has a stout dark trunk and a round head; the date-like palm by the grove is lower and bushier. */
export function fanPalm(C: Cells, name: string, H: number, size: number, n: number, tone: C3, seed: number) {
  return model(name, true, (m, R, lod) => {
    const P = C[Leaf.Palm];
    m.code = scanCode(Scan.Palm); m.tint = [0.6, 0.58, 0.55]; m.phase = R.next();
    m.tube([v3(0, -0.5, 0), v3(0, 0.6, 0), v3(0.1, H * 0.6, 0), v3(0.1, H, 0)], [0.36, 0.28, 0.25, 0.27], lod ? 5 : 10, { tile: 1.2 });
    const c = v3(0.1, H, 0), nrm = outward(c.clone().add(v3(0, -0.5, 0)), 0.4), N = lod ? Math.ceil(n / 2) : n;
    for (let i = 0; i < N; i++) {
      const k = i / N, az = i * 2.39996, d = dirOf(az, 1.35 - k * 2.2), at = c.clone().addScaledVector(d, size * 0.75);
      if (!lod) { m.code = SOLID; m.tint = [0.1, 0.11, 0.05]; m.tube([c, at], [0.04, 0.025], 3); }
      m.tint = scale3(tone, R.r(0.85, 1.15));
      const face = d.clone().addScaledVector(UP, 0.8).addScaledVector(sideOf(az), R.r(-0.7, 0.7)).normalize();
      const grow = d.clone().addScaledVector(UP, 0.3).normalize();
      if (Math.abs(grow.dot(face)) > 0.95) face.copy(sideOf(az));
      m.card(P.fan0, at, grow, face, size * (lod ? 1.3 : 1), nrm, { fold: lod ? 0 : 0.2, ao0: 0.6, ao1: 1, sway0: 0.05, sway1: 0.15 });
    }
  }, seed);
}

/** Lady palm: a dense clump of thin canes carrying small fans. */
export function ladyPalm(C: Cells, seed: number) {
  return model('lady', false, (m, R, lod) => {
    const P = C[Leaf.Palm], nrm = outward(v3(0, 0.3, 0), 0.6), N = lod ? 14 : 46;
    for (let i = 0; i < N; i++) {
      const az = R.r(0, 6.28), r = R.r(0.1, 0.7), h = R.r(0.5, 2.1);
      const top = v3(Math.cos(az) * r * (0.6 + h * 0.4), h, Math.sin(az) * r * (0.6 + h * 0.4));
      m.phase = R.next();
      if (!lod && i % 3 === 0) { m.code = SOLID; m.tint = [0.08, 0.08, 0.04]; m.tube([v3(top.x * 0.5, 0, top.z * 0.5), top], [0.015, 0.012], 3, { ao: [0.3, 0.6] }); }
      m.tint = scale3([0.85, 0.95, 0.9], R.r(0.8, 1.15));
      const d = dirOf(az, R.r(0.1, 1.0)), ao = 0.4 + 0.6 * (h / 2.1);
      m.card(P.fan0, top, d, dirOf(az, 1.2).addScaledVector(R.dir(), 0.5), lod ? 1.1 : R.r(0.55, 0.75), nrm, { ao0: ao * 0.8, ao1: ao, sway0: 0.02, sway1: 0.06 });
    }
  }, seed);
}

/** Frangipani: forking grey limbs ending in rosettes of long leaves and flower heads. */
export function frangipani(C: Cells, name: string, bloom: C3, seed: number) {
  return model(name, true, (m, R, lod) => {
    const P = C[Leaf.Palm], tips: { p: V; d: V }[] = [];
    m.code = scanCode(Scan.Palm); m.tint = [1.2, 1.25, 1.4]; m.phase = R.next();
    const fork = (o: V, d: V, len: number, r: number, depth: number) => {
      const mid = o.clone().addScaledVector(d, len * 0.5).add(v3(0, -len * 0.08, 0)), e = o.clone().addScaledVector(d, len).add(v3(0, len * 0.12, 0));
      m.tube(lod ? [o, e] : [o, mid, e], lod ? [r, r * 0.8] : [r, r * 0.9, r * 0.8], lod ? 3 : depth < 2 ? 7 : 5, { ao: (lod ? [0, 1] : [0, 0.5, 1]).map((t) => 0.6 + (depth + t) * 0.1) });
      if (depth === 3) { tips.push({ p: e, d: e.clone().sub(mid).normalize() }); return; }
      const n = depth === 0 ? 3 : depth === 3 - 1 ? 2 : 3, a0 = R.r(0, 6.28);
      for (let i = 0; i < n; i++) {
        const nd = d.clone().multiplyScalar(0.7).addScaledVector(dirOf(a0 + (i / n) * 6.28, 0.5), 0.85).add(v3(0, 0.25, 0)).normalize();
        fork(e, nd, len * R.r(0.7, 0.9), r * 0.75, depth + 1);
      }
    };
    fork(v3(0, -0.3, 0), v3(0.1, 1, 0).normalize(), 1.7, 0.17, 0);
    const nrm = outward(v3(0, 2.2, 0), 0.5);
    tips.forEach(({ p, d }, i) => {
      m.tint = scale3([1.15, 1.15, 1.0], R.r(0.85, 1.15));
      const face = d.clone().addScaledVector(UP, 0.5).normalize(), g = sideOf(i * 2.4);
      m.card(P.side0, p.clone().addScaledVector(d, -0.25), d, dirOf(i * 1.7 + 1.6, 0), lod ? 1.3 : 1.0, nrm, { ao0: 0.7, ao1: 1, sway0: 0.08, sway1: 0.12 });
      m.card(i % 2 ? P.ros0 : P.ros1, p.clone().addScaledVector(d, 0.2), g, face, lod ? 1.8 : 1.4, nrm, { fold: lod ? 0 : -0.15, ao0: 0.8, ao1: 1, sway0: 0.08, sway1: 0.12 });
      m.card(P.side0, p, UP, dirOf(i * 1.7, 0), lod ? 1.4 : 1.05, nrm, { ao0: 0.7, ao1: 1, sway0: 0.08, sway1: 0.12 });
      if (!lod) for (let k = 0; k < 3; k++) {
        const o = dirOf(i * 2.4 + k * 2.1, 0.35), at = p.clone().addScaledVector(o, 0.55);
        m.card(k % 2 ? P.ros1 : P.ros0, at, sideOf(i + k * 2), o.clone().addScaledVector(UP, 0.9).normalize(), 1.15, nrm, { fold: -0.15, ao0: 0.7, ao1: 0.95, sway0: 0.08, sway1: 0.12 });
      }
      if (!lod && i % 3 === 0) {
        m.tint = bloom;
        m.card(P.bloom0, p.clone().addScaledVector(d, 0.55), g, face, 0.5, nrm, { ao0: 1, ao1: 1, sway0: 0.12, sway1: 0.12 });
        m.card(P.bloom1, p.clone().addScaledVector(d, 0.45), UP, dirOf(i, 0), 0.55, nrm, { ao0: 1, ao1: 1, sway0: 0.12, sway1: 0.12 });
      }
    });
  }, seed);
}

/** King sago cycad: a stiff rosette of dark fronds on a short trunk. */
export function cycad(C: Cells, seed: number) {
  return model('cycad', false, (m, R, lod) => {
    const P = C[Leaf.Palm];
    m.code = scanCode(Scan.Palm); m.tint = [0.7, 0.6, 0.5];
    m.tube([v3(0, -0.1, 0), v3(0, 0.5, 0), v3(0, 0.6, 0)], [0.2, 0.19, 0.1], lod ? 5 : 8);
    const c = v3(0, 0.55, 0), nrm = outward(v3(0, 0.2, 0), 0.8), N = lod ? 12 : 30;
    for (let i = 0; i < N; i++) {
      m.tint = scale3([0.8, 0.95, 0.8], R.r(0.85, 1.15)); m.phase = R.next();
      frond(m, P.alex, c, i * 2.4, 1.1 - (i / N) * 0.9, 1.2 * R.r(0.85, 1.1), 0.6, lod ? 2 : 4, nrm, { wide: lod ? 0.9 : 0.6, vee: 0.3, sway: 0 });
    }
  }, seed);
}

/** Clipped mound: a solid leafy core with a fringe of sprigs. */
export function mound(C: Cells, name: string, kind: string, r: number, h: number, tone: C3, seed: number) {
  return model(name, false, (m, R, lod) => {
    const H = C[Leaf.Hedge], core = H[`core.${kind}`], [u0, v0, u1, v1] = core.rect;
    const nu = lod ? 8 : 14, nv = lod ? 3 : 5, ph = R.r(0, 6);
    const at = (i: number, j: number, k = 1) => {
      const a = (i / nu) * 6.2832, th = (j / nv) * 1.75, lump = 1 + 0.08 * Math.sin(a * 3 + ph);
      return v3(Math.sin(th) * Math.cos(a) * r * lump * k, Math.cos(th) * h * k - 0.02, Math.sin(th) * Math.sin(a) * r * lump * k);
    };
    const nrm = (p: V) => v3(p.x / (r * r), (p.y + 0.1) / (h * h), p.z / (r * r)).normalize().addScaledVector(UP, 0.3).normalize();
    const ao = (p: V) => 0.45 + 0.55 * Math.min(1, Math.max(0, p.y / h));
    m.code = core.layer; m.tint = scale3(tone, 0.8);
    const inset = (t: number, a: number, b: number) => a + (b - a) * (0.08 + 0.84 * t);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const b = m.count, ou = R.r(0, 0.5), ov = R.r(0, 0.5);
      for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const p = at(i + di, j + dj); m.vert(p, nrm(p), inset(ou + di * 0.5, u0, u1), inset(ov + dj * 0.5, v0, v1), ao(p), 0); }
      m.grid(b, 2, 2);
    }
    const N = lod ? 8 : 44;
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / N) * 1.05, a = i * 2.4, q = Math.sqrt(Math.max(0, 1 - y * y));
      const p = v3(Math.cos(a) * q * r, y * h, Math.sin(a) * q * r), n = nrm(p);
      const d = sideOf(a + R.r(-1, 1)).addScaledVector(UP, 0.4).normalize();
      m.tint = scale3(tone, R.r(0.95, 1.2));
      const cell = H[lod ? `lod-cluster.${kind}0` : `${kind}${i % 2}`], s = lod ? r * 1.1 : 0.42;
      m.card(cell, p.addScaledVector(d, -s * (0.5 - cell.pivot[1])), d, n.clone().addScaledVector(R.dir(), 0.4), s, nrm, { ao0: ao(p), ao1: ao(p), sway0: 0, sway1: 0.01 });
    }
  }, seed);
}

/** Border grass in crossed cards over a few real blades. */
export function border(C: Cells, name: string, h: number, tone: C3, c0: C3, c1: C3, seed: number) {
  return model(name, false, (m, R, lod) => {
    const U = C[Leaf.Under], nrm = outward(v3(0, -h * 0.6, 0), 1.2);
    for (let i = 0; i < (lod ? 2 : 3); i++) {
      const a = i * 1.05 + R.r(0, 0.4), c = i % 2 ? U.turf1 : U.turf0;
      m.tint = scale3(tone, R.r(0.9, 1.1)); m.phase = R.next();
      m.card(c, v3(0, -0.04, 0), UP, dirOf(a, 0.2), h * 1.5, nrm, { ao0: 0.5, ao1: 1, sway0: 0, sway1: 0.03 });
    }
    if (lod) return;
    m.code = BLADE;
    for (let i = 0; i < 22; i++) {
      const az = R.r(0, 6.28), r = 0.35 * Math.sqrt(R.next());
      const sp = arc(v3(Math.cos(az) * r, -0.03, Math.sin(az) * r), dirOf(az, R.r(0.9, 1.4)), h * R.r(0.8, 1.3), R.r(1, 1.8), 3);
      const k = R.r(0.8, 1.2); m.phase = R.next();
      m.ribbon(sp, sideOf(az), (t) => 0.016 * (1 - t * t * 0.95), null, nrm, { ao0: 0.35, ao1: 1, sway0: 0, sway1: 0.04, t0: scale3(c0, k), t1: scale3(c1, k) });
    }
  }, seed);
}

/** Stiff strap leaves: pandan, or the blue-grey agave by the Indian Garden. */
export function straps(name: string, n: number, len: number, w: number, c0: C3, c1: C3, droop: number, seed: number) {
  return model(name, false, (m, R, lod) => {
    const nrm = outward(v3(0, -0.2, 0), 0.7), N = lod ? Math.ceil(n / 2) : n;
    m.code = BLADE;
    for (let i = 0; i < N; i++) {
      const az = i * 2.4 + R.r(-0.2, 0.2), k = i / N;
      const sp = arc(v3(Math.cos(az) * 0.08, 0, Math.sin(az) * 0.08), dirOf(az, 1.35 - k * 0.95), len * R.r(0.75, 1.15), droop * (0.4 + k), lod ? 2 : 4);
      const t = R.r(0.85, 1.15); m.phase = R.next();
      m.ribbon(sp, sideOf(az), (s) => w * (0.7 + 0.6 * Math.sin(Math.min(1, s * 1.4 + 0.2) * 3.14) * 0.6) * (1 - s ** 3) * (lod ? 1.5 : 1) + 0.002, null, nrm,
        { vee: lod ? 0 : 0.5, ao0: 0.35, ao1: 1, sway0: 0, sway1: 0.03, t0: scale3(c0, t), t1: scale3(c1, t) });
    }
  }, seed);
}

/** Galangal: upright canes with alternating lance leaves. */
export function galangal(C: Cells, seed: number) {
  return model('galangal', false, (m, R, lod) => {
    const U = C[Leaf.Under], nrm = outward(v3(0, 0, 0), 0.9);
    const N = lod ? 5 : 8;
    for (let i = 0; i < N; i++) {
      const az = R.r(0, 6.28), r = R.r(0.05, 0.4), h = R.r(0.7, 1.25);
      const o = v3(Math.cos(az) * r, 0, Math.sin(az) * r), top = o.clone().add(v3(Math.cos(az) * 0.3, h * 0.75, Math.sin(az) * 0.3));
      m.phase = R.next();
      if (!lod) { m.code = SOLID; m.tint = [0.08, 0.12, 0.03]; m.tube([o, top], [0.014, 0.008], 3, { ao: [0.3, 0.7] }); }
      const L = lod ? 3 : 6;
      for (let k = 0; k < L; k++) {
        const t = 0.35 + (0.65 * k) / L, a = az + (k % 2) * 3.14 + R.r(-0.6, 0.6);
        m.tint = scale3([1.1, 1.15, 0.9], R.r(0.85, 1.15));
        m.ribbon(arc(o.clone().lerp(top, t), dirOf(a, 0.7), lod ? 0.6 : 0.45, 1.0, lod ? 1 : 3), sideOf(a), () => (lod ? 0.12 : 0.07), U[`paddle${k % 2}`], nrm, { ao0: 0.5 + t * 0.3, ao1: 1, sway0: 0.02, sway1: 0.06 });
      }
    }
  }, seed);
}

/** Dracaena-like clump of narrow arching leaves seen left of the path to the Indian Garden. */
export function dracaena(seed: number) {
  return model('dracaena', true, (m, R, lod) => {
    for (let s = 0; s < 5; s++) {
      const a = s * 1.3, top = v3(Math.cos(a) * R.r(0.4, 1.1), R.r(2.2, 4.2), Math.sin(a) * R.r(0.4, 1.1));
      m.code = scanCode(Scan.Palm); m.tint = [0.8, 0.75, 0.7]; m.phase = R.next();
      m.tube([v3(top.x * 0.3, -0.3, top.z * 0.3), top], [0.09, 0.06], lod ? 3 : 6);
      const nrm = outward(top.clone().add(v3(0, -0.6, 0)), 0.6), N = lod ? 16 : 44;
      m.code = BLADE;
      for (let i = 0; i < N; i++) {
        const az = i * 2.4, k = i / N, t = R.r(0.8, 1.2);
        m.ribbon(arc(top, dirOf(az, 1.3 - k * 1.4), R.r(1.1, 1.6), 1.2 + k, lod ? 2 : 4), sideOf(az), (q) => (lod ? 0.07 : 0.035) * (1 - q * q * 0.9), null, nrm,
          { ao0: 0.4, ao1: 1, sway0: 0.05, sway1: 0.15, t0: scale3([0.05, 0.08, 0.03], t), t1: scale3([0.12, 0.17, 0.06], t) });
      }
    }
  }, seed);
}

/** Columnar false ashoka, the dark spires behind the path to the Indian Garden. */
export function ashoka(C: Cells, seed: number) {
  return model('ashoka', true, (m, R, lod) => {
    const H = C[Leaf.Hedge], B = C[Leaf.Broad], top = 14;
    m.code = scanCode(Scan.Bark); m.tint = [0.8, 0.8, 0.8];
    m.tube([v3(0, -0.4, 0), v3(0, 12, 0)], [0.25, 0.06], lod ? 4 : 7);
    const N = lod ? 40 : 150;
    for (let i = 0; i < N; i++) {
      const t = i / N, y = 3 + t * (top - 3), r = 1.5 * (1 - t * 0.75) * Math.min(1, 0.6 + t * 4), a = i * 2.4;
      const p = v3(Math.cos(a) * r * 0.7, y, Math.sin(a) * r * 0.7), out = dirOf(a, 0);
      const nrm = () => out.clone().addScaledVector(UP, 0.4).normalize();
      m.tint = scale3([0.75, 0.85, 0.75], R.r(0.8, 1.2)); m.phase = R.next();
      const d = v3(out.x * 0.35, -1, out.z * 0.35).normalize();
      m.card(lod ? B['lod-cluster4'] : H[`lod-cluster.murraya0`], p.clone().addScaledVector(d, -0.6), d, out.clone().addScaledVector(R.dir(), 0.5), lod ? 2.4 : 1.6, nrm, { ao0: 0.9, ao1: 0.6, sway0: t * 0.2, sway1: t * 0.2 + 0.05 });
    }
  }, seed);
}

/** Upright scholar rock: a waisted, twisting column eaten into by deep pockets. */
export function scholar(name: string, H: number, W: number, seed: number) {
  return model(name, false, (m, R, lod) => {
    m.code = scanCode(Scan.Rock);
    const ph = [0, 1, 2, 3, 4, 5].map(() => R.r(0, 6.28));
    const pockets = Array.from({ length: 26 }, () => ({ a: R.r(0, 6.28), t: R.r(0.1, 0.93), ra: R.r(0.25, 0.6), rt: R.r(0.03, 0.09), k: R.r(0.3, 0.65) }));
    const nu = lod ? 10 : 32, nv = lod ? 14 : 56, P: V[][] = [], K: number[][] = [];
    for (let j = 0; j <= nv; j++) {
      const t = j / nv, y = -0.3 + t * (H + 0.3);
      const c = v3(Math.sin(t * 3.5 + ph[0]) * W * 0.3 + t * W * 0.35, y, Math.cos(t * 3 + ph[1]) * W * 0.2);
      // A slab on edge: narrow foot, one waist, shoulders high up and a blunt tip.
      let r = W * (0.62 + 0.4 * Math.min(1, t * 1.6) - 0.2 * Math.exp(-(((t - 0.42) / 0.09) ** 2)) + 0.08 * Math.sin(t * 13 + ph[2]));
      r *= t > 0.8 ? Math.max(0.12, 1 - ((t - 0.8) / 0.2) ** 1.6) : 1;
      if (j === nv) r = 0.01;
      const row: V[] = [], kr: number[] = [];
      for (let i = 0; i <= nu; i++) {
        const a = (i / nu) * 6.2832, tw = a + t * 1.2 + ph[4];
        const crag = Math.abs(Math.sin(a * 4 + t * 9 + ph[5])) + 0.6 * Math.abs(Math.sin(a * 7 - t * 23 + ph[0])) + 0.35 * Math.sin(a * 11 + t * 47);
        let q = 0.75 + 0.3 * crag + 0.15 * Math.sin(tw * 3 + t * 5 + ph[3]);
        let pit = 0;
        for (const o of pockets) {
          const da = Math.atan2(Math.sin(a - o.a), Math.cos(a - o.a)) / o.ra, dt = (t - o.t) / o.rt, e = da * da + dt * dt;
          if (e < 1) pit = Math.max(pit, o.k * Math.min(1, (1 - e) * 1.8));
        }
        q *= 1 - pit;
        row.push(v3(c.x + Math.cos(a) * r * q * 1.15, y, c.z + Math.sin(a) * r * q * 0.7)); kr.push(pit + (1 - crag) * 0.15);
      }
      P.push(row); K.push(kr);
    }
    const base = m.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = P[j][i], t = j / nv;
      const du = P[j][(i + 1) % nu].clone().sub(P[j][(i + nu - 1) % nu]), dv = P[Math.min(nv, j + 1)][i].clone().sub(P[Math.max(0, j - 1)][i]);
      const n = dv.cross(du).normalize();
      if (j === nv) n.set(0, 1, 0);
      const a = (i / nu) * 6.2832;
      const stain = 0.5 + 0.5 * Math.sin(a * 3 + t * 11 + ph[2]) * Math.sin(a * 5 - t * 7 + ph[3]);
      const g = 0.7 + 0.5 * stain;
      const ao = Math.max(0.15, 1 - K[j][i] * 1.5) * (0.7 + 0.3 * t);
      m.vert(p, n, (i / nu) * 2 + ph[0], p.y * 0.45, ao, 0, [g, g, g * 1.02]);
    }
    m.grid(base, nv + 1, nu + 1);
  }, seed);
}

/** Golden bamboo clump, culms bare in the lower third. */
export function goldenBamboo(C: Cells, seed: number) {
  return model('bamboo', true, (m, R, lod) => {
    const F = C[Leaf.Fine], n = lod ? 12 : 30;
    for (let i = 0; i < n; i++) {
      const a = R.r(0, 6.28), r = R.r(0.1, 1.1), H = R.r(7, 11);
      const pts = arc(v3(Math.cos(a) * r, -0.3, Math.sin(a) * r), dirOf(a, R.r(1.35, 1.52)), H, R.r(0.3, 0.7), lod ? 4 : 9);
      m.code = SOLID; m.tint = R.next() < 0.7 ? scale3([0.5, 0.38, 0.1], R.r(0.75, 1.1)) : [0.14, 0.17, 0.05]; m.phase = R.next();
      m.tube(pts, pts.map((_, k) => (lod ? 0.08 : 0.055) * (1 - (0.7 * k) / pts.length)), lod ? 3 : 5, { sway: pts.map((p) => (p.y / 11) * 0.3), ao: pts.map((p) => 0.6 + (p.y / 11) * 0.4) });
      const sprays = lod ? 5 : 11;
      for (let k = 0; k < sprays; k++) {
        const t = 0.38 + 0.62 * (k / sprays), f = t * (pts.length - 1), j = Math.min(pts.length - 2, Math.floor(f));
        const p = pts[j].clone().lerp(pts[j + 1], f - j);
        const d = v3(Math.cos(a), -0.35, Math.sin(a)).addScaledVector(R.dir(), 0.9).normalize();
        m.tint = scale3([1.1, 1.2, 0.85], R.r(0.85, 1.15));
        m.card(F[lod ? 'lod-rain5' : R.pick(['rain0', 'rain1', 'rain2', 'rain3'])], p, d, UP.clone().addScaledVector(R.dir(), 0.9), lod ? 3.0 : R.r(1.4, 2.0), outward(v3(0, 5, 0), 0.5),
          { bend: lod ? 0 : -0.25, ao0: 0.55, ao1: 1, sway0: t * 0.3, sway1: t * 0.3 + 0.1 });
      }
    }
  }, seed);
}

/** Low leafy ground cover. */
export function cover(C: Cells, name: string, cells: Cell[], far: Cell, tone: C3, seed: number) {
  return model(name, false, (m, R, lod) => {
    if (lod) { crossCards(m, R, [far], 0.7, tone, 2); return; }
    const nrm = outward(v3(0, -0.3, 0), 1);
    for (let i = 0; i < 16; i++) {
      const az = i * 2.4, r = 0.5 * Math.sqrt(i / 16), o = v3(Math.cos(az) * r, R.r(0.1, 0.4), Math.sin(az) * r);
      m.tint = scale3(tone, R.r(0.85, 1.15)); m.phase = R.next();
      m.card(R.pick(cells), o, dirOf(az, 0.5), dirOf(az, 1.3), 0.4, nrm, { ao0: 0.5, ao1: 1, sway0: 0.01, sway1: 0.03 });
    }
  }, seed);
}

/** The shared atlases are rebaked now and then, so a card that has gone falls back to its nearest relative. */
export function forgiving(t: Record<string, Cell>): Record<string, Cell> {
  const keys = Object.keys(t);
  const kind = (k: string) => /^(lod-cluster\.|core\.|lod-)?/.exec(k)![0];
  const stem = (k: string) => k.replace(/\d+$/, '');
  return new Proxy(t, {
    get(o, k) {
      if (typeof k !== 'string' || k in o) return o[k as string];
      const near = o[`lod-cluster.${k}`] ?? o[keys.find((x) => stem(x) === stem(k)) ?? ''];
      if (near) return near;
      const same = keys.filter((x) => kind(x) === kind(k)), from = same.length ? same : keys;
      let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      return o[from[h % from.length]!];
    },
  });
}

export function buildModels(atlases: Cells, detail: number, garden: boolean): Record<string, Model> {
  const C = atlases.map(forgiving);
  const F = C[Leaf.Fine], B = C[Leaf.Broad], U = C[Leaf.Under], H = C[Leaf.Hedge];
  const pick = (c: Record<string, Cell>, ...k: string[]) => k.map((x) => c[x]);
  const fine = { near: pick(F, 'rain0', 'rain1', 'rain2', 'rain3'), mid: pick(F, 'lod-rain5', 'lod-rain6'), far: pick(F, 'lod-rain7', 'lod-rain8') };
  const broad = { near: pick(B, 'cluster0', 'cluster1', 'cluster2', 'cluster3', 'cluster4', 'cluster5'), mid: pick(B, 'lod-cluster0', 'lod-cluster1', 'lod-cluster2'), far: pick(B, 'lod-cluster4', 'lod-cluster5') };
  const dense = { near: pick(H, 'lod-cluster.murraya0', 'lod-cluster.phyl0'), mid: pick(B, 'lod-cluster1', 'lod-cluster2'), far: pick(B, 'lod-cluster4', 'lod-cluster5') };
  const lobed = { near: pick(U, 'split0', 'split1'), mid: pick(B, 'lod-cluster0', 'lod-cluster3'), far: pick(B, 'lod-cluster4') };
  const list: Model[] = garden ? [
    // Mango and jambu: dense, dark, rounded.
    tree('mango', { seed: 37, trunk: 3.6, girth: 0.3, limbs: 5, spread: 0.8, rise: 1.0, limbLen: 5.5, lean: 0.05, droop: 0.3, clump: 1.6, flat: 0.95, density: 1.1, bark: [0.75, 0.72, 0.7], tone: [0.95, 1.05, 0.95], card: 1.3, ...dense }, detail),
    tree('breadfruit', { seed: 61, trunk: 3.2, girth: 0.24, limbs: 5, spread: 0.9, rise: 1.0, limbLen: 4.5, lean: 0.08, droop: 0.3, clump: 1.3, flat: 0.8, density: 1.2, bark: [1.1, 1.1, 1.05], tone: [0.95, 1.0, 0.95], card: 0.85, ...lobed }, detail),
    // Taller, open, fine-leaved crown: tamarind and pistache.
    tree('tamarind', { seed: 11, trunk: 4.5, girth: 0.36, limbs: 5, spread: 1.0, rise: 1.0, limbLen: 7.5, lean: 0.1, droop: 0.35, clump: 1.8, flat: 0.7, density: 1, bark: [0.85, 0.82, 0.8], tone: [1.0, 1.05, 0.95], card: 1.4, ...fine }, detail),
    tree('bodhi', { seed: 23, trunk: 4.2, girth: 0.42, limbs: 5, spread: 1.05, rise: 1.0, limbLen: 7, lean: 0.12, droop: 0.5, clump: 1.8, flat: 0.8, density: 1, bark: [1.2, 1.2, 1.2], tone: [1.1, 1.15, 0.95], card: 1.3, ...broad }, detail),
    tree('banyan', { seed: 71, trunk: 3.8, girth: 0.6, limbs: 6, spread: 1.3, rise: 0.9, limbLen: 8, lean: 0.05, droop: 0.3, clump: 2.0, flat: 0.65, density: 1, bark: [1.15, 1.15, 1.15], tone: [0.95, 1.05, 0.95], card: 1.5, roots: 3, ...broad }, detail),
    // Multi-stemmed pale tree in front of the Chinese Garden wall.
    tree('pistache', { seed: 83, trunk: 5.5, girth: 0.17, limbs: 8, spread: 0.6, rise: 1.2, limbLen: 4.5, lean: 0.05, droop: 0.1, clump: 1.4, flat: 0.7, density: 1.1, bark: [1.7, 1.85, 2.1], tone: [1.05, 1.1, 0.95], card: 1.1, stems: 4, ...fine }, detail),
    coconut(C, 'coco0', 5.8, 0.25, 5), coconut(C, 'coco1', 7.2, 0.12, 15),
    fanPalm(C, 'palmyra', 8, 1.9, 26, [0.9, 1.0, 1.1], 16),
    fanPalm(C, 'fanpalm', 4.5, 2.1, 30, [1.0, 1.05, 0.9], 17),
    frangipani(C, 'frangi', [1.0, 0.55, 0.6], 53), frangipani(C, 'frangi2', [1, 1, 1], 54),
    goldenBamboo(C, 8), dracaena(18), ashoka(C, 19),
    ladyPalm(C, 20), cycad(C, 21), galangal(C, 22),
    mound(C, 'mound', 'duranta', 1.0, 0.65, [1.9, 2.0, 0.6], 23),
    mound(C, 'moundg', 'murraya', 1.0, 0.9, [1.15, 1.2, 1.0], 24),
    border(C, 'border', 0.4, [1.9, 1.7, 0.8], [0.08, 0.1, 0.02], [0.24, 0.26, 0.05], 25),
    border(C, 'liriope', 0.35, [1.1, 1.2, 1.0], [0.03, 0.06, 0.02], [0.08, 0.13, 0.035], 13),
    straps('pandan', 30, 0.95, 0.03, [0.04, 0.08, 0.02], [0.1, 0.17, 0.04], 1.3, 26),
    straps('agave', 40, 1.7, 0.1, [0.04, 0.06, 0.065], [0.09, 0.125, 0.13], 0.35, 27),
    cover(C, 'cover', [H.murraya0, H.duranta0, U.deep0], U['lod-cluster.deep0'], [1.3, 1.35, 1.1], 28),
    cover(C, 'coverg', [U.gold0, H.duranta1], U['lod-cluster.gold0'], [1.1, 1.15, 1.0], 29),
    rosette('fern', [U.fern], [U['lod-cluster.fern']], { n: 22, len: 0.85, stalk: 0, el: [0.5, 1.3], droop: 1.3, wide: 1.3, tone: [1.15, 1.2, 1] }, 1),
    rosette('philo', [U.split0, U.split1], [U['lod-cluster.split0']], { n: 10, len: 0.65, stalk: 0.55, el: [0.0, 0.8], droop: 0.9 }, 2),
    shrub('shrub', [U.murrayaW0, U.deep0, H.murraya1], [U['lod-cluster.murrayaW0'], U['lod-cluster.deep0']], 0.9, 1.3, 30, [1.15, 1.15, 1.05], 7),
    shrub('gold', [U.gold0], [U['lod-cluster.gold0']], 0.65, 0.8, 22, [1, 1.05, 1], 8),
    shrub('ixora', [U.ixR0, U.ixO0], [U['lod-cluster.ixR0'], U['lod-cluster.ixO0']], 0.6, 0.85, 22, [1.1, 1.1, 1.1], 9),
    shrub('purple', [U.purple0], [U['lod-cluster.purple0']], 0.5, 0.65, 20, [1.1, 1.1, 1.1], 11),
    scholar('scholar0', 4.2, 0.7, 31), scholar('scholar1', 3.0, 0.62, 32),
  ] : [
    fanPalm(C, 'palmyra', 8, 1.7, 26, [0.95, 1.05, 0.95], 16),
    tree('rain0', { seed: 11, trunk: 7, girth: 0.62, limbs: 6, spread: 1.25, rise: 0.95, limbLen: 12.5, lean: 0.14, droop: 0.3, clump: 2.3, flat: 0.6, density: 1, bark: [0.85, 0.82, 0.8], tone: [1.0, 1.05, 0.95], card: 1.7, epiphytes: [U.fern], ...fine }, detail),
    tree('angsana', { seed: 37, trunk: 7.5, girth: 0.5, limbs: 5, spread: 0.75, rise: 1.1, limbLen: 10, lean: 0.06, droop: 0.7, clump: 2.2, flat: 0.95, density: 1, bark: [0.8, 0.78, 0.75], tone: [1.1, 1.1, 1.0], card: 1.5, ...broad }, detail),
    tree('flame', { seed: 41, trunk: 6.5, girth: 0.4, limbs: 5, spread: 1.0, rise: 1.0, limbLen: 8, lean: 0.08, droop: 0.4, clump: 2.0, flat: 0.7, density: 0.9, bark: [1.0, 0.95, 0.9], tone: [1.05, 1.05, 1], card: 1.6, near: pick(F, 'flame2', 'flame0', 'rain1', 'rain2'), mid: pick(F, 'lod-flame4', 'lod-flame5', 'lod-rain5'), far: pick(F, 'lod-flame6', 'lod-rain7') }, detail),
  ];
  return Object.fromEntries(list.map((m) => [m.name, m]));
}
