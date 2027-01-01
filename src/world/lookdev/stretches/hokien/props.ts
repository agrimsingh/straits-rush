import { M, S, Xf, len, lerp, scaleHex, sub, type G } from '../../stretch/dress/geo';
import type { Site } from '../../stretch/dress/site';

/** Frame for a module between two stations: x along the edge, +z toward the road. */
export function moduleAt(site: Site, a: number, b: number, side: number, e: number, h = 0): [Xf, number] {
  const p = site.route.out(a, side, e, h), q = site.route.out(b, side, e, h), m = lerp(p, q, 0.5), c = site.route.p((a + b) / 2, 0);
  const d = sub(q, p); let nx = -d[2], nz = d[0];
  if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
  return [Xf.facing(m, nx, nz), len(d)];
}

const STEEL = 0x9a9ea2;

/** Galvanised crowd-control barrier, optionally carrying a sponsor banner. */
export function crowdBarrier(site: Site, g: G, w: number, banner: number) {
  const h = w / 2 - 0.03, top = 1.1, lo = 0.18;
  g.metal(STEEL, 0.45);
  g.bx(-h, top - 0.04, -0.02, h, top, 0.02, 0);
  g.bx(-h, lo, -0.018, h, lo + 0.036, 0.018, 0);
  for (const x of [-h, h - 0.04]) g.bx(x, 0.03, -0.02, x + 0.04, top, 0.02, 12);
  for (const x of [-h + 0.3, h - 0.3]) { g.bx(x - 0.025, 0, -0.3, x + 0.025, 0.04, 0.22, 8); g.bx(x - 0.02, 0.04, -0.02, x + 0.02, lo, 0.02, 12); }
  if (banner >= 0) {
    g.img(site.img('race', banner), 0.12, S.atlas, 0xc4c4c4).panel(-h + 0.08, 0.36, h - 0.08, 1.0, 0.03);
    g.m(S.cloth, 0x3a3c40).back(-h + 0.08, 0.36, h - 0.08, 1.0, 0.025);
    g.m(S.rubber, 0x1c1c1c); for (const x of [-h + 0.3, h - 0.3]) g.box(x, 0, -0.04, 0.16, 0.08, 0.6);
  } else {
    const st = site.hi ? 0.14 : 0.28;
    for (let x = -h + st; x < h - 0.08; x += st) g.quad2([x - 0.012, lo, 0], [x + 0.012, lo, 0], [x + 0.012, top, 0], [x - 0.012, top, 0]);
  }
}

/** Low precast race barrier with a debris screen, for the outside of the corners. */
export function cornerBarrier(site: Site, g: G, w: number, i: number) {
  const h = w / 2 - 0.01;
  g.m(M.concrete, scaleHex(0x9a9894, site.rng.r(0.9, 1.05)), 0, 0.85);
  g.mould(-h, h, -0.1, 0, [[0.3, 0], [0.3, 0.2], [0.14, 0.45], [0.1, 0.92], [0.07, 0.95], [-0.07, 0.95], [-0.1, 0.92], [-0.14, 0.45], [-0.3, 0.2], [-0.3, 0]]);
  site.blob(g.f, 0, 0, w, 0.7, 0.5);
  g.img(site.img(i % 2 ? 'brake' : 'race', i >> 1), 0.15, S.atlas, 0xd0d0d0).quad([-h + 0.06, 0.22, 0.3], [h - 0.06, 0.22, 0.3], [h - 0.06, 0.92, 0.12], [-h + 0.06, 0.92, 0.12]);
  g.metal(0x6a6e72, 0.5);
  g.bx(-h, 0.85, -0.04, -h + 0.07, 2.25, 0.03, 8);
  for (const y of [1.5, 2.2]) g.bx(-h, y, -0.015, h, y + 0.025, 0.01, 0);
  if (site.hi) for (let x = -h + 0.25; x < h; x += 0.25) g.quad2([x, 0.85, 0], [x + 0.012, 0.85, 0], [x + 0.012, 2.2, 0], [x, 2.2, 0]);
}

/** Low precast kerb block under a crowd barrier, for the approaches to corners. */
export function blockBarrier(site: Site, g: G, w: number, i: number) {
  const h = w / 2 - 0.015;
  g.m(M.concrete, scaleHex(i % 2 ? 0xa09e98 : 0x8e8c88, site.rng.r(0.94, 1.04)), 0, 0.85);
  g.mould(-h, h, -0.1, 0, [[0.26, 0], [0.26, 0.18], [0.13, 0.4], [0.1, 0.78], [0.07, 0.81], [-0.07, 0.81], [-0.1, 0.78], [-0.13, 0.4], [-0.26, 0.18], [-0.26, 0]]);
  if ((i >> 1) % 2 === 0) g.img(site.img('race', i >> 2), 0.12, S.atlas, 0xc8c8c8).quad([-h + 0.08, 0.24, 0.235], [h - 0.08, 0.24, 0.235], [h - 0.08, 0.76, 0.115], [-h + 0.08, 0.76, 0.115]);
  g.metal(STEEL, 0.45);
  g.bx(-h, 1.25, -0.02, h, 1.29, 0.02, 0); g.bx(-h, 0.7, -0.025, -h + 0.05, 1.29, 0.025, 12);
  const st = site.hi ? 0.16 : 0.3;
  for (let x = -h + st; x < h - 0.05; x += st) g.quad2([x, 0.7, 0], [x + 0.022, 0.7, 0], [x + 0.022, 1.25, 0], [x, 1.25, 0]);
  site.blob(g.f, 0, 0, w, 0.6, 0.5);
}

/** Sign on a post; the face looks along +z. */
export function postSign(site: Site, g: G, key: string, w: number, h: number, y = 2.2) {
  g.metal(0x8c9094, 0.5).cyl(0, -0.1, -0.04, 0.035, y + h, 6);
  g.flat(0x77797b, 0.6).bx(-w / 2, y, -0.02, w / 2, y + h, 0, 0);
  g.img(site.img(key, 0), 0.1, S.atlas, 0xd0d0d0).panel(-w / 2, y, w / 2, y + h, 0.005);
}

/** Belisha beacon beside a zebra crossing. */
export function beacon(site: Site, g: G) {
  for (let i = 0; i < 8; i++) g.flat(i % 2 ? 0x1c1c1c : 0xc8a020, 0.6).cyl(0, i * 0.3, 0, 0.05, 0.3, 8, 0.05, false);
  g.glow(0xffa020, 5).ball(0, 2.55, 0, 0.16, 10);
  g.flat(0x77797b).bx(0.08, 1.75, -0.02, 0.68, 2.35, 0, 0);
  g.img(site.img('cross', 0), 0.15, S.atlas, 0xd0d0d0).panel(0.08, 1.75, 0.68, 2.35, 0.005);
}

/** Twin-globe lamp in the beds by Chinatown Point. */
export function globeLamp(site: Site, g: G) {
  g.flat(0x2a2a2a, 0.5).cyl(0, 0, 0, 0.07, 3.6, 8, 0.05);
  for (const x of [-0.4, 0.4]) {
    g.flat(0x2a2a2a, 0.5).tube([[0, 3.3, 0], [x * 0.7, 3.35, 0], [x, 3.6, 0]], 0.025, 5);
    g.glow(0xfff0d8, 6).ball(x, 3.78, 0, 0.19, 10);
  }
  site.lamp(g.f.p(0, 3.6, 0.4), 0xffe8cc, 14, 10);
}

/** 660-litre wheeled refuse bin. */
export function bigBin(site: Site, g: G, x: number, z: number, yaw: number) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.flat(0x34507a, 0.6).cbox(0, 0.15, 0, 1.25, 1.0, 0.95, 0.05, 0.6);
    g.flat(0x2c4468, 0.55).cbox(0, 1.15, 0, 1.35, 0.1, 1.05, 0.03);
    g.img(site.img('binface', 0), 0, S.atlas, 0x909090).panel(-0.45, 0.35, 0.45, 1.02, 0.48);
    g.m(S.rubber, 0x151515); for (const a of [-0.5, 0.5]) for (const b of [-0.35, 0.35]) g.box(a, 0, b, 0.08, 0.16, 0.16);
  });
  site.blob(g.f, x, z, 1.3, 1.0, 0.45);
}

/** Parked underbone motorbike, nose along +x. */
export function bike(site: Site, g: G, x: number, z: number, yaw: number) {
  const r = site.rng, c = r.pick([0x1e1f22, 0x1e1f22, 0x8a1c1c, 0xb8b8b4, 0x24385a, 0x55585c]);
  g.in(g.f.at(x, 0, z, yaw).tilt(0, 0, 0, 0.1), () => {
    for (const s of [-0.62, 0.62]) g.in(g.f.tilt(s, 0.29, 0, Math.PI / 2), () => {
      g.m(S.rubber, 0x141414).lathe(0, -0.05, 0, [[0.2, 0], [0.29, 0.03], [0.29, 0.07], [0.2, 0.1]], 12);
      g.metal(0x555555, 0.5).cyl(0, 0.04, 0, 0.2, 0.02, 8);
    });
    g.gloss(c).cbox(-0.4, 0.5, 0, 0.85, 0.24, 0.32, 0.08);
    g.bar([0.0, 0.5, 0], [0.42, 0.85, 0], 0.26, 0.16);
    g.bar([0.4, 0.45, 0], [0.45, 0.95, 0], 0.4, 0.08);
    g.cbox(0.42, 1.0, 0, 0.22, 0.14, 0.5, 0.05);
    g.flat(0x161616, 0.7).cbox(-0.35, 0.74, 0, 0.75, 0.1, 0.28, 0.04);
    g.metal(0x3a3a3a, 0.5).box(-0.05, 0.25, 0, 0.4, 0.26, 0.24, 0);
    g.rod([0.62, 0.29, 0.07], [0.42, 1.02, 0.07], 0.025, 4); g.rod([0.62, 0.29, -0.07], [0.42, 1.02, -0.07], 0.025, 4);
    g.rod([0.4, 1.08, -0.36], [0.4, 1.08, 0.36], 0.018, 4);
    g.metal(0x8a8a8a, 0.4).rod([-0.1, 0.25, 0.18], [-0.75, 0.42, 0.2], 0.05, 6);
    if (r.p(0.4)) g.flat(r.pick([0x1c1c1c, 0x2a7a4a, 0xb8b8b8]), 0.5).cbox(-0.85, 0.82, 0, 0.42, 0.36, 0.42, 0.05);
  });
  site.blob(g.f.at(x, 0, z, yaw), 0, 0, 1.7, 0.6, 0.4);
}

/** Event banner on a pole, facing drivers. */
export function flagPole(site: Site, g: G, i: number) {
  g.metal(0x8a8e92, 0.5).cyl(0, -0.1, 0, 0.05, 5.6, 6, 0.035);
  g.rod([0, 5.3, 0], [0.85, 5.3, 0], 0.018, 4); g.rod([0, 2.9, 0], [0.85, 2.9, 0], 0.018, 4);
  g.img(site.img('flag', i), 0.2, S.atlas, 0xc8c8c8).grid(3, 4, (u, v) => [0.08 + u * 0.75, 2.95 + v * 2.3, Math.sin(u * 5 + v * 3) * 0.03]);
  g.grid(3, 4, (u, v) => [0.83 - u * 0.75, 2.95 + v * 2.3, Math.sin((1 - u) * 5 + v * 3) * 0.03 - 0.005]);
}

/** Marshal post with an extinguisher and a numbered board. */
export function marshalPost(site: Site, g: G) {
  postSign(site, g, 'marshal', 0.6, 0.6, 1.9);
  g.gloss(0xa82018).cyl(0.4, 0, 0.1, 0.09, 0.55, 8); g.flat(0x222222).box(0.4, 0.55, 0.1, 0.06, 0.1, 0.12);
  site.person(g.f, -0.6, -0.3, 0.3, 'work', { style: 'staff' });
}

/** Chevron board on a weighted stand, turned toward drivers 30 m back. `y` is the height of its lower edge. */
export function chevron(site: Site, g: G, s: number, e: number, h: number, y = 2.4) {
  const p = site.route.out(s, 1, e, h), c = site.route.p(s - 30, 0);
  g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  for (const x of [-1.4, 1.4]) {
    g.metal(0x777b80, 0.5).rod([x, 0, -0.06], [x, y + 1.1, -0.06], 0.05, 6);
    g.rod([x, y * 0.7, -0.06], [x, 0, -0.9], 0.03, 4);
    g.m(M.concrete, 0x8a8884).box(x, -0.1, -0.4, 0.5, 0.35, 1.3);
  }
  g.flat(0x3a3c3e).bx(-1.96, y - 0.05, -0.05, 1.96, y + 1.25, 0, 0);
  g.board(site.img('chevR', 0), 0.3, 0xe0e0e0).panel(-1.92, y, 1.92, y + 1.2, 0.005);
}

/** Temporary scaffold grandstand; +z faces the track and the rows climb away from it. */
export function grandstand(site: Site, g: G, w: number, rows: number, i: number) {
  const h = w / 2, y0 = 1.5, rise = 0.5, run = 0.85, back = -rows * run, top = y0 + rows * rise;
  g.m(S.cloth, 0x2a3040).bx(-h, -0.3, -0.1, h, y0, 0, 8 | 32);
  const n = Math.max(1, Math.round(w / 4)), bw = w / n;
  for (let k = 0; k < n; k++) g.img(site.img('race', i + k), 0.12, S.atlas, 0xc8c8c8).panel(-h + k * bw + 0.1, 0.5, -h + (k + 1) * bw - 0.1, 1.4, 0.01);
  for (let k = 0; k < rows; k++) {
    const y = y0 + k * rise, z = -k * run;
    g.metal(0x8c9094, 0.6).bx(-h, y - rise, z - run, h, y, z, 8 | 32, 0.7);
    g.gloss(k % 2 ? 0x2c4a78 : 0x8a2c28).bx(-h + 0.2, y + 0.34, z - 0.75, h - 0.2, y + 0.42, z - 0.4, 8);
    g.bx(-h + 0.2, y + 0.42, z - 0.8, h - 0.2, y + 0.75, z - 0.75, 8);
    for (let x = -h + 0.5; x < h - 0.4; x += 0.95) site.person(g.f.at(0, y, 0), x, z - 0.5, 0, 'sit', { seat: 0.42, style: 'spectator' });
  }
  g.m(S.cloth, 0x2a3040).bx(-h, -0.3, back - 0.1, h, top + 0.9, back, 8);
  g.metal(0x9a9ea2, 0.5);
  for (let x = -h; x <= h + 0.01; x += w / n) {
    g.rod([x, -0.2, -0.1], [x, y0 + 1, -0.1], 0.04, 4);
    g.rod([x, top, back - 0.05], [x, top + 3.4, back - 0.05], 0.08, 6);
    g.rod([x, top + 3.4, back - 0.05], [x, top + 2.9, 0.4], 0.06, 4);
  }
  g.bx(-h, y0 + 1, -0.12, h, y0 + 1.05, -0.08, 0);
  for (const x of [-h, h]) {
    g.rod([x, y0 + 1, -0.1], [x, top + 1, back], 0.03, 4);
    g.m(S.cloth, 0x2a3040).quad2([x, -0.3, 0], [x, -0.3, back], [x, top, back], [x, y0, 0]);
    g.metal(0x9a9ea2, 0.5);
  }
  g.m(S.cloth, 0xd8d8d4).quad2([-h - 0.2, top + 2.95, 0.5], [h + 0.2, top + 2.95, 0.5], [h + 0.2, top + 3.45, back - 0.3], [-h - 0.2, top + 3.45, back - 0.3]);
}
