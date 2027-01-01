// Placement of distant land, blocks, ships and lights. Pure and deterministic.
import { inRect, rectDist } from './map';
import type { Rect, RegionMap } from './map';
import { BERTHS } from './mapData';

export function hash(a: number, b = 0) {
  let h = Math.imul((a | 0) ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul((b | 0) + 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Budget { near: number; far: number; blocks: number; cards: number; infill: number; crowns: number; clumps: number; ships: number; lights: number }
export const budgetFor = (level: number): Budget => level <= 0
  ? { near: 256, far: 512, blocks: 900, cards: 1500, infill: 100, crowns: 0, clumps: 300, ships: 20, lights: 700 }
  : { near: 128, far: 384, blocks: 2300, cards: 2700, infill: 350, crowns: 220, clumps: 1100, ships: 44, lights: 1500 };

export interface Site {
  map: RegionMap;
  core: Rect;
  /** Live ground height of the covered city. */
  ground: (x: number, z: number) => number;
  waterY: number;
  groundY: number;
  /** Centre the budget is measured from. */
  focus: [number, number];
}

/** Bare ground of the outer land. */
export function baseY(s: Site, x: number, z: number) { return s.groundY + s.map.sample(x, z).relief; }

/** Height of the continuous surface: ground plus the mass of trees and low roofs. */
function surfaceY(s: Site, x: number, z: number, i: number, j: number) {
  const c = s.map.sample(x, z), e = rectDist(s.core, x, z);
  const g = s.ground(Math.min(s.core[2], Math.max(s.core[0], x)), Math.min(s.core[3], Math.max(s.core[1], z)));
  const y = e < 400 ? g + (s.groundY + c.relief - g) * smooth(0, 400, e) : s.groundY + c.relief;
  // Jitter breaks the ridge into crowns and roof groups.
  const n = 0.45 + 1.1 * hash(i, j);
  const mass = (c.tree * 9 + c.built * 6) * (1 - 0.6 * c.road) * n * smooth(60, 500, e) * smooth(0.45, 1, c.land);
  return y + mass + 0.02;
}

function axis(lo: number, a: number, b: number, hi: number, bud: Budget) {
  const out: number[] = [];
  const grow = (from: number, to: number, dir: number) => {
    const l: number[] = [];
    for (let p = from, d = 0; ; ) {
      d = Math.abs(p - from);
      const step = d < 1100 ? bud.near : d < 2600 ? Math.round(bud.near * 1.5 / 64) * 64 : bud.far;
      p += dir * step;
      if ((to - p) * dir < step * 0.5) break;
      l.push(p);
    }
    l.push(to); return l;
  };
  out.push(...grow(a, lo, -1).reverse());
  const n = Math.ceil((b - a) / bud.near);
  for (let i = 0; i < n; i++) out.push(a + ((b - a) * i) / n);
  out.push(b, ...grow(b, hi, 1));
  return out;
}

export interface LandMesh { pos: Float32Array; nrm: Float32Array; idx: Uint32Array }

export function buildLand(s: Site, bud: Budget): LandMesh {
  const { map, core } = s;
  const xs = axis(map.x0, core[0], core[2], map.x1, bud), zs = axis(map.z0, core[1], core[3], map.z1, bud);
  const W = xs.length, H = zs.length;
  const y = new Float32Array(W * H), inner = (x: number, z: number) => inRect(core, x, z, -1);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = xs[i], z = zs[j];
    if (inner(x, z)) {
      // Underlay for tiles the streamer has dropped; stays beneath the real ground.
      const d = 60;
      y[j * W + i] = Math.min(s.ground(x, z), s.ground(x - d, z), s.ground(x + d, z), s.ground(x, z - d), s.ground(x, z + d)) - 0.8;
    } else y[j * W + i] = surfaceY(s, x, z, i, j);
  }
  const pos = new Float32Array(W * H * 3), nrm = new Float32Array(W * H * 3);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, l = Math.max(0, i - 1), r = Math.min(W - 1, i + 1), t = Math.max(0, j - 1), b = Math.min(H - 1, j + 1);
    pos.set([xs[i], y[k], zs[j]], k * 3);
    const nx = -(y[j * W + r] - y[j * W + l]) / (xs[r] - xs[l]) * 1.6, nz = -(y[b * W + i] - y[t * W + i]) / (zs[b] - zs[t]) * 1.6;
    const m = Math.hypot(nx, 1, nz); nrm.set([nx / m, 1 / m, nz / m], k * 3);
  }
  const idx: number[] = [];
  const [fx, fz] = s.focus;
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
    if (Math.hypot((x0 + x1) / 2 - fx, (z0 + z1) / 2 - fz) > 8600) continue;
    if (!anyLand(map, x0, z0, x1, z1)) continue;
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (Math.abs(y[a] - y[d]) < Math.abs(y[b] - y[c])) idx.push(a, d, b, a, c, d); else idx.push(a, c, b, b, c, d);
  }
  return { pos, nrm, idx: Uint32Array.from(idx) };
}

function anyLand(m: RegionMap, x0: number, z0: number, x1: number, z1: number) {
  const i0 = Math.max(0, Math.floor((x0 - m.x0) / m.cell) - 1), i1 = Math.min(m.w - 1, Math.floor((x1 - m.x0) / m.cell));
  const j0 = Math.max(0, Math.floor((z0 - m.z0) / m.cell) - 1), j1 = Math.min(m.h - 1, Math.floor((z1 - m.z0) / m.cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (m.land[j * m.w + i] > 0.3) return true;
  return false;
}

/** Styles understood by the block shader. */
export const Style = { home: 0, balcony: 1, ribbon: 2, glass: 3, low: 4, tree: 5, hull: 6, deck: 7 } as const;

export interface Block {
  x: number; z: number; w: number; d: number; rot: number;
  y0: number; y1: number;
  /** Absolute roof height of surrounding blocks. */
  near: number;
  style: number; seed: number;
  /** Recolour index. */
  tint: number;
  /** Drawn as a single card facing the eye. */
  card?: boolean;
}

export type FarRow = readonly number[];

const quarterTurn = (r: number) => ((r % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);

/** Coarse field of surrounding roof heights and local street orientation. */
class Field {
  private h = new Map<number, number>(); private rot = new Map<number, number>(); private occ = new Set<number>();
  private key = (x: number, z: number, s: number) => Math.floor(x / s) * 4096 + Math.floor(z / s);
  add(x: number, z: number, w: number, d: number, rot: number, top: number) {
    const r = Math.max(w, d) / 2;
    for (let a = -r; a <= r; a += 24) for (let b = -r; b <= r; b += 24) this.occ.add(this.key(x + a, z + b, 24));
    const k = this.key(x, z, 60); this.h.set(k, Math.max(this.h.get(k) ?? 0, top));
    const q = this.key(x, z, 400); if (!this.rot.has(q)) this.rot.set(q, quarterTurn(rot));
  }
  taken(x: number, z: number) { return this.occ.has(this.key(x, z, 24)); }
  around(x: number, z: number, ground: number) {
    let sum = 0, n = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; sum += this.h.get(this.key(x + a * 60, z + b * 60, 60)) ?? ground + 8; n++; }
    return sum / n;
  }
  rotAt(x: number, z: number) {
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = this.rot.get(this.key(x + a * 400, z + b * 400, 400)); if (r !== undefined) return r; }
    return quarterTurn(0.3 + Math.floor(hash(Math.floor(x / 1500), Math.floor(z / 1500)) * 4) * 0.4);
  }
}

/**
 * Blocks beyond coverage. Mapped rows come first, most prominent first; gaps in built-up land are
 * filled with low infill and tree masses so the mapped towers stand in a continuous fabric.
 */
export function buildBlocks(s: Site, rows: readonly FarRow[], bud: Budget): Block[] {
  const [fx, fz] = s.focus;
  const dist = (x: number, z: number) => Math.hypot(x - fx, z - fz);
  const f = new Field();
  const mapped = rows.filter(([x, z, w, d, , h]) => w > 0 && d > 0 && h > 0 && !inRect(s.core, x, z) && x > s.map.x0 && x < s.map.x1 && z > s.map.z0 && z < s.map.z1);
  const score = ([x, z, w, d, , h]: FarRow) => {
    return Math.min(150, Math.sqrt(w * d)) * h / Math.max(800, dist(x, z)) ** 2;
  };
  mapped.sort((a, b) => score(b) - score(a));
  const keep = mapped.slice(0, bud.blocks + bud.cards);
  for (const [x, z, w, d, rot, h] of keep) f.add(x, z, w, d, rot, baseY(s, x, z) + h);
  const out: Block[] = [];
  let crowns = bud.crowns;
  const add = (x: number, z: number, w: number, d: number, rot: number, g: number, h: number, style: number, seed: number, tint: number) => {
    out.push({ x, z, w, d, rot, y0: g - 4, y1: g + h, near: f.around(x, z, g), style, seed, tint });
  };
  keep.forEach(([x, z, w, d, rot, h, res], i) => {
    const seed = hash(x, z), r2 = hash(z, x + 7), g = baseY(s, x, z);
    // Neighbours of one estate often share a palette.
    const estate = hash(Math.floor(x / 260), Math.floor(z / 260));
    const tint = r2 < 0.55 ? estate : hash(x + 3, z);
    const style = h < 16 ? Style.low : res ? (r2 < 0.55 ? Style.home : Style.balcony)
      : h > 55 && r2 < 0.6 ? Style.glass : r2 < 0.3 ? Style.home : r2 < 0.75 ? Style.ribbon : Style.glass;
    add(x, z, w, d, rot, g, h, style, seed, tint);
    if (i >= bud.blocks) { out[out.length - 1].card = true; return; }
    if (crowns > 0 && h > 60 && Math.min(w, d) > 16 && r2 > 0.25) {
      crowns--;
      const k = seed < 0.5 ? 0.4 + r2 * 0.2 : 0.72;
      out.push({ x, z, w: w * k, d: d * k, rot, y0: g + h - 1, y1: g + h + 4 + seed * 9, near: g, style: k > 0.7 ? style : Style.low, seed, tint });
    }
  });
  // Infill and tree masses on a jittered lattice, nearest first.
  const fill: { sc: number; b: Block }[] = [];
  const step = 48;
  const R = 4600;
  for (let x0 = Math.floor((fx - R) / step) * step; x0 < fx + R; x0 += step) for (let z0 = Math.floor((fz - R) / step) * step; z0 < fz + R; z0 += step) {
    const a = hash(x0, z0), b = hash(z0 + 11, x0), c = hash(x0 + 5, z0 + 91);
    const x = x0 + a * step, z = z0 + b * step, dd = dist(x, z);
    if (dd > R || inRect(s.core, x, z, 25) || f.taken(x, z) || f.taken(x + 14, z + 14)) continue;
    const m = s.map.sample(x, z);
    if (m.land < 0.95 || m.road > 0.55) continue;
    const g = s.groundY + m.relief, sc = dd * (0.7 + 0.6 * c);
    const seam = rectDist(s.core, x, z) < 60 + 260 * hash(Math.floor(x / 300), Math.floor(z / 300));
    if (m.tree > 0.4 || (m.built > 0.2 && m.tree > 0.12 && c < 0.4) || (seam && c < 0.35)) {
      const r = 26 + 34 * b;
      fill.push({ sc: sc * (seam ? 0.6 : m.tree > 0.6 ? 0.8 : 1), b: { x, z, w: r, d: r, rot: 0, y0: g - 2, y1: g + 12 + 8 * a + m.tree * 4, near: g, style: Style.tree, seed: a, tint: c } });
    } else if (m.built > 0.5) {
      const h = 8 + 10 * a * m.built + (m.built > 0.85 ? 12 * b : 0);
      fill.push({ sc, b: { x, z, w: 18 + 26 * a, d: 12 + 14 * b, rot: f.rotAt(x, z), y0: g - 4, y1: g + h, near: f.around(x, z, g), style: Style.low, seed: c, tint: b } });
    }
  }
  fill.sort((p, q) => p.sc - q.sc);
  let trees = bud.clumps, lows = bud.infill;
  for (const { b } of fill) {
    if (b.style === Style.tree) { if (trees-- > 0) out.push(b); } else if (lows-- > 0) out.push(b);
    if (trees <= 0 && lows <= 0) break;
  }
  return out;
}

export interface Ship { x: number; z: number; len: number; rot: number; seed: number }

export function buildShips(bud: Budget, berths: readonly number[] = BERTHS): Ship[] {
  const out: Ship[] = [];
  for (let i = 0; i + 1 < berths.length && out.length < bud.ships; i += 2) {
    const x = berths[i], z = berths[i + 1], seed = hash(x, z);
    if (Math.hypot(x - 600, z) < 3400) continue;
    out.push({ x, z, len: 110 + 150 * hash(z, x) ** 1.5, rot: -0.25 + (seed - 0.5) * 0.5, seed });
  }
  return out;
}

export function shipBlocks(sh: Ship, waterY: number): Block[] {
  const { x, z, len, rot, seed } = sh, w = len / 6.3, c = Math.cos(rot), n = Math.sin(rot), fb = len * 0.045;
  const at = (t: number) => ({ x: x + c * len * t, z: z + n * len * t, rot, near: waterY, seed });
  const box: Block[] = [
    { ...at(0), w: len, d: w, y0: waterY - 3, y1: waterY + fb, style: Style.hull, tint: hash(x, 1) },
    { ...at(0.36), w: len * 0.09, d: w * 0.8, y0: waterY + fb, y1: waterY + fb + len * 0.1, style: Style.deck, tint: 0 },
  ];
  if (seed > 0.45) box.push({ ...at(-0.08), w: len * 0.68, d: w * 0.85, y0: waterY + fb, y1: waterY + fb + len * (0.02 + 0.04 * (seed - 0.45)), style: Style.hull, tint: 1 });
  return box;
}

export const Glow = { street: 0, beacon: 1, ship: 2, window: 3 } as const;
export interface Light { x: number; y: number; z: number; kind: number; power: number; seed: number; pull: number }

export interface Roof { x: number; y: number; z: number; r: number }

/** One obstruction light on each of the tallest, well separated roofs. */
export function beacons(roofs: readonly Roof[], count: number, spacing = 90): Light[] {
  const out: Light[] = [];
  for (const r of [...roofs].sort((a, b) => b.y - a.y)) {
    if (out.length >= count) break;
    if (out.some((l) => Math.hypot(l.x - r.x, l.z - r.z) < spacing)) continue;
    out.push({ x: r.x, y: r.y + 5, z: r.z, kind: Glow.beacon, power: 1, seed: hash(r.x, r.z), pull: Math.min(45, r.r + 8) });
  }
  return out;
}

export function shipLights(sh: Ship, waterY: number): Light[] {
  const c = Math.cos(sh.rot), n = Math.sin(sh.rot), y = waterY + sh.len * 0.055 + 8;
  return [-0.25, 0.36].filter((t) => t > 0.3 || sh.seed > 0.4).map((t) => ({
    x: sh.x + c * sh.len * t, y: t > 0.3 ? y + sh.len * 0.06 : y + 6, z: sh.z + n * sh.len * t,
    kind: Glow.ship, power: 0.6 + 0.6 * hash(sh.x + t * 100, sh.z), seed: sh.seed, pull: sh.len / 8,
  }));
}

/** Street lamps along the main routes and stray lit windows in the outer fabric. */
export function scatterLights(s: Site, routes: [number, number][][], blocks: readonly Block[], bud: Budget): Light[] {
  const out: Light[] = [];
  const [fx, fz] = s.focus;
  let total = 0;
  for (const r of routes) for (let i = 1; i < r.length; i++) total += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
  const gap = Math.max(40, total / (bud.lights * 0.75));
  for (const r of routes) {
    let carry = gap * hash(r[0][0], r[0][1]);
    for (let i = 1; i < r.length; i++) {
      const [ax, az] = r[i - 1], dx = r[i][0] - ax, dz = r[i][1] - az, L = Math.hypot(dx, dz) || 1;
      for (; carry < L; carry += gap) {
        const k = carry / L, x = ax + dx * k, z = az + dz * k, h = hash(x, z);
        if (inRect(s.core, x, z, 10)) continue;
        out.push({ x: x - (dz / L) * 10 * (h - 0.5) * 2, y: baseY(s, x, z) + 11, z: z + (dx / L) * 10 * (h - 0.5) * 2, kind: Glow.street, power: 0.5 + h, seed: h, pull: 0 });
      }
      carry -= L;
    }
  }
  const lit = blocks.filter((b) => b.style <= Style.low && Math.hypot(b.x - fx, b.z - fz) > 1500);
  const stride = Math.max(1, lit.length / Math.max(1, bud.lights - out.length));
  for (let q = 0; q < lit.length && out.length < bud.lights; q += stride) {
    const b = lit[Math.floor(q)], h = hash(b.x + 17, b.z);
    out.push({ x: b.x, y: b.y0 + 8 + (b.y1 - b.y0 - 10) * h, z: b.z, kind: Glow.window, power: 0.4 + 0.8 * hash(b.z, b.x + 3), seed: h, pull: Math.max(b.w, b.d) * 0.6 });
  }
  return out;
}
