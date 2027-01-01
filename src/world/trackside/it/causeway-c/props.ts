// The kit of a race weekend: transporters, team tents, stalls, tyres, cases, marshal cabins and sign towers.
// Each model stands on y = 0 of the current frame with its front toward +z.
import { TEAMS } from './atlas';
import { COOL, M, S, WARM, body, cell, cloth, floor, lface, mix, paint, rail, scaleHex, sheet, steel, type V, type Yard } from './pen';

const RUBBER = 0x232325, CANVAS = 0xcfcfcb;

// ------------------------------------------------------------ small kit

/** A stack of racing tyres lying flat. */
export function tyres(Y: Yard, x: number, z: number, n = 4, band = 0, y = 0, r = 0.33) {
  const g = Y.g, R = Y.rng, h = r * 0.95, seg = Y.hi ? 14 : 10;
  let top = y;
  for (let i = 0; i < n; i++) {
    const ox = x + R.r(-0.03, 0.03), oz = z + R.r(-0.03, 0.03);
    g.m(S.rubber, scaleHex(RUBBER, R.r(0.95, 1.12)));
    const prof: [number, number][] = i === n - 1 ? [[r * 0.9, 0], [r, h * 0.25], [r, h * 0.75], [r * 0.9, h], [r * 0.6, h], [r * 0.56, h * 0.5]] : [[r * 0.9, 0], [r, h * 0.3], [r, h * 0.7], [r * 0.9, h]];
    g.lathe(ox, top, oz, prof, seg, { ao: (t) => (i === n - 1 ? 0.6 + 0.4 * Math.min(1, t * 2) : 0.55 + 0.45 * Math.sin(t * 3.14)) });
    if (i === n - 1) {
      if (band) g.flat(band, 0.7).lathe(ox, top, oz, [[r * 0.8, h + 0.006], [r * 0.72, h + 0.006]], seg);
      g.flat(0x111112, 0.9).cyl(ox, top, oz, r * 0.6, h * 0.5, seg);
    }
    top += h;
  }
  if (y === 0) Y.blob(x, z, r * 2, r * 2, 0.45);
}

/** Tyres in heater blankets. */
export function wrapped(Y: Yard, x: number, z: number, hex: number, n = 4) {
  const g = Y.g, r = 0.36, h = 0.33;
  for (let i = 0; i < n; i++) {
    cloth(g, i % 2 ? scaleHex(hex, 0.8) : hex).lathe(x, i * h, z, i === n - 1 ? [[r * 0.95, 0], [r, h * 0.5], [r * 0.95, h], [0, h]] : [[r * 0.95, 0], [r, h * 0.5], [r * 0.95, h]], 10);
  }
  g.flat(0x1a1a1a).cyl(x, n * h, z, 0.12, 0.02, 8);
  Y.blob(x, z, 0.7, 0.7, 0.45);
}

export function flightCase(Y: Yard, x: number, y: number, z: number, w = 1.1, h = 0.8, d = 0.7, k = 0, yaw = 0) {
  const g = Y.g;
  g.in(g.f.at(x, y, z, yaw), () => {
    const b = y === 0 ? 0.1 : 0;
    g.flat(0x2a2c30, 0.6).bx(-w / 2, b, -d / 2, w / 2, b + h, d / 2, 8 | 16, 0.7);
    g.img(cell('case', k), 0, S.atlas, 0xc0c0c0).panel(-w / 2, b, w / 2, b + h, d / 2);
    steel(g, 0xa0a4a8).bx(-w / 2 - 0.01, b + h - 0.04, -d / 2 - 0.01, w / 2 + 0.01, b + h + 0.01, d / 2 + 0.01, 4 | 8);
    if (y === 0) Y.blob(0, 0, w, d, 0.5);
  });
}

export function toolChest(Y: Yard, x: number, z: number, hex: number, yaw = 0) {
  const g = Y.g;
  g.in(g.f.at(x, 0, z, yaw), () => {
    paint(g, hex, 0.35).bx(-0.6, 0.12, -0.3, 0.6, 1.0, 0.3, 8, 0.7);
    steel(g, 0xb0b4b8).bx(-0.62, 1.0, -0.32, 0.62, 1.05, 0.32, 8);
    g.flat(0x18191b).bx(-0.55, 0, -0.25, 0.55, 0.12, 0.25, 12);
    steel(g, 0xb8bcc0); for (let i = 0; i < 5; i++) g.panel(-0.5, 0.25 + i * 0.15, 0.5, 0.28 + i * 0.15, 0.305);
  });
}

export function extinguisher(Y: Yard, x: number, z: number, y = 0) {
  const g = Y.g;
  g.gloss(0xa8231c).lathe(x, y, z, [[0.1, 0], [0.1, 0.5], [0.04, 0.6]], 8);
  g.flat(0x1a1a1a).box(x, y + 0.6, z, 0.06, 0.1, 0.14);
}

export function cone(Y: Yard, x: number, z: number) {
  const g = Y.g;
  g.flat(0xc85a1e, 0.6).box(x, 0, z, 0.36, 0.04, 0.36);
  g.cyl(x, 0.04, z, 0.14, 0.62, 8, 0.03);
  g.flat(0xd8d8d4, 0.4).cyl(x, 0.34, z, 0.092, 0.14, 8, 0.068, false);
}

export function drum(Y: Yard, x: number, z: number, hex: number) {
  paint(Y.g, hex, 0.45).lathe(x, 0, z, [[0.28, 0], [0.3, 0.3], [0.29, 0.33], [0.3, 0.6], [0.29, 0.63], [0.29, 0.88], [0, 0.88]], 10);
  Y.blob(x, z, 0.6, 0.6, 0.4);
}

/** Wheel about local z. */
function wheel(Y: Yard, x: number, y: number, z: number, r: number, w: number, side: number) {
  const g = Y.g;
  g.in(g.f.tilt(x, y, z, side * Math.PI / 2), () => {
    g.m(S.rubber, RUBBER).lathe(0, -w / 2, 0, [[r * 0.92, 0], [r, w * 0.2], [r, w * 0.8], [r * 0.9, w], [r * 0.6, w]], 14);
    steel(g, 0xa8acb0).lathe(0, -w / 2, 0, [[r * 0.6, w], [r * 0.5, w * 0.8], [r * 0.2, w * 0.85], [r * 0.15, w], [0, w]], 10);
  });
}

/** Interlocking steel crowd barrier. */
export function crowdBarrier(Y: Yard, x0: number, x1: number, z: number) {
  const g = Y.g, n = Math.max(1, Math.round((x1 - x0) / 2.2)), w = (x1 - x0) / n;
  steel(g, 0xa4a8ac);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w + 0.04, b = a + w - 0.08;
    g.tube([[a, 0.1, z], [a, 1.1, z], [b, 1.1, z], [b, 0.1, z]], 0.022, 3);
    g.rod([a, 0.2, z], [b, 0.2, z], 0.018, 3);
    for (let x = a + 0.3; x < b - 0.1; x += 0.3) g.panel(x - 0.012, 0.2, x + 0.012, 1.1, z);
    g.bx(a - 0.02, 0, z - 0.3, a + 0.02, 0.03, z + 0.3, 8); g.bx(b - 0.02, 0, z - 0.3, b + 0.02, 0.03, z + 0.3, 8);
  }
}

/** Cluster of pit clutter filling a patch. */
export function clutter(Y: Yard, x: number, z: number, k: number, spread = 2) {
  const R = Y.rng, t = TEAMS[k % 6]!;
  tyres(Y, x - spread * 0.6, z, 3 + R.i(3), R.pick([0xb83a2a, 0xc8a030, 0xd0d0cc]));
  tyres(Y, x - spread * 0.6 + 0.72, z + 0.1, 2 + R.i(3), 0xc8a030);
  if (R.p(0.6)) wrapped(Y, x - spread * 0.6 + 0.35, z - 0.7, t.base);
  flightCase(Y, x + spread * 0.5, 0, z, 1.2, 0.8, 0.7, k, R.r(-0.2, 0.2));
  if (R.p(0.6)) flightCase(Y, x + spread * 0.5, 0.9, z, 0.9, 0.6, 0.6, k + 1, R.r(-0.2, 0.2));
  if (R.p(0.5)) drum(Y, x + spread * 0.5 + 1.1, z - 0.2, t.base); else cone(Y, x + 0.2, z + 0.7);
}

// ------------------------------------------------------------ vehicles

/** Articulated team transporter along local x, cab toward +x. Length 14. */
export function transporter(Y: Yard, k: number, open = false) {
  const g = Y.g, t = TEAMS[k % 6]!, x0 = -7, x1 = 4.2, hw = 1.25, y0 = 1.15, y1 = 4.0;
  // Chassis and running gear.
  g.flat(0x1e2022, 0.7).bx(x0 + 0.3, 0.85, -0.5, 6.6, y0, 0.5, 4);
  for (const x of [-5.4, -4.1, -2.8]) for (const s of [-1, 1]) wheel(Y, x, 0.5, s * 1.0, 0.5, 0.36, s);
  for (const x of [3.2, 5.9]) for (const s of [-1, 1]) wheel(Y, x, 0.52, s * 1.05, 0.52, 0.34, s);
  paint(g, scaleHex(t.base, 0.7), 0.4);
  for (const s of [-1, 1]) g.bx(-2.1, 0.4, s > 0 ? hw - 0.08 : -hw, 2.2, y0, s > 0 ? hw : -hw + 0.08, 4, 0.6);
  g.flat(0x1e2022).bx(x0, 0.45, -1.1, x0 + 0.1, 0.6, 1.1);
  g.glow(0xff3020, 1.5); for (const s of [-1, 1]) g.bx(x0 - 0.02, 0.95, s * 0.9 - 0.2, x0 + 0.05, 1.08, s * 0.9 + 0.2);
  // Box body.
  paint(g, t.base, 0.35).bx(x0, y0, -hw, x1, y1, hw, 16 | 32);
  g.in(g.f.at((x0 + x1) / 2, 0, 0, Math.PI), () => { g.img(cell('livery', k), 0.3, S.atlas, 0xd0d0d0); sheet(g, -(x1 - x0) / 2, y0, (x1 - x0) / 2, y1, hw, 1.6, 0.85, 1); });
  steel(g, 0xa8acb0);
  for (const y of [y0 - 0.04, y1 - 0.06]) g.bx(x0 - 0.03, y, -hw - 0.03, x1 + 0.03, y + 0.1, hw + 0.03, 0);
  for (const x of [x0 - 0.03, x1 - 0.07]) g.bx(x, y0, -hw - 0.03, x + 0.1, y1, hw + 0.03, 12);
  // Rear doors.
  g.in(g.f.at(x0 - 0.04, 0, 0, -Math.PI / 2), () => {
    g.flat(0x1e2022).panel(-0.02, y0 + 0.1, 0.02, y1 - 0.1, 0.005);
    steel(g, 0xb0b4b8); for (const x of [-0.8, -0.35, 0.35, 0.8]) g.bx(x - 0.02, y0 + 0.1, 0, x + 0.02, y1 - 0.1, 0.04, 12 | 32);
    g.img(cell('team', k), 0.02, S.atlas, 0xc8c8c8).panel(-1.1, 2.6, 1.1, 2.9, 0.05);
  });
  if (open) {
    // Side panels lifted into an awning over a lit bay.
    const a = x0 + 2.6, b = x1 - 1.4;
    g.img(cell('livery', k), 0.3, S.atlas, 0xd0d0d0);
    const r = g.rect!, u = (x: number) => mix(r[0], r[2], (x - x0) / (x1 - x0));
    g.rect = [u(x0), r[1], u(a), r[3]]; sheet(g, x0, y0, a, y1, hw, 1.5);
    g.rect = [u(b), r[1], u(x1), r[3]]; sheet(g, b, y0, x1, y1, hw, 1.5);
    g.img(cell('garage', k), 2.2, S.atlas, 0xc0c0c0).panel(a, y0, b, y1 - 0.5, hw + 0.01);
    g.img(cell('team', k), 0.5, S.atlas, 0xc0c0c0).panel(a, y1 - 0.5, b, y1 - 0.06, hw + 0.01);
    awning(Y, a - 0.3, b + 0.3, hw, 3.4, y1 - 0.1, 3.2, k);
  } else { g.img(cell('livery', k), 0.3, S.atlas, 0xd0d0d0); sheet(g, x0, y0, x1, y1, hw, 1.6, 0.85, 1); }
  // Amber side markers.
  g.glow(0xffa030, 2); for (let x = x0 + 0.5; x < x1; x += 2.6) g.bx(x, y0 - 0.02, hw + 0.03, x + 0.12, y0 + 0.04, hw + 0.05, 32);
  cab(Y, 4.6, t.base, t.trim);
  Y.blob(0, 0, 14, 2.6, 0.6);
}

/** Cab-over tractor unit from x, 2.4 long. */
function cab(Y: Yard, x: number, base: number, trim: number) {
  const g = Y.g, hw = 1.22;
  paint(g, base, 0.3);
  body(g, [[x, 1.1], [x + 2.35, 1.1], [x + 2.4, 2.1], [x + 2.2, 3.2], [x + 1.9, 3.45], [x, 3.5]], -hw, hw);
  paint(g, trim, 0.35); body(g, [[x, 3.5], [x + 1.9, 3.45], [x + 0.9, 3.95], [x, 4.0]], -hw + 0.1, hw - 0.1);
  g.flat(0x2a2c30, 0.6).bx(x + 1.85, 0.35, -hw, x + 2.45, 1.1, hw, 4);
  g.bx(x, 0.6, -hw + 0.05, x + 0.75, 1.1, hw - 0.05, 4);
  // Glazing.
  g.m(S.gloss, 0x14181c);
  g.quad([x + 2.41, 2.2, hw - 0.1], [x + 2.41, 2.2, -hw + 0.1], [x + 2.24, 3.12, -hw + 0.12], [x + 2.24, 3.12, hw - 0.12]);
  for (const s of [-1, 1]) lface(g, [x + 1.1, 2.25, s * (hw + 0.01)], [x + 2.2, 2.25, s * (hw + 0.01)], [x + 2.08, 3.05, s * (hw + 0.01)], [x + 1.1, 3.05, s * (hw + 0.01)], [0, 0, s]);
  g.in(g.f.at(x + 2.42, 0, 0, Math.PI / 2), () => {
    g.img(cell('grille', 0), 0, S.atlas, 0xc0c0c0).panel(-0.85, 1.2, 0.85, 2.0, 0.01);
    g.glow(0xfff0d8, 1.2); for (const s of [-1, 1]) g.panel(s * 0.9 - 0.22, 0.8, s * 0.9 + 0.22, 0.98, 0.04);
    g.flat(0x1e2022).bx(-1.15, 3.12, -0.25, 1.15, 3.2, 0.05);
  });
  for (const s of [-1, 1]) {
    g.flat(0x1e2022).bx(x + 2.15, 2.2, s > 0 ? hw + 0.15 : -hw - 0.22, x + 2.25, 2.8, s > 0 ? hw + 0.22 : -hw - 0.15);
    paint(g, trim, 0.35); lface(g, [x + 0.1, 1.5, s * (hw + 0.01)], [x + 2.3, 1.5, s * (hw + 0.01)], [x + 2.3, 1.75, s * (hw + 0.01)], [x + 0.1, 1.95, s * (hw + 0.01)], [0, 0, s]);
    steel(g).bx(x + 0.8, 0.7, s > 0 ? hw - 0.4 : -hw, x + 1.0, 0.75, s > 0 ? hw : -hw + 0.4);
  }
}

/** Taut awning from a wall at z0, reaching `d` forward, with its own strip lights. */
export function awning(Y: Yard, a: number, b: number, z0: number, d: number, h0: number, h1: number, k: number) {
  const g = Y.g, t = TEAMS[k % 6]!, n = Math.max(1, Math.round((b - a) / 3.6)), w = (b - a) / n;
  const at = (u: number, v: number): V => { const q = (u * n) % 1; return [mix(a, b, u), mix(h0, h1, v) - 0.12 * Math.sin(q * Math.PI) * Math.sin(v * Math.PI), z0 + d * v]; };
  cloth(g, CANVAS, 0.05).grid(n * 4, 3, (u, v) => at(u, 1 - v), b - a, d);
  Y.inside(COOL, 0.9, () => { cloth(g, 0xd8d8d4).grid(n * 4, 3, (u, v) => { const p = at(u, v); return [p[0], p[1] - 0.02, p[2]]; }, b - a, d); }, 0.1);
  // Valance.
  g.img(cell('team', k), 0.45, S.atlas, 0xc8c8c8);
  const m = Math.max(1, Math.round((b - a) / 4));
  for (let i = 0; i < m; i++) g.panel(mix(a, b, i / m), h1 - 0.45, mix(a, b, (i + 1) / m), h1 + 0.02, z0 + d + 0.02);
  cloth(g, t.base).back(a, h1 - 0.45, b, h1 + 0.02, z0 + d);
  for (const x of [a, b]) for (const s of [-1, 1]) lface(g, [x, h0 - 0.4, z0], [x, h1 - 0.4, z0 + d], [x, h1, z0 + d], [x, h0, z0], [s, 0, 0]);
  steel(g, 0xa8acb0);
  for (let i = 0; i <= n; i++) {
    const x = a + i * w;
    g.rod([x, 0, z0 + d - 0.05], [x, h1, z0 + d - 0.05], 0.04, 5); g.rod([x, h0 - 0.05, z0], [x, h1 - 0.05, z0 + d], 0.03, 3);
    if (i < n) {
      const c = x + w / 2, y = mix(h0, h1, 0.5) - 0.3;
      g.glow(COOL, 3).bx(c - 0.7, y, z0 + d / 2 - 0.06, c + 0.7, y + 0.05, z0 + d / 2 + 0.06, 4);
      Y.lamp(g.f.p(c, y - 0.6, z0 + d * 0.6), 9, 7);
    }
  }
  g.m(S.flat, 0x6a6d72, 0, 0.5); floor(g, a, z0, b, z0 + d, 0.03, 1.5);
}

// ------------------------------------------------------------ tents

/** High-peak pagoda tent, `w` square, centred on the origin. */
export interface TentOpts { eave?: number; peak?: number; walls?: boolean; glow?: number; tone?: number; light?: number }
export function pagoda(Y: Yard, w: number, trim: number, o: TentOpts = {}) {
  const g = Y.g, h = w / 2, e = o.eave ?? 2.8, pk = o.peak ?? e + w * 0.62, light = o.light ?? WARM, tone = o.tone ?? CANVAS;
  const roof = (sx: number, sz: number, u: number, v: number, inset = 0): V => {
    // Concave membrane: steep at the peak, flat at the eave, sagging between hips.
    const q = u * 2 - 1, rr = (1 - v) * h, sag = (1 - q * q) * Math.sin(Math.min(1, v * 1.15) * Math.PI) * 0.09 * w;
    const y = e + (pk - e) * Math.pow(v, 1.9) - sag * 0.5 - inset;
    const along = q * rr, out = rr - sag * 0.35;
    return [sx ? sx * out : along * sz, y, sz ? sz * out : -along * sx];
  };
  const sides: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const nu = Y.hi ? 8 : 6, nv = Y.hi ? 6 : 5;
  cloth(g, tone, o.glow ?? 0.1);
  for (const [sx, sz] of sides) g.grid(nu, nv, (u, v) => roof(sx, sz, u, v * 0.97), w, w);
  Y.inside(light, 1.1, () => { cloth(g, tone); for (const [sx, sz] of sides) g.grid(4, 3, (u, v) => roof(sx, sz, 1 - u, v * 0.97, 0.03), w, w); }, 0.05);
  // Hip seams and finial.
  cloth(g, scaleHex(tone, 0.8));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const) g.tube([0, 0.25, 0.5, 0.75, 1].map((v): V => [sx * h * (1 - v), e + (pk - e) * Math.pow(v, 1.9) + 0.02, sz * h * (1 - v)]), 0.025, 3);
  steel(g).cyl(0, pk - 0.25, 0, 0.12, 0.6, 6, 0.03);
  for (let i = 0; i < 4; i++) g.in(g.f.at(0, 0, 0, (i * Math.PI) / 2), () => {
    cloth(g, trim, 0.04).panel(-h, e - 0.35, h, e, h + 0.01); g.back(-h, e - 0.35, h, e, h - 0.01);
    steel(g, 0xb0b4b8).bx(-h, e - 0.08, h - 0.08, h, e, h - 0.02, 0);
    g.bx(h - 0.05, 0, h - 0.05, h + 0.05, e, h + 0.05, 12);
    g.m(M.concrete, 0x8a8884).box(h, 0, h, 0.4, 0.3, 0.4, 8, 0.7);
    if (o.walls !== false && i > 0) {
      // Pleated side walls.
      const wall = (u: number, v: number, d: number): V => [mix(-h, h, u), mix(0.05, e - 0.3, v), h - 0.06 + d + 0.035 * Math.sin(u * w * 5) * (1 - v * 0.6)];
      cloth(g, scaleHex(tone, 0.92), (o.glow ?? 0.1) * 0.6).grid(Math.round(w * 2), 1, (u, v) => wall(u, v, 0), w, e);
      Y.inside(light, 0.7, () => { cloth(g, tone).grid(3, 2, (u, v) => wall(1 - u, v, -0.06), w, e); }, 0.1);
    }
  });
  g.glow(light, 3).box(0, e + 0.3, 0, 0.5, 0.12, 0.5, 0);
  Y.lamp(g.f.p(0, e - 0.2, 0.3), 10 * (w / 5), w * 1.7, light);
  Y.blob(0, 0, w, w, 0.3);
}

/** Team garage under a pagoda. */
export function teamTent(Y: Yard, k: number, w = 6, o: TentOpts = {}) {
  const g = Y.g, t = TEAMS[k % 6]!, h = w / 2, R = Y.rng;
  pagoda(Y, w, t.base, { light: COOL, glow: 0.22, eave: 3.0, ...o });
  g.img(cell('team', k), 0.5, S.atlas, 0xc8c8c8).panel(-h, 2.55, h, 3.05, h + 0.03);
  g.m(S.flat, 0x70737a, 0, 0.45); floor(g, -h, -h, h, h + 0.6, 0.03, 1.5);
  g.flat(t.base).top(-h, h + 0.4, h, h + 0.6, 0.04);
  Y.inside(COOL, 0.8, () => {
    g.img(cell('garage', k), 0.6, S.atlas, 0xc0c0c0).panel(-h + 0.2, 0.1, h - 0.2, 2.6, -h + 0.2);
    toolChest(Y, -h + 1.1, -h + 0.8, t.base); toolChest(Y, h - 1.1, -h + 0.8, 0x3a3e44);
    kart(Y, 0.2, -0.2, k, 0.5);
  }, 0.4);
  tyres(Y, h - 0.7, h - 0.9, 4, 0xb83a2a); wrapped(Y, h - 0.75, h - 1.7, t.base, 3);
  Y.person(-1.2, 0, 0.9, 'work', 2.4); if (R.p(0.7)) Y.person(0.9, 0, 1.6, R.pick(['talk', 'stand', 'phone']), R.r(-0.6, 0.6));
}

/** A kart up on a trolley. */
export function kart(Y: Yard, x: number, z: number, k: number, yaw = 0) {
  const g = Y.g, t = TEAMS[k % 6]!;
  g.in(g.f.at(x, 0, z, yaw), () => {
    steel(g, 0x70747a); for (const s of [-0.4, 0.4]) { g.rod([s, 0, -0.5], [s, 0.6, -0.5], 0.025, 3); g.rod([s, 0, 0.5], [s, 0.6, 0.5], 0.025, 3); }
    g.flat(0x2a2c30).bx(-0.5, 0.6, -0.9, 0.5, 0.66, 0.9);
    g.gloss(t.base).cbox(0, 0.66, 0.75, 1.1, 0.2, 0.4, 0.06);
    for (const s of [-1, 1]) g.cbox(s * 0.58, 0.66, -0.05, 0.22, 0.22, 0.8, 0.05);
    g.gloss(t.trim).cbox(0, 0.7, 0.45, 0.4, 0.4, 0.15, 0.05);
    g.flat(0x1a1a1a).cbox(0, 0.66, -0.3, 0.45, 0.4, 0.45, 0.08);
    g.in(g.f.at(0, 0, 0, Math.PI / 2), () => { for (const q of [-0.6, 0.65]) for (const s of [-1, 1]) wheel(Y, q, 0.78, s * 0.62, 0.15, 0.2, s); });
  });
}

/** Food or merchandise stall in a pagoda. */
export function stall(Y: Yard, k: number, w = 5, o: TentOpts = {}) {
  const g = Y.g, h = w / 2, R = Y.rng, trim = [0x8a2c20, 0x2f4a3a, 0x1f3558, 0xa8506a, 0xb0602a, 0x24607a][k % 6]!;
  pagoda(Y, w, trim, { glow: 0.4, ...o });
  g.img(cell('fascia', k), 0.8, S.atlas, 0xc8c8c8).panel(-h + 0.2, 2.4, h - 0.2, 2.4 + (w - 0.4) / 8, h + 0.04);
  g.img(cell('stall', k), 2.0, S.atlas, 0xc0c0c0).panel(-h + 0.2, 0.2, h - 0.2, 0.2 + (w - 0.4) / 2, -h + 0.2);
  // Counter.
  g.m(M['timber-painted'], trim).bx(-h + 0.3, 0, h - 0.9, h - 0.3, 1.0, h - 0.3, 8, 0.6);
  g.m(M.timber, 0x9a7a58).bx(-h + 0.2, 1.0, h - 1.0, h - 0.2, 1.06, h - 0.2, 0);
  Y.inside(WARM, 0.6, () => { for (let i = 0; i < 4; i++) g.flat(R.pick([0xc8c0b0, 0xa84a30, 0x5a7a8a, 0xc8a040])).box(R.r(-h + 0.6, h - 0.6), 1.06, h - 0.6, 0.3, R.r(0.15, 0.35), 0.25); });
  // Festoon under the eave.
  g.glow(0xffc880, 3); for (let i = 0; i < 7; i++) { const u = (i + 0.5) / 7; g.box(mix(-h, h, u), 2.25 - 0.15 * Math.sin(u * 3.14), h + 0.1, 0.07, 0.09, 0.07, 0); }
  Y.person(R.r(-1, 1), 0, h - 1.5, 'work', 0, 'hawker');
  for (let i = 0; i < 2; i++) if (R.p(0.75)) Y.person(R.r(-h + 0.8, h - 0.8), 0, h + R.r(0.5, 1.2), R.pick(['queue', 'talk', 'browse', 'drink']), Math.PI + R.r(-0.5, 0.5), 'spectator');
}

// ------------------------------------------------------------ cabins and towers

/** Wall with a recessed window, in local xy at z. */
function windowWall(Y: Yard, w: number, y0: number, h: number, z: number, hex: number, k: number, lit = 0.7, sill = 1.0, head = 2.1) {
  const g = Y.g, a = w / 2, m = Math.min(0.35, w * 0.15), b = a - m, s0 = y0 + sill, s1 = y0 + head, r = 0.1;
  g.m(M.panel, hex);
  g.panel(-a, y0, a, s0, z, 0.7, 1); g.panel(-a, s1, a, y0 + h, z); g.panel(-a, s0, -b, s1, z); g.panel(b, s0, a, s1, z);
  g.flat(0x8a8c8e);
  lface(g, [-b, s0, z], [b, s0, z], [b, s0, z - r], [-b, s0, z - r], [0, 1, 0]);
  lface(g, [-b, s1, z], [b, s1, z], [b, s1, z - r], [-b, s1, z - r], [0, -1, 0], 0.6, 0.6);
  lface(g, [-b, s0, z], [-b, s0, z - r], [-b, s1, z - r], [-b, s1, z], [1, 0, 0], 0.7, 0.7);
  lface(g, [b, s0, z], [b, s0, z - r], [b, s1, z - r], [b, s1, z], [-1, 0, 0], 0.7, 0.7);
  const n = Math.max(1, Math.round((2 * b) / 2.2));
  for (let i = 0; i < n; i++) {
    const p = mix(-b, b, i / n), q = mix(-b, b, (i + 1) / n);
    g.img(cell('window', k + i), lit * 1.6, S.atlas, 0xa0a0a0).panel(p, s0, q, s1, z - r);
    g.flat(0x3a3c40).bx(p - 0.03, s0, z - r, p + 0.03, s1, z - r + 0.05, 12 | 32);
  }
  g.flat(0x3a3c40).bx(-b, s0 - 0.04, z - r, b, s0 + 0.02, z + 0.05, 32);
}

/** Portable cabin, centred, `w` by `d`. */
export function cabin(Y: Yard, w: number, d: number, k: number, hex = 0xc4c4be, band = 0xc0602a, y0 = 0) {
  const g = Y.g, h = 2.7;
  for (let i = 0; i < 4; i++) g.in(g.f.at(0, 0, 0, (i * Math.PI) / 2), () => {
    const ww = i % 2 ? d : w, z = (i % 2 ? w : d) / 2;
    if (i === 2) { g.m(M.corrugated, hex).panel(-ww / 2, y0, ww / 2, y0 + h, z, 0.7, 1); }
    else windowWall(Y, ww, y0, h, z, hex, k + i, i === 0 ? 0.75 : 0.55);
    paint(g, band).panel(-ww / 2, y0 + 0.45, ww / 2, y0 + 0.8, z + 0.01);
    steel(g, 0x8a8e92).bx(ww / 2 - 0.08, y0, z - 0.08, ww / 2 + 0.03, y0 + h, z + 0.03, 12);
  });
  paint(g, 0x9a9c9e).bx(-w / 2 - 0.15, y0 + h, -d / 2 - 0.15, w / 2 + 0.15, y0 + h + 0.18, d / 2 + 0.5, 0, 0.8);
  g.flat(0x55585c).bx(-w / 2, y0 - 0.15, -d / 2, w / 2, y0, d / 2);
  // Air conditioner and a lamp over the front.
  g.flat(0xb8b8b4).box(w / 2 + 0.2, y0 + 0.3, -d / 4, 0.35, 0.55, 0.8, 0);
  g.glow(COOL, 3).bx(-0.5, y0 + h - 0.06, d / 2 + 0.2, 0.5, y0 + h, d / 2 + 0.3, 4);
  Y.lamp(g.f.p(0, y0 + 2.2, d / 2 + 1.2), 5, 6);
}

/** Braced scaffold tower under a deck at height y. */
export function scaffold(Y: Yard, w: number, d: number, y: number, lift = 2) {
  const g = Y.g, nx = Math.max(1, Math.round(w / 2.5)), nz = Math.max(1, Math.round(d / 2.5)), ny = Math.max(1, Math.round(y / lift));
  steel(g, 0x9a9ea2);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const x = -w / 2 + (w * i) / nx, z = -d / 2 + (d * j) / nz; g.rod([x, 0, z], [x, y, z], 0.035, 4); }
  for (let l = 1; l <= ny; l++) {
    const yy = (y * l) / ny - 0.1, yb = (y * (l - 1)) / ny;
    for (const s of [-1, 1]) {
      g.rod([-w / 2, yy, (s * d) / 2], [w / 2, yy, (s * d) / 2], 0.028, 3); g.rod([(s * w) / 2, yy, -d / 2], [(s * w) / 2, yy, d / 2], 0.028, 3);
      g.rod([(s * w) / 2, yb, (-s * d) / 2], [(s * w) / 2, yy, (s * d) / 2], 0.022, 3);
    }
    for (let i = 0; i < nx; i += 2) { const x = -w / 2 + (w * i) / nx; g.rod([x, yb, d / 2], [x + w / nx, yy, d / 2], 0.022, 3); }
  }
  g.m(S.planks, 0x7a6a58).bx(-w / 2 - 0.1, y - 0.08, -d / 2 - 0.1, w / 2 + 0.1, y, d / 2 + 0.1, 0);
}

/** Raised marshal post: a cabin on scaffold with an open flag deck, signal panel and stair. */
export function marshalPost(Y: Yard, k: number, y = 2.2) {
  const g = Y.g, w = 5, d = 3;
  scaffold(Y, w, d, y);
  cloth(g, 0x30343a).panel(-w / 2, 0.2, w / 2, y - 0.1, d / 2 + 0.05, 0.6, 1);
  g.img(cell('post', k), 0.1, S.atlas, 0xc8c8c8).panel(-0.6, y - 1.5, 0.6, y - 0.3, d / 2 + 0.07);
  g.in(g.f.at(-1.0, 0, -0.2), () => cabin(Y, 2.8, 2.4, k, 0xc8c8c2, 0xc8602a, y + 0.15));
  // Flag deck.
  steel(g, 0xa8acb0); rail(g, [0.5, y, d / 2], [w / 2, y, d / 2], 1.05, 1); rail(g, [w / 2, y, d / 2], [w / 2, y, -d / 2], 1.05, 1.5);
  paint(g, 0xc8602a).panel(0.5, y + 0.1, w / 2, y + 0.95, d / 2 + 0.04);
  Y.person(1.5, y, 0.8, 'watch', 0.3);
  // Flags in a rack.
  [0xd8b020, 0x2a8a40, 0xb82a20, 0x2a5aa8].forEach((c, i) => { g.flat(0x333333).rod([2.3, y + 0.6, -0.9 + i * 0.3], [2.3, y + 1.9, -0.9 + i * 0.3], 0.015, 3); cloth(g, c).grid(2, 2, (u, v) => [2.3 - u * 0.05, y + 1.9 - v * 0.6, -0.9 + i * 0.3 + u * 0.25], 1, 1, true); });
  // Signal panel on a mast.
  steel(g).rod([w / 2, y, d / 2], [w / 2, y + 3.6, d / 2], 0.05, 5);
  g.in(g.f.at(w / 2, y + 3.4, d / 2, 0.5), () => {
    g.flat(0x1a1a1c).bx(-0.45, -0.45, -0.1, 0.45, 0.45, 0.1);
    g.glow(k % 2 ? 0x30d060 : 0xffc020, 2.2); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.panel(-0.34 + i * 0.18, -0.34 + j * 0.18, -0.22 + i * 0.18, -0.22 + j * 0.18, 0.11);
    Y.glare(g.f.p(0, 0, 0.3), 1.0, 0.15, k % 2 ? 0x30d060 : 0xffc020);
  });
  // Stair down the side.
  steel(g, 0x8a8e92);
  const n = Math.round(y / 0.25);
  for (let i = 0; i < n; i++) g.bx(w / 2 + 0.1, y - (i + 1) * (y / n), -d / 2 + i * 0.28, w / 2 + 1.0, y - (i + 1) * (y / n) + 0.04, -d / 2 + i * 0.28 + 0.28, 8);
  g.rod([w / 2 + 1.0, y + 1, -d / 2], [w / 2 + 1.0, 1, -d / 2 + n * 0.28], 0.025, 3);
  for (let i = 0; i < 3; i++) extinguisher(Y, -2 + i * 0.3, d / 2 + 0.3);
  Y.blob(0, 0, w, d, 0.4);
}

/** Timing pylon with a lit order of running on two faces. */
export function timingTower(Y: Yard, h = 11, k = 0) {
  const g = Y.g, w = 2.0, d = 1.1, y0 = h - 8;
  g.m(M.concrete, 0x8a8884).cbox(0, 0, 0, 3, 0.6, 2.2, 0.06, 0.7);
  paint(g, 0x2a2d32, 0.4).bx(-w / 2, 0.6, -d / 2, w / 2, h, d / 2, 8, 0.6);
  for (const s of [0, Math.PI]) g.in(g.f.at(0, 0, 0, s), () => {
    g.img(cell('timing', k), 1.6, S.screen, 0xd0d0d0).panel(-w / 2 + 0.12, y0 + 0.2, w / 2 - 0.12, h - 0.2, d / 2 + 0.01);
    steel(g, 0x6a6e72); for (const x of [-w / 2, w / 2 - 0.12]) g.bx(x, y0, d / 2, x + 0.12, h, d / 2 + 0.1, 32);
    g.bx(-w / 2, y0, d / 2, w / 2, y0 + 0.2, d / 2 + 0.1, 32); g.bx(-w / 2, h - 0.2, d / 2, w / 2, h, d / 2 + 0.1, 32);
    if (y0 > 2) g.img(cell('banner', 4), 0.1, S.atlas, 0xc0c0c0).panel(-0.5, 0.9, 0.5, Math.min(y0 - 0.2, 3.9), d / 2 + 0.01);
  });
  paint(g, 0xa8281e, 0.4).bx(-w / 2 - 0.15, h, -d / 2 - 0.15, w / 2 + 0.15, h + 0.9, d / 2 + 0.15);
  g.img(cell('check', 0), 0.3, S.atlas, 0xc0c0c0).panel(-w / 2 - 0.1, h + 0.3, w / 2 + 0.1, h + 0.6, d / 2 + 0.16);
  g.glow(0xff3020, 4).box(0, h + 0.9, 0, 0.2, 0.2, 0.2);
  Y.lamp(g.f.p(0, 3, 2.5), 8, 8, 0xd8e0ff);
}

/** Feather flag on a weighted foot. */
export function feather(Y: Yard, x: number, z: number, k: number, yaw = 0, h = 4.2) {
  const g = Y.g;
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.flat(0x2a2a2a).cyl(0, 0, 0, 0.25, 0.12, 8, 0.15);
    steel(g, 0x555555).rod([0, 0, 0], [0, h, 0], 0.02, 3);
    g.img(cell('banner', k), 0.3, S.atlas, 0xc8c8c8).grid(2, 6, (u, v) => [u * 0.8 * (v > 0.8 ? 1 - (v - 0.8) * 3.5 : 1), mix(1.2, h, v), 0.08 * Math.sin(v * 7 + u * 2)], 1, 1, true);
  });
}

