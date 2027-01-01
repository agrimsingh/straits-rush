/** Platform service: follows the timetable, with a private offset so that waits in play stay short. */
import { DOOR_OPEN_AT, DOOR_TIME, doorCloseAt, type Route, type TrainState } from './network';

/** Timetable seconds on the service-day axis (trips after midnight run past 86400). */
export function serviceTime(t: number) { const w = ((t % 86400) + 86400) % 86400; return w < 3 * 3600 ? w + 86400 : w; }

/** Latched door state for events: true from the start of opening until the start of closing. */
export function doorsOpening(was: boolean, prev: number, open: number) {
  if (open <= 0.01) return false;
  if (open < prev - 1e-6) return false;
  if (open > prev + 1e-6) return true;
  return was || open > 0.98;
}

/** Seconds of dwell left once a passenger has boarded. */
export const BOARD_DWELL = 11;
/** Seconds before the doors start closing when a passenger asks to leave. */
export const DEPART_LEAD = 0.6;
/** Distance from the stopping point at which a whole train is inside the bore. */
export const CLEAR_DIST = 90;
/** Seconds between one departure and the next arrival that keep both trains clear at the handover. */
const CLEAR_GAP = 28;

export class Dispatch {
  readonly k: number;
  offset = 0;
  state: TrainState | null = null;
  private holdTrip = -1;
  private holdLeft = 0;
  /** A train already leaving when service was shifted forward; it finishes on its old clock. */
  private tail: { trip: number; lag: number } | null = null;
  /** Trips before this one were skipped by a shift. */
  private floor = -1;
  /** Scale for longer trains. */
  clear = 1;
  constructor(readonly route: Route, station: string, readonly reach: number) { this.k = route.stopIndex(station); }

  now(t: number) { return serviceTime(t + this.offset); }
  next(t: number, n = 2) { return this.route.nextAt(this.k, this.now(t), n); }

  /** Shift service so the next train is `wait` seconds away if the real wait exceeds `maxWait`. */
  hurry(t: number, maxWait: number, wait: number) {
    this.tail = null; this.floor = -1;
    let n = this.route.nextAt(this.k, this.now(t), 1, 14)[0];
    if (n && n.eta <= maxWait) return false;
    if (!n || n.eta > 1500) {
      this.offset += 21 * 3600 - this.now(t); // out of hours: run an evening service
      n = this.route.nextAt(this.k, this.now(t), 1, 14)[0];
      if (!n) return false;
    }
    this.offset += n.eta - wait;
    return true;
  }
  reset() { this.offset = 0; this.holdTrip = -1; this.holdLeft = 0; this.tail = null; this.floor = -1; }

  /**
   * Automatic short wait. A train that is leaving keeps its own clock so it drives off undisturbed,
   * and the following train is brought forward behind it.
   */
  hurryAround(t: number, maxWait: number, wait: number) {
    const cur = this.state, S = this.route.stops[this.k];
    if (!cur) return this.hurry(t, maxWait, wait);
    if (this.tail) return false;
    const gone = cur.t - (S.arr + S.dwell);
    // still arriving, or dwelling long enough to board
    if (gone < -14) return false;
    const before = this.offset, floor = this.floor;
    const undo = () => { this.offset = before; this.floor = floor; return false; };
    // leave the platform clear before the next train pulls in
    const gap = Math.max(wait, CLEAR_GAP + (this.clear - 1) * 12 - gone);
    if (!this.hurry(t, Math.max(maxWait, gap), gap)) return undo();
    const n = this.next(t, 1)[0];
    if (!n) return undo();
    this.tail = { trip: cur.trip, lag: this.offset - before };
    this.floor = n.trip;
    this.holdLeft = 0;
    return true;
  }

  step(t: number, dt: number, pinned = -1): TrainState | null {
    if (this.holdLeft > 0) { const h = Math.min(dt, this.holdLeft); this.offset -= h; this.holdLeft -= h; }
    const now = this.now(t);
    if (this.tail) {
      const c = this.route.state(this.tail.trip, serviceTime(t + this.offset - this.tail.lag), pinned === this.tail.trip ? 90 : 45);
      if (pinned === this.tail.trip) {
        // a passenger caught it after all: go back to its clock
        if (c && this.at(c)) { this.offset -= this.tail.lag; this.tail = null; this.floor = -1; return (this.state = c); }
        return (this.state = c);
      }
      if (c && this.along(c) < this.reach) {
        // hand over once both trains are out of sight in the bore
        const f = this.nearest(now);
        if (!f || this.along(c) < CLEAR_DIST * this.clear || Math.abs(this.along(f)) > this.along(c)) return (this.state = c);
      }
      this.tail = null;
    }
    if (pinned >= 0) return (this.state = this.route.state(pinned, now, 90));
    if (this.floor >= 0) {
      const tr = this.route.trips[this.floor], S = this.route.stops[this.k];
      if (now > tr.t0 + S.arr + S.dwell + 60 || now < tr.t0 + S.arr - 3600) this.floor = -1;
    }
    return (this.state = this.nearest(now));
  }

  private nearest(now: number) {
    const s0 = this.route.stops[this.k].s;
    let best: TrainState | null = null, bd = this.reach;
    for (const c of this.route.active(now, [], 45)) {
      const tr = this.route.trips[c.trip];
      if (c.trip < this.floor || this.k < tr.a || this.k > tr.b) continue;
      const d = Math.abs(c.s - s0);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** Move the clock so that `trip` arrives at this stop in `lead` seconds. */
  seat(trip: number, t: number, lead: number) {
    this.reset();
    const want = this.route.trips[trip].t0 + this.route.stops[this.k].arr - lead;
    this.offset = want - serviceTime(t);
    this.state = this.route.state(trip, this.now(t), 90);
    return this.state;
  }
  /** The trip starting here that takes over riders of `trip` on a route terminating here. */
  turnback(from: Route, trip: number) {
    const t = from.trips[trip].t0 + from.stops[from.stops.length - 1].arr, T = this.route.trips;
    for (let i = this.route.firstAfter(t); i < T.length; i++) if (T[i].a === this.k) return i;
    for (let i = T.length - 1; i >= 0; i--) if (T[i].a === this.k) return i;
    return -1;
  }
  /** First stop after this one, on the given trip, among `ids`. */
  onward(trip: number, ids: (id: string) => boolean) {
    const tr = this.route.trips[trip];
    for (let k = this.k + 1; k <= tr.b; k++) if (ids(this.route.stops[k].station)) return k;
    return -1;
  }

  at(st: TrainState | null) { return !!st && st.dwelling && st.stop === this.k; }
  along(st: TrainState) { return st.s - this.route.stops[this.k].s; }

  /** Keep the doors open a little longer, once per train. */
  hold(st: TrainState) {
    const S = this.route.stops[this.k];
    if (!this.at(st) || this.holdTrip === st.trip || this.tail) return;
    const d = st.t - S.arr, c = doorCloseAt(S.dwell);
    if (d < c - 1.5) return;
    if (d < c + DOOR_TIME + 0.3) { this.offset -= d - Math.max(0, c - 1); this.holdTrip = st.trip; this.holdLeft = 4; }
  }

  /** Seconds of dwell that can be skipped while the doors stand fully open. */
  private slack(st: TrainState | null) {
    if (!st || !this.at(st) || this.tail) return 0;
    const S = this.route.stops[this.k], d = st.t - S.arr;
    if (S.dwell <= 10 || d < DOOR_OPEN_AT + DOOR_TIME) return 0;
    return Math.max(0, doorCloseAt(S.dwell) - d);
  }
  private skip(st: TrainState, secs: number) {
    if (secs <= 0) return false;
    this.offset += secs; this.holdLeft = 0; st.t += secs;
    return true;
  }

  /** Cap the remaining dwell at `left` seconds. Only time with the doors fully open is skipped, so nothing jumps. */
  shorten(st: TrainState | null, left = BOARD_DWELL) {
    const S = this.route.stops[this.k], closing = S.dwell - doorCloseAt(S.dwell);
    return !!st && this.skip(st, this.slack(st) - Math.max(DEPART_LEAD, left - closing));
  }
  canDepart(st: TrainState | null) { return this.slack(st) > DEPART_LEAD + 1; }
  /** Start closing the doors shortly. */
  depart(st: TrainState | null) { return !!st && this.skip(st, this.slack(st) - DEPART_LEAD); }
}
