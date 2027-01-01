import { G, M, Xf, scaleHex, type V } from '../../stretch/dress/geo';
import { bulb, cable, dining, kiosk, lantern, steelBollard, bin, car, plant } from '../../stretch/dress/props';
import type { Site } from '../../stretch/dress/site';
import { A0, A1, D0, D1, MOUTH_L, MOUTH_R, along, across, at, facing, kerbL, kerbR } from './frame';
import type { Signs } from './fronts';
import type { Caster } from './road';

export interface Ground {
  /** Height of the carriageway. */
  y(x: number, z: number): number;
  /** Distance outside the race corridor. */
  clear(x: number, z: number): number;
  /** True inside a standing building. */
  solid(x: number, z: number): boolean;
  /** True when an authored building stands right behind the bus stop, leaving room only for its pole. */
  poleOnly?: boolean;
  /** True when the authored 18 Cross stands in place of the mapped block. */
  crossHero?: boolean;
  /** True when southbridge-bake supplies the signals, plates and kerb furniture. */
  baked?: boolean;
}
const KH = 0.15, PAVE = 0x9a5a48;

/** Surveyed lamp columns along the road: [a, side]. */
const LAMPS: [number, 1 | -1][] = [[18.8, 1], [18.4, -1], [40.5, 1], [41.3, -1], [64.7, 1], [65.6, -1], [83.2, 1], [91.1, -1], [107.4, 1], [108.4, -1], [131.1, 1], [130.5, -1], [148, 1], [148.5, -1], [164.9, 1], [166.5, -1], [184.5, 1], [185.5, -1], [207.4, 1], [226, -1], [232, 1], [243.9, -1], [-3, -1], [30, 1], [-40, 1], [-40, -1]];

export function buildStreet(site: Site, signs: Signs, G0: Ground) {
  const heads: V[] = [], casters: Caster[] = [];
  const P = (a: number, d: number, h = 0): V => { const p = at(a, d); p[1] = G0.y(p[0], p[2]) + h; return p; };
  const F = (a: number, d: number, da: number, dd: number, h = KH) => { const p = P(a, d, h); return facing(a, d, p[1], da, dd); };
  const pen = (a: number, layer: 'ground' | 'props' | 'barrier' | 'detail' = 'props') => { site.at(Math.max(390, Math.min(689, 460 + a))); return site.g(layer); };

  /** Kerb and paving between two lines given as functions of a running coordinate. */
  const walk = (t0: number, t1: number, pt: (t: number, o: number, h: number) => V, flip: boolean, width: (t: number) => number, striped = true, chunk = 0) => {
    const n = Math.max(1, Math.round((t1 - t0) / 1.0));
    const Q = (g: G, a: V, b: V, c: V, d: V, uv?: number[], ao = 1) => { if (flip) g.quadW(b, a, d, c, ao, 1, uv && [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]); else g.quadW(a, b, c, d, ao, 1, uv); };
    for (let i = 0; i < n; i++) {
      const a = t0 + ((t1 - t0) * i) / n, b = t0 + ((t1 - t0) * (i + 1)) / n, g = pen(chunk || a, 'ground');
      const tone = 0.85 + 0.2 * site.rng.next();
      g.m(M.concrete, striped ? (i % 2 ? 0x2a2a2a : scaleHex(0xc8c6c0, tone)) : scaleHex(0x8a8884, tone));
      Q(g, pt(a, 0, -0.05), pt(b, 0, -0.05), pt(b, 0.02, KH), pt(a, 0.02, KH), undefined, 0.6);
      Q(g, pt(a, 0.02, KH), pt(b, 0.02, KH), pt(b, 0.25, KH), pt(a, 0.25, KH));
      const wa = width(a), wb = width(b), k = Math.max(1, Math.ceil(Math.max(wa, wb) / 2));
      g.m(M['terracotta-floor'], PAVE);
      for (let j = 0; j < k; j++) {
        const a0 = 0.25 + ((wa - 0.25) * j) / k, a1 = 0.25 + ((wa - 0.25) * (j + 1)) / k, b0 = 0.25 + ((wb - 0.25) * j) / k, b1 = 0.25 + ((wb - 0.25) * (j + 1)) / k;
        Q(g, pt(a, a0, KH), pt(b, b0, KH), pt(b, b1, KH), pt(a, a1, KH), [a, a0, b, b0, b, b1, a, a1]);
      }
    }
  };
  /** Distance from the kerb to the first wall. */
  const reach = (a: number, d: number, da: number, dd: number, max: number) => {
    for (let o = 0.5; o < max; o += 0.5) { const p = at(a + da * o, d + dd * o); if (G0.solid(p[0], p[2])) return o + 0.4; }
    return max;
  };
  const memo = new Map<string, number>();
  const W = (key: string, t: number, fn: (t: number) => number) => { const q = Math.round(t / 2) * 2, k = key + q; let v = memo.get(k); if (v === undefined) memo.set(k, (v = fn(q))); return v; };
  const runs = (mouths: [number, number][]) => { const out: [number, number][] = []; let s = A0; for (const [m0, m1] of mouths) { out.push([s, m0]); s = m1; } out.push([s, A1]); return out; };

  site.seed(5);
  for (const [s0, s1] of runs(MOUTH_L)) walk(s0, s1, (a, o, h) => P(a, kerbL(a) - o, h), false, (a) => W('l', a, (q) => reach(q, kerbL(q), 0, -1, q > 22 && q < 33 ? 6 : q < 0 ? 5 : 3.5)));
  for (const [s0, s1] of runs(MOUTH_R)) walk(s0, s1, (a, o, h) => P(a, kerbR(a) + o, h), true, (a) => W('r', a, (q) => reach(q, kerbR(q), 0, 1, q > 100 && q < 157 ? 2.2 : 6)));
  // Cross Street.
  walk(D0, -9, (d, o, h) => P(-9 + o, d, h), false, () => 6, true, -20);
  // Stop at the front of 18 Cross. The authored front runs straight at a = -32.2 from d = -7.9, with a chamfered corner.
  const crossFront = (d: number) => {
    if (G0.crossHero) return d > -3.1 ? 5 : Math.min(5, 1.75 + Math.max(0, d + 7.9));
    for (let o = 0.3; o < 5; o += 0.1) { const p = at(-30.5 - o, d); if (G0.solid(p[0], p[2])) return o + 0.1; }
    return 5;
  };
  walk(D0, 3, (d, o, h) => P(-30.5 - o, d, h), true, crossFront, true, -20);
  walk(17.5, D1, (d, o, h) => P(-30.5 - o, d, h), true, () => 5, true, -20);
  walk(18, D1, (d, o, h) => P(-11 + o, d, h), false, () => 1.5, true, -20);
  // Side street pavements.
  // Mosque Street keeps a wider pavement for the terrace of No. 212.
  for (const [m0, m1, wide] of [[29.5, 36.6, 2.9], [156.5, 164.5, 1.2]]) {
    walk(17.5, D1, (d, o, h) => P(m0 - o, d, h), true, () => 1.6, true, m0);
    walk(17.5, D1, (d, o, h) => P(m1 + o, d, h), false, () => wide, true, m0);
  }

  const free = (p: V, r = 0.3) => G0.clear(p[0], p[2]) > r && !G0.solid(p[0], p[2]);
  /** Spot on the pavement beside the kerb, facing the road. */
  const beside = (a: number, side: number, o = 0.45) => {
    for (let k = 0; k < 6; k++) { const d = side > 0 ? kerbL(a) - o - k * 0.2 : kerbR(a) + o + k * 0.2, f = F(a, d, 0, side); if (free(f.o, 0.15)) return f; }
    return null;
  };

  // Bronze columns with a swan neck and a hanging lantern.
  const lamp = (f: Xf) => {
    const a = along(f.o[0], f.o[2]), g = pen(a); g.f = f;
    const H = 7.2;
    g.metal(0x6e5a40, 0.5);
    g.lathe(0, -0.1, 0, [[0.16, 0], [0.14, 0.9], [0.09, 1.1], [0.065, H]], 8);
    g.tube([[0, H - 0.1, 0], [0, H + 0.5, 0.15], [0, H + 0.8, 0.6], [0, H + 0.75, 1.2], [0, H + 0.5, 1.5]], 0.045, 5);
    g.m(M['steel-dark'], 0x1c1c1c).lathe(0, H + 0.2, 1.5, [[0.3, 0], [0.05, 0.32]], 8, { flat: true });
    g.glow(0xfff0dc, 16).lathe(0, H - 0.3, 1.5, [[0.12, 0], [0.24, 0.5]], 8, { flat: true });
    g.flat(0x1c1c1c).cyl(0, H - 0.36, 1.5, 0.13, 0.06, 8);
    const p = f.p(0, 4.6, 3.6);
    site.lamp(p, 0xfff0e0, 80, 22);
    const h = f.p(0, H, 1.5); heads.push([along(h[0], h[2]), across(h[0], h[2]), H]);
    casters.push({ a, d: across(f.o[0], f.o[2]), r: 0.12, h: 3 });
  };
  for (const [a, s] of LAMPS) { const f = beside(a, s); if (f) lamp(f); }
  for (const d of [-40, -20]) lamp(F(-8.4, d, -1, 0));
  lamp(F(-31.1, -30, 1, 0));

  // Traffic signals.
  const signal = (f: Xf, arm: number) => {
    if (G0.baked && along(f.o[0], f.o[2]) > 0) return;
    const g = pen(along(f.o[0], f.o[2])); g.f = f;
    g.flat(0x6a6c6e, 0.5).cyl(0, -0.1, 0, 0.1, arm ? 6.4 : 3.6, 8, 0.08);
    const head = (x: number, y: number, z: number) => {
      g.flat(0x161616, 0.5).box(x, y, z, 0.36, 1.0, 0.26, 0);
      [0x3a0a08, 0x3a2a08, 0x30ff90].forEach((c, i) => { (i === 2 ? g.glow(c, 8) : g.flat(c, 0.3)).disc(x, y + 0.82 - i * 0.32, z + 0.135, 0.11, 10); });
    };
    head(0, 2.5, 0.22);
    if (arm) { g.flat(0x6a6c6e, 0.5).tube([[0, 5.6, 0], [arm * 0.15, 6.3, 0], [arm, 6.4, 0]], 0.07, 6); head(arm * 0.9, 5.4, 0); }
    casters.push({ a: along(f.o[0], f.o[2]), d: across(f.o[0], f.o[2]), r: 0.12, h: 3 });
  };
  // Frames face oncoming traffic (-a); local +x then points toward -d.
  { const f = beside(193.5, 1, 0.4); if (f) signal(f.at(0, 0, 0, -Math.PI / 2), -4.5); }
  { const f = beside(193.5, -1, 0.5); if (f) signal(f.at(0, 0, 0, Math.PI / 2), 0); }
  signal(F(-34.5, kerbL(-34.5) - 0.5, -1, 0), -4.5);
  signal(F(-34.5, kerbR(-34.5) + 0.5, -1, 0), 0);
  signal(F(-31.2, -5.5, 0, -1), -4.5);
  signal(F(1.5, 1.0, 1, 0), 0);

  // Street name plates.
  const plate = (a: number, side: number, i: number) => {
    const f = beside(a, side, 0.5); if (!f || (G0.baked && a < 220)) return;
    const g = pen(a); g.f = f; g.metal(0x8a8c8e, 0.5).cyl(0, 0, 0, 0.04, 3.1, 6);
    const s = signs.g(f.at(0, 2.8, 0, Math.PI / 2)); s.img(signs.r('street', i), 0.25); s.panel(-0.6, 0, 0.6, 0.32, 0.05); s.back(-0.6, 0, 0.6, 0.32, -0.05);
  };
  plate(28.5, -1, 2); plate(93.5, -1, 3); plate(155.8, -1, 4); plate(73.8, 1, 6); plate(4, 1, 0); plate(221.8, 1, 0);

  // Bus stop 05189 opposite the temple: a slim shelter over the pavement.
  if (!G0.baked) {
    const a = 172, f = F(a, 1.2, 0, 1), g = pen(a); g.f = f;
    if (!G0.poleOnly) {
      g.metal(0x5a5c5e, 0.5);
      for (const x of [-2.6, 0, 2.6]) g.bx(x - 0.05, 0, -0.55, x + 0.05, 2.7, -0.45);
      g.m(M.aluminium, 0x6a6e70).quad2([-3, 2.75, 0.75], [3, 2.75, 0.75], [3, 2.65, -0.7], [-3, 2.65, -0.7]);
      g.glow(0xfff4e8, 5).bx(-2.4, 2.62, 0, 2.4, 2.66, 0.1, 4);
      g.metal(0x8a8c8e, 0.4).bx(-2.2, 0.45, -0.45, 2.2, 0.5, -0.1);
      site.lamp(f.p(0, 2.3, 0.6), 0xfff4e8, 8, 6);
    }
    g.metal(0x8a8c8e, 0.5).cyl(3.6, 0, 0.4, 0.04, 3.2, 6);
    signs.blade(f, 3.6, 1.9, 0.2, 0.42, 1.26, signs.r('bus'), 0.6);
    site.person(f, -1.2, -0.1, 0, 'wait'); site.person(f, 1.0, 0, 0.3, 'phone');
  }

  site.seed(9); const r = site.rng;
  // Bins, hydrants and cabinets on the kerb.
  for (let a = 6; a < 220; a += r.r(9, 16)) for (const s of [1, -1]) {
    if (r.p(0.45) || (s > 0 ? MOUTH_L : MOUTH_R).some(([m0, m1]) => a > m0 - 2 && a < m1 + 2) || (s > 0 && a > 166 && a < 178)) continue;
    const f = beside(a, s, 0.9); if (!f) continue;
    const g = G0.baked ? new G() : pen(a, 'detail'); g.f = f; bin(g, 0, 0, r.p(0.8) ? 0x2e4a36 : 0x5a5e60); if (!G0.baked) site.blob(f, 0, 0, 0.6, 0.6);
  }
  for (const a of G0.baked ? [] : [42, 155]) { const f = beside(a, 1, 0.6); if (!f) continue; const g = pen(a, 'detail'); g.f = f; g.gloss(0xb02020).lathe(0, 0, 0, [[0.16, 0], [0.12, 0.1], [0.12, 0.6], [0.16, 0.65], [0.12, 0.8], [0, 0.9]], 8); }
  for (const a of G0.baked ? [] : [181, 196, 211]) { const f = beside(a, 1, 1.3); if (!f) continue; const g = pen(a); g.f = f; g.m(M.paint, 0x9a9c9c).box(0, 0, 0, 1.0, 1.3, 0.45, 8, 0.7); site.blob(f, 0, 0, 1, 0.5); }
  // Potted shrubs along the hero rows.
  for (let a = 36; a < 126; a += r.r(5, 9)) { if (a > 72 && a < 81) continue; const f = beside(a, 1, 1.4); if (!f) continue; const g = G0.baked ? new G() : pen(a, 'detail'); g.f = f; plant(site, g, 0, 0, 1.3, r.i(2)); }

  // Cars waiting in the side streets.
  const paints = [0xd8d8d8, 0x9a9ea2, 0x1e2024, 0x7a1c1c, 0x2a3a5a];
  for (const [a, d, da, dd] of [[159, 30, 0, -1], [162.5, 36, 0, -1], [32, 30, 0, 1], [76.4, -12, 0, 1], [225, -10, 0, 1], [-24, 30, 0, 1], [-17, 34, 0, 1]] as const) {
    const f = F(a, d, da, dd, 0.02); if (G0.clear(f.o[0], f.o[2]) < 3) continue;
    const g = pen(a); g.f = f; car(site, g, r.pick(paints), r.p(0.3)); casters.push({ a, d, r: 1.2, h: 1.4 });
  }

  // Pagoda Street: a paved pedestrian market with stalls and strings of lanterns.
  {
    const g = pen(98, 'ground'); g.f = F(98.2, 16.4, 0, -1, 0.12);
    g.m(M.brick, 0x8a6a5c).grid(4, 14, (u, v) => [-4.6 + u * 9.2, 0, -v * 34], 9.2, 34);
    const q = pen(98); q.f = g.f;
    if (!G0.baked) for (let x = -3.6; x <= 3.6; x += 1.8) steelBollard(q, x, -1.5);
    for (let i = 0; i < (site.hi ? 6 : 4); i++) { const sd = i % 2 ? 1 : -1; q.in(g.f.at(sd * 3.3, 0, -9 - i * 4, (-sd * Math.PI) / 2), () => kiosk(site, q, i)); }
    for (let z = -5; z > -32; z -= 6) {
      const c = cable(q, q.f.p(-4.6, 5.6, z), q.f.p(4.6, 5.6, z), 0.7, 8);
      q.in(new Xf(), () => { for (let k = 1; k < 8; k++) { const p = c(k / 8); lantern(q, p[0], p[1] - 0.3, p[2], 0.24, 0xd8401a, 0, 2.4); } });
      const m = c(0.5); site.lamp([m[0], m[1] - 1.5, m[2]], 0xffa060, 14, 9);
    }
    for (let i = 0; i < 14; i++) site.person(g.f, r.r(-1.8, 1.8), r.r(-26, -2), r.r(-3, 3), r.pick(['look', 'photo', 'talk', 'browse']));
  }
  // Outdoor seating and string lights of the Southbridge bar on Mosque Street.
  {
    const f = F(28.6, 26, 1, 0, 0.05), g = pen(28); g.f = f;
    for (const x of [-4, 0, 4]) dining(site, g, x, 0.3, { chair: 0x2a3a6a, fill: 0.6 });
    const c = cable(g, f.p(-6, 3.4, 0.8), f.p(6, 3.4, 0.8), 0.3, 6);
    for (let k = 0; k <= 12; k++) bulb(g, c(k / 12));
    site.lamp(f.p(0, 3, 1.2), 0xffc890, 20, 9);
  }
  // Visitors at the temple gate.
  {
    for (let i = 0; i < 12; i++) { const a = r.r(113, 128), f = F(a, kerbR(a) + r.r(0.8, 1.8), 0, -1); site.person(f, 0, 0, r.r(-3, 3), r.pick(['photo', 'look', 'talk', 'selfie'])); }
  }

  return { heads, casters };
}
