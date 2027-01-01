/**
 * Selective uplighting at night. Inside a few lit districts some crowns and small patches of
 * planting are lit from below and the rest stay dark. The renderer shades the chosen plants itself;
 * a handful of real lights through the render team's system let the ground and karts share it.
 */
import { hash01, INFO, IS_TALL, type VegField } from './field';
import { kernel, type UplightDesc } from './bridge';

/** Waterfront promenades and Gardens by the Bay, where night photos show lit planting. [x, z, radius] */
export const UPLIT_ZONES: [number, number, number][] = [
  [260, -670, 90], [150, -420, 70], [-110, -520, 70], [250, 60, 90], [600, -140, 80], [560, -330, 80],
  [1200, 150, 230], [1420, -80, 230],
];
const PER_SPOT = 3, REAL_ZONES = 6;
/** At most one crown per cell of this size is lit. */
const GRID = 26;
/** Share of cells that light a crown. */
const SHARE = 0.7;
/** Reach of the small pool at the foot of a lit tree. */
const POOL = 3.5;

export const inUplitZone = (x: number, z: number) => UPLIT_ZONES.some(([zx, zz, r]) => (x - zx) ** 2 + (z - zz) ** 2 < r * r);

/** Chooses which plants are uplit. Stable for a given layout. */
export class UplightPicker {
  private cells = new Map<number, number>();
  private key = '';
  constructor(private field: VegField) {}

  /** The lit tree of one grid cell, or -1. */
  pick(ci: number, cj: number) {
    const f = this.field, key = `${f.layout}/${f.version}`;
    if (key !== this.key) { this.key = key; this.cells.clear(); }
    const id = (ci + 4096) * 8192 + cj + 4096;
    let best = this.cells.get(id);
    if (best !== undefined) return best;
    best = -1;
    const cx = (ci + 0.5) * GRID, cz = (cj + 0.5) * GRID;
    if (hash01(ci * 7.3, cj * 3.1) < SHARE && inUplitZone(cx, cz)) {
      const d = f.d;
      let score = -1;
      const test = (i: number) => {
        if (!d.on[i] || !IS_TALL[d.sp[i]] || Math.floor(d.x[i] / GRID) !== ci || Math.floor(d.z[i] / GRID) !== cj) return;
        const h = INFO[d.sp[i]].height * d.scale[i];
        if (h < 6) return;
        // Favour trees near the middle of the cell, so lit crowns keep apart.
        const off = Math.hypot(d.x[i] - cx, d.z[i] - cz);
        if (off > GRID / 2 - POOL) return;
        const s = h - off * 1.5;
        if (s > score) { score = s; best = i; }
      };
      f.forCells(cx - GRID / 2, cz - GRID / 2, cx + GRID / 2, cz + GRID / 2, (c) => {
        if (c.tall <= 0) return;
        for (let i = c.start; i < c.end; i++) test(i);
        if (c.extra) for (const i of c.extra) test(i);
      });
    }
    this.cells.set(id, best);
    return best;
  }

  /** 0 dark … 7 fully lit. */
  level(i: number): number {
    const d = this.field.d, x = d.x[i], z = d.z[i];
    if (!inUplitZone(x, z)) return 0;
    const ci = Math.floor(x / GRID), cj = Math.floor(z / GRID);
    if (IS_TALL[d.sp[i]]) return this.pick(ci, cj) === i ? 5 + (d.seed[i] % 3) : 0;
    const t = this.pick(ci, cj);
    if (t >= 0) {
      const q = Math.hypot(d.x[t] - x, d.z[t] - z) / POOL;
      if (q < 1) return Math.max(1, Math.round(6 * (1 - q * q)));
    }
    // A few separate patches in the beds between.
    const pi = Math.floor(x / 9), pj = Math.floor(z / 9);
    if (hash01(pi * 1.7 + 0.3, pj * 2.9) > 0.3) return 0;
    const q = Math.hypot(x - (pi + 0.5) * 9, z - (pj + 0.5) * 9) / 2.6;
    return q < 1 ? Math.round(5 * (1 - q * q)) : 0;
  }
}

export function uplights(field: VegField): UplightDesc[] {
  const out: UplightDesc[] = [], P = new UplightPicker(field), d = field.d;
  for (const [x, z, r] of UPLIT_ZONES.slice(0, REAL_ZONES)) {
    const near: number[] = [];
    for (let i = Math.floor((x - r) / GRID); i <= Math.floor((x + r) / GRID); i++) for (let j = Math.floor((z - r) / GRID); j <= Math.floor((z + r) / GRID); j++) {
      const t = P.pick(i, j);
      if (t >= 0) near.push(t);
    }
    near.sort((p, q) => Math.hypot(d.x[p] - x, d.z[p] - z) - Math.hypot(d.x[q] - x, d.z[q] - z));
    for (const t of near.slice(0, PER_SPOT)) {
      const info = INFO[d.sp[t]], h = Math.min(info.height * d.scale[t], 18), off = 2 + (info.trunk / 2) * d.scale[t];
      out.push({ position: { x: d.x[t] + off, y: d.y[t] + 0.6, z: d.z[t] }, preset: 'shop', color: 0xffe2c4, intensity: 0.8 * h * h, range: h * 1.4, direction: { x: -off / (h * 0.7), y: 1, z: 0 }, cone: 0.9, mode: 'night' });
    }
  }
  return out;
}

export function addUplights(field: VegField): () => void {
  if (!kernel?.addLights) return () => {};
  try { const l = uplights(field); return l.length ? kernel.addLights(l) : () => {}; } catch { return () => {}; }
}

/** Irradiance from an uplight at the foot of a plant. `rel` is the offset from its root. */
export const UPLIGHT_GLSL = /* glsl */ `
vec3 vegUplight(vec3 rel, vec3 N, float level, float leaf, bool tall, float centre, float seed) {
  float on = level * smoothstep(0.15, 0.6, vegNight);
  if (on <= 0.0) return vec3(0.0);
  // About 3500 K.
  const vec3 col = vec3(1.0, 0.8, 0.6);
  float h = max(rel.y, 0.0);
  if (!tall) return col * (on * 5.0 * (0.25 + 1.0 * saturate(0.5 - N.y * 0.7)) * exp(-h * 0.8));
  // One fitting beside the trunk: that side of the crown is brighter.
  vec2 side = vec2(cos(seed * 40.0), sin(seed * 40.0));
  vec3 L = normalize(vec3(side.x * 1.8, 0.3, side.y * 1.8) - rel);
  float reach = max(centre * 1.6, 8.0), u = h / reach;
  float beam = 1.0 - smoothstep(0.2, 1.0, length(rel.xz - side * 1.8) / (1.5 + h * 0.8));
  float fall = smoothstep(0.0, 1.5, h) * (1.0 - 0.8 * smoothstep(0.45, 1.05, u));
  float shape = leaf > 0.5 ? 0.12 + 1.3 * saturate(0.45 - N.y * 0.9) * (0.3 + 0.7 * saturate(dot(N, L) + 0.3)) : 0.2 * saturate(dot(N, L) + 0.1) * (1.0 - smoothstep(0.1, 0.6, u));
  return col * (on * 11.0 * beam * fall * shape);
}
`;
