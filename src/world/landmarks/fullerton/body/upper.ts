// Terrace storeys, mansards and dormers, attics, sculpture and turrets.
import type { Surface, Vec2, Vec3 } from '../../_kit/kit';
import { H } from '../plan';
import { window_ } from './facade';
import { TER, TUR, TURRET_ELEVS, hash, type Elev } from './layout';
import { F, Hz, Sd, b, balustrade, box, bracket, cbox, globe, hero, joinery, lod, nextRoom, onElev, pane, poly, reveal, run, sunk, turn, wall, with_, xrow, type Hole } from './model';
import { K, slots } from './palette';

const hole = (x: number, y: number, w: number, h: number): Hole => [x - w / 2, x + w / 2, y, y + h];
const HIGH = slots(1.2);

/** Stepped pedestal carrying a fluted urn with a flame finial. */
export function trophy(x: number, y: number, z: number, k = 1) {
  if (lod === 2) return;
  b.save().translate(x, y, z).scale(k);
  const S = K.sculp;
  cbox(K.trim, 0, 0, 0, 1.7, 0.7, 1.7);
  if (lod === 1) { b.lathe(S, [[0.8, 0.7], [0.7, 1.5], [0.3, 1.9], [0.35, 2.4], [0, 3.1]], 0, 0, 0, 6); b.restore(); return; }
  cbox(K.trim, 0, 0.7, 0, 1.9, 0.14, 1.9, 'flrtbk');
  for (let i = 0; i < 4; i++) cbox(K.trim, 0, 0.84 + i * 0.13, 0, 1.6 - i * 0.2, 0.13, 1.6 - i * 0.2);
  cbox(S, 0, 1.36, 0, 0.8, 0.3, 0.8);
  b.lathe(S, [[0.36, 0], [0.3, 0.1], [0.16, 0.2], [0.2, 0.3], [0.38, 0.45], [0.44, 0.65], [0.4, 0.85], [0.46, 0.9], [0.46, 0.98], [0.3, 1.05], [0.22, 1.15], [0.26, 1.3], [0.16, 1.55], [0.05, 1.8], [0, 1.9]], 0, 1.66, 0, 8);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.785, c = Math.cos(a), s = Math.sin(a);
    b.ellipsoid(S, [c * 0.42, 2.45, s * 0.42], [0.1, 0.16, 0.1], 6, 4);
    b.ellipsoid(S, [c * 0.55, 1.5, s * 0.55], [0.14, 0.14, 0.14], 6, 4);
  }
  b.restore();
}

/** Dormer cut into a slope. (zf, yf) is the front foot, (zb, yb) the back head. */
function dormer(x: number, w: number, zf: number, yf: number, zb: number, yb: number, id: number) {
  const x0 = x - w / 2, x1 = x + w / 2, h = yb - yf;
  poly(K.white, [[x0, yf, zf], [x0, yf, zb], [x0, yb, zb]], [1, 0, 0]);
  poly(K.white, [[x1, yf, zf], [x1, yf, zb], [x1, yb, zb]], [-1, 0, 0]);
  Hz(K.zinc, x0, x1, zb, zf, yf);
  const o: Hole = [x0 + 0.16, x1 - 0.16, yf + 0.14, yb - 0.16], n = w > 3 ? 4 : 3;
  if (lod === 0) {
    wall(K.white, x0, x1, yf, yb, zb, [o]);
    reveal(K.white, o, zb, 0.18);
    pane(K.dormer, o, zb - 0.18, 0, id);
    joinery(K.dframe, o, zb - 0.18, n, 1, 0.13, 0.11);
    F(K.dframe, o[0] + 0.11, o[1] - 0.11, o[3] - 0.5, o[3] - 0.41, zb - 0.13);
    // Projecting hood and cheeks.
    box(K.white, x0 - 0.12, x1 + 0.12, yb - 0.08, yb + 0.12, zb - 0.4, zb + 0.45);
    Hz(K.zinc, x0 - 0.14, x1 + 0.14, zb - 0.4, zb + 0.47, yb + 0.13);
    for (const a of [x0 - 0.1, x1 - 0.02]) box(K.white, a, a + 0.12, yf + h * 0.2, yb - 0.08, zb, zb + 0.35, 'flr');
  } else {
    F(K.white, x0, x1, yf, yb, zb);
    pane(K.dormer, o, zb + 0.05, 3, id);
  }
}

/** Pitched roof slab with cut-in dormers. `hipped` replaces the gable at the start (-1) or end (1) with a tiled hip. */
function mansard(x0: number, x1: number, xs: readonly number[], ze: number, ye: number, yr: number, len: number, dw = 2.6, hipped = 0) {
  const at = (t: number, x: number): Vec3 => [x, ye + (yr - ye) * t, ze - len * t];
  const HR = 2.6, l = (t: number) => x0 + (hipped < 0 ? HR * t : 0), r = (t: number) => x1 - (hipped > 0 ? HR * t : 0);
  const slab = (a: number | null, c: number | null, t0: number, t1: number) => {
    const A0 = a ?? l(t0), C0 = c ?? r(t0), A1 = a ?? l(t1), C1 = c ?? r(t1);
    if (C1 - A1 > 1e-3) poly(K.roof, [at(t0, A0), at(t0, C0), at(t1, C1), at(t1, A1)], [0, 1, 0]);
  };
  const t0 = 0.2, t1 = 0.74;
  // Keep the end dormer clear of the hip.
  const cs = xs.map((x) => Math.min(r(t1) - (hipped > 0 ? dw / 2 + 0.35 : 0), Math.max(l(t1) + (hipped < 0 ? dw / 2 + 0.35 : 0), x)));
  if (lod === 2) {
    slab(null, null, 0, 1);
    for (const x of cs) { const p = at(0.4, x); pane(K.dormer, hole(x, p[1] - 0.3, dw - 0.5, 1.2), p[2] - 0.3, 3); }
  } else {
    slab(null, null, 0, t0); slab(null, null, t1, 1);
    let x: number | null = null;
    for (const c of cs) {
      slab(x, c - dw / 2, t0, t1); x = c + dw / 2;
      const A = at(t0, c), B = at(t1, c);
      dormer(c, dw, A[2], A[1], B[2], B[1], nextRoom());
    }
    slab(x, null, t0, t1);
    // Ridge capping.
    run(K.ridge, l(1), r(1), [[ze - len + 0.25, yr - 0.15], [ze - len + 0.05, yr + 0.12], [ze - len - 0.2, yr + 0.05]]);
  }
  for (const [x, k] of [[x0, -1], [x1, 1]]) {
    if (k !== hipped) { poly(K.stone, [[x, ye, ze], [x, ye, ze - len], [x, yr, ze - len]], [k, 0, 0]); continue; }
    const xi = x - k * HR, zb = TER.back;
    poly(K.roof, [[x, ye, ze], [x, ye, zb], [xi, yr, zb], [xi, yr, ze - len]], [k, 1, 0]);
    if (lod === 0) b.beam(K.ridge, [x, ye + 0.03, ze], [xi, yr + 0.03, ze - len], 0.22, 0.16);
  }
  return [l(1), r(1)] as const;
}

/** Curved console under the deep eave. */
function console_(x: number, z: number, top: number, reach: number) {
  if (lod === 1) { bracket(K.white, x - 0.35, x + 0.35, [[z, top - 1.3], [z + 0.4, top - 1.0], [z + reach, top - 0.25], [z + reach, top]], top); return; }
  const P: Vec2[] = [[z + 0.15, top - 1.5], [z + 0.3, top - 1.4]];
  for (let i = 0; i <= 3; i++) { const a = (i / 3) * Math.PI / 2; P.push([z + reach - (reach - 0.35) * Math.cos(a), top - 1.3 + 1.05 * Math.sin(a)]); }
  P.push([z + reach + 0.1, top - 0.2], [z + reach + 0.1, top]);
  bracket(K.white, x - 0.3, x + 0.3, P, top);
  if (hero) for (const k of [-0.38, 0.38]) bracket(K.whiteBit, x + k - 0.08, x + k + 0.08, P.map(([a, c], i): Vec2 => [i === P.length - 1 ? a - 0.15 : z + (a - z) * 0.85, top - (top - c) * 0.85]), top);
}

export function flag(x: number, y: number, z: number, len: number, h: number, dx: number, dz: number, seed: number) {
  const n = lod ? 1 : 6;
  for (const [k, s] of [[0, K.red], [1, K.cloth]] as [number, Surface][]) {
    const p = (t: number, m: number): Vec3 => {
      const w = Math.sin(t * 7 + seed) * 0.12 * t * len * 0.6, sag = t * h * 0.35;
      return [x + dx * t * len - dz * w, y - (k + m) * h / 2 - sag, z + dz * t * len + dx * w];
    };
    for (let i = 0; i < n; i++) {
      const q = [p(i / n, 0), p((i + 1) / n, 0), p((i + 1) / n, 1), p(i / n, 1)];
      poly(s, q, [-dz, 0, dx]); poly(s, q, [dz, 0, -dx]);
    }
  }
}

export function terrace(e: Elev) {
  const { L, cols: c, mids } = e, z = TER.wall, y = H.deck;
  const holes: Hole[] = [];
  mids.forEach((x) => {
    const id = nextRoom();
    if (e.step > 5) for (const k of [-0.75, 0.75]) { const o = hole(x + k, y + 0.15, 1.2, 3.3); window_(o, z, K.terrace, 2, 3, { id, sill: false, t: K.white }); holes.push(o); }
    else { const o = hole(x, y + 0.15, 1.8, 3.3); window_(o, z, K.terrace, 2, 3, { id, sill: false, t: K.white }); holes.push(o); }
  });
  wall(K.stone, 0, L, y, TER.soffit, z, lod ? [] : holes);
  Sd(K.stone, 0, y, TER.soffit, TER.back, z, -1); Sd(K.stone, L, y, TER.soffit, TER.back, z, 1);
  if (lod < 2) Hz(K.timber, 0.3, L - 0.3, z, -0.6, y + 0.03);

  // Balustrade with piers over the columns.
  if (lod === 2) F(K.white, 0, L, y, H.parapet, -0.2);
  else {
    mids.forEach((x, i) => {
      balustrade(c[i] + 0.3, c[i + 1] - 0.3, y, 1.2, -0.2, K.white, K.whiteBit, HIGH);
      // A run of light at the foot of every bay.
      with_({ glow: 0.9 + 0.4 * hash(i * 3 + e.i) }, () => F(K.cove, c[i] + 0.5, c[i + 1] - 0.5, y + 0.03, y + 0.15, -0.17));
    });
    for (const x of c) {
      box(K.white, x - 0.3, x + 0.3, y, H.parapet + 0.15, -0.6, -0.1, 'flrtk');
      if (lod === 0) box(K.whiteBit, x - 0.36, x + 0.36, H.parapet + 0.15, H.parapet + 0.27, -0.66, -0.04, 'flrtbk');
    }
    for (const [a, q] of [[0.1, c[0] - 0.3], [c[c.length - 1] + 0.3, L - 0.1]]) box(K.white, a, q, y, H.parapet, -0.5, -0.2, 'flrtk');
  }

  // Eave.
  const a = -0.3, q = L + 0.3;
  const ze = TER.eave, ys = TER.soffit;
  Hz(K.soffit, a, q, z, ze, ys, false);
  if (lod === 0) run(K.white, a, q, [[ze, ys], [ze, ys + 0.2], [ze + 0.08, ys + 0.24], [ze + 0.08, H.eave]], 0, 0, K.white);
  else box(K.white, a, q, ys, H.eave, z, ze, 'flr');
  if (lod === 0) { Sd(K.white, a, ys, H.eave, TER.back, ze, -1); Sd(K.white, q, ys, H.eave, TER.back, ze, 1); }
  if (lod < 2) for (const x of c) if (x > a && x < q) {
    console_(x, z, ys, 1.9);
    if (lod === 0) { box(K.white, x - 0.3, x + 0.3, y, ys - 1.4, z, z + 0.12, 'flr'); globe(K.bulb, x, 26.0, z + 0.3, 0.13, 6); }
  }
  // The ends beside the west attic are hipped.
  const hp = e.f!.tag === 'sw' ? -1 : e.f!.tag === 'nw' ? 1 : 0;
  const [r0, r1] = mansard(a, q, mids, ze, H.eave, H.ridge, TER.run, Math.min(3.6, e.step * 0.64), hp);
  const zr = ze - TER.run;
  Hz(K.deck, r0, r1, TER.back, zr, H.ridge);
  box(K.stone, a, q, H.eave, H.ridge, TER.back, zr, hp < 0 ? 'r' : hp > 0 ? 'l' : 'lr');
  trophy(0.9, y, -0.6); trophy(L - 0.9, y, -0.6);
  if (e.hero && lod < 2) for (const i of [4, 11]) {
    // Poles lean out from the attic course.
    const x = c[i], top = y + 7.5, tz = 3.2;
    b.tube(K.white, [[x, y - 0.8, 0.1], [x, top, tz]], (t) => 0.08 - 0.04 * t, { radial: 6 });
    globe(K.white, x, top, tz, 0.1, 6);
    flag(x, top - 0.15, tz - 0.05, 2.2, 1.5, 0.95, 0.3, i);
  }
}

/** Tiled slope rising in one plane from the eave to the terrace edge of the roof part, hipped at both ends. */
function lean(x0: number, x1: number, z0: number, z1: number, y: number, t: number, side: number) {
  const A: Vec3 = [x0, y, z1], B: Vec3 = [x1, y, z1], C: Vec3 = [x1, y, z0], D: Vec3 = [x0, y, z0];
  const P: Vec3 = [x0 + side, t, z0], Q: Vec3 = [x1 - side, t, z0];
  poly(K.roof, [A, B, Q, P], [0, 1, 0]); poly(K.roof, [B, C, Q], [1, 1, 0]); poly(K.roof, [D, A, P], [-1, 1, 0]);
  if (lod === 0) for (const [u, w] of [[A, P], [B, Q]]) b.beam(K.ridge, u, w, 0.25, 0.18);
}

/** Tiled wing behind a turret, carrying the same slope out to the edge of the terrace behind. */
function link(x0: number, x1: number, front: number, back: number, ye: number, yb: number) {
  poly(K.roof, [[x0, ye, front], [x1, ye, front], [x1, yb, back], [x0, yb, back]], [0, 1, 0]);
  box(K.stone, x0 + 0.1, x1 - 0.1, H.deck, ye, back, front - 0.1, 'flr');
  for (const [x, k] of [[x0 + 0.1, -1], [x1 - 0.1, 1]]) poly(K.stone, [[x, ye, front - 0.1], [x, ye, back], [x, yb, back]], [k, 0, 0]);
  if (lod < 2) box(K.trim, x0, x1, ye - 0.25, ye, front - 0.1, front, 'flrb');
}

/** Parapet, attic and short tiled roof over an end portico. The roof stops against the terrace of the roof part. */
export function porticoTop(e: Elev) {
  const { L, depth: d } = e, south = e.f!.tag === 'south', y = H.deck;
  box(K.trim, 0.1, L - 0.1, y, y + 0.9, -0.4, 0.1, 'flrtk');
  for (const x of [0.1, L - 0.5]) box(K.trim, x, x + 0.4, y, y + 0.9, -d, -0.4, 'lrt');
  if (lod === 0) {
    box(K.trim, 0.05, L - 0.05, y + 0.9, y + 1.05, -0.48, 0.18, 'flrtbk');
    for (const x of e.mids) F(K.shade, x - 1.4, x + 1.4, y + 0.25, y + 0.65, 0.11);
  }
  trophy(1.0, y + 0.9, -0.6); trophy(L - 1.0, y + 0.9, -0.6);

  // Joins with the roof part: northF o = -13.5 over x -10..13, southF o = -13.4 over x -9.6..10.
  const a = south ? 3.4 : 0.5, q = south ? L - 3.4 : L - 3.5, z = -d - (south ? 1.2 : 2.2), ye = 28.2, back = south ? -13.4 : -13.5;
  const n = 3, st = (q - a) / n, xs = [0, 1, 2].map((i) => a + (i + 0.5) * st);
  const holes = xs.map((x) => hole(x, 24.6, Math.min(2.6, st - 1.4), 2.0));
  holes.forEach((o) => {
    window_(o, z, K.win, 4, 2, { d: 0.45 });
    if (lod === 0) {
      // Heavy stepped surround.
      for (const k of [o[0] - 0.45, o[1] + 0.2]) box(K.trim, k, k + 0.25, o[2] - 0.5, o[3] + 0.5, z, z + 0.3);
      box(K.trim, o[0] - 0.5, o[1] + 0.5, o[3] + 0.25, o[3] + 0.55, z, z + 0.4);
    }
  });
  wall(K.stone, a - 1, q + 1, y, ye, z, lod ? [] : holes);
  box(K.stone, a - 1, q + 1, y, ye, back, z, 'lr');
  if (lod === 0) run(K.trim, a - 1, q + 1, [[z, ye - 0.7], [z + 0.2, ye - 0.6], [z + 0.2, ye - 0.4], [z + 0.6, ye - 0.3], [z + 0.65, ye]], 0, 0, K.trim);
  else box(K.trim, a - 1, q + 1, ye - 0.5, ye, z, z + 0.6, 'flrb');
  // `top` is the `meet` height of JOIN in roof/layout.ts.
  const top = south ? 32.3 : 31.9, ze = z + 0.7, at = (zz: number) => ye + ((top - ye) * (ze - zz)) / (ze - back);
  lean(a - 1.2, q + 1.2, back, ze, ye, top, 2.4);
  const c = L / 2, zf = south ? -11.2 : -11.6;
  link(c - (south ? 9.6 : 10), a + 1.6, zf, back, at(zf), top); link(q - 1.6, c + (south ? 10 : 13), zf, back, at(zf), top);
  if (lod < 2) for (const x of xs) {
    const zd = z - 0.5, yd = at(zd) - 0.05;
    box(K.white, x - 1.3, x + 1.3, yd, yd + 1.1, zd - 2.2, zd, 'flr');
    box(K.white, x - 1.45, x + 1.45, yd + 1.1, yd + 1.25, zd - 2.4, zd + 0.25, 'flrtb');
    const o = hole(x, yd + 0.25, 2.1, 0.7);
    pane(K.dormer, o, zd + 0.03, lod ? 3 : 0);
    if (!lod) joinery(K.dframe, o, zd + 0.03, 3, 1, 0.1);
  }
}

/** Three-window attic over a wing. */
export function wingAttic(e: Elev) {
  const west = e.i === 1 || e.i === 32, L = e.L, x = L / 2, z = -1.4, top = 27.7, back = west ? -4.5 : -7.5;
  const id = nextRoom(), holes = [-1, 0, 1].map((i) => hole(x + i * 1.55, 25.6, 1.05, 1.4));
  for (const o of holes) window_(o, z, K.terrace, 1, 2, { id, sill: false });
  wall(K.stone, 0.3, L - 0.3, H.deck, top, z, lod ? [] : holes);
  box(K.stone, 0.3, L - 0.3, H.deck, top, back, z, 'lrk');
  for (const [y, o] of [[24.7, 0.45], [top - 0.35, 0.35]]) {
    if (lod === 0) turn(0, z, 0, () => run(K.trim, 0.3, L - 0.3, [[0, y - 0.1], [o * 0.5, y], [o, y + 0.1], [o, y + 0.35], [0, y + 0.4]], 1, 1));
    else box(K.trim, 0.1, L - 0.1, y, y + 0.35, z, z + o, 'flrtb');
    if (lod === 0) for (const k of [-1, 1]) turn(k < 0 ? 0.3 : L - 0.3, z, (k * Math.PI) / 2, () => {
      const len = z - back;
      run(K.trim, k < 0 ? -len : 0, k < 0 ? 0 : len, [[0, y - 0.1], [o * 0.5, y], [o, y + 0.1], [o, y + 0.35], [0, y + 0.4]], k < 0 ? 0 : 1, k < 0 ? 1 : 0);
    });
  }
  Hz(K.deck, 0.3, L - 0.3, back, z, top);
  if (lod < 2) {
    box(K.trim, 0.3, L - 0.3, top, top + 0.6, z - 0.3, z, 'flrtk');
    // The west blocks tuck into the base of the roof part's attic.
    if (!west) box(K.leaf, 0.8, L - 0.8, top, top + 0.8, back + 0.3, back + 1.1, 'flrt');
  }
}

// ---------- turrets ----------

function ring(s: Surface, h: number, prof: readonly Vec2[]) { turn(0, h, 0, () => run(s, -h, h, prof, 1, 1)); }

export function turrets() {
  for (let n = 0; n < 4; n++) {
    const { s, k, top, plinth } = TUR, cap = H.cap;
    for (let i = 0; i < 4; i++) onElev(TURRET_ELEVS[n * 4 + i], () => {
      const o = hole(0, 25.5, 1.4, 3.3);
      window_(o, s, K.win, 2, 4, { d: 0.4, sill: false });
      const vents = lod ? [] : [-0.9, 0, 0.9].map((q) => hole(q, top - 1.2, 0.5, 0.32));
      wall(K.stone, -s, s, H.deck, top - 0.6, s, lod ? [] : [o, ...vents]);
      for (const h of vents) sunk(h, s, 0.12, K.stone);
      if (lod === 2) { ring(K.trim, s, [[0, top - 0.6], [0.8, top - 0.1], [0.8, top + 0.3]]); }
      else ring(K.trim, s, lod ? [[0, top - 0.6], [0.8, top - 0.2], [0.85, top + 0.3], [0.3, top + 0.3]]
        : [[0, top - 0.75], [0.12, top - 0.7], [0.12, top - 0.45], [0.75, top - 0.4], [0.75, top - 0.05], [0.88, top + 0.05], [0.9, top + 0.3], [0.4, top + 0.32]]);
      // Flared plinth and lantern.
      ring(K.trim, k, lod === 2 ? [[0.9, top + 0.3], [0, plinth], [0, cap]] : [[1.0, top + 0.3], [0.55, top + 0.45], [0.3, top + 0.7], [0.2, top + 1.0], [0.2, plinth - 0.1], [0, plinth], [0, cap - 0.45], [0.2, cap - 0.35], [0.25, cap]]);
      if (lod < 2) {
        // X balcony on corbels.
        box(K.white, -1.7, 1.7, 23.7, 25.3, s, s + 0.75, 'flrtb');
        xrow(-1.45, 1.45, 23.9, 25.1, s + 0.755, 1, K.whiteBit, K.void, lod === 0);
        if (lod === 0) {
          for (const q of [-1.25, 1.25]) bracket(K.bit, q - 0.25, q + 0.25, [[s, 23.0], [s + 0.3, 23.1], [s + 0.4, 23.4], [s + 0.65, 23.55], [s + 0.65, 23.7]], 23.7);
          for (const q of [-1, 1]) {
            box(K.stone, q * 2.3 - 0.55, q * 2.3 + 0.55, H.deck, top - 1.6, s, s + 0.22, 'flr');
            box(K.trim, q * 2.3 - 0.65, q * 2.3 + 0.65, top - 1.6, top - 1.35, s, s + 0.32);
            box(K.trim, q * 1.3 - 0.18, q * 1.3 + 0.18, 25.3, top - 1.6, s, s + 0.12, 'flr');
          }
          for (const q of [-0.9, 0, 0.9]) box(K.bit, q - 0.3, q + 0.3, top - 1.26, top - 1.2, s, s + 0.08);
          for (let x = -2.5; x <= 2.6; x += 1.0) box(K.bit, x - 0.16, x + 0.16, top - 0.62, top - 0.4, s + 0.1, s + 0.65, 'flrb');
          box(K.trim, -1.0, 1.0, 28.98, 29.15, s, s + 0.2);
        }
        for (const q of [-1.35, 0, 1.35]) xrow(q - 0.5, q + 0.5, plinth + 0.75, plinth + 1.75, k + 0.005, 1, K.whiteBit, K.void, lod === 0);
        if (lod === 0) box(K.trim, -k, k, plinth + 0.45, plinth + 0.6, k, k + 0.1, 'ftb');
      }
      // Gabled cap: gables on faces 0 and 2.
      const e = k + 1.25, rise = 1.25, th = 0.32;
      if (i % 2 === 0) {
        for (const q of [-1, 1]) {
          const A: Vec3 = [q * e, cap, e], C: Vec3 = [0, cap + rise, e], A2: Vec3 = [q * e, cap, 0], C2: Vec3 = [0, cap + rise, 0];
          const up = (p: Vec3): Vec3 => [p[0], p[1] + th, p[2]];
          poly(K.soffit, [A, C, C2, A2], [0, -1, 0]);
          poly(K.zinc, [up(A), up(C), up(C2), up(A2)], [0, 1, 0]);
          poly(K.white, [A, C, up(C), up(A)], [0, 0, 1]);
          poly(K.white, [A, A2, up(A2), up(A)], [q, 0, 0]);
        }
        const g = k + 0.25, gy = cap + rise * (1 - g / e);
        poly(K.trim, [[-g, cap, g], [g, cap, g], [g, gy, g], [0, cap + rise, g], [-g, gy, g]], [0, 0, 1]);
        for (const q of [-1, 1]) Sd(K.trim, q * g, cap, gy, -g, g, q as 1 | -1);
        if (lod < 2) {
          // Inner pediment.
          const p = 2.3, py = cap + 0.05, pr = 0.75, pz = g + 0.18;
          poly(K.shade, [[-p + 0.4, py + 0.15, g + 0.02], [p - 0.4, py + 0.15, g + 0.02], [0, py + pr - 0.12, g + 0.02]], [0, 0, 1]);
          box(K.white, -p, p, py - 0.05, py + 0.13, g, pz);
          for (const q of [-1, 1]) {
            const A: Vec3 = [q * p, py + 0.1, pz], C: Vec3 = [0, py + pr + 0.05, pz], u = (v: Vec3, zz = pz): Vec3 => [v[0], v[1] + 0.16, zz];
            poly(K.white, [A, C, u(C), u(A)], [0, 0, 1]);
            poly(K.white, [u(A), u(C), u(C, g), u(A, g)], [0, 1, 0]);
            poly(K.white, [A, C, [0, C[1], g], [A[0], A[1], g]], [0, -1, 0]);
          }
        }
      }
    });
  }
}
