import type { QualitySettings, QualityTier } from '../../../core/quality';
import { BUDGETS, subsystemBudget } from '../../../perf/budgets';
import { now } from './clock';

declare module '../../../core/world-types' { interface ServiceMap { streamBudget: StreamBudget } }

const MB = 1048576;
export type PressureLevel = 'ok' | 'tight' | 'high' | 'critical';
const LEVELS: PressureLevel[] = ['ok', 'tight', 'high', 'critical'];

export interface BudgetJoinOpts {
  /** Subsystem row in src/perf/budgets.json. Defaults to the id. */
  subsystem?: string;
  /** Override the share, in MB at the medium tier. */
  memoryMB?: number;
  /** Relative claim on per-frame time. Default 1. */
  weight?: number;
  /** Asked at most a few times a second to free about `bytes`. Report the new usage afterwards. */
  reclaim?(bytes: number, level: PressureLevel): void;
  onPressure?(level: PressureLevel): void;
}

export interface BudgetLease {
  readonly id: string;
  /** Guaranteed share in bytes. */
  readonly share: number;
  /** Bytes this lease may hold now, including memory borrowed from idle participants. */
  readonly limit: number;
  readonly used: number;
  /** The worse of this lease's and the pool's pressure. */
  readonly level: PressureLevel;
  /** 1 when comfortable, down to 0.6 under pressure. Multiply detail distances by it. */
  readonly detailScale: number;
  /** Set current usage in bytes. Cheap; call whenever it changes. */
  report(bytes: number, textureBytes?: number): void;
  add(bytes: number, textureBytes?: number): void;
  canLoad(bytes: number): boolean;
  /** Main-thread ms left for this lease in the current frame. */
  remainingMs(): number;
  /**
   * Claim `ms` of main-thread time and `uploadBytes` in this frame. False means wait for the next frame.
   * Each lease is granted one claim per frame even when the budget is spent, so nobody starves.
   */
  take(ms: number, uploadBytes?: number): boolean;
  /** Run `fn` if there is time, charging what it actually took. Returns whether it ran. */
  run(fn: () => void, estimateMs?: number): boolean;
  leave(): void;
}

interface Lease extends BudgetLease {
  o: BudgetJoinOpts; share: number; limit: number; used: number; tex: number; level: PressureLevel; detailScale: number;
  spent: number; claims: number; weight: number; active: number;
}

export interface StreamBudgetOpts { memoryMB?: number; frameMs?: number; uploadMB?: number; clock?: () => number }

const levelOf = (r: number, prev: PressureLevel): PressureLevel => {
  const T = [0.8, 0.95, 1.1];
  let i = 0;
  while (i < 3 && r >= T[i]) i++;
  const p = LEVELS.indexOf(prev);
  // Hysteresis on the way down.
  if (i < p && r >= T[p - 1] - 0.05) i = p;
  return LEVELS[i];
};

/** Shared, advisory memory and per-frame budget. Does nothing until a system joins. */
export class StreamBudget {
  private leases = new Map<string, Lease>();
  private list: Lease[] = [];
  private clock: () => number;
  private tier: QualityTier = 'medium';
  private spent = 0;
  private uploaded = 0;
  private frame = 0;
  private lastEval = -Infinity;
  private activeCount = 0;
  private activeWeight = 0;
  private dirty = true;
  poolBytes = 0;
  textureBytes = 0;
  frameMs = 3;
  uploadBytes = 8 * MB;
  used = 0;
  level: PressureLevel = 'ok';
  /** While loading or settling, frame limits are lifted. */
  unlimited = false;

  constructor(private o: StreamBudgetOpts = {}) { this.clock = o.clock ?? now; this.configure('medium', 3); }

  configure(tier: QualityTier, frameMs: number) {
    const t = BUDGETS.tiers[tier] ?? BUDGETS.tiers.medium;
    // Everything except the renderer's own targets.
    const render = subsystemBudget('render', tier);
    this.tier = tier;
    this.poolBytes = (this.o.memoryMB ?? t.gpuMB - (render?.gpuMB ?? 0)) * MB;
    this.textureBytes = (t.texMB - (render?.texMB ?? 0)) * MB;
    this.frameMs = this.o.frameMs ?? frameMs;
    this.uploadBytes = (this.o.uploadMB ?? 8) * MB;
    for (const l of this.list) l.share = this.shareOf(l.id, l.o);
    this.normalize();
  }
  setQuality(q: QualitySettings) { this.configure(q.tier, q.streamBudgetMs); }

  private shareOf(id: string, o: BudgetJoinOpts) {
    const scale = BUDGETS.tiers[this.tier].gpuMB / BUDGETS.tiers.medium.gpuMB;
    return (o.memoryMB !== undefined ? o.memoryMB * scale : subsystemBudget(o.subsystem ?? id, this.tier)?.gpuMB || 40 * scale) * MB;
  }
  private normalize() {
    const sum = this.list.reduce((s, l) => s + l.share, 0);
    if (sum > this.poolBytes) for (const l of this.list) l.share *= this.poolBytes / sum;
    this.dirty = true;
    this.evaluate(false);
  }

  join(id: string, o: BudgetJoinOpts = {}): BudgetLease {
    this.leases.get(id)?.leave();
    const self = this;
    const l: Lease = {
      id, o, share: this.shareOf(id, o), limit: 0, used: 0, tex: 0, level: 'ok', detailScale: 1, spent: 0, claims: 0, weight: o.weight ?? 1, active: -10,
      report(b, tex = 0) { if (self.leases.get(id) !== l) return; self.used += b - l.used; l.used = b; l.tex = tex; self.dirty = true; },
      add(b, tex = 0) { l.report(Math.max(0, l.used + b), Math.max(0, l.tex + tex)); },
      canLoad(b) { return l.used + b <= l.share || (l.used + b <= l.limit && self.used + b <= self.poolBytes); },
      remainingMs: () => self.remaining(l),
      take(ms, up = 0) {
        l.active = self.frame;
        if (!self.unlimited && l.claims > 0 && (ms > self.remaining(l) || (up > 0 && self.uploaded + up > self.uploadBytes))) return false;
        l.claims++; l.spent += ms; self.spent += ms; self.uploaded += up;
        return true;
      },
      run(fn, est = 0.25) {
        if (!l.take(est)) return false;
        const t = self.clock();
        try { fn(); } finally { const d = self.clock() - t - est; l.spent += d; self.spent += d; }
        return true;
      },
      leave() {
        if (self.leases.get(id) !== l) return;
        self.leases.delete(id); self.list = [...self.leases.values()]; self.used -= l.used; l.used = 0;
        for (const x of self.list) x.share = self.shareOf(x.id, x.o);
        self.normalize();
      },
    };
    this.leases.set(id, l); this.list = [...this.leases.values()];
    for (const x of this.list) x.share = this.shareOf(x.id, x.o);
    this.normalize();
    return l;
  }

  private remaining(l: Lease) {
    if (this.unlimited) return Infinity;
    l.active = this.frame;
    const left = this.frameMs - this.spent;
    if (left <= 0) return 0;
    // Hold back what other recently active leases have not used yet.
    const w = Math.max(this.activeWeight, l.weight), fair = (this.frameMs * l.weight) / w;
    if (this.activeCount <= 1) return left;
    return Math.min(left, Math.max(fair - l.spent, this.slack(l)));
  }
  private slack(self: Lease) {
    let reserved = 0;
    for (const x of this.list) if (x !== self && this.frame - x.active <= 2) reserved += Math.max(0, (this.frameMs * x.weight) / this.activeWeight - x.spent);
    return Math.max(0, this.frameMs - this.spent - reserved);
  }

  get size() { return this.list.length; }

  /** Called once per frame by the engine. */
  endFrame(unlimited = false) {
    this.unlimited = unlimited;
    if (!this.list.length) return;
    this.activeCount = 0; this.activeWeight = 0;
    for (const l of this.list) { if (this.frame - l.active <= 1) { this.activeCount++; this.activeWeight += l.weight; } l.spent = 0; l.claims = 0; }
    this.frame++; this.spent = 0; this.uploaded = 0;
    const t = this.clock();
    // The frame fallback covers frozen clocks.
    if (t - this.lastEval >= 250 || (t <= this.lastEval && this.frame % 15 === 0)) { this.lastEval = t; this.evaluate(true); }
    else if (this.dirty) this.limits();
  }

  private limits() {
    this.dirty = false;
    // Memory nobody has claimed, plus half of what participants leave unused, may be borrowed up to 1.5x.
    let spare = this.poolBytes;
    for (const l of this.list) spare -= Math.max(l.used, l.share * 0.5);
    spare = Math.max(0, spare);
    for (const l of this.list) {
      // Memory already borrowed counts against the spare pool, so give it back to its holder.
      const borrowed = Math.max(0, l.used - l.share);
      l.limit = Math.min(l.share * 1.5, l.share + spare + borrowed);
    }
  }

  private evaluate(notify: boolean) {
    this.limits();
    let tex = 0;
    for (const l of this.list) tex += l.tex;
    const r = Math.max(this.used / this.poolBytes, this.o.memoryMB ? 0 : tex / this.textureBytes);
    this.level = levelOf(r, this.level);
    const g = LEVELS.indexOf(this.level);
    for (const l of this.list) {
      const over = l.used > l.share;
      const i = Math.max(LEVELS.indexOf(levelOf(l.used / l.limit, l.level)), over ? g : Math.min(g, 1));
      const next = LEVELS[i];
      const target = [1, 1, 0.8, 0.6][LEVELS.indexOf(next)];
      if (notify) l.detailScale += Math.max(-0.05, Math.min(0.02, target - l.detailScale));
      if (next !== l.level) { l.level = next; if (l.o.onPressure) try { l.o.onPressure(next); } catch (e) { console.error(`[budget] ${l.id}`, e); } }
      if (notify && l.o.reclaim && LEVELS.indexOf(l.level) >= 2) {
        const excess = Math.max(l.used - l.limit * 0.9, over ? Math.min(l.used - l.share, this.used - this.poolBytes * 0.9) : 0);
        if (excess > 0) try { l.o.reclaim(excess, l.level); } catch (e) { console.error(`[budget] ${l.id}`, e); }
      }
    }
  }

  stats() {
    const mb = (b: number) => Math.round(b / MB);
    return { level: this.level, usedMB: mb(this.used), poolMB: mb(this.poolBytes), frameMs: this.frameMs, leases: this.list.map((l) => ({ id: l.id, usedMB: mb(l.used), shareMB: mb(l.share), limitMB: mb(l.limit), level: l.level, detailScale: +l.detailScale.toFixed(2) })) };
  }
}
