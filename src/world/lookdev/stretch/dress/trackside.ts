import { M, S, Xf, add, len, lerp, scaleHex, sub, type G, type V } from './geo';
import { foliage } from './props';
import type { Site } from './site';

/** Sweep a profile of [outward, up] along one edge. Profile runs from the road side up and over. */
export function sweep(site: Site, g: G, s0: number, s1: number, side: number, prof: [number, number][], step = 2, ao: number[] = []) {
  const R = site.route, n = Math.max(1, Math.ceil((s1 - s0) / step));
  let acc = 0;
  for (let k = 0; k < prof.length - 1; k++) {
    const [o0, h0] = prof[k], [o1, h1] = prof[k + 1], l = Math.hypot(o1 - o0, h1 - h0);
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
      const A0 = R.out(a, side, o0, h0), B0 = R.out(b, side, o0, h0), A1 = R.out(a, side, o1, h1), B1 = R.out(b, side, o1, h1);
      const k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
      if (side > 0) g.quadW(A0, B0, B1, A1, k0, k1, [a, acc, b, acc, b, acc + l, a, acc + l]);
      else g.quadW(B0, A0, A1, B1, k0, k1, [b, acc, a, acc, a, acc + l, b, acc + l]);
    }
    acc += l;
  }
}

/** Frame for one barrier module: x along the module, +z toward the road. Returns [frame, length]. */
function module(site: Site, a: number, b: number, side: number, e: number): [Xf, number] {
  const p = site.route.out(a, side, e), q = site.route.out(b, side, e), m = lerp(p, q, 0.5), c = site.route.p((a + b) / 2, 0);
  const d = sub(q, p); let nx = -d[2], nz = d[0];
  if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
  return [Xf.facing(m, nx, nz), len(d)];
}

/** Heritage race barrier: precast kerb, timber-slatted steel modules, sponsor boards and planted troughs. */
export function heritageBarrier(site: Site, s0: number, s1: number, side: number) {
  for (let c = s0; c < s1; c += 30) {
    site.at(c); const g = site.g('barrier'), e = Math.min(s1, c + 30);
    g.m(M.concrete, 0x6a665f);
    sweep(site, g, c, e, side, [[-0.02, -0.2], [0, 0.12], [0.06, 0.32], [0.1, 0.36], [0.4, 0.36], [0.44, 0.32], [0.46, -0.2]], 2.5, [0.5, 0.75, 1, 1, 1, 1, 0.6]);
    // Precast kerb units, each a slightly different tone.
    for (let s = c; s < e - 0.01; s += 1.5) {
      g.m(M.concrete, scaleHex(0x8f8a82, site.rng.r(0.82, 1.05)));
      sweep(site, g, s + 0.015, Math.min(e, s + 1.5) - 0.015, side, [[-0.012, 0.0], [-0.012, 0.12], [0.05, 0.325], [0.095, 0.368], [0.4, 0.368]], 1.5, [0.55, 0.8, 1, 1, 1]);
    }
  }
  const n = Math.round((s1 - s0) / 3), L = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * L; site.at(a);
    const g = site.g('barrier'), [f, w] = module(site, a, a + L, side, 0.28); g.f = f;
    const h = w / 2, kind = Math.floor((a + (side > 0 ? 0 : 9)) / 12) % 4;
    g.m(M['steel-dark'], 0x26282a);
    g.cbox(-h, 0.36, 0, 0.1, 0.72, 0.12, 0.015);
    g.bx(-h, 1.0, -0.05, h, 1.06, 0.05);
    g.m(M['timber-painted'], 0x5a4030).bx(-h, 1.06, -0.06, h, 1.1, 0.06);
    if ((kind === 0 || kind === 1) && i % 2 === 1) {
      g.m(M['steel-dark'], 0x26282a).bx(-h + 0.06, 0.4, -0.03, h - 0.06, 0.98, 0.02);
      g.img(site.img('race', [0, 1, 6, 2][(Math.floor(a / 12) + (side > 0 ? 1 : 0)) % 4]), 0.08, S.atlas, 0xb0b0b0).panel(-h + 0.1, 0.42, h - 0.1, 0.96, 0.025);
    } else if (kind === 2) {
      // Open railing so the street shows through.
      g.m(M['steel-dark'], 0x1f3a30);
      g.bx(-h, 0.44, -0.03, h, 0.49, 0.03);
      const st = site.hi ? 0.16 : 0.4;
      for (let x = -h + st; x < h - 0.05; x += st) g.bx(x - 0.015, 0.49, -0.015, x + 0.015, 1.0, 0.015, 12);
      g.bx(-h, 0.72, -0.025, h, 0.76, 0.025);
    } else {
      const wood = kind === 1 ? 0x74503a : 0x5e342c;
      for (let k = 0; k < 4; k++) g.m(kind === 1 ? M.timber : M['timber-painted'], scaleHex(wood, site.rng.r(0.85, 1.1))).bx(-h + 0.06, 0.42 + k * 0.145, -0.02, h - 0.06, 0.54 + k * 0.145, 0.025, site.hi ? 0 : 32 | 3);
    }
    if (i % 2 === 0) g.glow(0xffb060, 3).bx(-h - 0.03, 0.8, 0.06, -h + 0.03, 0.9, 0.075, 32);
    if (kind === 3 && i % 2 === 1) {
      g.m(M['timber-painted'], 0x3a2a20).bx(-h + 0.3, 0.7, -0.4, h - 0.3, 1.0, -0.08);
      for (let x = -h + 0.6; x < h - 0.4; x += 0.6) foliage(site, g, x, 0.92, -0.24, 0.6, i % 4 === 1 ? 2 : 0);
    }
  }
}

export function chevrons(site: Site, s: number, side: number, left: boolean, e = 0.9) {
  site.at(s); const g = site.g('barrier');
  // Face drivers approaching from 25 m back.
  const p = site.route.out(s, side, e), c = site.route.p(s - 25, 0);
  g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  g.metal(0x777777, 0.5); for (const x of [-0.9, 0.9]) g.rod([x, 0, -0.05], [x, 2.1, -0.05], 0.04, 6);
  g.flat(0x333333).bx(-1.28, 1.25, -0.04, 1.28, 2.1, 0);
  g.board(site.img(left ? 'chevL' : 'chevR', 0), 0.35).panel(-1.25, 1.28, 1.25, 2.07, 0.005);
  for (const x of [-1.1, 1.1]) g.glow(0xffa020, 6).ball(x, 2.2, 0, 0.08, 6);
}

/** Truss gantry for a modern circuit. */
export function gantry(site: Site, s: number) {
  site.at(s); const g = site.g('overhead'), R = site.route; g.f = R.across(s);
  const X = Math.max(R.edge(s, 1), R.edge(s, -1)) + 1.6, H = 6.5;
  const truss = (a: V, b: V, n: V, m: V) => {
    g.metal(0xb0b4b8, 0.4);
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(add([0, 0, 0], n, i * 0.3), m, j * 0.3));
    for (const c of C) g.rod(add(a, c), add(b, c), 0.035, 5);
    const L = Math.floor(len(sub(b, a)) / 0.6);
    for (let i = 0; i < L; i++) for (let k = 0; k < 4; k++) g.rod(add(lerp(a, b, i / L), C[k]), add(lerp(a, b, (i + 1) / L), C[(k + 1) % 4]), 0.015, 3);
  };
  for (const sx of [-1, 1]) { truss([sx * X, 0, 0], [sx * X, H + 0.3, 0], [1, 0, 0], [0, 0, 1]); g.m(M.concrete, 0x8a8a88).cbox(sx * X, -0.2, 0, 1.2, 0.8, 1.2, 0.05); }
  truss([-X, H, 0], [X, H, 0], [0, 1, 0], [0, 0, 1]);
  const w = Math.min(X - 1, 7);
  const hh = w / 6.25;
  g.flat(0x1a1a1a).bx(-w, H - hh, 0.32, w, H + hh, 0.4);
  g.board(site.img('gantry', 0), 0.8, 0xc8c8c8).panel(-w + 0.05, H - hh + 0.05, w - 0.05, H + hh - 0.05, 0.41);
}
