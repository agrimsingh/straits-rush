// 11A Bayfront Avenue substation (w313646449), from 2015 and 2023 photos: a silver-grey shell whose roof rolls
// down into the north-west wall over nine finned bays, stepped finned blocks at the south-west end and a dark
// glazed strip beside a louvred annex at the north-east end.
import { orient, shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import { F_ALL, F_BACK, F_BOTTOM, F_LEFT, F_RIGHT, at, frameBetween } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Hex, Part, Vec2 } from '../../../core/types';
import { Pen, S, TH, TV, plan2, ringIn } from './pen';

// s runs south-west along the Bayfront face from the north corner; d points out to Bayfront Avenue.
const TOP = 35, R = 16, SPRING = TOP - R, S0 = -1.5, S1 = 67.5, BACK = -34.5, END = 73.5;
const PLINTH = 5, BAY0 = 5.8, BAY1 = 18.6, LOW = 22.5, HIGH = 31.5, ANNEX = 29.5, PITCH = 1.45;
const GREY = '#aeb0b2';

/** Faint night fill, strongest near the ground, so the shell keeps its form after dark. */
const fill = (h: number, k = 1) => k * (0.05 + 0.13 * Math.max(0, 1 - h / TOP) ** 1.3);
const clad = (c: Hex = GREY, k = 1) => S('paint', c, 'panel', { glow: fill(16, k), rough: -0.1 });
const fin = S('paint', '#b4b8bc', 'none', { glow: 0.12, rough: -0.15 });
const concrete = S('concrete', '#8e8e8a', 'concrete', { glow: 0.1 });
const dark = S('paint', '#2c2f32', 'none', { glow: 0.02 });

/** Point on the rolled profile at angle a (0 at the springing, π/2 on the roof), inset by `i`. */
const roll = (a: number, i = 0): Vec2 => [-R + (R - i) * Math.cos(a), SPRING + (R - i) * Math.sin(a)];
const segs = (P: Pen) => (P.near ? 14 : P.far ? 5 : 8);

export function buildBayfrontSubstation(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.2);
  const G = frameBetween([639.3, 362.4], [597.2, 422.8], P.y);
  shell(P, G); front(P, G); southWest(P, G); northEast(P, G); rear(P, G);
}

/** Smooth strip of the rolled shell between s0 and s1. */
function skin(P: Pen, G: Frame, s0: number, s1: number, inset = 0, inside = false) {
  const g = P.g, n = segs(P), cols = P.near && !inside ? 12 : 1;
  P.use(S('paint', GREY, 'panel', { rough: -0.15 }));
  let prev = -1;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI / 2, [d, h] = roll(a, inset), c = Math.cos(a) * (inside ? -1 : 1), u = Math.sin(a) * (inside ? -1 : 1);
    let first = -1;
    for (let j = 0; j <= cols; j++) {
      const s = s0 + ((s1 - s0) * j) / cols, p = at(G, s, h, d);
      // a soft sheen across the shoulder keeps the curve legible at night
      const sheen = Math.exp(-(((a - 0.6) / 0.3) ** 2)), pool = 0.75 + 0.25 * Math.cos((s - 10) * 0.42);
      g.color(inside ? '#6a6e72' : shadeHex(GREY, 0.86 + 0.2 * sheen));
      g.glow(inside ? 0.02 : fill(h) * pool + 0.06 * sheen);
      const v = g.vtx(p[0], p[1], p[2], G.nx * c, u, G.nz * c, s, h + a * 4);
      if (j === 0) first = v;
    }
    if (prev >= 0) for (let j = 0; j < cols; j++) {
      const A = prev + j, B = prev + j + 1, C = first + j + 1, D = first + j;
      if (inside) { g.tri(A, C, B); g.tri(A, D, C); } else { g.tri(A, B, C); g.tri(A, C, D); }
    }
    prev = first;
  }
  g.glow(0);
}

function shell(P: Pen, G: Frame) {
  const g = P.g, T = 0.9, n = segs(P);
  skin(P, G, S0, S1);
  P.use(S('paint', '#9a9ea2', 'panel', { glow: 0.04 }));
  P.floor(G, S0, BACK - 2, S1, -R, TOP, 1, 1);
  P.use(S('paint', '#6a6e72', 'none', { glow: 0.04 }));
  P.ceil(G, S0, BACK - 2, S1, -R, TOP - T, 0.7, 0.8);
  P.use(fin);
  g.box(G, S0, TOP - T, BACK - 2, S1, TOP, -R, F_LEFT | F_RIGHT | F_BACK, 1);
  // the shell's edge stands proud of both end walls
  for (const [a, b, out] of [[S0, S0 + 1.6, S0], [S1 - 1.4, S1, S1]] as const) {
    skin(P, G, a, b, T, true);
    const f = out === S0 ? P.sub(G, [out, -50], [out, 0]) : P.sub(G, [out, 0], [out, -50]);
    const X = (d: number) => (out === S0 ? d + 50 : -d);
    P.use(fin);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI / 2, a1 = ((i + 1) / n) * Math.PI / 2;
      const q = [roll(a0), roll(a1), roll(a1, T), roll(a0, T)].map(([d, h]) => [X(d), h] as Vec2);
      g.shape(f, q, 0);
    }
    const e0 = Math.min(X(0), X(-T)), e1 = Math.max(X(0), X(-T));
    P.rect(f, e0, PLINTH, e1, SPRING);
    P.use(clad('#7a7e82', 0.6)); g.box(G, a, PLINTH, -T, b, SPRING, 0, F_BACK, 1);
  }
}

/** Wall with a vertical falloff of night fill. */
function wall(P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, c: Hex = GREY, k = 1, ao = 1) {
  const g = P.g; P.use(clad(c));
  const V = (s: number, h: number) => { const p = at(f, s, h, d); g.glow(fill(h, k)); return g.vtx(p[0], p[1], p[2], f.nx, 0, f.nz, s, h, ao); };
  const i = V(s0, h0); V(s1, h0); V(s1, h1); V(s0, h1); g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3); g.glow(0);
}

/** One course of finned cladding: shaded under the fin above, lighter toward the fin below. Soft gradients
 *  keep the rhythm from shimmering at the distance the course sees it from. */
function course(P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, out: number, c: Hex, k: number) {
  const g = P.g, m = h0 + (h1 - h0) * 0.3;
  P.use(S('paint', c, 'none', { rough: -0.1 }));
  const V = (s: number, h: number, t: number, e = d) => { const p = at(f, s, h, e); g.color(shadeHex(c, t)); g.glow(fill(h, k * t * t)); return g.vtx(p[0], p[1], p[2], f.nx, 0, f.nz, s, h); };
  const band = (a: number, b: number, ta: number, tb: number, ea = d, eb = d) => { const i = V(s0, a, ta, ea); V(s1, a, ta, ea); V(s1, b, tb, eb); V(s0, b, tb, eb); g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3); };
  band(h0, m, 1.12, 1.08, d + out, d + out * 0.8);
  band(m, h1, 0.95, 0.68, d + out * 0.8, d);
  g.glow(0);
}

function fins(P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, out = 0.3, pitch = PITCH, c: Hex = GREY, k = 1) {
  if (P.far) return;
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), q = (h1 - h0) / n;
  for (let i = 0; i < n; i++) course(P, f, s0, h0 + i * q, s1, h0 + (i + 1) * q, d + 0.04, out, c, k);
}

function grille(P: Pen, f: Frame, s: number, h: number, d = 0, w = 1.1) {
  if (P.far) return;
  P.use(S('paint', '#5a5f64', 'none', { glow: 0.02 })); P.rect(f, s - w / 2, h - 0.5, s + w / 2, h + 0.5, d + 0.4);
}

function lamp(P: Pen, f: Frame, s: number, h: number, d: number, k = 0.45) {
  if (P.far) return;
  P.use(concrete); P.wash(f, s, h, d + 0.04, 2.6, 4, k);
  P.g.light('#ffe8cc', 2.4); P.trim(f, s - 0.3, h, d, s + 0.3, h + 0.25, d + 0.3, TV | F_BOTTOM);
}

/** North-west face: nine recessed finned bays over a concrete plinth. */
function front(P: Pen, G: Frame) {
  const A = 4.5, B = S1 - 1.4, n = 9, w = (B - A) / n, IN = -1.1;
  // plinth
  P.use(concrete); P.rect(G, S0 + 3, -3, S1, PLINTH, -1.6, 0.75, 1);
  P.use(clad('#8a8e92', 1.2)); P.ceil(G, S0, -1.6, S1, 0, PLINTH, 0.7, 0.9);
  P.use(fin); P.trim(G, S0, PLINTH, IN, S1, BAY0, 0.15, TH);
  wall(P, G, S0, BAY0, A, SPRING, 0, shadeHex(GREY, 0.86), 0.8); wall(P, G, B, BAY0, S1, SPRING, 0, shadeHex(GREY, 0.86), 0.8); wall(P, G, A, BAY1, B, SPRING, 0, shadeHex(GREY, 0.86), 0.8);
  if (P.far) { P.use(clad('#7c8186', 0.7)); P.rect(G, A, BAY0, B, BAY1); return; }
  P.use(clad('#7a7e82', 0.8)); P.ceil(G, A, IN, B, 0, BAY1, 0.6, 0.8); P.floor(G, A, IN, B, 0, BAY0);
  for (let i = 0; i < n; i++) {
    const a = A + i * w, b = a + w;
    fins(P, G, a, BAY0, b, BAY1, IN, 0.6, 1.6, '#868b90', 0.85);
  }
  for (let i = 0; i <= n; i++) {
    const s = Math.min(B - 0.5, Math.max(A + 0.5, A + i * w));
    P.use(S('paint', '#aeb2b6', 'panel', { glow: 0.14 })); P.trim(G, s - 0.45, BAY0, IN, s + 0.45, BAY1, 0.05, TV, 0.6);
  }
  // service doors and wall lamps along the plinth
  for (const s of [8, 24, 40, 56]) {
    P.use(S('metal', '#5a5e62', 'none', { glow: 0.08 })); P.rect(G, s - 1.3, 0, s + 1.3, 2.8, -1.55);
    lamp(P, G, s + 3.2, 4.2, -1.6);
  }
  // security lamps along the fascia
  P.g.light('#ffe6c8', 2.6);
  for (let i = 0; i < n; i += 2) { const s = A + (i + 0.5) * w; P.trim(G, s - 0.5, PLINTH + 0.2, 0.15, s + 0.5, PLINTH + 0.55, 0.45, TV | F_BOTTOM); }
  if (P.near) for (const s of [16, 48]) P.spill(G, s, 4.2, 0, '#ffe8cc', 10, 12);
}

/** Gable outline of the shell in an end frame. */
function gable(P: Pen, X: (d: number) => number, h0: number, back = BACK): Vec2[] {
  const n = segs(P), pts: Vec2[] = [[X(back), h0], [X(-0.3), h0]];
  for (let i = 0; i <= n; i++) { const [d, h] = roll((i / n) * Math.PI / 2, 0.3); pts.push([X(d), h]); }
  pts.push([X(back), TOP - 0.3]);
  return pts;
}

/** South-west end: two stepped finned blocks before the gable and a rounded corner with louvre bands. */
function southWest(P: Pen, G: Frame) {
  const g = P.g, E = S1 - 1.4;
  const gab = P.sub(G, [E, 0], [E, -50]);
  P.use(clad('#8e9398', 0.8)); g.shape(gab, gable(P, (d) => -d, -3, BACK + 1));
  if (!P.far) { P.use(dark); P.rect(gab, 22, HIGH, 32, TOP - 1.2, 0.05); }

  // outline of the blocks, left to right seen from outside
  const f = P.sub(G, [END, 0], [END, -50]), D0 = 3.5, D1 = 15.5, D2 = 27;
  const side = (d: number, h0: number, h1: number) => {
    const q = P.sub(G, [E, -d], [END, -d]);
    wall(P, q, 0, h0, q.len, h1, 0, '#969ba0', 0.9); fins(P, q, 0, Math.max(h0, 0), q.len, h1, 0, 0.3, PITCH, '#969ba0', 0.9);
  };
  side(D0, -3, LOW); side(D1, LOW, HIGH);
  wall(P, f, D0, -3, D1, LOW); wall(P, f, D1, -3, D2, HIGH);
  // roller door
  const r0 = 17.5, r1 = 24.5, rh = 7.5;
  fins(P, f, D0, 0, D1, LOW); fins(P, f, D1, rh, D2, HIGH);
  fins(P, f, D1, 0, r0, rh); fins(P, f, r1, 0, D2, rh);
  P.use(S('shutter', '#8a8e92', undefined, { glow: 0.14 })); P.rect(f, r0, 0, r1, rh, 0.08, 0.9, 0.7);
  if (!P.far) {
    P.use(fin); P.trim(f, r0 - 0.4, 0, 0, r0, rh + 0.5, 0.6); P.trim(f, r1, 0, 0, r1 + 0.4, rh + 0.5, 0.6); P.trim(f, r0, rh, 0, r1, rh + 0.5, 0.6, TH);
    for (const s of [9.5, 21]) for (const h of [14.1, 18]) grille(P, f, s, h);
    lamp(P, f, 13.5, 4.6, 0.5);
  }
  P.use(S('paint', '#8e9296', 'panel', { glow: 0.04 }));
  g.cap(ringIn(G, E, -D1, END, -D0), P.y + LOW); g.cap(ringIn(G, E, -D2, END, -D1), P.y + HIGH);

  // rounded corner
  const n = P.near ? 10 : 5, cx = 59.5, cd = -27, rad = 14, arc: Vec2[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; arc.push([cx + rad * Math.cos(a), cd - rad * Math.sin(a)]); }
  for (let i = 0; i < n; i++) {
    const q = P.sub(G, arc[i], arc[i + 1]), t = i / n;
    wall(P, q, 0, -3, q.len, HIGH, 0, shadeHex(GREY, 1 - 0.15 * t), 1 - 0.3 * t);
    const band = i >= Math.round(n * 0.25);
    const c = shadeHex(GREY, 1 - 0.15 * t), k = 1 - 0.3 * t;
    for (const [h0, h1, lv] of [[0, 9, 0], [9, 18, 1], [18, 22.5, 0], [22.5, 30, 1], [30, HIGH, 0]]) fins(P, q, 0, h0, q.len, h1, 0, 0.2, 1.5, band && lv ? '#7a7f84' : c, k);
  }
  P.use(S('paint', '#8e9296', 'panel', { glow: 0.04 }));
  g.cap(orient([...arc, [cx, cd] as Vec2].map(([s, d]) => plan2(G, s, d))), P.y + HIGH);
}

/** North-east end: finned gable, four-bay glazed strip and a low canopy. */
function northEast(P: Pen, G: Frame) {
  const g = P.g, E = S0 + 1.6, f = P.sub(G, [E, -50], [E, 0]), X = (d: number) => d + 50;
  P.use(clad('#969ba0', 0.9)); g.shape(f, gable(P, X, PLINTH, BACK + 1));
  const g0 = X(-33.5), g1 = X(-27.5);
  if (!P.far) {
    for (let h = PLINTH; h < TOP - 2; h += PITCH) {
      const t = h + PITCH, edge = t < SPRING ? -0.9 : -R + Math.sqrt(Math.max(0, (R - 0.9) ** 2 - (t - SPRING) ** 2));
      course(P, f, g1, h, X(edge), t, 0.04, 0.3, '#969ba0', 0.9);
    }
    for (const d of [-24, -16, -8]) for (const h of [8.2, 13.4, 17.3, 22.5]) grille(P, f, X(d), h);
  }
  P.use(S('glass', '#2a3238', 'none', { glow: 0.03 })); P.rect(f, g0, PLINTH, g1, TOP - 0.9, 0.06);
  if (P.near) {
    P.use(S('paint', '#a8acb0', 'none', { glow: 0.08 }));
    for (let i = 0; i <= 4; i++) { const s = g0 + ((g1 - g0) * i) / 4; P.rect(f, s - 0.08, PLINTH, s + 0.08, TOP - 0.9, 0.1); }
    for (let h = PLINTH + PITCH; h < TOP - 1; h += PITCH) P.rect(f, g0, h - 0.06, g1, h + 0.06, 0.1);
  }
  // dark ground floor under a canopy
  const low = P.sub(G, [E + 1.5, -50], [E + 1.5, 0]);
  P.use(S('concrete', '#4a4c4e', 'concrete', { glow: 0.06 })); P.rect(low, X(-34), -3, X(-1.6), PLINTH, 0, 0.8, 0.6);
  P.use(clad('#8a8e92', 1.2)); P.ceil(G, E, -34, E + 1.5, -1.6, PLINTH);
  P.use(fin); g.box(f, X(-34), PLINTH - 0.3, 0, X(-1), PLINTH + 0.3, 3.5, F_ALL, 0.8);
  P.lamps(f, X(-32), X(-3), 1.5, PLINTH - 0.3, 5, '#ffe8cc', 1.8);
}

/** South-east side: louvred annex and the long rear wall. */
function rear(P: Pen, G: Frame) {
  const g = P.g, a0 = 9, a1 = 60, d0 = -41;
  // annex
  const C: Vec2[] = [[a0, -33.5], [a1, -33.5], [a1, d0], [a0, d0]];
  const [ne, se] = [P.sub(G, C[3], C[0]), P.sub(G, C[2], C[3])];
  wall(P, ne, 0, -3, ne.len, ANNEX); fins(P, ne, 0, 0.5, ne.len, ANNEX);
  wall(P, se, 0, -3, se.len, ANNEX, 0, '#969ba0', 0.8);
  if (!P.far) {
    for (const [h0, h1, lv] of [[0, 6, 0], [6, 18, 1], [18, 21, 0], [21, 27, 1], [27, ANNEX, 0]]) fins(P, se, 0, h0, se.len, h1, 0, 0.25, 1.5, lv ? '#7a7f84' : '#969ba0', 0.8);
  }
  P.use(S('paint', '#8e9296', 'panel', { glow: 0.04 })); g.cap(ringIn(G, a0, d0, a1, -33.5), P.y + ANNEX);
  // clerestory above the annex and the wall behind it
  const up = P.sub(G, [S1, -33.5], [S0 + 1.6, -33.5]);
  P.use(S('glass', '#4a545c', 'none', { glow: 0.04 })); P.rect(up, 0, -3, up.len, TOP - 0.5);
  if (P.near) { P.use(fin); for (let s = 0; s < up.len; s += 1.6) P.rect(up, s, ANNEX, s + 0.15, TOP - 0.9, 0.06); }
}
