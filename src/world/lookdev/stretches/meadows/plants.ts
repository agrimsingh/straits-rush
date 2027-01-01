// Trees and verge plants around Marina Meadows, grown with the shared generators.
import { Leaf, Scan, type Cell } from '../../stretch/nature/assets';
import { BLADE, Mesh, Rng, SOLID, UP, arc, scale3, scanCode, v3, type C3, type V } from '../../stretch/nature/mesh';
import { crossCards, model, outward, shrub, tree, type Model } from '../../stretch/nature/plants';
import { buildModels, forgiving } from '../../stretch/nature/species';

type Cells = Record<string, Cell>[];
const dirOf = (az: number, el: number) => v3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
const sideOf = (az: number, roll = 0) => v3(-Math.sin(az), roll, Math.cos(az)).normalize();

/** Parrot's heliconia: a tangled mass of narrow lance leaves with a few small orange bracts. */
function heliconia(U: Record<string, Cell>, seed: number) {
  return model('heliconia', false, (m, R, lod) => {
    const nrm = outward(v3(0, -0.1, 0), 0.9);
    const N = lod ? 30 : 48;
    for (let i = 0; i < N; i++) {
      const az = R.r(0, 6.28), r = R.r(0.02, 0.5), h = R.r(0.0, 0.35);
      const o = v3(Math.cos(az) * r, h, Math.sin(az) * r), a = az + R.r(-1.2, 1.2);
      const L = R.r(0.45, 0.68), w = (lod ? 0.06 : 0.045) * R.r(0.8, 1.2);
      m.phase = R.next();
      m.tint = scale3([1.3, 1.5, 0.9], R.r(0.8, 1.2));
      const ao = 0.4 + h;
      m.ribbon(arc(o, dirOf(a, R.r(0.75, 1.35)), L, R.r(0.3, 1.1), lod ? 2 : 3), sideOf(a, R.r(-0.6, 0.6)), () => w, U[`paddle${i % 2}`], nrm, { vee: lod ? 0 : 0.3, ao0: ao, ao1: 1, sway0: 0.01, sway1: 0.05 });
    }
    if (lod) crossCards(m, R, [U['lod-cluster.heli0'], U['lod-cluster.heli1']], 0.7, [1.2, 1.4, 0.9], 2);
    // Bracts are drawn as small solid spikes so they keep their orange.
    m.code = BLADE;
    for (let i = 0; i < (lod ? 7 : 10); i++) {
      const az = R.r(0, 6.28), r = R.r(0.1, 0.5), b = v3(Math.cos(az) * r, R.r(0.45, 0.72), Math.sin(az) * r);
      for (const k of [-1, 1]) {
        const d = dirOf(az + k * 1.57, 1.15), tip = b.clone().addScaledVector(d, 0.09);
        m.ribbon([b, b.clone().lerp(tip, 0.5), tip], sideOf(az), (t) => 0.016 * (1 - t) + 0.003, null, nrm, { ao0: 0.9, ao1: 1, sway0: 0.03, sway1: 0.04, t0: [0.45, 0.07, 0.01], t1: [0.6, 0.22, 0.02] });
      }
    }
  }, seed);
}

/** A run of hedge clipped level, along local x: a rounded core under a skin of sprigs. */
function clipped(core: Cell, near: Cell[], far: Cell, name: string, tone: C3, seed: number, H = 0.8) {
  return model(name, false, (m, R, lod) => {
    const L = 0.68, W = 0.55, [u0, v0, u1, v1] = core.rect;
    const prof: [number, number][] = [[W, -0.05], [W, H * 0.72], [W * 0.86, H * 0.93], [W * 0.55, H], [-W * 0.55, H], [-W * 0.86, H * 0.93], [-W, H * 0.72], [-W, -0.05]];
    const nrm = (p: V) => v3(0, (p.y - H * 0.35) / H + 0.35, p.z / W).normalize();
    const ao = (y: number) => 0.4 + 0.6 * Math.min(1, Math.max(0, y / H));
    m.code = core.layer; m.tint = scale3(tone, 0.75);
    const uv = (t: number, a: number, b: number) => a + (b - a) * (0.1 + 0.8 * t);
    for (let j = 0; j + 1 < prof.length; j++) for (let i = 0; i < 2; i++) {
      const b = m.count, ou = R.r(0, 0.4), ov = R.r(0, 0.4);
      for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const [z, y] = prof[j + dj], p = v3(-L + (i + di) * L, y, z);
        m.vert(p, nrm(p), uv(ou + di * 0.6, u0, u1), uv(ov + dj * 0.6, v0, v1), ao(y), 0);
      }
      m.grid(b, 2, 2);
    }
    for (const s of [1, -1]) m.quad(v3(L * s * 0.95, -0.05, W * s), v3(L * s * 0.95, -0.05, -W * s), v3(L * s * 0.95, H * 0.9, -W * 0.8 * s), v3(L * s * 0.95, H * 0.9, W * 0.8 * s), [u0, v0, u1, v1], 0.4, 0.9);
    const N = lod ? 18 : 40;
    for (let i = 0; i < N; i++) {
      const f = (i * 0.618) % 1, j = Math.min(prof.length - 2, Math.floor(f * (prof.length - 1))), t = f * (prof.length - 1) - j;
      const z = prof[j][0] + (prof[j + 1][0] - prof[j][0]) * t, y = Math.max(0.2, prof[j][1] + (prof[j + 1][1] - prof[j][1]) * t);
      const p = v3(R.r(-L, L), y, z), n = nrm(p);
      const out = v3(0, y > H * 0.95 ? 1 : 0.2, y > H * 0.95 ? 0.01 : Math.sign(z)).normalize();
      const d = v3(R.r(-1, 1), y > H * 0.95 ? 0 : 1, y > H * 0.95 ? R.r(-1, 1) + 0.01 : 0).normalize();
      const cell = lod ? far : R.pick(near), s = lod ? 0.42 : 0.34;
      m.tint = scale3(tone, R.r(0.95, 1.15));
      m.card(cell, p.addScaledVector(d, -s * (0.5 - cell.pivot[1])).addScaledVector(out, 0.03), d, out.clone().addScaledVector(R.dir(), 0.45), s, () => n, { ao0: ao(y), ao1: ao(y), sway0: 0, sway1: 0.005 });
    }
  }, seed);
}

/** Slender young street tree with an open crown, so sky shows between the sprays. */
function sapling(name: string, near: Cell[], mid: Cell[], far: Cell[], tone: C3, fill: number, seed: number): Model {
  const R = new Rng(seed);
  const limbs: { pts: V[]; r: number[]; o: number }[] = [], tips: { p: V; d: V }[] = [];
  const stem = (o: V, d: V, len: number, r0: number, r1: number, order: number) => {
    const pts = arc(o, d, len, 0.25, 3, 0.2);
    limbs.push({ pts, r: pts.map((_, i) => r0 + ((r1 - r0) * i) / 3), o: order });
    return pts;
  };
  const trunk = stem(v3(0, -0.4, 0), v3(0.04, 1, 0.02), 6.4, 0.1, 0.025, 0);
  const onTrunk = (y: number) => { const f = ((y + 0.4) / 6.4) * 3, i = Math.min(2, Math.floor(f)); return trunk[i].clone().lerp(trunk[i + 1], f - i); };
  for (let i = 0; i < 12; i++) {
    const k = i / 12, y = 2.9 + k * 3.0, az = i * 2.4 + R.r(-0.3, 0.3), len = (3.0 - k * 1.3) * R.r(0.85, 1.15);
    const d = dirOf(az, 0.45 + k * 0.55), pts = stem(onTrunk(y), d, len, 0.04, 0.012, 1);
    tips.push({ p: pts[3], d }, { p: pts[2], d });
    for (const s of [-1, 1]) {
      const d2 = dirOf(az + s * R.r(0.6, 1.0), R.r(0.4, 0.9)), q = stem(pts[s < 0 ? 1 : 2], d2, len * 0.5, 0.025, 0.01, 2);
      tips.push({ p: q[3], d: d2 });
    }
  }
  tips.push({ p: trunk[3], d: UP });
  const c = v3(0, 4.8, 0), nrm = outward(c, 0.4);
  const lods = [], tris: number[] = [];
  for (let lod = 0; lod < 3; lod++) {
    const m = new Mesh(), Q = new Rng(seed * 3 + lod);
    m.code = scanCode(Scan.Bark); m.tint = [0.7, 0.67, 0.64];
    for (const l of limbs) if (l.o < 3 - lod || (lod === 2 && l.o === 1)) m.tube(l.pts, l.r.map((r) => Math.max(r, 0.015 + lod * 0.012)), [7, 4, 3][Math.min(2, l.o + lod)], { ao: l.pts.map(() => 0.8) });
    const cells = [near, mid, far][lod], size = [1.0, 1.2, 2.0][lod], n = [5, 3.5, 1][lod] * fill;
    tips.forEach(({ p, d }, i) => {
      const count = Math.floor(n + Q.next());
      m.phase = (i % 7) / 7;
      for (let j = 0; j < count; j++) {
        const at = p.clone().addScaledVector(Q.dir(), Q.r(0.1, 0.65)), cell = Q.pick(cells), s = size * Q.r(0.8, 1.2);
        const ao = 0.55 + 0.45 * Math.min(1, Math.max(0, (at.y - 3) / 4.5 + Math.hypot(at.x, at.z) * 0.12));
        m.tint = scale3(tone, Q.r(0.85, 1.15));
        if (lod) { m.facing(cell, at, s, Q.r(-1.2, 1.2), nrm, ao, 0.15); continue; }
        const g = d.clone().addScaledVector(Q.dir(), 0.7).normalize();
        m.card(cell, at.addScaledVector(g, -s * 0.4), g, nrm(at).addScaledVector(Q.dir(), 0.6), s, nrm, { ao0: ao * 0.85, ao1: ao, sway0: 0.1, sway1: 0.18 });
      }
    });
    lods.push(m.build()); tris.push(m.tris);
  }
  return { name, lods, tris, height: 8.0, radius: 3.0, tall: true };
}

export function meadowModels(atlases: Cells, detail: number): Record<string, Model> {
  const C = atlases.map(forgiving);
  const F = C[Leaf.Fine], B = C[Leaf.Broad], U = C[Leaf.Under], H = C[Leaf.Hedge];
  const pick = (c: Record<string, Cell>, ...k: string[]) => k.map((x) => c[x]);
  const fine = { near: pick(F, 'rain0', 'rain1', 'rain2', 'rain3'), mid: pick(F, 'lod-rain5', 'lod-rain6'), far: pick(F, 'lod-rain7', 'lod-rain8') };
  const broad = { near: pick(B, 'cluster0', 'cluster1', 'cluster2', 'cluster3', 'cluster4', 'cluster5'), mid: pick(B, 'lod-cluster0', 'lod-cluster1', 'lod-cluster2'), far: pick(B, 'lod-cluster4', 'lod-cluster5') };
  const shared = buildModels(atlases, detail, false);
  for (const k of ['palmyra', 'flame', 'angsana']) shared[k].lods.forEach((g) => g.dispose());
  const list: Model[] = [
    { ...shared.rain0, name: 'rain' },
    // Wide-spreading crowns over the Bayfront Avenue median.
    tree('avenue', { seed: 37, trunk: 7.5, girth: 0.5, limbs: 5, spread: 0.95, rise: 1.05, limbLen: 10.5, lean: 0.06, droop: 0.6, clump: 2.2, flat: 0.85, density: 1, bark: [0.55, 0.53, 0.5], tone: [1.0, 1.08, 1.0], card: 1.5, ...broad }, detail),
    // Dense, upright crowns along the Bayfront Avenue verge.
    tree('street', { seed: 61, trunk: 4.2, girth: 0.26, limbs: 5, spread: 0.65, rise: 1.2, limbLen: 5.6, lean: 0.03, droop: 0.3, clump: 1.7, flat: 1.0, density: 1.1, bark: [0.6, 0.58, 0.56], tone: [0.95, 1.05, 0.95], card: 1.2, ...broad }, detail),
    // Slender, open trees in the Marina Way bed, a few with sparse reddish leaves.
    sapling('young', fine.near, fine.near, fine.mid, [1.0, 1.1, 0.95], 1, 71),
    sapling('blossom', pick(F, 'flame0', 'flame1', 'rain1'), pick(F, 'flame0', 'flame1', 'flame3', 'rain1'), pick(F, 'lod-flame4', 'lod-rain5'), [2.4, 0.75, 0.55], 0.8, 73),
    heliconia(U, 5),
    shrub('red', [U.purple0, U.purple0, H.ixora0], [U['lod-cluster.purple0']], 0.65, 0.9, 24, [1.6, 0.75, 0.68], 18),
    clipped(H['core.murraya'], [H.murraya0, H.murraya1], H['lod-cluster.murraya0'], 'hedge', [1.05, 1.15, 0.95], 24),
    clipped(U['core.purple'], [U.purple0], U['lod-cluster.purple0'], 'hedgeRed', [0.8, 0.7, 0.68], 25),
    clipped(H['core.phyl'], [H.phyl0, H.phyl1], H['lod-cluster.phyl0'], 'loose', [1.1, 1.2, 0.95], 17, 0.6),
  ];
  return Object.fromEntries(list.map((m) => [m.name, m]));
}
