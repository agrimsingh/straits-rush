/** MRT network and timetable. Pure and deterministic. */
import raw from './data/network.json';

export interface NetLine { id: string; name: string; color: string; loop: boolean; cars: number; stations: [string, string][] }
export interface NetStation {
  id: string; name: string; codes: string[]; zh?: string; ta?: string; x?: number; z?: number; depth?: number;
  /** code, x, z, heading, 1 = street */ exits?: [string, number, number, number, number][];
  crowd?: string; lines: string[];
}
export interface Stop { station: string; code: string; s: number; dwell: number; arr: number; platform: string }
export interface Trip { t0: number; a: number; b: number; head: string }

export const DOOR_TIME = 2.2;
const DOOR_OPEN_DELAY = 1.0, DOOR_CLOSE_LEAD = 2.5;

type RawRoute = { id: string; line: string; head: string[]; stops: [string, string, number, number, number, string][]; before: string[]; after: string[]; path: number[]; trips: number[][] };

export interface TrainState {
  id: string; route: Route; trip: number; head: string;
  /** Index of the stop being approached or served. */ stop: number;
  /** Index of the stop last left. */ prev: number;
  dwelling: boolean; t: number; s: number; speed: number; doors: number;
  /** 0..1 across the current hop. */ u: number;
}

export class Route {
  readonly id: string; readonly line: string;
  readonly stops: Stop[]; readonly before: string[]; readonly after: string[];
  readonly path: Float64Array; readonly cum: Float64Array; readonly length: number;
  readonly trips: Trip[]; readonly span: number; readonly mainHead: string;

  constructor(r: RawRoute) {
    this.id = r.id; this.line = r.line; this.before = r.before; this.after = r.after;
    this.stops = r.stops.map(([station, code, s, dwell, arr, platform]) => ({ station, code, s, dwell, arr, platform }));
    this.path = Float64Array.from(r.path);
    const n = this.path.length / 2;
    this.cum = new Float64Array(n);
    for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(this.path[i * 2] - this.path[i * 2 - 2], this.path[i * 2 + 1] - this.path[i * 2 - 1]);
    this.length = this.cum[n - 1];
    this.trips = [];
    this.mainHead = r.head[0]; // most frequent
    for (const g of r.trips) {
      let t = g[3];
      this.trips.push({ t0: t, a: g[0], b: g[1], head: r.head[g[2]] });
      for (let i = 4; i < g.length; i++) { t += g[i]; this.trips.push({ t0: t, a: g[0], b: g[1], head: r.head[g[2]] }); }
    }
    this.trips.sort((a, b) => a.t0 - b.t0);
    const last = this.stops[this.stops.length - 1];
    this.span = last.arr + last.dwell;
  }

  stopIndex(station: string) { return this.stops.findIndex((s) => s.station === station); }

  /** Point on the alignment; extrapolates straight beyond both ends. */
  at(s: number, out: { x: number; z: number }) {
    const c = this.cum, p = this.path;
    let lo = 0, hi = c.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m] <= s) lo = m; else hi = m - 1; }
    const l = c[lo + 1] - c[lo] || 1, t = (s - c[lo]) / l;
    out.x = p[lo * 2] + (p[lo * 2 + 2] - p[lo * 2]) * t;
    out.z = p[lo * 2 + 1] + (p[lo * 2 + 3] - p[lo * 2 + 1]) * t;
    return out;
  }

  project(x: number, z: number): number {
    let best = Infinity, res = 0;
    const p = this.path;
    for (let i = 0; i < this.cum.length - 1; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], dx = p[i * 2 + 2] - ax, dz = p[i * 2 + 3] - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) { best = d; res = this.cum[i] + t * Math.sqrt(l2); }
    }
    return res;
  }

  /** Re-seat a stop on the alignment used by an authored station. */
  seat(station: string, x: number, z: number) { const i = this.stopIndex(station); if (i >= 0) this.stops[i].s = this.project(x, z); }

  firstAfter(t: number) {
    let lo = 0, hi = this.trips.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.trips[m].t0 < t) lo = m + 1; else hi = m; }
    return lo;
  }

  state(i: number, t: number, extra = 40): TrainState | null {
    const tr = this.trips[i], rel = t - tr.t0, A = this.stops[tr.a], B = this.stops[tr.b];
    if (rel < A.arr - extra || rel > B.arr + B.dwell + extra) return null;
    const st: TrainState = { id: `${this.id}#${i}`, route: this, trip: i, head: tr.head, stop: tr.a, prev: tr.a - 1, dwelling: false, t: rel, s: 0, speed: 0, doors: 0, u: 0 };
    if (rel < A.arr) {
      // run in from beyond the modelled window
      const dtA = A.arr - rel, r = runOut(dtA);
      st.s = A.s - r.d; st.speed = r.v; st.u = 1 - dtA / extra; return st;
    }
    if (rel > B.arr + B.dwell) {
      const r = runOut(rel - B.arr - B.dwell);
      st.stop = tr.b + 1; st.prev = tr.b; st.s = B.s + r.d; st.speed = r.v; st.u = (rel - B.arr - B.dwell) / extra; return st;
    }
    for (let k = tr.a; k <= tr.b; k++) {
      const S = this.stops[k];
      if (rel <= S.arr + S.dwell) {
        const d = rel - S.arr;
        st.stop = k; st.prev = k - 1; st.dwelling = true; st.s = S.s;
        st.doors = S.dwell > 10 ? doorCurve(d, S.dwell) : 0;
        return st;
      }
      const N = this.stops[k + 1];
      if (rel < N.arr) {
        const T = N.arr - S.arr - S.dwell, dt = rel - S.arr - S.dwell, r = profile(N.s - S.s, T, dt);
        st.stop = k + 1; st.prev = k; st.s = S.s + r.d; st.speed = r.v; st.u = dt / T;
        return st;
      }
    }
    return null;
  }

  active(t: number, out: TrainState[] = [], extra = 40): TrainState[] {
    for (let i = this.firstAfter(t - this.span - extra); i < this.trips.length && this.trips[i].t0 <= t + extra; i++) {
      const s = this.state(i, t, extra);
      if (s) out.push(s);
    }
    return out;
  }

  /** Next trips calling at stop k whose departure is after t. */
  nextAt(k: number, t: number, limit = 2, lead = 0): { trip: number; eta: number }[] {
    const S = this.stops[k], res: { trip: number; eta: number }[] = [];
    for (let i = this.firstAfter(t - S.arr - S.dwell); i < this.trips.length && res.length < limit; i++) {
      const tr = this.trips[i];
      if (k < tr.a || k > tr.b || (k === tr.b && !(k === this.stops.length - 1 && this.after.length > 0))) continue;
      const eta = tr.t0 + S.arr - t;
      if (eta + S.dwell < lead) continue;
      res.push({ trip: i, eta });
    }
    return res;
  }
}

export const doorCloseAt = (dwell: number) => dwell - DOOR_CLOSE_LEAD - DOOR_TIME;
export const DOOR_OPEN_AT = DOOR_OPEN_DELAY;
export function doorCurve(d: number, dwell: number) {
  const c = doorCloseAt(dwell);
  const v = Math.max(0, Math.min(1, (d - DOOR_OPEN_DELAY) / DOOR_TIME, 1 - (d - c) / DOOR_TIME));
  return v * v * (3 - 2 * v);
}

/** Trapezoidal speed profile covering distance D in exactly T seconds. */
export function profile(D: number, T: number, t: number) {
  let a = 1.0;
  // v^2/a - T v + D = 0
  if (T * T < (4 * D) / a * 1.05) a = (4.2 * D) / (T * T);
  const v = (a * T - Math.sqrt(Math.max(0, a * a * T * T - 4 * a * D))) / 2, ta = v / a;
  if (t <= 0) return { d: 0, v: 0 };
  if (t >= T) return { d: D, v: 0 };
  if (t < ta) return { d: 0.5 * a * t * t, v: a * t };
  if (t > T - ta) { const r = T - t; return { d: D - 0.5 * a * r * r, v: a * r }; }
  return { d: v * (t - ta / 2), v };
}
function runOut(t: number) {
  const a = 1, v = 18, ta = v / a;
  return t < ta ? { d: 0.5 * a * t * t, v: a * t } : { d: v * (t - ta / 2), v };
}

export class Network {
  readonly lines: NetLine[];
  readonly stations = new Map<string, NetStation>();
  readonly byCode = new Map<string, NetStation>();
  readonly routes: Route[];
  constructor() {
    const d = raw as unknown as { lines: NetLine[]; stations: NetStation[]; routes: RawRoute[] };
    this.lines = d.lines;
    for (const s of d.stations) { this.stations.set(s.id, { ...s, lines: [] }); }
    for (const s of this.stations.values()) for (const c of s.codes) this.byCode.set(c, s);
    for (const l of this.lines) for (const [id, code] of l.stations) {
      const s = this.stations.get(id); if (!s) continue;
      if (!s.lines.includes(l.id)) s.lines.push(l.id);
      this.byCode.set(code, s);
    }
    this.routes = d.routes.map((r) => new Route(r));
  }
  line(id: string) { return this.lines.find((l) => l.id === id); }
  route(id: string) { return this.routes.find((r) => r.id === id); }
  colorOf(code: string) { return LINE_COLORS[code.slice(0, 2)] ?? '#666666'; }
}
/** One call on a trip's full run, including stations outside the modelled window. */
export interface TripStop { station: string; code: string }

/**
 * Every station a trip serves, in order, ending at its terminus. `first` is the index of route stop 0.
 * Loop services without a named terminus carry on for most of a lap.
 */
export function tripStops(net: Network, r: Route, trip: number): { stops: TripStop[]; first: number; terminus: boolean } {
  const tr = r.trips[trip], line = net.line(r.line);
  const seq = line?.stations ?? [];
  const mk = (code: string): TripStop => ({ code, station: net.byCode.get(code)?.id ?? code });
  const named = (code: string) => net.byCode.get(code)?.name === tr.head;
  const num = (code: string) => Number(code.slice(2));
  const ring = line?.loop ? seq.map((s) => s[1]).filter((c) => num(c) >= 4) : [];
  const branch = line?.loop ? seq.map((s) => s[1]).filter((c) => num(c) < 4) : [];
  const main = line?.loop ? [] : seq.map((s) => s[1]).filter((c) => c.slice(0, 2) === seq[0][1].slice(0, 2));
  const codes = r.stops.map((s) => s.code);
  const last = codes[codes.length - 1], prev = codes[codes.length - 2] ?? r.before[r.before.length - 1] ?? last;
  const ringStep = (a: string, b: string) => { const i = ring.indexOf(a), j = ring.indexOf(b), n = ring.length; return i < 0 || j < 0 ? 0 : (j - i + n) % n <= n / 2 ? 1 : -1; };
  const walk = (from: string, dir: number, to?: string): string[] => {
    if (ring.length) {
      const out: string[] = [];
      let i = ring.indexOf(from);
      if (i < 0) { // on the branch, heading for the junction
        for (const c of branch) if (num(c) > num(from)) out.push(c);
        out.push(ring[0]); i = 0;
      }
      if (from === ring[0] && to && branch.includes(to)) return [...branch].reverse();
      for (let k = 1; k < ring.length; k++) {
        const c = ring[(i + dir * k + ring.length) % ring.length];
        out.push(c);
        if (c === ring[0] && to && branch.includes(to)) { out.push(...[...branch].reverse()); break; }
      }
      return out;
    }
    const i = main.indexOf(from);
    if (i < 0) return [];
    const ahead = dir > 0 ? main.slice(i + 1) : main.slice(0, i).reverse();
    // the Changi Airport branch leaves the East-West Line at Tanah Merah
    const spur = seq.map((s) => s[1]).filter((c) => c.startsWith('CG')), j = ahead.indexOf('EW4');
    if (to && spur.includes(to) && (j >= 0 || from === 'EW4')) return [...ahead.slice(0, j + 1), ...spur];
    return ahead;
  };
  const dir = ring.length ? ringStep(prev, last) || ringStep(last, r.after[0] ?? last) || 1 : Math.sign(num(last) - num(prev)) || 1;
  const head = seq.find(([id]) => net.stations.get(id)?.name === tr.head)?.[1];

  let before: string[] = [];
  if (tr.a === 0) before = ring.length ? r.before : walk(codes[0], -dir).reverse();
  let run = codes.slice(tr.a, tr.b + 1);
  let terminus = true;
  if (head) {
    if (!named(run[run.length - 1])) {
      const more = walk(run[run.length - 1], dir, head), i = more.indexOf(head);
      if (i >= 0 && (tr.b === codes.length - 1 || ring.length)) run = run.concat(more.slice(0, i + 1));
      else { const j = run.indexOf(head); if (j > 0) run = run.slice(0, j + 1); }
    }
  } else if (ring.length) {
    terminus = false;
    run = run.concat(walk(run[run.length - 1], dir).slice(0, 16));
  } else if (tr.b === codes.length - 1) run = run.concat(walk(last, dir));
  return { stops: [...before, ...run].map(mk), first: before.length - tr.a, terminus };
}

export const LINE_COLORS: Record<string, string> = { NS: '#d62821', EW: '#009530', CG: '#009530', NE: '#9c2699', CC: '#f2ad27', DT: '#0354a6', TE: '#9d5b25', BP: '#718472' };

/** 0..1 ridership at timetable second t. */
export function crowding(s: NetStation, t: number) {
  if (!s.crowd) return 0.3;
  const h = (((t / 3600) - 0.5) % 24 + 24) % 24, i = Math.floor(h), f = h - i;
  const v = (k: number) => parseInt(s.crowd![k % 24], 36) / 35;
  return v(i) * (1 - f) + v(i + 1) * f;
}
