// Weathered, modelled event structures: clad pit garages, scaffold undercrofts and open stands.
import { TEAMS } from './atlas';
import { COOL, M, S, WARM, cell, cloth, floor, lface, mix, mixHex, paint, part, rail, sheet, steel, worklight, type G, type V, type Yard } from './pen';
import { drum, extinguisher, flightCase, kart, toolChest, wrapped } from './props';

const FAN = ['cheer', 'watch', 'clap', 'photo', 'lean', 'cheer'];

/** A run of printed cells along local x. */
export function run(g: G, name: string, k: number, x0: number, x1: number, y0: number, y1: number, z: number, aspect: number, em = 0, tone = 0xc8c8c8, vary = 0) {
  const n = Math.max(1, Math.round((x1 - x0) / ((y1 - y0) * aspect)));
  for (let i = 0; i < n; i++) {
    g.img(cell(name, k + (vary ? i % vary : 0)), em, S.atlas, tone);
    sheet(g, mix(x0, x1, i / n), y0, mix(x0, x1, (i + 1) / n), y1, z, 2.5, 0.75, 1);
  }
}

/** Braced scaffold under a deck, seen from local +z, with a dark backing set behind it. */
export function undercroft(Y: Yard, x0: number, x1: number, drop: number, z: number, k: number, skirt = true) {
  const g = Y.g, n = Math.max(1, Math.round((x1 - x0) / 2.6)), w = (x1 - x0) / n, lifts = Math.max(1, Math.round(drop / 2)), L = drop / lifts;
  const top = -0.35, bot = -drop;
  g.flat(0x17181b, 0.9).panel(x0, bot, x1, top, z - 1.6, 0.5, 0.7);
  steel(g, 0x8e9296);
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * w;
    g.bx(x - 0.04, bot, z - 0.12, x + 0.04, top, z - 0.04, 12 | 32);
    if (i < n) for (let l = 0; l < lifts; l++) {
      const a = bot + l * L, b = Math.min(top, a + L);
      g.bx(x, a + 0.2, z - 0.1, x + w, a + 0.26, z - 0.05, 3 | 32);
      if ((i + l) % 2 === 0) g.bar([x, a + 0.2, z - 0.02], [x + w, b - 0.1, z - 0.02], 0.05);
    }
  }
  // Edge beam.
  paint(g, 0x4c5056).bx(x0, top, z - 0.3, x1, -0.01, z + 0.02, 4 | 32, 0.7);
  if (skirt && drop > 1.3) {
    const h = Math.min(1.5, drop - 0.6), m = Math.max(1, Math.round((x1 - x0) / (h * 2)));
    for (let i = 0; i < m; i++) {
      if (i % 3 === 2) continue;
      g.img(cell('skirt', k % 2), 0.12, S.atlas, 0xd8d8d8);
      const a = mix(x0, x1, i / m) + 0.04, b = mix(x0, x1, (i + 1) / m) - 0.04;
      g.grid(4, 1, (u, v) => [mix(a, b, u), mix(top - h, top, v), z + 0.06 + 0.05 * Math.sin(u * Math.PI) * (1 - v * 0.5)]);
    }
  }
}

/** Louvred vent in a frame. */
function vent(g: G, x: number, y: number, w: number, h: number, z: number) {
  g.flat(0x3a3d42, 0.5).bx(x - w / 2 - 0.06, y - 0.06, z, x + w / 2 + 0.06, y + h + 0.06, z + 0.08, 32);
  g.m(M.louvre, 0x8a8e92).panel(x - w / 2, y, x + w / 2, y + h, z + 0.09);
}

/** Air-conditioning condenser on brackets. */
function condenser(g: G, x: number, y: number, z: number) {
  g.m(M.panel, 0xb4b4ae).bx(x - 0.45, y, z + 0.08, x + 0.45, y + 0.62, z + 0.45, 32, 0.7);
  g.flat(0x1c1d20).disc(x - 0.1, y + 0.31, z + 0.46, 0.24, 10);
  g.flat(0x6a6c6e).disc(x - 0.1, y + 0.31, z + 0.47, 0.07, 6);
  steel(g, 0x6a6e72); g.rod([x + 0.45, y + 0.2, z + 0.2], [x + 0.8, y + 0.2, z + 0.1], 0.03, 3); g.rod([x + 0.8, y + 0.2, z + 0.1], [x + 0.8, y + 1.3, z + 0.1], 0.03, 3);
}

/** Steel personnel door with a canopy and lamp. */
function door(Y: Yard, x: number, z: number, hex: number) {
  const g = Y.g;
  g.flat(0x2a2c30).bx(x - 0.58, 0, z, x + 0.58, 2.2, z + 0.1, 8 | 32);
  paint(g, hex, 0.45).panel(x - 0.48, 0.02, x + 0.48, 2.1, z + 0.11, 0.7, 1);
  g.img(cell('window', 1), 0.8, S.atlas, 0xa0a0a0).panel(x - 0.2, 1.3, x + 0.2, 1.8, z + 0.12);
  steel(g, 0xb0b4b8).bx(x + 0.3, 1.0, z + 0.11, x + 0.36, 1.15, z + 0.17, 32);
  g.flat(0x3a3d42).bx(x - 0.75, 2.35, z, x + 0.75, 2.43, z + 0.6, 32);
  g.glow(COOL, 3).bx(x - 0.2, 2.3, z + 0.2, x + 0.2, 2.35, z + 0.35, 4);
  Y.lamp(g.f.p(x, 2.0, z + 0.9), 4, 5);
}

/** Outer wall of a garage: clad bays between steel posts, with plant fixed to it. */
function outerWall(Y: Yard, w: number, H: number, k: number, stair: boolean) {
  const g = Y.g, R = Y.rng, h = w / 2, n = Math.max(1, Math.round(w / 6)), bw = w / n;
  for (let i = 0; i < n; i++) {
    const a = -h + i * bw, b = a + bw, t = TEAMS[(k + i) % 6]!;
    g.img(cell('clad', k + i), 0.25, S.atlas, 0xb8b8b8); sheet(g, a, 0, b, H, 0, 2, 0.7, 1);
    // Ribs that catch the light at grazing angles.
    g.flat(mixHex(t.base, 0x808080, 0.25), 0.5);
    for (let x = a + 0.6; x < b - 0.3; x += 1.2) g.bx(x - 0.03, 0.45, 0, x + 0.03, H - 0.1, 0.05, 12 | 32);
    g.m(M.concrete, 0x6e6e6c).bx(a, 0, 0, b, 0.4, 0.08, 8 | 32, 0.6);
    if (stair && i === 0) {
      // Flight up to the terrace.
      const steps = 12, len = Math.min(bw - 0.6, 4.6), s0 = a + 0.3;
      steel(g, 0x9a9ea2);
      for (let q = 0; q < steps; q++) { const x = s0 + (q * len) / steps, y = ((q + 1) * (H + 0.5)) / steps; g.bx(x, y - 0.05, 0.15, x + len / steps + 0.04, y, 1.15, 0); }
      paint(g, 0x3c4046);
      for (const z of [0.15, 1.15]) g.bar([s0, 0.05, z], [s0 + len, H + 0.4, z], 0.06, 0.25);
      steel(g, 0xb0b4b8);
      g.rod([s0, 1.1, 1.15], [s0 + len, H + 1.5, 1.15], 0.03, 4); g.rod([s0, 0.6, 1.15], [s0 + len, H + 1.0, 1.15], 0.02, 3);
      for (let q = 0; q <= 3; q++) { const x = s0 + (q * len) / 3, y = (q * (H + 0.4)) / 3; g.rod([x, y, 1.15], [x, y + 1.1, 1.15], 0.025, 3); }
      flightCase(Y, s0 + len - 0.8, 0, 0.65, 1.1, 0.8, 0.7, k);
    } else {
      door(Y, a + bw * 0.62, 0.05, mixHex(t.base, 0x606060, 0.5));
      condenser(g, a + 1.0, 0.5, 0.08);
      if (R.p(0.6)) vent(g, a + 2.3, 0.6, 0.8, 0.6, 0.05); else drum(Y, a + 2.3, 0.5, t.base);
    }
    Y.lamp(g.f.p((a + b) / 2, H + 0.5, 2.5), 8, 8);
  }
  paint(g, 0x34373c, 0.45);
  for (let i = 0; i <= n; i++) { const x = -h + i * bw; g.bx(x - 0.12, 0, -0.05, x + 0.12, H, 0.14, 12 | 32, 0.6); }
}

/** Inner side wall of a garage bay, facing local +z. */
function innerWall(Y: Yard, d: number, H: number, k: number, kind: number) {
  const g = Y.g, t = TEAMS[k % 6]!, h = d / 2;
  g.img(part(cell('clad', k), 0, 0.14, 1, 1), 0.3, S.atlas, 0xb4b4b4).panel(-h, 0, h, H, 0, 0.7, 1);
  // Skirting and a dado rail.
  g.flat(0x2c2e32).bx(-h, 0, 0, h, 0.25, 0.05, 8 | 32);
  steel(g, 0xa8acb0).bx(-h, 1.15, 0, h, 1.2, 0.06, 32);
  if (kind % 3 === 0) {
    // Tyre rack.
    steel(g, 0x6a6e74);
    for (const y of [0.1, 0.85, 1.6]) g.bx(-h + 0.3, y, 0.05, -h + 2.3, y + 0.05, 0.6, 32);
    for (const x of [-h + 0.3, -h + 2.3]) g.bx(x - 0.03, 0, 0.55, x + 0.03, 2.3, 0.61, 12);
    g.m(S.rubber, 0x262628);
    for (const y of [0.15, 0.9, 1.65]) for (let i = 0; i < 5; i++) g.in(g.f.roll(-h + 0.55 + i * 0.38, y + 0.32, 0.33, Math.PI / 2), () => g.lathe(0, -0.16, 0, [[0.3, 0], [0.32, 0.16], [0.3, 0.32]], 8));
    toolChest(Y, h - 1.0, 0.4, t.base);
  } else if (kind % 3 === 1) {
    // Bank of timing screens over a bench.
    g.flat(0x18191c).bx(-1.3, 1.45, 0, 1.3, 2.35, 0.12, 32);
    for (let i = 0; i < 3; i++) g.img(cell('screen', k + i), 1.3, S.screen, 0xc0c0c0).panel(-1.22 + i * 0.83, 1.6, -0.46 + i * 0.83, 2.2, 0.13);
    toolChest(Y, -0.65, 0.4, 0x3a3e44); toolChest(Y, 0.65, 0.4, t.base);
  } else {
    // Wall cabinets and hanging suits.
    paint(g, mixHex(t.base, 0x909090, 0.3), 0.4);
    for (let i = 0; i < 4; i++) g.bx(-h + 0.3 + i * 0.9, 1.9, 0, -h + 1.15 + i * 0.9, 2.6, 0.4, 32, 0.7);
    for (let i = 0; i < 3; i++) { cloth(g, i % 2 ? t.trim : t.base).box(-h + 0.7 + i * 0.6, 0.5, 0.15, 0.42, 1.2, 0.14, 8); }
    wrapped(Y, h - 0.7, 0.5, t.base, 3);
  }
}

/** Membrane roof with seams and a lit underside. */
function canopy(Y: Yard, x0: number, x1: number, z0: number, z1: number, yf: number, yb: number, tone: number) {
  const g = Y.g, w = x1 - x0, d = z1 - z0;
  const at = (u: number, v: number, o = 0): V => [mix(x0, x1, u), mix(yf, yb, v) - 0.25 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) - o, mix(z1, z0, v)];
  cloth(g, tone, 0.3).grid(4, 3, (u, v) => at(u, v), w, d);
  Y.inside(WARM, 1.1, () => { cloth(g, tone).grid(3, 3, (u, v) => at(1 - u, v, 0.03), w, d); }, 0.05);
  steel(g, 0x3a3d42);
  g.tube([at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)], 0.06, 4);
  g.bar(at(0, 0, 0.12), at(0, 1, 0.12), 0.08, 0.2); g.bar(at(0.5, 0, 0.1), at(0.5, 1, 0.1), 0.06, 0.14);
}

/** Row of clad pit garages under a spectator terrace. Front at z = 0, running back to -d. */
export function garages(Y: Yard, w: number, d: number, k: number, roofed: boolean, near = 1) {
  const g = Y.g, R = Y.rng, n = Math.max(1, Math.round(w / 6)), bw = w / n, h = w / 2, H = 3.3, T = H + 0.5, D = d - 1.2;
  for (let i = 0; i < n; i++) {
    const t = TEAMS[(k + i) % 6]!, a = -h + i * bw, b = a + bw, c = a + bw / 2;
    // Pier clad in team colour, with a hazard foot.
    paint(g, mixHex(t.base, 0x707070, 0.3), 0.45).bx(a - 0.22, 0, -0.4, a + 0.22, H, 0.05, 12, 0.6);
    g.m(S.hazard, 0xb89a40).panel(a - 0.22, 0, a + 0.22, 0.8, 0.06);
    g.img(cell('post', k + i), 0.3, S.atlas, 0xc0c0c0).panel(a - 0.18, 1.6, a + 0.18, 1.96, 0.06);
    if (i === n - 1) paint(g, mixHex(t.base, 0x707070, 0.3), 0.45).bx(b - 0.22, 0, -0.4, b + 0.22, H, 0.05, 12, 0.6);
    g.img(cell('garage', k + i), 1.7, S.atlas, 0xc0c0c0).panel(a + 0.2, 0, b - 0.2, H, -D);
    Y.inside(COOL, 1.1, () => {
      g.in(g.f.at(a + 0.2, 0, -D / 2, Math.PI / 2), () => innerWall(Y, D, H, k + i, k + i));
      g.in(g.f.at(b - 0.2, 0, -D / 2, -Math.PI / 2), () => innerWall(Y, D, H, k + i, k + i + 1));
      g.flat(0x8a8c8e).under(a, -D, b, 0, H - 0.01);
      steel(g, 0x5a5e64); for (let z = -0.8; z > -D; z -= 1.3) g.bx(a + 0.2, H - 0.2, z - 0.05, b - 0.2, H, z + 0.05, 4 | 3);
      g.flat(t.base).top(a + 0.2, -D, b - 0.2, 0.3, 0.04);
      g.m(S.floor, 0x9a9c9e).top(a + 0.5, -D + 0.3, b - 0.5, 0, 0.05);
      // Overhead gantry and cabinets standing off the back wall.
      steel(g, 0x8a8e92).bx(a + 0.4, H - 0.6, -2.2, b - 0.4, H - 0.45, -2.05, 0);
      for (const x of [c - 1, c + 1]) g.rod([x, H - 0.6, -2.1], [x, 1.9, -2.1], 0.015, 3);
      paint(g, 0x3a3e44).bx(a + 0.5, 0, -D, a + 2.2, 0.95, -D + 0.5, 8 | 32, 0.7);
      kart(Y, c, -2.3, k + i, R.r(-0.4, 0.4));
    }, 0.3);
    g.glow(COOL, 3.5); for (const q of [-1.3, 1.3]) g.bx(c + q - 0.08, H - 0.26, -D + 0.5, c + q + 0.08, H - 0.2, -0.6, 4);
    g.m(S.roller, 0x8e9296).panel(a + 0.22, H - 0.4, b - 0.22, H, -0.2);
    g.img(cell('team', k + i), 0.7, S.atlas, 0xc8c8c8).panel(a + 0.3, H - 0.2, b - 0.3, T - 0.02, 0.64);
    Y.lamp(g.f.p(c, 2.4, 0.8), 6, 7);
    Y.person(c + 0.9, 0, -1.6, 'work', -1.7); if (R.p(0.6)) Y.person(c - 1.2, 0, 0.7, R.pick(['talk', 'stand', 'watch']), R.r(-0.8, 0.8));
    extinguisher(Y, a, 0.3);
  }
  // Outer walls.
  for (const s of [-1, 1]) g.in(g.f.at(s * (h + 0.22), 0, -d / 2, (s * Math.PI) / 2), () => outerWall(Y, d, H, k + (s > 0 ? 0 : n - 1), s === near));
  g.in(g.f.at(0, 0, -d, Math.PI), () => outerWall(Y, w + 0.44, H, k, false));
  // Slab.
  g.m(M.panel, 0x4a4d52).bx(-h - 0.35, H, -d - 0.2, h + 0.35, T, 0.6, 0, 0.7); g.bx(-h - 0.35, H - 0.22, 0.5, h + 0.35, H, 0.62);
  for (const s of [-1, 1]) g.in(g.f.at(s * (h + 0.36), 0, -d / 2 + 0.2, (s * Math.PI) / 2), () => g.img(cell('team', k), 0.6, S.atlas, 0xc8c8c8).panel(-2.6, H + 0.02, 2.6, T - 0.02, 0.01));
  g.m(S.planks, 0x7a6652); floor(g, -h - 0.3, -d - 0.2, h + 0.3, 0.6, T + 0.01, 3);
  steel(g, 0xa8acb0); rail(g, [-h - 0.2, T, 0.5], [h + 0.2, T, 0.5], 1.1, 2); rail(g, [-h - 0.2, T, -d - 0.1], [h + 0.2, T, -d - 0.1], 1.1, 3);
  for (const s of [-1, 1]) rail(g, [s * (h + 0.2), T, 0.5], [s * (h + 0.2), T, -d - 0.1], 1.1, 2.5);
  // Printed infill on the front rail.
  for (let i = 0; i < n; i++) if ((i + k) % 2 === 0) g.img(cell('board', k + i), 0.35, S.atlas, 0xc0c0c0).panel(-h + i * bw + 1.2, T + 0.1, -h + i * bw + 4.4, T + 0.9, 0.54);
  for (let x = -h + 0.6; x < h - 0.5; x += R.r(0.8, 1.8)) Y.person(x, T, R.r(-1.2, 0.05), R.pick(FAN), R.r(-0.5, 0.5), 'spectator');
  // A clad back to the terrace, so it reads as a room.
  for (let i = 0; i < n; i++) {
    const a = -h + i * bw;
    if (roofed) {
      g.img(part(cell('clad', k + i), 0, 0.3, 1, 1), 0.5, S.atlas, 0xc0c0c0).panel(a, T, a + bw, T + 2.4, -d + 0.1, 0.7, 1);
      g.img(part(cell('clad', k + i), 0, 0.3, 1, 1), 0.15, S.atlas, 0xc0c0c0).back(a, T, a + bw, T + 2.4, -d);
    }
  }
  if (roofed) for (let i = 0; i < n; i++) {
    const a = -h + i * bw + 0.1, b = a + bw - 0.2, y = T + 2.7;
    steel(g, 0x3a3d42); for (const x of [a, b]) { g.bar([x, T, -0.2], [x, y, -0.2], 0.12); g.bar([x, T, -d + 0.3], [x, y + 0.5, -d + 0.3], 0.12); g.bar([x, y - 0.8, -0.2], [x, y + 0.05, -1.1], 0.06); }
    canopy(Y, a, b, -d + 0.3, -0.2, y, y + 0.5, i % 2 ? 0xc8c4ba : 0xb8bcc0);
    g.glow(WARM, 3).bx(a + 1, y - 0.05, -d / 2 - 0.05, b - 1, y + 0.01, -d / 2 + 0.05, 4);
    Y.lamp(g.f.p((a + b) / 2, y - 0.6, -1.5), 10, 9, WARM);
  } else for (let i = 0; i <= n; i += 2) {
    const x = -h + i * bw; steel(g).rod([x, T, -d], [x, T + 3.2, -d], 0.06, 5); worklight(Y, x, T + 3.2, -d + 0.1, 0, 0.6, 0.15);
    Y.lamp(g.f.p(x, T + 3, -1.5), 12, 10);
  }
}

/** Open scaffold stand with raked seating. Front at z = 0. */
export function bleacher(Y: Yard, w: number, rows: number, k: number) {
  const g = Y.g, R = Y.rng, h = w / 2, y0 = 1.3, rise = 0.42, tread = 0.85, d = rows * tread + 0.6;
  const seat = [[0x2a4a8a, 0xc8a030], [0x2a4a8a, 0x2f7a4a], [0x8a2c28, 0xb8b8b4]][k % 3]!;
  run(g, 'skirt', k % 2, -h, h, 0.1, y0, 0.05, 2, 0.15, 0xd8d8d8);
  const blocks = Math.max(1, Math.round(w / 6)), bench = Y.tier(false);
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rise, z = -r * tread - 0.3;
    steel(g, 0x8a8e92).bx(-h, y - 0.06, z - tread, h, y, z + (r ? 0 : 0.3), 8, 0.7);
    g.flat(0x3a3c40).panel(-h, y - rise, h, y - 0.06, z, 0.6, 0.9);
    for (let b = 0; b < blocks; b++) {
      const a = mix(-h, h, b / blocks) + 0.5, e = mix(-h, h, (b + 1) / blocks) - 0.5;
      g.gloss(seat[(b + (r >> 2)) % 2]!).bx(a, y + 0.4, z - 0.75, e, y + 0.46, z - 0.4, 8);
      g.bx(a, y + 0.46, z - 0.78, e, y + 0.8, z - 0.73, 8);
      bench(a, e, y, z - 0.55);
    }
    for (let x = -h + 0.8; x < h - 0.6; x += R.r(1.0, 2.0)) if (r % 2 === 0 || R.p(0.4)) Y.person(x, y, z - 0.55, R.pick(['sit', 'sitCheer', 'sit', 'sitCheer']), R.r(-0.3, 0.3), 'spectator', 0.45);
  }
  const top = y0 + (rows - 1) * rise;
  steel(g, 0xa8acb0); rail(g, [-h, y0, 0], [h, y0, 0], 1.0, 2.5); rail(g, [-h, top, -d], [h, top, -d], 1.2, 2.5);
  for (const s of [-1, 1]) {
    steel(g, 0xa8acb0).rod([s * h, y0 + 1, 0], [s * h, top + 1, -d], 0.03, 4);
    g.in(g.f.at(s * h, 0, -d / 2, (s * Math.PI) / 2), () => {
      // Braced side frame.
      steel(g, 0x8e9296);
      const m = Math.max(2, Math.round(d / 2));
      for (let i = 0; i <= m; i++) {
        const x = mix(-d / 2, d / 2, i / m), u = s > 0 ? 1 - i / m : i / m, yy = mix(y0, top, u);
        g.bx(x - 0.04, 0, -0.04, x + 0.04, yy + 1, 0.04, 12);
        if (i < m) g.bar([x, 0.2, 0], [x + d / m, yy, 0], 0.05);
      }
      g.bx(-d / 2, 1.0, -0.03, d / 2, 1.06, 0.03);
      g.img(cell('skirt', k % 2), 0.12, S.atlas, 0xd0d0d0).panel(-d / 2, 0.1, d / 2, 1.2, 0.06);
    });
  }
  g.in(g.f.at(0, 0, -d, Math.PI), () => run(g, 'skirt', k % 2, -h, h, 0.1, top, 0.05, 2, 0.1));
  g.img(cell('board', k), 0.4, S.atlas, 0xc0c0c0);
  const m = Math.max(1, Math.round(w / 5));
  for (let i = 0; i < m; i++) g.panel(mix(-h, h, i / m) + 0.1, top + 0.1, mix(-h, h, (i + 1) / m) - 0.1, top + 1.2, -d + 0.05);
  for (let x = -h + 4; x < h; x += 8) Y.lamp(g.f.p(x, top + 3, 1), 14, 12);
}

/** Banner mast on a concrete foot. */
export function mast(Y: Yard, x: number, z: number, k: number, yaw = 0, h = 6) {
  const g = Y.g;
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.m(M.concrete, 0x8a8884).box(0, 0, 0, 0.9, 0.6, 0.9, 8, 0.7);
    steel(g, 0x8a8e92).rod([0, 0.6, 0], [0, h, 0], 0.06, 5);
    for (const y of [h - 3.7, h - 0.1]) g.rod([0, y, 0], [1.3, y, 0], 0.025, 3);
    g.img(cell('banner', k), 0.35, S.atlas, 0xc8c8c8).grid(2, 4, (u, v) => [0.1 + u * 1.2, mix(h - 3.7, h - 0.1, v), 0.06 * Math.sin(u * 3.1) * Math.sin(v * 3.1)], 1, 1, true);
  });
}

/** Glazed hospitality floor on a raised frame, to stand behind seating or over a hoarding. Front at z = 0. */
export function clubhouse(Y: Yard, w: number, d: number, k: number, base: number, floors = 1) {
  const g = Y.g, R = Y.rng, h = w / 2, F = 3.3, n = Math.max(1, Math.round(w / 4)), bw = w / n;
  const accent = [0x8a2a24, 0x24467a, 0x2a5a44][k % 3]!;
  // Frame and clad core below.
  paint(g, 0x3a3e44, 0.45);
  for (let i = 0; i <= n; i++) for (const z of [-0.2, -d + 0.2]) { const x = mix(-h, h, i / n); g.bx(x - 0.14, 0, z - 0.14, x + 0.14, base, z + 0.14, 12, 0.6); }
  if (base > 0.5) {
    run(g, 'skirt', k % 2, -h, h, Math.max(0.1, base - 2.2), base - 0.3, -1.2, 2, 0.2, 0xd8d8d8);
    g.flat(0x1c1d20).bx(-h, 0, -d + 0.3, h, base - 0.3, -1.25, 12);
  }
  for (let f = 0; f < floors; f++) {
    const y = base + f * F, z = f ? -1.6 : -1.2;
    g.m(M.panel, 0x9a9c9c).bx(-h - 0.3, y - 0.4, -d - 0.2, h + 0.3, y, 0.3, 0, 0.7);
    paint(g, accent, 0.4).bx(-h - 0.32, y - 0.62, 0.2, h + 0.32, y + 0.02, 0.34, 32);
    run(g, 'board', k + f * 2, -h, h, y - 0.58, y - 0.02, 0.35, 5, 0.6, 0xc8c8c8, 3);
    for (let i = 0; i < n; i++) {
      const a = -h + i * bw;
      g.m(S.room, 0xfff0dc, R.r(1.2, 1.7), [6, 5, 3][(k + i + f) % 3]! + R.r(0.5, 0.95)).panel(a + 0.1, y + 0.1, a + bw - 0.1, y + F - 0.4, z - 0.2);
      g.flat(0x24262a);
      g.bx(a - 0.1, y, z - 0.2, a + 0.1, y + F - 0.4, z + 0.35, 12);
      for (const q of [1, 2]) { const x = a + (bw * q) / 3; g.bx(x - 0.04, y, z - 0.2, x + 0.04, y + F - 0.4, z - 0.1, 12 | 32); }
      Y.lamp(g.f.p(a + bw / 2, y + 2, 0.8), 6, 8, WARM);
    }
    g.flat(0x24262a).bx(h - 0.1, y, z - 0.2, h + 0.1, y + F - 0.4, z + 0.35, 12);
    for (const s of [-1, 1]) g.in(g.f.at(s * h, 0, (z - d) / 2, (s * Math.PI) / 2), () => {
      const e = (d + z) / 2;
      g.m(S.room, 0xfff0dc, 1.3, 6.7).panel(-e + 0.2, y + 0.1, e - 0.2, y + F - 0.4, -0.1);
      g.flat(0x24262a); for (let x = -e; x <= e + 0.01; x += e / 1.5) g.bx(x - 0.06, y, -0.1, x + 0.06, y + F - 0.4, 0.15, 12);
    });
    g.in(g.f.at(0, 0, -d, Math.PI), () => run(g, 'clad', k, -h, h, y, y + F - 0.4, 0, 1.8, 0.15, 0xc8c8c8, 2));
    steel(g, 0xb0b4b8); rail(g, [-h, y, 0.2], [h, y, 0.2], 1.05, 2.5);
    for (let x = -h + 0.6; x < h - 0.5; x += R.r(1, 2.2)) Y.person(x, y, R.r(z + 0.4, -0.2), R.pick(['watch', 'drink', 'talk', 'cheer', 'photo']), R.r(-0.6, 0.6), 'spectator');
  }
  // Cantilevered roof rising toward the track, with lamps along its edge.
  const top = base + floors * F, rise = 1.1;
  g.m(M.panel, 0xa8aaaa).quad([-h - 0.6, top + rise, 1.4], [h + 0.6, top + rise, 1.4], [h + 0.6, top + 0.2, -d - 0.4], [-h - 0.6, top + 0.2, -d - 0.4]);
  Y.inside(WARM, 1.0, () => { g.m(S.planks, 0xa08a70).quad([-h - 0.6, top - 0.1, -d - 0.4], [h + 0.6, top - 0.1, -d - 0.4], [h + 0.6, top + rise - 0.3, 1.4], [-h - 0.6, top + rise - 0.3, 1.4]); }, 0.1);
  paint(g, accent, 0.4).bx(-h - 0.6, top + rise - 0.35, 1.35, h + 0.6, top + rise + 0.25, 1.5, 0);
  run(g, 'team', k, -h, h, top + rise - 0.3, top + rise + 0.2, 1.51, 9, 0.9, 0xc8c8c8, 2);
  for (const s of [-1, 1]) { const x = s * (h + 0.6); lface(g, [x, top + rise - 0.3, 1.4], [x, top - 0.1, -d - 0.4], [x, top + 0.2, -d - 0.4], [x, top + rise, 1.4], [s, 0, 0]); }
  g.flat(0x2a2c30).panel(-h, top - 0.4, h, top + 0.5, floors > 1 ? -1.8 : -1.4);
  steel(g, 0x3a3d42);
  for (let i = 0; i <= n; i++) { const x = mix(-h, h, i / n); g.bar([x, top - 0.2, -d], [x, top + rise - 0.4, 1.3], 0.1, 0.2); g.bar([x, base, 0.1], [x, top + rise - 0.55, 0.1], 0.14); }
  g.glow(COOL, 3.5); for (let i = 0; i < n; i++) { const x = mix(-h, h, (i + 0.5) / n); g.bx(x - 0.6, top + rise - 0.42, 1.0, x + 0.6, top + rise - 0.36, 1.2, 4); }
  Y.lamp(g.f.p(0, top, 3), 16, 14, WARM);
}

/** One segment of a grandstand that follows a bend: raked seating under a glazed floor or a canopy. */
export function bowl(Y: Yard, w: number, i: number, drop: number, glazed: boolean, end: number) {
  const g = Y.g, R = Y.rng, h = w / 2, rows = 8, y0 = 1.6, rise = 0.48, tread = 0.85, d = rows * tread + 0.5, top = y0 + rows * rise;
  const accent = glazed ? 0x8a2a24 : 0x24467a, bench = Y.tier(!glazed);
  // Front wall down to the ground.
  g.flat(0x24262a, 0.8).panel(-h - 0.1, -drop, h + 0.1, y0, 0, 0.5, 0.9);
  run(g, 'board', i, -h, h, 0.25, y0 - 0.1, 0.03, 4, 0.45, 0xc0c0c0, 2);
  run(g, 'skirt', glazed ? 1 : 0, -h, h, -2.6, 0.1, 0.03, 2, 0.15, 0xd0d0d0);
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rise, z = -r * tread - 0.4, e = h + 0.12 * (r + 1);
    g.flat(0x7c8084, 0.6).top(-e, z - tread, e, z + (r ? 0 : 0.4), y, 0.9);
    g.flat(0x3c3e42).panel(-e, y, e, y + rise, z - tread, 0.6, 1);
    const col = glazed ? ((i + (r >> 2)) % 3 === 0 ? 0x2a4a8a : 0xc8a030) : ((i + (r >> 1)) % 3 === 0 ? 0xc8a030 : 0x2a4a8a);
    g.m(S.gloss, col, 0.12);
    g.top(-h + 0.6, z - 0.72, h - 0.6, z - 0.38, y + 0.45); g.panel(-h + 0.6, y + 0.45, h - 0.6, y + 0.82, z - 0.72);
    bench(-h + 0.6, h - 0.6, y, z - 0.55);
    for (let x = -h + 0.9; x < h - 0.7; x += R.r(0.7, 1.3)) Y.person(x, y, z - 0.55, R.pick(['sit', 'sitCheer', 'sit', 'sitCheer']), R.r(-0.3, 0.3), 'spectator', 0.45);
  }
  // Aisle rail.
  steel(g, 0xb0b4b8).rod([-h, y0 + 1, -0.3], [-h, top + 0.6, -d], 0.03, 3);
  rail(g, [-h, y0, 0], [h, y0, 0], 1.0, 3);
  const back = -d - 5;
  if (glazed) { const k = Y.density; Y.density = 0.6; g.in(g.f.at(0, 0, -d - 0.6), () => clubhouse(Y, w + 1.6, 4.6, 0, top + 0.6)); Y.density = k; }
  else {
    const y = top + 4.2, e = h + 1.2;
    g.flat(0x2a2c30).panel(-e, top - 0.5, e, top + 1.4, -d - 0.3);
    run(g, 'board', i + 3, -e, e, top, top + 1.3, -d - 0.25, 4, 0.5, 0xc0c0c0, 2);
    g.flat(0x24262a).back(-e, -drop, e, top + 1.4, -d - 0.4);
    paint(g, 0x8a8e94, 0.45);
    g.bar([-h, -drop, -d - 0.6], [-h, y + 3, -d - 0.6], 0.3); g.bar([-h, y - 0.6, -d - 0.6], [-h, y + 0.4, 0.8], 0.2, 0.4); g.rod([-h, y + 3, -d - 0.6], [-h, y + 0.5, 0], 0.04, 3);
    g.m(M.panel, 0xa8aaaa).quad([-h - 0.2, y + 0.7, 1], [h + 0.2, y + 0.7, 1], [e, y - 0.3, -d - 1], [-e, y - 0.3, -d - 1]);
    Y.inside(COOL, 0.45, () => {
      g.m(M.corrugated, 0x8a8e92).quad([-e, y - 0.5, -d - 1], [e, y - 0.5, -d - 1], [h + 0.2, y + 0.5, 1], [-h - 0.2, y + 0.5, 1]);
      // Purlins and a braced truss under each rafter.
      steel(g, 0x6a6e74);
      for (let q = 1; q < 6; q++) { const t = q / 6, z = mix(-d - 1, 1, t), yy = mix(y - 0.5, y + 0.5, t) - 0.1, x = mix(e, h + 0.2, t); g.bx(-x, yy - 0.08, z - 0.05, x, yy + 0.08, z + 0.05, 4 | 3); }
      for (const x of [-h, 0]) {
        g.bar([x, y - 1.6, -d - 0.6], [x, y + 0.1, 0.6], 0.12); g.bar([x, y - 0.6, -d - 0.6], [x, y + 0.4, 0.8], 0.12);
        for (let q = 0; q < 6; q++) { const t0 = q / 6, t1 = (q + 1) / 6, z0 = mix(-d - 0.6, 0.6, t0), z1 = mix(-d - 0.6, 0.6, t1); g.bar([x, mix(y - 1.6, y + 0.1, t0), z0], [x, mix(y - 0.6, y + 0.4, t1), z1], 0.07); }
      }
    }, 0.3);
    paint(g, accent, 0.4).bx(-h - 0.2, y + 0.3, 0.95, h + 0.2, y + 1.1, 1.1, 0);
    run(g, 'team', i, -h, h, y + 0.38, y + 1.02, 1.11, 9, 0.9, 0xc8c8c8, 2);
    g.glow(COOL, 3.5); for (const x of [-h / 2, h / 2]) g.bx(x - 0.8, y - 0.5, -d / 2, x + 0.8, y - 0.42, -d / 2 + 0.3, 4);
  }
  if (end) g.in(g.f.at(end * h, 0, 0, (end * Math.PI) / 2), () => {
    const a = end > 0 ? 0 : -d, b = end > 0 ? d : 0, hi = end > 0 ? b : a;
    g.flat(0x2a2c30).panel(a, -drop, b, y0, 0, 0.5, 0.9);
    g.tri([a, y0, 0], [b, y0, 0], [hi, top, 0]);
    run(g, 'clad', glazed ? 1 : 0, a, b, -1.5, y0, 0.03, 1.8, 0.3);
  });
  if (glazed) g.flat(0x24262a).back(-h - 1, -drop, h + 1, 0, back);
  for (const x of [-h / 2, h / 2]) Y.lamp(g.f.p(x, top + 3, 1.5), 22, 14);
}
