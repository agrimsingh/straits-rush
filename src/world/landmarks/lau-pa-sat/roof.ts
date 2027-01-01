// Wheel roof, vent caps, cresting, skylit wells and the central drum.
import type { Surface, Vec2 } from '../_kit/kit';
import { MASK } from './atlas';
import type { Geo, P3 } from './geo';
import type { Look } from './look';
import { A, CEIL, DECK, DRUM, DRUM_EAVE, DRUM_Y, E, G, LANT, PITCH, R, T, edgeDist, faceRot, roofY, wellRaised } from './plan';

const CAP = 1.8, LIFT = 0.55, UNDER = 0.14;
/** Eave level of the inner roof beside raised wells. */
const raised = (h: number) => G - (CEIL + h - E) / PITCH;
export const innerG = (w0: number) => { const w = ((w0 % 8) + 8) % 8; return wellRaised(w) ? raised(w === 0 || w === 3 ? 0.9 : 0.6) : G; };
export const DECK_IN = 5.3;
const C8 = Math.cos(Math.PI / 8), S8 = Math.sin(Math.PI / 8);

const SL = Math.hypot(1, PITCH);
const armUV = (p: P3): Vec2 => [p[2], -Math.abs(p[0]) * SL];
const ringUV = (p: P3): Vec2 => [p[0], -Math.abs(p[2] - R) * SL];
const UP: P3 = [0, 1, 0], DN: P3 = [0, -1, 0];

/** Inner-side faces for one half sector (s = ±1), limited to q <= g. */
function innerFaces(g: number, s: number, end: number, lift: number) {
  const M0 = (u: number, d: number, q: number): P3 => [s * u, roofY(q) + lift, d];
  const di = R - g;
  const ring: P3[][] = [[M0(0, R, 0), M0(g, R, 0), M0(g, di, g)], [M0(g, R, 0), M0(R * T, R, 0), M0(di * T, di, g), M0(g, di, g)]];
  const dv = g / T;
  const arm = dv <= end ? [M0(0, end, 0), M0(g, end, g), M0(g, R - g, g), M0(0, R, 0)]
    : [M0(0, end, 0), M0(end * T, end, end * T), M0(g, dv, g), M0(g, R - g, g), M0(0, R, 0)];
  return { ring, arm };
}

function crest(g: Geo, L: Look, a: P3, b: P3, h = 0.55) {
  if (g.lod > 1) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    tiles(g, L.trimCut, a, b, h * 2, h, MASK.crest);
}
/** Repeat a mask strip along a→b; height extends upward (negative hangs down). */
export function tiles(g: Geo, m: Surface, a: P3, b: P3, tile: number, h: number, r: readonly [number, number, number, number]) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / tile));
  const at = (t: number, o: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + o, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    if (h > 0) g.card(m, at(t0, 0), at(t1, 0), at(t1, h), at(t0, h), r);
    else g.card(m, at(t0, h), at(t1, h), at(t1, 0), at(t0, 0), r);
  }
}

export function buildRoof(g: Geo, L: Look) {
  const lod = g.lod;
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    for (const s of [1, -1]) {
      const w = s > 0 ? k : k - 1, gi = innerG(w);
      const O = (u: number, d: number, q: number, o = 0): P3 => [s * u, roofY(q) + o, d];
      const outer = (gg: number, o: number) => [[O(0, R, 0, o), O(gg, R, 0, o), O(gg, R + gg, gg, o)], [O(gg, R, 0, o), O(R * T, R, 0, o), O((R + gg) * T, R + gg, gg, o), O(gg, R + gg, gg, o)]];
      const armOut = (gg: number, o: number, end: number) => [O(0, R, 0, o), O(gg, R + gg, gg, o), O(gg, end, gg, o), O(0, end, 0, o)];
      const skin = (m: Surface, hint: P3, o: number) => {
        for (const f of outer(G, o)) g.opoly(m, f, hint, ringUV);
        g.opoly(m, armOut(G, o, A), hint, armUV);
        const inn = innerFaces(gi, s, DRUM, o);
        for (const f of inn.ring) g.opoly(m, f, hint, ringUV);
        g.opoly(m, inn.arm, hint, armUV);
      };
      g.set(0.05);
      skin(L.roof, UP, 0);
      if (lod < 2) { g.set(1, 1, 1); skin(L.ceil, DN, -UNDER); }

      // vent caps
      const capTop = (u: number, d: number): P3 => O(u, d, 0, LIFT + 0.02);
      if (lod < 2) {
        const end = 13.2;
        const inn = innerFaces(CAP, s, end, LIFT);
        g.set(0.05);
        for (const f of [...outer(CAP, LIFT), ...inn.ring]) g.opoly(L.roof, f, UP, ringUV);
        g.opoly(L.roof, inn.arm, UP, armUV);
        g.set(0, 0.5);
        const skirt = (u0: number, d0: number, u1: number, d1: number) => g.card(L.vent, O(u0, d0, CAP, 0), O(u1, d1, CAP, 0), O(u1, d1, CAP, LIFT), O(u0, d0, CAP, LIFT), [0, 0, 8, 0.5]);
        skirt(CAP, end, CAP, R - CAP);
        skirt(CAP, R - CAP, (R - CAP) * T, R - CAP);
        skirt(CAP, R + CAP, (R + CAP) * T, R + CAP);
        g.opoly(L.vent, [O(0, end, 0, 0), O(CAP, end, CAP, 0), O(CAP, end, CAP, LIFT), O(0, end, 0, LIFT)], [0, 0, -1]);
        g.set(0.06);
        crest(g, L, capTop(0, R), capTop(R * T, R));
        if (s > 0) crest(g, L, capTop(0, end), capTop(0, R));
        if (lod === 0) {
          g.beam(L.trim, O(CAP, R + CAP, CAP, LIFT - 0.05), O((R + CAP) * T, R + CAP, CAP, LIFT - 0.05), 0.06, 0.12);
          g.beam(L.ridge, O(CAP, R, 0, LIFT), capTop(R * T, R), 0.1, 0.1);
        }
      } else {
        g.set(0.06);
        g.beam(L.trim, capTop(0, R), capTop(R * T, R), 0.3, 0.4);
        if (s > 0) g.beam(L.trim, capTop(0, 13.2), capTop(0, R), 0.3, 0.4);
      }
      // hip line and outer eave trim
      g.set(0.05);
      if (s > 0 && lod < 2) g.beam(L.ridge, O(R * T, R, 0, 0.03), O(A * T, A, G, 0.03), 0.22, 0.16);
      g.set(lod === 2 ? 0.25 : 0.22);
      eave(g, L, O(G, A, G), O(A * T, A, G));
      eave(g, L, O(G, A, G), O(0, A, 0), true);
      if (lod < 2) {
        // fascia closing the thickness
        g.set(0.22);
        g.opoly(L.trim, [O(G, A, G), O(0, A, 0), O(0, A, 0, -0.2), O(G, A, G, -0.2)], [0, 0, 1]);
        g.opoly(L.trim, [O(G, A, G), O(A * T, A, G), O(A * T, A, G, -0.2), O(G, A, G, -0.2)], [0, 0, 1]);
      }
      if (lod < 2) {
        // modelled tile courses on the slopes seen from the street
        g.set(0.02);
        for (let q = 2.3; q < G - 0.1; q += lod ? 0.5 : 0.36) {
          if (q < gi - 0.2) g.opoly(L.ridge, [O(q, R - q, q, 0.05), O((R - q) * T, R - q, q, 0.05), O((R - q) * T, R - q, q, -0.01), O(q, R - q, q, -0.01)], [0, 0.3, -1]);
          if (q < gi - 0.2) g.opoly(L.ridge, [O(q, Math.max(DRUM, q / T), q, 0.05), O(q, R - q, q, 0.05), O(q, R - q, q, -0.01), O(q, Math.max(DRUM, q / T), q, -0.01)], [s, 0.3, 0]);
          g.opoly(L.ridge, [O(q, R + q, q, 0.05), O((R + q) * T, R + q, q, 0.05), O((R + q) * T, R + q, q, -0.01), O(q, R + q, q, -0.01)], [0, 0.3, 1]);
          if (q < G - 0.6) g.opoly(L.ridge, [O(q, R + q, q, 0.05), O(q, A, q, 0.05), O(q, A, q, -0.01), O(q, R + q, q, -0.01)], [s, 0.3, 0]);
        }
        // gutter along the eave and a finial at the gable apex
        g.set(0.06);
        g.beam(L.gutter, O(G, A + 0.1, G, -0.08), O(A * T, A + 0.1, G, -0.08), 0.14, 0.12);
      }
      if (lod === 0) {
        g.set(0.1);
        if (s > 0) {
          g.lathe(L.trim, [[0.08, -0.5], [0.1, 0], [0.16, 0.2], [0.06, 0.4], [0.1, 0.55], [0, 1.1]], 0, roofY(0), A, 6);
          g.disc(L.trimCut, 0, roofY(0) - 0.55, A + 0.05, 0.5, 8, MASK.medal, Math.PI, Math.PI * 2);
        }
        // valley flashing
        g.set(0.05);
        g.beam(L.gutter, O(0, R, 0, 0.02), O(G, A, G, 0.02), 0.3, 0.05);
      }
    }
    well(g, L, k);
    drum(g, L, k);
  });
}

/** Lowest height trim may reach at a point in the current frame. */
const lim = (g: Geo, x: number, z: number) => (edgeDist(g.wx(x, z), g.wz(x, z)) < 3.5 ? CEIL + 0.08 : -9);

function eave(g: Geo, L: Look, a: P3, b: P3, rake = false) {
  const drop = rake ? 0.62 : 0.5;
  const at = (t: number, o: number, dz = 0.03): P3 => {
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
    return [x, o > 0 ? Math.max(y - o, Math.min(y, lim(g, x, z))) : y - o, z + dz];
  };
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (g.lod === 0) {
    g.beam(L.trim, [a[0], a[1] - 0.08, a[2]], [b[0], b[1] - 0.08, b[2]], 0.14, 0.2, [0, 1, 0]);
    // modelled toothed bargeboard: a board and one pointed slat per tooth
    const n = Math.max(2, Math.round(len / 0.26));
    for (let i = 0; i < 8; i++) g.opoly(L.trim, [at(i / 8, 0.12), at((i + 1) / 8, 0.12), at((i + 1) / 8, 0.12 + drop * 0.45), at(i / 8, 0.12 + drop * 0.45)], [0, 0, 1]);
    for (let i = 0; i < n; i++) {
      const t0 = (i + 0.08) / n, t1 = (i + 0.92) / n, tm = (t0 + t1) / 2;
      const p0 = at(t0, 0.1 + drop * 0.45), p1 = at(t1, 0.1 + drop * 0.45), p2 = at(t1, 0.12 + drop * 0.75), p3 = at(tm, 0.12 + drop), p4 = at(t0, 0.12 + drop * 0.75);
      if (p0[1] - p3[1] < 0.08) continue;
      g.opoly(L.trim, [p0, p1, p2, p3, p4], [0, 0, 1]);
      if (rake) g.opoly(L.whiteShade, [p1, p2, [p2[0], p2[1], p2[2] - 0.05], [p1[0], p1[1], p1[2] - 0.05]], [p1[0] - p0[0], 0, 0]);
    }
  } else {
    if (g.lod === 1) {
      const n = Math.max(2, Math.round(len / 0.5)), m = drop * 0.55;
      for (let i = 0; i < 4; i++) g.opoly(L.trim, [at(i / 4, -0.03), at((i + 1) / 4, -0.03), at((i + 1) / 4, m), at(i / 4, m)], [0, 0, 1]);
      for (let i = 0; i < n; i++) g.opoly(L.trim, [at(i / n, m), at((i + 1) / n, m), at((i + 0.5) / n, drop)], [0, 0, 1]);
    } else for (let i = 0; i < 4; i++) g.opoly(L.trim, [at(i / 4, -0.03), at((i + 1) / 4, -0.03), at((i + 1) / 4, 0.45), at(i / 4, 0.45)], [0, 0, 1]);
  }
}

/** Skylight over well w, built in the frame of face w on its +u side. */
function well(g: Geo, L: Look, w: number) {
  const gw = innerG(w), y = roofY(gw) - 0.12;
  // well frame: axis along the bisector. Map face coords to well coords.
  const toW = (u: number, d: number): Vec2 => [u * C8 - d * S8, u * S8 + d * C8];
  const tip = toW(gw, gw / T), cor = toW(gw, R - gw), mid = (R - gw) / C8;
  g.at(0, 0, Math.PI / 8, () => {
    const hx = -cor[0], zc = cor[1], zt = tip[1];
    const F = (x: number, z: number, o = 0): P3 => [x, y + o, z];
    const outline = (o: number): P3[] => [F(0, zt - 0.1, o), F(hx + 0.1, zc, o), F(0, mid + 0.1, o), F(-hx - 0.1, zc, o)];
    g.set(0.08, 0.7);
    g.opoly(L.zinc, outline(0), UP);
    if (g.lod < 2) { g.set(1, 1, 1); g.opoly(L.ceil, outline(-0.08), DN); }
    // hipped glazed lantern
    const rise = 1.3, curb = 0.3, k = 0.9;
    const zc0 = (zc + zt + mid) / 3;
    const sc = (x: number, z: number, o: number): P3 => F(x * k, zc0 + (z - zc0) * k, o);
    const base = [sc(0, zt, curb), sc(hx, zc, curb), sc(0, mid, curb), sc(-hx, zc, curb)];
    const foot = base.map((p): P3 => [p[0], y - 0.05, p[2]]);
    const apex = F(0, zc - 1.0, curb + rise);
    for (let i = 0; i < 4; i++) {
      const a = base[i], b = base[(i + 1) % 4], hint: P3 = [(a[0] + b[0]) / 2, 2, (a[2] + b[2]) / 2 - zc0];
      g.set(0.1); if (g.lod < 2) g.opoly(L.gutter, [foot[i], foot[(i + 1) % 4], b, a], hint);
      g.set(0.22, 0.9); g.opoly(L.glazing, [a, b, apex], UP);
      if (g.lod === 0) {
        g.set(0.1); g.beam(L.trim, a, apex, 0.09, 0.09);
        for (const t of [0.25, 0.5, 0.75]) g.rod(L.trim, [a[0] + (b[0] - a[0]) * t, a[1], a[2] + (b[2] - a[2]) * t], apex, 0.04);
        // seen from inside the cover is opened beneath the lantern
        g.set(0.7);
        g.opoly(L.sky, [[foot[i][0], y - 0.12, foot[i][2]], [foot[(i + 1) % 4][0], y - 0.12, foot[(i + 1) % 4][2]], [0, y - 0.12, zc - 1.0]], DN);
        g.set(1);
        const f0: P3 = [foot[i][0], y - 0.18, foot[i][2]], f1: P3 = [foot[(i + 1) % 4][0], y - 0.18, foot[(i + 1) % 4][2]], fc: P3 = [0, y - 0.18, zc - 1.0];
        g.beam(L.iron, f0, f1, 0.14, 0.16); g.beam(L.iron, f0, fc, 0.1, 0.12);
        for (const t of [0.33, 0.66]) g.rod(L.iron, [f0[0] + (f1[0] - f0[0]) * t, f0[1], f0[2] + (f1[2] - f0[2]) * t], fc, 0.04);
      }
    }
  });
}

function drum(g: Geo, L: Look, k: number) {
  const hw = DRUM * T, top = DRUM_Y - 0.25;
  const wallY = (u: number) => roofY(Math.abs(u)) - 0.1;
  const halves = (d: number) => [1, -1].map((s): P3[] => [[s * hw, wallY(hw), d], [0, wallY(0), d], [0, top, d], [s * hw, top, d]]);
  g.set(0.2, 0.85);
  for (const h of halves(DRUM)) g.opoly(L.drumWall, h, [0, 0, 1]);
  if (g.lod < 2) { g.set(0.9); for (const h of halves(DRUM - 0.1)) g.opoly(L.drumIn, h, [0, 0, -1]); }
  if (g.lod === 0) {
    // modelled louvre blades and posts on the drum
    g.set(0.2, 0.9);
    for (let y = wallY(hw) + 0.5; y < top - 0.1; y += 0.32) for (const s of [-1, 1]) {
      const u0 = Math.max(0, (roofY(0) + 0.15 - y) / PITCH);
      if (u0 > hw - 0.3) continue;
      g.opoly(L.white, [[s * u0, y + 0.12, DRUM + 0.02], [s * hw, y + 0.12, DRUM + 0.02], [s * hw, y - 0.08, DRUM + 0.16], [s * u0, y - 0.08, DRUM + 0.16]], [0, 0.6, 1]);
    }
    for (const u of [-hw * 0.5, 0, hw * 0.5, hw]) g.blk(L.white, u, wallY(u), DRUM + 0.1, 0.16, top - wallY(u), 0.2, 'yYz');
  }
  // roof facet up to the deck
  const e = DRUM_EAVE, inner = DECK_IN;
  const f = (o: number): P3[] => [[-e * T, DRUM_Y + o, e], [e * T, DRUM_Y + o, e], [inner * T, DECK + o, inner], [-inner * T, DECK + o, inner]];
  g.set(0.05); g.opoly(L.roof, f(0), UP, (p) => [p[0], -p[2] * 1.15]);
  if (g.lod < 2) {
    // ceiling rises to the square opening under the lantern
    const c = f(-UNDER);
    const sq = (side: 1 | -1): P3 => {
      const a = faceRot(k) + (side * Math.PI) / 8, dx = Math.sin(a), dz = Math.cos(a), m = (LANT - 0.1) / Math.max(Math.abs(dx), Math.abs(dz));
      const X = dx * m, Z = dz * m, cc = Math.cos(faceRot(k)), ss = Math.sin(faceRot(k));
      return [X * cc - Z * ss, DECK + 0.1, X * ss + Z * cc];
    };
    g.set(0.9, 1, 1);
    const L0 = sq(-1), R0 = sq(1);
    if (k % 2 === 0) g.opoly(L.ceil, [c[0], c[1], R0, L0], DN, (p) => [p[0], p[2]]);
    else {
      const m = (LANT - 0.1) * Math.SQRT2;
      const C: P3 = [0, DECK + 0.1, m];
      g.opoly(L.ceil, [c[0], [0, c[0][1], e], C, L0], DN, (p) => [p[0], p[2]]);
      g.opoly(L.ceil, [[0, c[0][1], e], c[1], R0, C], DN, (p) => [p[0], p[2]]);
    }
  }
  if (g.lod < 2) { g.set(0.8); g.opoly(L.ceil, [[-hw, top, DRUM], [hw, top, DRUM], [e * T, DRUM_Y - UNDER, e], [-e * T, DRUM_Y - UNDER, e]], DN); }
  g.set(0.12);
  if (g.lod < 2) eave(g, L, [-e * T, DRUM_Y, e], [e * T, DRUM_Y, e]);
  else g.opoly(L.trim, [[-e * T, DRUM_Y, e], [e * T, DRUM_Y, e], [e * T, DRUM_Y - 0.4, e], [-e * T, DRUM_Y - 0.4, e]], [0, 0, 1]);
  if (g.lod < 2) {
    g.set(0.02);
    for (let t = 0.15; t < 1; t += 0.14) {
      const d = e + (inner - e) * t, y = DRUM_Y + (DECK - DRUM_Y) * t;
      g.opoly(L.ridge, [[-d * T, y + 0.06, d], [d * T, y + 0.06, d], [d * T, y - 0.01, d], [-d * T, y - 0.01, d]], [0, 0.3, 1]);
    }
  }
  if (g.lod < 2) { g.set(0.03); g.beam(L.ridge, [e * T, DRUM_Y + 0.04, e], [inner * T, DECK + 0.04, inner], 0.18, 0.14); }
}
