// Detects karts moved between ticks by outside callers (debug tools, eval, tests).
import type { KartState as Body } from '../../types';
import type { RaceFlow } from './flow';
import tuning from './tuning.json';

export class ExternalMoves {
  private seen: Float64Array;
  private respawning: boolean[];
  /** Respawns that happened between ticks, whose events the next tick clears. */
  readonly outside: boolean[];

  constructor(private flow: RaceFlow, private bodies: readonly Body[]) {
    this.seen = new Float64Array(bodies.length * 3);
    this.respawning = bodies.map(() => false);
    this.outside = bodies.map(() => false);
    this.mark();
  }

  /** Remember where every kart ended the tick. */
  mark(): void {
    for (let i = 0; i < this.bodies.length; i++) {
      const p = this.bodies[i].pos;
      this.seen[i * 3] = p.x; this.seen[i * 3 + 1] = p.y; this.seen[i * 3 + 2] = p.z;
      this.respawning[i] = false;
    }
  }

  /** Controller respawns are never treated as external moves. */
  respawned(id: number, between: boolean): void {
    this.respawning[id] = true;
    if (between && id < this.outside.length) this.outside[id] = true;
  }

  private dist(i: number): number {
    const p = this.bodies[i].pos;
    const x = p.x - this.seen[i * 3], y = p.y - this.seen[i * 3 + 1], z = p.z - this.seen[i * 3 + 2];
    return x === 0 && y === 0 && z === 0 ? 0 : Math.sqrt(x * x + y * y + z * z);
  }

  any(): boolean {
    const { progress, rebaseExternal } = this.flow.st.rules;
    if (progress && rebaseExternal) for (let i = 0; i < this.bodies.length; i++) if (this.dist(i) > tuning.progress.external) return true;
    return false;
  }

  /** Rebase racers moved since `mark` and report each one. */
  adopt(moved: (id: number) => void): void {
    const { st, loc } = this.flow;
    if (!st.rules.progress || !st.rules.rebaseExternal) return;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i], p = b.pos, r = st.racers[i];
      const skip = this.respawning[i] || r.respawnAt !== null || b.mode === 'respawn' || b.respawnTime > 0;
      this.respawning[i] = false;
      if (skip || this.dist(i) <= tuning.progress.external) continue;
      const fix = loc.global(p, r.fix.s);
      const L = st.lapLength, near = loc.delta(this.flow.sAt(r.dist), fix.s);
      let d = r.dist + near;
      // Long moves on a loop stay in the current lap, so jumping to a late section goes forward.
      if (st.loop && st.rules.finishAtEnd && Math.abs(near) > tuning.progress.keepNear) {
        const lap = Math.max(0, Math.min(st.laps - 1, Math.floor(r.dist / L)));
        d = lap * L + (((d % L) + L) % L);
      }
      if (r.wrongWay) this.flow.clearWrongWay(i);
      this.flow.rebaseTo(i, p, fix, d);
      moved(i);
    }
  }
}
