/**
 * State of the glide reserve meter, shared by both HUDs. Reads the dive reserve of a guided
 * glide and decides what the meter says. Presentation only; `?glidemeter=0` turns it off.
 */
import { glideReserve, type GlideReserve } from '../../sim/contact';
import type { SimApi } from '../../sim/sim';

/**
 * ready: reserve in hand. drain: a dive is spending it. fill: a climb is refilling it.
 * full: nothing more fits. empty: spent for now, climbing refills it. spent: gone for this flight.
 */
export type GlideState = 'ready' | 'drain' | 'fill' | 'full' | 'empty' | 'spent';

export const GLIDE_LABEL: Record<GlideState, string> = {
  ready: 'Glide', drain: 'Dive', fill: 'Refill', full: 'Full', empty: 'Climb', spent: 'Empty',
};

/** A few words beside the label, where the label alone leaves the rule unsaid. */
export function glideHint(state: GlideState, locked: boolean): string {
  switch (state) {
    case 'empty': return 'to refill';
    case 'spent': return '';
    case 'ready': case 'full': case 'drain': return locked ? 'No refill' : '';
    case 'fill': return '';
    default: { const never: never = state; return never; }
  }
}

/** Surge needed to enter and to leave a moving state. A full dive is 0.12 and a full climb -0.03. */
const DIVE_ON = 0.012, DIVE_OFF = 0.006, CLIMB_ON = 0.005, CLIMB_OFF = 0.0025;
const EMPTY = 0.004, FULL = 0.995;
/** Seconds a moving state lingers, so stick noise does not flicker the label. */
const LINGER = 0.18;
/** Seconds the meter survives a gap in guidance. */
const GRACE = 0.25;

export function glideMeterEnabled(q: URLSearchParams | null | undefined): boolean {
  const v = q?.get('glidemeter');
  return v === null || v === undefined || !['0', 'false', 'off', 'no'].includes(v.trim().toLowerCase());
}

/** Reserve of `kart`, tolerating sessions without a simulation. */
export function readGlide(sim: SimApi | null | undefined, kart: number): GlideReserve | null {
  return sim?.services ? glideReserve(sim, kart) : null;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class GlideMeter {
  /** True while a glide is being shown. */
  on = false;
  state: GlideState = 'ready';
  /** Share of the reserve left, 0..1. */
  fill = 0;
  /** Lagging copy of `fill` that trails behind a drain. */
  trail = 0;
  /** Climbing can no longer add to the reserve. */
  locked = false;
  /** 0..1 strength of the current drain or fill. */
  power = 0;
  /** Seconds since the meter appeared, since its state last changed and since refilling ran out. */
  age = 0;
  lockAge = 0;
  stateAge = 0;
  private linger = 0;
  private gap = 0;
  private move: 'drain' | 'fill' | null = null;

  get label() { return GLIDE_LABEL[this.state]; }
  get hint() { return glideHint(this.state, this.locked); }

  reset() {
    this.on = false; this.state = 'ready'; this.fill = this.trail = this.power = 0; this.locked = false;
    this.age = this.stateAge = this.lockAge = this.linger = this.gap = 0; this.move = null;
  }

  /** Advance by `dt` seconds. Returns true when the state changed. */
  step(r: GlideReserve | null, dt: number): boolean {
    if (!r) {
      if (this.on && (this.gap += dt) < GRACE) { this.age += dt; this.stateAge += dt; this.lockAge += dt; return false; }
      if (this.on) this.reset();
      return false;
    }
    const first = !this.on;
    this.on = true; this.gap = 0;
    const was = this.fill;
    this.fill = clamp01(r.fill);
    // A reserve that was already locked when the meter appeared gets no announcement.
    this.lockAge = r.refillable ? 0 : first ? 9 : this.locked ? this.lockAge + dt : 0;
    this.locked = !r.refillable;
    if (first) { this.trail = this.fill; this.age = 0; this.move = null; this.linger = 0; }
    this.age += dt;

    const s = r.surge, empty = this.fill <= EMPTY, full = this.fill >= FULL;
    const diving = !empty && s > (this.move === 'drain' ? DIVE_OFF : DIVE_ON);
    // Refill shows only while the reserve really rises. A paused frame keeps what it had.
    const rising = this.fill > was || (dt <= 0 && this.move === 'fill');
    const climbing = !first && !full && !this.locked && rising && -s > (this.move === 'fill' ? CLIMB_OFF : CLIMB_ON);
    if (diving || climbing) {
      this.move = diving ? 'drain' : 'fill'; this.linger = LINGER;
      this.power = clamp01(diving ? s / 0.12 : -s / 0.03);
    } else if (this.move === 'drain' && (this.linger -= dt) > 0 && !empty) {
      this.power *= Math.exp(-dt * 10);
    } else { this.move = null; this.power = 0; }

    const next: GlideState = this.move ?? (empty ? (this.locked ? 'spent' : 'empty') : full ? 'full' : 'ready');
    const changed = first || next !== this.state;
    this.stateAge = changed ? 0 : this.stateAge + dt;
    this.state = next;

    this.trail = this.fill >= this.trail ? this.fill : Math.max(this.fill, Math.min(this.trail, this.fill + 0.16) - dt * 0.3);
    return changed;
  }
}

/** Screen-space room around the speed cluster, in CSS px. */
export interface GlideRoom {
  /** Free height above whatever is stacked over the speedometer; Infinity when nothing is. */
  above: number;
  /** Height the stacked meter adds. */
  grow: number;
  /** Free width left of the speedometer. */
  beside: number;
  /** Width the meter needs beside the speedometer. */
  wide: number;
}

/** Stack the meter in the strip when there is headroom, else set it beside the strip if that fits. */
export function glideDock(r: GlideRoom): { side: boolean; lift: number } {
  if (r.above >= r.grow) return { side: false, lift: r.grow };
  if (r.beside >= r.wide) return { side: true, lift: 0 };
  return { side: false, lift: Math.max(0, r.above) };
}
