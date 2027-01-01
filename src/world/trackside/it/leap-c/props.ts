// Modelled race and air-course hardware, drawn in a local frame with its front toward +z.
import { CLOTH, CONCRETE, LAMP, METAL, PAINT, PLASTIC, PRINT, RUBBER, WIRE, add, cross, len, mix, mul, norm, sub, up, type Pen, type V3 } from './geo';

export const GALV = 0xa9adb0, ALU = 0xb4b8bc, DARK = 0x3a3d41, BLACK = 0x26272a, CONC = 0x9a978f, WHITE = 0xd2d0c8;
const TAU = Math.PI * 2;

export const galv = (g: Pen, c = GALV) => g.m(METAL, c, 0.46, 0.7);
export const alu = (g: Pen) => g.m(METAL, ALU, 0.42, 0.7);
export const steel = (g: Pen, c: number) => g.m(PAINT, c, 0.5, 0.15);

/** Precast ballast block with a lifting loop. */
export function ballast(g: Pen, x: number, z: number, w = 0.6, h = 0.4, d = 0.6) {
  g.m(CONCRETE, CONC).cbox(x, 0, z, w, h, d, 0.04, false, 0.6);
  if (g.hi) galv(g, DARK).cbox(x, h, z, w * 0.5, 0.03, d * 0.5);
}

/** Framed board facing +z, optionally printed on both faces. */
export function framed(g: Pen, w: number, h: number, y0: number, sign: string, o: { t?: number; frame?: number; both?: boolean; x?: number; z?: number; kind?: number } = {}) {
  const t = o.t ?? 0.05, x = o.x ?? 0, z = o.z ?? 0, x0 = x - w / 2, x1 = x + w / 2, y1 = y0 + h;
  g.m(METAL, o.frame ?? 0x8e9296, 0.46, 0.6);
  g.box(x0 - t, y0 - t, z - 0.05, x1 + t, y0, z + 0.04, 0, true);
  g.box(x0 - t, y1, z - 0.05, x1 + t, y1 + t, z + 0.04, 0, true);
  g.box(x0 - t, y0, z - 0.05, x0, y1, z + 0.04); g.box(x1, y0, z - 0.05, x1 + t, y1, z + 0.04);
  g.sign(sign, o.kind ?? PRINT).panel(x0, y0, x1, y1, z);
  if (o.both) g.panel(x0, y0, x1, y1, z - 0.02, true); else g.m(PAINT, 0x6e7174).panel(x0, y0, x1, y1, z - 0.02, true);
}

/** Tensioned fabric between four world corners, billowing along `n`. */
export function fabric(g: Pen, a: V3, b: V3, c: V3, d: V3, n: V3, amp = 0.05, ph = 0, back?: number) {
  const f = (u: number, v: number): V3 => {
    const e = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    return add(mix(mix(a, b, u), mix(d, c, u), v), n, g.hi ? amp * (e + 0.35 * Math.sin(u * 14 + ph + v * 3) * Math.sin(u * Math.PI)) : 0);
  };
  const nu = g.n(8, 1), nv = g.n(3, 1), ao = (u: number, v: number) => 0.86 + 0.14 * Math.sin(u * Math.PI) * (0.5 + 0.5 * v);
  if (back === undefined) g.grid(nu, nv, f, { hint: n, both: true, ao });
  else { g.grid(nu, nv, f, { hint: n, ao }); g.m(CLOTH, back).grid(nu, nv, f, { hint: mul(n, -1), ao }); }
}

/** Windsock on a mast: five banded fabric sections hanging from a swivel hoop. */
export function windsock(g: Pen, H: number, L: number, dir: V3, c1 = 0xc06a40, c2 = 0xd8d6ce) {
  const f = g.f;
  ballast(g, 0, 0, 0.7, 0.35, 0.7);
  for (let i = 0; i < 6; i++) steel(g, i === 5 ? 0xa8503c : WHITE).rod(f.p(0, 0.35 + (i * (H - 0.35)) / 6, 0), f.p(0, 0.35 + ((i + 1) * (H - 0.35)) / 6, 0), 0.06 - i * 0.005, g.n(8, 4));
  const top = f.p(0, H, 0), R = L * 0.13;
  const d = norm([dir[0], -0.22, dir[2]]), s = norm(cross([0, 1, 0], d)), u = cross(d, s);
  const c = add(top, d, 0.35);
  galv(g).rod(top, add(c, u, R), 0.02, 4); g.rod(up(top, -R), add(c, u, -R), 0.02, 4);
  const at = (t: number, a: number, k = 1): V3 => {
    const r = R * (1 - 0.5 * t) * k * (1 + 0.05 * Math.sin(a * 5 + t * 9) * t);
    const m = add(add(c, d, L * t), u, -0.25 * L * t * t * 0.4 + 0.04 * L * Math.sin(t * 7));
    return add(add(m, s, Math.cos(a) * r + 0.05 * L * Math.sin(t * 5) * t), u, Math.sin(a) * r);
  };
  for (let i = 0; i < 5; i++) {
    g.m(CLOTH, i % 2 ? c2 : c1);
    g.grid(g.n(12, 6), g.n(2, 1), (q, v) => at((i + v) / 5, q * TAU), { wrap: true, both: true, ao: (_q, v) => 0.85 + 0.15 * v });
  }
  galv(g).tube(Array.from({ length: g.n(12, 6) }, (_, i) => at(0, (i / g.n(12, 6)) * TAU)), 0.02, 3, false, true);
}

/** Start-light panel: `n` housings, each with a pair of lamps under visors. */
export function lights(g: Pen, n: number, y: number, z: number, col = 0x40e070, pitch = 0.75, hang = 1.2) {
  const w = n * pitch;
  g.m(PAINT, BLACK, 0.6).box(-w / 2 - 0.1, y, z - 0.12, w / 2 + 0.1, y + 1.25, z + 0.12, 0.02, true);
  for (let i = 0; i < n; i++) for (const h of [0.34, 0.9]) {
    const x = -w / 2 + pitch * (i + 0.5), f = g.f;
    g.m(LAMP, col).rod(f.p(x, y + h, z + 0.12), f.p(x, y + h, z + 0.15), 0.19, g.n(12, 6), true);
    if (g.hi) g.m(PAINT, 0x1c1d1f).box(x - 0.25, y + h + 0.22, z + 0.12, x + 0.25, y + h + 0.25, z + 0.36, 0, true);
  }
  for (const s of [-1, 1]) galv(g).cbox(s * w * 0.35, y + 1.25, z, 0.08, hang, 0.08);
}

/** Box-truss gantry across `span` metres centred on the frame origin. */
export function gantry(g: Pen, span: number, H: number, o: { sign: string; sleeve: number; board?: number; depth?: number; lamps?: number; w?: number; foot?: [number, number]; leg?: string }) {
  const f = g.f, h = span / 2, w = o.w ?? 0.6, D = o.depth ?? 1.6, B = o.board ?? Math.min(span - 1.5, D * 8.2);
  [-1, 1].forEach((s, i) => {
    const x = s * h, y0 = o.foot?.[i] ?? 0;
    g.in(f.at(x, y0, 0), () => {
      g.m(CONCRETE, CONC).cbox(0, -0.2, 0, w + 0.9, 0.7, w + 0.9, 0.05, false, 0.6);
      g.m(METAL, DARK).cbox(0, 0.5, 0, w + 0.3, 0.04, w + 0.3);
      g.m(PLASTIC, o.sleeve).cbox(0, 0.54, 0, w + 0.16, 1.7, w + 0.16, 0.08, false, 0.7);
      if (g.hi) for (const y of [0.9, 1.8]) g.m(CLOTH, BLACK).cbox(0, y, 0, w + 0.18, 0.06, w + 0.18);
    });
    alu(g).truss(f.p(x, y0 + 2.2, 0), f.p(x, H + w / 2, 0), w, w * 0.075, w * 1.3, f.x);
    g.m(METAL, ALU, 0.45, 0.6).cbox(x, H - w / 2 - 0.03, 0, w + 0.08, w + 0.06, w + 0.08, 0, true);
    if (o.leg && H - y0 > 5) {
      const lh = Math.min(3.2, H - y0 - 3.2);
      g.sign(o.leg, CLOTH); const z = w / 2 + 0.04, lw = lh / 2.8;
      fabric(g, f.p(x - lw / 2, y0 + 2.5, z), f.p(x + lw / 2, y0 + 2.5, z), f.p(x + lw / 2, y0 + 2.5 + lh, z), f.p(x - lw / 2, y0 + 2.5 + lh, z), f.z, 0.02);
    }
  });
  alu(g).truss(f.p(-h + w / 2, H, 0), f.p(h - w / 2, H, 0), w, w * 0.075, w * 1.3, f.z);
  const y0 = H - w / 2 - D * 0.75;
  framed(g, B, D, y0, o.sign, { t: 0.07, frame: 0x4a4d52, both: true, z: w / 2 + 0.1 });
  if (o.lamps) lights(g, o.lamps, y0 - 1.6, 0, undefined, 0.75, D * 0.75 + 0.4);
}

/** Open scaffold camera platform with a railed deck, a ladder and a camera. */
export function tower(g: Pen, H: number, W = 1.8) {
  const f = g.f, h = W / 2, C = [[-h, -h], [h, -h], [h, h], [-h, h]] as const;
  for (const [x, z] of C) { g.m(CONCRETE, CONC).cbox(x, 0, z, 0.45, 0.2, 0.45, 0.03); galv(g).rod(f.p(x, 0.2, z), f.p(x, H + 1.1, z), 0.035, g.n(6, 4)); }
  const lifts = Math.max(1, Math.round(H / 2));
  galv(g);
  for (let l = 1; l <= lifts; l++) for (let k = 0; k < 4; k++) {
    const [ax, az] = C[k]!, [bx, bz] = C[(k + 1) % 4]!, y = (H * l) / lifts, y0 = (H * (l - 1)) / lifts + 0.2;
    g.rod(f.p(ax, y - 0.05, az), f.p(bx, y - 0.05, bz), 0.03, 4);
    if (g.hi || k % 2 === 0) g.rod(f.p(ax, l % 2 ? y0 : y, az), f.p(bx, l % 2 ? y : y0, bz), 0.025, 3);
  }
  for (const y of [0.55, 1.1]) for (let k = 0; k < 4; k++) { const [ax, az] = C[k]!, [bx, bz] = C[(k + 1) % 4]!; g.rod(f.p(ax, H + y, az), f.p(bx, H + y, bz), 0.025, 4); }
  g.m(METAL, 0x7c8084, 0.6, 0.4).box(-h - 0.05, H - 0.06, -h - 0.05, h + 0.05, H, h + 0.05, 0, true);
  g.m(PAINT, 0x9a9c9c).box(-h, H, h - 0.02, h, H + 0.15, h + 0.02);
  if (g.hi) { galv(g); for (const x of [-0.22, 0.22]) g.rod(f.p(x, 0, -h - 0.15), f.p(x, H + 1, -h - 0.15), 0.02, 4); for (let y = 0.3; y < H; y += 0.3) g.rod(f.p(-0.22, y, -h - 0.15), f.p(0.22, y, -h - 0.15), 0.015, 3); }
  // Camera on a pedestal.
  g.m(PAINT, BLACK);
  for (let i = 0; i < 3; i++) g.rod(f.p(Math.sin(i * 2.1) * 0.4, H, 0.2 + Math.cos(i * 2.1) * 0.4), f.p(0, H + 1.3, 0.2), 0.025, 3);
  g.m(PAINT, 0x8c8f92).cbox(0, H + 1.3, 0.2, 0.3, 0.36, 0.7, 0.03, true);
  g.m(PAINT, BLACK).cbox(0, H + 1.34, 0.75, 0.26, 0.28, 0.45, 0, true);
  g.cbox(0.25, H + 1.55, 0.1, 0.25, 0.18, 0.2, 0, true);
}

export function extinguisher(g: Pen, x: number, z: number) {
  if (!g.hi) return;
  g.m(PAINT, 0x9a3a30, 0.4).lathe([[0.09, 0], [0.09, 0.5], [0.05, 0.58], [0, 0.6]], x, 0, z, 8, { ao: (v) => 0.6 + 0.4 * v });
  g.m(PAINT, BLACK).cbox(x, 0.58, z, 0.16, 0.08, 0.05);
}

/** Flight case with aluminium edging. */
export function flightCase(g: Pen, x: number, y: number, z: number, w = 1.0, h = 0.7, d = 0.6) {
  g.m(PAINT, BLACK, 0.6).cbox(x, y + 0.08, z, w, h - 0.08, d, 0, true, 0.7);
  if (!g.hi) return;
  alu(g);
  for (const yy of [0.08, h * 0.75, h - 0.03]) g.cbox(x, y + yy, z, w + 0.015, 0.035, d + 0.015);
  for (const i of [-1, 1]) for (const j of [-1, 1]) { g.cbox(x + (i * w) / 2, y + 0.08, z + (j * d) / 2, 0.04, h - 0.08, 0.04); g.m(RUBBER, 0x1a1a1a).cbox(x + i * w * 0.4, y, z + j * d * 0.35, 0.08, 0.08, 0.08); alu(g); }
  for (const i of [-0.25, 0.25]) g.cbox(x + i * w, y + h * 0.68, z + d / 2, 0.08, 0.12, 0.03);
}

export function cable(g: Pen, a: V3, b: V3, w = 0.05, sag = 0, col = 0x3a3c40) {
  g.m(WIRE, col);
  if (!sag) { g.wire(a, b, w); return; }
  const n = g.n(6, 3), L = len(sub(b, a));
  let p = a;
  for (let i = 1; i <= n; i++) { const t = i / n, q = up(mix(a, b, t), -sag * L * 4 * t * (1 - t)); g.wire(p, q, w); p = q; }
}
