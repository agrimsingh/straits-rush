import { clamp, mod, wrapAngle } from './math';
import { makeLoc, type Track } from './track';
import type { Pose, TrackLoc } from './types';

export type ProgressEvent = { type: 'checkpoint' | 'lap' | 'sector' | 'finish'; index: number };

/** Per-kart race progress. Checkpoints must be passed in order. */
export class ProgressTracker {
  loc: TrackLoc = makeLoc();
  /** 1-based. */
  lap = 1;
  /** 1-based. */
  sector = 1;
  /** Metres since the start line; negative on the grid. */
  distance = 0;
  /** Index into data.checkpoints of the next one to pass. */
  next = 0;
  passed = 0;
  wrongWay = false;
  finished = false;
  /** Seconds without gaining ground. */
  stalled = 0;
  private wrongT = 0;
  private u = 0;
  private maxU = 0;
  private cpU: number[];
  private px = 0;
  private pz = 0;

  constructor(readonly track: Track, start?: { x: number; y: number; z: number }, readonly laps = track.data.laps) {
    const d = track.data;
    // Offsets from the start line. On loops the finish line (checkpoint 0) comes last.
    this.cpU = d.checkpoints.map((c) => (d.closed && c.s === 0 ? d.length : c.s - d.startS));
    this.cpU.sort((a, b) => a - b);
    const p = start ?? d.grid[0];
    track.locate(p.x, p.y, p.z, null, this.loc);
    this.px = p.x; this.pz = p.z;
    this.u = this.raw();
    if (d.closed && this.u > d.length / 2) this.u -= d.length;
    this.maxU = this.u;
    this.distance = this.u;
    while (this.next < this.cpU.length - 1 && this.cpU[this.next] <= this.u) this.next++;
  }

  private raw() {
    const d = this.track.data;
    return d.closed ? mod(this.loc.mainS - d.startS, d.length) : this.loc.mainS - d.startS;
  }

  /** Call after teleporting or respawning. */
  reset(x: number, y: number, z: number) {
    this.track.locate(x, y, z, { path: 0, s: this.loc.mainS, window: 300 }, this.loc);
    this.px = x; this.pz = z;
    this.advance();
    this.wrongT = 0;
    this.wrongWay = false;
  }

  private advance() {
    const d = this.track.data, r = this.raw();
    if (d.closed) {
      let ds = mod(r - this.u, d.length);
      if (ds > d.length / 2) ds -= d.length;
      this.u += ds;
    } else this.u = r;
  }

  update(x: number, y: number, z: number, heading: number, speed: number, dt: number): ProgressEvent[] {
    const d = this.track.data, ev: ProgressEvent[] = [];
    if (Math.hypot(x - this.px, z - this.pz) > 25 + Math.abs(speed) * dt * 2) this.reset(x, y, z);
    this.px = x; this.pz = z;
    this.track.locate(x, y, z, { path: this.loc.path, s: this.loc.s }, this.loc);
    this.advance();
    const err = Math.abs(wrapAngle(heading - this.loc.heading));
    if (err > 1.9 && speed > 2) this.wrongT += dt;
    else if (err < 1.4) this.wrongT = Math.max(0, this.wrongT - 3 * dt);
    this.wrongWay = this.wrongT > 0.8;

    if (!this.finished) {
      while (this.next < this.cpU.length && this.u >= this.cpU[this.next]) {
        const ci = d.closed ? (this.next + 1) % this.cpU.length : this.next;
        ev.push({ type: 'checkpoint', index: ci });
        this.passed++;
        this.next++;
        if (this.next === this.cpU.length) {
          ev.push({ type: 'lap', index: this.lap });
          if (this.lap >= this.laps || !d.closed) {
            this.finished = true;
            ev.push({ type: 'finish', index: this.lap });
            this.distance = (this.lap - 1) * d.lapLength + d.lapLength;
            break;
          }
          this.lap++;
          this.next = 0;
          this.u -= d.length;
          this.maxU -= d.length;
          this.sector = 1;
        }
      }
    }
    if (!this.finished) {
      // Never credit ground beyond the next checkpoint.
      const lim = this.cpU[this.next] ?? d.lapLength;
      this.distance = (this.lap - 1) * d.lapLength + Math.min(this.u, lim);
      let sec = 1;
      for (const s of d.sectors) if (this.u >= s - d.startS) sec++;
      if (sec > this.sector) { this.sector = sec; ev.push({ type: 'sector', index: sec }); }
      if (this.u > this.maxU + 3) { this.maxU = this.u; this.stalled = 0; } else this.stalled += dt;
    }
    return ev;
  }

  respawn(): Pose {
    const d = this.track.data;
    const prev = this.next > 0 ? this.cpU[this.next - 1] : d.closed ? 0 : -d.startS;
    const u = this.u < prev - 150 ? prev : clamp(this.u, prev - 150, this.cpU[this.next] ?? d.lapLength);
    let r = this.track.respawnAt(d.startS + u, this.loc.path);
    const ru = r.mainS - d.startS;
    if (d.closed && u >= 0 && ru > u + d.length / 2) {
      const f = d.respawns.find((q) => q.path === 0);
      if (f && f.s < 80) r = f;
    }
    return { x: r.x, y: r.y, z: r.z, heading: r.heading };
  }
}
