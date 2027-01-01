// Modelling helpers and the baked light of one event compound.
import type { Tier } from '../../../../characters/it/racenight/benches';
import type { CrowdSpot } from '../../../crowds/api';
import type { Seating } from './seats';
import { G, M, Rng, S, STRIDE, Xf, add, cross, dot, len, lerp, mixHex, norm, rgb, scaleHex, sub, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { cell, part } from './atlas';

export type { V, Rect };
export { G, M, Rng, S, Xf, add, cell, cross, dot, len, lerp, mixHex, norm, part, rgb, scaleHex, sub };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export const COOL = 0xf4f4f0, WARM = 0xffdcb0, GALV = 0x9a9ea2, DARK = 0x2c2f33;

export interface Glow { p: V; size: number; k: number; c: V }
interface Lamp { p: V; c: V; k: number; r: number; dir?: V }

export class Yard {
  g = new G();
  shade = new G();
  rng: Rng;
  lamps: Lamp[] = [];
  glows: Glow[] = [];
  crew: CrowdSpot[] = [];
  /** Ground under the decks, kept clear of passers-by. */
  keepOut: { ring: [number, number][]; minY: number; maxY: number }[] = [];
  fans: CrowdSpot[] = [];
  seating: Seating[] = [];
  /** Every run of seats in the scattered stands, for a crowd that fills them all. */
  tiers: Tier[] = [];
  /** Spill from the circuit floodlights. */
  ambient: (p: V, n: V) => number = () => 0.3;
  /** Weathered surfaces and modelled relief; null keeps the first, plain finish. */
  finish: 'worn' | 'steel' | null = null;
  /** Share of the people a model would place. */
  density = 1;
  constructor(seed: number, readonly hi = false) { this.rng = new Rng(seed); this.g.q = hi ? 1 : 0.75; }

  lamp(p: V, k: number, r: number, hex = COOL, dir?: V) { this.lamps.push({ p, c: rgb(hex), k: k * 2.2, r: r * 1.2, dir }); }
  glare(p: V, size = 1.2, k = 0.25, hex = COOL) { this.glows.push({ p, size, k, c: rgb(hex) }); }
  person(x: number, y: number, z: number, pose: string, yaw = 0, style = 'staff', seat?: number) {
    if (this.density < 1 && this.rng.next() > this.density) return;
    const f = this.g.f, p = f.p(x, y, z);
    (style === 'staff' || style === 'hawker' ? this.crew : this.fans).push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, style, seatHeight: seat, pinned: style === 'staff' });
  }
  /** Starts a block of seating in the current frame. Returns the function that records one run of its seats. */
  tier(covered: boolean) {
    const f = this.g.f, t: Tier = { covered, benches: [] };
    this.tiers.push(t);
    return (x0: number, x1: number, y: number, z: number) => { t.benches.push({ a: f.p(x0, y, z), b: f.p(x1, y, z), h: f.heading(), seat: 0.45 }); };
  }
  /** Keep passers-by out of a rectangle of the current frame. */
  reserve(x0: number, z0: number, x1: number, z1: number, down = 6, up = 12) {
    const f = this.g.f, y = f.o[1];
    this.keepOut.push({ ring: ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const).map(([x, z]): [number, number] => { const p = f.p(x, 0, z); return [p[0], p[2]]; }), minY: y - down, maxY: y + up });
  }
  /** Soft contact shadow on the floor of the current frame. */
  blob(x: number, z: number, w: number, d: number, a = 0.5, y = 0.03) {
    const f = this.g.f, W = w / 2 + 0.4, D = d / 2 + 0.4; this.shade.ao = a;
    this.shade.quadW(f.p(x - W, y, z + D), f.p(x + W, y, z + D), f.p(x + W, y, z - D), f.p(x - W, y, z - D), 1, 1, [-1, -1, 1, -1, 1, 1, -1, 1]);
  }
  /** Draw with a fixed interior light and a reduced share of the outdoor bake. */
  inside(hex: number, k: number, fn: () => void, recv = 0.25) {
    const g = this.g, c = rgb(hex), f0 = g.fill, r0 = g.recv;
    const q = k * 2.6; g.fill = [c[0] * q, c[1] * q, c[2] * q]; g.recv = recv; fn(); g.fill = f0; g.recv = r0;
  }

  bake(gain = 1) {
    const b = this.g.b, a = b.a, C = 10, cells = new Map<number, Lamp[]>();
    const key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048;
    for (const l of this.lamps) for (let i = Math.floor((l.p[0] - l.r) / C); i <= Math.floor((l.p[0] + l.r) / C); i++) for (let j = Math.floor((l.p[2] - l.r) / C); j <= Math.floor((l.p[2] + l.r) / C); j++) {
      const k = key(i, j), c = cells.get(k); if (c) c.push(l); else cells.set(k, [l]);
    }
    const p: V = [0, 0, 0], n: V = [0, 0, 0];
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      const recv = a[i + 19]! * a[i + 11]!;
      if (recv <= 0) continue;
      p[0] = a[i]!; p[1] = a[i + 1]!; p[2] = a[i + 2]!; n[0] = a[i + 3]!; n[1] = a[i + 4]!; n[2] = a[i + 5]!;
      const e0 = this.ambient(p, n);
      let r = e0, g = e0 * 0.98, bl = e0 * 0.96;
      const list = cells.get(key(Math.floor(p[0] / C), Math.floor(p[2] / C)));
      if (list) for (const l of list) {
        const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2], d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
        if (d2 >= r2) continue;
        const d = Math.sqrt(d2) + 1e-3, q = 1 - d2 / r2;
        let e = ((l.k * q * q) / (d2 + 2)) * Math.max(0, ((dx * n[0] + dy * n[1] + dz * n[2]) / d) * 0.85 + 0.15);
        if (l.dir) e *= clamp(0.3 - ((dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / d) * 1.4, 0.05, 1);
        r += l.c[0] * e; g += l.c[1] * e; bl += l.c[2] * e;
      }
      const m = Math.max(r, g, bl), s = (m > 3.5 ? (3.5 + (m - 3.5) / (1 + (m - 3.5) / 3)) / m : 1) * recv * gain;
      a[i + 16] = a[i + 16]! + r * s; a[i + 17] = a[i + 17]! + g * s; a[i + 18] = a[i + 18]! + bl * s;
    }
  }
}

export const steel = (g: G, hex = GALV) => g.flat(hex, 0.5);
export const paint = (g: G, hex: number, rough = 0.5) => g.m(M.paint, hex, 0, rough);
export const cloth = (g: G, hex: number, em = 0) => g.m(S.cloth, hex, em);

/** World quad facing `n`. */
export function face(g: G, a: V, b: V, c: V, d: V, n: V, ao0 = 1, ao1 = 1, uv?: number[]) {
  if (dot(cross(sub(b, a), sub(d, a)), n) >= 0) g.quadW(a, b, c, d, ao0, ao1, uv);
  else g.quadW(b, a, d, c, ao0, ao1, uv && [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!]);
}
export function lface(g: G, a: V, b: V, c: V, d: V, n: V, ao0 = 1, ao1 = 1) {
  const f = g.f; face(g, f.p(...a), f.p(...b), f.p(...c), f.p(...d), f.d(...n), ao0, ao1);
}
export function ltri(g: G, a: V, b: V, c: V, n: V) { if (dot(cross(sub(b, a), sub(c, a)), n) >= 0) g.tri(a, b, c); else g.tri(a, c, b); }

/** Subdivided front panel, so baked light can vary across it. */
export function sheet(g: G, x0: number, y0: number, x1: number, y1: number, z: number, step = 1.5, ao0 = 1, ao1 = 1) {
  const nu = Math.max(1, Math.round((x1 - x0) / step)), nv = Math.max(1, Math.round((y1 - y0) / step)), r = g.rect, base = g.b.n;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, x = mix(x0, x1, u), y = mix(y0, y1, v);
    g.v(x, y, z, 0, 0, 1, r ? mix(r[0], r[2], u) : x, r ? mix(r[1], r[3], v) : y, mix(ao0, ao1, v));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; g.quadIdx(a, a + 1, a + nu + 2, a + nu + 1); }
}
/** Subdivided floor. */
export function floor(g: G, x0: number, z0: number, x1: number, z1: number, y: number, step = 2, ao = 1) {
  const nu = Math.max(1, Math.round((x1 - x0) / step)), nv = Math.max(1, Math.round((z1 - z0) / step)), base = g.b.n;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const x = mix(x0, x1, i / nu), z = mix(z1, z0, j / nv); g.v(x, y, z, 0, 1, 0, x, z, ao); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; g.quadIdx(a, a + 1, a + nu + 2, a + nu + 1); }
}

/** Extrude a side profile [x, y] (counter-clockwise) across local z. */
export function body(g: G, prof: [number, number][], z0: number, z1: number) { g.prism(prof, z0, z1, true); }

export function rail(g: G, a: V, b: V, h = 1.05, gap = 2.5) {
  const u = (p: V, k: number): V => [p[0], p[1] + k, p[2]];
  g.rod(u(a, h), u(b, h), 0.03, 4); g.rod(u(a, h * 0.5), u(b, h * 0.5), 0.02, 3);
  const n = Math.max(1, Math.round(len(sub(b, a)) / gap));
  for (let i = 0; i <= n; i++) { const p = lerp(a, b, i / n); g.rod(p, u(p, h), 0.028, 3); }
}

/** Framed board in local xy. */
export function board(g: G, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, em = 0.05, tone = 0xb4b4b4) {
  g.flat(0x26282c, 0.6).bx(x0 - 0.05, y0 - 0.05, z - 0.08, x1 + 0.05, y1 + 0.05, z, 16);
  g.img(r, em, S.atlas, tone); sheet(g, x0, y0, x1, y1, z, 2);
}

/** Work light head in the current frame, aimed along local +z and down. */
export function worklight(Y: Yard, x: number, y: number, z: number, yaw = 0, w = 0.5, glare = 0.2) {
  const g = Y.g;
  g.in(g.f.at(x, y, z, yaw).tilt(0, 0, 0, 0.5), () => {
    g.flat(0x3a3c40, 0.6).bx(-w / 2, -0.17, -0.1, w / 2, 0.17, 0.04, 0);
    g.glow(COOL, 5).panel(-w / 2 + 0.04, -0.13, w / 2 - 0.04, 0.13, 0.05);
    if (glare > 0) Y.glare(g.f.p(0, 0, 0.2), w * 2.4, glare);
  });
}
