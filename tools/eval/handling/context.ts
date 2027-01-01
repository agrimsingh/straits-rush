import type { InputFrame } from '../../../src/sim/types';
import type { BenchSpec, Strip } from './bench';
import { Unsupported, type Chart, type Metric, type Zone } from './model';
import { DT, GAS, Rig, ticks, type RigConfig, type Sample } from './rig';
import type { Band, Targets } from './targets';

export interface Scenario { id: string; title: string; run(c: Ctx): void }

const round = (v: number) => (Math.abs(v) < 1e-9 ? 0 : Number(v.toPrecision(6)));

/** State shared by all scenarios of one run. */
export class Suite {
  private top?: { v: number; settle: number; runway: number };
  constructor(readonly cfg: RigConfig, readonly T: Targets) {}
  rig(spec?: BenchSpec) { return new Rig(this.cfg, spec); }

  calibrate() { return this.base; }

  get base() {
    if (this.top) return this.top;
    const r = this.rig();
    const rec = r.recorder();
    r.run(1, GAS, rec); r.calibrate();
    settle(r, GAS, rec, 20);
    // Peak over the last second, which ignores small controller ripple.
    const v = Math.max(...rec.s.slice(-120).map((s) => s.speed));
    if (!(v > 1)) throw new Unsupported('kart does not drive forward under throttle');
    const first = rec.s.find((s) => s.speed >= v * 0.999) ?? rec.s[rec.s.length - 1];
    const settleT = Math.min(20, first.t + 0.5);
    const at = rec.s[Math.min(rec.s.length - 1, ticks(settleT))];
    return (this.top = { v, settle: settleT, runway: Math.ceil(at.d + 10) });
  }
}

/** Drive until speed stops changing for a full second. */
export function settle(r: Rig, drive: Partial<InputFrame>, each?: () => void, max = 15, min = 2) {
  let anchor = r.v, quiet = 0;
  let n = 0;
  r.until(() => {
    n++;
    if (Math.abs(r.v - anchor) > 2e-4 * Math.max(5, Math.abs(r.v)) || r.boosting) { anchor = r.v; quiet = 0; } else quiet++;
    return n * DT > min && quiet * DT > 1;
  }, max, drive, each);
}

export const yZone = (b: Band | null, f = 1, add = 0): Zone[] => (b ? [{ y0: ok(b.lo * f + add), y1: ok(b.hi * f + add), target: b.target * f + add, axis: 'y' }] : []);
export const xZone = (b: Band | null): Zone[] => (b ? [{ x0: ok(b.lo), x1: ok(b.hi), target: b.target, axis: 'x' }] : []);
const ok = (v: number) => (Number.isFinite(v) ? v : undefined);
export const bar = (x: number, b: Band | null) => (b ? [{ x, lo: b.lo, hi: Number.isFinite(b.hi) ? b.hi : b.target * 3, target: b.target }] : []);

export class Ctx {
  metrics: Metric[] = [];
  charts: Chart[] = [];
  notes: string[] = [];
  constructor(readonly suite: Suite, readonly scenario: string) {}
  get T() { return this.suite.T; }
  get top() { return this.suite.base.v; }
  get runway() { return this.suite.base.runway; }

  rig(spec?: BenchSpec) { return this.suite.rig(spec); }
  /** A kart cruising at top speed on the straight. */
  cruise(spec?: BenchSpec) { const r = this.rig(spec); r.run(1, GAS); r.calibrate(); r.run(this.suite.base.settle, GAS); return r; }
  /** Cruise on a bench whose features begin a little ahead, at `d`. */
  approach(strips: (d: number) => Strip[]) {
    const d = this.runway + this.top + 30;
    return { r: this.cruise({ strips: strips(d) }), d };
  }
  chart(c: Chart) { this.charts.push({ ...c, id: `${this.scenario}.${c.id}` }); }
  note(s: string) { this.notes.push(s); }

  /** Score against target `key` (index i). Without a target the metric is informational. */
  m(key: string, label: string, unit: string, value: number | null, o: { i?: number; bound?: '>' | '<'; note?: string; info?: boolean; id?: string; band?: Band | null } = {}) {
    const b = o.info ? null : o.band !== undefined ? o.band : this.T.band(key, o.i);
    const id = o.id ?? (o.i === undefined ? key : `${key}[${o.i}]`);
    const v = value !== null && Number.isFinite(value) ? round(value) : null;
    const out: Metric = { id, scenario: this.scenario, label, unit, value: v, status: 'info' };
    if (o.bound) out.bound = o.bound;
    if (o.note) out.note = o.note;
    if (b) {
      Object.assign(out, { target: round(b.target), lo: Number.isFinite(b.lo) ? round(b.lo) : null, hi: Number.isFinite(b.hi) ? round(b.hi) : null });
      if (b.confidence) out.confidence = b.confidence;
      const eps = 1e-6 * Math.max(1, Math.abs(b.target));
      const inside = v !== null && v >= b.lo - eps && v <= b.hi + eps;
      // A censored value only passes when the band is open in that direction.
      const fits = o.bound === '>' ? inside && !Number.isFinite(b.hi) : o.bound === '<' ? inside && !Number.isFinite(b.lo) : inside;
      out.status = fits ? 'pass' : 'miss';
    }
    this.metrics.push(out);
    return out;
  }
  info(key: string, label: string, unit: string, value: number | null, note?: string) { return this.m(key, label, unit, value, { info: true, note }); }
  skip(key: string, label: string, unit: string, note: string, i?: number) {
    const b = this.T.band(key, i);
    this.metrics.push({ id: i === undefined ? key : `${key}[${i}]`, scenario: this.scenario, label, unit, value: null, ...(b ? { target: round(b.target) } : {}), status: 'unsupported', note });
  }
}

export function unsupported(why: string): never { throw new Unsupported(why); }

/** Binary search. `test` is false below and true above the threshold. */
export function bisect(lo: number, hi: number, steps: number, test: (x: number) => boolean) {
  for (let i = 0; i < steps; i++) { const mid = (lo + hi) / 2; if (test(mid)) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}

export interface BoostObs { duration: number; peak: number; rampUp: number | null; decay: number | null; samples: Sample[] }

/**
 * Follow a boost that was just granted (or is expected within `wait`). Prefers boost state and events;
 * falls back to the speed excess for controllers that publish neither. `early` counts ticks already stepped.
 */
export function observeBoost(r: Rig, base: number, o: { wait?: number; t0?: number; early?: number; pre?: Sample[]; tail?: number; inferred?: boolean } = {}): BoostObs | null {
  const start = r.t;
  const v0 = r.v;
  const rec = r.recorder(start);
  const tail = o.tail ?? 2;
  const ev = () => r.since(o.t0 ?? start - 1e-6, 'boost').filter((e) => e.source !== 'coins')[0];
  if (!r.boosting && !ev() && o.wait) {
    r.until(() => r.boosting || !!ev(), o.wait ?? 0, GAS, rec);
    if (r.boosting) rec.s.splice(0, rec.s.length - 1);
  }
  let dur: number, lead = (o.early ?? 0) * DT;
  const e = ev();
  if (r.boosting || (e && !o.inferred)) {
    if (r.until(() => !r.boosting, 12, GAS, rec) === null) throw new Error('boost never ended');
    dur = rec.s[rec.s.length - 1].t - rec.s[0].t + lead;
    // An event carries the granted length free of tick rounding.
    if (e && typeof e.duration === 'number' && e.duration > 0 && Math.abs(e.duration - dur) < 3.5 * DT) dur = e.duration;
    r.run(tail, GAS, rec);
  } else {
    r.run(4, GAS, rec);
    const s = rec.s, peak = Math.max(...s.map((p) => p.speed));
    if (peak < (o.inferred ? base : Math.max(base, v0)) * 1.02) return null;
    const last = [...s].reverse().find((p) => p.speed > base + (peak - base) * 0.9)!;
    dur = last.t; lead = 0;
  }
  const t0 = rec.s[0].t;
  const pre = o.pre ?? [], pe = pre.length ? pre[pre.length - 1].t + DT - lead : 0;
  const samples = [...pre.map((p) => ({ ...p, t: p.t - pe })), ...rec.s.map((p) => ({ ...p, t: p.t - t0 + lead }))];
  const live = rec.s.map((p) => ({ t: p.t - t0 + lead, v: p.speed }));
  const peak = Math.max(...live.map((p) => p.v));
  const gain = peak - v0;
  const up = gain > 0.2 ? live.find((p) => p.v >= v0 + gain * 0.9)?.t ?? null : null;
  const over = peak - base;
  const down = over > 0.2 ? live.find((p) => p.t >= dur - DT && p.v <= base + over * 0.1) : undefined;
  return { duration: dur, peak: peak / base, rampUp: up, decay: down ? Math.max(0, down.t - dur) : null, samples };
}
