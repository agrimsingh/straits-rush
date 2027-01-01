import { unreachable } from "./assert";

/** One attribute column of a bulk point layer. */
export type Column =
  /** NaN marks a missing value. */
  | { type: "number"; data: Float64Array }
  /** 0 or 1. */
  | { type: "bool"; data: Uint8Array }
  | { type: "dict"; index: Uint32Array; values: (string | null)[] }
  | { type: "string"; data: (string | null)[] }
  | { type: "json"; data: unknown[] };

/** Columnar storage for trees and other bulk points. A column absent in a tile was null throughout. */
export class PointColumns {
  readonly count: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly columns: ReadonlyMap<string, Column>;
  constructor(x: Float64Array, z: Float64Array, columns: ReadonlyMap<string, Column>) {
    this.x = x; this.z = z; this.columns = columns; this.count = x.length;
  }

  static fromRecords(recs: readonly ({ x: number; z: number } & Record<string, unknown>)[]): PointColumns {
    const n = recs.length, x = Float64Array.from(recs, (r) => r.x), z = Float64Array.from(recs, (r) => r.z);
    const keys = new Set<string>();
    for (const r of recs) for (const k of Object.keys(r)) if (k !== "x" && k !== "z" && k !== "form") keys.add(k);
    const cols = new Map<string, Column>();
    for (const k of keys) {
      const v = recs.map((r) => r[k] ?? null), some = v.filter((a) => a !== null);
      if (!some.length) continue;
      if (some.every((a) => typeof a === "number")) cols.set(k, { type: "number", data: Float64Array.from(v, (a) => (a === null ? NaN : (a as number))) });
      else if (some.length === n && some.every((a) => typeof a === "boolean")) cols.set(k, { type: "bool", data: Uint8Array.from(v, (a) => (a ? 1 : 0)) });
      else if (some.every((a) => typeof a === "string")) cols.set(k, { type: "string", data: v as (string | null)[] });
      else cols.set(k, { type: "json", data: v });
    }
    return new PointColumns(x, z, cols);
  }

  /** Numeric (or boolean) column as numbers; `fallback` fills gaps. */
  numbers(key: string, fallback = NaN): Float32Array {
    const out = new Float32Array(this.count).fill(fallback);
    const c = this.columns.get(key);
    if (c?.type === "number" || c?.type === "bool") for (let i = 0; i < this.count; i++) if (!Number.isNaN(c.data[i])) out[i] = c.data[i];
    return out;
  }

  value(key: string, i: number): unknown {
    const c = this.columns.get(key);
    if (!c) return null;
    switch (c.type) {
      case "number": return Number.isNaN(c.data[i]) ? null : c.data[i];
      case "bool": return c.data[i] !== 0;
      case "dict": return c.values[c.index[i]];
      case "string":
      case "json": return c.data[i];
      default: return unreachable(c, "column");
    }
  }

  get<T extends object = Record<string, unknown>>(i: number): T & { x: number; z: number } {
    const o: Record<string, unknown> = { x: this.x[i], z: this.z[i] };
    for (const k of this.columns.keys()) o[k] = this.value(k, i);
    return o as T & { x: number; z: number };
  }

  toArray<T extends object = Record<string, unknown>>(): (T & { x: number; z: number })[] {
    return Array.from({ length: this.count }, (_, i) => this.get<T>(i));
  }
}

export const EMPTY_POINTS = new PointColumns(new Float64Array(0), new Float64Array(0), new Map());
