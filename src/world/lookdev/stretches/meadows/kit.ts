// Pieces particular to the meadow circuit, drawn with the shared dressing pen.
import { M, S, Xf, lerp, scaleHex, up, type G, type V } from '../../stretch/dress/geo';
import { carton } from '../../stretch/dress/props';
import type { Site } from '../../stretch/dress/site';
import { sweep } from '../../stretch/dress/trackside';

/** Painted steel of the railings around the field. */
export const GREEN = 0x2f4a3c;
const SPONSORS = [0, 2, 3, 1, 6, 4, 5, 7];

/** Frame for one barrier module: x along it, +z toward the road. */
function span(site: Site, a: number, b: number, side: number, e: number): [Xf, number] {
  const p = site.route.out(a, side, e), q = site.route.out(b, side, e), m = lerp(p, q, 0.5), c = site.route.p((a + b) / 2, 0);
  const dx = q[0] - p[0], dz = q[2] - p[2]; let nx = -dz, nz = dx;
  if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
  return [Xf.facing(m, nx, nz), Math.hypot(dx, dz)];
}

/** Thin upright bar as two crossed faces. */
function picket(g: G, x: number, y0: number, y1: number, w = 0.012) {
  g.quad([x - w, y0, 0], [x + w, y0, 0], [x + w, y1, 0], [x - w, y1, 0]);
  g.quad([x + w, y0, 0], [x - w, y0, 0], [x - w, y1, 0], [x + w, y1, 0]);
  g.quad([x, y0, w], [x, y0, -w], [x, y1, -w], [x, y1, w]);
  g.quad([x, y0, -w], [x, y0, w], [x, y1, w], [x, y1, -w]);
}

/**
 * Open barrier on the collision line. A kerb in the black and white of the surrounding streets
 * carries green steel railings, so the field shows through. The outside of the hairpin gets a padded wall.
 */
export function openBarrier(site: Site, s0: number, s1: number, side: number, impact: (s: number) => boolean, fenced: (s: number) => boolean) {
  const r = site.rng;
  const n = Math.max(1, Math.round((s1 - s0) / 2.5)), L = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * L, b = a + L, mid = a + L / 2;
    site.at(a);
    const g = site.g('barrier'), [f, w] = span(site, a, b, side, 0.22); g.f = f;
    const h = w / 2;
    if (impact(mid)) {
      g.m(M.paint, scaleHex(Math.floor(i / 3) % 2 ? 0xc8c8c4 : 0xa8342e, r.r(0.92, 1.04)), 0, 0.7);
      sweep(site, g, a + 0.02, b - 0.02, side, [[0, -0.1], [0, 0.25], [0.08, 0.4], [0.12, 0.95], [0.18, 1.0], [0.5, 1.0], [0.56, 0.95], [0.6, -0.1]], 1.3, [0.5, 0.8, 0.9, 1, 1, 1, 0.9, 0.6]);
      if (i % 3 === 1) g.img(site.img('race', SPONSORS[((i - 1) / 3) % 8]), 0.1, S.atlas, 0xc0c0c0).panel(-h + 0.15, 0.45, h - 0.15, 0.93, 0.14);
      g.m(M['steel-dark'], 0x2a2c2e).bx(h - 0.03, 0, -0.3, h + 0.03, 0.96, 0.15, 8);
      continue;
    }
    for (let k = 0; k < 2; k++) {
      g.m(M.concrete, scaleHex(k ? 0x2c2c2c : 0xc8c6c0, r.r(0.9, 1.05)));
      const u = a + (k * L) / 2;
      sweep(site, g, u, u + L / 2, side, [[0, -0.1], [0, 0.16], [0.04, 0.2], [0.4, 0.2], [0.44, 0.16], [0.44, -0.1]], 1.3, [0.55, 0.9, 1, 1, 0.9, 0.6]);
    }
    g.m(M.paint, scaleHex(GREEN, r.r(0.92, 1.08)), 0, 0.6);
    const e = h - 0.06;
    if (site.hi) g.tube([[-e, 0.2, 0], [-e, 1.0, 0], [-e + 0.1, 1.1, 0], [e - 0.1, 1.1, 0], [e, 1.0, 0], [e, 0.2, 0]], 0.028, 5);
    else { g.bx(-e, 0.2, -0.025, -e + 0.05, 1.12, 0.025, 12); g.bx(e - 0.05, 0.2, -0.025, e, 1.12, 0.025, 12); g.bx(-e, 1.08, -0.025, e, 1.13, 0.025, 3); }
    g.bx(-e, 0.34, -0.018, e, 0.38, 0.018, 3);
    const st = site.hi ? 0.2 : 0.26;
    for (let x = -e + st; x < e - 0.08; x += st) picket(g, x, 0.38, 1.09);
    // Runs of sponsor boards alternate with open railing.
    if (Math.floor(i / 3 + (side > 0 ? 0 : 1)) % 2 === 0) {
      g.flat(0x222222).bx(-e + 0.08, 0.42, 0.02, e - 0.08, 1.02, 0.035);
      g.img(site.img('race', SPONSORS[(Math.floor(i / 6) + (side > 0 ? 0 : 3)) % 8]), 0.1, S.atlas, 0xc0c0c0).panel(-e + 0.1, 0.44, e - 0.1, 1.0, 0.04);
    }
  }
  // Catch fencing only where people gather behind it.
  for (let s = s0; s < s1 - 3; s += 3) {
    if (!fenced(s + 1.5)) continue;
    site.at(s); const g = site.g('barrier');
    const P = (ss: number, y: number, o = 0.7) => site.route.out(ss, side, o, y);
    g.metal(0x7a8086, 0.55);
    g.tubeW([P(s, -0.2), P(s, 3.4), P(s, 4.0, 0.2)], 0.045, 6);
    for (const [y, o] of [[3.4, 0.7], [4.0, 0.2], [1.3, 0.7]]) g.tubeW([P(s, y, o), P(s + 3, y, o)], 0.02, 4);
    for (let y = 1.65; y < 3.4; y += 0.35) g.barW(P(s, y), P(s + 3, y), 0.012);
    for (let ss = s + 0.35; ss < s + 3; ss += 0.35) g.barW(P(ss, 1.3), P(ss, 3.4), 0.012);
  }
}

/** Red and white rumble kerb inside the barrier line through a bend. */
export function rumble(site: Site, s0: number, s1: number, side: number) {
  for (let s = s0, i = 0; s < s1; s += 1.5, i++) {
    site.at(s); const g = site.g('barrier');
    g.m(M.paint, scaleHex(i % 2 ? 0xcfcfcb : 0xb02a26, site.rng.r(0.9, 1.03)), 0, 0.75);
    sweep(site, g, s, Math.min(s1, s + 1.5), side, [[-1.1, 0.04], [-0.5, 0.09], [0, 0.13]], 1.5);
  }
}

/** Chevron board on steel posts, sized to read from the approach. */
export function chevronBoard(site: Site, s: number, side: number, left: boolean, e = 1.2, lift = 0) {
  site.at(s); const g = site.g('barrier');
  const p = site.route.out(s, side, e), c = site.route.p(s - 28, 0);
  g.f = Xf.facing(up(p, lift), c[0] - p[0], c[2] - p[2]);
  g.metal(0x777777, 0.5); for (const x of [-1.1, 1.1]) g.rod([x, -0.4, -0.05], [x, 2.3, -0.05], 0.045, 6);
  g.flat(0x333333).bx(-1.6, 1.25, -0.04, 1.6, 2.3, 0);
  g.img(site.img(left ? 'chevL' : 'chevR', 0), 0.3, S.atlas, 0xd0d0d0).panel(-1.57, 1.28, 1.57, 2.27, 0.005);
  for (const x of [-1.4, 1.4]) g.glow(0xffa020, 6).ball(x, 2.4, 0, 0.08, 6);
}

export function flagPole(site: Site, g: G, i: number) {
  g.metal(0x9aa0a6, 0.5).cyl(0, 0, 0, 0.06, 6.5, 8, 0.04);
  g.m(M.concrete, 0x8a8a88).cbox(0, -0.3, 0, 0.5, 0.6, 0.5, 0.04);
  g.in(g.f.at(0, 0, 0, Math.PI / 2), () => {
    g.metal(0x9aa0a6, 0.5).rod([0, 6.2, 0], [1.0, 6.2, 0], 0.02, 4); g.rod([0, 3.4, 0], [1.0, 3.4, 0], 0.02, 4);
    g.img(site.img('flag', i), 0.2, S.atlas, 0xb8b8b8).grid(4, 4, (u, v) => [0.1 + u * 0.9, 3.45 + v * 2.7, Math.sin(u * 5 + v * 3) * 0.04]);
    g.grid(4, 4, (u, v) => [1.0 - u * 0.9, 3.45 + v * 2.7, Math.sin((1 - u) * 5 + v * 3) * 0.04 - 0.005]);
  });
}

export function marshal(site: Site, g: G) {
  g.m(M.paint, 0xdcdcd8).cbox(0, -0.5, 0, 1.8, 1.6, 1.4, 0.04);
  g.m(M.paint, 0xc87a3a).panel(-0.9, 0.4, 0.9, 0.7, 0.71);
  g.metal(0x888888, 0.5); for (const x of [-0.85, 0.85]) g.rod([x, 1.1, -0.6], [x, 3.2, -0.6], 0.04, 5);
  g.m(M.paint, 0xc87a3a).bx(-1.1, 3.2, -0.9, 1.1, 3.3, 0.9);
  g.flat(0x111111).box(0.6, 1.1, 0.6, 0.5, 0.5, 0.1, 0); g.glow(0x40e070, 3).panel(0.4, 1.15, 0.8, 1.55, 0.66);
  for (let k = 0; k < 2; k++) g.gloss(0xa02828).cyl(-1.2 - k * 0.25, 0, 0.3, 0.09, 0.55, 8);
  site.person(g.f.at(0, 1.1, 0), -0.2, 0, 0, 'watch', { style: 'staff' });
}

/** Event marquee in muted cloth. */
export function marquee(site: Site, g: G, i: number) {
  const c = [0x2c4a78, 0xa83a32, 0x2f6e48, 0xc07a30][i % 4];
  g.metal(0xa0a0a0, 0.5); for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) g.rod([x, 0, z], [x, 2.6, z], 0.04, 5);
  g.m(S.cloth, i % 2 ? 0xdeded8 : c);
  const C: V[] = [[-1.9, 2.6, 1.9], [1.9, 2.6, 1.9], [1.9, 2.6, -1.9], [-1.9, 2.6, -1.9]];
  for (let k = 0; k < 4; k++) { const a = C[k], b = C[(k + 1) % 4]; g.tri(a, b, [0, 4.2, 0]); g.tri(b, a, [0, 4.2, 0]); g.quad2(up(a, -0.3), up(b, -0.3), b, a); }
  g.m(S.cloth, 0xd0d0cc).quad2([-1.8, 0, -1.8], [1.8, 0, -1.8], [1.8, 2.6, -1.8], [-1.8, 2.6, -1.8]);
  g.m(M.panel, c).box(0, 0, 1.2, 3, 1.0, 0.6);
  g.img(site.img('race', i), 0.2, S.atlas, 0xc0c0c0).panel(-1.4, 0.2, 1.4, 0.87, 1.51);
  g.glow(0xffe0b8, 4).box(0, 2.45, 0.4, 1.2, 0.05, 0.12, 0);
  site.lamp(g.f.p(0, 2.3, 0.8), 0xffe0b8, 10, 8);
  site.person(g.f, 0.4, 0.4, 0, 'work', { style: 'staff' });
  site.blob(g.f, 0, 0, 3.6, 3.6, 0.4);
  carton(site, g, -1.2, 0, -1.2);
}

/** Low beige utility enclosure on the lawn. */
export function enclosure(site: Site, g: G, f: Xf, w: number, d: number) {
  g.f = f;
  g.m(M.concrete, 0xb3ad9f).bx(-w / 2, -0.2, -d / 2, w / 2, 1.7, d / 2, 8, 0.7);
  g.m(M.concrete, 0xa29c8f).bx(-w / 2 - 0.05, 1.7, -d / 2 - 0.05, w / 2 + 0.05, 1.8, d / 2 + 0.05, 8);
  site.blob(f, 0, 0, w, d, 0.35);
  g.f = new Xf();
}

/** One run of the flat-roofed covered walkway on slim dark posts. */
export function walkway(site: Site, g: G, a: V, b: V) {
  const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), W = 1.25, H = 2.9;
  // Local x runs along the walk.
  g.f = Xf.facing(a, -dz, dx);
  g.m(M.concrete, 0xa8a49c).bx(-0.1, -0.2, -1.0, L + 0.1, 0.06, 1.0, 8);
  g.m(M.paint, 0x6e7270, 0, 0.6).bx(-0.3, H, -W, L + 0.3, H + 0.16, W, 0);
  const n = Math.max(1, Math.round(L / 6));
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * L;
    g.m(M.paint, 0x4c5254, 0, 0.6);
    for (const z of [-1.05, 1.05]) g.bx(x - 0.06, 0, z - 0.06, x + 0.06, H, z + 0.06, 12, 0.7);
    g.bx(x - 0.05, H - 0.12, -1.05, x + 0.05, H, 1.05, 4);
    if (i < n && i % 2 === 0) {
      const c = x + L / n / 2;
      g.glow(0xfff0dc, 5).bx(c - 0.5, H - 0.05, -0.06, c + 0.5, H, 0.06, 4);
      site.lamp(g.f.p(c, H - 0.4, 0), 0xfff0dc, 7, 7);
    }
  }
  g.f = new Xf();
}

/** Green pedestrian railing between two points. */
export function railing(g: G, a: V, b: V, post: boolean, n: number) {
  g.m(M.paint, 0x2f5a44, 0, 0.6);
  g.barW(up(a, 1.1), up(b, 1.1), 0.05); g.barW(up(a, 0.15), up(b, 0.15), 0.04);
  if (post) g.barW(up(a, -0.1), up(a, 1.12), 0.06);
  g.f = Xf.facing(a, a[2] - b[2], b[0] - a[0]);
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  for (let j = 1; j < n; j++) picket(g, (j / n) * L, 0.15, 1.1);
  g.f = new Xf();
}

/** Yellow-striped road hump across a carriageway. */
export function hump(g: G, a: V, b: V) {
  const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz);
  g.f = Xf.facing(a, -dz, dx);
  g.flat(0x857444, 0.9).top(0, -1.5, L, 1.5, 0.025);
  g.flat(0x5e5c58, 0.9);
  for (let x = 0; x < L - 1.4; x += 0.8) g.quad([x, 0.03, 1.5], [x + 0.45, 0.03, 1.5], [x + 1.4, 0.03, -1.5], [x + 0.95, 0.03, -1.5]);
  g.f = new Xf();
}

/** Marina One frontage: wide steps up to a raised walk, and a glass canopy on round columns. `a` to `b` runs with the street on the right. */
export function frontage(site: Site, g: G, a: V, b: V, reach: number) {
  const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), H = 5.6;
  g.f = Xf.facing(a, -dz, dx);
  g.m(M.granite, 0x9a9894);
  for (let i = 0; i < 6; i++) g.bx(0, -0.3, -2, L, 0.15 * (i + 1), 3.4 - i * 0.4, 8, 0.75);
  g.m(M.granite, 0x8c8a86).bx(0, -0.3, -6, L, 0.9, -2, 8);
  const n = Math.max(1, Math.round(L / 7.5));
  g.m(M.concrete, 0x9c9a96);
  for (let i = 0; i <= n; i++) g.cyl(0.6 + ((L - 1.2) * i) / n, 0.9, 0.6, 0.38, H - 0.9, 14);
  // Gridded canopy: pale frame over tinted glass.
  g.m(M.aluminium, 0xa8aaa8).bx(0, H, reach - 0.2, L, H + 0.3, reach, 0);
  g.bx(0, H, -1, 0.15, H + 0.3, reach, 0); g.bx(L - 0.15, H, -1, L, H + 0.3, reach, 0);
  for (let x = 1.5; x < L - 0.5; x += 1.5) g.bx(x - 0.05, H + 0.05, -1, x + 0.05, H + 0.22, reach, 4);
  for (let z = 0.6; z < reach - 0.5; z += 1.5) g.bx(0, H + 0.05, z - 0.05, L, H + 0.22, z + 0.05, 3);
  g.bx(0, H - 0.35, 0.4, L, H + 0.05, 0.8, 4);
  g.gloss(0x7d8a8e).quad2([0, H + 0.24, reach], [L, H + 0.24, reach], [L, H + 0.24, -1], [0, H + 0.24, -1]);
  g.glow(0xfff0dc, 4);
  for (let i = 0; i < n; i++) { const x = ((i + 0.5) * L) / n; g.bx(x - 0.4, H - 0.02, 2.9, x + 0.4, H + 0.04, 3.1, 4); site.lamp(g.f.p(x, H - 0.6, 3), 0xfff0dc, 12, 10); }
  g.f = new Xf();
}
