import type { MeshBuilder } from '../_kit/kit';
import { BELLY_ROOT, BELLY_Y, DISH_Y, OCULUS_R, PETALS, RING_R, sample, sampleN, shell, type Shell } from './lotus';
import { bar, obox, type QuadFn, type Skin } from './skin';
import { M } from './surfaces';
import { add, clamp, cross, dist, dot, lerp, lerp3, madd, mul, norm, polar, smooth, sub, TAU, type P2, type V3 } from './vec';

const OUT = (s: Shell): V3 => add(s.p.axis(), [0, -1, 0]);
const UP = (s: Shell): V3 => add(s.p.axis(-1), [0, 1, 0]);
/** 0 at the root, 0.5 at the crotch, 1 at the tip. */
const along = (s: Shell, i: number) => (i <= s.nc ? (0.5 * i) / s.nc : 0.5 + (0.5 * (i - s.nc)) / (s.n - s.nc));

const acc = (G: V3[][], j: number) => {
  const out = [0];
  for (let i = 1; i < G.length; i++) out.push(out[i - 1] + dist(G[i][j], G[i - 1][j]));
  return out;
};

/** Emit one curved face with the parameters the shader lights and shades it from. */
function skinFace(k: Skin, S: Shell, L: Shell, R: Shell, top: boolean) {
  const G = top ? S.top : S.bot, GL = top ? L.top : L.bot, GR = top ? R.top : R.bot, w = S.w, nc = S.nc;
  const mid = acc(G, w >> 1), left = acc(G, 0), right = acc(G, w);
  // how deeply each edge sits in a crease
  const depth = (d: number) => clamp(0.35 + (top ? d : -d) / 1.5);
  const cl = G.map((row, i) => (i <= nc ? depth(GL[i][w][1] - row[0][1]) : 0.6));
  const cr = G.map((row, i) => (i <= nc ? depth(GR[i][0][1] - row[w][1]) : 0.6));
  k.grid(top ? M.roof : M.belly, G, top ? UP(S) : OUT(S), (i, j, p) => {
    const t = along(S, i), s = j / w;
    const past = lerp(left[i] - left[nc], right[i] - right[nc], s);
    return {
      u: S.p.toC(p[0], p[2]) + 63 * S.p.i, v: mid[i],
      ao: top ? lerp(0.88, 1, smooth(0, 0.5, t)) : lerp(0.78, 1, smooth(0, 0.55, t)),
      glow: dist(G[i][0], G[i][w]), phase: S.p.i * 1000 + 500 + past,
      rgb: [s, t, lerp(cl[i], cr[i], s)],
    };
  });
}

export function buildShell(b: MeshBuilder, k: Skin) {
  const [nc, nf, w] = b.pick([18, 22, 14], [10, 12, 6], [4, 6, 2]);
  const all = PETALS.map((p) => shell(p, nc, nf, w));
  for (const S of all) {
    const L = all[(S.p.i + 9) % 10], R = all[(S.p.i + 1) % 10];
    skinFace(k, S, L, R, false);
    skinFace(k, S, L, R, true);
    sides(b, k, S, L, 0);
    sides(b, k, S, R, w);
    skylight(b, k, S);
    if (b.lod < 2) details(b, k, S);
  }
  hub(b, k);
}

function sides(b: MeshBuilder, k: Skin, S: Shell, O: Shell, j: number) {
  const out = S.p.side(j ? 1 : -1), jo = j ? 0 : S.w;
  const uv = (p: V3) => ({ u: S.p.toA(p[0], p[2]), v: p[1] });
  // free side wall
  const nv = b.pick(4, 2, 1), G: V3[][] = [];
  for (let i = S.nc; i <= S.n; i++) G.push(Array.from({ length: nv + 1 }, (_, q) => lerp3(S.bot[i][j], S.top[i][j], q / nv)));
  const run = acc(G, 0);
  k.grid(M.steel, G, out, (i, q, p) => ({
    ...uv(p), ao: lerp(0.55, 1, smooth(0, 14, run[i])), glow: dist(G[i][0], G[i][nv]),
    rgb: [q / nv, clamp(run[i] / 22), 0],
  }));
  // risers between neighbours; each pair is emitted once
  if (j) return;
  for (const top of [true, false]) {
    const A = top ? S.top : S.bot, B = top ? O.top : O.bot, strip: V3[][] = [];
    let d = 0;
    for (let i = 0; i <= S.nc; i++) { strip.push([A[i][0], B[i][jo]]); d += A[i][0][1] - B[i][jo][1]; }
    // the riser faces the lower roof, or the higher belly
    const hint = (d > 0) === top ? out : S.p.side(1);
    k.grid(M.steel, strip, hint, (i, _, p) => ({ ...uv(p), ao: 0.7, glow: 4, rgb: [0.5, 0.3 + (0.2 * i) / S.nc, 0.5] }));
  }
}

function skylight(b: MeshBuilder, k: Skin, S: Shell) {
  const T = S.top[S.n], B = S.bot[S.n], w = S.w;
  let n = norm(cross(sub(B[0], T[0]), sub(T[w], T[0])));
  if (dot(n, add(S.p.axis(), [0, 1.2, 0])) < 0) n = mul(n, -1);
  const P = (s: number, v: number, o = 0) => madd(lerp3(sample(S.top, S.n, s * w), sample(S.bot, S.n, s * w), v), n, o);
  const W = dist(T[0], T[w]), D = dist(T[w >> 1], B[w >> 1]);
  const cols = Math.max(2, w);
  const strip = (s0: number, s1: number, v0: number, v1: number, o = 0, c = cols) => [v0, v1].map((v) => Array.from({ length: c + 1 }, (_, i) => P(lerp(s0, s1, i / c), v, o)));
  const fu = 0.55 / W, fv = 0.5 / D;
  if (b.lod === 2) {
    k.grid(M.frame, strip(0, 1, 0, 1), n);
    k.grid(M.sky, strip(fu, 1 - fu, fv, 1 - fv, 0.08), n, (i, j) => ({ u: (j / cols) * 11.4, v: i * D }));
    return;
  }
  const rec = -0.3;
  k.grid(M.sky, strip(fu, 1 - fu, fv, 1 - fv, rec), n, (i, j) => ({ u: (j / cols) * 11.4, v: i * D }));
  k.grid(M.frame, strip(0, 1, 0, fv), n);
  k.grid(M.frame, strip(0, 1, 1 - fv, 1), n);
  k.grid(M.frame, strip(0, fu, fv, 1 - fv, 0, 1), n);
  k.grid(M.frame, strip(1 - fu, 1, fv, 1 - fv, 0, 1), n);
  k.grid(M.frame, [strip(fu, 1 - fu, fv, fv)[0], strip(fu, 1 - fu, fv, fv, rec)[0]], sub(P(0.5, 1), P(0.5, 0)));
  k.grid(M.frame, [strip(fu, 1 - fu, 1 - fv, 1)[0], strip(fu, 1 - fu, 1 - fv, 1, rec)[0]], sub(P(0.5, 0), P(0.5, 1)));
  k.batch(M.frame, (q) => {
    for (const s of [fu, 1 - fu]) q(P(s, fv), P(s, 1 - fv), P(s, 1 - fv, rec), P(s, fv, rec), S.p.side(s < 0.5 ? 1 : -1));
  });
  k.batch(M.skyMullion, (q) => {
    const bays = 6, lift = rec + 0.04;
    if (b.lod === 0) for (let i = 1; i < bays; i++) bar(q, P(lerp(fu, 1 - fu, i / bays), fv, lift), P(lerp(fu, 1 - fu, i / bays), 1 - fv, lift), 0.1, 0.12, undefined, n);
    if (S.p.i >= 4 && b.lod === 0) {
      const v = lerp(fv, 1 - fv, 0.22), h = 0.06 / D;
      for (let i = 0; i < bays; i++) {
        const s0 = lerp(fu, 1 - fu, i / bays), s1 = lerp(fu, 1 - fu, (i + 1) / bays);
        q(P(s0, v - h, lift), P(s1, v - h, lift), P(s1, v + h, lift), P(s0, v + h, lift), n);
      }
    }
  });
}

/** Index along the centreline where the belly reaches height y. */
function rowAt(G: V3[][], y: number) {
  const j = G[0].length >> 1;
  for (let i = 1; i < G.length; i++) if (G[i][j][1] >= y) return i - 1 + clamp((y - G[i - 1][j][1]) / (G[i][j][1] - G[i - 1][j][1] || 1));
  return G.length - 1;
}

/** Box window seated in the belly: a short hood on top and a long chamfered underside running back into the skin. */
function pictureWindow(k: Skin, b: MeshBuilder, S: Shell, y: number, s: number) {
  const at2 = (yy: number) => sample(S.bot, rowAt(S.bot, yy), s * S.w);
  const c = at2(y), out = S.p.axis();
  const side = norm(cross(out, [0, 1, 0])), W = 6.2, H = 3.3, t = 0.35, back = -9;
  const reach = (yy: number) => dot(sub(at2(y + yy), c), out);
  const front = reach(H / 2 + t) + 0.35;
  const at = (x: number, yy: number, z: number): V3 => add(madd(madd(c, side, x), out, z), [0, yy, 0]);
  const lit = { ao: 0.9, glow: 0.5, phase: 0 };
  const x = W / 2 + t, h = H / 2 + t, drop = 5, low = reach(-h - drop) - 1.5;
  k.batch(M.shell, (q: QuadFn) => {
    const o1: V3[] = [at(-x, -h, front), at(x, -h, front), at(x, h, front), at(-x, h, front)];
    const o0: V3[] = [at(-x, -h - drop, low), at(x, -h - drop, low), at(x, h, back), at(-x, h, back)];
    const ring = (z: number): V3[] => [at(-W / 2, -H / 2, z), at(W / 2, -H / 2, z), at(W / 2, H / 2, z), at(-W / 2, H / 2, z)];
    const i1 = ring(front), i0 = ring(front - 0.4);
    const dirs: V3[] = [add(out, [0, -1, 0]), side, [0, 1, 0], mul(side, -1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      q(o0[i], o0[j], o1[j], o1[i], dirs[i], { ao: 0.6, glow: 0.25, phase: 0 }, [0, 0, 6.5, 9], { ...lit, ao: i ? 0.95 : 0.75 });
      q(o1[i], o1[j], i1[j], i1[i], out, lit, [0.1, 0.1, 0.2, 0.2]);
      if (b.lod === 0) q(i1[i], i1[j], i0[j], i0[i], mul(dirs[i], -1), { ao: 0.5, glow: 0.15, phase: 0 }, [0.1, 0.1, 0.2, 0.2]);
    }
  });
  k.batch(M.window, (q) => q(at(-W / 2, -H / 2, front - 0.35), at(W / 2, -H / 2, front - 0.35), at(W / 2, H / 2, front - 0.35), at(-W / 2, H / 2, front - 0.35), out, undefined, [0, 0, W, H]));
}

function details(b: MeshBuilder, k: Skin, S: Shell) {
  const i = S.p.i;
  if (i === 0) pictureWindow(k, b, S, 28, 0.55);
  if (i === 4) pictureWindow(k, b, S, 24, 0.5);
  // drainage gutter along each roof joint
  if (b.lod === 0) k.batch(M.gutter, (q) => {
    for (const [j0, dir] of [[0, 1], [S.w, -1]]) for (let r = 1; r < S.nc; r++) {
      const wd = dist(S.top[r][0], S.top[r][S.w]), dj = (dir * 0.14 * S.w) / wd;
      const P = (a: number, c: number) => add(sample(S.top, a, j0 + c * dj), [0, 0.03, 0]);
      q(P(r, 0.1), P(r + 1, 0.1), P(r + 1, 1), P(r, 1), [0, 1, 0]);
    }
  });
  const onRoof = (r: number, f: number) => {
    let n = sampleN(S.top, r, f);
    if (n[1] < 0) n = mul(n, -1);
    return { p: sample(S.top, r, f), n };
  };
  if (i >= 7) k.batch(M.vent, (q) => {
    // row of small vents inside the lip
    const L = dist(S.top[S.n][S.w >> 1], S.top[S.n - 1][S.w >> 1]), r = S.n - 3.2 / L, big = b.lod ? 1.15 : 1;
    for (let v = 0; v < 11; v++) {
      const { p, n } = onRoof(r, S.w * lerp(0.15, 0.85, v / 10)), x = S.p.side();
      obox(q, madd(p, n, 0.05), mul(x, 0.14 * big), mul(n, 0.1), mul(norm(cross(x, n)), 0.3 * big));
    }
  });
  else if (i >= 2) k.batch(M.vent, (q) => {
    for (let v = 1; v < 5; v++) { const { p, n } = onRoof(S.n - 0.3, (S.w * v) / 5); const w = b.lod ? 0.06 : 0.03; obox(q, madd(p, n, 0.4), S.p.side(w), [0, 0.5, 0], S.p.axis(w)); }
  });
  if (i === 1) k.batch(M.plant, (q) => {
    const { p } = onRoof(S.nc * 0.6, S.w * 0.25);
    obox(q, add(p, [0, 0.1, 0]), S.p.side(3.4), [0, 1.1, 0], S.p.axis(1.8));
    for (let a = -1; a <= 1; a++) obox(q, madd(add(p, [0, 1.3, 0]), S.p.side(), a * 2.2), S.p.side(0.8), [0, 0.15, 0], S.p.axis(1.2));
  });
}

function hub(b: MeshBuilder, k: Skin) {
  const seg = b.pick(60, 30, 10);
  const ring = (r: number, y: number) => Array.from({ length: seg + 1 }, (_, i) => polar((i / seg) * TAU, r, y));
  const lap = (prof: P2[], s = M.shell, hint: (p: V3) => V3 = (p) => [-p[0], 8, -p[2]], g = 0.8) => {
    const G = prof.map(([r, y]) => ring(r, DISH_Y + y));
    k.grid(s, G, hint, (_, __, p) => {
      const r = Math.hypot(p[0], p[2]);
      return { u: p[0] + 1, v: p[2] + p[1], ao: lerp(0.5, 1, smooth(OCULUS_R, 9, r)), glow: 0, phase: g * 0.6 };
    });
  };
  if (b.lod === 2) {
    lap([[RING_R + 0.4, -0.05], [OCULUS_R, -3]]);
  } else {
    lap([[RING_R + 0.4, -0.3], [RING_R + 0.3, 0.02], [RING_R - 0.2, 0], [8.5, -0.1]]);
    lap([[8.6, -0.1], [8.4, 0], [8.3, -0.5]], M.shell, undefined, 0.9);
    lap(b.lod ? [[8.3, -0.5], [OCULUS_R, -3.4]] : [[8.3, -0.5], [7, -0.85], [5.6, -1.5], [4.4, -2.4], [3.8, -3.1], [OCULUS_R, -3.8]], M.shell, undefined, 0.6);
    // raised curb that the joints run into
    k.grid(M.gutter, [ring(11.6, DISH_Y + 0.14), ring(11.15, DISH_Y + 0.08), ring(11.05, DISH_Y)], [0, 1, 0], () => ({ ao: 0.8, tint: 1 }));
    // guard rail around the inner funnel
    for (const [r, h, t] of [[9.0, 0.95, 0.05], [10.6, 1.1, 0.05]]) {
      const path = ring(r, DISH_Y + h), big = b.lod ? 1.8 : 1;
      b.tube(M.rail, path, t * big, { radial: b.pick(4, 3), caps: false });
      k.batch(M.rail, (q) => { for (let i = 0; i < seg; i += 2) bar(q, [path[i][0], DISH_Y - 0.2, path[i][2]], path[i], 0.06 * big); });
    }
  }
  // oculus shaft and the soffit ring beneath
  lap([[OCULUS_R, b.lod === 2 ? -3 : -3.8], [OCULUS_R, BELLY_Y - DISH_Y]], M.shaft, (p) => [-p[0], 0, -p[2]]);
  k.grid(M.shell, [ring(OCULUS_R, BELLY_Y), ring(BELLY_ROOT + 1, BELLY_Y + 0.05), ring(BELLY_ROOT + 2, BELLY_Y + 1.5)], [0, -1, 0], (_, __, p) => ({ u: p[0], v: p[2], ao: 0.5, glow: 0, phase: 0.9 }));
  // close the bottom of the oculus
  b.cap(M.shaft, ring(OCULUS_R + 0.2, 0).slice(0, seg).map((p): P2 => [p[0], p[2]]), DISH_Y - 6);
  if (b.lod < 2) for (let i = 0; i < 10; i++) {
    const [x, , z] = polar((i / 10) * TAU + 0.3, 9.7);
    b.cylinder(M.frame, x, DISH_Y - 0.2, z, 0.3, 1.5, b.pick(10, 5));
    b.cylinder(i === 3 || i === 4 ? M.vent : M.frame, x, DISH_Y + 0.6, z, 0.33, 0.5, b.pick(10, 5));
    const [lx, , lz] = polar((i / 10) * TAU, 8.0);
    b.block(M.lamp, lx, DISH_Y - 0.65, lz, 0.5, 0.3, 0.5);
  }
}
