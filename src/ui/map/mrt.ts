/**
 * MRT network for the map: built-in lines and timetable derived offline from rail and schedule data,
 * merged with the live 'transit' service when present.
 */
import data from './data/mrt.json';
import type { TransitView } from '../api';
import { along, clamp, cumulative, headingOf, project, type Along, type Line } from './geom';

export interface MrtLine { id: string; name: string; color: string; text: string }
export interface Station { id: string; name: string; codes: string[]; lines: string[]; x: number; z: number; sx: number; sz: number; exits: { id: string; x: number; z: number; y?: number; heading?: number }[]; liveId?: string; interior?: boolean; crowding?: number }
export interface Route { line: string; stops: number[]; g: Float32Array; c: Float32Array; at: number[]; sg: Float32Array; sc: Float32Array; sat: number[]; run: number[]; dwell: number; perHour: number[]; to: [string, string]; deps: Float32Array; offs: [number[], number[]]; total: number }
export interface Train { id: string; line: string; x: number; z: number; heading: number; sx: number; sz: number; sheading: number; next: Station | null; to?: string }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ORDER = data.lines.map((l) => l[0]);
const codeKey = (c: string) => { const i = ORDER.indexOf(c.slice(0, 2)); return (i < 0 ? 9 : i) * 1000 + (parseInt(c.slice(2)) || 0); };
const NAMES: [RegExp, string][] = [[/north.?south|^nsl?$/i, 'NS'], [/east.?west|^ewl?$|^cg$/i, 'EW'], [/north.?east|^nel?$/i, 'NE'], [/circle|^ccl?|^cel?$/i, 'CC'], [/downtown|^dtl?$/i, 'DT'], [/thomson|^te?l?$/i, 'TE']];
export const lineId = (s: string) => NAMES.find(([r]) => r.test(s))?.[1] ?? s;
export const SCHEMATIC_UNIT = 200;

/** Hand-tuned octilinear layout, in grid units (y down). */
const LAYOUT: Record<string, [number, number]> = {
  Newton: [1, -3], Orchard: [-2, 0], Somerset: [0.5, 0], 'Dhoby Ghaut': [3, 0], 'City Hall': [5, 3], 'Raffles Place': [5, 6], 'Marina Bay': [6.5, 11.5], 'Marina South Pier': [8.5, 13.5],
  Kallang: [10, -2], Lavender: [9, -1], Bugis: [8, 0], 'Tanjong Pagar': [2.5, 8.5], 'Outram Park': [0, 8.5], 'Tiong Bahru': [-3, 8.5], Redhill: [-6, 8.5],
  HarbourFront: [-4, 12], Chinatown: [2, 6], 'Clarke Quay': [3, 3], 'Little India': [5, -2], 'Farrer Park': [6, -3.5],
  'Bras Basah': [5.5, 0.8], Esplanade: [7.5, 2], Promenade: [9.5, 3], 'Nicoll Highway': [12, 1.5], Stadium: [14, -0.5], Mountbatten: [15.5, -2], Dakota: [16.5, -3],
  'Telok Blangah': [-6.5, 12], Keppel: [-1, 12], Cantonment: [2, 12], 'Prince Edward Road': [4.5, 12.5], Bayfront: [9, 6.5],
  Rochor: [6.8, -1.6], Downtown: [7, 8.5], 'Telok Ayer': [4, 7.5], 'Fort Canning': [1.2, 3.5], Bencoolen: [4.3, 0.6], 'Jalan Besar': [8, -3], Bendemeer: [9, -4],
  'Orchard Boulevard': [-4, 0.5], 'Great World': [-2.5, 3], Havelock: [-2, 6], Maxwell: [1.8, 10], 'Shenton Way': [4.5, 10], 'Gardens by the Bay': [11.5, 10.5], 'Tanjong Rhu': [13.5, 5], 'Katong Park': [15.5, 3],
};
/** Specific bends: which leg comes first. */
function bend(ax: number, az: number, bx: number, bz: number): number[] {
  const dx = bx - ax, dz = bz - az, adx = Math.abs(dx), adz = Math.abs(dz);
  if (adx < 1e-3 || adz < 1e-3 || Math.abs(adx - adz) < 1e-3) return [];
  const d = Math.min(adx, adz), sx = Math.sign(dx) * d, sz = Math.sign(dz) * d;
  return [bx - sx, bz - sz];
}

export class Network {
  lines = new Map<string, MrtLine>();
  stations: Station[];
  routes: Route[];
  private byKey = new Map<string, Station>();
  live = false;

  constructor() {
    for (const [id, name, color, text] of data.lines) this.lines.set(id, { id, name, color, text });
    this.stations = (data.st as { n: string; c: string; p: number[]; e?: string }[]).map((s) => {
      const codes = s.c.split(' '), L = LAYOUT[s.n] ?? [s.p[0] / 400 + 5, s.p[1] / 400 + 5];
      return { id: slug(s.n), name: s.n, codes, lines: [...new Set(codes.map((c) => lineId(c.slice(0, 2))))], x: s.p[0], z: s.p[1], sx: L[0] * SCHEMATIC_UNIT, sz: L[1] * SCHEMATIC_UNIT,
        exits: (s.e ? s.e.split(' ') : []).map((e) => { const [id, x, z] = e.split(':'); return { id, x: +x, z: +z }; }) };
    });
    for (const s of this.stations) this.key(s);
    this.routes = data.r.map((r, i) => this.route(r.l, r.s, Float32Array.from(r.g), r.a, r.t, r.d, r.h, r.to as [string, string], i));
  }
  private key(s: Station) { this.byKey.set(s.id, s); this.byKey.set(s.name.toLowerCase(), s); for (const c of s.codes) this.byKey.set(c, s); }

  station(k: string | null | undefined): Station | undefined {
    if (!k) return undefined;
    return this.byKey.get(k) ?? this.byKey.get(k.toLowerCase()) ?? this.byKey.get(slug(k.replace(/\s*mrt( station)?$/i, ''))) ?? this.byKey.get(k.toUpperCase().split(/[/_ ]/)[0]);
  }
  line(id: string): MrtLine { return this.lines.get(id) ?? { id, name: id, color: '#6E8270', text: '#FFFFFF' }; }
  lineOfCode(c: string) { return this.line(lineId(c.replace(/[0-9].*$/, ''))); }

  private route(line: string, stops: number[], g: Float32Array, idx: number[], run: number[], dwell: number, perHour: number[], to: [string, string], seed: number): Route {
    const c = cumulative(g), at = idx.map((i) => c[i]);
    const pts: number[] = [], sidx: number[] = [];
    stops.forEach((s, i) => {
      const S = this.stations[s];
      if (i) { const A = this.stations[stops[i - 1]]; const fwd = stops[i - 1] < s; const m = fwd ? bend(A.sx, A.sz, S.sx, S.sz) : bend(S.sx, S.sz, A.sx, A.sz); pts.push(...m); }
      sidx.push(pts.length / 2); pts.push(S.sx, S.sz);
    });
    const sg = Float32Array.from(pts), sc = cumulative(sg), sat = sidx.map((i) => sc[i]);
    const cum = (r: number[]) => { const o = [0]; for (const v of r) o.push(o[o.length - 1] + dwell + v); return o; };
    const offs: [number[], number[]] = [cum(run), cum([...run].reverse())];
    const deps: number[] = [];
    let t = 5 * 3600 + 1200 + (seed * 97) % 240;
    while (t < 24.5 * 3600) {
      const n = perHour[clamp(Math.floor(t / 3600) - 5, 0, perHour.length - 1)] ?? 0;
      if (n > 0) { deps.push(t); t += 3600 / Math.max(n, 6); } else t += 300;
    }
    return { line, stops, g, c, at, sg, sc, sat, run, dwell, perHour, to, deps: Float32Array.from(deps), offs, total: offs[0][run.length] + dwell };
  }

  /** Timetables run past midnight. */
  clockTime(t: number) { t = ((t % 86400) + 86400) % 86400; return t < 3 * 3600 ? t + 86400 : t; }

  merge(v: TransitView) {
    let lines: ReturnType<TransitView['lines']> = [], sts: ReturnType<TransitView['stations']> = [];
    try { lines = v.lines?.() ?? []; sts = v.stations?.() ?? []; } catch { return; }
    const fresh: typeof lines = [];
    for (const l of lines) {
      const id = lineId(l.id) !== l.id ? lineId(l.id) : lineId(l.name);
      this.alias.set(l.id, id);
      const cur = this.lines.get(id);
      if (!cur) { this.lines.set(id, { id, name: l.name, color: l.color || '#9FB3B5', text: '#FFFFFF' }); fresh.push(l); }
      else if (l.color && /^#[0-9a-f]{6}$/i.test(l.color)) cur.color = l.color;
    }
    for (const s of sts) {
      const ls = [...new Set((s.lines ?? []).map((l) => this.alias.get(l) ?? lineId(l)))];
      let st = this.station(s.id) ?? this.station(s.name) ?? s.codes?.map((c) => this.byKey.get(c)).find(Boolean);
      if (!st) {
        if (!s.pos) continue;
        const codes = [...(s.codes ?? [])].sort((a, b) => codeKey(a) - codeKey(b));
        st = { id: slug(s.name || s.id), name: s.name, codes, lines: ls, x: s.pos.x, z: s.pos.z, sx: s.pos.x / 2 + 1000, sz: s.pos.z / 2 + 1000, exits: [] };
        this.stations.push(st); this.key(st);
      }
      st.liveId = s.id; this.byKey.set(s.id, st);
      st.interior = s.interior; st.crowding = s.crowding;
      const exits = (s.exits ?? []).filter((e: any) => e.pos && e.open !== false && e.kind !== 'link');
      if (exits.length) st.exits = exits.map((e) => ({ id: e.id, x: e.pos.x, z: e.pos.z, y: e.pos.y, heading: e.heading }));
    }
    for (const l of fresh) {
      if (!l.points?.length || l.points.length < 2) continue;
      const g = Float32Array.from(l.points.flatMap((p) => [p.x, p.z])), c = cumulative(g);
      const on = this.stations.map((s, i) => ({ s, i, p: project(g, c, s.x, s.z) })).filter((o) => o.s.lines.includes(this.alias.get(l.id) ?? lineId(l.id))).sort((a, b) => a.p.s - b.p.s);
      if (on.length < 2) continue;
      const r = this.route(this.alias.get(l.id) ?? l.id, on.map((o) => o.i), g, on.map((o) => o.p.i), on.slice(1).map((o, i) => 30 + (o.p.s - on[i].p.s) / 14), 30, data.r[0].h, [on[on.length - 1].s.name, on[0].s.name], 3);
      r.at = on.map((o) => o.p.s); this.routes.push(r);
    }
  }
  private alias = new Map<string, string>();

  /** Trains now, live when the service reports any. */
  trains(t: number, v?: TransitView): Train[] {
    this.live = false;
    let list: ReturnType<NonNullable<TransitView['trains']>> | undefined;
    try { list = v?.trains?.(); } catch { list = undefined; }
    const out: Train[] = [];
    const covered = new Set<string>();
    if (list?.length) {
      this.live = true;
      const a: Along = { x: 0, z: 0, dx: 0, dz: 0, i: 0 };
      for (const tr of list) {
        const line = this.alias.get(tr.line) ?? lineId(tr.line); covered.add(line);
        const next = this.station(tr.next) ?? null;
        let best: Route | null = null, bd = Infinity, bs = 0;
        for (const r of this.routes) if (r.line === line && (!next || r.stops.some((i) => this.stations[i] === next))) { const p = project(r.g, r.c, tr.pos.x, tr.pos.z); if (p.d < bd) { bd = p.d; best = r; bs = p.s; } }
        let sx = NaN, sz = NaN, sh = 0;
        if (best) { const [k, f] = segAt(best.at, bs); along(best.g, best.c, bs, a); const rev = Math.cos(headingOf(a.dx, a.dz) - tr.heading) < 0; along(best.sg, best.sc, best.sat[k] + (best.sat[k + 1] - best.sat[k]) * f, a); sx = a.x; sz = a.z; sh = headingOf(a.dx, a.dz) + (rev ? Math.PI : 0); }
        out.push({ id: tr.id, line, x: tr.pos.x, z: tr.pos.z, heading: tr.heading, sx, sz, sheading: sh, next, to: (tr as any).headsign });
      }
    }
    const clock = this.clockTime(t), a: Along = { x: 0, z: 0, dx: 0, dz: 0, i: 0 };
    this.routes.forEach((r, ri) => {
      if (covered.has(r.line)) return;
      const n = r.stops.length - 1;
      for (let dir = 0; dir < 2; dir++) {
        const cc = clock - dir * 83 - r.total / 2;
        for (let d = lower(r.deps, cc - r.total); d < r.deps.length && r.deps[d] <= cc; d++) {
          const u = cc - r.deps[d];
          let k = Math.min(n - 1, Math.max(0, lower(r.offs[dir], u + 1e-6) - 1));
          const w = u - r.offs[dir][k] - r.dwell;
          let f = w <= 0 ? 0 : ease(clamp(w / r.run[dir ? n - 1 - k : k], 0, 1));
          let nk = k + 1;
          if (dir) { k = n - 1 - k; f = 1 - f; nk = k; }
          const o = place(r.g, r.c, r.at, k, f, a);
          const x = o.x, z = o.z, h = headingOf(o.dx, o.dz) + dir * Math.PI;
          place(r.sg, r.sc, r.sat, k, f, a);
          out.push({ id: `${ri}:${dir}:${d}`, line: r.line, x, z, heading: h, sx: a.x, sz: a.z, sheading: headingOf(a.dx, a.dz) + dir * Math.PI, next: this.stations[r.stops[nk]], to: r.to[dir] });
        }
      }
    });
    return out;
  }
  /** Next departures from a station: seconds to arrival per line and direction. */
  departures(s: Station, t: number, v?: TransitView): { line: string; to: string; eta: number }[] {
    const si = this.stations.indexOf(s), clock = this.clockTime(t), out: { line: string; to: string; eta: number }[] = [];
    let live: ReturnType<NonNullable<TransitView['trains']>> | undefined;
    try { live = v?.trains?.(); } catch { live = undefined; }
    const served = new Set<string>();
    const arrivals = (v as any)?.arrivals;
    if (s.liveId && typeof arrivals === 'function') {
      try {
        for (const a of arrivals.call(v, s.liveId, 24) ?? []) {
          if (!Number.isFinite(a?.eta)) continue;
          const line = this.alias.get(a.line) ?? lineId(a.line), to = String((!/wise$/i.test(a.headsign ?? '') && a.headsign) || this.station(a.next)?.name || a.headsign || this.line(line).name);
          served.add(line);
          if (!out.some((o) => o.line === line && o.to === to)) out.push({ line, to, eta: Math.max(0, a.eta) });
        }
      } catch { /* fall through to estimates */ }
    }
    for (const r of this.routes) {
      const i = r.stops.indexOf(si); if (i < 0 || served.has(r.line)) continue;
      const n = r.stops.length - 1;
      for (let dir = 0; dir < 2; dir++) {
        const k = dir ? n - i : i;
        if (k === n) continue;
        const to = /wise$/i.test(r.to[dir]) ? this.stations[r.stops[i + (dir ? -1 : 1)]].name : r.to[dir];
        if (out.some((o) => o.line === r.line && o.to === to)) continue;
        if (live?.length && live.some((tr) => (this.alias.get(tr.line) ?? lineId(tr.line)) === r.line)) {
          let eta = Infinity;
          for (const tr of live) {
            if ((this.alias.get(tr.line) ?? lineId(tr.line)) !== r.line) continue;
            const nx = this.station(tr.next); if (!nx) continue;
            const p = project(r.g, r.c, tr.pos.x, tr.pos.z), ni = r.stops.indexOf(this.stations.indexOf(nx));
            if (ni < 0 || p.d > 150) continue;
            const going = r.at[ni] >= p.s ? 0 : 1;
            if (going !== dir) continue;
            const rem = dir ? p.s - r.at[i] : r.at[i] - p.s;
            if (rem > -20) eta = Math.min(eta, Math.max(0, rem) / Math.max(8, tr.speed || 12) + Math.abs(ni - i) * r.dwell);
          }
          if (eta < Infinity) out.push({ line: r.line, to, eta });
          continue;
        }
        const off = r.offs[dir][k];
        const cc = clock - dir * 83 - r.total / 2, d = lower(r.deps, cc - off - r.dwell * 0.5);
        if (d < r.deps.length) { const eta = Math.max(0, r.deps[d] + off - cc); if (eta < 1800) out.push({ line: r.line, to, eta }); }
      }
    }
    return out.sort((a, b) => ORDER.indexOf(a.line) - ORDER.indexOf(b.line));
  }
}

const place = (g: Line, c: Line, at: number[], k: number, f: number, a: Along) => along(g, c, at[k] + (at[k + 1] - at[k]) * f, a);
/** Lower bound: first index with value >= v. */
function lower(a: ArrayLike<number>, v: number) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
/** Accelerate, cruise, brake. */
function ease(f: number) { const r = 0.22, v = 1 / (1 - r); if (f < r) return (v * f * f) / (2 * r); if (f > 1 - r) return 1 - (v * (1 - f) ** 2) / (2 * r); return v * (f - r / 2); }
function segAt(at: number[], s: number): [number, number] {
  const k = clamp(lower(at, s) - 1, 0, at.length - 2);
  return [k, clamp((s - at[k]) / (at[k + 1] - at[k] || 1), 0, 1)];
}
