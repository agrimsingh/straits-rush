// Seating, boards and onlookers in the five-foot way of the authored row at 5–29 Smith Street. The row's
// footprint takes in that walkway, so nothing else places content there. Layout follows photos of each tenant.
import { served } from '../../../crowds/shared/served';
import { M, S, Xf, mixHex, type G } from './geo';
import { aframe, chair, display, rack, spinner } from './props';
import type { Site } from './site';

export const SOUTH_HERO = 'sw-smith-st-south';
/** Front line of the row; local +x runs with the route and +z faces the street. */
const A = [-923.9, 117.1], B = [-983.0, 83.8];
/** [address, start, end] along the front line. */
const UNITS: [number, number, number][] = [[5, 0, 5.2], [7, 5.2, 10.57], [9, 10.57, 16.21], [11, 16.21, 21.72], [13, 21.72, 26.78], [15, 26.78, 31.93], [17, 31.93, 36.99], [19, 36.99, 42.05], [21, 42.05, 46.97], [23, 46.97, 52.12], [25, 52.12, 57.09], [27, 57.09, 62.69], [29, 62.69, 67.84]];
const WALK = 0.12, FACE = -1.1;

/** Offer a table top to whoever serves its diners. */
function offer(f: Xf, x: number, z: number, h = 0.75, r = 0.31) { const c = f.p(x, h, z); return served.table(c[0], c[1], c[2], r, 'cafe'); }

function bistro(g: G, x: number, z: number, top = 0xdcd8d0, leg = 0x2a2a2a) {
  g.m(M.marble, top).lathe(x, 0.71, z, [[0, 0], [0.34, 0], [0.34, 0.035], [0, 0.035]], 14);
  g.m(M['steel-dark'], leg).lathe(x, 0, z, [[0.22, 0], [0.04, 0.07], [0.03, 0.71]], 8);
  if (offer(g.f, x, z, 0.745, 0.34)) return;
  g.gloss(0xe8e4dc).cyl(x + 0.12, 0.745, z + 0.05, 0.04, 0.09, 8); g.gloss(0xd8b080).cyl(x - 0.1, 0.745, z - 0.08, 0.04, 0.1, 8);
}

/** A diner or shopper who keeps this exact place on every tier. */
function guest(site: Site, f: Xf, x: number, z: number, yaw: number, pose: string, seat?: number, style = 'tourist') {
  const p = f.p(x, 0, z);
  site.guests.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, seatHeight: seat, style });
}

/** A table with chairs either side along the walkway. */
function pair(site: Site, g: G, x: number, z: number, seat: number, metal = true, top?: number, diners = 2) {
  const r = site.rng;
  bistro(g, x, z, top);
  [-1, 1].forEach((sd, i) => {
    const yaw = (-sd * Math.PI) / 2 + r.r(-0.2, 0.2), sx = x + sd * 0.58;
    chair(g, sx, z, yaw, seat, metal);
    if (i < diners) guest(site, g.f, sx, z, yaw, r.pick(['drink', 'eat', 'sitphone', 'sit']), 0.45);
  });
  site.blob(g.f, x, z, 1.5, 0.7, 0.35);
}

/** Tall framed menu board on two feet, high enough to clear the crowd barrier. */
function board(site: Site, g: G, x: number, z: number, yaw: number, frame: number, i: number) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.m(M['steel-dark'], 0x2a2a2a); for (const s of [-0.3, 0.3]) { g.box(s, 0, 0, 0.05, 0.05, 0.45); g.box(s, 0, 0, 0.04, 0.7, 0.04); }
    g.flat(frame, 0.5).bx(-0.4, 0.65, -0.04, 0.4, 2.0, 0.04);
    g.img(site.img('menu', i), 0.4).panel(-0.34, 0.72, 0.34, 1.93, 0.045);
  });
  site.blob(g.f, x, z, 0.8, 0.5, 0.3);
}

/** Planter box with cushions and a seat, as outside the gelato shop. */
function bench(site: Site, g: G, x: number, z: number, w: number) {
  g.m(M.timber, 0x9a6a40).box(x, 0, z, w, 0.42, 0.5, 8, 0.7);
  g.m(S.cloth, 0xd8d0c0).box(x, 0.42, z + 0.03, w - 0.06, 0.08, 0.42);
  for (let i = 0; i < 3; i++) g.in(g.f.at(x + (i - 1) * (w / 3), 0.5, z - 0.14).tilt(0, 0, 0, -0.25), () => g.m(S.cloth, [0xc8643a, 0xd8a040, 0xb84a3a][i]).box(0, 0, 0, 0.38, 0.36, 0.12, 0));
  guest(site, g.f, x - w / 4, z + 0.05, -0.3, 'sit', 0.5);
}

function pot(site: Site, g: G, x: number, z: number, k: number, h = 1.3) {
  g.gloss(k % 2 ? 0x3a3a3c : 0xb8b0a0).lathe(x, 0, z, [[0.17, 0], [0.24, 0.5], [0.21, 0.5], [0.21, 0.46]], 10, { ao: (t) => 0.6 + t * 0.4 });
  g.m(M.soil, 0x3a2a1a).cyl(x, 0.44, z, 0.21, 0.02, 8);
  site.plants.push({ species: ['potted-ficus', 'potted-dracaena', 'potted-monstera'][k % 3], position: g.f.p(x, 0.46, z), height: h });
}

/** `ground` is the height the authored row stands on. */
export function southArcade(site: Site, ground: number) {
  const dx = B[0] - A[0], dz = B[1] - A[1];
  const row = Xf.facing([A[0], ground + WALK, A[1]], -dz, dx);
  site.seed(5150); const r = site.rng;
  const fans = (f: Xf, x0: number, x1: number, z = -0.2) => {
    for (let x = x0; x <= x1 + 0.01; x += (site.hi ? 0.58 : 0.64) * r.r(0.92, 1.15)) {
      const p = f.p(x, 0, z + r.r(-0.1, 0.1));
      site.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(-r.r(0, 0.6) + r.r(-0.25, 0.25)), pose: 'watch' });
    }
  };
  /** Single onlookers fitted between the furniture. */
  const stand = (f: Xf, ...at: [number, number][]) => {
    for (const [x, z] of at) {
      const p = f.p(x, 0, z);
      site.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(-r.r(0, 0.6) + r.r(-0.25, 0.25)), pose: 'watch' });
    }
  };
  // Kerb posts of the street roof stand in front of nos. 7, 17 and 29.
  for (const [no, s0, s1] of UNITS) {
    const w = s1 - s0, f = row.at(s0, 0, 0), c = f.p(w / 2, 0, 0);
    site.at(site.route.loc(c[0], c[2]).s);
    const g = site.g('props'); g.f = f;
    // Shop light reaches the furniture under the arcade.
    g.enc = 0.2; g.fill = [0.5, 0.42, 0.34];
    // The piers are 0.8 m deep, so what drivers should see stands in the mouth of each bay.
    const z = -0.45, a = no >= 11 ? 1.1 : 0.8, b = w - a;
    switch (no) {
      case 5: fans(f, a, b); fans(f, a + 0.3, b - 0.2, -0.85); fans(f, a, b, -1.5); break;
      case 7: fans(f, a, 2.5); fans(f, 3.8, b); fans(f, a + 0.3, b - 0.2, -0.85); fans(f, a, b, -1.5); break;
      case 9: fans(f, a, b); fans(f, a + 0.3, b - 0.2, -0.85); fans(f, a + 0.8, b, -1.5); pot(site, g, 0.9, -1.95, 0); break;
      case 11: board(site, g, 1.5, -0.1, FACE * 0.7, 0x8a2a24, 0); fans(f, 2.2, b); fans(f, a, b, -0.95); fans(f, 1.0, w - 1.0, -1.6); break;
      case 13: fans(f, a, b - 0.8); board(site, g, b - 0.2, -0.15, FACE * 0.7, 0x6a3a24, 1); fans(f, a + 0.2, b - 0.6, -0.95); break;
      case 15: pair(site, g, 1.75, z, 0x3a62c8); pair(site, g, 3.3, -1.55, 0x3a62c8, true, undefined, 1); board(site, g, b - 0.1, -0.1, FACE * 0.8, 0x2e48b0, 3); fans(f, 0.9, 2.2, -1.6); break;
      case 17: pair(site, g, 1.75, z, 0x3a62c8); board(site, g, 3.1, 0.0, FACE * 0.8, 0x2e48b0, 2); offer(f, w - 1.3, -1.3); guest(site, f, w - 1.9, -1.3, Math.PI / 2, 'drink', 0.45); fans(f, 1.0, 2.4, -1.6); break;
      case 19: offer(f, 2.9, -1.1); guest(site, f, 2.9, -1.7, 0, 'eat', 0.45); stand(f, [1.25, -0.3], [1.95, -0.05], [2.6, -0.05], [3.3, 0.0], [3.95, -0.2]); break;
      case 21: pair(site, g, 1.75, z, 0x8a5a34, false, 0xc8a880); bench(site, g, 1.5, -1.95, 1.6); stand(f, [2.95, -0.15], [3.6, -0.35], [3.2, -1.2]); pot(site, g, b + 0.2, -1.5, 2, 1.5); break;
      case 23: rack(site, g, 1.8, -0.6, 1.3, 0.5); spinner(site, g, 3.0, -0.2); fans(f, 3.6, b); fans(f, 1.0, b, -1.5); break;
      case 25: display(site, g, 1.9, -0.55, 1.4, 3); board(site, g, 3.2, -0.2, FACE * 0.8, 0xb02c26, 1); fans(f, 3.8, b + 0.1); fans(f, 1.0, b, -1.5); break;
      case 27: pair(site, g, 1.8, z, 0x7a4a2a, false, 0xd8d0c0); aframe(site, g, 3.1, -0.3, FACE, 2); fans(f, 3.7, b); fans(f, 1.0, b, -1.5); break;
      case 29: offer(f, 1.45, -1.3); offer(f, w - 1.3, -1.3); guest(site, f, 1.45 + 0.55, -1.5, -Math.PI / 2, 'eat', 0.45); guest(site, f, w - 1.3 - 0.55, -1.1, Math.PI / 2, 'drink', 0.45); break;
    }
    // Warm light from the shop mouth onto the street edge.
    if (no >= 11) site.lamp(f.p(w / 2 - 0.4, 2.3, -0.6), mixHex(0xffd0a0, 0xfff0e0, (no % 3) / 2), 30, 9, f.z);
  }
}
