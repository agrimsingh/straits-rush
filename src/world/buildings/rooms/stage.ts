// Close-tier depth for pinned rooms: near the camera the image steps back behind modelled reveals,
// a frame and a few foreground pieces.
import { FACADE_FLOATS, facadeLayout } from '../core/facade';
import { clamp, hexToRgb, mixHex, pointInPoly, rgbToHex, Rng, shadeHex } from '../core/geom';
import { at, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, K_LIGHT, K_PANE } from '../core/sink';
import type { Frame, Sink } from '../core/sink';
import type { FrontageId, Hex, Part } from '../core/types';
import { ROOMS } from './catalog';
import type { RoomInfo } from './catalog';
import { Bay, furnish, LAMP, lampsFor, MATTE, pier, SATIN, stockFor, tradeOfRoom } from './fittings';
import type { Look, Trade } from './fittings';
import { BAY_TAG, litProfile, roomsLive, roomSpans, roomTall, takeStandIns } from './pin';
import { TONES } from './tones';

export const STAGE = {
  /** depth of the modelled bay in front of shops and of lobbies, metres */
  depth: 2.8, lobbyDepth: 4.2,
  /** shallowest bay worth building */
  least: 0.7,
  /** triangles per building */
  budget: 14000, richBudget: 40000,
  /** share of the close tier's reach */
  reach: 0.6,
};

interface Pane { i: number; v: number; s0: number; h0: number; s1: number; h1: number }
interface Group { f: Frame; room: RoomInfo; flags: number; seed: number; slot: number; rw: number; rh: number; panes: Pane[]; front?: FrontageId; bars: boolean }

const fr = (x: number) => x - Math.floor(x);
/** bH1 of the shader. */
function h1(p: number) { p = fr(p * 0.1031); p *= p + 33.33; p *= p + p; return fr(p); }

/** Measured radiance of a render as the albedo that reproduces it on a fitting. */
function albedo(hex: string, k = 1): Hex {
  const c = hexToRgb(hex).map((v) => clamp(((v / 255) ** 2.2 / 0.3 / 2.6) * k, 0.02, 0.85) ** (1 / 2.2) * 255);
  return rgbToHex(c[0], c[1], c[2]);
}

function find(g: Sink, from: number, to: number): Group[] {
  const R = g.raw(), P = R.pos, N = R.nrm, U = R.uv, I = R.idx, K = R.kind, C = R.tint, F = R.fac;
  const out: Group[] = [];
  let taken: Set<number> | null = null;
  // fronts that a kit has already furnished keep that one bay
  const furnished = new Set<FrontageId>();
  for (const f of R.infill) if (f.istart >= from && f.istart < to) for (let i = f.istart; i < f.istart + f.icount; i += 3) {
    const a = I[i];
    if ((K[a * 4] === K_PANE && N[a * 4 + 3] === BAY_TAG) || (K[a * 4] === K_LIGHT && K[a * 4 + 3] > 8 && K[a * 4 + 3] < 248)) { furnished.add(f.frontage); break; }
  }
  for (let i = from; i + 5 < to; i += 3) {
    const a = I[i];
    if (K[a * 4] !== K_PANE || !C[a * 4 + 1] || N[a * 4 + 3] !== 0) continue;
    const b = I[i + 1], c = I[i + 2];
    if (I[i + 3] !== a || I[i + 4] !== c) continue;
    const at = i; i += 3;
    const room = ROOMS[C[a * 4 + 1] - 1], flags = C[a * 4 + 2], seed = C[a * 4], slot = R.slot[a], o = slot * FACADE_FLOATS;
    if (!room || !((flags >> 2) & 7) || tradeOfRoom(room.id) === 'none') continue;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], dx = P[b * 3] - ax, dz = P[b * 3 + 2] - az, w = Math.hypot(dx, dz), h = P[c * 3 + 1] - ay;
    const du = U[b * 2] - U[a * 2], dv = U[c * 2 + 1] - U[a * 2 + 1];
    if (w < 0.05 || h < 0.05 || du <= 0 || dv <= 0 || Math.abs(P[b * 3 + 1] - ay) > 0.01) continue;
    const rw = w / du, rh = h / dv, tx = dx / w, tz = dz / w;
    const x = ax - tx * U[a * 2] * rw + g.ox, z = az - tz * U[a * 2] * rw + g.oz, y = ay - U[a * 2 + 1] * rh;
    if (y > g.groundY + 2.5 || y < g.groundY - 3) continue;
    if (h1(seed + F[o + 30]) >= F[o + 23] + 0.001) continue;
    if (!taken) { taken = new Set(); for (const ch of R.chunks) for (let q = 0; q < ch.hide.length; q += 2) if (ch.hide[q] >= from) for (let j = ch.hide[q]; j < ch.hide[q] + ch.hide[q + 1]; j += 3) taken.add(j); }
    if (taken.has(at)) continue;
    let front: FrontageId | undefined;
    for (const f of R.infill) if (at >= f.istart && at < f.istart + f.icount) { front = f.frontage; break; }
    if (front && furnished.has(front)) continue;
    let G = out.find((q) => q.room === room && q.seed === seed && q.slot === slot && q.front === front && Math.abs(q.f.x - x) + Math.abs(q.f.y - y) + Math.abs(q.f.z - z) < 0.05 && q.f.tx * tx + q.f.tz * tz > 0.999);
    if (!G) { G = { f: { x, y, z, tx, tz, nx: -tz, nz: tx, len: rw }, room, flags, seed, slot, rw, rh, panes: [], front, bars: false }; out.push(G); }
    if (K[a * 4 + 3] > 0) G.bars = true;
    const s0 = U[a * 2] * rw, h0 = U[a * 2 + 1] * rh;
    G.panes.push({ i: at, v: a, s0, h0, s1: s0 + w, h1: h0 + h });
  }
  return out;
}

/** Cells of the group's bounds that no pane covers. */
function gaps(ps: Pane[], s0: number, h0: number, s1: number, h1: number): number[][] {
  const cut = (v: number[]) => v.sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 0.02);
  const S = cut([s0, s1, ...ps.flatMap((p) => [p.s0, p.s1])]), H = cut([h0, h1, ...ps.flatMap((p) => [p.h0, p.h1])]), out: number[][] = [];
  for (let j = 0; j + 1 < H.length; j++) for (let i = 0; i + 1 < S.length; i++) {
    const s = (S[i] + S[i + 1]) / 2, h = (H[j] + H[j + 1]) / 2;
    if (!ps.some((p) => s > p.s0 && s < p.s1 && h > p.h0 && h < p.h1)) out.push([S[i], H[j], S[i + 1], H[j + 1]]);
  }
  return out;
}

/** Clip a polygon in (s, h, d) to one side of a plane. */
function clip(poly: number[][], k: number, v: number, sg: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[k] - v) * sg, db = (b[k] - v) * sg;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}

/** Free depth behind the rectangle (s0, h0)-(s1, h1) of frame f, up to `max`. */
function clearance(P: Float32Array, tris: number[], ox: number, oz: number, f: Frame, s0: number, h0: number, s1: number, h1: number, max: number, own: Set<number>): number {
  const fx = f.x - ox, fz = f.z - oz, m = 0.15;
  let free = max;
  const T = new Float64Array(9);
  for (let t = 0; t < tris.length; t += 3) {
    if (own.has(tris[t])) continue;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, c0 = 1e9, c1 = -1e9;
    for (let k = 0; k < 3; k++) {
      const v = tris[t + k] * 3, x = P[v] - fx, z = P[v + 2] - fz, s = x * f.tx + z * f.tz, h = P[v + 1] - f.y, d = x * f.nx + z * f.nz;
      T[k * 3] = s; T[k * 3 + 1] = h; T[k * 3 + 2] = d;
      if (s < a0) a0 = s; if (s > a1) a1 = s; if (h < b0) b0 = h; if (h > b1) b1 = h; if (d < c0) c0 = d; if (d > c1) c1 = d;
    }
    // decals on the glass and shallow fins reaching in from the frame may stay
    if (a1 < s0 + m || a0 > s1 - m || b1 < h0 + m || b0 > h1 - m || c0 > -0.005 || (c1 > -0.02 && c0 > -0.35) || c1 < -free) continue;
    const q = [[T[0], T[1], T[2]], [T[3], T[4], T[5]], [T[6], T[7], T[8]]];
    let p = clip(q, 0, s0 + m, 1); p = clip(p, 0, s1 - m, -1); p = clip(p, 1, h0 + m, 1); p = clip(p, 1, h1 - m, -1); p = clip(p, 2, 0.03, -1);
    for (const e of p) if (-e[2] < free) free = Math.max(0, -e[2]);
    if (free < STAGE.least) return 0;
  }
  return free;
}

/** How far the walls beside an opening run out in front of it: the recess a kit already modelled. */
function recess(P: Float32Array, tris: number[], ox: number, oz: number, f: Frame, s0: number, h0: number, s1: number, h1: number): number {
  const fx = f.x - ox, fz = f.z - oz;
  let best = 0;
  for (let t = 0; t < tris.length; t += 3) {
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, c0 = 1e9, c1 = -1e9;
    for (let k = 0; k < 3; k++) {
      const v = tris[t + k] * 3, x = P[v] - fx, z = P[v + 2] - fz, s = x * f.tx + z * f.tz, h = P[v + 1] - f.y, d = x * f.nx + z * f.nz;
      if (s < a0) a0 = s; if (s > a1) a1 = s; if (h < b0) b0 = h; if (h > b1) b1 = h; if (d < c0) c0 = d; if (d > c1) c1 = d;
    }
    if (c1 <= best || c0 > 0.1 || a1 - a0 > 0.1 || b1 - b0 < (h1 - h0) * 0.6) continue;
    if (Math.min(Math.abs(a0 - s0), Math.abs(a0 - s1)) < 0.4) best = c1;
  }
  return best;
}

/** Footprint of a built bay. */
interface Plot { f: Frame; s0: number; s1: number; y0: number; y1: number; D: number }
/** Whether the footprint (s0..s1, depth D) behind frame f runs into a bay already built. */
function overlaps(plots: Plot[], f: Frame, s0: number, s1: number, y0: number, y1: number, D: number): boolean {
  const hit = (A: Plot, B: Plot) => {
    for (let i = 0; i <= 8; i++) for (let j = 1; j <= 6; j++) {
      const s = A.s0 + 0.05 + ((A.s1 - A.s0 - 0.1) * i) / 8, d = (-A.D * j) / 6;
      const x = A.f.x + A.f.tx * s + A.f.nx * d - B.f.x, z = A.f.z + A.f.tz * s + A.f.nz * d - B.f.z;
      const bs = x * B.f.tx + z * B.f.tz, bd = x * B.f.nx + z * B.f.nz;
      if (bs > B.s0 && bs < B.s1 && bd < 0 && bd > -B.D) return true;
    }
    return false;
  };
  const me = { f, s0, s1, y0, y1, D };
  return plots.some((p) => p.y0 < y1 && y0 < p.y1 && (hit(me, p) || hit(p, me)));
}

const WOODS: Hex[] = ['#6a4a32', '#54392a', '#80603f', '#5c4638'];
const METALS: Hex[] = ['#3a3a3a', '#8a6c40', '#8c8e90'];

function lookOf(G: Group, t: Trade, frame: Hex, r: Rng, rich: boolean, warm: number): Look & { left: Hex; right: Hex } {
  const T = TONES[G.room.id][0].split(' ');
  const flip = (G.flags & 1) !== 0, left = albedo(T[flip ? 1 : 0]), right = albedo(T[flip ? 0 : 1]);
  const wall = mixHex(left, right, 0.5), acc = albedo(T[4], 1.1);
  const accent = G.room.id === 'kopi-neighbourhood' ? '#2f8a84' : shadeHex(mixHex(acc, '#6e6256', 0.25), 0.95);
  return {
    id: G.room.id, left, right, wall, ceil: albedo(T[2], 1.5), floor: albedo(T[3], 1.1), wood: r.pick(WOODS), metal: r.pick(METALS),
    accent, frame, stock: stockFor(t, G.room.id, acc, r), rich, glow: mixHex('#e4ecff', '#ffc890', clamp(warm, 0, 1)),
  };
}

/** Codes in the spare kind byte of a pane that lines a modelled bay. */
const LINING = { back: 2, left: 3, right: 4, floor: 5, ceil: 6 };

/** Line the bay with the room's own rendered walls, floor and ceiling, folded outward from the image. */
function line(B: Bay, v: number, u0: number, u1: number, v0: number, v1: number, deep: number) {
  const { W, H, D, g } = B, step = (B.rich ? 0.16 : 0.34) * (W > 8 ? 1.4 : 1);
  const face = (code: number) => { g.surfFrom(v); const s = g.save(); s[7] = code; g.restore(s); };
  const nx = clamp(Math.round(W / step), 4, B.rich ? 56 : 20), nz = clamp(Math.round(D / step), 3, B.rich ? 14 : 8);
  const cx = clamp(Math.round(W / (B.rich ? 0.6 : 0.9)), 3, B.rich ? 14 : 8), cz = clamp(Math.round(D / (B.rich ? 0.5 : 0.8)), 2, B.rich ? 8 : 4), cy = clamp(Math.round(H / (B.rich ? 0.25 : 0.45)), B.rich ? 6 : 5, B.rich ? 16 : 8), cw = clamp(Math.round(D / (B.rich ? 0.2 : 0.4)), 4, B.rich ? 16 : 7);
  const U = (u: number) => u0 + (u1 - u0) * u, Z = (t: number) => (t * D) / deep;
  face(LINING.floor);
  B.grid(nx, nz, [0, 1, 0], (u, t) => { const s = W * u, d = -D * t; return [s, 0, d, U(u), Z(1 - t), B.floorShade(s, d) * B.light(s, 0, d)]; });
  face(LINING.ceil);
  B.grid(cx, cz, [0, -1, 0], (u, t) => { const s = W * u, d = -D * (1 - t); return [s, H, d, U(u), Z(t), (0.6 + 0.4 * B.light(s, H - 1.2, d)) * (0.65 + 0.35 * clamp(Math.min(s, W - s, -d, D + d) / 0.5, 0, 1))]; });
  const wall = (s: number, t: number, y: number) => { const d = -D * (1 - t), h = H * y; return [s, h, d, Z(t), v0 + (v1 - v0) * y, B.wallShade(s, h, d)]; };
  face(LINING.left);
  B.grid(cw, cy, [1, 0, 0], (t, y) => wall(0, 1 - t, y));
  face(LINING.right);
  B.grid(cw, cy, [-1, 0, 0], (t, y) => wall(W, t, y));
}

/** Relief standing off the lining. */
function trim(B: Bay, L: Look, t: Trade, r: Rng) {
  const { W, H, D } = B;
  const stone = t === 'lobby', boards = t === 'dine' || t === 'cafe' || t === 'bar' || t === 'clothes' || t === 'home';
  for (const side of [0, 1]) {
    const x = side ? W : 0, sg = side ? -1 : 1;
    const bx = (h0: number, h1: number, d0: number, d1: number, p: number) => B.box(Math.min(x, x + sg * p), h0, d0, Math.max(x, x + sg * p), h1, d1, 0.7, 1, F_FRONT | F_TOP | (side ? F_LEFT : F_RIGHT));
    // a pilaster where the modelled bay meets the image
    B.use(stone ? shadeHex(L.wall, 0.8) : boards ? L.wood : shadeHex(L.wall, 0.85), stone ? SATIN : MATTE, stone ? 'granite' : boards ? 'timber' : 'plaster');
    bx(0, H, -D, -D + 0.2, stone ? 0.35 : 0.14);
    if (stone && D > 2) {
      bx(0, H, -D * 0.5, -D * 0.5 + 0.7, 0.35); B.cast(x - 0.3, 0, -D * 0.5, x + 0.3, H, -D * 0.5 + 0.7);
      B.use(L.glow, LAMP); bx(1.8, 2.8, -D * 0.5 + 0.3, -D * 0.5 + 0.4, 0.38); B.sconce(x, 2.3, -D * 0.5 + 0.35);
    } else if (!stone && t !== 'goods') {
      // a projecting dado rail and skirting
      B.use(shadeHex(L.wood, 1.1), SATIN, 'timber'); bx(0.95, 1.02, -D, 0, 0.06);
      B.use(shadeHex(L.wood, 0.6), MATTE, 'timber'); bx(0, 0.12, -D, 0, 0.045);
    }
  }
  // a beam over the join and another near the opening
  B.use(boards ? L.wood : mixHex(L.ceil, '#a8a49c', 0.6), MATTE, boards ? 'timber' : 'plaster');
  const bh = stone ? 0.5 : 0.28;
  B.box(0, H - bh, -D, W, H, -D + 0.3, 0.8, 0.75, F_FRONT | F_BOTTOM);
  if (D > 1.4 && (boards || stone || r.chance(0.7))) B.box(0, H - bh, -D * 0.6, W, H, -D * 0.6 + 0.24, 0.8, 0.75, F_FRONT | F_BOTTOM);
  if (stone) {
    B.use(L.glow, LAMP);
    for (const [s] of B.lamps) B.box(s - 0.06, H - 0.04, -D + 0.4, s + 0.06, H, -0.3, 1, 1, F_BOTTOM | F_LEFT | F_RIGHT);
  }
  if (t === 'kopi' || t === 'goods' || t === 'office') {
    B.use(L.glow, LAMP);
    for (const [s, , d] of B.lamps) B.box(s - 0.6, H - 0.36, d - 0.05, s + 0.6, H - 0.3, d + 0.05, 1, 1, F_FRONT | F_BOTTOM | F_LEFT | F_RIGHT);
  }
}

/** Build close-tier bays behind the pinned rooms emitted in [from, to). */
export function stageRooms(g: Sink, from: number, to: number, parts: readonly Part[], rich = false) {
  const swaps = takeStandIns(g);
  if (!roomsLive() || !g.closeOn || g.closeTris > 200000) return;
  const groups = find(g, from, to);
  if (!groups.length) return;
  const R = g.raw(), P = R.pos, I = R.idx;
  let lo = 1e9, hi = -1e9;
  for (const G of groups) { lo = Math.min(lo, G.f.y); hi = Math.max(hi, G.f.y + G.rh); }
  const tris: number[] = [], boxes: number[] = [];
  for (let i = from; i < to; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    if (Math.max(P[a + 1], P[b + 1], P[c + 1]) > lo && Math.min(P[a + 1], P[b + 1], P[c + 1]) < hi) {
      tris.push(I[i], I[i + 1], I[i + 2]);
      boxes.push(Math.min(P[a], P[b], P[c]), Math.min(P[a + 2], P[b + 2], P[c + 2]), Math.max(P[a], P[b], P[c]), Math.max(P[a + 2], P[b + 2], P[c + 2]));
    }
  }
  /** Triangles near the ground a bay and its recess can occupy. */
  const near = (f: Frame, s0: number, s1: number, D: number) => {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const s of [s0 - 0.6, s1 + 0.6]) for (const d of [-D - 0.2, 0.2]) {
      const x = f.x - g.ox + f.tx * s + f.nx * d, z = f.z - g.oz + f.tz * s + f.nz * d;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const out: number[] = [];
    for (let t = 0, k = 0; t < tris.length; t += 3, k += 4) if (boxes[k] <= x1 && boxes[k + 2] >= x0 && boxes[k + 1] <= z1 && boxes[k + 3] >= z0) out.push(tris[t], tris[t + 1], tris[t + 2]);
    return out;
  };
  const area = (G: Group) => G.panes.reduce((s, p) => s + (p.s1 - p.s0) * (p.h1 - p.h0), 0);
  groups.sort((a, b) => area(b) - area(a));
  const st = g.save(), base = g.baseSlot, c0 = g.closeTris, budget = rich ? STAGE.richBudget : STAGE.budget;
  const inside = (x: number, z: number) => parts.some((p) => pointInPoly(x, z, p.poly, p.holes));
  const plots: Plot[] = [];
  for (const G of groups) {
    if (g.closeTris - c0 > budget) break;
    const ps = G.panes, f = G.f;
    const s0 = Math.min(...ps.map((p) => p.s0)), s1 = Math.max(...ps.map((p) => p.s1)), h0 = Math.min(...ps.map((p) => p.h0)), h1 = Math.max(...ps.map((p) => p.h1));
    const W = s1 - s0, H = h1 - h0;
    if (W < 1.8 || H < 2 || H > 14 || area(G) < W * H * 0.7) continue;
    const t = tradeOfRoom(G.room.id), full = t === 'lobby' ? STAGE.lobbyDepth : STAGE.depth;
    // kits that already set the image deep behind the front need less
    const local = near(f, s0, s1, full), rec = recess(P, local, g.ox, g.oz, f, s0, h0, s1, h1), want = full - Math.max(0, rec - 1.2);
    if (want < STAGE.least) continue;
    let D = clearance(P, local, g.ox, g.oz, f, s0, h0, s1, h1, want + 0.05, new Set(ps.map((p) => p.v))) - 0.05;
    const fits = (d: number) => [s0 + 0.1, s1 - 0.1, (s0 + s1) / 2].every((s) => inside(f.x + f.tx * s - f.nx * d, f.z + f.tz * s - f.nz * d));
    while (D >= STAGE.least && (!fits(D) || overlaps(plots, f, s0, s1, f.y + h0, f.y + h1, D))) D -= 0.3;
    if (D < STAGE.least) continue;
    plots.push({ f, s0, s1, y0: f.y + h0, y1: f.y + h1, D });

    const L0 = facadeLayout(R.fac, G.slot), o = G.slot * FACADE_FLOATS;
    const r = new Rng(G.seed * 7919 + G.room.code * 104729 + Math.floor(f.x * 3));
    const pg = (G.flags >> 2) & 7, wc = (G.flags >> 5) & 7, open = (G.flags & 2) !== 0;
    const warm = wc ? (wc - 1) / 6 : G.room.warm * 0.7 + R.fac[o + 31] * 0.3;
    const L = lookOf(G, t, L0.frameCol, r, rich, warm);
    const level = (0.5 + (pg - 1) / 6) * (open ? 1 : 0.9);

    g.baseSlot = G.slot;
    const hide = ps.flatMap((p) => [p.i, 6]), sw = G.front ? swaps?.get(G.front) : undefined;
    if (sw && sw[0] >= from && sw[0] + sw[1] <= to) { hide.push(sw[0], sw[1]); swaps!.delete(G.front!); }
    // the glazing it replaces keeps casting; nothing inside the bay takes sunlight
    g.beginClose(hide, 'none', G.front, STAGE.reach);
    const bf: Frame = { ...f, x: f.x + f.tx * s0, y: f.y + h0, z: f.z + f.tz * s0, len: W };
    // the lining sits just inside any shell the kit built around the same space
    const e = 0.03, B = new Bay(g, { ...bf, x: bf.x + f.tx * e, y: bf.y + e, z: bf.z + f.tz * e }, W - 2 * e, H - 2 * e, D, warm, level, rich, litProfile(G.room.id));
    B.lamps = lampsFor(B, t);
    // the image, moved back
    const back = (a: number, b: number, c: number, e: number, d: number, snap: boolean) => {
      g.surfFrom(ps[0].v); const s = g.save(); s[7] = LINING.back; g.restore(s);
      const v = (x: number, y: number) => { const p = at(bf, x - s0, y - h0, d); return g.vtx(p[0], p[1], p[2], f.nx, 0, f.nz, snap ? (x - a) / (c - a) : x / G.rw, y / G.rh); };
      const i = v(a, b); v(c, b); v(c, e); v(a, e); g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
    };
    // where the opening nearly fills the room, its side walls carry on from the reveals
    const snap = s0 < 0.6 && G.rw - s1 < 0.6;
    back(s0, h0, s1, h1, -D, snap);
    // parts of the bounds no pane opened stay shut at the glass line
    if (ps.length > 1) for (const [a, b, c, e] of gaps(ps, s0, h0, s1, h1)) {
      g.surf({ mat: 'paint', color: shadeHex(L.frame, 0.8) });
      g.rect(f, a, b, c, e, -0.005);
    }
    // frame at the opening
    g.surf({ scan: t === 'lobby' || t === 'office' ? 'steel-dark' : 'timber', color: L.frame });
    const fw = 0.08, fd = 0.18;
    g.box(bf, 0, 0, -fd, fw, H, 0.01, F_FRONT | F_RIGHT, 0.7); g.box(bf, W - fw, 0, -fd, W, H, 0.01, F_FRONT | F_LEFT, 0.7);
    g.box(bf, fw, H - fw, -fd, W - fw, H, 0.01, F_FRONT | F_BOTTOM, 0.7);
    g.box(bf, fw, 0, -fd, W - fw, open ? 0.035 : fw, 0.01, F_FRONT | F_TOP, 0.7);
    if (G.bars) {
      const n = L0.split[0] * Math.max(1, Math.floor(G.rw / 1.8)), m = L0.split[1];
      for (let i = 1; i < n; i++) { const x = (G.rw * i) / n - s0; if (x > 0.2 && x < W - 0.2) g.box(bf, x - 0.03, 0, -fd, x + 0.03, H, 0.02, F_FRONT | F_LEFT | F_RIGHT, 0.7); }
      for (let j = 1; j < m; j++) { const y = (G.rh * j) / m - h0; if (y > 0.2 && y < H - 0.2) g.box(bf, 0, y - 0.03, -fd, W, y + 0.03, 0.02, F_FRONT | F_TOP | F_BOTTOM, 0.7); }
    }
    trim(B, L, t, r);
    // columns over the joins of a wide room, matching bPinImg
    const tall = roomTall(G.room.id, G.rh);
    const spans = roomSpans(G.room.id, G.rw, G.rh);
    for (let i = 1; i < spans; i++) {
      const x = (snap ? W : G.rw) * (i / spans) - (snap ? 0 : s0) - e;
      if (x < 0.6 || x > W - 0.6) continue;
      pier(B, x, -D + 0.25, 0.25, L.wall);
    }
    furnish(B, t, L, r);
    const rw = snap ? W : G.rw, off = snap ? 0 : s0;
    line(B, ps[0].v, (off + e) / rw, (off + W - e) / rw, (h0 + e) / G.rh, (h1 - e) / G.rh, (tall * G.room.depth) / G.room.height);
    g.endClose();
  }
  g.baseSlot = base; g.restore(st);
}
