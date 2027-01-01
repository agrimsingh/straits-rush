// The Silver Garden: stout silver fan palms standing in open lawn, low silver-striped ground cover,
// beds of burgundy foliage and timber benches with white arms.
import { headingAlong } from '../../world/vegetation/api';
import { add, cross, lift, mul, norm, rgb, rng, sub, UP, type V } from './mesh';
import { LEAF, MAT } from './shading';
import { walled, type Site } from './site';
import { clearAround, jitter, onGround } from './trellis';
import { treeLight } from './verges';

type Rnd = () => number;
const SILVER = [0x5f7568, 0x566c60, 0x687c6e, 0x4e6458];

/** Bismarck palm: a thick dark trunk under a round crown of stiff, blue-silver fans. */
function bismarck(S: Site, r: Rnd, o: V, H: number) {
  const g = S.g(o); g.base = o[1];
  S.palms.push({ p: o, h: H });
  const lean: V = [(r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3], at = (t: number) => add(lift(o, t * H), lean, t * t);
  g.use(MAT.bark, 0x3c3934, 0, r()).tube([lift(o, -0.4), at(0.06), at(0.5), at(1)], (i) => [0.5, 0.36, 0.3, 0.34][i], S.rich ? 10 : 6);
  // Skirt of old leaf bases under the crown.
  g.use(MAT.bark, 0x3a332c, 0, r()).lathe(lift(at(1), -0.9), [[0.3, 0], [0.45, 0.5], [0.42, 1.0], [0.05, 1.4]], 7);
  const c = lift(at(1), 0.2), n = [12, 16, 24, 30, 32][S.level], L = S.leaf(o), off = r() * 6;
  for (let i = 0; i < n; i++) {
    const age = i / (n - 1), az = off + i * 2.4, el = 1.25 - age * 1.75 + (r() - 0.5) * 0.2;
    const h: V = [Math.cos(az), 0, Math.sin(az)], dir: V = [h[0] * Math.cos(el), Math.sin(el), h[2] * Math.cos(el)];
    const stalk = 1.0 + r() * 0.4, hub = add(c, dir, stalk), R = (S.level ? 1.3 : 1.6) + r() * 0.25;
    if (S.rich) g.use(MAT.rubber, 0x7c8a84, 0, 0.5).strut(c, hub, 0.05);
    // Fans tilt outward and cup around the midrib.
    const side = norm(add(cross(h, UP), jitter(r, 0.6))), fwd = norm(add(dir, UP, 0.45 - age * 0.35));
    const cup = norm(cross(side, fwd)), col = rgb(SILVER[i % 4]), dim = 1.08 - age * 0.3;
    const halves = S.rich ? [-1, 1] : [0], seed = r();
    for (const k of halves) {
      const fold = norm(add(mul(side, k || 1), cup, k ? 0.4 : 0));
      const i0 = L.count, base = add(hub, fwd, -R * 0.3), tip = add(hub, fwd, R * 1.7);
      L.use(LEAF.fan, mul(col, dim), 0, seed);
      // Normals splay across the fan so each frond shades roundly.
      const N = (o: number, t: number) => norm(add(add(add(dir, UP, 0.45), side, o * 0.7), fwd, t * 0.4));
      const l = k === 0 ? -1 : 0, e = k || 1;
      L.vert(add(base, fold, l * R), N(l, -1), 0.5 + l * 0.5, 0); L.vert(add(base, fold, R), N(e, -1), 0.5 + e * 0.5, 0);
      L.vert(add(tip, fold, R), N(e, 1), 0.5 + e * 0.5, 1); L.vert(add(tip, fold, l * R), N(l, 1), 0.5 + l * 0.5, 1);
      L.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
  }
  // Mulched ring at the foot.
  if (S.rich) g.use(MAT.soil, 0x4a3a2c, 0, r()).lathe(o, [[1.3, -0.15], [1.1, 0.1], [0.3, 0.18]], 10);
}

/** Tuft of variegated strap leaves. */
function tuft(S: Site, r: Rnd, o: V, k: number) {
  const a = r() * 3.14, L = S.leaf(o);
  const cards = S.rich ? 3 : 2;
  for (let i = 0; i < cards; i++) {
    const b = a + (i * 3.1416) / cards, side: V = [Math.cos(b), 0, Math.sin(b)];
    L.use(LEAF.tuft, 0x7c8c72, 0, r()).card(lift(o, -0.05), norm(add(UP, jitter(r, 0.3))), side, 0.55 * k, 0.95 * k, norm(add(UP, [side[2], 0, -side[0]], 0.4)));
  }
}

/** Slatted timber bench on white tubular frames with curved arms. */
function bench(S: Site, o: V, f: V, out: V) {
  const g = S.g(o); g.base = o[1];
  const P = (x: number, y: number, z: number): V => add(lift(add(o, f, x), y), out, z);
  const slats = S.rich ? 4 : 2, w = 0.44 / slats;
  for (let i = 0; i < slats; i++) {
    const z = -0.22 + (i + 0.5) * w;
    g.use(MAT.wood, 0x5a3a2c, 0, S.rnd()).beam(P(-1.1, 0.44, z), P(1.1, 0.44, z), w - 0.012, 0.04);
  }
  for (let i = 0; i < 3; i++) g.use(MAT.wood, 0x5a3a2c, 0, S.rnd()).beam(P(-1.1, 0.58 + i * 0.13, 0.26 + i * 0.035), P(1.1, 0.58 + i * 0.13, 0.26 + i * 0.035), 0.04, 0.115);
  g.use(MAT.metal, 0xd8d8d4, 0.1, 0.5);
  for (const x of [-0.85, 0, 0.85]) {
    g.tube([P(x, -0.1, -0.18), P(x, 0.58, -0.2), P(x, 0.66, -0.14), P(x, 0.68, -0.04), P(x, 0.68, 0.28)], 0.025, 6);
    g.tube([P(x, 0.4, -0.18), P(x, 0.4, 0.2), P(x, 0.9, 0.36)], 0.022, 5);
    g.tube([P(x, 0.4, 0.18), P(x, -0.1, 0.24)], 0.022, 5);
  }
  S.shade(o, 0.5, 1.3, f);
}

export function silverGarden(S: Site) {
  const r = rng(922), run = S.t.data.paths[0].samples.filter((q) => q.style === 'silverpath');
  if (!run.length) return;
  const s0 = run[0].s + 4, s1 = run[run.length - 1].s - 4;
  const ok = (p: V, gap: number) => S.free(p[0], p[2], gap, p[1]) && Math.abs(S.land(p[0], p[2]) - p[1]) < 1.2 && !S.isTaken(p[0], p[2], 0.6);

  // Benches first, set just off the concrete and facing it.
  for (let s = s0 + 30, i = 0; s < s1 - 10; s += 34, i++) {
    const side = i % 2 ? 1 : -1, e = S.beside(0, s, side, 1.3);
    if (!ok(e, 0.8)) continue;
    const f = S.fwd(0, s), out = mul(S.left(0, s), side), o = onGround(S, e);
    // A small concrete pad under the bench.
    const g = S.g(o); g.base = o[1];
    g.use(MAT.stone, 0x9a968e, 0, 0.4).block(add(lift(add(o, out, -0.5), -0.3), f, -1.6), add(lift(add(o, out, -0.5), -0.3), f, 1.6), 1.8, 0.34, 0);
    bench(S, lift(o, 0.04), f, out);
    S.take(o[0], o[2], 2);
  }

  // Palms scattered through the lawn.
  const gap = [12, 9, 7.5, 7, 6.5][S.level];
  for (const side of [1, -1]) for (let s = s0 + r() * 5, i = 0; s < s1; s += gap * (0.75 + r() * 0.5), i++) {
    const out = 4 + r() * 7, e = S.beside(0, s, side, out);
    if (!walled(S.t.sampleAt(0, s), side) || !S.free(e[0], e[2], 3.2, e[1]) || S.isTaken(e[0], e[2], 1.5)) continue;
    const o = onGround(S, e), H = 2.4 + r() * 3.6;
    S.palmPart(o, () => bismarck(S, r, o, H));
    S.take(o[0], o[2], 1.6);
    clearAround(S, o, 4);
    if (i % 2 === 0) {
      const at = onGround(S, S.beside(0, s - 1.2, side, out - 1.8));
      treeLight(S, at, o, H + 2.5, 0xfff0dc, false);
      // These fronds are the track's own, so their light is baked.
      S.glow(add(lift(o, H - 1.0), sub(at, o), 1.1), 0xfff0dc, 22, 8);
    }
    // A looser rank of the library's fan palms further back.
    if (S.level > 0 && i % 2) { const b = S.beside(0, s + 4, side, 14 + r() * 6); if (S.free(b[0], b[2], 8, b[1])) S.plant('fan-palm', onGround(S, b, -0.1), 0.9 + r() * 0.3); }
  }

  // Runs of silver-striped ground cover and burgundy beds, with open lawn between.
  for (const side of [1, -1]) for (let s = s0 + (side > 0 ? 6 : 18), i = 0; s < s1 - 12; s += 30, i++) {
    const len = 10 + r() * 6, step = [1.2, 0.85, 0.6, 0.5, 0.45][S.level];
    for (let d = 0; d < len; d += step) {
      const taper = Math.sin((Math.PI * (d + 0.3)) / (len + 0.6));
      for (let row = 0; row < (S.level ? 2 : 1); row++) {
        const e = S.beside(0, s + d + r() * 0.3, side, 1.0 + row * 0.6 + r() * 0.3);
        if (ok(e, 0.6)) tuft(S, r, onGround(S, e), (0.6 + 0.5 * taper) * (0.85 + r() * 0.3) * (S.level ? 1 : 1.3));
      }
      if (Math.floor(d / 2.2) !== Math.floor((d - step) / 2.2)) {
        const e = S.beside(0, s + d, side, 2.8 + r() * 1.2 * taper);
        if (ok(e, 1.5)) { const f = S.fwd(0, s + d); S.plant('bed-layered', onGround(S, e, -0.05), 0.6, headingAlong(f[0], f[2]), i % 2 === 0 ? 5 : 4); }
      }
    }
  }
}
