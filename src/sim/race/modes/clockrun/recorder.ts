import type { KartState } from '../../../types';
import { SIM_HZ } from '../../kart';
import type { Race, Racer } from '../../types';
import { MODES_TUNING } from '../tuning';
import { ECHO_FORMAT, EchoBuilder, F, tilt, type Echo } from './echo';

const C = MODES_TUNING.clock;
const EVERY = Math.round(SIM_HZ / C.sampleHz);

/** Records one racer's run from GO. */
export class EchoRecorder {
  private b = new EchoBuilder();
  private last = { x: 0, y: 0, z: 0 };
  private cut = false;
  private wasRecovering = false;
  private respawnSeen = false;
  overflow = false;
  splits: number[] = [];
  readonly splitAt: number[];
  private lastD: number;
  private lastT = 0;

  constructor(private race: Race, private r: Racer) {
    const n = Math.max(1, Math.round(race.totalDist / (race.topSpeed * C.splitEvery)));
    this.splitAt = Array.from({ length: n }, (_, i) => ((i + 1) / n) * race.totalDist);
    this.lastD = r.dist;
    this.sample();
  }

  static flags(k: KartState, recovering: boolean): number {
    let f = 0;
    if (k.drift.active) f |= (k.drift.dir > 0 ? F.driftL : k.drift.dir < 0 ? F.driftR : 0) | ((k.drift.level & 3) << 2);
    if (k.boost.time > 0 && k.boost.source !== 'coins') f |= F.boost;
    if (k.mode === 'air') f |= F.air;
    if (k.mode === 'glide') f |= F.glide;
    if (k.mode === 'rail') f |= F.rail;
    if (k.mode === 'wall') f |= F.wall;
    if (k.mode === 'water') f |= F.water;
    if (recovering) f |= F.respawn;
    if (k.trick) f |= F.trick;
    return f;
  }

  private get recovering() { return this.r.kart.mode === 'recover' || this.r.body.mode === 'respawn'; }

  private sample() {
    const k = this.r.body, p = k.pos;
    const [pitch, roll] = tilt(k.up, k.heading);
    let flags = EchoRecorder.flags(k, this.recovering);
    if (this.cut) flags |= F.cut;
    this.cut = false;
    this.b.push({ x: p.x, y: p.y, z: p.z, d: this.r.dist, yaw: k.heading, pitch, roll, steer: k.steer, speed: k.speed, flags });
    this.last = { x: p.x, y: p.y, z: p.z };
  }

  /** Call after every racing tick. Returns the index of a split just crossed, or -1. */
  step(): number {
    const { race, r } = this;
    if (this.overflow) return -1;
    if (race.time > C.maxSeconds) { this.overflow = true; return -1; }
    const rec = this.recovering;
    if (rec && !this.wasRecovering) this.b.events.push({ t: race.time, kind: 'respawn' });
    if (rec) this.respawnSeen = true;
    if (!rec && this.wasRecovering) this.cut = true;
    this.wasRecovering = rec;
    const p = r.body.pos, tick = Math.round(race.time * SIM_HZ);
    if (Math.hypot(p.x - this.last.x, p.y - this.last.y, p.z - this.last.z) > (rec ? 1 : C.cutDistance / 2)) this.cut = true;
    this.last.x = p.x; this.last.y = p.y; this.last.z = p.z;
    for (const e of race.session.events) {
      if (e.kart !== r.id) continue;
      if (e.type === 'respawn') { this.cut = true; if (!rec && !this.respawnSeen) this.b.events.push({ t: race.time, kind: 'respawn' }); }
      if (e.type === 'trick') this.b.events.push({ t: race.time, kind: 'trick' });
      if (e.type === 'boostStart' && e.source === 'item') this.b.events.push({ t: race.time, kind: 'boost' });
    }
    if (tick > 0 && tick % EVERY === 0) this.sample();
    if (!rec) this.respawnSeen = false;
    let crossed = -1;
    while (this.splits.length < this.splitAt.length && r.dist >= this.splitAt[this.splits.length]) {
      const g = this.splitAt[this.splits.length];
      const u = r.dist > this.lastD ? (g - this.lastD) / (r.dist - this.lastD) : 1;
      this.splits.push(Math.round((this.lastT + u * (race.time - this.lastT)) * 1000) / 1000);
      crossed = this.splits.length - 1;
    }
    this.lastD = r.dist; this.lastT = race.time;
    return crossed;
  }

  finish(meta: { trackVersion: string; handlingVersion: string; assisted: boolean; pacer?: boolean; name?: string; stretch?: number }): Echo | null {
    const { race, r } = this;
    if (this.overflow || !r.finished) return null;
    if (Math.round(race.time * SIM_HZ) % EVERY !== 0) this.sample();
    const lapTimes = r.lapTimes.length ? [...r.lapTimes] : [r.finishTime];
    return this.b.finish({
      format: ECHO_FORMAT, trackId: race.course.id, trackVersion: meta.trackVersion, classId: race.speedClass.id, handlingVersion: meta.handlingVersion,
      racerId: r.entrant.character, kartId: r.entrant.kart, name: meta.name ?? r.name, time: r.finishTime, lapTimes, splits: [...this.splits],
      assisted: meta.assisted, pacer: !!meta.pacer, hz: C.sampleHz, stretch: meta.stretch ?? 1, totalDist: race.totalDist,
    });
  }
}
