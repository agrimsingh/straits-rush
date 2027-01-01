// Modelled lobby interiors behind the entrance glazing, with their lighting baked into vertex colours.
import { LUT } from '../../core/facade';
import { Rng, clamp, hexToRgb, mixHex, pointInPoly, shadeHex } from '../../core/geom';
import type { Scan } from '../../core/scans';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, K_PLAIN, at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Material, Vec3 } from '../../core/types';
import { ALL5, SHELL, SLAB, shrub } from './common';
import { bed, greenWall } from './planting';
import type { T } from './common';
import type { Ground } from './survey';

// [floor, wall, feature wall, feature material, light]
type Pal = [Hex, Hex, Hex, Material, Hex];
const PALETTES: Pal[] = [
  ['#b9b2a6', '#cfc8bb', '#7a5a3e', 'timber', '#ffdcae'],
  ['#8e8c88', '#c4c4c0', '#3c3e42', 'granite', '#fff0dc'],
  ['#c8c0b0', '#d8d2c6', '#a08a62', 'metal', '#ffe2b8'],
  ['#6e6a66', '#b8b0a4', '#5e4434', 'timber', '#ffd09a'],
  ['#a8aaa8', '#c8ccca', '#4e5c58', 'stone', '#f4f0e8'],
  ['#5e5c5a', '#a8a49c', '#8a8e92', 'metal', '#eef2ff'],
  ['#c4b8a4', '#b8a890', '#3e4a44', 'stone', '#ffd8a8'],
  ['#9a948c', '#d4d0c8', '#6a4a40', 'granite', '#fff4e4'],
  ['#7c8084', '#b4b8bc', '#a8946c', 'timber', '#f0f4ff'],
];
/** Colour temperature of a building's lobby, 0 cool .. 1 warm. */
export const lobbyWarm = (seed: number) => [0.15, 0.35, 0.5, 0.65, 0.8, 0.25][(seed >>> 11) % 6];
const BOX = F_ALL & ~F_BOTTOM;

/** Whether a room of this depth fits behind the span. */
export function roomDepth(t: T, f: Frame, s0: number, s1: number, want: number): number {
  const shop = !!t.ch?.shopfront || !!SEEN[t.ctx.b.id]?.own || !!t.sv?.ground?.hall;
  for (let d = want; d >= (shop ? 2.2 : 3.5); d -= 0.5) {
    if ([s0 + 0.5, (s0 + s1) / 2, s1 - 0.5].every((s) => { const q = at(f, s, 0, -d - (shop ? 0.1 : 0.8)); return pointInPoly(q[0], q[2], t.part.poly, t.part.holes); })) return d;
  }
  return 0;
}

interface Seen {
  pal: Pal; fit: number; warm: number; ceil?: Hex; wing?: number;
  /** wall treatment of the spans beside the feature wall */
  side?: number;
  /** brightness against the common level */
  gain?: number;
  /** a fit-out of its own */
  own?: 'oak' | 'marble' | 'slabs' | 'steps';
  /** lettering carried inside */
  sign?: string;
}

/** Lobbies taken from photographs of the building: palette, fit-out and warmth. */
const SEEN: Record<string, Seen> = {
  // CapitaSky: slatted timber ceiling, pale stone walls, grey stone floor
  w45098519: { pal: ['#8e8a84', '#cfc6b6', '#bcae98', 'stone', '#ffd8a8'], fit: 3, warm: 0.7, ceil: '#a87848', wing: 0, side: 1 },
  // Afro Asia i-Mark on Robinson Road: a bright, cool hall with pale walls, dark steps and a grey ceiling
  w45098517: { pal: ['#98a4b0', '#c4d4e4', '#b4c4d4', 'stone', '#f0f6ff'], fit: 3, warm: 0, ceil: '#b0b4b8', wing: 1, side: 4, gain: 1.5, own: 'steps', sign: '63 Robinson Road' },
  // Robinson 112
  w172024969: { pal: ['#9a9ea2', '#ccd0d4', '#5a6068', 'granite', '#f0f6ff'], fit: 2, warm: 0.05, ceil: '#c0c4c8', wing: 3, side: 4, gain: 1.0, sign: '112 Robinson Road' },
  // Keppel South Central: deep oak battens, dark turnstiles, a curved desk and globe pendants
  w1228196509: { pal: ['#8a847c', '#c8b090', '#b4844e', 'timber', '#ffd8a8'], fit: 0, warm: 0.7, ceil: '#a87c50', wing: 0, side: 0, gain: 1.3, own: 'oak' },
  // Twenty Anson: pale marble, a white ceiling and steel turnstiles
  w172269374: { pal: ['#c8c2b8', '#d8d2c6', '#d0c8ba', 'granite', '#fff0dc'], fit: 3, warm: 0.6, ceil: '#d8d4cc', wing: 1, side: 4, gain: 2.0, own: 'marble' },
  // Guoco Midtown: a double-volume hall clad in large marble slabs
  w725743263: { pal: ['#727476', '#a8aeb4', '#80868c', 'granite', '#eef4ff'], fit: 3, warm: 0.03, ceil: '#8a8e94', wing: 2, side: 4, gain: 0.55, own: 'slabs' },
};
/** Warmth and extra brightness of the glazing around a building's lobby. */
/** Level of lobbies without a photograph of their own, measured against street photos of tower bases. */
const COMMON = 0.66;
/** Share of albedo left to daylight in those lobbies. */
const DAY = 0.6;
export const lobbyTone = (t: T) => {
  const s = SEEN[t.ctx.b.id], G = t.sv?.ground;
  return { warm: G?.warm ?? s?.warm ?? lobbyWarm(t.seed), gain: G?.gain ?? s?.gain ?? 1, own: !!s?.own || !!G?.hall, seen: !!s || !!G };
};

// ---------------------------------------------------------------- baked light

const GLOW = 4.2;
/** Share of the authored albedo kept, so stray sunlight and sky add little to the baked light. */
const KEEP = 0.3;
const ENC = new Uint8Array(4097).map((_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); });
const enc = (v: number) => ENC[Math.round(clamp(v, 0, 1) * 4096)];
const SCANS: Partial<Record<Material, Scan>> = { granite: 'marble', stone: 'limestone', timber: 'timber', metal: 'steel-brushed' };

export class Room {
  readonly g: Sink; readonly b: number; readonly W: number; readonly light: Hex; readonly start: number;
  /** pools of light: [s, d, radius, strength] */
  readonly pools: [number, number, number, number][] = [];
  /** spacing of the downlights washing the back wall */
  pitch = 2.4;
  floor: Hex = '#808080';
  cell: number;
  /** brighter rooms keep more albedo, since glow tops out */
  readonly keep: number;
  /** `day` scales the albedo left for daylight to reach, standing in for tinted glass */
  constructor(readonly t: T, readonly f: Frame, readonly s0: number, readonly s1: number, readonly H: number, readonly D: number, readonly warm: number, readonly gain: number, day = 1) {
    this.g = t.g; this.b = -D; this.W = s1 - s0; this.light = mixHex('#d4e4ff', '#ffd6a4', warm); this.start = t.g.vertexCount;
    this.cell = t.high ? 0.8 : 1.4; this.keep = KEEP * clamp(gain, 1, 2) * day;
  }
  P = (s: number, h: number, d: number): Vec3 => at(this.f, s, h, d);
  /** `k` scales the light this surface takes; 0.5 is ordinary. */
  S = (mat: Material, c: Hex, k = 0.5) => {
    const [R, G, B] = hexToRgb(c), l = Math.max(0.03, 0.3 * LUT[R] + 0.59 * LUT[G] + 0.11 * LUT[B]);
    // darker finishes are lifted a little, as the eye adapts to them
    const lift = clamp(Math.pow(0.4 / l, 0.35), 0.8, 2.2);
    this.g.surf({ mat, color: c, glow: clamp((k * 0.95 * lift * this.gain) / this.keep, 0.05, GLOW), indoor: true, scan: SCANS[mat] ?? 'none' });
  };
  /** A face subdivided so baked light can vary across it. Corners run counter-clockwise. */
  grid(a: Vec3, b: Vec3, c: Vec3, e: Vec3, cell = this.cell) {
    const g = this.g, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    const lu = Math.hypot(ux, uy, uz), lv = Math.hypot(vx, vy, vz);
    if (lu < 1e-3 || lv < 1e-3) return;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const nu = clamp(Math.round(lu / cell), 1, 24), nv = clamp(Math.round(lv / cell), 1, 12), base = g.vertexCount;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, L = (q: number) => (a[q] * (1 - u) + b[q] * u) * (1 - v) + (e[q] * (1 - u) + c[q] * u) * v;
      g.vtx(L(0), L(1), L(2), nx, ny, nz, u * lu, v * lv, 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = base + j * (nu + 1) + i; g.tri(q, q + 1, q + nu + 2); g.tri(q, q + nu + 2, q + nu + 1); }
  }
  wall(s0: number, h0: number, s1: number, h1: number, d: number, cell = this.cell) { this.grid(this.P(s0, h0, d), this.P(s1, h0, d), this.P(s1, h1, d), this.P(s0, h1, d), cell); }
  /** An upright member in several courses, so light falls off down its length. */
  upright(s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, n = 3) {
    const g = this.g, P = this.P;
    for (let i = 0; i < n; i++) {
      // courses tighten toward the ceiling, where the wash is strongest
      const y0 = h1 - (h1 - h0) * Math.pow(1 - i / n, 1.4), y1 = h1 - (h1 - h0) * Math.pow(1 - (i + 1) / n, 1.4);
      g.rect(this.f, s0, y0, s1, y1, d1);
      g.quad(P(s0, y0, d0), P(s0, y0, d1), P(s0, y1, d1), P(s0, y1, d0));
      g.quad(P(s1, y0, d1), P(s1, y0, d0), P(s1, y1, d0), P(s1, y1, d1));
    }
  }
  /** Floor, ceiling and walls, closed from outside so the sun stays out. */
  shell(floor: Hex, wall: Hex, ceil: Hex, mat: Material = 'stone') {
    const { g, f, s0, s1, H, b, P, S } = this;
    this.floor = floor;
    S('granite', floor, 0.5); this.grid(P(s0, 0.02, 0), P(s1, 0.02, 0), P(s1, 0.02, b), P(s0, 0.02, b));
    S('plaster', ceil, 0.55); this.grid(P(s0, H, b), P(s1, H, b), P(s1, H, 0), P(s0, H, 0), this.cell * 1.5);
    S(mat, wall, 0.55);
    this.wall(s0, 0, s1, H, b);
    this.grid(P(s0, 0, 0), P(s0, 0, b), P(s0, H, b), P(s0, H, 0));
    this.grid(P(s1, 0, b), P(s1, 0, 0), P(s1, H, 0), P(s1, H, b));
    // shadows are cast by front faces only, so the shell needs an outer skin
    g.box(f, s0 - 0.02, 0, b - 0.02, s1 + 0.02, H + 0.02, -0.05, F_BACK | F_LEFT | F_RIGHT | F_TOP);
  }
  /** A backlit panel, brightest at its top, that holds its level by day. */
  backlit(s0: number, h0: number, s1: number, h1: number, d: number, c: Hex, k: number) {
    const g = this.g, v = g.vertexCount; g.light(c, k, true); g.rect(this.f, s0, h0, s1, h1, d);
    const C = g.raw().tint; for (const q of [v, v + 1]) for (let i = 0; i < 3; i++) C[q * 4 + i] *= 0.72;
  }
  /** A streak on the polished floor mirroring what stands on it, fading toward the glass. */
  mirror(s0: number, s1: number, d: number, len: number, c: Hex, floor: Hex = this.floor) {
    const end = Math.min(-0.1, d + len); if (end - d < 0.2) return;
    const g = this.g, v = g.vertexCount;
    this.S('granite', floor, 0.5); g.quad(this.P(s0, 0.035, end), this.P(s1, 0.035, end), this.P(s1, 0.035, d), this.P(s0, 0.035, d));
    const C = g.raw().tint, m = hexToRgb(mixHex(c, floor, 0.35));
    for (const q of [v + 2, v + 3]) for (let k = 0; k < 3; k++) C[q * 4 + k] = m[k];
  }
  /** Bake the light field into every plain vertex of the room. */
  bake() {
    const { g, f, s0, s1, H, D } = this, { pos, nrm, tint, kind } = g.raw(), n = g.vertexCount;
    // the shader warms indoor fill; cool rooms undo that
    const w = this.warm, tr = 0.72 + 0.36 * w, tg = 0.98, tb = 1.6 - 0.66 * w;
    const ph = (this.t.seed % 31) * 0.7;
    for (let v = this.start; v < n; v++) {
      const i = v * 4; if (kind[i] !== K_PLAIN) continue;
      if (kind[i + 3] !== 0) { kind[i + 3] = 0; kind[i + 2] = Math.min(255, Math.round((0.4 * this.gain / this.keep) * 60)); }
      const x = pos[v * 3] + g.ox - f.x, z = pos[v * 3 + 2] + g.oz - f.z, h = pos[v * 3 + 1] - f.y;
      const s = x * f.tx + z * f.tz, d = -(x * f.nx + z * f.nz);
      const nx = nrm[i] / 127, ny = nrm[i + 1] / 127, nz = nrm[i + 2] / 127, out = nx * f.nx + nz * f.nz;
      let pool = 0;
      for (const [ps, pd, r, k] of this.pools) { const q = ((s - ps) ** 2 + (d + pd) ** 2) / (r * r); if (q < 4) pool += k * Math.exp(-q); }
      const edge = Math.min(s - s0, s1 - s), corner = 0.55 + 0.45 * clamp(edge / 2.2, 0, 1);
      let L: number;
      if (ny > 0.6) L = (h < 0.2 ? 0.55 : 0.95) * corner + pool;
      else if (ny < -0.6) L = (h > H - 0.6 ? 0.75 : 0.35) * corner + pool * 0.3;
      else {
        // scallops of light washing down from the ceiling
        const u = Math.abs(out) > 0.6 ? s : d, c = Math.abs((((u / this.pitch) % 1) + 1) % 1 - 0.5) * 2, drop = Math.max(0, H - h);
        const wash = Math.exp(-drop / (H * 0.45)) * (1 - 0.55 * c * c * clamp(1 - drop / 3, 0, 1));
        const face = Math.abs(out) > 0.6 ? 1 : 0.62;
        L = (0.36 + 1.35 * wash + pool * clamp(1.3 - h / H, 0.3, 1)) * face * (Math.abs(out) > 0.6 ? corner : 0.8) * (0.7 + 0.3 * clamp(h / 0.8, 0, 1));
      }
      L = Math.min(L, 2.4) * this.keep;
      // a faint veil of reflected street and sky over everything seen through the glass
      const sky = clamp((h - 1) / Math.max(3, H - 1), 0, 1), veil = (0.012 + 0.03 * sky) * (0.7 + 0.3 * Math.sin(s * 0.55 + h * 0.4 + ph)) * (0.6 + 0.4 * clamp(d / D, 0, 1)) * this.keep * 2.5;
      tint[i] = enc(LUT[tint[i]] * L * tr + veil * 0.8);
      tint[i + 1] = enc(LUT[tint[i + 1]] * L * tg + veil);
      tint[i + 2] = enc(LUT[tint[i + 2]] * L * tb + veil * 1.3);
    }
  }
}

// ---------------------------------------------------------------- fittings

/** Full-height treatment of a back wall, so the upper volume of a tall lobby is never blank. */
function tallWall(R: Room, s0: number, s1: number, kind: number, wall: Hex, feat: Hex, fm: Material, r: Rng) {
  const { g, f, H, b, S, t } = R, W = s1 - s0;
  if (kind === 0) {
    // deep timber battens over a dark backing
    S('paint', '#3a2c22', 0.3); g.rect(f, s0, 0, s1, H, b + 0.03);
    S('timber', feat, 0.6);
    const st = t.high ? 0.36 : 0.5;
    for (let s = s0 + 0.12; s < s1 - 0.2; s += st) R.upright(s, s + 0.2, 0, H, b + 0.03, b + 0.45);
  } else if (kind === 1) {
    // stone panels with recessed light slots
    const n = Math.max(1, Math.round(W / 3)), w = W / n;
    for (let i = 0; i < n; i++) {
      const s = s0 + i * w;
      S(fm === 'timber' ? 'stone' : fm, i % 2 ? feat : shadeHex(wall, 0.85), 0.5); R.upright(s + 0.08, s + w - 0.08, 0, H, b, b + 0.15 + (i % 2) * 0.1);
      if (i % 2) { g.light(R.light, 0.9, true); g.rect(f, s - 0.05, 0.3, s + 0.05, H - 0.3, b + 0.05); }
    }
  } else if (kind === 2) {
    // a tall abstract relief in three tones
    S('stone', shadeHex(wall, 0.8), 0.5); R.wall(s0, 0, s1, H, b + 0.03);
    const c = (s0 + s1) / 2, w = Math.min(W * 0.7, 9), lo = Math.min(3, H * 0.4), hi = H - 0.8, cols = [feat, '#8a6a4a', '#46525c', '#a89a80'];
    for (let i = 0; i < 7; i++) {
      const x = c - w / 2 + r.range(0, w * 0.7), y = r.range(lo, Math.max(lo, hi - 1.2)), ww = r.range(0.8, w * 0.35), hh = r.range(0.6, 2.4);
      S('paint', cols[i % 4], 0.55); g.box(f, x, y, b + 0.03, Math.min(c + w / 2, x + ww), Math.min(hi, y + hh), b + 0.1 + i * 0.03, ALL5, 0.8);
    }
  } else if (kind === 4) {
    // large marble slabs between dark reveals
    S('paint', '#2a2c2e', 0.3); g.rect(f, s0, 0, s1, H, b + 0.02);
    const n = Math.max(1, Math.round(W / 1.8)), w = W / n, m = Math.max(1, Math.round(H / 3.2)), hh = H / m;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      S('granite', shadeHex(i % 4 === 2 ? feat : wall, r.range(0.92, 1.05)), 0.55);
      R.wall(s0 + i * w + 0.03, j * hh + 0.03, s0 + (i + 1) * w - 0.03, (j + 1) * hh - 0.03, b + 0.06, 1.6);
    }
  } else {
    // horizontal coursing with a dark dado
    S('granite', '#3c3a38', 0.35); g.rect(f, s0, 0, s1, 1.2, b + 0.03);
    for (let h = 1.2, i = 0; h < H - 0.4; h += 1.2, i++) { S(i % 3 === 1 ? fm : 'stone', i % 3 === 1 ? feat : shadeHex(wall, i % 2 ? 0.92 : 1.02), 0.5); R.wall(s0, h + 0.04, s1, Math.min(H, h + 1.16), b + 0.1, 2.5); }
  }
}

/** Slatted ceiling between light lines, or a flat one with recessed downlights. */
function ceiling(R: Room, col: Hex | null) {
  const { g, f, s0, s1, H, b, S, t } = R;
  if (col) {
    S('timber', col, 0.6);
    for (let s = s0 + 0.4; s < s1 - 0.2; s += t.high ? 0.45 : 0.8) g.box(f, s, H - 0.35, b + 0.2, s + 0.12, H, -0.4, SHELL | F_BOTTOM, 0.8);
    g.light(R.light, 1.5, true);
    for (let d = -1.6; d > b + 0.6; d -= 2.6) g.box(f, s0 + 0.8, H - 0.38, d - 0.06, s1 - 0.8, H - 0.36, d + 0.06, F_BOTTOM, 1);
  } else {
    g.light(R.light, 2, true);
    for (let s = s0 + 1.2; s < s1 - 0.6; s += 2.4) for (let d = -1.2; d > b + 0.5; d -= 2.2) g.box(f, s - 0.14, H - 0.03, d - 0.14, s + 0.14, H, d + 0.14, F_BOTTOM, 1);
  }
  // cove washing the back wall
  g.light(R.light, 1.4, true); g.box(f, s0 + 0.2, H - 0.06, b + 0.5, s1 - 0.2, H - 0.04, b + 0.62, F_BOTTOM | F_FRONT, 1);
}

function globe(R: Room, s: number, h: number, d: number, r = 0.16, cord = true) {
  const g = R.g, q = R.P(s, h, d);
  g.light(R.light, 2.2, true); g.blob(q[0], q[1], q[2], r, r, r, R.t.high ? 8 : 6);
  if (cord) { g.surf('paint', '#1e1e1e'); g.cyl(q[0], q[1] + r, q[2], 0.012, R.H - h - r, 3, 0.012, false); }
}

/** A row of security gates with glass flaps and card readers. */
function gates(R: Room, s: number, n: number, d: number, body: Hex) {
  const { g, f, S } = R;
  for (let i = 0; i <= n; i++) {
    const x = s + i * 1.05;
    S('granite', body, 0.45); g.box(f, x - 0.1, 0, d - 1.5, x + 0.1, 1, d, BOX, 0.9);
    S('paint', '#c8ccd0', 0.6); g.box(f, x - 0.11, 1, d - 1.5, x + 0.11, 1.03, d, BOX, 1);
    S('paint', '#1a1c1e', 0.3); g.box(f, x - 0.07, 1.03, d - 0.2, x + 0.07, 1.25, d - 0.12, BOX, 1);
    g.light('#7ad0ff', 1.2, true); g.rect(f, x - 0.05, 1.1, x + 0.05, 1.22, d - 0.11);
    R.mirror(x - 0.1, x + 0.1, d, 0.9, body);
    if (i < n) { S('paint', '#4a5258', 0.4); g.rect(f, x + 0.12, 0.45, x + 0.93, 0.95, d - 0.8); S('paint', '#d0d4d8', 0.6); g.rect(f, x + 0.12, 0.93, x + 0.93, 0.97, d - 0.79); }
  }
}

function desk(R: Room, c: number, hw: number, d: number, body: Hex, top: Hex, mat: Material = 'granite') {
  const { g, f, S } = R;
  S('paint', '#1c1c1c', 0.3); g.box(f, c - hw + 0.1, 0, d - 0.7, c + hw - 0.1, 0.12, d - 0.1, SHELL, 0.9);
  S(mat, body, 0.55); g.box(f, c - hw, 0.12, d - 0.8, c + hw, 1.05, d, SHELL, 0.9);
  S('granite', top, 0.6); g.box(f, c - hw - 0.05, 1.05, d - 0.85, c + hw + 0.05, 1.12, d + 0.05, BOX, 1);
  S('paint', '#18191a', 0.3); for (const o of [-0.5, 0.5]) g.box(f, c + o * hw - 0.28, 1.12, d - 0.6, c + o * hw + 0.28, 1.5, d - 0.55, BOX, 1);
  g.light(R.light, 1, true); g.rect(f, c - hw + 0.1, 0.06, c + hw - 0.1, 0.11, d - 0.09);
  R.mirror(c - hw, c + hw, d, 1.1, body);
  R.pools.push([c, d, 3, 0.6]);
}

/** Curved dark stone reception counter wrapped in fine ribs. */
function roundDesk(R: Room, c: number, d: number, rad: number) {
  const { g, S, f, t } = R, q = R.P(c, 0, d), n = t.high ? 20 : 14;
  S('paint', '#26262a', 0.45); g.cyl(q[0], f.y + 0.1, q[2], rad - 0.04, 1, n, rad - 0.04, true);
  S('granite', '#3a3a3e', 0.5);
  for (let i = 0; i < n * 3; i++) { const a = (i / (n * 3)) * Math.PI * 2; g.block(q[0] + Math.cos(a) * rad, f.y + 0.12, q[2] + Math.sin(a) * rad, 0.07, 0.98, 0.07, Math.cos(a), Math.sin(a), F_ALL & ~F_TOP & ~F_BOTTOM); }
  S('granite', '#2a2a2c', 0.4); g.cyl(q[0], f.y + 1.1, q[2], rad * 0.8, 0.03, n);
  g.light(R.light, 1.2, true); g.cyl(q[0], f.y + 0.02, q[2], rad - 0.1, 0.08, n, rad - 0.1, false);
  R.pools.push([c, d, 3.5, 0.7]);
}

function sofa(R: Room, x: number, z: number, hw: number, c: Hex) {
  const { g, f, S } = R;
  S('paint', '#222222', 0.3); for (const o of [-1, 1]) g.box(f, x + o * (hw - 0.1) - 0.03, 0, z - 0.35, x + o * (hw - 0.1) + 0.03, 0.15, z + 0.35, SHELL);
  S('fabric', c, 0.5);
  g.box(f, x - hw, 0.15, z - 0.42, x + hw, 0.45, z + 0.42, BOX, 0.9);
  g.box(f, x - hw, 0.45, z - 0.42, x + hw, 0.85, z - 0.22, BOX, 0.9);
  for (const o of [-1, 1]) g.box(f, x + o * hw - 0.1, 0.15, z - 0.42, x + o * hw + 0.1, 0.62, z + 0.42, BOX, 0.9);
  if (R.t.high) { S('fabric', shadeHex(c, 1.3), 0.5); for (const o of [-0.5, 0.5]) g.box(f, x + o * hw - 0.2, 0.45, z - 0.22, x + o * hw + 0.2, 0.8, z - 0.1, BOX, 0.9); }
}
function table(R: Room, x: number, z: number, hw: number, hd: number, h = 0.42, c: Hex = '#4a3426') {
  const { g, f, S } = R;
  S('timber', c, 0.45); g.box(f, x - hw, h - 0.05, z - hd, x + hw, h, z + hd, F_ALL, 0.9);
  S('paint', '#222222', 0.3); for (const o of [-1, 1]) g.box(f, x + o * (hw - 0.08) - 0.025, 0, z - hd + 0.05, x + o * (hw - 0.08) + 0.025, h - 0.05, z + hd - 0.05, SHELL);
}
function chair(R: Room, x: number, z: number, c: Hex, back = -1) {
  const { g, f, S } = R;
  S('paint', '#222222', 0.3); g.box(f, x - 0.03, 0, z - 0.03, x + 0.03, 0.42, z + 0.03, SHELL);
  S('fabric', c, 0.5); g.box(f, x - 0.23, 0.42, z - 0.23, x + 0.23, 0.48, z + 0.23, BOX, 0.9);
  g.box(f, x - 0.23, 0.48, z + back * 0.2, x + 0.23, 0.9, z + back * 0.25, BOX, 0.9);
}
/** A lit directory screen on a stand. */
function kiosk(R: Room, x: number, z: number, c: Hex = '#9cc4e8') {
  const { g, f, S } = R;
  S('paint', '#26282a', 0.35); g.box(f, x - 0.4, 0, z - 0.08, x + 0.4, 2, z + 0.08, BOX, 0.9);
  g.light(c, 0.7, true); g.rect(f, x - 0.34, 0.8, x + 0.34, 1.92, z + 0.09);
  g.surf('paint', '#1c2a3a'); for (let h = 1; h < 1.8; h += 0.16) g.rect(f, x - 0.26, h, x + 0.1 + ((h * 7) % 0.15), h + 0.05, z + 0.1);
}
function sign(R: Room, text: string, c: number, h: number, size: number, d: number, maxW: number, fg: Hex = '#f4f4f0') {
  const w = Math.min(maxW, text.length * size * 0.62);
  R.g.sign(R.f, c - w / 2, h, c + w / 2, h + size, d, { text, cutout: true, fg, glow: 2.2, face: 'bold' });
}
function plant(R: Room, s: number, d: number, k = 1) {
  const q = R.P(s, 0, d); R.S('paint', '#3a3a3a', 0.35); R.g.cyl(q[0], q[1], q[2], 0.35 * k, 0.7 * k, 8); shrub(R.t, q[0], q[1] + 0.6 * k, q[2], 0.55 * k, 1.3);
}

// ---------------------------------------------------------------- lobbies of their own

/** Keppel South Central. */
function oakHall(R: Room, door: number, r: Rng) {
  const { g, f, s0, s1, H, b, S, W, t } = R, oak = '#b4844e';
  R.pitch = 1.8;
  R.shell('#8a847c', '#c8b090', '#6a4c32');
  ceiling(R, '#a87c50');
  S('paint', '#4a3422', 0.35); g.rect(f, s0, 0, s1, H, b + 0.03);
  // bays of battens alternating with recessed lift lobbies
  const n = Math.max(2, Math.round(W / 7)), w = W / n, hero = clamp(Math.floor((door - s0) / w) + (Math.floor((door - s0) / w) < n - 1 ? 1 : -1), 0, n - 1), st = t.high ? 0.34 : 0.46;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, c = a + w, lift = (i - hero) % 2 !== 0;
    if (lift) {
      S('timber', '#7a5a3c', 0.5); R.wall(a, 0, c, H, b + 0.06);
      S('paint', '#1c1814', 0.3); g.rect(f, a + 0.8, 0, a + 2.2, 2.6, b + 0.08);
      if (H > 6) {
        // tilted bronze panels hung high on the wall
        S('paint', '#5e4a40', 0.5); g.quad(R.P(a + 1, H - 3.2, b + 0.5), R.P(c - 1, H - 3.8, b + 0.5), R.P(c - 1, H - 1.2, b + 0.1), R.P(a + 1, H - 0.8, b + 0.1));
        g.light('#f0d8f0', 1, true); g.quad(R.P(a + 1, H - 3.3, b + 0.5), R.P(c - 1, H - 3.9, b + 0.5), R.P(c - 1, H - 3.8, b + 0.52), R.P(a + 1, H - 3.2, b + 0.52));
      }
      if (R.D >= 6) gates(R, a + 1.2, Math.min(4, Math.floor((w - 2) / 1.05)), b + 3.4, '#1e2022');
      R.pools.push([a + w / 2, b + 3, 2.5, 0.4]);
    } else {
      S('timber', oak, 0.65);
      for (let s = a + 0.1; s < c - 0.2; s += st) R.upright(s, s + 0.2, 0.3, H, b + 0.03, b + 0.5, t.high ? 5 : 3);
      S('stone', '#c8b8a0', 0.5); g.box(f, a, 0, b + 0.5, c, 0.4, b + 0.9, ALL5, 0.9);
      bed(g, f, a + 0.2, c - 0.2, 0.4, b + 0.7, r, 0.3, 3);
      R.mirror(a + 0.2, c - 0.2, b + 0.9, 2.6, '#8a6a48');
      if (i === hero && H > 5.5) {
        const m = a + w / 2, y = Math.min(H - 3.4, 4.2), z = b + 0.56;
        // the tower outline beside the stacked name
        g.light('#fff6e8', 1.1, true);
        for (const [x0, y0, x1, y1] of [[-2.2, 0, -2.1, 2.6], [-1.6, 0.6, -1.5, 2.6], [-2.2, 2.5, -1.5, 2.6], [-2.2, 1.4, -1.5, 1.5]]) g.rect(f, m + x0, y + y0, m + x1, y + y1, z);
        ['KEPPEL', 'SOUTH', 'CENTRAL'].forEach((q, k) => sign(R, q, m + 0.3, y + 1.7 - k * 0.7, 0.6, z, 3));
      }
    }
  }
  // smooth stone returns at the sides
  S('stone', '#c4aa88', 0.55);
  for (const [x, o] of [[s0, 1], [s1, -1]]) for (let d = -1; d > b + 2; d -= 3) g.box(f, x, 0, d - 2.9, x + o * 0.15, H, d, SHELL | F_BACK, 0.9);
  const dc = clamp(door - 5.5, s0 + 3, s1 - 3), dz = b + Math.min(5.5, R.D * 0.6);
  roundDesk(R, dc, dz, 1.6);
  // globes carried on looping rods
  const top = Math.min(H - 1, 5.6);
  for (let i = 0; i < (t.high ? 16 : 11); i++) globe(R, dc + r.range(-2.2, 2.2), r.range(2.9, top), dz + r.range(-1.2, 1.2), r.range(0.13, 0.2), i % 3 === 0);
  if (t.high) { for (const x of [s0 + 3, s1 - 3]) if (Math.abs(x - dc) > 5) { sofa(R, x, -3, 1.2, '#6e5a48'); table(R, x, -1.8, 0.6, 0.3); plant(R, x + (x < door ? -2 : 2), -2.5, 1.3); } }
  g.surf('paint', '#1e1e1e');
  for (const h of [3.4, 4.4]) { g.beam(R.P(dc - 2.2, h, dz), R.P(dc + 2.2, h + 0.3, dz - 0.4), 0.02, 3); g.beam(R.P(dc, h, dz - 1.2), R.P(dc + 0.3, h + 0.2, dz + 1.2), 0.02, 3); }
}

/** Twenty Anson, Guoco Midtown and the Robinson Road hall. */
function stoneHall(R: Room, seen: Seen, door: number, r: Rng) {
  const { g, f, s0, s1, H, b, S, W, D } = R, [floor, wall, feat] = seen.pal, c = clamp(door, s0 + 4, s1 - 4);
  R.pitch = 3;
  R.shell(floor, wall, seen.ceil ?? wall, 'granite');
  ceiling(R, null);
  tallWall(R, s0, s1, 4, wall, feat, 'granite', r);
  const dz = b + Math.min(3.6, D * 0.45);
  if (seen.own === 'marble') {
    // small square niches and a lit recess in the marble
    for (let s = s0 + 1.5, i = 0; s < s1 - 1; s += 2.3, i++) { if (D < 5 && Math.abs(s - c) > 5) continue; const h = 1.2 + ((i * 1.37) % Math.max(0.5, H - 2)); S('paint', '#6a645c', 0.4); g.rect(f, s, h, s + 0.4, h + 0.4, b + 0.08); }
    g.light('#ffd8a0', 1.1, true); g.rect(f, c - 1.5, 0, c + 1.5, Math.min(H - 0.4, 3.4), b + 0.09);
    S('granite', '#b8a888', 0.6); g.rect(f, c - 1.4, 0, c + 1.4, Math.min(H - 0.5, 3.3), b + 0.1);
    if (D >= 5) gates(R, c - 2.6, 5, dz, '#8a8e92');
    kiosk(R, c - 3.6, dz - 0.5, '#6aa8e0');
    if (D >= 5) plant(R, s0 + 1, b + 1); else {
      // shallow hall: lift doors along the back wall and a desk to one side
      for (let s = s0 + 2; s < s1 - 1.5; s += 3.2) if (Math.abs(s - c) > 6.5) { S('paint', '#5a5650', 0.4); g.rect(f, s - 0.8, 0, s + 0.8, 2.7, b + 0.09); S('paint', '#a8a49c', 0.55); g.rect(f, s - 0.68, 0, s + 0.68, 2.6, b + 0.1); S('paint', '#3a3834', 0.3); g.rect(f, s - 0.02, 0, s + 0.02, 2.6, b + 0.11); }
      desk(R, c + 4.2 < s1 - 2 ? c + 4.2 : c - 4.2, 1.4, -0.8, '#8a8070', '#d8d4cc');
    }
  } else if (seen.own === 'slabs') {
    // a dark lift portal framed by tall slabs, under a floating light raft
    const hw = Math.min(4, W * 0.2);
    S('granite', '#2c2e32', 0.45); g.box(f, c - hw, 0, b, c + hw, Math.min(H, 4.2), b + 0.3, SHELL | F_TOP, 0.9);
    for (const o of [-1, 1]) { S('paint', '#a8acb0', 0.55); g.rect(f, c + o * hw * 0.5 - 0.7, 0, c + o * hw * 0.5 + 0.7, 2.8, b + 0.32); g.surf('paint', '#202020'); g.rect(f, c + o * hw * 0.5 - 0.02, 0, c + o * hw * 0.5 + 0.02, 2.8, b + 0.33); }
    for (const o of [-1, 1]) { S('granite', '#b4b8bc', 0.55); R.upright(c + o * (hw + 1) - 1, c + o * (hw + 1) + 1, 0, H, b, b + 0.8); }
    if (H > 6) {
      const y = H - 1.6;
      S('paint', '#3a3c40', 0.4); g.box(f, c - hw - 2, y, -D * 0.75, c + hw + 2, y + 0.25, -D * 0.3, F_ALL, 1);
      g.light(R.light, 1.6, true); for (let d = -D * 0.7; d < -D * 0.32; d += 0.8) g.box(f, c - hw - 1.8, y - 0.02, d, c + hw + 1.8, y, d + 0.1, F_BOTTOM, 1);
    }
    if (D >= 5.5) gates(R, c - 2.6, 5, dz, '#3a3c40');
    if (W > 16) desk(R, clamp(c + 8, s0 + 3, s1 - 3), 2, dz, '#2c2e32', '#d8d8d6');
    for (const s of [s0 + 3, s1 - 3]) if (Math.abs(s - c) > 6) { sofa(R, s, -2.6, 1.1, '#4a5058'); table(R, s, -1.5, 0.6, 0.3, 0.4, '#2a2a2a'); plant(R, s + (s < c ? -2 : 2), -1.4, 1.2); }
  } else {
    // broad dark steps rising to the lifts, lounge seating and a lit name
    for (let i = 0; i < 4; i++) { S('granite', i % 2 ? '#4a4e54' : '#5a5e64', 0.5); g.box(f, s0 + 0.5, 0, b, s1 - 0.5, 0.6 - i * 0.15, b + 1.6 + i * 0.45, SLAB, 0.9); }
    g.light(R.light, 1.2, true); g.rect(f, s0 + 0.5, 0.5, s1 - 0.5, 0.56, b + 1.62);
    for (let s = c - 4.5; s <= c + 4.6; s += 3) if (s > s0 + 1 && s < s1 - 1) { S('paint', '#9aa2aa', 0.6); g.rect(f, s - 0.7, 0.6, s + 0.7, 3.2, b + 0.1); }
    if (seen.sign && H > 5) { const y = Math.min(H - 1.4, 4.6), hw = Math.min(5, W / 2 - 0.5); S('granite', '#262a30', 0.4); g.box(f, c - hw, y - 0.3, b, c + hw, y + 1.1, b + 0.12, SHELL, 0.9); sign(R, seen.sign, c, y, 0.8, b + 0.15, hw * 2 - 0.6); }
    for (let s = s0 + 3; s < s1 - 2.5; s += 6) {
      if (Math.abs(s - door) < 3.5) continue;
      sofa(R, s, -3, 1.2, r.pick(['#3e4c5c', '#6a5a4a', '#4c5a50'])); table(R, s, -1.8, 0.7, 0.35, 0.42, '#6a5040');
      chair(R, s + 1.9, -1.9, '#8a8478', 1);
      R.pools.push([s, -2.2, 2.5, 0.4]);
      if (H > 5.5) for (const o of [-0.6, 0, 0.6]) globe(R, s + o, 3 + Math.abs(o), -2.2, 0.2);
    }
    kiosk(R, door + 3, -1.6); kiosk(R, door - 3, -1.6, '#c8e0f0');
    plant(R, s0 + 1, -1.2, 1.2); plant(R, s1 - 1, -1.2, 1.2);
  }
  R.pools.push([c, dz, 4, 0.5]);
  if (R.t.high && D >= 5) {
    // high quality: floor inlays, a suspended ring of light, panelled returns and more planting
    S('granite', shadeHex(floor, 0.55), 0.4);
    for (let d = -1.5; d > b + 0.5; d -= 2) g.box(f, s0, 0, d, s1, 0.03, d + 0.12, F_TOP, 1);
    S('granite', shadeHex(wall, 0.85), 0.5);
    for (let d = -1; d > b + 1.5; d -= 2) { g.box(f, s0, 0, d - 1.9, s0 + 0.1, H, d, SHELL | F_BACK, 0.9); g.box(f, s1 - 0.1, 0, d - 1.9, s1, H, d, SHELL | F_BACK, 0.9); }
    for (const x of [c - 9, c + 9]) {
      if (x < s0 + 3 || x > s1 - 3) continue;
      const q = R.P(x, Math.min(H - 1.2, 4), -D * 0.4);
      g.light(R.light, 1.8, true); g.cyl(q[0], q[1], q[2], 1.8, 0.08, 20, 1.8, false); g.cyl(q[0], q[1] - 0.5, q[2], 1.1, 0.08, 16, 1.1, false);
      plant(R, x, -D * 0.4, 1.5);
    }
    kiosk(R, c + 3.6, dz + 0.5);
    // lit reveals between the slabs and a band of ceiling slots
    g.light(R.light, 1.1, true);
    for (let s = s0 + 3.6; s < s1 - 2; s += 5.4) if (Math.abs(s - c) > 7) g.rect(f, s - 0.04, 0.3, s + 0.04, H - 0.3, b + 0.08);
    for (let s = s0 + 1; s < s1 - 1; s += 1.8) g.box(f, s - 0.04, H - 0.05, -D * 0.28, s + 0.04, H - 0.03, -0.8, F_BOTTOM, 1);
    for (let s = s0 + 6; s < s1 - 5; s += 5) if (Math.abs(s - c) > 12) { chair(R, s, -2.2, '#6a6458', 1); chair(R, s + 1.6, -2.2, '#6a6458', 1); table(R, s + 0.8, -2.2, 0.35, 0.3, 0.5); }
  }
}

/** An office hall after a surveyed address: ceiling strips, lifts, gates, a desk and seating. */
function officeHall(t: T, G: Ground, f: Frame, s0: number, s1: number, H: number, D: number, door: number, i: number) {
  const h = G.hall!, [floor, wall, feat] = h.pal, g = t.g, r = new Rng(t.seed + 1300 + i * 17);
  const R = new Room(t, f, s0, s1, H, D, G.warm ?? 0.5, G.gain ?? 1), { S, b, W, light } = R;
  R.pitch = 2.4; R.cell = t.high ? 1 : 1.8;
  R.shell(floor, wall, h.ceil ?? wall, 'granite');
  const main = i < 0, c = clamp(door, s0 + Math.min(3, W / 2), s1 - Math.min(3, W / 2)), top = Math.min(H, 9);
  // back wall
  if (h.timber) {
    S('paint', '#3a2c22', 0.3); g.rect(f, s0, 0, s1, H, b + 0.03);
    S('timber', feat, 0.65);
    for (let s = s0 + 0.1; s < s1 - 0.2; s += t.high ? 0.36 : 0.55) R.upright(s, s + 0.3, 0, H, b + 0.03, b + 0.35, 2);
  } else {
    S('paint', '#2a2e32', 0.3); g.rect(f, s0, 0, s1, H, b + 0.02);
    const n = Math.max(1, Math.round(W / 1.8)), w = W / n;
    for (let k = 0; k < n; k++) {
      const s = s0 + k * w, core = Math.abs(s + w / 2 - c) < Math.min(5, W * 0.3);
      S('granite', shadeHex(core ? feat : wall, r.range(0.93, 1.05)), 0.55); R.wall(s + 0.03, 0, s + w - 0.03, H, b + 0.06, 2.4);
    }
  }
  // lift doors
  const nl = clamp(Math.floor(W / 5), 1, 3);
  for (let k = 0; k < nl; k++) {
    const s = clamp(c + (k - (nl - 1) / 2) * 2.8, s0 + 1, s1 - 1);
    S('paint', '#24282c', 0.35); g.rect(f, s - 0.85, 0, s + 0.85, 2.8, b + 0.38);
    S('paint', '#b0b6bc', 0.6); g.rect(f, s - 0.7, 0, s + 0.7, 2.65, b + 0.39);
    g.surf('paint', '#24282c'); g.rect(f, s - 0.02, 0, s + 0.02, 2.65, b + 0.4);
  }
  // returns seen at a slant from the street
  for (const [x, o] of [[s0, 1], [s1, -1]]) {
    const lo = Math.min(x, x + o * 0.1), hi = Math.max(x, x + o * 0.1);
    S('granite', '#3a3c40', 0.35); g.box(f, lo, 0, b, hi, 0.9, -0.2, SHELL | F_BACK, 0.9);
    for (let d = -0.6; d > b + 1.2; d -= 2.2) { S(h.timber ? 'timber' : 'granite', feat, 0.5); g.box(f, lo, 0.9, d - 1.1, hi, top - 0.3, d, SHELL | F_BACK, 0.9); }
    g.light(light, 1.3, true); g.box(f, Math.min(x, x + o * 0.14), top - 0.3, b + 0.3, Math.max(x, x + o * 0.14), top - 0.2, -0.3, SHELL | F_BOTTOM, 1);
  }
  // ceiling strips, hung low enough in tall halls to read from the street
  const y = Math.min(H - 0.05, 5.2);
  if (y < H - 1) { S('paint', shadeHex(h.ceil ?? wall, 0.8), 0.5); g.box(f, s0 + 0.6, y, b + 0.8, s1 - 0.6, y + 0.12, -0.6, F_ALL, 1); }
  g.light(light, 2.2, true);
  if (h.across) for (let d = -1.1; d > b + 1; d -= 1.6) g.box(f, s0 + 0.9, y - 0.06, d - 0.09, s1 - 0.9, y, d + 0.09, F_BOTTOM | F_FRONT, 1);
  else for (let s = s0 + 1.1; s < s1 - 0.9; s += 1.5) g.box(f, s - 0.09, y - 0.06, b + 1, s + 0.09, y, -0.8, SHELL | F_BOTTOM, 1);
  g.light(light, 1.4, true); g.rect(f, s0 + 0.3, H - 0.25, s1 - 0.3, H - 0.12, b + 0.42);
  if (main && G.name && H > 4.4 && !G.pier) { const hw = Math.min(3.6, W / 2 - 0.6); S('granite', '#262a30', 0.4); g.rect(f, c - hw, 3.15, c + hw, 4.05, b + 0.44); sign(R, G.name, c, 3.3, 0.6, b + 0.47, hw * 2 - 0.4); }
  // furniture
  const dz = b + Math.min(3.4, D * 0.5), near = -Math.min(2.2, D * 0.32), seat = h.seat ?? '#4a5058';
  if (main && W > 8) {
    const dw = Math.min(1.8, W * 0.15), dc = clamp(c + 4.2, s0 + dw + 0.5, s1 - dw - 0.5);
    desk(R, dc, dw, dz, h.timber ? '#5a4030' : '#2e3238', '#dcdcdc');
    const n = Math.min(4, Math.floor((dc - dw - 0.8 - (s0 + 1)) / 1.05));
    if (n > 0 && D >= 4.5) gates(R, Math.max(s0 + 1, dc - dw - 1.2 - n * 1.05), n, dz, '#8a8e94');
    if (door - 3 > s0 + 0.8) kiosk(R, door - 3, -1.3);
  }
  for (let s = s0 + 2.2; s < s1 - 2; s += 5.5) {
    if (main && (Math.abs(s - door) < 4.5 || Math.abs(s - (c + 4.2)) < 3)) continue;
    sofa(R, s, near - 0.6, 1.1, seat); table(R, s, near + 0.5, 0.6, 0.3, 0.42, h.timber ? '#5a4030' : '#3a3e44');
    if (s + 2 < s1 - 0.5) chair(R, s + 1.8, near + 0.4, shadeHex(seat, 1.4), 1);
    R.pools.push([s, near, 2.6, 0.4]);
  }
  if (!main && W > 9) { const q = at(f, s0 + W * 0.62, 0, b * 0.6); S('stone', wall, 0.55); g.cyl(q[0], f.y, q[2], 0.4, H, 10, 0.4, false); }
  plant(R, s1 - 0.9, b + 1.1, 1.2);
  R.pools.push([c, dz, 4, 0.5]);
  R.bake();
}

/** Furnished lobby from s0 to s1 behind the plane d = 0, centred on the door at `door`. */
export function lobbyRoom(t: T, f: Frame, s0: number, s1: number, H: number, D: number, door: number) {
  const G = t.sv?.ground; if (G?.hall) return officeHall(t, G, f, s0, s1, H, D, door, -1);
  const g = t.g, r = new Rng(t.seed + 911), seen = SEEN[t.ctx.b.id], [floor, wall, feat, fm] = seen?.pal ?? PALETTES[r.int(0, PALETTES.length - 1)];
  const R = new Room(t, f, s0, s1, H, D, G?.warm ?? seen?.warm ?? lobbyWarm(t.seed), G?.gain ?? (seen ? seen.gain ?? 1 : COMMON), seen || G ? 1 : DAY), { S, b, W, light } = R;
  if (seen?.own && W > 10 && (D >= 5 || seen.own === 'marble')) { if (seen.own === 'oak') oakHall(R, door, r); else stoneHall(R, seen, door, r); R.bake(); return; }
  const fit = seen?.fit ?? (t.seed >>> 15) % 4, side = seen?.side ?? (t.seed >>> 19) % 5;
  R.shell(floor, wall, wall);
  // floor inlay
  S('granite', shadeHex(floor, 0.6), 0.45);
  for (let d = -2; d > b + 0.5; d -= 3) g.box(f, s0, 0, d, s1, 0.03, d + 0.25, F_TOP, 1);
  ceiling(R, seen?.ceil ?? (fit % 2 ? null : '#8a6a4c'));

  // feature wall with lift doors
  const fw = Math.min(W - 1, 14), c = clamp(door, s0 + fw / 2 + 0.5, s1 - fw / 2 - 0.5), fh = H - 0.4;
  if (c - fw / 2 - s0 > 2) tallWall(R, s0, c - fw / 2, side, wall, feat, fm, r);
  if (s1 - c - fw / 2 > 2) tallWall(R, c + fw / 2, s1, side, wall, feat, fm, r);
  S(fm, feat, 0.5); R.wall(c - fw / 2, 0, c + fw / 2, fh, b + 0.2); g.box(f, c - fw / 2, 0, b, c + fw / 2, fh, b + 0.2, F_LEFT | F_RIGHT | F_TOP, 0.8);
  if (fit === 1) greenWall(g, f, c - fw / 2, c + fw / 2, 3, fh - 0.2, b + 0.21, new Rng(t.seed + 3), 1);
  else if (fit === 2) { S('paint', '#2e3236', 0.35); for (let h = 3.2; h < fh - 0.5; h += 0.8) g.box(f, c - fw / 2, h, b + 0.2, c + fw / 2, h + 0.12, b + 0.4, SLAB, 0.8); }
  else if (fit === 3) { for (let s = c - fw / 2 + 0.5, i = 0; s < c + fw / 2 - 1.5; s += 2.2, i++) { S('stone', i % 2 ? shadeHex(feat, 1.2) : shadeHex(feat, 0.8), 0.5); R.upright(s, s + 1.6, 3.1, fh - 0.4, b + 0.2, b + 0.35 + (i % 2) * 0.15, 2); } }
  else if (fm === 'timber') { S('timber', shadeHex(feat, 1.2), 0.55); for (let s = c - fw / 2 + 0.2; s < c + fw / 2 - 0.2; s += 0.7) R.upright(s, s + 0.2, 0, fh, b + 0.2, b + 0.45, 2); }
  g.light(light, 1.2, true); g.rect(f, c - fw / 2, fh - 0.12, c + fw / 2, fh, b + 0.52);
  const nl = Math.max(1, Math.floor(fw / 3.4));
  for (let i = 0; i < nl; i++) {
    const s = c - fw / 2 + ((i + 0.5) * fw) / nl;
    S('paint', '#2a2a2c', 0.35); g.box(f, s - 0.9, 0, b + 0.2, s + 0.9, 2.85, b + 0.5, SHELL, 0.8);
    S('paint', '#a4a6a6', 0.5); g.rect(f, s - 0.72, 0, s + 0.72, 2.65, b + 0.51);
    g.surf('paint', '#2a2a2a'); g.rect(f, s - 0.02, 0, s + 0.02, 2.65, b + 0.52);
  }
  if (seen?.sign && fh > 4.2) sign(R, seen.sign, c, Math.min(fh - 0.9, 3.6), 0.6, b + 0.5, fw - 1);
  else if (fh > 4.5 && fit === 0 && !seen) { S('paint', mixHex(t.p.accent, '#d8d0c0', 0.4), 0.6); g.box(f, c - fw * 0.25, 3.4, b + 0.45, c + fw * 0.25, Math.min(fh - 0.5, 5.6), b + 0.55, ALL5, 0.8); }

  // mezzanine in tall lobbies
  if (H > 8 && D >= 7 && !seen) {
    const m = 4.4, md = b + D * 0.35;
    S('plaster', wall, 0.6); g.box(f, s0, m, b, s1, m + 0.5, md, SLAB, 0.8);
    S('paint', '#8a8c8e', 0.4); g.box(f, s0, m + 1.5, md - 0.1, s1, m + 1.56, md, SLAB);
    for (let s = s0 + 1; s < s1 - 0.5; s += 2) g.box(f, s - 0.03, m + 0.5, md - 0.08, s + 0.03, m + 1.5, md - 0.02, F_FRONT);
  }
  const dz = b + Math.min(3.4, D * 0.45), dw = Math.min(2.2, W * 0.2), dc = W > 14 ? clamp(c + 4, s0 + 3, s1 - 3) : c;
  desk(R, dc, dw, dz, fit % 2 ? '#34363a' : feat, shadeHex(wall, 1.05), fit % 2 ? 'granite' : fm);
  if (W > 12 && D >= 6) { const x = Math.max(s0 + 0.8, c - 5.5), n = Math.min(4, Math.floor((dc - dw - 0.6 - x) / 1.05)); if (n > 0) gates(R, x, n, dz, fit % 2 ? '#8a8c8e' : '#2a2c2e'); }
  if (H > 5) for (let i = 0; i < 6; i++) globe(R, dc + (i - 2.5) * 0.8, Math.min(H - 1.5, 3.4) + r.range(0, 1.4), dz - 0.3 + (i % 2) * 0.5);
  // columns and seating along the sides
  for (let s = s0 + 4; s < s1 - 3; s += 9) {
    if (Math.abs(s - door) < 4.5 || Math.abs(s - dc) < dw + 2) continue;
    const q = at(f, s, 0, -D * 0.5);
    S('stone', wall, 0.55); g.cyl(q[0], f.y, q[2], 0.4, H * 0.5, 10, 0.4, false); g.cyl(q[0], f.y + H * 0.5, q[2], 0.4, H * 0.5, 10, 0.4, false);
    const z = -Math.min(2.8, D * 0.35), x = s + 2.6;
    if (x < s1 - 2 && Math.abs(x - door) > 4) { sofa(R, x, z, 1.1, r.pick(['#5a5650', '#6e5a48', '#4a545c', '#8a8070'])); table(R, x, z + 1.1, 0.6, 0.3); R.pools.push([x, z, 2.5, 0.4]); }
  }
  if (t.high) {
    // panelled side walls, a directory and a second row of pendants
    S('stone', shadeHex(wall, 0.9), 0.5);
    for (let d = -1.5; d > b + 1; d -= 2.5) { g.box(f, s0, 0.2, d - 1, s0 + 0.12, H - 0.6, d + 1, SHELL | F_BACK, 0.8); g.box(f, s1 - 0.12, 0.2, d - 1, s1, H - 0.6, d + 1, SHELL | F_BACK, 0.8); }
    if (H > 5) for (let s = s0 + 2; s < s1 - 1; s += 3) globe(R, s, Math.min(H - 1.2, 3.6), -D * 0.3, 0.2);
    if (door + 4.5 < s1 - 1) kiosk(R, door + 4.5, -2);
  }
  for (const s of fit % 2 ? [door - 3.6, door + 3.6] : [s0 + 1, s1 - 1]) if (s > s0 + 0.8 && s < s1 - 0.8) plant(R, s, -1.2);
  R.bake();
}

const SHOPS = ['CAFE', 'BAKERY', 'GALLERY', 'BOOKS'];

/** A shallow lit shop window where no room fits behind the wall. */
export function shopWindow(t: T, f: Frame, s0: number, s1: number, H: number, d: number) {
  const g = t.g, n = Math.max(1, Math.round((s1 - s0) / 2.4)), w = (s1 - s0) / n, r = new Rng(t.seed + Math.round(f.x + s0 * 7)), z = d - 0.9, P = (s: number, h: number, q: number) => at(f, s, h, q);
  const lit = (c: Hex, k: number) => g.surf({ mat: 'paint', color: c, glow: k, indoor: true, scan: 'none' });
  lit('#6a5440', 1.2); g.quad(P(s0, 0.03, d), P(s1, 0.03, d), P(s1, 0.03, z), P(s0, 0.03, z));
  lit('#8a7058', 1.4); g.quad(P(s0, H, z), P(s1, H, z), P(s1, H, d), P(s0, H, d));
  g.quad(P(s0, 0, d), P(s0, 0, z), P(s0, H, z), P(s0, H, d)); g.quad(P(s1, 0, z), P(s1, 0, d), P(s1, H, d), P(s1, H, z));
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, v = g.vertexCount;
    g.light(i % 3 === 1 ? '#d8a068' : '#f0c088', r.range(0.4, 0.65), true); g.rect(f, a, 0, a + w, H, z);
    const C = g.raw().tint; for (const q of [v, v + 1]) for (let k = 0; k < 3; k++) C[q * 4 + k] *= 0.6;
    lit('#4a3426', 1); g.box(f, a, 0, z, a + 0.14, H, z + 0.2, SHELL, 1);
    if (w < 1.5) continue;
    lit('#6a4c36', 1.2); g.box(f, a + 0.5, 0, z, a + w - 0.4, r.range(0.8, 1.1), z + 0.5, ALL5, 1);
    if (r.chance(0.3)) { lit('#3a2c24', 1); g.rect(f, a + 0.6, 1.5, a + w - 0.5, 2.9, z + 0.03); continue; }
    for (const h of [1.7, 2.3]) { lit('#4a3628', 1); g.box(f, a + 0.4, h, z, a + w - 0.3, h + 0.06, z + 0.25, SLAB, 1); for (let x = a + 0.5; x < a + w - 0.6; x += r.range(0.3, 0.6)) { lit(r.pick(['#8a5a40', '#5a6a58', '#a07a50']), 1.4); g.rect(f, x, h + 0.06, x + 0.18, h + r.range(0.22, 0.4), z + 0.15); } }
  }
}

/**
 * A full-height room beside the main lobby, furnished as a lounge, a cafe, a gallery or a showroom,
 * so tall glazing reads as one double-height space.
 */
export function lobbyWing(t: T, f: Frame, s0: number, s1: number, H: number, D: number, i: number) {
  const G = t.sv?.ground; if (G?.hall) return officeHall(t, G, f, s0, s1, H, D, (s0 + s1) / 2, i);
  const g = t.g, r = new Rng(t.seed + 500 + i * 31), seen = SEEN[t.ctx.b.id], shop = !!t.ch?.shopfront;
  const kind = shop ? [1, 3, 1, 0][i % 4] : seen ? (seen.wing ?? 2) : G ? 0 : (t.seed + i) % 4;
  const [floor, wall, feat, fm] = shop ? (['#a08868', '#d8c4a4', '#a87a50', 'timber', '#ffd8a8'] as Pal) : seen?.pal ?? PALETTES[(t.seed + (G ? 0 : i * 2)) % PALETTES.length];
  const R = new Room(t, f, s0, s1, H, D, shop ? 0.85 : clamp((G?.warm ?? seen?.warm ?? lobbyWarm(t.seed)) + (i % 2 ? 0.1 : -0.1), 0, 1), shop ? 2.6 : G?.gain ?? (seen ? seen.gain ?? 1 : COMMON), seen || G ? 1 : DAY), { S, b, W, light } = R;
  R.shell(floor, wall, shadeHex(seen?.ceil ?? wall, 0.85));
  // side walls carry the same treatment, since passers-by see them at a slant
  if (!shop) for (const [x, o] of [[s0, 1], [s1, -1]]) {
    const lo = Math.min(x, x + o * 0.12), hi = Math.max(x, x + o * 0.12);
    S('granite', '#3c3a38', 0.35); g.box(f, lo, 0, b, hi, 1, -0.3, SHELL | F_BACK, 0.9);
    S(fm, feat, 0.45); for (let d = -0.8; d > b + 0.8; d -= 1.6) g.box(f, lo, 1, d - 0.7, hi, H - 0.4, d, SHELL | F_BACK, 0.9);
  }
  ceiling(R, shop ? null : seen?.own ? (seen.own === 'oak' ? seen.ceil! : null) : seen?.ceil ?? (kind % 2 ? null : '#8a6a4c'));
  if (shop) {
    // warm backlit bays between timber mullions
    const n = Math.max(2, Math.round(W / 2.4)), w = W / n;
    for (let k = 0; k < n; k++) R.backlit(s0 + k * w + 0.08, 0.3, s0 + (k + 1) * w - 0.08, H - 0.2, b + 0.1, k % 3 === 1 ? '#d8a068' : '#f0c088', 0.5 + 0.12 * ((k + i) % 3));
    g.light('#f0c088', 0.45, true);
    g.quad(R.P(s0 + 0.05, 0.4, -0.6), R.P(s0 + 0.05, 0.4, b + 0.2), R.P(s0 + 0.05, H - 0.3, b + 0.2), R.P(s0 + 0.05, H - 0.3, -0.6));
    g.quad(R.P(s1 - 0.05, 0.4, b + 0.2), R.P(s1 - 0.05, 0.4, -0.6), R.P(s1 - 0.05, H - 0.3, -0.6), R.P(s1 - 0.05, H - 0.3, b + 0.2));
  } else tallWall(R, s0 + 0.3, s1 - 0.3, seen?.side ?? (kind + (t.seed >>> 7)) % 5, wall, feat, fm, r);
  const mid = (s0 + s1) / 2, near = -Math.min(2.4, D * 0.4), far = b + Math.min(2, D * 0.3);
  R.pools.push([mid, near, Math.max(3, W * 0.35), 0.5]);
  if (kind === 0) {
    // lounge groups on rugs
    for (let s = s0 + 2.6; s < s1 - 2.2; s += 5) {
      S('fabric', '#6a6258', 0.4); g.box(f, s - 1.8, 0, near - 1.6, s + 1.8, 0.04, near + 1.2, F_TOP, 1);
      const c = r.pick(['#5a5650', '#8a6a50', '#4a545c', '#b0a088']);
      sofa(R, s, near - 1.1, 1.2, c);
      for (const o of [-1.2, 1.2]) chair(R, s + o, near + 0.5, c, 1);
      table(R, s, near - 0.1, 0.5, 0.3);
    }
  } else if (kind === 1) {
    // cafe counter, shelves and tables
    S('timber', '#6a4c36', 0.45); g.box(f, mid - W * 0.3, 0, far - 0.7, mid + W * 0.3, 1.05, far, BOX, 0.9);
    S('stone', '#c8c4bc', 0.55); g.box(f, mid - W * 0.3 - 0.05, 1.05, far - 0.75, mid + W * 0.3 + 0.05, 1.12, far + 0.05, BOX, 1);
    if (shop) R.backlit(mid - W * 0.28, 1.6, mid + W * 0.28, 3.2, b + 0.3, '#c88a50', 0.6); else { S('paint', '#2a2624', 0.3); g.rect(f, mid - W * 0.28, 1.6, mid + W * 0.28, 3.2, b + 0.3); }
    g.light(light, 0.8, true); for (const h of [1.9, 2.5]) g.rect(f, mid - W * 0.26, h, mid + W * 0.26, h + 0.08, b + 0.32);
    for (let s = mid - W * 0.24; s < mid + W * 0.24; s += t.high ? 0.3 : 0.6) for (const h of [2, 2.6]) { S('paint', r.pick(['#c8b8a0', '#8a5a40', '#5a6a58', '#d8d8d0']), 0.5); g.rect(f, s, h, s + 0.16, h + r.range(0.2, 0.35), b + 0.33); }
    for (let s = s0 + 1.8; s < s1 - 1.5; s += 3) {
      const z = near + r.range(-0.3, 0.3), q = at(f, s, 0, z);
      S('stone', '#c8c4bc', 0.5); g.cyl(q[0], f.y + 0.72, q[2], 0.45, 0.05, 8); S('paint', '#2a2a2a', 0.3); g.cyl(q[0], f.y, q[2], 0.05, 0.72, 4, 0.05, false);
      for (const o of [-0.8, 0.8]) chair(R, s + o, z, '#7a5a40');
    }
  } else if (kind === 2) {
    // gallery with framed works and plinths
    for (let s = s0 + 2; s < s1 - 1.5; s += 3.5) {
      S('paint', '#2e2c2a', 0.35); g.box(f, s - 1, 1.1, b + 0.25, s + 1, 3.1, b + 0.32, SHELL, 0.9);
      S('paint', r.pick(['#7a5a48', '#4a5a68', '#8a7a58', '#5a6a58', '#6a4a50']), 0.6); g.rect(f, s - 0.9, 1.2, s + 0.9, 3, b + 0.33);
      S('plaster', '#d0ccc4', 0.55); g.box(f, s - 0.3, 0, near - 0.3, s + 0.3, 1, near + 0.3, BOX, 0.9);
      S('paint', '#8a7a60', 0.45); const q = at(f, s, 1.3, near); g.blob(q[0], q[1], q[2], 0.22, 0.35, 0.22, 6, 0.3, i);
    }
  } else {
    // showroom shelving and display tables
    for (let s = s0 + 1; s < s1 - 3; s += 3.4) {
      S('timber', '#5a4434', 0.4); g.box(f, s, 0, b + 0.25, s + 2.6, 2.8, b + 0.7, SHELL, 0.8);
      for (let h = 0.5; h < 2.6; h += 0.7) for (let k = 0; k < 3; k++) { S('fabric', r.pick(['#b8b0a0', '#6a7480', '#8a5a48', '#4a4c50']), 0.5); g.rect(f, s + 0.15 + k * 0.8, h, s + 0.85 + k * 0.8, h + r.range(0.3, 0.5), b + 0.71); }
      table(R, s + 1.3, near, 0.9, 0.5, 0.85, '#8a7058');
    }
  }
  if (shop) { g.light('#ffd8a0', 1.6, true); for (let s = s0 + 1; s < s1 - 0.8; s += 2) g.box(f, s - 0.4, H - 0.05, b + 0.8, s + 0.4, H - 0.03, -0.8, F_BOTTOM, 1); }
  if (seen?.own === 'steps' || seen?.sign) { if (H > 5) { S('paint', '#262a30', 0.4); g.box(f, mid - 2, 3.6, b + 0.25, mid + 2, 4.7, b + 0.38, SHELL, 0.9); sign(R, SHOPS[kind], mid, 3.8, 0.7, b + 0.4, 3.6); } kiosk(R, s0 + 1, -1.2); }
  // a column and a planted trough give the room depth
  if (W > 9 && !shop) { const q = at(f, s0 + W * 0.3, 0, b * 0.55); S('stone', shadeHex(wall, 0.9), 0.5); g.cyl(q[0], f.y, q[2], 0.35, H, 8, 0.35, false); }
  if (kind !== 3 && W > 6) {
    S('granite', '#44423e', 0.35); g.box(f, s1 - 3.4, 0, -1.1, s1 - 0.6, 0.6, -0.5, BOX | F_BACK, 0.9);
    bed(g, f, s1 - 3.3, s1 - 0.7, 0.6, -0.8, r, 0.4, 4);
  }
  if (t.high && !shop) {
    g.light(light, 1.1, true); for (let s = s0 + 1.8; s < s1 - 1; s += 3.6) g.rect(f, s - 0.04, 3.4, s + 0.04, H - 0.4, b + 0.3);
    S('granite', shadeHex(floor, 0.55), 0.4); for (let d = -1.5; d > b + 0.5; d -= 2) g.box(f, s0, 0, d, s1, 0.03, d + 0.12, F_TOP, 1);
  }
  if (H > 6) for (let s = s0 + 2; s < s1 - 1.5; s += t.high ? 3 : 4.5) for (let k = 0; k < 2; k++) globe(R, s + k * 0.7, r.range(3, H - 1.8), b * (0.35 + k * 0.25), 0.2);
  R.bake();
}

/** Fittings shared with the tenant units beside the lobby. */
export const FIT = { chair, table, sofa, desk, kiosk, BOX };
