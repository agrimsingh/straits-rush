// Street furniture modelled after photographs of South Canal Road, South Bridge Road and Upper Hokien Street.
import { M, S, scaleHex, type G, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { bike } from '../cross-fit/models';
import { plate, post, roundel } from '../shenton-fit/models';
import type { Fit } from './site';

export { barRail, plate, post, quadTo, roundel, tubeRail } from '../shenton-fit/models';
export { batten } from '../cross-fit/models';

const PRINT = 0xd6d6d6, POLE = 0xa4a7aa, DARK = 0x2a2b2d;
export const SOIL = 0x4a3d30;
/** Index of each street name blade. */
export const NAME = { canal: 0, bridge: 1, north: 2, pickering: 3, upper: 4, chulia: 5, hokien: 6, newBridge: 7 };

/** Double-sided street name blade. */
export function blade(f: Fit, g: G, i: number, y = 3.3, w = 1.6, x = 0, z = 0.12) {
  plate(g, f.img('street', i), x, y, z, w, w / 4, true);
  f.tally('signs');
}
/** Roundel on its own post. */
export function discSign(f: Fit, g: G, name: string, y = 2.6, rad = 0.36, sub?: string) {
  post(g, 0, -0.07, y + rad * 0.8, 0.042);
  roundel(g, f.img(name, 0), 0, y, 0, rad);
  if (sub) plate(g, f.img(sub, 0), 0, y - rad - 0.42, 0, 0.66, 0.33);
  f.tally('signs');
}
/** Rectangular sign on one post. */
export function plateSign(f: Fit, g: G, name: string, w: number, h: number, y = 2.2, two = false) {
  post(g, 0, -0.07, y + h - 0.05, 0.045);
  plate(g, f.img(name, 0), 0, y, 0, w, h, two);
  f.tally('signs');
}
/** Board on two posts with stiffening channels behind. */
export function board(f: Fit, g: G, name: string, w: number, h: number, y = 2.4, lift = 0) {
  for (const x of [-w * 0.3, w * 0.3]) {
    post(g, x, -0.1, y + h - 0.08, 0.06);
    g.m(M.paint, DARK, 0, 0.5).cyl(x, 0, -0.1, 0.064, 0.6, 10, 0.064, false);
  }
  plate(g, f.img(name, 0), 0, y, 0, w, h);
  // Retroreflective sheeting stays readable in tree shade.
  if (lift) g.img(f.img(name, 0), lift, S.screen, PRINT).panel(-w / 2, y, w / 2, y + h, 0.008);
  f.tally('signs');
}
/** Triangular warning sign; `down` turns it point down. */
export function triangle(g: G, r: Rect, x: number, y: number, z: number, s = 0.45, down = false) {
  const h = s * 1.75;
  const P: [number, number][] = down ? [[x, y], [x + s, y + h], [x - s, y + h]] : [[x - s, y], [x + s, y], [x, y + h]];
  g.m(M.aluminium, 0x74777a).prism(P, z - 0.025, z, true);
  g.img(r, 0.12, S.atlas, PRINT);
  const uv = down ? [[0.5, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [0.5, 1]];
  P.forEach(([px, py], i) => g.v(px, py, z + 0.004, 0, 0, 1, r[0] + (r[2] - r[0]) * uv[i]![0]!, r[1] + (r[3] - r[1]) * uv[i]![1]!));
  g.b.tri(g.b.n - 3, g.b.n - 2, g.b.n - 1);
}
export function triSign(f: Fit, g: G, name: string, y = 2.3, down = false) {
  post(g, 0, -0.07, y + 0.7, 0.042);
  triangle(g, f.img(name, 0), 0, y, 0, 0.45, down);
  f.tally('signs');
}
/** Two crossed name blades over a turn-right roundel (kartaview-1877562937-f165). */
export function crossBlades(f: Fit, g: G, a: number, b: number, sign: string, y = 2.5) {
  post(g, 0, 0, y + 1.45, 0.055);
  roundel(g, f.img(sign, 0), 0, y, 0.08, 0.42);
  blade(f, g, a, y + 0.55, 2.0, 0.75, 0.08);
  g.in(g.f.at(0, 0, 0, 0.3), () => blade(f, g, b, y + 1.1, 1.7, -0.65, 0.08));
}

/** One signal head: a black housing with hooded aspects on a backing board. */
function head(f: Fit, g: G, aspects: string[]) {
  const n = aspects.length, H = n * 0.3 + 0.06;
  g.m(M.paint, 0x1c1d1f, 0, 0.5).bx(-0.23, -0.06, -0.03, 0.23, H + 0.06, 0, 0);
  g.m(M.paint, 0xc8c8c0, 0, 0.5);
  g.panel(-0.22, -0.05, 0.22, -0.02, 0.004); g.panel(-0.22, H + 0.02, 0.22, H + 0.05, 0.004);
  g.panel(-0.22, -0.05, -0.19, H + 0.05, 0.004); g.panel(0.19, -0.05, 0.22, H + 0.05, 0.004);
  g.m(M.paint, 0x232426, 0, 0.5).bx(-0.15, 0, 0, 0.15, H, 0.2, 32);
  aspects.forEach((k, i) => {
    const cy = H - 0.18 - i * 0.3, lit = k !== 'dark';
    g.m(M.paint, 0x1c1d1f, 0, 0.5);
    g.in(g.f.tilt(0, cy, 0.2, Math.PI / 2), () => g.lathe(0, 0, 0, [[0.13, 0], [0.13, 0.14]], 10, { a0: Math.PI * 0.95, a1: Math.PI * 2.05 }));
    g.img(f.img(k, 0), lit ? 2.6 : 0, lit ? S.screen : S.atlas, lit ? 0x80ffb0 : 0xffffff);
    if (k === 'stop') g.panel(-0.12, cy - 0.12, 0.12, cy + 0.12, 0.205);
    else g.disc(0, cy, 0.205, 0.115, 14);
  });
}
const GO = ['dark', 'dark', 'green'];
function foot(f: Fit, g: G, r: number) {
  g.m(M.concrete, 0x8a8782).cyl(0, -0.2, 0, r + 0.12, 0.3, 10);
  g.m(M.paint, DARK, 0, 0.5).cyl(0, 0.1, 0, r + 0.006, 0.8, 10, r + 0.004, false);
  f.blob(g.f, 0, 0, 0.3, 0.3, 0.35);
}
function walkHead(f: Fit, g: G, turn: number, y = 2.3) {
  g.in(g.f.at(0, 0, 0, turn), () => {
    g.in(g.f.at(0, y, 0.12), () => head(f, g, ['stop', 'dark']));
    g.m(M.paint, 0x8a8d90).box(0, 1.05, 0.12, 0.14, 0.22, 0.08);
    g.img(f.img('button', 0), 0, S.atlas, PRINT).panel(-0.06, 1.07, 0.06, 1.25, 0.163);
  });
}

/** Slim grey signal pole. `dir` is the sign of local x toward the road. */
export function signal(f: Fit, g: G, dir: number, o: { name?: number; sign?: string; k?: number; y?: number } = {}) {
  const y = o.y ?? 2.5, k = o.k ?? 1.15, top = y + 1.0 * k + (o.name === undefined ? 0.3 : 0.7);
  foot(f, g, 0.07);
  g.m(M.paint, POLE, 0, 0.45).cyl(0, 0.1, 0, 0.07, top - 0.1, 10, 0.06);
  g.in(g.f.at(0, y, 0.1, 0, k), () => head(f, g, GO));
  walkHead(f, g, dir * Math.PI / 2, y - 0.1);
  if (o.sign) roundel(g, f.img(o.sign, 0), -dir * 0.5, y + 0.5, 0.05, 0.32);
  if (o.name !== undefined) blade(f, g, o.name, y + 1.0 * k + 0.2, 1.8, dir * 0.5);
  f.tally('signals');
}

/**
 * The cranked signal column at Pickering Street: a thick grey tube that steps sideways toward the road
 * and carries the head and name blade above the step (kartaview-1877719897-f211).
 */
export function cranked(f: Fit, g: G, dir: number, name: number, y = 2.7, k = 1.2) {
  const o = dir * 0.8, r = 0.08, top = y + k + 0.75;
  foot(f, g, r);
  g.m(M.paint, POLE, 0, 0.45).tube([[0, 0.1, 0], [0, y - 0.75, 0], [o * 0.04, y - 0.6, 0], [o * 0.18, y - 0.5, 0], [o * 0.82, y - 0.5, 0], [o * 0.96, y - 0.4, 0], [o, y - 0.25, 0], [o, top, 0]], r, 10, true);
  g.in(g.f.at(o, y, 0.12, 0, k), () => head(f, g, GO));
  walkHead(f, g, dir * Math.PI / 2, Math.max(1.9, y - 1.5));
  blade(f, g, name, y + k + 0.22, 2.1, o + dir * 0.3, 0.14);
  f.tally('signals');
}

/** Slim curved mast arm reaching `arm` metres over the road, with a head near its tip and one on the column. */
export function mastArm(f: Fit, g: G, dir: number, arm: number, o: { H?: number; name?: number; k?: number; low?: number; sign?: string; high?: boolean } = {}) {
  const H = o.H ?? 6.6, k = o.k ?? 1.2, R = 1.8, low = o.low ?? 2.6;
  foot(f, g, 0.11);
  const pts: V[] = [[0, 0.1, 0], [0, H * 0.5, 0]];
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push([dir * R * (1 - Math.cos(a)), H - R + R * Math.sin(a), 0]); }
  pts.push([dir * (R + (arm - R) * 0.5), H + 0.12, 0], [dir * arm, H + 0.25, 0]);
  g.m(M.paint, POLE, 0, 0.45).tube(pts, (t) => 0.11 - 0.06 * t, 10, true);
  const hx = dir * (arm - 0.5);
  g.m(M.paint, 0x6a6d70).box(hx, H + 0.1, 0.06, 0.08, 0.2, 0.14, 0);
  g.in(g.f.at(hx, H + 0.2 - 0.55 * k, 0.14, 0, k), () => head(f, g, GO));
  g.in(g.f.at(0, low, 0.14, 0, k * 0.95), () => head(f, g, GO));
  walkHead(f, g, dir * Math.PI / 2, low - 0.2);
  if (o.name !== undefined) {
    if (o.high) blade(f, g, o.name, H - 0.2, 2.4, dir * (arm * 0.5), 0.12);
    else blade(f, g, o.name, low + k + 0.25, 1.8, dir * 0.6, 0.16);
  }
  if (o.sign) roundel(g, f.img(o.sign, 0), dir * (arm * 0.55), H + 0.1, 0.12, 0.42);
  f.tally('masts');
}

/** Stout grey stump bollard with a domed top, as at the Pickering Street crossing. */
export function stump(f: Fit, g: G, x = 0, z = 0) {
  g.m(M.concrete, 0x84868a).lathe(x, -0.1, z, [[0.15, 0], [0.15, 0.74], [0.13, 0.82], [0.085, 0.88], [0, 0.9]], 12, { ao: (t) => 0.6 + 0.4 * t });
  f.blob(g.f, x, z, 0.3, 0.3, 0.35);
  f.tally('bollards');
}
/** Red pillar hydrant on a concrete pad. */
export function hydrant(f: Fit, g: G) {
  g.m(M.concrete, 0x8e8b85).box(0, -0.1, 0, 0.6, 0.16, 0.6);
  g.m(M.paint, 0xb02a20, 0, 0.4).lathe(0, 0.05, 0, [[0.17, 0], [0.17, 0.06], [0.12, 0.1], [0.12, 0.62], [0.15, 0.64], [0.15, 0.7], [0.11, 0.8], [0.04, 0.86], [0, 0.87]], 12, { ao: (t) => 0.6 + 0.4 * t });
  g.m(M.paint, 0xc8a030, 0, 0.45);
  for (const s of [-1, 1]) g.rod([s * 0.08, 0.55, 0], [s * 0.22, 0.55, 0], 0.065, 8);
  g.rod([0, 0.55, 0.08], [0, 0.55, 0.22], 0.075, 8);
  f.tally('hydrants');
}

/** Utility cabinet on a concrete plinth: separate doors, rain hood, louvres and a warning label. */
export function cabinet(f: Fit, g: G, w = 0.9, h = 1.2, d = 0.5, hex = 0x8e9296, meter = false) {
  const y0 = 0.12, z = d / 2;
  g.m(M.concrete, 0x8a8782).cbox(0, -0.15, 0, w + 0.14, y0 + 0.15, d + 0.14, 0.02, 0.7);
  g.m(M.paint, scaleHex(hex, 0.8), 0, 0.5).cbox(0, y0, 0, w, h, d, 0.015, 0.7);
  g.m(M.paint, hex, 0, 0.5).cbox(0, y0 + h, 0.01, w + 0.06, 0.06, d + 0.08, 0.02);
  const n = w > 0.75 ? 2 : 1, dw = (w - 0.06) / n;
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + 0.03 + i * dw + 0.008, x1 = x0 + dw - 0.016, xm = (x0 + x1) / 2;
    g.m(M.paint, hex, 0, 0.5).bx(x0, y0 + 0.05, z, x1, y0 + h - 0.05, z + 0.015, 32, 0.8);
    g.m(M.paint, scaleHex(hex, 0.7));
    for (let k = 0; k < 4; k++) { const y = y0 + 0.14 + k * 0.05; g.quad([xm - dw * 0.3, y, z + 0.03], [xm + dw * 0.3, y, z + 0.03], [xm + dw * 0.3, y + 0.03, z + 0.016], [xm - dw * 0.3, y + 0.03, z + 0.016], 0.5, 1); }
    g.metal(0x55585a, 0.4).box(n === 2 ? (i ? x0 + 0.05 : x1 - 0.05) : x1 - 0.06, y0 + h * 0.5, z + 0.025, 0.025, 0.14, 0.025);
    const s = meter && i === 0 ? 0.26 : 0.16;
    if (i === 0) g.img(f.img(meter ? 'meter' : 'warn', 0), 0, S.atlas, PRINT).panel(xm - s / 2, y0 + h - 0.16 - s * 1.33, xm + s / 2, y0 + h - 0.16, z + 0.019);
  }
  f.blob(g.f, 0, 0, w, d, 0.45);
  f.tally('cabinets');
}

/** Belisha beacon: banded post, amber globe and a crossing sign on the road side. */
export function beacon(f: Fit, g: G, dir: number) {
  g.m(M.concrete, 0x8a8782).cyl(0, -0.1, 0, 0.14, 0.18, 10);
  for (let i = 0; i < 9; i++) g.m(M.paint, i % 2 ? 0x1c1c1c : 0xd0a820, 0, 0.5).cyl(0, 0.05 + i * 0.3, 0, 0.055, 0.3, 10, 0.055, false);
  g.m(M.paint, 0x1c1c1c).cyl(0, 2.75, 0, 0.09, 0.08, 10, 0.12);
  g.m(S.gloss, 0xf0a020, 1.2, 0.3).ball(0, 3.0, 0, 0.2, 12);
  g.m(M.aluminium, 0x8a8d90).bx(Math.min(0, dir * 0.5), 2.2, -0.05, Math.max(0, dir * 0.5), 2.25, -0.02, 0);
  plate(g, f.img('cross', 0), dir * 0.48, 1.85, 0.01, 0.8, 0.8);
  f.tally('beacons');
}

/** Black lamp standard with three opal globes on curved arms, as in the beds by Chinatown Point. */
export function globes(f: Fit, g: G, H = 3.7) {
  g.m(M.paint, 0x26282a, 0, 0.5).lathe(0, -0.1, 0, [[0.16, 0], [0.16, 0.3], [0.11, 0.45], [0.1, 1.0], [0.07, 1.1], [0.055, H]], 10);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5;
    g.m(M.paint, 0x26282a, 0, 0.5).tube([[0, H - 0.45, 0], [c * 0.5, H - 0.42, s * 0.5], [c * 0.9, H - 0.3, s * 0.9], [c, H - 0.1, s]], 0.03, 5);
    g.cyl(c, H - 0.12, s, 0.06, 0.1, 8, 0.11);
    g.m(S.gloss, 0xf2e6c8, 0.5, 0.3).ball(c, H + 0.16, s, 0.23, 12);
  }
  f.lamp(g.f.p(0, H, 0.4), 0xffe8cc, 14, 10);
  f.tally('globes');
}

/** Convex traffic mirror at the mouth of the service lane. */
export function mirror(f: Fit, g: G, y = 2.6) {
  post(g, 0, -0.1, y + 0.2, 0.04);
  g.in(g.f.tilt(0, y, 0, 0.15), () => roundel(g, f.img('mirror', 0), 0, 0, 0, 0.34));
  f.tally('signs');
}

/** Slim mast leaning over the walk with a cluster of floodlights, as along the forecourts on South Canal Road. */
export function floodMast(f: Fit, g: G, H = 8.5, lean = 0.9) {
  g.m(M.concrete, 0x8a8782).cyl(0, -0.2, 0, 0.26, 0.35, 10);
  g.m(M.paint, 0xc4c6c8, 0, 0.4).tube([[0, 0.1, 0], [0, H * 0.5, lean * 0.5], [0, H, lean]], (t) => 0.14 - 0.06 * t, 10, true);
  g.bx(-1.0, H - 0.12, lean - 0.05, 1.0, H - 0.02, lean + 0.05, 0);
  for (const x of [-0.84, -0.28, 0.28, 0.84]) g.in(g.f.at(x, H, lean, x * 0.5).tilt(0, 0, 0, 0.5), () => {
    g.m(M.paint, 0xa4a6a8, 0, 0.45).bx(-0.21, 0, -0.12, 0.21, 0.36, 0.1, 0);
    g.glow(0xfff2dc, 3).panel(-0.17, 0.04, 0.17, 0.32, 0.105);
  });
  f.tally('floodMasts');
}

/** Tall street light with a long curved arm toward +z. */
export function streetLight(f: Fit, g: G, H = 10, arm = 3.2) {
  g.m(M.paint, DARK, 0, 0.5).cyl(0, -0.2, 0, 0.13, 1.2, 10);
  const pts: V[] = [[0, 0.9, 0], [0, H - 2.5, 0]];
  for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push([0, H - 2.5 + 2.5 * Math.sin(a), 2.2 * (1 - Math.cos(a))]); }
  pts.push([0, H + 0.05, arm]);
  g.m(M.paint, 0xa8aaac, 0, 0.45).tube(pts, (t) => 0.12 - 0.07 * t, 8);
  g.m(M.paint, 0x8a8c8e, 0, 0.45).bx(-0.16, H - 0.02, arm - 0.1, 0.16, H + 0.1, arm + 0.7, 0);
  g.glow(0xfff0d8, 4).under(-0.12, arm, 0.12, arm + 0.62, H - 0.03);
  f.tally('lights');
}

/** Bare white flagpole with a halyard. */
export function flagpole(f: Fit, g: G, H = 12) {
  g.m(M.granite, 0x9a9894).box(0, -0.2, 0, 0.6, 0.4, 0.6);
  g.m(M.paint, 0xd0d2d2, 0, 0.4).cyl(0, 0.2, 0, 0.1, H, 10, 0.05);
  g.metal(0xb0a080, 0.4).ball(0, H + 0.3, 0, 0.1, 8);
  g.flat(0x8a8a88).rod([0.12, 1.5, 0], [0.08, H, 0], 0.012, 3);
  f.tally('flagpoles');
}

/** Hoop stands with parked bicycles along local x. */
export function bikes(f: Fit, g: G, n: number) {
  for (let i = 0; i < n; i++) {
    const px = (i - (n - 1) / 2) * 0.85;
    g.m(M.paint, 0xa8acb0, 0, 0.35).tube([[px, 0, -0.35], [px, 0.65, -0.35], [px, 0.78, -0.22], [px, 0.78, 0.22], [px, 0.65, 0.35], [px, 0, 0.35]], 0.025, 5);
    if (f.rng.p(0.8)) bike(g, px + 0.12, 0, f.rng.pick([0x9aa830, 0x3a7ab0, 0x2a2a2a, 0xb0602a, 0x8a8c8e]));
  }
  f.tally('bikes', n);
}

/** Litter bin. */
export function bin(f: Fit, g: G, hex = 0x2f4a3a) {
  g.m(M.paint, hex, 0, 0.5).lathe(0, -0.05, 0, [[0.24, 0], [0.27, 0.1], [0.27, 0.75], [0.2, 0.77], [0.2, 0.88], [0.28, 0.9], [0.26, 0.98], [0.12, 1.04], [0, 1.05]], 12, { ao: (t) => 0.6 + 0.4 * t });
  f.blob(g.f, 0, 0, 0.5, 0.5, 0.4);
  f.tally('bins');
}
