/** Market streets laid out by tools/characters/it/market/layout.py. Node-safe. */

export const PACK = 'characters/market.pack.bin';

export type Role = 'browse' | 'touch' | 'show' | 'confer' | 'vendor' | 'sell' | 'tidy' | 'cook' | 'serve' | 'order' | 'queue' | 'wait' | 'chat' | 'carry' | 'sit' | 'pair';

export interface AreaData {
  id: string; food: boolean;
  /** Start of the strip, its direction and half width. */
  x: number; z: number; ux: number; uz: number; half: number;
  w: number; d: number; base: number; at: number;
  /** Per group: rank, then x, y, z, heading and role per member. */
  groups: number[][];
  /** x0, z0, x1, z1 and 1 along a covered walkway. */
  lanes: number[][];
}
export interface Manifest { v: number; cell: number; step: number; roles: Role[]; areas: AreaData[] }

export interface Spot { x: number; y: number; z: number; yaw: number; role: Role; roofed: boolean;
  /** Too near a pillar or wall to stretch out an arm. */
  tight?: boolean }
export interface Group { key: number; area: Area; x: number; y: number; z: number; rank: number; spots: Spot[] }
export interface Lane { key: number; area: Area; ax: number; az: number; dx: number; dz: number; len: number; covered: boolean }

export class Area {
  readonly groups: Group[]; readonly lanes: Lane[];
  constructor(readonly m: AreaData, private c: number, private step: number, private q: Uint8Array, roles: Role[], n: number) {
    this.groups = m.groups.map((g, i) => {
      const spots: Spot[] = [];
      for (let o = 1; o < g.length; o += 5) {
        const r = g[o + 4]!;
        spots.push({ x: g[o]!, y: g[o + 1]!, z: g[o + 2]!, yaw: g[o + 3]!, role: roles[r & 31]!, roofed: (r & 32) !== 0, tight: (r & 64) !== 0 });
      }
      return { key: (Math.imul(n * 1000 + i + 1, 2654435761) ^ 0x3a7) | 0, area: this, x: spots[0]!.x, y: spots[0]!.y, z: spots[0]!.z, rank: g[0]!, spots };
    });
    this.lanes = m.lanes.map(([ax, az, bx, bz, cov], i) => {
      const len = Math.hypot(bx! - ax!, bz! - az!);
      return { key: (Math.imul(n * 1000 + i + 1, 40503) ^ 0x51c3) | 0, area: this, ax: ax!, az: az!, dx: (bx! - ax!) / len, dz: (bz! - az!) / len, len, covered: cov === 1 };
    });
  }
  /** Distance from (x, z) to the strip. */
  away(x: number, z: number) {
    const m = this.m, s = (x - m.x) * m.ux + (z - m.z) * m.uz, l = -(x - m.x) * m.uz + (z - m.z) * m.ux;
    return Math.hypot(Math.max(0, -s, s - m.w * this.c), Math.max(0, Math.abs(l) - m.half));
  }
  /** Height of open ground here, or NaN. */
  at(x: number, z: number) {
    const m = this.m, i = Math.floor(((x - m.x) * m.ux + (z - m.z) * m.uz) / this.c), j = Math.floor((-(x - m.x) * m.uz + (z - m.z) * m.ux + m.half) / this.c);
    if (i < 0 || j < 0 || i >= m.w || j >= m.d) return NaN;
    const v = this.q[m.at + j * m.w + i]!;
    return v ? m.base + v * this.step : NaN;
  }
}

export class Market {
  readonly areas: Area[];
  constructor(m: Manifest, q: Uint8Array) { this.areas = m.areas.map((a, i) => new Area(a, m.cell, m.step, q, m.roles, i)); }
  static async load(m: Manifest, bin: ArrayBuffer) {
    const raw = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const last = m.areas[m.areas.length - 1];
    if (last && raw.length < last.at + last.w * last.d) throw new Error('market.bin does not match its manifest');
    return new Market(m, raw);
  }
  near(x: number, z: number, r: number) { return this.areas.some((a) => a.away(x, z) < r); }
  at(x: number, z: number) {
    for (const a of this.areas) { const y = a.at(x, z); if (!Number.isNaN(y)) return y; }
    return NaN;
  }
}
