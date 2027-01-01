// Festival evening on the Chinatown stretch: lantern strings over the pedestrian mall, the pastel lantern
// canopy of Kreta Ayer Square and Banda Street, open crowd barriers and a full crowd behind them.
import type { Probe } from './chinatown';
import { M, S, Xf, len, lerp, mixHex, sub, up, type G, type V } from './geo';
import { cable } from './props';
import type { Site } from './site';
import { sweep } from './trackside';

const WARM = [0xd8321a, 0xd8321a, 0xe8a030, 0xd8321a, 0xe06a20];
const PASTEL = [0xf0bc90, 0xe898a8, 0xa8d4a0, 0xf0d280, 0xb8a4e0, 0x98c0e0, 0xf0ac80];

/** Light-weight lantern for long strings. */
export function lamp(g: G, p: V, r: number, hex: number, tall: boolean, em: number, tassel: boolean, pale = tall) {
  const [x, y, z] = p, hi = g.q > 0.7, h = r * (tall ? 1.35 : 0.85), cap = r * (tall ? 0.5 : 0.42);
  const prof: [number, number][] = hi
    ? (tall ? [[cap, -h], [r * 0.9, -h * 0.7], [r, 0], [r * 0.9, h * 0.7], [cap, h]] : [[cap, -h], [r * 0.85, -h * 0.55], [r, 0], [r * 0.85, h * 0.55], [cap, h]])
    : [[cap, -h], [r, -h * 0.4], [r, h * 0.4], [cap, h]];
  g.m(S.lantern, hex, em, pale ? 2 : 0).lathe(x, y, z, prof, hi ? 9 : 11, { unit: true });
  if (hi) {
    g.m(M.bronze, tall ? 0x6a5a48 : 0xb88a38, 0.3);
    g.lathe(x, y, z, [[cap * 1.05, h - 0.01], [cap * 1.05, h + 0.04]], 6);
    g.lathe(x, y, z, [[0, -h - 0.04], [cap * 1.05, -h - 0.04], [cap * 1.05, -h + 0.01]], 6);
  }
  if (tassel) {
    g.m(S.cloth, mixHex(hex, 0xd8a030, 0.6), 0.3);
    const t = y - h - 0.03, L = r * 0.9, w = r * 0.1;
    g.quad2([x - w, t - L, z], [x + w, t - L, z], [x + w * 0.4, t, z], [x - w * 0.4, t, z]);
    g.quad2([x, t - L, z - w], [x, t - L, z + w], [x, t, z + w * 0.4], [x, t, z - w * 0.4]);
  }
}

function string(site: Site, g: G, a: V, b: V, sag: number, gap: number, r: number, cols: number[], tall: boolean, em: number, shift = 0, pale = tall) {
  const L = len(sub(b, a)), at = cable(g, a, b, sag, site.hi ? 8 : 5, 0.012), n = Math.max(1, Math.floor(L / gap));
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.5) / n), drop = (tall ? 1.35 : 0.85) * r + 0.08 + (tall ? ((i * 7 + shift) % 3) * 0.12 : 0);
    if (site.hi) g.flat(0x151515).rod(p, up(p, -drop), 0.008, 3);
    lamp(g, up(p, -drop), r, cols[(i + shift) % cols.length], tall, em * (0.85 + 0.3 * (((i * 13 + shift * 5) % 7) / 7)), !pale, pale);
  }
  return at;
}

/** Anchor on one side: a facade when close, otherwise a slim post. */
function anchor(site: Site, g: G, front: (s: number, side: number) => number, s: number, side: number, h: number, max = 3.2): V {
  const R = site.route, room = front(s, side);
  if (room <= max + 0.6) return R.out(s, side, room + 0.1, h);
  const e = Math.min(max, room - 0.3), base = R.out(s, side, Math.max(0.6, e));
  g.m(M['steel-dark'], 0x2c2a28).cyl(base[0], base[1] - 0.2, base[2], 0.07, h + 0.4, 6, 0.05);
  return up(base, h);
}

export function festival(site: Site, front: (s: number, side: number) => number) {
  const R = site.route, hi = site.hi;
  // Smith and Trengganu Streets: red and gold strings under the glass roof.
  for (let i = 0, s = 704; s < 852; i++, s += 7) {
    site.at(s); const g = site.g('overhead'), H = 6.6, skew = i % 2 ? 2.5 : -2.5;
    const a = anchor(site, g, front, s, 1, H), b = anchor(site, g, front, s + skew, -1, H);
    const at = string(site, g, a, b, 0.7, hi ? 1.05 : 1.35, 0.3, WARM, false, 1.5, i);
    site.lamp(up(at(0.5), -1.6), 0xffd8c0, 16, 12);
  }
  // A lower run along both frontages.
  for (const side of [1, -1]) for (let s = 706; s < (side > 0 ? 826 : 768); s += 6) {
    const e = Math.min(front(s + 3, side) - 0.5, 2.2);
    if (e < 1.1) continue;
    site.at(s); const g = site.g('overhead');
    string(site, g, R.out(s, side, e, 4.3), R.out(s + 6, side, e, 4.3), 0.25, hi ? 1.0 : 1.5, 0.2, [0xd02a14], true, 1.8, 0, false);
    g.m(M['steel-dark'], 0x2c2a28).cyl(...R.out(s, side, e), 0.035, 4.35, 5);
    site.lamp(R.out(s + 3, side, e - 0.4, 3.4), 0xffd0b8, 4, 6);
  }
  // Kreta Ayer Square: a dense canopy of pastel lanterns.
  for (let i = 0, s = 858; s < 904; i++, s += hi ? 2.2 : 3.6) {
    site.at(s); const g = site.g('overhead');
    const a = R.out(s, 1, 2.5, 6.9), b = R.out(s, -1, 2.5, 6.9);
    string(site, g, a, b, 0.5, hi ? 1.15 : 1.6, 0.27, PASTEL, true, 0.95, i * 3);
    if (i % (hi ? 5 : 3) === 0) {
      for (const p of [a, b]) g.m(M['steel-dark'], 0x3a3a3a).cyl(p[0], p[1] - 7.1, p[2], 0.08, 7.3, 6, 0.06);
      site.lamp(up(lerp(a, b, 0.5), -2.2), 0xffe0c8, 22, 14);
    }
  }
  // Banda Street: strings across the road.
  for (let i = 0, s = 910; s < 968; i++, s += 9) {
    site.at(s); const g = site.g('overhead');
    const a = anchor(site, g, front, s, 1, 7.6, 1.6), b = anchor(site, g, front, s + 3, -1, 7.6, 1.6);
    const at = string(site, g, a, b, 0.9, hi ? 0.75 : 1.0, 0.27, PASTEL, true, 1.0, i);
    site.lamp(up(at(0.5), -2.5), 0xffe0c8, 18, 14);
  }
}

/** Grid of lanterns in front of the Chinatown Complex entrance. */
export function lanternWall(site: Site, f: Xf) {
  site.at(872); const g = site.g('overhead'); g.f = f;
  const st = site.hi ? 0.75 : 1.1;
  for (let i = 0, x = -3.6; x <= 3.6; i++, x += st) {
    g.flat(0x151515).rod([x, 5.6, 2.6], [x, 8.6, 2.6], 0.01, 3);
    for (let j = 0, y = 5.9; y < 8.5; j++, y += st) lamp(g, [x, y, 2.6], 0.24, PASTEL[(i + j * 2) % PASTEL.length], false, 1.0, false, true);
  }
}

/** Open steel crowd barrier on a low kerb, with a sponsor panel every few bays. */
export function crowdBarrier(site: Site, s0: number, s1: number, side: number) {
  const R = site.route;
  for (let c = s0; c < s1; c += 30) {
    site.at(c); const g = site.g('barrier'), e = Math.min(s1, c + 30);
    for (let s = c; s < e - 0.01; s += 1.5) {
      const red = Math.round(s / 1.5) % 2 === 0;
      g.m(M.concrete, red ? 0x9a3a30 : 0xb8b4ac);
      sweep(site, g, s, Math.min(e, s + 1.5), side, [[-0.02, -0.2], [0, 0.16], [0.05, 0.2], [0.4, 0.2], [0.44, -0.2]], 1.5, [0.6, 1, 1, 1, 0.7]);
    }
  }
  const n = Math.round((s1 - s0) / 2.5), L = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * L; site.at(a);
    const g = site.g('barrier'), p = R.out(a, side, 0.22), q = R.out(a + L, side, 0.22), m = lerp(p, q, 0.5), c = R.p(a + L / 2, 0), d = sub(q, p);
    let nx = -d[2], nz = d[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
    g.f = Xf.facing(m, nx, nz);
    const h = len(d) / 2 - 0.03, bay = Math.floor((i + (side > 0 ? 0 : 3)) / 2) % 4;
    g.m(M['steel-dark'], 0x2e4a40);
    g.bx(-h, 0.98, -0.025, h, 1.03, 0.025); g.bx(-h, 0.32, -0.02, h, 0.36, 0.02);
    for (const x of [-h, h - 0.05]) g.bx(x, 0.2, -0.025, x + 0.05, 1.03, 0.025, 12);
    if (bay === 0) {
      g.m(M.fabric, 0x303030).bx(-h + 0.05, 0.4, -0.01, h - 0.05, 0.94, 0.01);
      g.img(site.img('race', [0, 1, 6, 2, 3, 4][(Math.floor(i / 8) + (side > 0 ? 1 : 0)) % 6]), 0.12, S.atlas, 0xc0c0c0).panel(-h + 0.08, 0.42, h - 0.08, 0.92, 0.015);
    } else {
      const st = site.hi ? 0.25 : 0.6;
      for (let x = -h + st; x < h - 0.08; x += st) g.bx(x - 0.012, 0.36, -0.012, x + 0.012, 0.98, 0.012, 12);
    }
    if (i % 3 === 0) g.glow(0xffa040, 3).bx(-h - 0.02, 1.03, -0.03, -h + 0.06, 1.1, 0.03, 8);
  }
}

/** Larger chevron boards, raised over the heads of the crowd. */
export function cornerBoard(site: Site, s: number, side: number, left: boolean) {
  site.at(s); const g = site.g('barrier');
  const p = site.route.out(s, side, 1.0), c = site.route.p(s - 25, 0);
  g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  g.metal(0x777777, 0.5); for (const x of [-1.1, 1.1]) g.rod([x, 0, -0.05], [x, 3.1, -0.05], 0.045, 6);
  g.flat(0x333333).bx(-1.6, 2.05, -0.04, 1.6, 3.1, 0);
  g.board(site.img(left ? 'chevL' : 'chevR', 0), 0.18).panel(-1.56, 2.09, 1.56, 3.06, 0.005);
  for (const x of [-1.4, 1.4]) g.glow(0xffa020, 5).ball(x, 3.2, 0, 0.09, 6);
}

/** Front line of the authored row at 8–30 Smith Street, whose footprint takes in its five-foot way. */
const NORTH = { a: [-975.7, 74.8], b: [-918.7, 107.1], units: [0, 5.56, 11.06, 16.57, 22.08, 27.59, 33.14, 38.65, 44.16, 49.66, 55.22, 60.64, 65.52] };

/** Stand spectators in that five-foot way, between the piers. */
function walkway(site: Site, pr: Probe) {
  const r = site.rng, [ax, az] = NORTH.a, L = Math.hypot(NORTH.b[0] - ax, NORTH.b[1] - az), ux = (NORTH.b[0] - ax) / L, uz = (NORTH.b[1] - az) / L;
  const nx = -uz, nz = ux; // toward the street
  for (let i = 0; i + 1 < NORTH.units.length; i++) for (let u = NORTH.units[i] + 0.95; u < NORTH.units[i + 1] - 0.8; u += (site.hi ? 0.62 : 0.75) * r.r(0.9, 1.2)) {
    for (let row = 0; row < 2; row++) {
      if (row && (i === 2 || i === 11 || !r.p(0.6))) continue;
      const d = 0.45 + row * 0.6 + r.r(0, 0.15), w = u + row * 0.3, x = ax + ux * w - nx * d, z = az + uz * w - nz * d;
      const f = Xf.facing([x, Math.max(4, pr.ground(x, z)) + 0.13, z], nx, nz);
      site.fans.push({ pos: { x, y: f.o[1], z }, heading: f.heading(r.r(0, 0.6) + r.r(-0.25, 0.25)), pose: 'watch' });
    }
  }
}

/** Spectators two and three deep along both sides. Returns points for the lights over them. */
export function crowd(site: Site, pr: Probe, front: (s: number, side: number) => number, s0: number, s1: number, arcade = false, south = false): V[] {
  const R = site.route; site.seed(77); const r = site.rng, lights: V[] = [];
  const gap = site.hi ? 0.62 : 0.78;
  for (const side of [1, -1]) {
    let s = s0 + r.r(0, 1.5);
    while (s < s1) {
      const end = Math.min(s1, s + r.r(10, 24)), deep = r.r(0.7, 1);
      for (; s < end; s += gap * r.r(0.85, 1.25)) {
        if (side > 0 && s > 918) { s = s1; break; }
        if (arcade && side < 0 && s > 706 && s < 773) continue;
        const room = front(s, side);
        if (room < 1.0) continue;
        const rows = room > 4.5 ? 3 : 2;
        for (let row = 0; row < rows; row++) {
          const e = (room < 1.6 ? 0.75 : 0.85) + row * 0.62 + r.r(-0.05, 0.12);
          if (e > room - 0.2 || (row && !r.p(deep - row * 0.2))) continue;
          const f = R.face(s + row * 0.3, side, e), p = f.o;
          if (pr.blocked(p[0], p[2])) continue;
          // Turn a little toward approaching karts.
          const yaw = (side > 0 ? -1 : 1) * r.r(0, 0.6) + r.r(-0.25, 0.25);
          // The south arcade places its own; drawing on keeps the groups further along unchanged.
          if (south && side > 0 && s > 706 && s < 774) continue;
          site.fans.push({ pos: { x: p[0], y: Math.max(p[1], pr.ground(p[0], p[2])) + 0.06, z: p[2] }, heading: f.heading(yaw), pose: 'watch' });
        }
      }
      s += r.r(0.6, 1.8);
    }
    for (let t = s0 + 4 + (side > 0 ? 0 : 6); t < (side > 0 ? Math.min(s1, 918) : s1); t += site.hi ? 12 : 18) lights.push(R.out(t, side, -1.2, 3.6));
  }
  if (arcade) walkway(site, pr);
  return lights;
}
