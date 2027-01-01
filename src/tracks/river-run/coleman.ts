// Coleman Bridge, modelled from photographs of the 1990 crossing: twin concrete decks with an open
// slot between them, three shallow segmental arches on smooth soffits, rounded pier noses under
// half-octagonal heads with recessed panels, wheel-and-saltire iron balustrades over planted ledges,
// black multi-lantern lamp standards, mural-lined pedestrian underpasses and LED strips.
import type { LocalLightDesc } from '../../render/lighting/shared';
import { A, card, clump, ink, MURALS, span } from './atlas';
import { add, at, cross, mix, norm, sub, UP, type Frame, type Soup, type V } from './meshkit';
import { M } from './surface';

export interface ColemanIn {
  f: Frame; c: [number, number]; d: [number, number]; skew: number;
  /** Half width of the whole crossing. */
  W: number; top: number;
  /** Clear channel along the bridge axis. */
  lo: number; hi: number;
  /** Water edge on each side, in bridge coordinates. */
  bank: [number, number];
  ground: (x: number, z: number) => number;
  fine: boolean;
  g: Soup; cards: Soup; lights: LocalLightDesc[];
}

const PIER = 0xc9c3b6, FACE = 0xb3ab9d, SOFFIT = 0xa39c90, LEDGE = 0x8f897e, HEAD = 0x9a948a, PANEL = 0xc4bfb5, RAIL = 0x6c7a88, IRON = 0x1d1e20, LED = 0x9a78ff;

export function coleman(o: ColemanIn) {
  const { f, W, top, g, cards, fine } = o;
  const P = (x: number, y: number, z: number) => at(f, x, y, z);
  const X = (k: number): V => [f.x[0] * k, 0, f.x[2] * k], Z = (k: number): V => [f.z[0] * k, 0, f.z[2] * k];
  const DOWN: V = [0, -1, 0];
  let seed = 1990;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cast = (c: number, sky = 1, k = 1) => g.surf(M.cast, 0.85, sky).paint(c, k);
  /** Cast concrete without pour joints, for the superstructure. */
  const plainCast = (c: number, sky = 1, k = 1) => g.surf(M.cast, 0.85, sky, 1).paint(c, k);
  const soff = (c: number, sky = 0.6, k = 1) => g.surf(M.soffit, 0.85, sky).paint(c, k);
  const use = (id: number, c: number, r = 0.7, m = 0, glow = 0) => g.surf(id, r, m, glow).paint(c);
  const light = (p: V, color: number, preset: LocalLightDesc['preset'], range: number, gain = 1) => o.lights.push({ position: { x: p[0], y: p[1], z: p[2] }, color, preset, range, gain });

  /** Axis-aligned block in bridge coordinates. */
  const blk = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, k0 = 1, k1 = 1) => g.box(f, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), k0, k1);

  const G = 1.3; // half width of the slot between the decks
  const decks: [number, number, number][] = [[-W, -G, -1], [G, W, 1]];
  const T = 2.4; // pier thickness
  const crown = top - 0.95, spring = Math.max(4.55, top - 2.6);
  const mid = (o.lo + o.hi) / 2;
  const ledgeY = top - 0.75;

  // ---- Layout along the axis: channel, piers, side spans, underpass, abutment
  interface Side { sg: number; pier: number; edge: number; u0: number; u1: number; end: number; floor: number }
  const sides: Side[] = [-1, 1].map((sg, i) => {
    const inner = sg < 0 ? o.lo : o.hi, pier = inner + sg * T / 2;
    const edge = sg * Math.max(Math.abs(o.bank[i]), Math.abs(inner) + T + 5);
    const u0 = edge + sg * 0.8, u1 = u0 + sg * 4.2;
    const q = P(0, 0, u1 + sg * 2), gy = o.ground(q[0], q[2]) - f.o[1];
    return { sg, pier, edge, u0, u1, end: u1 + sg * 1.5, floor: Math.min(gy + 0.12, top - 3.6) };
  });
  const zA = sides[0].end, zB = sides[1].end;

  /** One arched span between z0 and z1 across a deck. */
  const arch = (x0: number, x1: number, e: number, z0: number, z1: number, ys: number, yc: number, main: boolean) => {
    const L = z1 - z0, rise = yc - ys, R = (L * L / 4 + rise * rise) / (2 * rise), half = Math.asin(Math.min(1, L / 2 / R));
    const N = main ? (fine ? 28 : 16) : (fine ? 12 : 8), zc = (z0 + z1) / 2;
    const pt = (i: number) => { const a = -half + (2 * half * i) / N; return { z: zc + R * Math.sin(a), y: yc - R + R * Math.cos(a), n: norm(add(Z(-Math.sin(a)), [0, -Math.cos(a), 0])) }; };
    const xo = e > 0 ? x1 : x0, xi = e > 0 ? x0 : x1;
    const cols = fine ? 4 : 2;
    for (let i = 0; i < N; i++) {
      const a = pt(i), b = pt(i + 1);
      for (let c = 0; c < cols; c++) {
        const u0 = c / cols, u1 = (c + 1) / cols, xa = xo + (xi - xo) * u0, xb = xo + (xi - xo) * u1;
        soff(SOFFIT, 0.75 - 0.3 * Math.sin(Math.PI * (u0 + u1) / 2));
        const k = (p: { z: number }) => 0.82 + 0.18 * Math.sin((Math.PI * (p.z - z0)) / L);
        g.face([P(xa, a.y, a.z), P(xb, a.y, a.z), P(xb, b.y, b.z), P(xa, b.y, b.z)], DOWN, [k(a), k(a), k(b), k(b)], [[xa, a.z], [xb, a.z], [xb, b.z], [xa, b.z]], [a.n, a.n, b.n, b.n]);
      }
      // Spandrels: the outer one sits back under the planter ledge.
      const yTop = Math.max(ledgeY, yc + 0.3);
      plainCast(FACE).face([P(xo, a.y, a.z), P(xo, b.y, b.z), P(xo, yTop, b.z), P(xo, yTop, a.z)], X(e), [1, 1, 0.7, 0.7]);
      plainCast(FACE, 0.8).face([P(xi, a.y, a.z), P(xi, b.y, b.z), P(xi, top, b.z), P(xi, top, a.z)], X(-e), [0.85, 0.85, 1, 1]);
      // Flexible LED strip just inside the outer edge.
      const xl = xo - e * 0.25;
      use(M.led, LED, 0.5, 0, 2.2).face([P(xl, a.y - 0.03, a.z), P(xl - e * 0.1, a.y - 0.03, a.z), P(xl - e * 0.1, b.y - 0.03, b.z), P(xl, b.y - 0.03, b.z)], DOWN);
    }
  };

  // ---- Decks
  for (const [x0, x1, e] of decks) {
    const xo = e > 0 ? x1 : x0, xi = e > 0 ? x0 : x1;
    arch(x0, x1, e, o.lo, o.hi, spring, crown, true);
    for (const s of sides) {
      const za = s.pier + s.sg * T / 2, zb = s.edge, L = Math.abs(zb - za);
      arch(x0, x1, e, Math.min(za, zb), Math.max(za, zb), spring - 0.3, Math.min(crown - 0.2, spring - 0.3 + L * 0.16), false);
      // Over the pier and the underpass wall.
      for (const [p, q] of [[s.pier - T / 2, s.pier + T / 2], [Math.min(s.edge, s.u0), Math.max(s.edge, s.u0)]]) {
        plainCast(FACE).face([P(xo, spring - 0.3, p), P(xo, spring - 0.3, q), P(xo, ledgeY + 0.1, q), P(xo, ledgeY + 0.1, p)], X(e));
        plainCast(FACE, 0.8).face([P(xi, spring - 0.3, p), P(xi, spring - 0.3, q), P(xi, top, q), P(xi, top, p)], X(-e));
      }
    }
    // Road, footway and planter ledge.
    const walk = xo - e * 4.2;
    use(M.concrete, 0x55565a, 0.9).face([P(xi, top, zA), P(walk, top, zA), P(walk, top, zB), P(xi, top, zB)], UP);
    use(M.deck, 0xb0a898, 0.85).face([P(walk, top + 0.15, zA), P(xo, top + 0.15, zA), P(xo, top + 0.15, zB), P(walk, top + 0.15, zB)], UP, 1, [[walk, zA], [xo, zA], [xo, zB], [walk, zB]]);
    // Planted hedge in a kerbed bed between the footway and the road.
    const h0 = walk + e * 0.1, h1 = walk + e * 1.0, hm = (h0 + h1) / 2, hb = top + 0.4;
    plainCast(0x8f8b84); blk(h0, h1, top + 0.1, hb, zA + 1, zB - 1);
    use(M.cloth, 0x2f4420, 1); blk(h0 + e * 0.12, h1 - e * 0.12, hb, hb + 0.5, zA + 1.2, zB - 1.2, 0.7, 1);
    ink(cards, 0.85).paint(0xffffff);
    const hl = fine ? 2.6 : 4;
    for (let z = zA + 1.1; z < zB - 1.5; z += hl) {
      const z2 = Math.min(z + hl + 0.1, zB - 1.1), hh = 0.72 + rnd() * 0.12, k = 0.85 + rnd() * 0.25;
      for (const x of [h0 + e * 0.08, h1 - e * 0.08]) span(cards, P(x, hb - 0.05, z), P(x, hb - 0.05, z2), hh, A.hedge, k);
      card(cards, P(h0 + e * 0.02, hb + 0.56, z), Z(z2 - z), X(e * 1.06), A.hedge, k, UP, true);
      if (fine) clump(cards, P(hm, hb + 0.2, z + hl / 2), 1.1, 0.6, A.leaves, rnd() * 3, k, 2);
    }
    plainCast(0x9a968e).face([P(walk, top, zA), P(walk, top, zB), P(walk, top + 0.15, zB), P(walk, top + 0.15, zA)], X(-e));
    use(M.plain, 0xc8c6be, 0.7);
    for (const l of [0.36, 0.68]) for (let z = zA + 2; z < zB - 4; z += 9) { const x = xi + (walk - xi) * l; g.face([P(x, top + 0.02, z), P(x + 0.14, top + 0.02, z), P(x + 0.14, top + 0.02, z + 3), P(x, top + 0.02, z + 3)], UP); }
    // Inner parapet along the slot.
    plainCast(0xa8a296); blk(xi, xi + e * 0.4, top - 0.1, top + 0.9, zA, zB);
    // Planter ledge projecting past the spandrel.
    const xl = xo + e * 0.75;
    plainCast(LEDGE); blk(xo - e * 0.1, xl, ledgeY, top - 0.05, zA, zB, 0.75, 1);
    use(M.concrete, 0x4a4034, 1).face([P(xo, top - 0.04, zA), P(xl - e * 0.12, top - 0.04, zA), P(xl - e * 0.12, top - 0.04, zB), P(xo, top - 0.04, zB)], UP);
    // Name plaque over the crown.
    const zc = mid, y0 = ledgeY + 0.12, dir = -e;
    // Seen from outside, right runs along -z on the +x face.
    ink(cards, 0.6, 0.15).paint(0xffffff);
    card(cards, P(xl + e * 0.03, y0, zc - dir * 1.4), Z(dir * 2.8), [0, 0.5, 0], A.plaque, 1, undefined, true);
  }

  // ---- Piers with rounded noses and a small pointed opening in each half
  const pitch = 8, perSide = Math.floor((W - 1) / pitch + 0.5), fitY = 3.1;
  for (const s of sides) {
    const z = s.pier, r = T / 2, xEnd = W + 0.6;
    const wallTop = spring + 0.2;
    const hole = (xa: number, xb: number) => {
      // Wall run with a pointed arch through it.
      const c = (xa + xb) / 2, hw = 1.5, springH = 0.9, apex = 2.7;
      cast(PIER, 0.7); blk(xa, c - hw, -1.5, wallTop, z - r, z + r, 0.8, 0.9); blk(c + hw, xb, -1.5, wallTop, z - r, z + r, 0.8, 0.9);
      const n = fine ? 6 : 3;
      const arc = (i: number, sd: number): [number, number] => { const t = i / n; return [c + sd * hw * (1 - t * t * 0.6 - t * 0.4), springH + (apex - springH) * Math.sin((t * Math.PI) / 2)]; };
      for (const sd of [-1, 1]) for (let i = 0; i < n; i++) {
        const [pa, ya] = arc(i, sd), [pb, yb] = arc(i + 1, sd);
        cast(PIER, 0.7);
        for (const q of [-1, 1]) g.face([P(pa, ya, z + q * r), P(pb, yb, z + q * r), P(pb, wallTop, z + q * r), P(pa, wallTop, z + q * r)], Z(q), 0.88);
        soff(PIER, 0.5, 0.8).face([P(pa, ya, z - r), P(pb, yb, z - r), P(pb, yb, z + r), P(pa, ya, z + r)], add(X(-sd), DOWN));
      }
      soff(PIER, 0.7).face([P(c - hw, wallTop, z - r), P(c + hw, wallTop, z - r), P(c + hw, wallTop, z + r), P(c - hw, wallTop, z + r)], UP);
    };
    hole(-xEnd, 0); hole(0, xEnd);
    for (const e of [-1, 1]) {
      // Rounded nose.
      const n = fine ? 10 : 6, base = P(e * xEnd, 0, z);
      const ax = norm(X(e)), az = norm(Z(1));
      for (let i = 0; i < n; i++) {
        const d = (j: number): V => { const a = -Math.PI / 2 + (Math.PI * j) / n; return add(add([0, 0, 0], ax, Math.cos(a)), az, Math.sin(a)); };
        const d0 = d(i), d1 = d(i + 1), a = add(base, d0, r), b = add(base, d1, r);
        cast(PIER).face([add(a, UP, -1.5), add(b, UP, -1.5), add(b, UP, wallTop), add(a, UP, wallTop)], add(d0, d1), 1, [[i * 0.4, f.o[1] - 1.5], [i * 0.4 + 0.4, f.o[1] - 1.5], [i * 0.4 + 0.4, f.o[1] + wallTop], [i * 0.4, f.o[1] + wallTop]], [d0, d1, d1, d0]);
      }
    }
    // Small wall fittings facing the channel.
    const zf = z - s.sg * r;
    for (let i = -perSide; i < perSide; i++) {
      const x = (i + 0.5) * pitch;
      use(M.metal, 0x3a3c3e, 0.5, 0.4); blk(x - 0.22, x + 0.22, fitY - 0.16, fitY + 0.16, zf, zf - s.sg * 0.22);
      use(M.plain, 0xffc890, 0.4, 0, 1.8); blk(x - 0.17, x + 0.17, fitY - 0.1, fitY + 0.1, zf - s.sg * 0.22, zf - s.sg * 0.25);
      if (i === -2 || i === 1) light(P(x, fitY + 0.3, zf - s.sg * 2.5), 0xffc890, 'flood', 20, 0.8);
    }
  }

  // ---- Underpasses and abutments
  for (const s of sides) {
    const { sg, edge, u0, u1, end, floor } = s, ceil = Math.min(top - 0.8, floor + 3.0), xa = -W, xb = W;
    // Quay wall under the side span and the low kerb of the walkway.
    cast(PIER, 0.8); blk(xa, xb, -1.5, floor, edge, u0, 0.8, 1);
    // Walls carrying the murals, under a shallow vault lit by one strip along its crown.
    plainCast(0xb8b2a6, 0.6); blk(xa, xb, floor, ceil, edge, u0);
    plainCast(0xb8b2a6, 0.8); blk(xa, xb, -1.5, top, u1, end, 0.8, 1);
    const zm = (u0 + u1) / 2, hw = Math.abs(u1 - u0) / 2, rise = 0.55, spring2 = ceil - rise, NV = fine ? 10 : 6;
    const lit = (c: number, l: number, r = 0.8, tile = 0) => g.surf(M.lit, r, l, tile).paint(c);
    const V2 = (i: number) => { const t = (i / NV) * 2 - 1; return { t, z: zm + t * hw, y: ceil - rise * t * t }; };
    const NC = 6, cl = (xb - xa) / NC;
    for (let c = 0; c < NC; c++) {
      const x0 = xa + c * cl, x1 = x0 + cl;
      for (let i = 0; i < NV; i++) {
        const a = V2(i), b = V2(i + 1), tm = Math.abs(a.t + b.t) / 2;
        const n = (q: { t: number }) => norm(add(Z((2 * rise * q.t) / hw * -1), DOWN));
        lit(0xdcdad6, 2.6 - 1.3 * tm).face([P(x0, a.y, a.z), P(x1, a.y, a.z), P(x1, b.y, b.z), P(x0, b.y, b.z)], DOWN, 1, [[x0, a.z], [x1, a.z], [x1, b.z], [x0, b.z]], [n(a), n(a), n(b), n(b)]);
      }
      lit(0x9c9ea2, 1.0, 0.5, 1).face([P(x0, floor, zm - hw), P(x1, floor, zm - hw), P(x1, floor, zm + hw), P(x0, floor, zm + hw)], UP, 1, [[-1, x0], [-1, x1], [1, x1], [1, x0]]);
    }
    for (const e of [-1, 1]) for (let i = 0; i < NV; i++) {
      const a = V2(i), b = V2(i + 1);
      plainCast(FACE).face([P(e * W, a.y, a.z), P(e * W, b.y, b.z), P(e * W, Math.max(ledgeY + 0.1, ceil), b.z), P(e * W, Math.max(ledgeY + 0.1, ceil), a.z)], X(e));
    }
    for (const [w, zw, into] of [[0, u0, sg], [1, u1, -sg]]) {
      const zf = zw + into * 0.02, y0 = floor + 0.35, y1 = spring2 - 0.2, mh = y1 - y0;
      lit(0xc8c8c6, 1.2).face([P(xa, floor, zf), P(xb, floor, zf), P(xb, spring2, zf), P(xa, spring2, zf)], Z(into));
      const count = Math.round((xb - xa) / (mh * 4)), len = (xb - xa - 0.4) / count;
      // Lay the paintings so they face into the passage.
      const dir = cross(X(1), UP)[0] * Z(into)[0] + cross(X(1), UP)[2] * Z(into)[2] > 0 ? 1 : -1;
      ink(cards, 0.6, 0, 1.1).paint(0xd0d0d0);
      for (let i = 0; i < count; i++) {
        const x = dir > 0 ? xa + 0.2 + i * len : xb - 0.2 - i * len;
        card(cards, P(x, y0, zw + into * 0.04), X(dir * len), [0, mh, 0], MURALS[(i + w * 3 + (sg > 0 ? 1 : 0)) % MURALS.length], 1, undefined, true);
      }
    }
    use(M.plain, 0xfff4e6, 0.4, 0, 2.4); blk(xa + 0.5, xb - 0.5, ceil - 0.07, ceil, zm - 0.09, zm + 0.09);
    for (const e of [-1, 1]) light(P(e * (W - 4), ceil - 0.5, zm), 0xfff0e0, 'interior', 12, 0.6);
    // Approach embankment down to the street.
    const z1 = end + sg * 22, q = P(0, 0, z1), yb = Math.min(top - 0.5, o.ground(q[0], q[2]) - f.o[1] - 0.1);
    plainCast(LEDGE).solid([P(xa, yb - 1.5, end), P(xb, yb - 1.5, end), P(xb, yb - 1.5, z1), P(xa, yb - 1.5, z1)], [P(xa, top, end), P(xb, top, end), P(xb, yb, z1), P(xa, yb, z1)], 0.7, 1);
    use(M.concrete, 0x55565a, 0.9).face([P(xa + 4.2, top + 0.04, end), P(xb - 4.2, top + 0.04, end), P(xb - 4.2, yb + 0.04, z1), P(xa + 4.2, yb + 0.04, z1)], UP);
  }

  // ---- Lamp standard: urn base on four feet, fluted column, capital, scrolled arms and lanterns
  const lantern = (c: V, k: number) => {
    const n = fine ? 6 : 4;
    use(M.metal, IRON, 0.5, 0.5).lathe(c, [[0.05 * k, -0.25 * k], [0.16 * k, 0]], n);
    use(M.plain, 0xffe2b8, 0.4, 0, 1.5).lathe(c, [[0.15 * k, 0], [0.27 * k, 0.5 * k]], n);
    use(M.metal, IRON, 0.5, 0.5).lathe(add(c, UP, 0.5 * k), [[0.33 * k, 0], [0.3 * k, 0.06 * k], [0.1 * k, 0.24 * k], [0.05 * k, 0.3 * k], [0.001, 0.45 * k]], n);
    if (fine) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, d: V = [Math.cos(a), 0, Math.sin(a)]; g.tube(add(c, d, 0.155 * k), add(add(c, d, 0.275 * k), UP, 0.5 * k), 0.014, 0.014, 3); }
  };
  const standard = (b: V, arms: number, k = 1) => {
    const n = fine ? 10 : 6, S = (p: [number, number][]) => p.map(([r, y]) => [r * k, y * k] as [number, number]);
    plainCast(0xa39d92).round(b, S([[0.62, 0], [0.62, 0.5], [0.56, 0.56], [0.56, 0.7], [0.5, 0.74], [0.5, 0.82], [0, 0.82]]), n);
    const o2 = add(b, UP, 0.82 * k);
    use(M.metal, IRON, 0.5, 0.5);
    g.round(o2, S(fine ? [[0.12, 0], [0.14, 0.12], [0.3, 0.25], [0.36, 0.45], [0.33, 0.55], [0.16, 0.7], [0.17, 0.78], [0.13, 0.85], [0.12, 1.7], [0.2, 1.85], [0.27, 1.95], [0.2, 2.05], [0.26, 2.15], [0.24, 2.35], [0.1, 2.45], [0.08, 3.0], [0.11, 3.08], [0.07, 3.15], [0.05, 3.9]] : [[0.15, 0], [0.36, 0.4], [0.15, 0.75], [0.12, 1.7], [0.26, 2.1], [0.1, 2.45], [0.05, 3.9]]), n);
    if (fine) for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78, d: V = [Math.cos(a), 0, Math.sin(a)]; g.path([add(add(o2, d, 0.3 * k), UP, 0.45 * k), add(add(o2, d, 0.36 * k), UP, 0.25 * k), add(o2, d, 0.33 * k)], 0.05 * k, 4); }
    const hub = add(o2, UP, 3.25 * k), ax = norm(Z(1)), az = norm(X(1));
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI * 2, d = add(add([0, 0, 0], ax, Math.cos(a)), az, Math.sin(a));
      const Q = (r: number, y: number) => add(add(hub, d, r * k), UP, y * k);
      use(M.metal, IRON, 0.5, 0.5).tube(Q(0, 0), Q(0.75, 0.05), 0.03 * k, 0.025 * k, 4);
      if (fine) g.path([Q(0.02, -0.4), Q(0.2, -0.36), Q(0.38, -0.2), Q(0.55, -0.05), Q(0.62, 0.02)], 0.02 * k, 3);
      else g.tube(Q(0, -0.35), Q(0.55, 0), 0.02 * k, 0.02 * k, 3);
      lantern(Q(0.75, 0.28), k);
    }
    lantern(add(o2, UP, 4.1 * k), k * 1.1);
  };

  // ---- Pier heads: half octagons with a recessed panel on each face
  const head = (e: number, z: number, big: boolean) => {
    const w = big ? 2.5 : 1.6, out = big ? 2.3 : 1.5, ch = big ? 1.3 : 0.8, y0 = spring - 0.2, y1 = top + 1.25;
    const ax = norm(X(e)), az = norm(Z(1)), c = P(e * (W - 0.6), 0, z);
    const L = (a: number, b: number, y: number): V => add(add(add(c, ax, a), az, b), UP, y);
    const ring: [number, number][] = [[-0.6, -w], [out - ch, -w], [out, -w + ch], [out, w - ch], [out - ch, w], [-0.6, w]];
    const cen = L(0.3, 0, (y0 + y1) / 2);
    const prism = (sc: number, ya: number, yb: number, k0 = 1) => {
      const R = (i: number, y: number) => L(0.3 + (ring[i][0] - 0.3) * sc, ring[i][1] * sc, y);
      for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6, m = sub(mix(R(i, ya), R(j, ya), 0.5), L(0.3, 0, ya));
        g.face([R(i, ya), R(j, ya), R(j, yb), R(i, yb)], m, [k0, k0, 1, 1]);
        g.tri(L(0.3, 0, yb), R(i, yb), R(j, yb), UP); g.tri(L(0.3, 0, ya), R(i, ya), R(j, ya), DOWN, 0.6);
      }
    };
    plainCast(HEAD, 0.8, 0.85); prism(0.72, y0 - 0.45, y0);
    plainCast(HEAD); prism(1, y0, y1, 0.9);
    plainCast(0xb5afa4); prism(1.04, y1, y1 + 0.12);
    // Panels with notched corners, set in a dark reveal.
    for (let i = 1; i < 4; i++) {
      const a = L(ring[i][0], ring[i][1], 0), b = L(ring[i + 1][0], ring[i + 1][1], 0), m = mix(a, b, 0.5);
      const t = norm(sub(b, a)); let n = norm(cross(t, UP)); const away = sub(m, [cen[0], m[1], cen[2]]);
      if (n[0] * away[0] + n[2] * away[2] < 0) n = [-n[0], 0, -n[2]];
      const hw = Math.hypot(...sub(b, a)) / 2 - 0.28, hh = (y1 - y0) / 2 - 0.4, yc = (y0 + y1) / 2;
      const oct = (s: number, d: number): V[] => {
        const q = 0.22, A2 = hw + s, B2 = hh + s;
        return [[-A2 + q, -B2], [A2 - q, -B2], [A2, -B2 + q], [A2, B2 - q], [A2 - q, B2], [-A2 + q, B2], [-A2, B2 - q], [-A2, -B2 + q]].map(([u, v]) => add(add(add(m, t, u), UP, yc + v), n, d));
      };
      const fill = (pts: V[], d: number, k: number) => { const cc = add(add(m, UP, yc), n, d); for (let j = 0; j < 8; j++) g.tri(cc, pts[j], pts[(j + 1) % 8], n, k); };
      plainCast(0x3e3a35); fill(oct(0.05, 0.015), 0.015, 1);
      const inner = oct(-0.02, 0.025), outer = oct(0.02, 0.07), cc = add(m, UP, yc);
      plainCast(PANEL); fill(inner, 0.025, 1);
      plainCast(HEAD, 1, 1.05);
      for (let j = 0; j < 8; j++) { const j2 = (j + 1) % 8; g.face([outer[j], outer[j2], inner[j2], inner[j]], add(sub(cc, outer[j]), n, 2), 0.85); }
    }
    standard(L(out * 0.45, 0, y1 + 0.12), big ? 4 : 2, big ? 1.15 : 1.0);
    if (big) light(L(out + 1, 0, y1 + 4.5), 0xffd0a0, 'street', 18);
    return w;
  };

  // ---- Balustrade and planting between the heads
  for (const e of [-1, 1]) {
    const stops: [number, number][] = [];
    for (const s of sides) { const w = head(e, s.pier, true); stops.push([s.pier, w]); const zh = s.edge - s.sg * 1.0, w2 = head(e, zh, false); stops.push([zh, w2]); }
    stops.sort((a, b) => a[0] - b[0]);
    const xr = e * (W - 0.15), yr = top + 0.15;
    for (let i = 0; i < stops.length - 1; i++) {
      const za = stops[i][0] + stops[i][1], zb = stops[i + 1][0] - stops[i + 1][1], L = zb - za;
      if (L < 1) continue;
      // Each bay: a framed panel between paired posts, with an open band under the handrail.
      const n = Math.max(1, Math.round(L / 1.3)), st = L / n, H = 1.15, y0 = yr + 0.14, y1 = yr + 0.98, gap = 0.09;
      const iron = () => use(M.vivid, RAIL, 0.5, 0.25);
      iron();
      g.beam(P(xr, yr + H, za), P(xr, yr + H, zb), 0.14, 0.07);
      g.beam(P(xr, y1 + 0.02, za), P(xr, y1 + 0.02, zb), 0.07, 0.05);
      g.beam(P(xr, y0 - 0.02, za), P(xr, y0 - 0.02, zb), 0.07, 0.06);
      for (let j = 0; j <= n; j++) for (const o of [-gap, gap]) {
        const z = Math.min(zb, Math.max(za, za + j * st + o));
        if ((j === 0 && o < 0) || (j === n && o > 0)) continue;
        g.beam(P(xr, yr, z), P(xr, yr + H, z), 0.06, 0.06);
      }
      for (let j = 0; j < n; j++) {
        const a = za + j * st + gap + 0.03, b = za + (j + 1) * st - gap - 0.03;
        // Two layers a few centimetres apart give the casting its thickness.
        ink(cards, 0.5, 0.08).paint(0xffffff);
        span(cards, P(xr + 0.025, y0, a), P(xr + 0.025, y0, b), y1 - y0, A.rail);
        if (fine) {
          ink(cards, 0.5, 0.08).paint(0xb8c0c8);
          span(cards, P(xr - 0.025, y0, a), P(xr - 0.025, y0, b), y1 - y0, A.rail);
          const zc = (a + b) / 2, yc = (y0 + y1) / 2, rx = ((b - a) * 80) / 252, ry = ((y1 - y0) * 80) / 252;
          iron();
          const R = (i: number) => { const t = (i / 16) * Math.PI * 2; return P(xr, yc + Math.sin(t) * ry, zc + Math.cos(t) * rx); };
          for (let i = 0; i < 16; i++) g.tube(R(i), R(i + 1), 0.035, 0.035, 4);
          for (const z of [a + 0.02, b - 0.02]) g.beam(P(xr, y0, z), P(xr, y1, z), 0.06, 0.04);
        }
      }
      // Planting along the ledge, trailing over its face.
      ink(cards, 0.8).paint(0xffffff);
      const step = fine ? 0.75 : 1.5;
      for (let z = za + 0.4; z < zb - 0.2; z += step) {
        const h = 0.55 + rnd() * 0.35, t = rnd() < 0.45 ? A.bloom : A.leaves;
        clump(cards, P(e * (W + 0.35), top - 0.15, z), fine ? 1.2 : 2.0, h, t, rnd() * 3, 0.85 + rnd() * 0.3, 2);
        if (rnd() < (fine ? 0.6 : 0.8)) span(cards, P(e * (W + 0.8), top - 0.75, z - 0.6), P(e * (W + 0.8), top - 0.75, z + 0.6), 0.85, A.trail);
      }
    }
    light(P(e * (W + 3), spring, mid), LED, 'neon', 22, 0.7);
  }

  return {
    poly: [P(-W, 0, zA), P(W, 0, zA), P(W, 0, zB), P(-W, 0, zB)].map((p) => [p[0], p[2]] as [number, number]),
    b0: [o.c[0], o.c[1], o.d[0], o.d[1]] as [number, number, number, number],
    b1: [o.skew, mid, o.lo, o.hi] as [number, number, number, number],
    b2: [pitch, perSide, fitY, W] as [number, number, number, number],
  };
}
