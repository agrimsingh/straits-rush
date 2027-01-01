// Maxwell Food Centre for races: the walk-in venue's surveyed plan, rebuilt lightly for the stretch dressing material.
// Geometry is in the venue's frame: -x faces Maxwell Road, -z faces South Bridge Road, y = 0 is the hall floor.
import { AISLES, columns, EAVE, frameZ, GAP0, GAP1, hash, PITCH, PORCH, RIDGE, ROOF_Z0, ROOF_Z1, stalls, tables, TOILET, VALLEYS, Z0, Z1, type Stall, type Table } from '../../../interiors/venues/maxwell/layout';
import { trading } from '../../../interiors/venues/maxwell/menus';
import { LAMP_ROWS, LAMP_Y, lamps, RACKS, RUNS, seating, tieY, TIE_END, trussSpan } from '../../../interiors/venues/maxwell/plan';
import { bays, gablePosts, PORCH_COLS, WALLS } from '../../../interiors/venues/maxwell/shell';
import { APRON, outline, SLABS } from '../../../interiors/venues/maxwell/site';
import { G, M, Rng, S, STRIDE, Xf, cross, dot, sub as minus, type Rect, type V } from '../../stretch/dress/geo';
import { BOARDS, cell, FAR, headOf, kitchenOf, LINES, MENUS, ROOFS, sub } from './cells';

export interface Tune {
  /** Irradiance under the downlights, inside stalls and in the open hall. */
  hall: number; stall: number; lamp: number;
  /** Emission of sign heads, menus and fixtures. */
  sign: number; menu: number; glow: number;
  /** Spill on the outside faces and the enclosure that lets it through at dusk. */
  spill: number; spillEnc: number;
  /** Tint of the roof sheet. */
  roof: number;
  /** Emission of the entrance boards and a lift on the gables. */
  board: number; gable: number;
  lanterns: number;
}
export const TUNE: Tune = { hall: 0.38, stall: 1.7, lamp: 1.15, sign: 0.85, menu: 0.6, glow: 4, spill: 0.5, spillEnc: 0.6, roof: 0xffffff, board: 0.08, gable: 0.04, lanterns: 1 };

const OCHRE = 0xc8925a, OCHRE2 = 0xb98458, FOOT = 0x5a3c30, CREAM = 0xd6d0c4, WHITE = 0xcfcac0, TRIM = 0x9a5238, WOOD = 0xa86c50, UNDER = 0xb8b2a8;
const IRON = 0x2a2a2c, FASCIA = 0x5a5650, TILE = 0xc4beb0, GRANITE = 0x8a867e, GREEN = 0x3a7a2c;

const WARM: V = [1.0, 0.88, 0.72], COOL: V = [0.96, 0.97, 1.0];
const sc = (c: V, k: number): V => [c[0] * k, c[1] * k, c[2] * k];

export interface Seat { x: number; z: number; yaw: number; pose: string; seat?: number; style?: string }
export interface Model { g: G; people: Seat[]; open: number; total: number }

/** Stalls trading at `hour`, by the venue's reported hours. */
export function openAt(s: Stall, hour: number) { return s.open && trading(s, hour); }
/** Side entrance on Maxwell Road, at the cross passage. */
export const GATE = (GAP0 + GAP1) / 2;
/** Outside trading hours the hall keeps its early evening pattern. */
export const serviceHour = (h: number) => (h < 9 || h > 20.5 ? 19.3 : h);
/** Share of the venue's diners present, as the walk-in venue counts them. */
export const occupancy = (h: number) => (h < 6.5 || h > 22.5 ? 0.1 : h > 11.5 && h < 14 ? 1 : h > 18 && h < 20.5 ? 0.75 : 0.6);

/**
 * The `n` people best seen from the road: diners at the tables nearest Maxwell Road, spread along
 * the frontage, with a few stall keepers behind them.
 */
export function roadside(people: Seat[], n: number): Seat[] {
  const ranked = people.map((p, i) => ({ p, k: p.x + 20 + 3 * hash(i * 1.37) })).sort((a, b) => a.k - b.k).map((e) => e.p);
  const out: Seat[] = [];
  const take = (from: Seat[], most: number, gap: number) => {
    let got = 0;
    for (const p of from) {
      if (got >= most) break;
      if (out.includes(p) || out.some((o) => Math.abs(o.z - p.z) < gap)) continue;
      out.push(p); got++;
    }
  };
  const staff = ranked.filter((p) => p.pose === 'work'), seated = ranked.filter((p) => p.seat !== undefined);
  take(staff, Math.round(n / 6), 8);
  const front = seated.filter((p) => p.x < AISLES[2].x1), gap = ((Z1 - Z0) / Math.max(1, n)) * 0.6;
  take(front, n - out.length, gap);
  take(front, n - out.length, gap / 2);
  take(front, n - out.length, 0);
  take(seated, n - out.length, 0);
  take(ranked, n - out.length, 0);
  return out;
}

export function model(lod: number, hour: number, drop: (x: number, z: number) => number, T: Tune = TUNE): Model {
  const g = new G(); g.q = lod === 0 ? 0.8 : 0.5; g.recv = 0;
  const people: Seat[] = [];
  const H = serviceHour(hour);
  const open = stalls.filter((s) => openAt(s, H));
  const isOpen = new Set(open);
  const fine = lod === 0, mid = lod <= 1;

  // ------------------------------------------------------------ light
  const fronts = open.map((s) => [s.x + s.face * 0.6, s.z]);
  const light = (x: number, y: number, z: number, nx: number, ny: number, nz: number): V => {
    let a = 0, b = 0;
    for (const l of lamps) {
      const dz = l.z - z; if (dz > 9 || dz < -9) continue;
      const dx = l.x - x, dy = LAMP_Y - 0.3 - y, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 80) continue;
      const f = Math.max(0.15, ((dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 0.01)) * 0.7 + 0.4);
      a += (l.k * 7 * f) / (d2 + 4);
    }
    for (const [fx, fz] of fronts) {
      const dz = fz - z; if (dz > 7 || dz < -7) continue;
      const dx = fx - x, dy = 2.2 - y, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 50) continue;
      const f = Math.max(0.1, ((dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 0.01)) * 0.7 + 0.35);
      b += (2.2 * f) / (d2 + 2);
    }
    // Bounce off the floor reaches the underside of the roof.
    const amb = T.hall * (ny < -0.3 ? 0.75 : ny > 0.5 ? 1.0 : 0.85) * (y > 5 ? 0.8 : 1);
    a = Math.min(a, 1.6) * T.lamp * (y > LAMP_Y ? 0.25 : 1); b = Math.min(b, 1.4) * T.stall * 0.6;
    return [WARM[0] * (a + amb) + COOL[0] * b, WARM[1] * (a + amb) + COOL[1] * b, WARM[2] * (a + amb) + COOL[2] * b];
  };
  /** Bake hall light into everything drawn since vertex `from`. */
  const bake = (from: number, k = 1) => {
    const A = g.b.a;
    for (let i = from * STRIDE; i < g.b.n * STRIDE; i += STRIDE) {
      const c = light(A[i], A[i + 1], A[i + 2], A[i + 3], A[i + 4], A[i + 5]);
      A[i + 16] = c[0] * k; A[i + 17] = c[1] * k; A[i + 18] = c[2] * k;
    }
  };
  const inside = (fn: () => void, k = 1) => { const n = g.b.n; g.enc = 1; g.fill = [0, 0, 0]; fn(); bake(n, k); g.enc = 0; };
  const fixed = (c: V, fn: () => void) => { g.enc = 1; g.fill = c; fn(); g.enc = 0; g.fill = [0, 0, 0]; };
  /** Outside faces that catch light from the hall, fading with height. */
  const spill = (fn: () => void, k = 1, top = 6.5) => {
    const n = g.b.n; g.enc = T.spillEnc; g.fill = [0, 0, 0]; fn(); g.enc = 0;
    const A = g.b.a;
    for (let i = n * STRIDE; i < g.b.n * STRIDE; i += STRIDE) {
      const y = A[i + 1], f = Math.max(0.12, 1 - Math.max(0, y - 2.6) / (top - 2.6)) * T.spill * k;
      A[i + 16] = WARM[0] * f; A[i + 17] = WARM[1] * f; A[i + 18] = WARM[2] * f;
    }
  };

  // ------------------------------------------------------------ helpers
  /** Quad facing `want`, whatever the winding given. */
  const face = (a: V, b: V, c: V, d: V, want: V, uv?: number[]) => {
    const n = cross(minus(b, a), minus(d, a));
    if (dot(n, want) >= 0) g.quadW(a, b, c, d, 1, 1, uv);
    else g.quadW(b, a, d, c, 1, 1, uv && [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]);
  };
  const ruv = (r: Rect) => [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]];
  /** Roof plane from the low edge (xa, ya) to the high edge (xb, yb). */
  const slope = (xa: number, ya: number, xb: number, yb: number, z0: number, z1: number, up = true, r?: Rect, nz = 1, nx = 1) => {
    const L = Math.hypot(xb - xa, yb - ya), want: V = [0, up ? 1 : -1, 0];
    for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) {
      const u0 = i / nz, u1 = (i + 1) / nz, v0 = j / nx, v1 = (j + 1) / nx;
      const P = (u: number, v: number): V => [xa + (xb - xa) * v, ya + (yb - ya) * v, z0 + (z1 - z0) * u];
      const uv = r ? ruv(sub(r, u0, v0, u1, v1)) : [z0 + (z1 - z0) * u0, v0 * L, z0 + (z1 - z0) * u1, v0 * L, z0 + (z1 - z0) * u1, v1 * L, z0 + (z1 - z0) * u0, v1 * L];
      face(P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1), want, uv);
    }
  };
  /** Wall along z at x, facing s. */
  const wallX = (x: number, s: number, z0: number, z1: number, y0: number, y1: number, r?: Rect) => {
    const [a, b] = s > 0 ? [z1, z0] : [z0, z1];
    g.quadW([x, y0, a], [x, y0, b], [x, y1, b], [x, y1, a], 1, 1, r && ruv(r));
  };
  const wallZ = (z: number, s: number, x0: number, x1: number, y0: number, y1: number, r?: Rect) => {
    const [a, b] = s > 0 ? [x0, x1] : [x1, x0];
    g.quadW([a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], 1, 1, r && ruv(r));
  };
  const pic = (name: string | Rect, em = 0, hex = 0xffffff, surf: number = S.atlas) => g.img(typeof name === 'string' ? cell(name) : name, em, surf, hex);
  const roofPic = (i: number, z0: number, z1: number, xa: number, ya: number, xb: number, yb: number, v0 = 0, v1 = 1) => {
    const n = Math.max(1, Math.round((z1 - z0) / 26));
    for (let k = 0; k < n; k++) {
      const a = z0 + ((z1 - z0) * k) / n, b = z0 + ((z1 - z0) * (k + 1)) / n, r = cell(`roof${(i + k) % ROOFS}`), w = Math.min(1, (b - a) / 26);
      // The cut-out surface keeps the sheet's full colour.
      g.img(r, 0, S.cut, T.roof);
      slope(xa, ya, xb, yb, a, b, true, (i + k) % 2 ? sub(r, w, v0, 0, v1) : sub(r, 0, v0, w, v1));
    }
  };

  // ------------------------------------------------------------ floor and plinth
  {
    const o = outline(0), e = outline(APRON), y = (x: number, z: number) => Math.min(-0.02, drop(x, z) - 0.03);
    g.m(M.granite, GRANITE);
    for (let i = 0; i < o.length; i++) {
      const k = (i + 1) % o.length, [ax, az] = o[i], [bx, bz] = o[k], [cx, cz] = e[i], [dx, dz] = e[k];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / (fine ? 6 : 30)));
      for (let m = 0; m < n; m++) {
        const t0 = m / n, t1 = (m + 1) / n, L = (p: number, q: number, t: number) => p + (q - p) * t;
        const A: V = [L(ax, bx, t0), 0, L(az, bz, t0)], B: V = [L(ax, bx, t1), 0, L(az, bz, t1)];
        const D: V = [L(cx, dx, t0), 0, L(cz, dz, t0)], E: V = [L(cx, dx, t1), 0, L(cz, dz, t1)];
        D[1] = y(D[0], D[2]); E[1] = y(E[0], E[2]);
        face(A, B, E, D, [0, 1, 0]);
        g.quadW(D, E, [E[0], E[1] - 0.6, E[2]], [D[0], D[1] - 0.6, D[2]]);
      }
    }
    const [P, Q] = SLABS;
    spill(() => {
      g.m(M.granite, GRANITE);
      for (const [x0, z0, x1, z1] of [[P.x0, P.z0, P.x1, Z0 - 0.2], [Q.x0, Q.z0, Q.x1, Q.z1], [P.x0, Z1 + 0.2, P.x1, P.z1], [P.x0, Z0 - 0.2, -20.3, Z1 + 0.2], [20.3, Z0 - 0.2, P.x1, Z1 + 0.2]]) g.top(x0, z0, x1, z1, 0);
    }, 1.2);
  }
  inside(() => {
    const RUST = 0x7a3a28, PALE = 0x9a9284, SAND = 0x8e7458;
    const floor = (x0: number, x1: number, z0: number, z1: number, hex: number, step = fine ? 3.2 : 12) => {
      g.m(S.floor, hex, 0);
      const nz = lod === 2 ? 1 : Math.max(1, Math.round((z1 - z0) / step)), nx = lod === 2 ? 1 : Math.max(1, Math.round((x1 - x0) / step));
      g.grid(nx, nz, (u, v) => [x0 + (x1 - x0) * u, 0, z1 - (z1 - z0) * v], x1 - x0, z1 - z0);
    };
    if (lod === 2) { floor(-20.3, 20.3, Z0 - 0.2, Z1 + 0.2, 0x9a6e58); return; }
    floor(-20.3, -19.2, Z0 - 0.2, Z1 + 0.2, SAND); floor(-13.2, -11.8, Z0 - 0.2, Z1 + 0.2, SAND);
    floor(-5.8, 3.8, Z0 - 0.2, Z1 + 0.2, SAND); floor(9.8, 17, Z0 - 0.2, Z1 + 0.2, SAND);
    floor(-11.8, -5.8, GAP0, GAP1, SAND); floor(3.8, 9.8, GAP0, GAP1, SAND); floor(17, 20.3, GAP0, GAP1, SAND);
    for (const [x, , z0, z1] of RUNS) if ((x < 0 && x > -6) || (x > 9 && x < 10) || x > 16) {
      const [a, b] = x < 0 ? [-11.8, -5.8] : x < 10 ? [3.8, 9.8] : [17, 20.3];
      if (z0 < GAP0) floor(a, b, Z0 - 0.2, z0, SAND); else floor(a, b, z1, Z1 + 0.2, SAND);
    }
    // Rust fields with pale cross bands under the open-side tables.
    floor(-19.2, -13.2, Z0 - 0.2, -32.4, SAND); floor(-19.2, -13.2, 39.5, Z1 + 0.2, SAND); floor(-19.2, -13.2, GAP0 - 0.8, GAP1 + 0.8, SAND);
    for (const [from, dir, end] of [[GAP0 - 0.8, -1, -32.4], [GAP1 + 0.8, 1, 39.5]]) {
      for (let d = 0; (end - from) * dir > d; d += 8.4) {
        const a = from + dir * d, b = from + dir * Math.min(d + 0.8, (end - from) * dir), c = from + dir * Math.min(d + 8.4, (end - from) * dir);
        floor(-19.2, -13.2, Math.min(a, b), Math.max(a, b), PALE);
        if (Math.abs(c - b) > 0.05) floor(-19.2, -13.2, Math.min(b, c), Math.max(b, c), RUST);
      }
    }
  }, 0.8);

  // ------------------------------------------------------------ roof
  const K = (h: number) => (RIDGE - EAVE) / h;
  const OVER = 1.0, AWN = 1.3;
  bays.forEach((bay, bi) => {
    const k = K(bay.h), Y = (u: number) => RIDGE - Math.abs(u) * k;
    // Glazed lanterns over the ridge: both ends and one midway.
    const lanterns: [number, number][] = [[ROOF_Z0 + 1.2, ROOF_Z0 + 6.5], [GAP0 - 0.5, GAP1 + 0.5], [ROOF_Z1 - 6.5, ROOF_Z1 - 1.2]];
    const LIFT = 0.8, JW = 2.2, LW = 1.8, GW = 2.3, CAP = 1.1, CAPLIFT = 0.45;
    for (const s of [-1, 1]) {
      const outer = (s < 0 && bi === 0) || (s > 0 && bi === 2);
      const ue = bay.h + (outer ? OVER : 0), ui = 1.7;
      const X = (u: number) => bay.m + s * u;
      roofPic(bi * 2 + (s > 0 ? 1 : 0), ROOF_Z0, ROOF_Z1, X(ue), Y(ue), X(CAP), Y(CAP));
      // Raised cap over the apex of each gable.
      for (const [z0, z1] of [[ROOF_Z0, ROOF_Z0 + 1.2], [ROOF_Z1 - 1.2, ROOF_Z1]]) {
        g.m(M.roof, 0xb08c68); slope(X(CAP + 0.35), Y(CAP + 0.35) + CAPLIFT, X(0), Y(0) + CAPLIFT, z0, z1);
        if (mid) { g.m(M.corrugated, UNDER); slope(X(CAP + 0.35), Y(CAP + 0.35) + CAPLIFT - 0.05, X(0), Y(0) + CAPLIFT - 0.05, z0, z1, false); }
      }
      if (mid) inside(() => { g.m(M.corrugated, UNDER); slope(X(ue), Y(ue) - 0.06, X(ui), Y(ui) - 0.06, ROOF_Z0, ROOF_Z1, false, undefined, fine ? 12 : 4, fine ? 2 : 1); });
      // Jack roof between the lanterns.
      for (let i = 0; i < 2; i++) {
        const z0 = lanterns[i][1], z1 = lanterns[i + 1][0];
        g.m(M.roof, 0xb08c68); slope(X(JW), Y(JW) + LIFT, X(0), Y(0) + LIFT, z0, z1);
        if (mid) { g.m(M.paint, 0xa8744c); wallX(X(JW), s, z0, z1, Y(JW) + LIFT - 0.3, Y(JW) + LIFT); }
        pic('louvre'); const n = Math.max(1, Math.round((z1 - z0) / 3));
        for (let j = 0; j < (mid ? n : 1); j++) wallX(X(LW), s, z0 + ((z1 - z0) * j) / n, z0 + ((z1 - z0) * (mid ? j + 1 : n)) / n, Y(LW) - 0.1, Y(LW) + LIFT);
        if (fine) inside(() => { g.m(M.corrugated, UNDER); slope(X(LW), Y(LW) + LIFT - 0.05, X(0), Y(0) + LIFT - 0.05, z0, z1, false); });
      }
      for (const [z0, z1] of lanterns) {
        const gw = GW, top = Y(gw) + LIFT + 0.1;
        pic('glass'); slope(X(gw), top, X(0), Y(0) + LIFT + 0.1, z0, z1, true, cell('glass'));
        wallX(X(gw), s, z0, z1, Y(gw) - 0.05, top);
      }
      // Fascia and barge boards.
      if (outer) {
        g.m(M.paint, TRIM); wallX(X(ue), s, ROOF_Z0, ROOF_Z1, Y(ue) - 0.3, Y(ue) + 0.02);
        if (mid) g.under(Math.min(X(ue), X(ue - 0.1)), ROOF_Z0, Math.max(X(ue), X(ue - 0.1)), ROOF_Z1, Y(ue) - 0.3);
        // Lower awning along the long side.
        const ax = X(bay.h - 0.3), bx = X(bay.h - 0.3 + AWN);
        const z0 = Z0 + 0.5, z1 = Z1 - 0.5;
        roofPic(bi + 1, z0, z1, bx, 3.35, ax, 3.75, 0, 0.3);
        g.m(M.paint, TRIM); wallX(bx, s, z0, z1, 3.18, 3.37);
        if (mid) inside(() => { g.m(M.corrugated, UNDER); slope(bx, 3.3, ax, 3.7, z0, z1, false, undefined, fine ? 12 : 4); }, 0.8);
      }
      for (const [z, f] of [[ROOF_Z0, -1], [ROOF_Z1, 1]]) {
        g.m(M.paint, TRIM);
        const board = (u0: number, y0: number, u1: number, y1: number) => {
          face([X(u0), y0 - 0.3, z], [X(u1), y1 - 0.3, z], [X(u1), y1 + 0.03, z], [X(u0), y0 + 0.03, z], [0, 0, f]);
        };
        board(ue, Y(ue), CAP, Y(CAP)); board(CAP + 0.35, Y(CAP + 0.35) + CAPLIFT, 0, Y(0) + CAPLIFT);
        if (fine) for (let u = 1.8; u < ue - 0.5; u += 1.3) g.bar([X(u), Y(u) - 0.14, z], [X(u), Y(u) - 0.14, z - f * 1.0], 0.08, 0.14);
      }
    }
    // End walls of the lanterns.
    for (const [z0, z1] of lanterns) for (const [z, f] of [[z0, -1], [z1, 1]]) {
      const gw = GW, yb = Y(gw) - 0.05, yt = Y(gw) + LIFT + 0.1, yr = Y(0) + LIFT + 0.1;
      g.m(M.plaster, 0xc8c8c4);
      wallZ(z, f, bay.m - gw, bay.m + gw, yb, yt);
      const a: V = [bay.m - gw * f, yt, z], b: V = [bay.m + gw * f, yt, z];
      g.triW(a, b, [bay.m, yr, z]);
    }

    // Gable infill with the wavy band and the round vent.
    for (const [z, f] of [[Z0 - 0.25, -1], [Z1 + 0.25, 1]]) {
      const hw = bay.h - 0.05, base = 3.55, zo = z + f * 0.1, R = cell('gable');
      const top = (u: number) => Y(u) + (Math.abs(u) < CAP ? CAPLIFT : 0);
      const us = [-hw, -CAP, -CAP + 0.01, 0, CAP - 0.01, CAP, hw];
      const U = (u: number, y: number) => [R[0] + (R[2] - R[0]) * (0.5 + (u * f) / 13.6), R[1] + (R[3] - R[1]) * ((y - base) / 4.6)];
      const infill = (zz: number, ff: number, tex: boolean) => {
        for (let i = 0; i < us.length - 1; i++) {
          const u0 = us[i], u1 = us[i + 1], y0 = Math.max(base + 0.01, top(u0)), y1 = Math.max(base + 0.01, top(u1));
          face([bay.m + u0, base, zz], [bay.m + u1, base, zz], [bay.m + u1, y1, zz], [bay.m + u0, y0, zz], [0, 0, ff], tex ? [...U(u0, base), ...U(u1, base), ...U(u1, y1), ...U(u0, y0)] : undefined);
        }
      };
      spill(() => {
        pic(R, T.gable, 0xffffff, S.cut); infill(zo, f, true);
        g.m(M.plaster, OCHRE).bx(bay.m - hw, 3.25, z - 0.2, bay.m + hw, base + 0.02, z + 0.2, 4);
      }, 1, 8);
      if (mid) inside(() => { g.m(M.plaster, CREAM); infill(z - f * 0.1, -f, false); }, 0.7);
    }
  });
  // Valley gutters.
  g.m(M.paint, 0x6a5a50); for (const x of [VALLEYS[1], VALLEYS[2]]) g.top(x - 0.3, ROOF_Z0, x + 0.3, ROOF_Z1, EAVE + 0.05);

  // ------------------------------------------------------------ frame
  const post = (x: number, z: number, w: number, h: number) => {
    if (!mid) { g.m(M.plaster, OCHRE).box(x, 0, z, w, h, w, 12); return; }
    g.m(M.plaster, FOOT).box(x, 0, z, w + 0.06, 0.5, w + 0.06, 8);
    g.m(M.plaster, OCHRE).box(x, 0.5, z, w, h - 0.5, w, 12, 0.8);
    if (fine) g.m(M.plaster, OCHRE2).box(x, h - 0.2, z, w + 0.1, 0.2, w + 0.1, 4);
  };
  spill(() => {
    for (const [x, z] of columns) if (x < 0 || (z > GAP0 - 4 && z < GAP1 + 4)) post(x, z, 0.38, 3.3);
    for (const [x, z] of gablePosts()) post(x, z, 0.4, 3.3);
    g.m(M.plaster, OCHRE).bx(-20.2, 3.3, Z0, -19.8, 4.0, Z1, 4);
  }, 1.1);
  if (fine) inside(() => {
    g.m(M['timber-painted'], WOOD);
    for (const [x, z] of columns) if (x < 0) for (const d of [-1, 1]) g.bar([x, 2.7, z], [x, 3.35, z + d * 0.7], 0.1, 0.12);
  });
  if (mid) inside(() => {
    g.m(M['timber-painted'], WOOD).bx(-7.15, 3.6, Z0, -6.65, 4.0, Z1, 4);
    g.m(M.plaster, OCHRE2).bx(6.6, 3.4, Z0, 7.1, 4.1, Z1, 4);
  });
  // Back wall.
  for (const [z0, z1] of WALLS) {
    g.m(M.plaster, CREAM); wallX(20.35, 1, z0, z1, 0, 4.15);
    inside(() => { g.m(M.plaster, CREAM); wallX(20.1, -1, z0, z1, 0, 4.15); });
  }

  // Trusses, lamps, fans and lanterns.
  if (mid) {
    bays.forEach((bay, bi) => {
      const sp = trussSpan(bay.h);
      inside(() => {
        for (let i = 1; i < frameZ.length - 1; i += fine ? 1 : 2) {
          const z = frameZ[i];
          if (!fine && bi === 2 && i > 3 && i < 21) continue;
          pic('truss', 0, 0xffffff, S.cut);
          wallZ(z, 1, bay.m - sp, bay.m + sp, TIE_END - 0.1, TIE_END + 3.5); wallZ(z, -1, bay.m - sp, bay.m + sp, TIE_END - 0.1, TIE_END + 3.5);
        }
        if (fine) {
          g.m(M['timber-painted'], WOOD);
          const k = K(bay.h);
          for (const u of [-4.5, -3, 3, 4.5]) { const x = bay.m + u, y = RIDGE - Math.abs(u) * k - 0.12; g.bx(x - 0.05, y - 0.1, Z0, x + 0.05, y, Z1, 4 | 16 | 32); }
          for (const u of [-0.36, 0]) { const x = bay.m + u * sp, y = tieY(x) + 0.1; g.bx(x - 0.05, y, Z0, x + 0.05, y + 0.1, Z1, 4 | 16 | 32); }
        }
      }, 1.1);
    });
    fixed(sc(WARM, 1), () => {
      for (const l of lamps) {
        if (!fine && l.x > 5) continue;
        g.glow(0xfff0dc, T.glow).box(l.x, LAMP_Y - 0.1, l.z, 0.2, 0.16, 0.2, 4);
        if (fine) g.flat(0xc8c6c0).box(l.x, LAMP_Y + 0.06, l.z, 0.22, 0.2, 0.22, 12);
      }
      for (let i = 0; i < frameZ.length - 2; i += 2) g.glow(0xf4f8ff, T.glow * 0.6).box(-19.75, 3.22, frameZ[i + 1], 0.06, 0.06, 1.2, 4);
    });
    if (fine) inside(() => {
      g.flat(0xd0cec6);
      for (let i = 1; i < frameZ.length - 1; i += 2) for (const x of LAMP_ROWS[2]) {
        const z = frameZ[i], y = tieY(x) - 0.6;
        g.box(x, y, z, 0.2, 0.12, 0.2, 4); g.box(x, y + 0.1, z, 0.03, 0.5, 0.03, 12);
        for (let b = 0; b < 3; b++) g.in(g.f.at(x, y + 0.03, z, b * 2.094 + i), () => g.quad2([0.1, 0, -0.07], [0.7, 0, -0.07], [0.7, 0.03, 0.07], [0.1, 0.03, 0.07]));
      }
    });
    if (T.lanterns > 0) fixed(sc(WARM, 0.8), () => {
      g.m(S.lantern, 0xc82a18, T.lanterns * 0.5, 0);
      for (const c of [-15.4, -0.6]) for (const o of [-1, 1]) for (let i = 1; i < frameZ.length - 2; i += fine ? 1 : 2) {
        if (c > -5 && i > 8 && i < 16) continue;
        g.lathe(c + o, 3.55, (frameZ[i] + frameZ[i + 1]) / 2, [[0.08, -0.17], [0.2, 0], [0.08, 0.17]], 8, { unit: true });
      }
    });
  }

  // ------------------------------------------------------------ stalls
  const stall = (s: Stall) => {
    const hw = s.w / 2, D = s.d, TOP = 2.4, on = isOpen.has(s), r = new Rng(s.n * 131);
    const near = s.row === 4;
    g.f = Xf.yaw([s.x, 0, s.z], s.face > 0 ? Math.PI / 2 : -Math.PI / 2);
    const hd = cell(`head${headOf(s)}`);
    inside(() => {
      g.m(M.plaster, FASCIA).panel(-hw, TOP, hw, 3.4, 0.02);
      if (fine && near) { g.m(M.tile, 0xa39580).bx(-hw, 0, -0.12, -hw + 0.12, 3.4, 0.06, 12 | 32); }
    });
    if (s.zh || s.en) fixed(sc(WARM, 0.6), () => {
      pic(hd, on ? T.sign * r.r(0.85, 1.1) : 0, on ? 0xffffff : 0xb0b0b0);
      const w = s.w - 0.24, h = 0.84, y = TOP + 0.06, z = near ? 0.2 : 0.06;
      if (fine && near) {
        // Arched head.
        const N = 6, P = (u: number, v: number) => g.v((u - 0.5) * w, y + v * h, z, 0, 0, 1, hd[0] + (hd[2] - hd[0]) * u, hd[1] + (hd[3] - hd[1]) * v);
        const arch = (u: number) => 0.62 + 0.38 * Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 4));
        for (let i = 0; i < N; i++) {
          const u0 = i / N, u1 = (i + 1) / N;
          g.quadIdx(P(u0, 0), P(u1, 0), P(u1, arch(u1)), P(u0, arch(u0)));
        }
        g.flat(0x34343a).under(-w / 2, 0.02, w / 2, z, y);
      } else g.panel(-w / 2, y, w / 2, y + h, z);
    });
    if (!on) {
      inside(() => { pic('shut'); g.panel(-hw, 0, hw, TOP, -0.05); }, 0.8);
      g.f = new Xf(); return;
    }
    const kn = kitchenOf(s), kr = cell(kn), [c, hood] = LINES[kn], flip = s.n % 2 === 1;
    const U = (v0: number, v1: number) => (flip ? sub(kr, 1, v0, 0, v1) : sub(kr, 0, v0, 1, v1));
    const L = sc(r.p(0.7) ? COOL : WARM, T.stall * r.r(0.85, 1.15));
    const deep = fine && near ? D - 0.5 : 1.4;
    fixed(sc(L, 0.85), () => {
      if (fine && near) {
        pic(U(0, c)).panel(-hw, 0, hw, 0.9, -deep + 0.4);
        const y1 = hood < 1 ? 2.05 : 2.5;
        pic(U(c, hood)).panel(-hw, 0.9, hw, y1, -deep);
        if (hood < 1) pic(U(hood, 1)).panel(-hw, y1, hw, 2.5, -deep + 0.5);
        g.metal(0x9a9a98, 0.5).top(-hw, -deep, hw, -deep + 0.4, 0.9);
      } else pic(U(0.1, 0.92)).panel(-hw, 0, hw, TOP + 0.05, -deep);
    });
    fixed(sc(L, 0.5), () => {
      for (const sd of [-1, 1]) {
        const x = sd * (hw - 0.04), a = sd < 0 ? 0 : -deep, b = sd < 0 ? -deep : 0;
        pic(sd < 0 ? 'shelfA' : 'shelfB').quad([x, 0.6, a], [x, 0.6, b], [x, TOP, b], [x, TOP, a]);
        if (fine && near) g.m(M.tile, TILE).quad([x, 0, a], [x, 0, b], [x, 0.6, b], [x, 0.6, a]);
      }
      g.flat(0x6a645c).under(-hw, -deep, hw, 0.02, TOP);
      g.m(S.floor, 0x6e6254).top(-hw, -deep, hw, 0, 0.005);
    });
    fixed(L, () => {
      const f = r.p(0.5) ? 1 : -1, X = (x: number) => x * f;
      const span = (a: number, b: number): [number, number] => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
      const [c0, c1] = span(-hw + 0.1, hw - 0.85), zc = -0.15;
      const drink = kn === 'drinks' || kn === 'dessert';
      if (fine && near) {
        if (r.p(0.5)) pic('under').panel(c0, 0, c1, 0.9, zc); else g.m(M['steel-brushed'], 0xa8aaa8, 0, 0.5).panel(c0, 0, c1, 0.9, zc);
        g.metal(0xb0b0ae, 0.45).top(c0, zc - 0.6, c1, zc, 0.9);
        g.m(M['steel-brushed'], 0x8a8a88, 0, 0.5).bx(c0, 0, zc - 0.6, c1, 0.9, zc, 4 | 8 | 16 | 32);
        if (!drink) {
          const [t0, t1] = span(-hw + 0.2, hw - 1.5);
          g.m(M['steel-brushed'], 0xa0a09e, 0, 0.5).bx(t0, 0.9, zc - 0.5, t1, 1.25, zc - 0.08, 8 | 32);
          pic(`tray${r.i(4)}`, 0.15).panel(t0 + 0.05, 0.95, t1 - 0.05, 1.2, zc - 0.07);
        }
      } else g.flat(0x8c8c88).panel(c0, 0, c1, 0.9, zc);
      if (kn === 'drinks') { const [a, b] = span(-hw + 0.15, -hw + 0.8); pic(r.p(0.5) ? 'chillA' : 'chillB', T.menu).panel(a, 0.2, b, 2.0, -deep + 0.6); }
      else if (r.p(0.45)) { const [a, b] = span(-hw + 0.2, -hw + 1.35); pic(`board${r.i(BOARDS)}`, T.menu * r.r(0.8, 1.1)).panel(a, 1.2, b, 2.35, zc - 0.05); }
      else pic(`menu${r.i(MENUS)}`, T.menu * r.r(0.8, 1.1)).panel(-hw + 0.15, 1.95, hw - 0.15, 2.38, -0.1);
      if (fine && near) g.glow(0xfff4e4, T.glow * 0.5).under(-0.7, -0.5, 0.7, -0.4, TOP - 0.02);
    });
    g.f = new Xf();
    if (near || (s.row >= 2 && (s.z < -18 || s.z > 25))) {
      const out = s.face > 0 ? Math.PI / 2 : -Math.PI / 2;
      if (near) people.push({ x: s.x - s.face * 1.3, z: s.z + r.r(-0.4, 0.4), yaw: out, pose: 'work', style: 'staff' });
      const q = hash(s.n + 0.5) < 0.4 ? 1 + Math.floor(hash(s.n + 2.5) * 2) : 0;
      for (let i = 0; i < q; i++) people.push({ x: s.x + s.face * (0.8 + i * 0.15), z: s.z + 0.5 - i * 0.7, yaw: out + Math.PI + r.r(-0.3, 0.3), pose: 'queue', style: 'mixed' });
    }
  };

  if (mid) {
    for (const s of stalls) {
      // The far aisle shows only through the end openings.
      if (s.row < 2 && s.z > -20 && s.z < 26) continue;
      if (!fine && s.row < 4 && s.z > -20 && s.z < 26) continue;
      stall(s);
    }
    inside(() => {
      for (const [x, f, z0, z1] of RUNS) {
        const back = x - f * 3, a = Math.min(x, back), b = Math.max(x, back);
        g.m(M.plaster, FASCIA).top(a, z0, b, z1, 3.4);
        const cut0 = Math.max(z0, -20), cut1 = Math.min(z1, 26);
        if (cut1 > cut0 && (x > 9 || (!fine && x > -11))) { pic(`far${Math.abs(Math.round(x)) % FAR}`, T.sign * 0.4, 0x909090); wallX(x, f, cut0, cut1, 0, 3.4); }
        pic(sub(cell('wall'), 0.5, 0, 1, 1)); wallZ(z0 - 0.05, -1, a, b, 0, 3.4); wallZ(z1 + 0.05, 1, a, b, 0, 3.4);
      }
    });
  } else {
    fixed(sc(WARM, 0.7), () => {
      for (const [x, f, z0, z1] of RUNS) {
        if (f > 0 && x > 0) continue;
        const n = Math.max(1, Math.round((z1 - z0) / (PITCH * 4)));
        for (let i = 0; i < n; i++) { pic(`far${(i + Math.abs(Math.round(x))) % FAR}`, T.sign * 0.5); wallX(x, f, z0 + ((z1 - z0) * i) / n, z0 + ((z1 - z0) * (i + 1)) / n, 0, 3.4); }
      }
    });
    inside(() => { g.flat(UNDER); for (const b of bays) g.under(b.a, Z0, b.b, Z1, 4.2); });
  }

  // ------------------------------------------------------------ furniture
  const table = (t: Table) => {
    const a = AISLES[t.aisle], near = t.aisle === 2;
    g.gloss(t.color).lathe(t.x, 0.7, t.z, fine && near ? [[t.r, 0], [t.r, 0.06], [0, 0.06]] : [[t.r, 0.06], [0, 0.06]], fine && near ? 12 : 10);
    if (fine && near) g.flat(IRON).cyl(t.x, 0, t.z, 0.06, 0.7, 5, 0.06, false);
    if (!fine || !near) return;
    t.seats.forEach(([x, z]) => {
      g.gloss(a.stool).lathe(x, 0.41, z, [[0.17, 0], [0.17, 0.05], [0, 0.05]], 7);
      g.flat(IRON).cyl(x, 0, z, 0.04, 0.41, 4, 0.04, false);
    });
  };
  const seen = (t: Table) => t.aisle === 2 || (t.aisle === 1 && (t.z < -12 || t.z > 22)) || (t.aisle === 0 && (t.z < -22 || t.z > 30));
  if (mid) inside(() => { for (const t of tables) if (seen(t) && (fine || t.aisle === 2)) table(t); });
  {
    const r = new Rng(2024);
    for (const t of tables) if (seen(t)) for (const k of seating.get(t) ?? []) {
      const [x, z] = t.seats[k];
      people.push({ x, z, yaw: Math.atan2(t.x - x, t.z - z) + r.r(-0.15, 0.15), pose: r.p(0.85) ? 'eat' : 'sitphone', seat: 0.46 });
    }
  }

  if (mid) inside(() => {
    const t = TOILET;
    g.m(M.plaster, FASCIA).top(t.x0, t.z0, t.x1, t.z1, 3.3);
    pic('wall'); wallX(t.x0, -1, t.z0, t.z1, 0, 3.3); wallX(t.x1, 1, t.z0, t.z1, 0, 3.3); wallZ(t.z0, -1, t.x0, t.x1, 0, 3.3);
    g.m(M.tile, TILE); wallZ(t.z1, 1, t.x0, t.x1, 0, 3.3);
    // Tray racks and bins at the ends of the open aisle.
    const rack = (x: number, z: number, yaw: number) => g.in(Xf.yaw([x, 0, z], yaw), () => {
      g.metal(0x8a8c8e, 0.5).bx(-0.9, 0.1, -0.3, 0.9, 1.7, 0.3, 16 | 8);
      pic('rack').panel(-0.9, 0.1, 0.9, 1.7, 0.3);
      g.gloss(0x2e5a40).box(1.35, 0, 0, 0.55, 0.95, 0.6);
    });
    rack(-18.2, -33.4, Math.PI); rack(-17.6, 40.2, 0); rack(t.x0 - 0.4, t.z1 - 1.6, -Math.PI / 2);
    // Stacked crates and cartons against the service block and closed fronts.
    if (fine) {
      const r = new Rng(64), cr = cell('clutter');
      const stack = (x: number, z: number, n: number) => {
        const k = r.i(4); pic(sub(cr, k / 4, 0, k / 4 + 0.25, 1));
        for (let i = 0; i < n; i++) g.box(x + r.r(-0.04, 0.04), i * 0.32, z + r.r(-0.04, 0.04), 0.45, 0.32, 0.6);
      };
      stack(t.x0 - 0.35, t.z0 + 1.2, 3); stack(t.x0 - 0.35, t.z0 + 1.9, 2); stack(t.x0 - 0.35, t.z0 + 3.2, 2);
      for (const s of stalls) if (s.row === 4 && !isOpen.has(s) && r.p(0.6)) { stack(s.x - 0.3, s.z - 1, 1 + r.i(3)); stack(s.x - 0.3, s.z - 0.35, 1 + r.i(2)); }
    }
    for (const [x, z, r] of RACKS) rack(x, z, r);
    // Hanging signs at the end openings.
    pic('ad1', 0.1); wallZ(Z0 - 0.2, -1, -14.6, -13.2, 2.6, 3.15); wallZ(Z0 - 0.15, 1, -14.6, -13.2, 2.6, 3.15);
    pic('ad0', 0.1); wallZ(Z0 - 0.2, -1, 10.6, 12.2, 2.65, 3.2);
    // Rolled blinds under the eave.
    if (fine) for (let i = 0; i < frameZ.length - 2; i += 2) {
      const z0 = frameZ[i] + 0.3, z1 = frameZ[i + 2] - 0.3, d = 0.1 + hash(i * 3.1) * 0.25;
      g.m(S.cloth, 0xcfc6b4); wallX(-20.25, -1, z0, z1, 3.3 - d, 3.32);
    }
    // Ducts over the stall island.
    if (fine) for (const s of open) if (s.row >= 3 && hash(s.n * 1.7) > 0.5) {
      const x = s.x - s.face * 2;
      g.m(M.aluminium, 0x8a8c8c, 0, 0.6).box(x, 3.4, s.z, 0.7, 0.5, 0.6);
    }
  });

  // ------------------------------------------------------------ porch and signs
  /** Arched green board. */
  const mainSign = (f: Xf, w: number, h: number) => g.in(f, () => {
    const N = mid ? 8 : 4, arch = (u: number) => 0.7 + 0.3 * Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2));
    for (const [name, z] of [['main', 0], ['letters', 0.03]] as [string, number][]) {
      const R = cell(name);
      if (z) g.img(R, T.sign * 0.7, S.cut); else g.board(R, T.board);
      const P = (u: number, v: number) => g.v((u - 0.5) * w, v * h, z, 0, 0, 1, R[0] + (R[2] - R[0]) * u, R[1] + (R[3] - R[1]) * v);
      for (let i = 0; i < N; i++) { const u0 = i / N, u1 = (i + 1) / N; g.quadIdx(P(u0, 0), P(u1, 0), P(u1, arch(u1)), P(u0, arch(u0))); }
    }
    g.m(M.paint, GREEN);
    for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N, x0 = (u0 - 0.5) * w, x1 = (u1 - 0.5) * w, y0 = arch(u0) * h, y1 = arch(u1) * h;
      g.quad([x0, y0, 0], [x1, y1, 0], [x1, y1, -0.25], [x0, y0, -0.25]);
      g.quad([x1, 0, -0.25], [x0, 0, -0.25], [x0, y0, -0.25], [x1, y1, -0.25]);
    }
    g.quad([-w / 2, 0, -0.25], [-w / 2, 0, 0], [-w / 2, 0.7 * h, 0], [-w / 2, 0.7 * h, -0.25]);
    g.quad([w / 2, 0, 0], [w / 2, 0, -0.25], [w / 2, 0.7 * h, -0.25], [w / 2, 0.7 * h, 0]);
  });
  {
    const { x0, x1, z0, z1 } = PORCH;
    spill(() => {
      for (const [a, c] of [[x0, -3.8], [1.8, x1]]) {
        g.m(M.plaster, CREAM).bx(a, 0, z0 + 1.6, c, 3.6, z1, 8 | 16, 0.7);
        g.m(M.plaster, FOOT).bx(a - 0.03, 0, z0 + 1.57, c + 0.03, 0.45, z1, 12 | 16);
        const m = (a + c) / 2;
        g.m(M.plaster, OCHRE).back(m - 0.85, 0.8, m + 0.85, 2.95, z0 + 1.56); g.m(S.shutter, 0x1f5a4c).back(m - 0.6, 1.0, m + 0.6, 2.7, z0 + 1.53);
        g.m(M.plaster, WHITE).bx(a - 0.15, 3.5, z0 + 1.4, c + 0.15, 4.1, z1, 16, 0.7);
        // Framed shutters between pilasters on the outer flank.
        const sd = a < -4 ? -1 : 1, xw = sd < 0 ? a : c;
        g.in(Xf.yaw([xw, 0, (z0 + 1.6 + z1) / 2], sd * Math.PI / 2), () => {
          for (const x of [-3.3, 0, 3.3]) g.m(M.plaster, OCHRE).bx(x - 0.18, 0.45, 0, x + 0.18, 3.5, 0.08, 12 | 32, 0.7);
          for (const x of [-1.65, 1.65]) {
            g.m(M.plaster, OCHRE2).panel(x - 0.95, 0.85, x + 0.95, 2.95, 0.02);
            g.m(S.shutter, 0x1f6a58).panel(x - 0.75, 1.05, x + 0.75, 2.75, 0.04);
            g.m(M.plaster, WHITE).bx(x - 1.05, 0.75, 0, x + 1.05, 0.87, 0.12, 32);
          }
        });
      }
      g.m(M.plaster, WHITE).bx(x0 + 0.6, 3.15, z0, x1 - 0.6, 3.9, z0 + 1.8);
      g.m(M.plaster, OCHRE).bx(x0 + 0.58, 3.5, z0 - 0.02, x1 - 0.58, 3.62, z0 + 1.8, 12);
      g.m(M.plaster, WHITE).bx(x0 + 0.45, 3.85, z0 - 0.15, x1 - 0.45, 4.05, z0 + 1.8);
      for (const [x, z] of PORCH_COLS) {
        g.m(M.plaster, OCHRE).box(x, 0.6, z, 0.75, 2.4, 0.75, 12); g.m(M.plaster, FOOT).box(x, 0, z, 0.85, 0.6, 0.85); g.m(M.plaster, WHITE).box(x, 2.95, z, 0.9, 0.25, 0.9, 4);
      }
      g.m(M.plaster, OCHRE2).bx(x0 + 0.2, 4.05, z0 + 0.4, x1 - 0.2, 4.6, z1, 8);
    }, 0.9, 6);
    fixed(sc(COOL, 1.2), () => { g.m(M.plaster, CREAM).under(-3.8, z0 + 1.8, 1.8, z1, 3.1); g.glow(0xf4f8ff, T.glow * 0.6).under(-2, z0 + 0.6, 0, z0 + 0.8, 3.13); });
    mainSign(Xf.yaw([(x0 + x1) / 2, 4.6, z0 + 0.4], Math.PI), 7, 1.6);
    // The same sign over the side entrance on Maxwell Road, set on the eave.
    const f = Xf.yaw([-21.3, 3.75, GATE], -Math.PI / 2);
    spill(() => g.in(f, () => g.m(M.plaster, OCHRE2).bx(-1.7, -0.2, -0.5, 1.7, 0.3, -0.1, 8)), 1);
    mainSign(f.at(0, 0.3, -0.1), 3.2, 0.85);
  }
  return { g, people, open: open.length, total: stalls.length };
}
