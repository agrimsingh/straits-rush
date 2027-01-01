/** Compact v2 encoding of driver frames: quantised integers, deltas, and culling of inaudible karts. */
import type { V3 } from '../mix/commands';
import { kframe, type AEvent, type AFrame, type AListener, type CityFrame, type EFrame, type KFrame } from './frame';

/** Numeric fields and their quantisation (units per step). */
const NUM: [keyof KFrame, number][] = [['s', 0.1], ['h', 0.02], ['th', 0.1], ['br', 0.1], ['st', 0.25], ['off', 0.1], ['air', 0.1], ['dr', 1], ['hop', 1], ['bo', 0.1],
  ['draft', 0.1], ['grid', 1], ['wall', 1], ['spin', 1], ['slide', 0.05], ['place', 1], ['wrong', 1], ['fin', 1], ['roll', 1], ['cf', 0.1], ['top', 1], ['ai', 1]];
const MISC: (keyof KFrame)[] = ['kart', 'm', 'surf', 'fx', 'thr'];
const Q = 0.05, QV = 0.5;
const qi = (v: number, q: number) => Math.round((v || 0) / q);
const dq = (v: number, q: number) => Math.round(v * q * 1000) / 1000;
const qv = (v: V3, q: number) => [qi(v[0], q), qi(v[1], q), qi(v[2], q)];
const dv = (v: number[], i: number, q: number): V3 => [dq(v[i], q), dq(v[i + 1], q), dq(v[i + 2], q)];
const def = kframe(0) as any;

/**
 * [id, position deltas xyz, velocity deltas xyz, ...(field index, delta), {changed non-numeric fields}?]
 */
type Row = any[];
export interface Packed2 {
  /** dt in 0.1 ms units. */
  d: number;
  /** City snapshot, sent when it changes. */
  w?: CityFrame | 0;
  ph?: string;
  /** Per listener [k, px, py, pz, fx, fy, fz, vx, vy, vz, pan?], positions delta-coded. */
  L: number[][];
  K: Row[];
  /** Field size when some karts were culled. */
  n?: number;
  /** Entity rows [id, px, py, pz, vx, vy, vz, t, {item, kind, ph, own, tgt}?]. */
  E?: any[][];
  ev?: AEvent[];
  x?: [number | null, number, number, string | null];
}

export const near = (p: V3, L: AListener[], r: number) => L.some((l) => (p[0] - l.pos[0]) ** 2 + (p[1] - l.pos[1]) ** 2 + (p[2] - l.pos[2]) ** 2 < r * r);

export class Encoder {
  private ks = new Map<number, { n: number[]; m: string[] }>();
  private ls: number[][] = [];
  private es = new Map<number, string>();
  private ph = ''; private x = ''; private w = '';
  encode(f: AFrame, dt: number, ev: AEvent[]): Packed2 {
    const o: Packed2 = { d: Math.round(dt * 1e4), L: [], K: [] };
    if (f.ph !== this.ph) o.ph = this.ph = f.ph;
    f.L.forEach((l, i) => {
      const p = qv(l.pos, Q), prev = this.ls[i] ?? [0, 0, 0];
      const r = [l.k, p[0] - prev[0], p[1] - prev[1], p[2] - prev[2], ...qv(l.fwd, 0.01), ...qv(l.vel, QV)];
      if (l.pan !== undefined) r.push(qi(l.pan, 0.05));
      this.ls[i] = p; o.L.push(r);
    });
    const seen = new Set<number>();
    for (const k of f.K) {
      const mine = f.L.some((l) => l.k === k.id);
      if (!mine && !near(k.p, f.L, 180)) continue;
      seen.add(k.id);
      let s = this.ks.get(k.id);
      const fresh = !s;
      s ??= { n: [0, 0, 0, 0, 0, 0, ...NUM.map(([key, q]) => qi(key === 'place' ? k.id + 1 : def[key] ?? 0, q))], m: MISC.map((key) => JSON.stringify(def[key] ?? null)) };
      if (fresh) this.ks.set(k.id, s);
      const cur = [...qv(k.p, Q), ...qv(k.v, QV), ...NUM.map(([key, q]) => { const v = (k as any)[key] ?? 0; return key === 'bo' && v > 0 ? Math.max(1, qi(v, q)) : qi(v, q); })];
      const row: Row = [k.id];
      for (let i = 0; i < 6; i++) row.push(cur[i] - s.n[i]);
      for (let i = 6; i < cur.length; i++) if (cur[i] !== s.n[i]) row.push(i - 6, cur[i] - s.n[i]);
      s.n = cur;
      let tail: any = null;
      MISC.forEach((key, i) => { const v = (k as any)[key] ?? null, j = JSON.stringify(v); if (j !== s!.m[i]) { s!.m[i] = j; (tail ??= {})[key] = v; } });
      if (tail) row.push(tail);
      o.K.push(row);
    }
    const total = f.n ?? f.K.length;
    if (total !== o.K.length) o.n = total;
    for (const id of this.ks.keys()) if (!seen.has(id)) this.ks.delete(id);
    const es = new Set<number>();
    for (const e of f.E) {
      if (!near(e.p, f.L, 220)) continue;
      es.add(e.id);
      const row: any[] = [e.id, ...qv(e.p, Q), ...qv(e.v, QV), qi(e.t, 0.1)];
      const meta = { item: e.item, kind: e.kind, ph: e.ph, own: e.own, tgt: e.tgt }, j = JSON.stringify(meta);
      if (this.es.get(e.id) !== j) { this.es.set(e.id, j); row.push(meta); }
      (o.E ??= []).push(row);
    }
    for (const id of this.es.keys()) if (!es.has(id)) this.es.delete(id);
    if (ev.length) o.ev = ev;
    const w = f.city ? JSON.stringify(f.city) : '';
    if (w !== this.w) { this.w = w; o.w = f.city ?? 0; }
    const x: Packed2['x'] = [f.hour ?? null, Math.round((f.rain ?? 0) * 20) / 20, Math.round((f.indoor ?? 0) * 10) / 10, f.zone ?? null];
    const j = JSON.stringify(x);
    if (j !== this.x) { this.x = j; o.x = x; }
    return o;
  }
}

export class Decoder {
  private ks = new Map<number, { n: number[]; k: any }>();
  private ls: number[][] = [];
  private es = new Map<number, any>();
  private ph = 'racing';
  private w: CityFrame | undefined;
  private x: NonNullable<Packed2['x']> = [null, 0, 0, null];
  decode(o: Packed2): AFrame {
    if (o.ph) this.ph = o.ph;
    if (o.x) this.x = o.x;
    const L: AListener[] = o.L.map((r, i) => {
      const prev = this.ls[i] ?? [0, 0, 0], p = (this.ls[i] = [prev[0] + r[1], prev[1] + r[2], prev[2] + r[3]]);
      const l: AListener = { k: r[0], pos: dv(p, 0, Q), fwd: dv(r, 4, 0.01), vel: dv(r, 7, QV) };
      if (r[10] !== undefined) l.pan = dq(r[10], 0.05);
      return l;
    });
    const seen = new Set<number>();
    const K = o.K.map((r) => {
      const id = r[0]; seen.add(id);
      let s = this.ks.get(id);
      if (!s) { const k: any = kframe(id); s = { k, n: [0, 0, 0, 0, 0, 0, ...NUM.map(([key, q]) => qi(k[key] ?? 0, q))] }; this.ks.set(id, s); }
      const k = { ...s.k };
      for (let i = 0; i < 6; i++) s.n[i] += r[1 + i];
      for (let i = 7; i < r.length; i += 2) {
        if (typeof r[i] === 'object') { for (const key in r[i]) { if (r[i][key] === null) delete k[key]; else k[key] = r[i][key]; } break; }
        const [key, q] = NUM[r[i]];
        s.n[r[i] + 6] += r[i + 1];
        k[key] = dq(s.n[r[i] + 6], q);
      }
      k.p = dv(s.n, 0, Q); k.v = dv(s.n, 3, QV);
      s.k = k;
      return k as KFrame;
    });
    for (const id of this.ks.keys()) if (!seen.has(id)) this.ks.delete(id);
    const es = new Set<number>();
    const E: EFrame[] = (o.E ?? []).map((r) => {
      es.add(r[0]);
      if (r[8]) this.es.set(r[0], r[8]);
      return { id: r[0], p: dv(r, 1, Q), v: dv(r, 4, QV), t: dq(r[7], 0.1), ...this.es.get(r[0]) };
    });
    for (const id of this.es.keys()) if (!es.has(id)) this.es.delete(id);
    const f: AFrame = { dt: o.d / 1e4, ph: this.ph, L, K, E, ev: o.ev ?? [] };
    if (o.n) f.n = o.n;
    if (o.w !== undefined) this.w = o.w || undefined;
    if (this.w) f.city = this.w;
    if (this.x[0] !== null) f.hour = this.x[0];
    if (this.x[1]) f.rain = this.x[1];
    if (this.x[2]) f.indoor = this.x[2];
    if (this.x[3]) f.zone = this.x[3] as any;
    return f;
  }
}
