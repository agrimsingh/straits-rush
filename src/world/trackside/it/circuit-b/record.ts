// Notes where the kit and the authored stretches draw their barriers, so this system can swap them at runtime.
// Nothing is removed while the kit builds, which keeps the road's baked light as it was.
import type * as THREE from 'three';
import type { Ctx, PathInfo } from '../../ctx';
import type { Geo, V3 } from '../../geo';

export const FLAG = 'it.circuit-b';
export const flag = () => (typeof location === 'undefined' ? '0' : new URLSearchParams(location.search).get(FLAG));
export const wanted = () => typeof document !== 'undefined' && flag() !== '0';

/** Spans of the main route this system dresses. The rest belongs to other authored stretches. */
export const SPANS: [number, number][] = [[0, 780]];
/** Later spans, laid out by `later.ts`. */
export const LATER: [number, number][] = [[3540, 3950], [4370, 4600]];
export const early = (s: number) => SPANS.some(([a, b]) => s >= a && s < b);
export const later = (s: number) => LATER.some(([a, b]) => s >= a && s < b);
/** Where the Flyer loop begins; circuit-c dresses it from here. */
export const FLYER = 3934;
/** Gaps other systems leave: the landing off the water and the start of the home straight. */
export const GAPS: [number, number][] = [[1950, 1990], [4350, 4372]];
const gap = (s: number) => GAPS.some(([a, b]) => s >= a && s < b);
export const mine = (s: number) => early(s) || later(s) || gap(s);
/** True for a branch that leaves and rejoins the main route inside the later spans, and for the Plaza Cut. */
export const mineBranch = (pi: PathInfo) => !!pi.p.branch && pi.p.branch.parent === 0 && (pi.p.id === 'plaza-cut' || (later(pi.p.branch.mainSplitS) && later(pi.p.branch.mainMergeS)));
export const mineRail = (r: { path: number; s0: number; s1: number }) => r.path === 0 && early(r.s0) && early(r.s1);

export interface Station { o: V3; out: V3; v: number }
export interface Edge { kind: string; side: number; st: Station[]; fenced: boolean; signs: boolean; deck?: boolean; path?: number }
/** Crash cushion at the nose of a fork. */
export interface Nose { c: V3; fwd: V3; w: number; s: number; path?: number }
export interface Rail { pts: V3[]; s0: number; s1: number; first: boolean }
export interface Span { side: number; s0: number; s1: number }
/** A race cue: `cell` is its picture in the printed atlas. */
export interface Cue { s: number; side: number; cell: number; path?: number }
export const chevronCell = (dir: number) => (dir > 0 ? 12 : 13);
export const brakeCell = (m: number) => (m >= 150 ? 16 : m >= 100 ? 17 : 18);

const key = (x: number, y: number, z: number) => {
  let h = Math.imul(Math.round(x * 256), 73856093) ^ Math.imul(Math.round(y * 256), 19349663) ^ Math.imul(Math.round(z * 256), 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h >>> 0) * 4096 + (Math.round(x * 64 + z * 16) & 4095);
};

export class Record {
  edges: Edge[] = [];
  rails: Rail[] = [];
  /** Debris fence the track hangs on its walls. */
  fences: Span[] = [];
  cues: Cue[] = [];
  /** The same for the later spans. */
  late = { edges: [] as Edge[], cues: [] as Cue[], noses: [] as Nose[] };
  /** The same for the gaps. */
  gaps = { edges: [] as Edge[], cues: [] as Cue[], noses: [] as Nose[] };
  private marks = new Set<number>();
  private lateMarks = new Set<number>();
  private gapMarks = new Set<number>();
  /** Part of the later spans that lies inside the Flyer loop. */
  private overMarks = new Set<number>();
  private into = this.marks;
  private depth = 0;
  constructor(readonly ctx: Ctx) {}

  private mark(g: Geo, from: number, keep?: (s: number) => boolean) {
    const P = g.pos.a, I = g.idx, pi = this.ctx.paths[0]!;
    let hint = -1;
    for (let i = from; i < I.length; i += 3) {
      const a = I[i]! * 3, b = I[i + 1]! * 3, c = I[i + 2]! * 3;
      const x = (P[a]! + P[b]! + P[c]!) / 3, y = (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3, z = (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3;
      let into = this.into;
      if (keep) {
        let best = Infinity, s = hint;
        const S = pi.p.samples, n = S.length;
        const look = (j: number) => { const q = S[((j % n) + n) % n]!, d = (q.pos.x - x) ** 2 + (q.pos.z - z) ** 2; if (d < best) { best = d; s = q.index; } };
        if (hint >= 0) for (let j = -16; j <= 16; j++) look(hint + j);
        if (best > 900) { best = Infinity; for (let j = 0; j < n; j++) look(j); }
        hint = s;
        if (!keep(S[s]!.s)) continue;
        if (later(S[s]!.s)) into = S[s]!.s >= FLYER && S[s]!.s < 4000 ? this.overMarks : this.lateMarks;
        else if (gap(S[s]!.s)) into = this.gapMarks;
      }
      into.add(key(x, y, z));
    }
  }
  has(x: number, y: number, z: number, late = true, gaps = true) {
    const k = key(x, y, z);
    return this.marks.has(k) || (late && (this.lateMarks.has(k) || (!gaps && this.overMarks.has(k)))) || (late && gaps && this.gapMarks.has(k));
  }

  /** Remember the geometry `draw` makes for the later spans, or for the gaps when `inGap`. */
  lately(draw: () => void, inGap = false) { this.into = inGap ? this.gapMarks : this.lateMarks; try { this.during(draw); } finally { this.into = this.marks; } }
  /** Note the crash cushion of a fork and remember its geometry. */
  nose(pi: PathInfo, n: Nose, draw: () => void) { const g = this.inGap(pi.p.index); (g ? this.gaps : this.late).noses.push({ ...n, path: pi.p.index }); this.lately(draw, g); }
  inGap(path: number) { return this.ctx.paths[path]?.p.id === 'plaza-cut'; }

  private geos() {
    const out: Geo[] = [];
    for (const c of this.ctx.chunks.values()) for (const l of ['solid', 'detail', 'feature', 'sign', 'fence'] as const) if (c[l]) out.push(c[l]!);
    for (const c of this.ctx.lods.values()) out.push(c.far, c.fence);
    return out;
  }

  /** Run `draw` and remember the geometry it makes, now and later in near cells. `keep` limits it to some positions. */
  during<T>(draw: () => T, keep?: (s: number) => boolean): T {
    if (this.depth) return draw();
    const before = new Map(this.geos().map((g) => [g, g.idx.length]));
    const jobs = new Map([...this.ctx.lods.values()].map((c) => [c, c.jobs.length]));
    this.depth++;
    try { return draw(); } finally {
      this.depth--;
      for (const g of this.geos()) { const n = before.get(g) ?? 0; if (g.idx.length > n) this.mark(g, n, keep); }
      for (const c of this.ctx.lods.values()) for (let i = jobs.get(c) ?? 0; i < c.jobs.length; i++) {
        const job = c.jobs[i]!;
        const into = this.into;
        c.jobs[i] = (g) => { const n = g.idx.length; job(g); this.into = into; this.mark(g, n, keep); this.into = this.marks; };
      }
    }
  }

  /** Take over one run of kit barrier. Returns false to leave it alone. */
  edge(e: Edge, draw: () => void): boolean {
    const pi = this.ctx.paths[0]!, L = pi.p.length, a = e.st[0]!.v, b = e.st[e.st.length - 1]!.v;
    const w = (s: number) => ((s % L) + L) % L;
    if (b - a < 1.5) return false;
    if (e.path) { const g = this.inGap(e.path); (g ? this.gaps : this.late).edges.push(e); this.lately(draw, g); return true; }
    const open = b > 4374 ? undefined : GAPS.find(([s0, s1]) => Math.min(b, s1) - Math.max(a, s0) > 2);
    if (open) {
      this.gaps.edges.push(e);
      this.during(draw, (s) => (s >= open[0] && s < open[1]) || later(s));
      return true;
    }
    if (a > 3000) {
      // A run belongs here whole when most of it lies inside; only the run off the bridge is split.
      const span = LATER.find(([s0, s1]) => Math.min(b, s1) - Math.max(a, s0) > 2);
      if (!span) return false;
      this.late.edges.push(e);
      if (a < span[0] - 2 || (a < FLYER && b > FLYER)) this.during(draw, mine); else this.lately(draw);
      return true;
    }
    let any = false, all = true;
    for (let s = a; s <= b + 0.01; s += Math.min(2, b - a)) { if (mine(w(s))) any = true; else all = false; }
    if (!any) return false;
    this.edges.push(e);
    this.during(draw, all ? undefined : mine);
    return true;
  }

  /** Take over a run of an authored stretch drawn into the kit. */
  take(e: Edge, draw: () => void) { this.edges.push(e); this.during(draw); }
}

const records = new WeakMap<Ctx, Record>();
let latest: Record | null = null;

/** The record of a kit being built, or null when this system is off. */
export function recordOf(ctx: Ctx): Record | null {
  if (ctx.track.id !== 'marina-night' || !ctx.hero?.whole || ctx.tier < 1 || !ctx.opts.inCity || !wanted()) return null;
  let r = records.get(ctx);
  if (!r) records.set(ctx, (r = latest = new Record(ctx)));
  return r;
}
export const lastRecord = () => latest;

/** Run `draw`, remembering its geometry when `on`. */
export function noted(ctx: Ctx, on: boolean, draw: () => void, keep?: (s: number) => boolean) {
  const r = on ? recordOf(ctx) : null;
  if (r) r.during(draw, keep); else draw();
}

/** Run `draw`, which makes a race cue, and take that cue over inside this system's spans. */
export function notedCue(ctx: Ctx, s: number, side: number, cell: number, draw: () => void, on = true) {
  const r = on ? recordOf(ctx) : null, L = ctx.paths[0]?.p.length ?? 1, w = ((s % L) + L) % L;
  if (!r || !mine(w) || gap(w)) { draw(); return; }
  if (later(w)) {
    if (!r.late.cues.some((c) => !c.path && c.side === side && Math.abs(c.s - w) < 4)) r.late.cues.push({ s: w, side, cell });
    r.lately(draw); return;
  }
  if (!r.cues.some((c) => c.side === side && Math.abs(c.s - w) < 4)) r.cues.push({ s: w, side, cell });
  r.during(draw);
}

/** Take over a race cue on the main route or on a branch inside the later spans. */
export function notedOn(ctx: Ctx, pi: PathInfo, s: number, side: number, cell: number, draw: () => void) {
  if (pi.p.index === 0) { notedCue(ctx, s, side, cell, draw); return; }
  const r = mineBranch(pi) ? recordOf(ctx) : null;
  if (!r) { draw(); return; }
  const g = r.inGap(pi.p.index);
  (g ? r.gaps : r.late).cues.push({ s, side, cell, path: pi.p.index });
  r.lately(draw, g);
}

/** Hide kit geometry that would double a cue of the later spans. */
export function hiddenLate(ctx: Ctx, on: boolean, draw: () => void) {
  const r = on ? recordOf(ctx) : null;
  if (r) r.lately(draw); else draw();
}

/** An authored stretch built into meshes of its own. */
export interface Host {
  /** Vertex ranges [first, end) of each mesh that belong to barriers and cues. */
  ranges: Map<THREE.BufferGeometry, [number, number][]>;
  cues: Cue[];
  /** Point `e` metres outside the edge. */
  out(s: number, side: number, e: number): V3;
  /** Set for the causeway: its walled runs, the rise of its hop and the light on each wall. */
  deck?: { runs: { side: number; s0: number; s1: number }[]; rise(s: number): number; light(s: number, side: number): number };
}
export const hosts = new Set<Host>();

/** Collects the vertex ranges drawn by chosen calls into a set of buffers. */
export class Ranges<B extends { n: number }> {
  readonly of = new Map<B, [number, number][]>();
  constructor(private bufs: () => B[]) {}
  during(draw: () => void) {
    const before = new Map(this.bufs().map((b) => [b, b.n]));
    draw();
    for (const b of this.bufs()) {
      const a = before.get(b) ?? 0;
      if (b.n > a) { const l = this.of.get(b) ?? []; l.push([a, b.n]); this.of.set(b, l); }
    }
  }
  /** Ranges inside one buffer merged from `list`. */
  merged(list: B[]): [number, number][] {
    const out: [number, number][] = [];
    let at = 0;
    for (const b of list) { for (const [x, y] of this.of.get(b) ?? []) out.push([at + x, at + y]); at += b.n; }
    return out;
  }
}
