// Larger event units that stay under a height limit: pit garages with a terrace, double-deck suites and market kiosks.
import { TEAMS } from './atlas';
import { COOL, M, S, WARM, cell, cloth, floor, lface, ltri, mix, paint, part, rail, scaleHex, steel, worklight, type V, type Yard } from './pen';
import { extinguisher, kart, toolChest, tyres, wrapped } from './props';
import { garages, run } from './works';

const FAN = ['cheer', 'watch', 'clap', 'photo', 'lean', 'cheer'];

/** Taut membrane roof on a rectangle, sagging between its corners. */
function membrane(Y: Yard, x0: number, x1: number, z0: number, z1: number, yf: number, yb: number, tone: number, light: number, glow = 0.12) {
  const g = Y.g, w = x1 - x0, d = z1 - z0;
  const at = (u: number, v: number, o = 0): V => [mix(x0, x1, u), mix(yf, yb, v) - 0.22 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) - o, mix(z1, z0, v)];
  cloth(g, tone, glow).grid(5, 4, (u, v) => at(u, v), w, d);
  Y.inside(light, 0.8, () => { cloth(g, tone).grid(3, 3, (u, v) => at(1 - u, v, 0.03), w, d); }, 0.05);
  steel(g, 0x3a3d42);
  g.tube([at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)], 0.05, 4);
}

/** Row of open pit garages under a spectator terrace. Front at z = 0, running back to -d. */
export function pitRow(Y: Yard, w: number, d: number, k: number, roofed: boolean, near = 1) {
  if (Y.finish) return garages(Y, w, d, k, roofed, near);
  const g = Y.g, R = Y.rng, n = Math.max(1, Math.round(w / 6)), bw = w / n, h = w / 2, H = 3.3, T = H + 0.5;
  for (let i = 0; i < n; i++) {
    const t = TEAMS[(k + i) % 6]!, a = -h + i * bw, b = a + bw, c = a + bw / 2;
    // Pier and fascia.
    g.m(M.panel, 0x8a8c8e).bx(a - 0.25, 0, -d, a + 0.25, H, 0, 8 | 4, 0.6);
    if (i === n - 1) g.bx(b - 0.25, 0, -d, b + 0.25, H, 0, 12, 0.6);
    g.img(cell('garage', k + i), 1.5, S.atlas, 0xb8b8b8).panel(a + 0.25, 0, b - 0.25, H, -d + 1.6);
    Y.inside(COOL, 0.8, () => {
      g.flat(0x8e9296); lface(g, [a + 0.26, 0, 0], [a + 0.26, 0, -d], [a + 0.26, H, -d], [a + 0.26, H, 0], [1, 0, 0], 0.6, 1);
      lface(g, [b - 0.26, 0, 0], [b - 0.26, 0, -d], [b - 0.26, H, -d], [b - 0.26, H, 0], [-1, 0, 0], 0.6, 1);
      g.flat(0x8a8c8e).under(a, -d, b, 0, H - 0.01);
      g.flat(t.base).top(a + 0.3, -d, b - 0.3, 0.2, 0.04);
      g.flat(0x9a9c9e).top(a + 0.6, -d + 0.4, b - 0.6, -0.1, 0.05);
      kart(Y, c - 0.5, -2.2, k + i, R.r(-0.4, 0.4));
      toolChest(Y, b - 1.1, -d + 2.2, t.base);
      wrapped(Y, b - 0.8, -1.0, t.base); tyres(Y, a + 0.8, -1.2, 4, 0xc8a030);
    }, 0.3);
    g.glow(COOL, 3.5); for (const q of [-1.3, 1.3]) g.bx(c + q - 0.08, H - 0.08, -d + 0.8, c + q + 0.08, H - 0.02, -0.8, 4);
    // Half-raised roller door and its drum.
    g.m(S.roller, 0x8e9296).panel(a + 0.25, H - 0.45, b - 0.25, H, -0.15);
    g.img(cell('team', k + i), 0.7, S.atlas, 0xc8c8c8).panel(a + 0.3, H - 0.2, b - 0.3, T - 0.02, 0.64);
    Y.lamp(g.f.p(c, 2.4, 0.8), 5, 7);
    Y.person(c + 0.7, 0, -d * 0.4, 'work', -1.7); if (R.p(0.7)) Y.person(c - 1.2, 0, 0.6, R.pick(['talk', 'stand', 'watch']), R.r(-0.8, 0.8));
    extinguisher(Y, a, 0.25);
  }
  g.m(M.concrete, 0x7c7c7a).bx(-h - 0.25, 0, -d - 0.2, h + 0.25, H, -d, 12);
  // Slab.
  g.m(M.panel, 0x55585e).bx(-h - 0.3, H, -d - 0.2, h + 0.3, T, 0.6, 0, 0.7); g.bx(-h - 0.3, H - 0.22, 0.5, h + 0.3, H, 0.62);
  for (const s of [-1, 1]) g.in(g.f.at(s * (h + 0.27), 0, -d / 2, (s * Math.PI) / 2), () => { g.m(M.corrugated, 0x6a6e74).panel(-d / 2, 0, d / 2, H, 0, 0.6, 1); g.img(cell('board', k + (s > 0 ? 1 : 3)), 0.6, S.atlas, 0xc0c0c0).panel(-2.6, 1.0, 2.6, 2.3, 0.03); });
  g.m(S.planks, 0x7a6652); floor(g, -h - 0.3, -d - 0.2, h + 0.3, 0.6, T + 0.01, 2.5);
  steel(g, 0xa8acb0); rail(g, [-h - 0.2, T, 0.5], [h + 0.2, T, 0.5], 1.1, 2); rail(g, [-h - 0.2, T, -d - 0.1], [h + 0.2, T, -d - 0.1], 1.1, 3);
  for (const s of [-1, 1]) rail(g, [s * (h + 0.2), T, 0.5], [s * (h + 0.2), T, -d - 0.1], 1.1, 2.5);
  for (let x = -h + 0.6; x < h - 0.5; x += R.r(0.8, 2.0)) Y.person(x, T, R.r(-1.2, 0.05), R.pick(FAN), R.r(-0.5, 0.5), 'spectator');
  if (roofed) for (let i = 0; i < n; i++) {
    const a = -h + i * bw + 0.1, b = a + bw - 0.2, y = T + 2.7;
    steel(g, 0x3a3d42); for (const x of [a, b]) { g.rod([x, T, -0.2], [x, y, -0.2], 0.06, 5); g.rod([x, T, -d + 0.3], [x, y + 0.5, -d + 0.3], 0.06, 5); }
    membrane(Y, a, b, -d + 0.3, -0.2, y, y + 0.5, i % 2 ? 0xc8c4ba : 0xb8bcc0, WARM, 0.3);
    g.glow(WARM, 3).bx(a + 1, y + 0.1, -d / 2 - 0.05, b - 1, y + 0.16, -d / 2 + 0.05, 4);
    Y.lamp(g.f.p((a + b) / 2, y - 0.6, -1.5), 8, 8, WARM);
  } else for (let i = 0; i <= n; i += 2) {
    const x = -h + i * bw; steel(g).rod([x, T, -d], [x, T + 3.2, -d], 0.06, 5); worklight(Y, x, T + 3.2, -d + 0.1, 0, 0.6, 0.15);
    Y.lamp(g.f.p(x, T + 3, -1.5), 12, 10);
  }
}

/** Recessed glazing onto a lit room, between a sill and mullions. */
function glaze(Y: Yard, x0: number, x1: number, y0: number, y1: number, z: number, room: number) {
  const g = Y.g, R = Y.rng;
  g.m(M.panel, 0x3a3e44).bx(x0, y0, z - 0.25, x1, y0 + 0.4, z, 8, 0.6);
  g.m(S.room, 0xfff0dc, R.r(1.0, 1.5), room + R.r(0.5, 0.95)).panel(x0, y0 + 0.4, x1, y1, z - 0.22);
  g.flat(0x24262a); const n = Math.max(1, Math.round((x1 - x0) / 1.4));
  for (let i = 0; i <= n; i++) { const x = mix(x0, x1, i / n); g.bx(x - 0.04, y0 + 0.4, z - 0.22, x + 0.04, y1, z - 0.12, 12 | 32); }
  g.bx(x0, y1 - 0.5, z - 0.22, x1, y1 - 0.44, z - 0.14, 32);
}

/** Two-storey temporary suite: framed glazing, a balcony and a shallow pitched roof. */
export function suite(Y: Yard, w: number, d: number, k: number, floors = 2) {
  const g = Y.g, R = Y.rng, n = Math.max(1, Math.round(w / 4)), bw = w / n, h = w / 2, F = 3.1, t = TEAMS[k % 6]!;
  for (let f = 0; f < floors; f++) {
    const y = f * F, z = f ? -1.8 : 0;
    for (let i = 0; i < n; i++) {
      const a = -h + i * bw, c = a + bw / 2;
      glaze(Y, a + 0.1, a + bw - 0.1, y, y + F - 0.35, z, [6, 5, 3][(k + i + f) % 3]!);
      g.flat(0x24262a).bx(a - 0.1, y, z - 0.1, a + 0.1, y + F, z + 0.15, 12);
      Y.lamp(g.f.p(c, y + 1.8, z + 1.2), 4, 6, WARM);
    }
    g.flat(0x24262a).bx(h - 0.1, y, z - 0.1, h + 0.1, y + F, z + 0.15, 12);
    for (const s of [-1, 1]) g.in(g.f.at(s * h, 0, (z - d) / 2, (s * Math.PI) / 2), () => glaze(Y, -(d + z) / 2, (d + z) / 2, y, y + F - 0.35, 0, 6));
    if (Y.finish) {
      g.in(g.f.at(0, 0, -d, Math.PI), () => run(g, 'clad', k, -h, h, y, y + F, 0, 1.8, 0.15, 0xc8c8c8, 2));
      g.m(M.panel, 0x8e9092).bx(-h - 0.3, y + F - 0.35, -d - 0.2, h + 0.3, y + F, 0.5, 0, 0.7);
      paint(g, t.base, 0.4).bx(-h - 0.32, y + F - 0.12, -d - 0.22, h + 0.32, y + F - 0.02, 0.52, 12);
      // Fins between bays and a fascia on each end.
      g.flat(0x24262a); for (let i = 0; i <= n; i++) { const x = -h + i * bw; g.bx(x - 0.06, y, z, x + 0.06, y + F - 0.35, z + 0.45, 12 | 32); }
      for (const s of [-1, 1]) g.in(g.f.at(s * (h + 0.31), 0, -d / 2 + 0.15, (s * Math.PI) / 2), () => g.img(cell('team', k), 0.8, S.atlas, 0xc8c8c8).panel(-1.6, y + F - 0.34, 1.6, y + F - 0.01, 0.02));
      if (f === 1) for (let i = 0; i < n; i += 2) g.img(cell('board', k + i), 0.35, S.atlas, 0xc0c0c0).panel(-h + i * bw + 0.4, y + 0.1, -h + i * bw + 3.6, y + 0.9, 0.44);
      steel(g, 0x3a3d42); for (let x = -h; x <= h + 0.01; x += bw) g.bx(x - 0.05, y + F - 0.5, z, x + 0.05, y + F - 0.35, 0.5, 4);
    } else {
    g.m(M.corrugated, 0x4a4e54).back(-h, y, h, y + F, -d);
    g.m(M.panel, 0xb0b2b2).bx(-h - 0.3, y + F - 0.35, -d - 0.2, h + 0.3, y + F, 0.5, 0, 0.7);
    }
    if (f === 0) { g.img(cell('team', k), 1.0, S.atlas, 0xc8c8c8); const m = Math.max(1, Math.round(w / 6)); for (let i = 0; i < m; i++) g.panel(mix(-h, h, i / m) + 0.4, F - 0.34, mix(-h, h, (i + 1) / m) - 0.4, F - 0.01, 0.52); }
    if (f === 1) {
      steel(g, 0xa8acb0); rail(g, [-h, y, 0.4], [h, y, 0.4], 1.05, 2);
      for (let x = -h + 0.6; x < h - 0.5; x += R.r(1, 2.4)) Y.person(x, y, R.r(-0.8, -0.1), R.pick(['watch', 'drink', 'talk', 'cheer', 'photo']), R.r(-0.6, 0.6), 'spectator');
    }
  }
  const top = floors * F, z = floors > 1 ? -1.8 : 0, mid = (z - d) / 2, rise = 0.9;
  for (let i = 0; i < n; i++) {
    const a = -h + i * bw;
    membrane(Y, a - (i ? 0 : 0.4), a + bw + (i === n - 1 ? 0.4 : 0), mid, z + 1.2, top + 0.1, top + rise, 0xc4c2bc, WARM, 0.2);
    cloth(g, 0xb4b2ac, 0.15); lface(g, [a, top + rise, mid], [a + bw, top + rise, mid], [a + bw, top + 0.1, -d - 0.3], [a, top + 0.1, -d - 0.3], [0, 1, -0.3]);
  }
  cloth(g, t.base, 0.1); for (const s of [-1, 1]) ltri(g, [s * (h + 0.4), top, z + 1.2], [s * (h + 0.4), top, -d - 0.3], [s * (h + 0.4), top + rise, mid], [s, 0, 0]);
  if (Y.finish) {
    g.flat(0x2a2c30).bx(-h - 0.4, top - 0.15, z + 1.15, h + 0.4, top + 0.15, z + 1.27, 0);
    g.glow(WARM, 2.5).bx(-h, top - 0.2, z + 1.0, h, top - 0.15, z + 1.08, 4);
  }
  Y.blob(0, -d / 2, w, d, 0.4);
}

/** Festoon of bulbs sagging between two local points. */
export function festoon(Y: Yard, a: V, b: V, sag = 0.5) {
  const g = Y.g, L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(3, Math.round(L / 0.9));
  const at = (u: number): V => [mix(a[0], b[0], u), mix(a[1], b[1], u) - sag * 4 * u * (1 - u), mix(a[2], b[2], u)];
  g.flat(0x151515).tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.012, 3);
  g.glow(0xffc27a, 3.5); for (let i = 1; i < n; i++) { const p = at(i / n); g.box(p[0], p[1] - 0.14, p[2], 0.09, 0.11, 0.09, 0); }
}

/** Market stall with a pitched timber-framed roof, open on three sides. */
export function kiosk(Y: Yard, k: number, w = 4.6, d = 3.6) {
  const g = Y.g, R = Y.rng, h = w / 2, e = 2.6, trim = [0x8a2c20, 0x2f4a3a, 0x1f3558, 0x8a4a5a, 0xa0602a, 0x24607a][k % 6]!;
  g.m(M.timber, 0x6e5440);
  for (const x of [-h, h]) for (const z of [0, -d]) g.bx(x - 0.07, 0, z - 0.07, x + 0.07, e, z + 0.07, 12);
  g.m(S.planks, 0x6a5444).bx(-h, 0, -d - 0.05, h, e, -d + 0.05, 8, 0.6);
  if (Y.finish) {
    // Half-height side screens and a menu board on each end.
    for (const s of [-1, 1]) g.in(g.f.at(s * h, 0, -d / 2, (s * Math.PI) / 2), () => {
      g.img(part(cell('skirt', 2), 0, 0, 1, 0.6), 0.1, S.atlas, 0xc8c8c8).panel(-d / 2, 0, d / 2, 1.1, 0.08, 0.7, 1);
      g.m(S.planks, 0x6a5444).back(-d / 2, 0, d / 2, 1.1, 0.05);
      g.img(cell('fascia', k), 0.7, S.atlas, 0xc8c8c8).panel(-d / 2, e - 0.45, d / 2, e, 0.1);
    });
  }
  g.img(cell('stall', k), 2.0, S.atlas, 0xc0c0c0).panel(-h + 0.1, 0.3, h - 0.1, e - 0.1, -d + 0.07);
  g.m(S.planks, scaleHex(trim, 1.1)).bx(-h, 0, -0.6, h, 1.0, 0, 8, 0.6);
  g.m(M.timber, 0xa08060).bx(-h - 0.1, 1.0, -0.7, h + 0.1, 1.06, 0.15, 0);
  // Mono-pitch roof rising to the front, with rafters.
  const yb = e, yf = e + 0.7;
  g.m(M.corrugated, 0x5a5e62).quad([-h - 0.4, yf, 0.9], [h + 0.4, yf, 0.9], [h + 0.4, yb, -d - 0.3], [-h - 0.4, yb, -d - 0.3]);
  Y.inside(WARM, 0.9, () => {
    g.m(S.planks, 0x9a7a5a).quad([-h - 0.4, yb - 0.03, -d - 0.3], [h + 0.4, yb - 0.03, -d - 0.3], [h + 0.4, yf - 0.03, 0.9], [-h - 0.4, yf - 0.03, 0.9]);
    g.m(M.timber, 0x5a4434); for (let x = -h; x <= h + 0.01; x += w / 5) g.bar([x, yb - 0.1, -d - 0.2], [x, yf - 0.1, 0.85], 0.08, 0.14);
    for (let i = 0; i < 5; i++) g.flat(R.pick([0xc8c0b0, 0xa84a30, 0x5a7a8a, 0xc8a040])).box(R.r(-h + 0.4, h - 0.4), 1.06, -0.3, 0.3, R.r(0.15, 0.35), 0.25);
  }, 0.2);
  g.flat(0x24262a).bx(-h - 0.4, yf - 0.1, 0.85, h + 0.4, yf + 0.55, 0.95);
  g.img(cell('fascia', k), 0.8, S.atlas, 0xc8c8c8).panel(-h - 0.3, yf - 0.05, h + 0.3, yf + 0.5, 0.96);
  g.glow(0xffc880, 3); for (let i = 0; i < 3; i++) g.box(mix(-h, h, (i + 0.5) / 3), e - 0.2, -d / 2, 0.25, 0.2, 0.25, 0);
  Y.lamp(g.f.p(0, 2.3, 0.6), 9, 8, WARM);
  Y.person(R.r(-1, 1), 0, -1.3, 'work', 0, 'hawker');
  for (let i = 0; i < 2; i++) if (R.p(0.8)) Y.person(R.r(-h + 0.6, h - 0.6), 0, R.r(0.7, 1.4), R.pick(['queue', 'talk', 'browse', 'drink']), Math.PI + R.r(-0.5, 0.5), 'spectator');
  Y.blob(0, -d / 2, w, d, 0.4);
}
