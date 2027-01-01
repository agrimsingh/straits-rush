// Elgin Bridge, modelled from photographs of the 1929 crossing: three low, heavy bowstring ribs in white
// painted concrete that sweep down into square end blocks, plain hangers, a roundel at each crown, portal
// beams with cross bracing, a balustraded footway on corbels outside each outer rib, curved haunches over
// the abutments and globe-cluster lamp standards. The deck stays high enough for the race to pass under.
import type { LocalLightDesc } from '../../render/lighting/shared';
import { A, card, ink } from './atlas';
import { add, at, norm, UP, type Frame, type Soup, type V } from './meshkit';
import { M } from './surface';

export interface ElginLook {
  /** Clear height under the deck over the channel. */
  clear: number;
  /** Crown height above the deck, as a share of the span. */
  rise: number;
  /** Multiplier on rib and hanger thickness. */
  heft: number;
  /** Daylight bounced into the shaded faces. */
  fill: number;
  /** Albedo gain on the white paint. */
  gain: number;
  /** Shade on the underside of the deck. */
  under: number;
  /** Strength of the blue floodlight at night. */
  night: number;
}
export const ELGIN: ElginLook = { clear: 5.0, rise: 0.178, heft: 1, fill: 0.1, gain: 1, under: 0.45, night: 0.2 };

export interface ElginIn {
  f: Frame;
  /** Half width and half length of the crossing. */
  W: number; H: number;
  /** Clear channel along the bridge axis. */
  lo: number; hi: number;
  /** Water edge on each side, in bridge coordinates. */
  bank: [number, number];
  ground: (x: number, z: number) => number;
  fine: boolean;
  g: Soup; cards: Soup; lights: LocalLightDesc[];
  look?: Partial<ElginLook>;
}

const WHITE = 0xf1f0ec, UNDER = 0xb4b2ac, STONE = 0x8f897d, BRONZE = 0x6f6c4c, DARK = 0x2a2a28, BLUE = 0x4f7dff;
const DOWN: V = [0, -1, 0];
const smax = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

export function elgin(o: ElginIn) {
  const { f, g, cards, fine } = o, L = { ...ELGIN, ...o.look };
  const P = (x: number, y: number, z: number) => at(f, x, y, z);
  const X = (k: number): V => [f.x[0] * k, 0, f.x[2] * k], Z = (k: number): V => [f.z[0] * k, 0, f.z[2] * k];
  const use = (id: number, c: number, r = 0.7, m = 0, glow = 0) => g.surf(id, r, m, glow).paint(c);
  /** White painted concrete. `wash` is the night floodlight (spread for contrast), `fill` scales the bounced daylight. */
  let tone = 1;
  const white = (wash = 0.5, fill = 1, c = WHITE, k = 1) => g.surf(M.wash, 0.75, L.fill * fill, Math.pow(wash, 1.6) * L.night).paint(c, L.gain * k * tone);
  const blk = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, k0 = 1, k1 = 1) => g.box(f, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), k0, k1);
  const light = (p: V, color: number, preset: LocalLightDesc['preset'], range: number, gain = 1) => o.lights.push({ position: { x: p[0], y: p[1], z: p[2] }, color, preset, range, gain });

  // ---- Layout. The span centres on the water where the channel allows.
  const reach = Math.max(Math.abs(o.lo), Math.abs(o.hi));
  const half = Math.min(o.H - 2, Math.max(reach + 5, (o.bank[1] - o.bank[0]) / 2 + 0.5));
  const mid = Math.max(-1.5, Math.min(1.5, (o.bank[0] + o.bank[1]) / 2));
  const A0 = half; // abutment face from the middle
  const S = A0 + 1.5; // end of each rib
  const W = o.W + 0.8, ribX = o.W - 1.9, ribT = 1.25 * L.heft;
  const top0 = L.clear + 1.45, camber = 0.35;
  const deck = (z: number) => { const u = Math.min(1, Math.abs(z - mid) / A0); return top0 + camber * (1 - u * u); };
  // Both edges are curves fitted to a square-on photograph, in shares of the half span.
  const K = S * (L.rise / 0.178), crown = 0.355 * K, endH = 0.072 * K;
  const ext = (z: number) => smax(crown * (1 - Math.pow(Math.abs(z - mid) / (S * 0.957), 1.91)), endH, 0.07 * S);
  const ci = crown - 0.063 * K * L.heft, Si = S * (0.82 - 0.04 * (L.heft - 1));
  const intr = (z: number) => ci * (1 - Math.pow(Math.abs(z - mid) / Si, 1.85));
  const pitch = 0.143 * S;
  const hangers: number[] = [];
  for (let i = 0; ; i++) { const d = (i + 0.5) * pitch; if (intr(mid + d) < 1.2) break; hangers.unshift(mid - d); hangers.push(mid + d); }

  /** Stations along the span, denser near the ends. */
  const N = fine ? 56 : 36;
  const zs: number[] = [];
  for (let i = 0; i <= N; i++) { const t = (i / N) * 2 - 1; zs.push(mid + S * Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.25))); }

  /** Sweep a strip between two edges along the stations. */
  type Edge = (z: number) => [number, number];
  const sweep = (list: number[], a: Edge, b: Edge, out: V | ((z: number) => V), ka = 1, kb = 1, smoothN?: (z: number) => V) => {
    for (let i = 0; i < list.length - 1; i++) {
      const z0 = list[i], z1 = list[i + 1], a0 = a(z0), a1 = a(z1), b0 = b(z0), b1 = b(z1);
      const n = smoothN ? [smoothN(z0), smoothN(z1), smoothN(z1), smoothN(z0)] : undefined;
      g.face([P(a0[0], a0[1], z0), P(a1[0], a1[1], z1), P(b1[0], b1[1], z1), P(b0[0], b0[1], z0)], typeof out === 'function' ? out((z0 + z1) / 2) : out, [ka, ka, kb, kb], undefined, n);
    }
  };
  const slopeN = (h: (z: number) => number, sg: number) => (z: number): V => { const d = (h(z + 0.2) - h(z - 0.2)) / 0.4; return norm(add(Z(-d * sg), [0, sg, 0])); };

  // ---- Ribs
  const yT = (z: number) => deck(z) + ext(z), yB = (z: number) => deck(z) + Math.max(-0.3, intr(z));
  const open = zs.filter((z) => intr(z) > -0.3);
  for (const xc of [-ribX, 0, ribX]) {
    const t = ribT / 2, wash = xc === 0 ? 0.7 : 0.4;
    tone = xc === 0 ? 0.86 : 1;
    white(0.25, 0.3); sweep(zs, (z) => [xc - t, yT(z)], (z) => [xc + t, yT(z)], UP, 1, 1, slopeN(yT, 1));
    white(1.3, 0.5); sweep(open, (z) => [xc - t, yB(z)], (z) => [xc + t, yB(z)], DOWN, 0.62, 0.62, slopeN(yB, -1));
    for (const sg of [-1, 1]) {
      const xf = xc + sg * t, out = X(sg), w = xc !== 0 && sg === Math.sign(xc) ? 0.55 : 0.8;
      white(w); sweep(zs, (z) => [xf, yB(z)], (z) => [xf, yT(z)], out, 0.9, 1);
      // Raised mouldings along both edges leave a recessed panel between them.
      const lip = 0.07, band = 0.3, xm = xf + sg * lip;
      const mT = (z: number) => yT(z), mT2 = (z: number) => yT(z) - band;
      white(w); sweep(zs, (z) => [xm, mT2(z)], (z) => [xm, mT(z)], out);
      sweep(zs, (z) => [xf, mT(z)], (z) => [xm, mT(z)], UP);
      white(w * 1.2, 0.8); sweep(zs, (z) => [xf, mT2(z)], (z) => [xm, mT2(z)], DOWN, 0.6, 0.6);
      const mB = (z: number) => yB(z), mB2 = (z: number) => yB(z) + band;
      white(w * 1.6); sweep(open, (z) => [xm, mB(z)], (z) => [xm, mB2(z)], out);
      sweep(open, (z) => [xf, mB2(z)], (z) => [xm, mB2(z)], UP);
      sweep(open, (z) => [xf, mB(z)], (z) => [xm, mB(z)], DOWN, 0.85, 0.85);
      // A thin shadow line under the upper moulding keeps the panel readable at distance.
      white(w, 0.7); sweep(zs, (z) => [xf + sg * 0.015, mT2(z) - 0.09], (z) => [xf + sg * 0.015, mT2(z)], out, 0.62, 0.62);
      // Crown block with a roundel.
      const cw = pitch * 0.36, y0 = yB(mid) - 0.05, y1 = yT(mid) + 0.03;
      white(w); blk(xf, xf + sg * 0.12, y0, y1, mid - cw, mid + cw);
      const c = P(xf + sg * 0.12, (y0 + y1) / 2, mid), n = fine ? 20 : 12, R = Math.min(0.55, (y1 - y0) * 0.34);
      const disc = (r: number, d: number, k: number) => { const cc = add(c, out, d); for (let i = 0; i < n; i++) { const q = (j: number) => { const a = (j / n) * Math.PI * 2; return add(add(cc, Z(Math.cos(a) * r), 1), UP, Math.sin(a) * r); }; g.tri(cc, q(i), q(i + 1), out, k); } };
      disc(R + 0.06, 0.015, 0.7); disc(R, 0.04, 1.02);
      if (fine) g.torus(add(c, out, 0.04), out, R, 0.05, 20, 4);
    }
    white(wash); blk(xc - t, xc + t, yB(mid) - 0.05, yT(mid) + 0.03, mid - pitch * 0.36, mid + pitch * 0.36);
    // Hangers with a small capital under the rib.
    const hw = 0.0125 * S * L.heft, hd = 0.3 * L.heft;
    for (const z of hangers) {
      const y0 = deck(z), y1 = yB(z) + 0.25;
      white(1.05, 1.0); blk(xc - hd, xc + hd, y0, y1, z - hw, z + hw, 0.85, 0.92);
      white(0.8); blk(xc - hd - 0.08, xc + hd + 0.08, y1 - 0.6, y1, z - hw - 0.1, z + hw + 0.1, 0.8, 0.85);
      blk(xc - hd - 0.08, xc + hd + 0.08, y0, y0 + 0.45, z - hw - 0.1, z + hw + 0.1, 0.85, 0.95);
    }
    // Square end blocks with a bronze medallion facing the approach.
    for (const sg of [-1, 1]) {
      const z1 = mid + sg * S, z0 = z1 - sg * 1.7, y0 = deck(z1), y1 = y0 + endH + 0.12, e = t + 0.12;
      white(0.6); blk(xc - e, xc + e, y0 - 0.4, y1, z0, z1 + sg * 0.1, 0.88, 1);
      white(0.5, 0.6); blk(xc - e - 0.08, xc + e + 0.08, y1, y1 + 0.16, z0 - sg * 0.08, z1 + sg * 0.18);
      const c = P(xc, y0 + endH * 0.55, z1 + sg * 0.12), out = Z(sg);
      use(M.metal, DARK, 0.5, 0.4);
      for (let i = 0; i < 8; i++) { const q = (j: number) => { const a = (j / 8) * Math.PI * 2 + 0.39; return add(add(c, X(Math.cos(a) * 0.36), 1), UP, Math.sin(a) * 0.36); }; g.tri(c, q(i), q(i + 1), out); }
      lamp(P(xc, y1 + 0.16, z1 - sg * 0.75), xc === 0 ? 8 : 4);
      if (xc !== 0) light(P(xc, y1 + 4, z1), 0xffd0a0, 'street', 16, 0.8);
    }
  }

  tone = 0.85;
  // ---- Portal beams and cross bracing between the ribs
  const high = hangers.filter((z) => intr(z) > 4.6);
  for (const [xa, xb] of [[-ribX, 0], [0, ribX]]) {
    const a = xa + ribT / 2, b = xb - ribT / 2;
    high.forEach((z, i) => {
      const y = yB(z) + 0.75;
      if (i === 0 || i === high.length - 1) { white(0.5, 0.6); blk(a, b, y - 0.45, y + 0.4, z - 0.3, z + 0.3, 0.85, 1); return; }
      white(0.5, 0.6); blk(a, b, y - 0.18, y + 0.18, z - 0.18, z + 0.18, 0.85, 1);
    });
    white(0.45, 0.6);
    for (let i = 0; i + 1 < high.length; i++) {
      const z0 = high[i], z1 = high[i + 1], y0 = yB(z0) + 0.75, y1 = yB(z1) + 0.75;
      g.beam(P(a, y0, z0), P(b, y1, z1), 0.18, 0.18); g.beam(P(b, y0, z0), P(a, y1, z1), 0.18, 0.18);
    }
  }
  tone = 1;

  // ---- Deck
  const inner = ribX + ribT / 2;
  const zA = mid - S - 0.1, zB = mid + S + 0.1;
  const run: number[] = [];
  const M2 = fine ? 32 : 20;
  for (let i = 0; i <= M2; i++) run.push(zA + ((zB - zA) * i) / M2);
  // Haunches curve down into the abutments outside the channel.
  const haunch = (z: number) => {
    const edge = z < mid ? Math.max(0, o.lo - (mid - A0)) : Math.max(0, mid + A0 - o.hi), len = Math.min(3.6, edge);
    const d = A0 - Math.abs(z - mid);
    if (len < 0.5 || d >= len) return 0;
    const u = 1 - Math.max(0, d) / len;
    return 1.4 * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
  };
  const fineRun: number[] = [];
  for (let z = zA; z < zB; z += Math.abs(Math.abs(z - mid) - A0 + 2.5) < 3 ? 0.5 : 2.5) fineRun.push(z);
  fineRun.push(zB);
  const soffit = (z: number) => deck(z) - 1.05 - haunch(z);
  // Carriageways and median.
  use(M.concrete, 0x55565a, 0.9); sweep(run, (z) => [-inner, deck(z)], (z) => [inner, deck(z)], UP);
  use(M.plain, 0xc8c6be, 0.7);
  for (const sg of [-1, 1]) for (let z = zA + 2; z < zB - 4; z += 8) { const x = sg * ribX * 0.5; g.face([P(x, deck(z) + 0.03, z), P(x + 0.14, deck(z) + 0.03, z), P(x + 0.14, deck(z + 3) + 0.03, z + 3), P(x, deck(z + 3) + 0.03, z + 3)], UP); }
  white(0.6, 0.8); sweep(run, (z) => [-1.0, deck(z) + 0.2], (z) => [1.0, deck(z) + 0.2], UP);
  for (const sg of [-1, 1]) sweep(run, (z) => [sg * 1.0, deck(z)], (z) => [sg * 1.0, deck(z) + 0.2], X(sg), 0.8, 0.9);
  // Guard rails along the ribs.
  use(M.metal, 0xa4a8aa, 0.45, 0.4);
  for (const x of [-1.05, 1.05, -ribX + 1.0, ribX - 1.0]) for (const y of fine ? [0.45, 0.7, 0.95] : [0.6, 0.95]) {
    for (let i = 0; i < run.length - 1; i += 4) { const z0 = run[i], z1 = run[Math.min(run.length - 1, i + 4)]; if (intr(z0) < 1 && intr(z1) < 1) continue; g.beam(P(x, deck(z0) + y, z0), P(x, deck(z1) + y, z1), 0.08, 0.08); }
  }
  // Soffit with cross beams under each hanger.
  const cols = 4;
  for (let c = 0; c < cols; c++) {
    const xa = -inner + (2 * inner * c) / cols, xb = xa + (2 * inner) / cols, k = (x: number) => L.under * (0.8 + 0.5 * Math.abs(x / inner));
    white(0.4, 0.3, UNDER); sweep(fineRun, (z) => [xa, soffit(z)], (z) => [xb, soffit(z)], DOWN, k(xa), k(xb));
  }
  // Longitudinal girders divide the soffit into coffers.
  white(0.5, 0.35, UNDER);
  for (const x of [-ribX * 0.66, -ribX * 0.33, 0, ribX * 0.33, ribX * 0.66]) {
    const k = L.under * 1.1, y = (z: number) => soffit(z) - 0.3;
    sweep(run, (z) => [x - 0.2, y(z)], (z) => [x + 0.2, y(z)], DOWN, k, k);
    for (const sg of [-1, 1]) sweep(run, (z) => [x + sg * 0.2, y(z)], (z) => [x + sg * 0.2, soffit(z) + 0.05], X(sg), k, k * 0.8);
  }
  for (const z of hangers) {
    white(0.7, 0.4, UNDER); blk(-inner, inner, deck(z) - 1.45, deck(z) - 1.0, z - 0.3, z + 0.3, L.under * 1.2, L.under * 1.2);
  }
  // Corbels carrying the footway, one under each balustrade post.
  for (let i = 0; (i + 0.5) * pitch < Si; i++) for (const sg of [-1, 1]) for (const e of [-1, 1]) {
    const z = mid + sg * (i + 0.5) * pitch;
    white(1.2, 1.0); blk(e * inner, e * (W - 0.12), deck(z) - 1.15, deck(z) - 0.45, z - 0.33, z + 0.33, 0.85, 0.95);
  }
  for (const sg of [-1, 1]) for (let x = -o.W + 1.5; x < o.W - 1; x += 4) { const z = sg * 9.5; use(M.plain, 0x6f8fd0, 0.4, 0, 1.4); blk(x - 1.1, x + 1.1, deck(z) - 1.12, deck(z) - 1.04, z - 0.15, z + 0.15); }
  light(P(-o.W * 0.5, L.clear - 0.2, 0), 0x6f8fd0, 'flood', 22);
  light(P(o.W * 0.5, L.clear - 0.2, 0), 0x6f8fd0, 'flood', 22);

  for (const e of [-1, 1]) {
    const out = X(e), xi = e * inner, xo = e * W, xr = e * (W - 0.22);
    // Girder face behind the corbels, running into the haunches.
    white(1.0, 0.5); sweep(fineRun, (z) => [xi, soffit(z)], (z) => [xi, deck(z) - 0.4], out, 0.72, 0.62);
    // The haunch carries out under the footway as one curved cheek.
    for (const sg of [-1, 1]) {
      const h = fineRun.filter((z) => (z - mid) * sg > 0 && haunch(z) > 0);
      if (h.length < 2) continue;
      const xh = e * (W - 0.12);
      white(0.8); sweep(h, (z) => [xh, soffit(z)], (z) => [xh, deck(z) - 0.45], out, 0.9, 0.95);
      white(1.0, 0.5); sweep(h, (z) => [xi, soffit(z)], (z) => [xh, soffit(z)], DOWN, 0.6, 0.7);
    }
    // Footway slab, fascia and string course.
    white(1.3, 0.6); sweep(run, (z) => [xi, deck(z) - 0.5], (z) => [xo, deck(z) - 0.5], DOWN, 0.6, 0.75);
    white(0.9); sweep(run, (z) => [xo, deck(z) - 0.5], (z) => [xo, deck(z) + 0.15], out, 0.92, 1);
    white(1.3); sweep(run, (z) => [xo + e * 0.1, deck(z) - 0.08], (z) => [xo + e * 0.1, deck(z) + 0.15], out);
    white(0.8, 1); sweep(run, (z) => [xo, deck(z) - 0.08], (z) => [xo + e * 0.1, deck(z) - 0.08], DOWN, 0.6, 0.6);
    white(0.6, 0.7); sweep(run, (z) => [xo + e * 0.015, deck(z) - 0.2], (z) => [xo + e * 0.015, deck(z) - 0.08], out, 0.65, 0.65);
    use(M.deck, 0xa58f84, 0.85); sweep(run, (z) => [xi, deck(z) + 0.15], (z) => [xo + e * 0.1, deck(z) + 0.15], UP);
    white(0.8); sweep(run, (z) => [xi - e * (ribT + 0.2), deck(z)], (z) => [xi - e * (ribT + 0.2), deck(z) + 0.15], X(-e), 0.8, 0.9);
    sweep(run, (z) => [xi - e * (ribT + 0.2), deck(z) + 0.15], (z) => [xi, deck(z) + 0.15], UP);
    // Balustrade: plinth, handrail, posts over the corbels and close-set balusters.
    const y0 = (z: number) => deck(z) + 0.15;
    const rail = (h0: number, h1: number, w: number, k0 = 0.92) => {
      white(1.3);
      for (const s of [-1, 1]) sweep(run, (z) => [xr + s * w, y0(z) + h0], (z) => [xr + s * w, y0(z) + h1], X(s), k0, 1);
      sweep(run, (z) => [xr - w, y0(z) + h1], (z) => [xr + w, y0(z) + h1], UP);
      if (h0 > 0.1) sweep(run, (z) => [xr - w, y0(z) + h0], (z) => [xr + w, y0(z) + h0], DOWN, 0.7, 0.7);
    };
    rail(0, 0.25, 0.16); rail(0.95, 1.12, 0.2);
    const posts = [zA + 0.3];
    for (let z = mid - (Math.floor((S - 0.8) / pitch - 0.5) + 0.5) * pitch; z < zB - 0.8; z += pitch) if (z > zA + 1) posts.push(z);
    posts.push(zB - 0.3);
    const step = fine ? 0.24 : 0.36, bw = fine ? 0.06 : 0.09;
    for (let i = 0; i < posts.length; i++) {
      const z = posts[i];
      white(1.2); blk(xr - 0.22, xr + 0.22, y0(z), y0(z) + 1.16, z - 0.28, z + 0.28, 0.9, 1);
      if (i + 1 === posts.length) break;
      const a = z + 0.28, b = posts[i + 1] - 0.28, n = Math.max(1, Math.round((b - a) / step));
      white(1.6);
      for (let j = 0; j < n; j++) {
        const q = a + ((j + 0.5) * (b - a)) / n, lo = y0(q) + 0.25, hi = y0(q) + 0.95;
        const c: [number, number][] = [[-bw, -bw], [bw, -bw], [bw, bw], [-bw, bw]];
        for (let k = 0; k < 4; k++) {
          const [p0, p1] = [c[k], c[(k + 1) % 4]], side = p0[0] === p1[0], kk = side ? 0.95 : 0.7;
          g.face([P(xr + p0[0], lo, q + p0[1]), P(xr + p1[0], lo, q + p1[1]), P(xr + p1[0], hi, q + p1[1]), P(xr + p0[0], hi, q + p0[1])], add(X(p0[0] + p1[0]), Z(p0[1] + p1[1])), [kk * 0.85, kk * 0.85, kk, kk]);
        }
      }
    }
    // Name plaque at mid span. Seen from outside, right runs along -z on the +x face.
    const dir = -e, py = deck(mid) - 0.62;
    ink(cards, 0.6, 0.12).paint(0xffffff);
    card(cards, P(xo + e * 0.13, py, mid - dir * 0.9), Z(dir * 1.8), [0, 0.45, 0], A.elgin, 1, undefined, true);
    for (const sg of [-1, 1]) light(P(e * (W + 1.5), deck(0) + 2, mid + sg * S * 0.5), BLUE, 'neon', 24, 0.6);
  }

  // ---- Abutments and approaches
  for (const sg of [-1, 1]) {
    const zf = mid + sg * A0, ze = mid + sg * (S + 0.1), y = deck(ze), wx = W;
    // Weathered footing in the water under a white abutment wall.
    const seat = y - 1.05 - 1.4;
    g.surf(M.ashlar, 0.85).paint(STONE); blk(-wx, wx, -1.5, seat - 0.3, zf, ze, 0.6, 0.95);
    g.surf(M.cast, 0.85, 0.9, 1).paint(0xa39d92); blk(-wx - 0.08, wx + 0.08, seat - 0.3, seat, zf - sg * 0.12, ze, 0.8, 1);
    white(0.8, 0.9, 0xe2e0da); blk(-wx + 0.05, wx - 0.05, seat, y - 0.5, zf + sg * 0.05, ze, 0.85, 0.95);
    white(0.5); blk(-wx, wx, y - 0.5, y, zf, ze);
    use(M.concrete, 0x55565a, 0.9).face([P(-inner, y + 0.01, zf), P(inner, y + 0.01, zf), P(inner, y + 0.01, ze), P(-inner, y + 0.01, ze)], UP);
    // Ramp down to the street, no longer than the crossing it replaces.
    const z1 = sg * (o.H + 15), q = P(0, 0, z1), yb = Math.min(y - 0.5, o.ground(q[0], q[2]) - f.o[1] - 0.1), wr = o.W;
    white(0.1, 0.7, 0xcfcbc2); g.solid([P(-wr, yb - 1.5, ze), P(wr, yb - 1.5, ze), P(wr, yb - 1.5, z1), P(-wr, yb - 1.5, z1)], [P(-wr, y, ze), P(wr, y, ze), P(wr, yb, z1), P(-wr, yb, z1)], 0.75, 1);
    use(M.concrete, 0x55565a, 0.9).face([P(-inner, y + 0.04, ze), P(inner, y + 0.04, ze), P(inner, yb + 0.04, z1), P(-inner, yb + 0.04, z1)], UP);
    white(0.2, 0.8);
    for (const e of [-1, 1]) {
      const xa = e * (wr - 0.4), xb = e * wr, end = ze + (z1 - ze) * 0.6, ye = y + (yb - y) * 0.6;
      g.solid([P(xa, y, ze), P(xb, y, ze), P(xb, ye, end), P(xa, ye, end)], [P(xa, y + 1, ze), P(xb, y + 1, ze), P(xb, ye + 1, end), P(xa, ye + 1, end)], 0.85, 1);
    }
  }

  /** Cast lamp standard: flared foot, tapering column and a cluster of caged globes. */
  function lamp(b: V, globes: number) {
    const n = fine ? 10 : 6;
    const globe = (c: V, r: number) => {
      use(M.plain, 0xe8c49a, 0.4, 0, 1.6).round(c, [[0.02, -r], [r * 0.75, -r * 0.65], [r, 0], [r * 0.75, r * 0.65], [0.02, r]], n);
      use(M.metal, DARK, 0.5, 0.4).torus(c, UP, r * 1.06, 0.035, fine ? 10 : 6, 3); g.torus(c, X(1), r * 1.06, 0.035, fine ? 10 : 6, 3);
    };
    use(M.metal, BRONZE, 0.55, 0.35).round(b, [[0.6, 0], [0.55, 0.15], [0.3, 0.35], [0.2, 0.8], [0.14, 1.0], [0.1, 3.6], [0.14, 3.7], [0.05, 3.9]], n);
    const tiers = globes > 4 ? [2.7, 3.4] : [3.3];
    for (const h of tiers) for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + (h < 3 ? 0.78 : 0), d = add(X(Math.cos(a)), Z(Math.sin(a))), hub = add(b, UP, h), c = add(add(hub, d, 0.7), UP, 0.15);
      use(M.metal, BRONZE, 0.55, 0.35).tube(add(hub, UP, -0.2), add(c, UP, -0.2), 0.04, 0.04, 4);
      globe(c, 0.23);
    }
    globe(add(b, UP, 4.15), 0.28);
  }

  return {
    poly: [P(-W, 0, zA), P(W, 0, zA), P(W, 0, zB), P(-W, 0, zB)].map((p) => [p[0], p[2]] as [number, number]),
    top: f.o[1] + top0,
  };
}
