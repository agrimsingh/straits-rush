// Rumble patterns that accompany the feel camera. Output goes through InputSource.rumble,
// which applies the player's vibration setting.
import { tuning } from '../sim/kart/tuning';
import type { KartState } from '../sim/kart/types';
import type { TimedSimEvent } from '../sim/events';
import type { InputSource } from './types';

interface Pulse { at: number; strong: number; weak: number; ms: number; rank: number }

const TICK = 0, SURGE = 1, IMPACT = 2;
/** Pause before a softer tail, so the pad's limiter lets it through. */
const GAP = 30;
const unit = (v: number) => (v > 0 ? Math.min(1, v) : 0);

export class FeelRumble {
  private now = 0;
  private queue: Pulse[] = [];
  private busyUntil = 0;
  private busyRank = -1;
  private scrapeAt = 0;
  private surgeAt = -Infinity;
  private crashAt = -Infinity;

  constructor(private readonly out: Pick<InputSource, 'rumble'>) {}

  clear(): void {
    this.queue.length = 0;
    this.busyUntil = 0;
    this.busyRank = -1;
  }

  /** Handles an event for the player's kart. Returns false when the caller should use its own pattern. */
  onEvent(e: TimedSimEvent, kart: number): boolean {
    const f = tuning.feelCam, r = f.rumble;
    if (e.type === 'bump') {
      if (e.kart === kart || e.other === kart) this.impact(e.impact, f.bumpMin, f.bumpFull, f.crashBump);
      return true;
    }
    if (!('kart' in e) || e.kart !== kart) return false;
    switch (e.type) {
      case 'driftLevel': {
        // One crisp tick per tier reached.
        const n = Math.max(1, Math.min(3, e.level));
        const w = unit(r.tickWeak + r.tickStep * (n - 1));
        this.start(TICK, Array.from({ length: n }, (_, i) => [i * r.tickGapMs, 0.05 * n, w, r.tickMs]));
        return true;
      }
      case 'boost': {
        if (e.source === 'coins') return true;
        if (this.now - this.surgeAt < r.boostCooldownMs) return true;
        this.surgeAt = this.now;
        const a = e.level ? Math.max(0.6, f.surgeTier[e.level - 1] ?? 1) : e.source === 'slipstream' ? 0.6 : 1;
        this.start(SURGE, [
          [0, r.boostStrong * a, r.boostWeak * a, r.boostMs],
          [r.boostMs + GAP, r.boostStrong * a * r.boostTail, r.boostWeak * a * r.boostTail, r.boostTailMs],
        ]);
        return true;
      }
      case 'wallHit':
        // Glancing contacts are left to the scrape buzz.
        this.impact(e.impact, f.wallMin, f.wallFull, f.crashWall);
        return true;
      case 'hit':
        if (e.blocked) return true;
        if (e.kind === 'bump') this.impact(f.bumpFull, f.bumpMin, f.bumpFull, Infinity);
        else this.hit(f.hitStrength, e.kind !== 'spinout');
        return true;
      default:
        return false;
    }
  }

  private impact(v: number, lo: number, full: number, heavy: number): void {
    if (!(v >= lo)) return;
    this.hit(Math.max(tuning.feelCam.joltMin, unit((v - lo) / Math.max(0.1, full - lo))), v >= heavy);
  }

  private hit(s: number, heavy: boolean): void {
    const f = tuning.feelCam, r = f.rumble;
    if (heavy && this.now - this.crashAt >= f.crashCooldown * 1000) {
      this.crashAt = this.now;
      this.start(IMPACT, [[0, r.impactStrong, r.impactWeak, r.crashMs], [r.crashMs + GAP, r.crashTail, r.crashTail * 0.6, r.crashTailMs]]);
      return;
    }
    this.start(IMPACT, [[0, r.impactStrong * (0.3 + 0.7 * s), r.impactWeak * (0.4 + 0.6 * s), r.impactMs * (0.5 + 0.5 * s)]]);
  }

  private start(rank: number, steps: number[][]): void {
    if (this.now < this.busyUntil && rank < this.busyRank) return;
    this.queue = steps.map(([at, strong, weak, ms]) => ({ at: this.now + at, strong, weak, ms, rank }));
    const end = this.queue[this.queue.length - 1];
    this.busyUntil = end.at + end.ms;
    this.busyRank = rank;
    this.flush();
  }

  private flush(): void {
    while (this.queue.length && this.queue[0].at <= this.now) {
      const p = this.queue.shift()!;
      this.out.rumble(unit(p.strong), unit(p.weak), p.ms);
    }
  }

  /** Advance by `dt` seconds. */
  update(dt: number, k: Partial<KartState> | undefined): void {
    this.now += Math.max(0, dt) * 1000;
    this.flush();
    const r = tuning.feelCam.rumble;
    const speed = Math.abs(k?.speed ?? 0);
    if (!((k?.wallTime ?? 0) > 0) || k?.mode !== 'ground' || speed < r.scrapeMinSpeed) return;
    if (this.now < this.scrapeAt || this.now < this.busyUntil) return;
    this.scrapeAt = this.now + r.scrapeEveryMs;
    // Uneven grain so it reads as grinding along a barrier.
    const grain = 0.75 + 0.25 * Math.sin(this.now * 0.037);
    const a = (0.5 + 0.5 * unit(speed / 28)) * grain;
    this.out.rumble(unit(r.scrapeStrong * a), unit(r.scrapeWeak * a), r.scrapeMs);
  }
}
