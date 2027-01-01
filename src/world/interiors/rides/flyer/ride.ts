// Boarding, pacing, skipping and leaving. Rendering and passengers plug in through RideHost.
import { forwardX, type Vec3 } from '../../../../core/math';
import type { ExploreService, Release, WalkPose } from '../../../../explore/api';
import { capsuleTransform } from '../../../landmarks/singapore-flyer/wheel';
import { CABIN_ID, Cabin, type Blocker } from './cabin';
import { aroundTerminal, defaultLanding, entrance, findLanding, HUB, site, type GroundProbe } from './ground';
import { EXIT_SIDE, GROUPS, WALK_X, type Passenger } from './layout';
import { ahead, capsuleAt, DECK, heightOf, nextStop, prevStop, progressOf, RideClock, stopById, STOPS, type Stop } from './route';

export interface RideHost {
  clock(): number;
  /** World matrix of capsule i at t from the live landmark, or null. */
  mover(i: number, t: number): ArrayLike<number> | null;
  hide(i: number, on: boolean): void;
  /** Whether the visible wheel can follow the ride's clock. Without it the ride keeps the real pace. */
  canDrive?(): boolean;
  /** The ride's clock was dropped; the wheel follows the world clock again. */
  release?(): void;
  probe: GroundProbe;
  /** Make sure collision around p is resident. */
  prepare?(p: Vec3): Promise<unknown>;
  /** Build the cabin visuals. */
  load(): Promise<void>;
  /** Show the cabin at the frame's pose, or hide it. */
  show(on: boolean): void;
  place(): void;
  /** Put passengers aboard. Returns false when there are none. */
  people(list: Passenger[] | null, seed: number): boolean;
  arrived?(stop: Stop | null, height: number, first: boolean): void;
  /** Something the rider should hear about. */
  say?(text: string, sub?: string): void;
  cut?(): void;
}

export const BOARD_STOP = DECK.id;
export const VISIT_STOP = DECK.id;
/** Seconds after stepping out before boarding is offered again. */
export const COOLDOWN_S = 4;

// Seated passengers stay within the benches' footprint, keeping the aisle clear.
const blockerOf = (p: Passenger): Blocker => ({ x: p.x, z: p.z, r: 0.22 });

/** Passengers for capsule i, choosing an arrangement that leaves room around (x, z). */
export function passengersFor(i: number, x: number, z: number): Passenger[] {
  const clear = (p: Passenger) => { const b = blockerOf(p); return Math.hypot(b.x - x, b.z - z) > b.r + 0.6; };
  for (let k = 0; k < GROUPS.length; k++) {
    const g = GROUPS[(i + k) % GROUPS.length];
    if (g.every(clear)) return g;
  }
  return GROUPS[i % GROUPS.length].filter(clear);
}

export class FlyerRide {
  readonly cabin = new Cabin(() => this.landing);
  readonly pace = new RideClock();
  index = -1;
  busy = false;
  /** The validated spot outside the main entrance. */
  readonly home: WalkPose;
  private offs: Release[] = [];
  private inner: Release[] = [];
  private landing: WalkPose;
  private origin: Vec3 | null = null;
  private pending: { pose: WalkPose; x: number; z: number } | null = null;
  private dead = false;
  private gen = 0;
  private feet: Vec3 = { x: 0, y: 0, z: 0 };
  private door: Vec3 = { x: 0, y: 0, z: 0 };
  private loc: Vec3 = { x: 0, y: 0, z: 0 };
  private last = 0;
  private prev = 0;
  private cool = 0;
  private drivable = false;
  private wantFast: boolean;

  constructor(private ex: ExploreService, private host: RideHost, private visitStop: string | null = null, fast = true) {
    this.wantFast = fast;
    this.landing = this.home = defaultLanding(host.probe.ground);
    const door = entrance(host.probe.ground);
    const free = () => this.index < 0 && !this.busy && this.cool <= 0;
    const board = () => void this.board();
    this.offs.push(
      ex.addInteraction({ id: 'flyer-ride:board', pos: door, radius: 22, heightTolerance: 6, label: 'Ride the Singapore Flyer', enabled: free, activate: board }),
      ex.addInteraction({ id: 'flyer-ride:board-kart', pos: { x: HUB.x, y: door.y, z: HUB.z }, radius: 115, heightTolerance: 8, modes: ['kart'], priority: -0.4,
        label: 'Ride the Singapore Flyer', enabled: free, activate: board }),
      ex.addDestination({ id: 'singapore-flyer', name: 'Singapore Flyer', kind: 'ride', pos: { ...this.landing.pos }, heading: this.landing.heading, go: () => this.board(this.visitStop ?? undefined, true) }),
      ex.addLoader((pos, mode) => this.onLoad(pos, mode)),
    );
    aroundTerminal(4, 5).forEach(([x, z], i) => {
      const p = site(x, z, host.probe.ground);
      if (Math.hypot(p.x - door.x, p.z - door.z) < 25) return;
      this.offs.push(ex.addInteraction({ id: `flyer-ride:board-${i}`, pos: p, radius: 16, heightTolerance: 6, priority: -0.6, label: 'Ride the Singapore Flyer', enabled: free, activate: board }));
    });
  }

  get riding() { return this.index >= 0; }
  /** The time the wheel shows. */
  get time() { return this.pace.time(this.host.clock()); }
  get progress() { return this.index < 0 ? 0 : progressOf(this.index, this.time); }
  get height() { return heightOf(this.progress); }
  get next() { return nextStop(this.progress); }
  get canPace() { return this.drivable; }
  get secondsLeft() { return this.pace.left(this.progress); }
  /** Back at the deck after a ride. */
  get docked() {
    if (!this.riding) return false;
    if (this.pace.fast) return this.pace.arrived;
    const p = this.progress;
    return p > 0.97 || (p < 0.03 && this.lapped);
  }
  private lapped = false;

  private onLoad(_pos: Vec3, mode: string) {
    // Loaders can take seconds; refresh the target so it still lies on the moving floor.
    if (this.pending && this.riding && mode === 'foot') { this.follow(); this.aim(this.pending); }
  }
  private aim(t: { pose: WalkPose; x: number; z: number }) { this.cabin.frame.at(t.x, 0.1, t.z, t.pose.pos); }

  private follow() {
    const t = this.time, i = this.index, f = this.cabin.frame, k = capsuleTransform(i, t), r = this.pace.rate;
    f.set(this.host.mover(i, t) ?? k.matrix);
    f.vel.x = k.velocity[0] * r; f.vel.y = k.velocity[1] * r; f.vel.z = k.velocity[2] * r;
    this.cabin.sync();
    this.host.place();
  }

  private occupy(stop: Stop, x: number, z: number) {
    const now = this.host.clock(), i = capsuleAt(stop.at, this.time, this.index);
    if (this.index >= 0 && this.index !== i) this.host.hide(this.index, false);
    this.index = i;
    if (this.pace.fast) this.pace.align(i, stop.at, now);
    this.pace.begin(stop.at);
    this.prev = now;
    this.host.hide(i, true);
    this.follow();
    this.last = this.progress; this.lapped = false;
    const list = passengersFor(i, x, z);
    this.cabin.blockers = list.length && this.host.people(list, i) ? list.filter((p) => !p.seat).map(blockerOf) : [];
    if (!list.length) this.host.people(null, 0);
  }

  private vacate() {
    this.inner.splice(0).forEach((f) => f());
    if (this.index < 0) return;
    this.host.hide(this.index, false);
    this.index = -1; this.pending = null;
    this.pace.reset(); this.host.release?.();
    this.cool = COOLDOWN_S;
    this.cabin.blockers = [];
    this.host.people(null, 0);
    this.host.show(false);
  }

  private async validate() {
    await this.host.prepare?.(this.origin ?? this.landing.pos);
    const l = findLanding(this.host.probe, this.origin);
    if (l) { this.landing = l; if (!this.origin) Object.assign(this.home.pos, l.pos); }
    return l;
  }

  /** Check the forecourt once collision there is loaded. */
  settleHome() {
    const l = findLanding(this.host.probe, null);
    if (l) Object.assign(this.home.pos, l.pos);
  }

  /** Board the capsule nearest the named stop. */
  async board(stopId?: string, visit = false) {
    if (this.dead || this.busy || !this.ex.active) return;
    this.drivable = this.riding ? this.drivable : !!this.host.canDrive?.();
    const fast = this.drivable && this.wantFast;
    // At the real pace a start on the deck would keep the rider beside the terminal for minutes.
    const fallback = fast ? (visit ? VISIT_STOP : BOARD_STOP) : visit ? 'top' : STOPS[0].id;
    const stop = stopById(stopId) ?? stopById(fallback)!;
    if (this.riding) { await this.skip(stop); return; }
    const gen = ++this.gen, live = () => !this.dead && gen === this.gen;
    this.busy = true;
    const me = this.ex.player();
    // Walkers who boarded away from the main entrance go back where they were.
    const door = entrance(this.host.probe.ground);
    this.origin = !visit && this.ex.mode === 'foot' && !me.carrier && Math.hypot(me.pos.x - door.x, me.pos.z - door.z) > 30 ? { ...me.pos } : null;
    const ready = this.host.load();
    ready.catch(() => {});
    const start = capsuleTransform(capsuleAt(stop.at, this.host.clock()), this.host.clock());
    const target = { pose: { pos: { x: start.position[0], y: start.position[1], z: start.position[2] }, heading: start.heading + stop.look } as WalkPose, x: stop.stand[0], z: stop.stand[1] };
    let ok = false;
    try {
      await this.ex.walk(target.pose, {
        fade: true, pitch: -0.08,
        before: async () => {
          try { await ready; } catch (e) {
            console.error('[flyer-ride]', e);
            this.ex.notify('The Singapore Flyer is unavailable right now');
            Object.assign(target.pose.pos, this.landing.pos);
            return;
          }
          if (!live()) return;
          await this.validate();
          if (!live()) return;
          this.pace.reset(); this.pace.fast = fast;
          this.occupy(stop, target.x, target.z);
          this.host.show(true);
          this.register();
          this.pending = target; this.aim(target);
          ok = true;
        },
      });
    } finally {
      if (gen === this.gen) { this.busy = false; this.pending = null; }
    }
    if (!live()) return;
    if (!ok || this.ex.player().carrier !== CABIN_ID) { this.vacate(); return; }
    this.host.arrived?.(stop, this.height, true);
  }

  private register() {
    const ex = this.ex, f = this.cabin.frame;
    const idle = () => this.riding && !this.busy && ex.mode === 'foot';
    const leave = () => void this.leave();
    this.inner.push(
      ex.addSpace(this.cabin.space),
      ex.addInteraction({ id: 'flyer-ride:leave', pos: () => f.at(EXIT_SIDE * WALK_X, 0, 0, this.door), radius: 1.5, priority: 2,
        enabled: () => idle() && this.atDoor(), label: () => (Math.abs(ahead(0, this.progress)) < 0.03 ? 'Step out of the capsule' : 'Leave the Singapore Flyer'), activate: leave }),
      ex.addInteraction({ id: 'flyer-ride:step-out', pos: () => f.at(0, 0, 0, this.feet), radius: 6, priority: 1,
        enabled: () => idle() && this.docked, label: 'Step out of the capsule', activate: leave }),
    );
  }

  /** Facing the exit door from close by. */
  atDoor(): boolean {
    const p = this.ex.player(), f = this.cabin.frame, l = f.toLocal(p.pos, this.loc);
    if (l.x * EXIT_SIDE < WALK_X - 1.3) return false;
    const h = p.heading - f.heading;
    return forwardX(h) * EXIT_SIDE > 0.5;
  }

  /** Move to the capsule at another stop behind a fade. */
  async skip(stop: Stop = this.next) {
    if (!this.riding || this.busy) return;
    const gen = this.gen;
    this.busy = true;
    try {
      await this.ex.fade(() => {
        if (this.dead || gen !== this.gen || !this.riding) return;
        const l = this.cabin.frame.toLocal(this.ex.player().pos, this.loc);
        this.occupy(stop, l.x, l.z);
        this.host.cut?.();
      });
    } finally { if (gen === this.gen) this.busy = false; }
    if (!this.dead && gen === this.gen && this.riding) this.host.arrived?.(stop, this.height, false);
  }
  back() { return this.skip(prevStop(this.progress)); }

  /** Switch between the three-minute ride and the real thirty. */
  togglePace() {
    if (!this.riding || this.busy || !this.drivable) return;
    this.wantFast = this.pace.fast = !this.pace.fast;
    if (this.pace.fast) { this.pace.rate = 1; this.pace.wait = 0; this.pace.arrived = false; }
    else { this.lapped = this.pace.arrived; this.pace.rate = 1; this.pace.wait = 0; this.pace.arrived = false; }
    this.say(this.pace.fast ? 'Scenic pace' : 'Real pace', this.pace.fast ? 'One turn in about 3 minutes' : 'One turn in 30 minutes, as on the real wheel');
  }

  private say(text: string, sub?: string) { if (this.host.say) this.host.say(text, sub); else this.ex.notify(text, 4); }

  /** Step back out onto validated ground. */
  async leave() {
    if (!this.riding || this.busy) return;
    const gen = this.gen;
    this.busy = true;
    const pose: WalkPose = { pos: { ...this.landing.pos }, heading: this.landing.heading };
    try {
      await this.ex.walk(pose, {
        fade: true, pitch: 0.18,
        before: async () => {
          if (this.dead || gen !== this.gen) return;
          const l = await this.validate();
          if (this.dead || gen !== this.gen) return;
          if (l) { Object.assign(pose.pos, l.pos); pose.heading = l.heading; }
          this.vacate();
        },
      });
    } finally { if (gen === this.gen) this.busy = false; }
  }

  /** Per frame, before the walker moves. */
  update() {
    const now = this.host.clock(), dt = Math.min(0.25, Math.max(0, now - this.prev));
    this.prev = now;
    if (!this.riding) { if (this.cool > 0 && !this.busy) this.cool -= dt; return; }
    if (this.drivable && this.host.canDrive && !this.host.canDrive()) { this.drivable = this.pace.fast = false; this.pace.reset(); }
    let done = false;
    if (!this.pending) done = this.pace.step(dt, progressOf(this.index, this.pace.time(now - dt)));
    else if (this.pace.fast) this.pace.offset -= dt;
    this.follow();
    if (this.pending) this.aim(this.pending);
    if (done) this.say('Back at the boarding deck', 'Step out, or stay aboard for another turn');
    if (this.busy) return;
    const p = this.ex.player();
    if (this.ex.mode !== 'foot' || p.carrier !== CABIN_ID) { this.vacate(); return; }
    const at = this.progress;
    if (!this.pace.fast && this.last < 0.97 && at >= 0.97) { this.lapped = true; this.say('Arriving at the boarding deck', 'Step out anywhere in the capsule'); }
    if (at > 0.5) this.lapped = false;
    this.last = at;
  }

  dispose() {
    this.dead = true; this.gen++;
    this.vacate();
    this.offs.splice(0).forEach((f) => f());
  }
}
