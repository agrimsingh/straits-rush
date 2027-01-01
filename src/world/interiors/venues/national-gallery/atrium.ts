import type { Batch, Surf, V3 } from '../../kit/batch';
import { type Ctx, L_, lit, M, text } from './ctx';
import { cap, curve, face, grid, type Kit, limb, P, reveal, S, slab, solid, wall } from './geo';
import * as L from './layout';
import type { Box2, Flight, P2 } from './layout';

const { F0, F1, F2, FB, XR, XL, XI, ZF, ZB, ROOF, SLAB, PIT } = L;
const GLASS = S(0x9fb8b0), SOFFIT = S(0xc4a06a, 0.55, P.soffit, 0.25), FASCIA = S(0xb8b6b0, 0.45, P.metal, 0.3);
const TREAD = S(0xcfc6b6, 0.6, P.step), PALE = S(0xc9c0b0, 0.7, P.slab);

export function glass(g: Batch, a: V3, b: V3, c: V3, d: V3, o = 0.08) { g.use(GLASS); g.light = [0.8, o, 0.3, 0]; g.quad(a, b, c, d); }

/** Glass balustrade with a steel handrail along a 3D path. */
export function rail(k: Kit, pts: V3[], h = 1.1, posts = true) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.05) continue;
    const n = Math.max(1, Math.round(len / 1.6)), at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    k.a.use(M.steel); k.a.tube(at(0, h), at(1, h), 0.028, 8);
    k.a.use(M.alu); k.a.beam(at(0, 0.05), at(1, 0.05), 0.06, 0.1);
    for (let j = 0; j < n; j++) {
      const t0 = (j + 0.01) / n, t1 = (j + 0.99) / n;
      glass(k.g, at(t0, 0.1), at(t1, 0.1), at(t1, h - 0.06), at(t0, h - 0.06));
      if (posts) { const p = at(j / n, 0); k.a.use(M.steel); k.a.box(p[0] - 0.02, p[1], p[2] - 0.02, p[0] + 0.02, p[1] + h, p[2] + 0.02, 'yY'); }
    }
  }
}
export const flat = (y: number, ...p: P2[]): V3[] => p.map(([x, z]) => [x, y, z]);

function deck(c: Ctx, b: Box2, y: number) {
  const a = c.k.a, y0 = y - SLAB;
  a.use(M.oak); slab(a, b, y);
  a.use(M.down); a.floor(b.x0, b.z0 + 0.4, b.x1, b.z1 - 0.4, y0 + 0.12, 100, true);
  a.use(FASCIA);
  for (const [z, s] of [[b.z0, 1], [b.z1, -1]] as const) a.box(b.x0, y0, Math.min(z, z + s * 0.4), b.x1, y - 0.005, Math.max(z, z + s * 0.4), 'Y');
  // diagonal bracing under the soffit, as on the real link bridges
  a.use(M.alu);
  const n = Math.round((b.x1 - b.x0) / 3.4), w = (b.x1 - b.x0) / n, yy = y0 + 0.05;
  for (let i = 0; i < n; i++) {
    const x0 = b.x0 + i * w, x1 = x0 + w;
    a.beam([x0, yy, b.z0 + 0.4], [x1, yy, b.z1 - 0.4], 0.1, 0.12); a.beam([x0, yy, b.z1 - 0.4], [x1, yy, b.z0 + 0.4], 0.1, 0.12);
    a.use(M.lamp); a.cyl(x0 + w / 2, y0 - 0.04, (b.z0 + b.z1) / 2, 0.09, 0.04, 8); a.use(M.alu);
  }
  for (const z of [b.z0 + 0.08, b.z1 - 0.08]) rail(c.k, flat(y, [b.x0, z], [b.x1, z]));
}

/** Maps flight coordinates (across, up, along) into the plan. */
const mapper = (f: { ax?: boolean }) => ({
  p: (a: number, y: number, s: number): V3 => (f.ax ? [s, y, a] : [a, y, s]),
  n: (a: number, y: number, s: number): V3 => (f.ax ? [s, y, a] : [a, y, s]),
});

export function steps(b: Batch, f: Flight, s: Surf = TREAD) {
  const { p, n } = mapper(f), dir = Math.sign(f.zb - f.za), w = f.x1 - f.x0;
  for (const r of L.flightRuns(f)) {
    const dy = (r.y1 - r.y0) / f.steps, ds = (r.s1 - r.s0) / f.steps;
    for (let i = 0; i < f.steps; i++) {
      const z0 = L.flightZ(f, r.s0 + i * ds), z1 = L.flightZ(f, r.s0 + (i + 1) * ds), y = r.y0 + (i + 1) * dy, o = Math.floor(r.s0 * 3 + i) * 2;
      // uv: u across in metres, v = step index * 2 + depth
      b.use(s);
      face(b, p(f.x0, y, z0), p(f.x1, y, z0), p(f.x1, y, z1), p(f.x0, y, z1), [0, 1, 0], [0, o, w, o + 0.9]);
      L_(b, lit(0.9, 0.35), () => face(b, p(f.x0, y - dy, z0), p(f.x1, y - dy, z0), p(f.x1, y, z0), p(f.x0, y, z0), n(0, 0, -dir), [0, o + 1, w, o + 1.9]));
    }
    if (r.s1 < L.flightLen(f) - 0.01) { const z0 = L.flightZ(f, r.s1), z1 = L.flightZ(f, r.s1 + f.land); b.use(M.lime); face(b, p(f.x0, r.y1, z0), p(f.x1, r.y1, z0), p(f.x1, r.y1, z1), p(f.x0, r.y1, z1), [0, 1, 0]); }
  }
}

/** Handrails on posts down the middle of a flight and along its sides. */
export function handrails(b: Batch, f: Flight) {
  const { p } = mapper(f), dir = Math.sign(f.zb - f.za);
  b.use(M.steel);
  for (const r of L.flightRuns(f)) for (const x of [f.x0 + 0.08, (f.x0 + f.x1) / 2, f.x1 - 0.08]) {
    const s0 = r.s0 + 0.3, s1 = r.s1 - 0.3, at = (s: number, h: number) => p(x, L.flightY(f, s) + h, L.flightZ(f, s));
    const A = at(s0, 0.95), B = at(s1, 0.95), e0 = L.flightZ(f, s0) - dir * 0.3, e1 = L.flightZ(f, s1) + dir * 0.3;
    b.tube(p(x, A[1], e0), A, 0.024, 8); b.tube(A, B, 0.024, 8); b.tube(B, p(x, B[1], e1), 0.024, 8);
    if (x > f.x0 + 1 && x < f.x1 - 1) for (let i = 0; i <= 3; i++) { const s = s0 + ((s1 - s0) * i) / 3; b.tube(at(s, -0.05), at(s, 0.95), 0.02, 6); }
  }
}

/** Solid cheek following a sloped line of [along, y]. */
function cheek(b: Batch, f: { ax?: boolean }, x0: number, x1: number, line: P2[], bottom: number | null, thick = 0.6) {
  const { p, n } = mapper(f);
  for (let i = 0; i < line.length - 1; i++) {
    const [za, ya] = line[i], [zb, yb] = line[i + 1], ba = bottom ?? ya - thick, bb = bottom ?? yb - thick;
    face(b, p(x0, ba, za), p(x0, bb, zb), p(x0, yb, zb), p(x0, ya, za), n(-1, 0, 0), [za, ba, zb, yb]);
    face(b, p(x1, ba, za), p(x1, bb, zb), p(x1, yb, zb), p(x1, ya, za), n(1, 0, 0), [za, ba, zb, yb]);
    face(b, p(x0, ya, za), p(x1, ya, za), p(x1, yb, zb), p(x0, yb, zb), [0, 1, 0]);
  }
  const [z, y] = line[0], s = Math.sign(z - line[1][0]);
  face(b, p(x0, bottom ?? y - thick, z), p(x1, bottom ?? y - thick, z), p(x1, y, z), p(x0, y, z), n(0, 0, s));
}

export const PITCH = 0.4;
function escalator(c: Ctx, k: Kit, e: L.Esc) {
  const b = k.a, t = c.treads, { p, n } = mapper(e), len = L.escLen(e), dir = Math.sign(e.zb - e.za), F = L.ESC_FLAT;
  const Z = (s: number) => e.za + dir * s, line = (dy: number): P2[] => [0, F, len - F, len].map((s) => [Z(s), L.escY(e, s) + dy]);
  b.use(M.dark); cheek(b, e, e.x - 0.55, e.x + 0.55, line(-0.3), e.ya - 0.3);
  const cnt = Math.floor((len - 2 * F) / PITCH), rise = ((e.yb - e.ya) / (len - 2 * F)) * PITCH;
  for (let i = -1; i < cnt; i++) {
    const s0 = F + i * PITCH, z0 = Z(s0), z1 = Z(s0 + PITCH), y = e.ya + (i + 1) * rise;
    // uv.x carries the rise so the shader can slide each tread one pitch
    t.use(S(0x5a5d60, 0.5, P.tread, 0.6));
    face(t, p(e.x - 0.5, y, z0), p(e.x + 0.5, y, z0), p(e.x + 0.5, y, z1), p(e.x - 0.5, y, z1), [0, 1, 0], [rise * dir, 0, rise * dir, 1]);
    face(t, p(e.x - 0.5, y - rise - 0.05, z0), p(e.x + 0.5, y - rise - 0.05, z0), p(e.x + 0.5, y, z0), p(e.x - 0.5, y, z0), n(0, 0, -dir), [rise * dir, 0, rise * dir, 0.5]);
  }
  b.use(M.alu);
  solid(b, L.fbox(e, e.x - 0.6, e.x + 0.6, Z(-0.8), Z(F + 0.1)), e.ya - 0.3, e.ya + 0.012, 'y');
  solid(b, L.fbox(e, e.x - 0.6, e.x + 0.6, Z(len - F - 0.3), Z(len + 0.8)), e.yb - 0.4, e.yb + 0.012, 'y');
  for (const s of [-1, 1]) {
    const x = e.x + s * 0.62;
    b.use(M.steel); cheek(b, e, x - 0.1, x + 0.1, line(0.22), null, 0.5);
    const g = line(0.22);
    for (let i = 0; i < 3; i++) { const [A, B] = [g[i], g[i + 1]]; glass(k.g, p(x, A[1], A[0]), p(x, B[1], B[0]), p(x, B[1] + 0.75, B[0]), p(x, A[1] + 0.75, A[0]), 0.12); }
    const h = (s: number, dy: number) => [...p(x, L.escY(e, s) + dy, Z(s)), 0.04];
    b.use(M.black);
    const nose = (s: number, o: number) => Array.from({ length: 7 }, (_, i) => { const t = (i / 6) * Math.PI; return h(s + o * Math.sin(t) * 0.35, 0.65 + Math.cos(t) * 0.35); });
    limb(b, [...nose(0, -1).reverse(), h(F, 1.0), h(len - F, 1.0), ...nose(len, 1)], 8);
  }
}

/** Flight, escalators and the divider between them. */
export function well(c: Ctx, k: Kit, f: Flight, es: L.Esc[], side: Surf, edge: number) {
  steps(k.a, f); handrails(k.a, f);
  for (const e of es) escalator(c, k, e);
  const right = es[0].x > f.x1, near = right ? Math.min(...es.map((e) => e.x)) - 0.72 : Math.max(...es.map((e) => e.x)) + 0.72;
  const prof: P2[] = L.flightRuns(f).flatMap((r): P2[] => [[L.flightZ(f, r.s0), Math.max(r.y0, L.escY(es[0], r.s0)) + 0.35], [L.flightZ(f, r.s1), Math.max(r.y1, L.escY(es[0], r.s1)) + 0.35]]);
  k.a.use(side); cheek(k.a, f, right ? f.x1 : near, right ? near : f.x0, prof, f.ya);
  const xs = es.map((e) => e.x).sort((m, n) => (m - n) * (right ? 1 : -1)), sg = right ? 1 : -1, len = L.escLen(es[0]), dir = Math.sign(f.zb - f.za);
  const ln: P2[] = [0, L.ESC_FLAT, len - L.ESC_FLAT, len].map((s) => [f.za + dir * s, L.escY(es[0], s) + 0.15]);
  xs.forEach((x, i) => { const a = x + sg * 0.72, e = i < xs.length - 1 ? xs[i + 1] - sg * 0.72 : edge; k.a.use(M.steel); cheek(k.a, f, Math.min(a, e), Math.max(a, e), ln, f.ya); });
}

function tree(c: Ctx, t: (typeof L.TREES)[number]) {
  const b = c.k.a, seg = c.n(24, 10), steel = S(0xb4b6b6, 0.42, P.metal, 0.75), H = t.fork - t.y;
  b.use(steel);
  grid(b, seg, 16, (u, v): V3 => { const a = u * Math.PI * 2, r = 0.5 - v * 0.14 + 0.08 * Math.pow(v, 8); return [t.x + Math.cos(a) * r, t.y + v * H, t.z + Math.sin(a) * r]; },
    (u): V3 => [Math.cos(u * Math.PI * 2), 0, Math.sin(u * Math.PI * 2)], (u, v) => [u * 2.8, v * H], (_u, v) => lit(0.7 + 0.3 * Math.min(1, v * 8), 0.2 + 0.7 * Math.sin(v * Math.PI), 1));
  L_(b, lit(1, 0.6, 1), () => {
    limb(b, curve([[t.x, t.fork - 0.2, t.z, 0.44], [t.x, t.fork + 0.5, t.z, 0.46], [t.x, t.fork + 1.1, t.z, 0.25], [t.x, t.fork + 1.3, t.z, 0.04]], 8), seg);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2, up = ROOF - t.fork;
      const at = (d: number, h: number, r: number, o = 0) => [Math.min(XR - 0.8, Math.max(L.leftX(t.z) + 0.8, t.x + Math.cos(a + o) * d)), t.fork + h, t.z + Math.sin(a + o) * d, r];
      const K = at(t.spread * 0.55, up * 0.55, 0.2);
      limb(b, curve([at(0.05, -0.6, 0.34), at(0.45, 0.5, 0.31), at(t.spread * 0.3, up * 0.32, 0.25), K, at(t.spread * 0.6, up * 0.6, 0.12)], 12), c.n(16, 8));
      for (const d of [-0.42, 0.42]) {
        const E = at(t.spread * 1.2, up - 0.3, 0.09, d);
        limb(b, curve([at(t.spread * 0.48, up * 0.49, 0.19), at(t.spread * 0.68, up * 0.64, 0.16, d * 0.4), at(t.spread * 0.95, up * 0.82, 0.12, d * 0.8), E], 10), c.n(12, 6));
        b.cyl(E[0], ROOF - 0.45, E[2], 0.22, 0.2, 10);
      }
    }
  });
  c.pool(t.x, t.y, t.z, 3, 0.6, 1);
}

function canopy(c: Ctx) {
  const b = c.k.a, { z0, z1 } = L.SKY;
  b.use(SOFFIT);
  cap(b, [[XL, z1], [XR, z1], [XR, ZF], [XL, ZF]], ROOF, false);
  cap(b, [[XL, ZB], [XR, ZB], [XR, z0], [XI, z0], [XI, L.ZI0], [XL, L.ZI0]], ROOF, false);
  // long light slots with bright spots
  for (const z of [z1 + 3, z1 + 6.5, z0 - 3, z0 - 8, z0 - 13, z0 - 17.5]) {
    const xa = L.leftX(z) + 1.5, xb = XR - 1.5;
    b.use(M.dark); b.floor(xa, z - 0.1, xb, z + 0.1, ROOF - 0.01, 100, true);
    b.use(S(0xffe0b8, 0.5, 0, 0, 8)); for (let x = xa + 0.6; x < xb; x += 1.3) b.cyl(x, ROOF - 0.06, z, 0.08, 0.05, 8);
  }
  c.sky.use(S(0xc8a878)); c.sky.light = [1, 1, 0, 0];
  cap(c.sky, [[XI, z0], [XR, z0], [XR, z1], [XL, z1], [XL, L.ZI1], [XI, L.ZI1]], ROOF + 0.1, false);
  // slender structural grid under the filigree
  b.use(S(0xb89a6c, 0.5, P.metal, 0.5));
  for (let x = Math.ceil(XI / 2) * 2; x < XR; x += 2) b.box(x - 0.03, ROOF - 0.3, z0, x + 0.03, ROOF + 0.1, x < XL ? L.ZI1 : z1, 'YzZ');
  for (let z = Math.ceil(z0 / 2) * 2; z <= z1; z += 2) b.box(L.leftX(z), ROOF - 0.2, z - 0.025, XR, ROOF + 0.1, z + 0.025, 'YxX');
  b.use(SOFFIT); for (const z of [z0, z1]) b.box(L.leftX(z), ROOF - 0.6, z - 0.2, XR, ROOF + 0.1, z + 0.2, 'Y');
  // glazed clerestory band between filigree and soffit
  b.use(S(0x8a96a0, 0.2, P.day));
  for (const z of [z0, z1]) face(b, [L.leftX(z), ROOF - 0.6, z], [XR, ROOF - 0.6, z], [XR, ROOF - 0.6, z + (z === z0 ? 0.8 : -0.8)], [L.leftX(z), ROOF - 0.6, z + (z === z0 ? 0.8 : -0.8)], [0, -1, 0]);
}

function ends(c: Ctx) {
  const b = c.k.a;
  for (const d of L.DOORS) {
    const z = d.z + d.out * 0.3, q: [V3, V3, V3, V3] = [[XL, 0, z], [XR, 0, z], [XR, ROOF, z], [XL, ROOF, z]];
    c.mask.light = [1, 1, 0, 1]; face(c.mask, ...q, [0, 0, -d.out]);
    if (c.col.open) continue;
    c.sky.light = [1, 1, 0, 0.5]; face(c.sky, ...q, [0, 0, -d.out]);
    b.use(M.gold); for (let x = XL; x <= XR; x += 2.5) b.box(x - 0.05, 0, d.z - 0.1, x + 0.05, ROOF, d.z + 0.1);
  }
}

function pit(c: Ctx) {
  const k = c.k, b = k.a, { REAR, FRONT, SPINE } = L;
  b.use(M.oak); b.floor(PIT.x0, REAR.za, PIT.x1, FRONT.za, FB, 100);
  well(c, k, REAR, [L.ESCS[0]], PALE, PIT.x1); well(c, k, FRONT, [L.ESCS[1]], PALE, PIT.x1);
  // tall pale stone wall on the City Hall side with the portal to the spine hall
  const len = PIT.z1 - PIT.z0, g0 = SPINE.z0 - PIT.z0 + L.JAMB, g1 = SPINE.z1 - PIT.z0 - L.JAMB, gh = 4.2;
  k.at(PIT.x1, FB, PIT.z0, -Math.PI / 2, () => {
    b.use(PALE); wall(b, 0, len, 0, F0 - FB + 1.0, [[g0, 0, g1, gh]]); reveal(b, g0, 0, g1, gh, 0.6, false);
    b.push(g0 + g1, 0, -0.6, Math.PI); wall(b, g0 - L.JAMB, g1 + L.JAMB, 0, L.SPINE_H, [[g0, 0, g1, gh]]); b.pop();
    text(c, c.sign, 'CITY HALL WING', (g0 + g1) / 2, gh + 0.35, 0.02, 0.32, 0x2c2a28);
  });
  b.use(PALE); b.box(PIT.x1, F0, PIT.z0, PIT.x1 + 0.5, F0 + 1.0, PIT.z1, 'xy');
  // timber wall under the walkway on the Supreme Court side
  k.at(PIT.x0, FB, PIT.z1, Math.PI / 2, () => {
    b.use(M.veneer); wall(b, 0, len, 0, F0 - FB + 1.0);
    text(c, c.sign, 'PADANG ATRIUM', PIT.z1 + 8, 2.2, 0.02, 0.3, 0x2c2420);
  });
  b.use(M.veneer); b.box(PIT.x0 - 0.35, F0, PIT.z0, PIT.x0, F0 + 1.0, PIT.z1, 'Xy');
  b.use(M.dark); b.box(PIT.x0 - 0.36, F0 + 0.82, PIT.z0, PIT.x0 + 0.01, F0 + 0.9, PIT.z1, 'yYzZ');
  for (let z = REAR.za + 2; z < FRONT.za; z += 4.5) { c.pool(-15, FB, z, 3, 0.8); c.pool(-11, FB, z, 2, 0.6); }
}

export function* atrium(c: Ctx) {
  const b = c.k.a;
  b.use(M.oak); b.floor(XL, -25, PIT.x0, 14, F0, 100); b.floor(PIT.x1, -25, XR, 14, F0, 100); b.floor(XI, L.ZI0, XL, L.ZI1, F0, 100);
  b.use(S(0xa8a092, 0.4, P.slab));
  cap(b, [[XL, 14], [PIT.x0, 14], [PIT.x0, PIT.z1], [PIT.x1, PIT.z1], [PIT.x1, 14], [XR, 14], [XR, ZF], [XL, ZF]], F0);
  cap(b, [[XL, ZB], [XR, ZB], [XR, -25], [PIT.x1, -25], [PIT.x1, PIT.z0], [PIT.x0, PIT.z0], [PIT.x0, -25], [XL, -25]], F0);
  // fill the strips between these facades and the shell's walls
  b.use(S(0x9a968e, 0.7, P.slab));
  for (const [x0, z0, x1, z1] of [[-24.3, ZB, XL, ZF], [XR, ZB, -8.2, ZF], [-29.2, -21.4, -24.3, L.ZI0], [-29.2, L.ZI1, -24.3, 8.6], [-29.2, L.ZI0, XI, L.ZI1]]) b.floor(x0, z0, x1, z1, 0.07, 100);
  yield; pit(c); yield;
  deck(c, L.B1, F1); deck(c, L.B2, F2);
  yield;
  for (const t of L.TREES) { tree(c, t); yield; }
  canopy(c); ends(c);
  for (let z = -26; z < 20; z += 6) c.pool(-22, F0, z, 2.4, 0.7);
  for (const z of [19.5, -28]) c.pool(-15, F0, z, 3, 0.7);
  for (let x = -26; x < -9; x += 5) { c.pool(x, F1, -5.6, 2.5, 0.6); c.pool(x, F2, -9.6, 2.5, 0.6); }
}
