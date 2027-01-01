/** Open paving and seats measured from the drawn city by tools/characters/it/pedfit2/seats.py, ../pedfit3/grounds.py and ../footing/relief.py. Node-safe. */
import { Relief, type ReliefManifest } from './relief';

export interface GroundsManifest {
  cell: number; step: number;
  areas: { id: string; x: number; z: number; w: number; d: number; base: number; at: number }[];
  /** x, y of the feet, z, heading, seat height, reach of the feet. */
  seats: number[];
  footing?: ReliefManifest;
}

export class Grounds {
  readonly seats: number[];
  readonly relief: Relief;
  constructor(readonly m: GroundsManifest, private q: Uint8Array) { this.seats = m.seats; this.relief = m.footing ? Relief.read(m.footing, q) : new Relief({ cell: 0.2, tile: 1, datum: 0, at: 0, count: 0, areas: [] }, new Int32Array(0), new Uint16Array(0), q); }

  static async load(m: GroundsManifest, bin: ArrayBuffer) {
    const raw = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const last = m.areas[m.areas.length - 1];
    if (last && raw.length < last.at + last.w * last.d) throw new Error('grounds.bin does not match its manifest');
    return new Grounds(m, raw);
  }

  /** Whether this spot lies in a measured area. */
  covers(x: number, z: number) { return !!this.area(x, z); }
  /** Name of the measured area here. */
  idAt(x: number, z: number) { return this.area(x, z)?.id; }
  private area(x: number, z: number) {
    const c = this.m.cell;
    for (const a of this.m.areas) if (x >= a.x && z >= a.z && x < a.x + a.w * c && z < a.z + a.d * c) return a;
    return undefined;
  }
  /** Height of open paving here, or NaN. */
  at(x: number, z: number) {
    const a = this.area(x, z); if (!a) return NaN;
    const c = this.m.cell, i = Math.min(a.w - 1, Math.floor((x - a.x) / c)), j = Math.min(a.d - 1, Math.floor((z - a.z) / c));
    const v = this.q[a.at + j * a.w + i]!;
    return v ? a.base + v * this.m.step : NaN;
  }
  /** Whether someone can stand here at about height y. */
  open(x: number, y: number, z: number) { return Math.abs(this.at(x, z) - y) < 0.15; }
}
