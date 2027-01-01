// Stage 1 of compilation: centre lines, attributes and elevation.
import { buildCurve, projectNear, rotateCurve, type CtrlPt, type Curve } from './curve';
import type { BranchDef, ControlPoint, ControlPointDef, EdgeType, Loc, PathAttrs, PathDef, RangeDef, Sided, TrackSpec, TrackKind, TrackSurface } from './def';
import { blur, clamp, DEG, lerp, mod, smoothstep } from './math';
import { lowWaterLimit, terrainProfile, type TerrainProfile, type DeckHeightFn } from './terrain';
import { fillHit, frameX, frameZ, frames, makeFrame, segT, Strip, tangents, type Hit } from './surface';
import type { TrackIssue } from './types';

export interface CompileOptions {
  /** Sample spacing in metres. Default 2.5. */
  spacing?: number;
  /** Terrain/street height. `lift` values and unkeyed stretches follow it; absolute `y` is re-based. */
  groundHeight?: (x: number, z: number) => number;
  /** Road/bridge deck heights. `road` and `bridge` stretches on terrain-following paths never sit below them. */
  deckHeight?: DeckHeightFn;
  /** True over open water; ground there is bridged by interpolation. */
  overWater?: (x: number, z: number) => boolean;
  /** Id of the building occupying a point, if known. Used to warn about intrusions into the road. */
  buildingAt?: (x: number, y: number, z: number) => string | null | undefined;
  /** World collider (e.g. a landmark podium) touching a disc of `radius` standing at a point. Used to warn about intrusions. */
  colliderAt?: (x: number, y: number, z: number, radius: number) => { id: string; part?: string } | null | undefined;
  /** Natural glide ratio used for warnings and steep-glide limits. Default 12. */
  glideRatio?: number;
  /** Water level of the host world. Default: the track's waterY. */
  waterLevel?: number;
  /** Skip racing lines, auto features and corners (enough for clearance masks). */
  geometryOnly?: boolean;
  /** Bake AI racing lines. Default true. */
  lines?: boolean;
}

/** Metres of drivable runoff beyond a supported `verge` edge. */
export const VERGE_RUNOFF = 6;

export const isAir = (k: TrackKind) => k === 'gap' || k === 'glide' || k === 'rail' || k === 'scripted';
export const side = <T>(v: Sided<T> | undefined, left: boolean): T | undefined => (Array.isArray(v) ? v[left ? 0 : 1] : (v as T | undefined));

export function surfaceFactor(s: TrackSurface): number {
  switch (s) {
    case 'dirt': return 0.75;
    case 'grass': return 0.55;
    case 'sand': return 0.35;
    case 'kerb': return 0.98;
    case 'water': return 1;
    default: return 1;
  }
}

export function normPoint(p: ControlPoint): ControlPointDef {
  if (!Array.isArray(p)) return p;
  return p.length === 2 ? { x: p[0], z: p[1] } : { x: p[0], y: p[1], z: p[2] };
}

export interface Layout {
  def: TrackSpec;
  opts: CompileOptions;
  strips: Strip[];
  byId: Map<string, Strip>;
  issues: TrackIssue[];
  branches: (Junction | null)[];
  ground: (x: number, z: number) => number;
  rebaseDy: (x: number, z: number, water?: boolean) => number;
  waterY: number;
}

export interface Junction {
  def: BranchDef;
  parent: Strip;
  toParent: Strip;
  splitS: number;
  mergeS: number;
  fromOffset: number;
  toOffset: number;
  side: 1 | -1;
  /** Branch s where its centre leaves / re-enters the parent. */
  clearS: number;
  rejoinS: number;
}

export function warn(L: Layout, code: string, message: string, st?: Strip, s?: number) {
  L.issues.push({ level: 'warn', code, message, path: st?.index, s: s === undefined ? undefined : Math.round(s) });
}

export function getStrip(L: Layout, id?: string): Strip {
  const st = L.byId.get(id ?? 'main');
  if (!st) throw new Error(`track ${L.def.id}: unknown path "${id}"`);
  return st;
}

function resolveRaw(L: Layout, st: Strip, loc: Loc, hint?: number): number {
  if (typeof loc === 'number') return loc;
  if (typeof loc === 'string') {
    const a = st.anchors[loc];
    if (a === undefined) throw new Error(`track ${L.def.id}: unknown anchor "${loc}" on path "${st.id}"`);
    return a;
  }
  if (Array.isArray(loc)) {
    if (hint !== undefined && !st.closed) {
      const s = projectNear(st.x, st.z, false, st.sp, st.length, loc[0], loc[1], hint + st.length / 2, st.length / 2);
      return s;
    }
    if (hint !== undefined && st.closed) {
      // Prefer the first close approach after the hint.
      const any = projectNear(st.x, st.z, true, st.sp, st.length, loc[0], loc[1]);
      return any < hint - 1e-6 ? any + st.length : any;
    }
    return projectNear(st.x, st.z, st.closed, st.sp, st.length, loc[0], loc[1]);
  }
  const base = loc.frac !== undefined ? loc.frac * st.length : loc.at !== undefined ? resolveRaw(L, st, loc.at, hint) : (hint ?? 0);
  return base + (loc.plus ?? 0);
}
export const resolve = (L: Layout, st: Strip, loc: Loc) => st.wrap(resolveRaw(L, st, loc));

/** Like resolveSpan, but a span crossing the start line yields two pieces. */
export function resolveSpans(L: Layout, st: Strip, from: Loc, to: Loc): [number, number][] {
  if (st.closed) {
    const a = st.wrap(resolveRaw(L, st, from));
    const b = resolveRaw(L, st, to, a);
    const w = mod(b, st.length);
    if ((b < a || b > st.length + 1e-6) && w > 1e-6 && w < a && !(Math.abs(b) < 1e-6 && typeof to !== 'number')) {
      // A span just short of a full lap is far more likely written backwards than meant to wrap.
      if (st.length - a + w > st.length * 0.8) {
        warn(L, 'span-reversed', `span ${Math.round(a)}..${Math.round(w)} would cover most of the lap; treated as ${Math.round(w)}..${Math.round(a)} (swap from and to)`, st, w);
        return [[w, a]];
      }
      const out: [number, number][] = [];
      if (st.length - a > 1) out.push([a, st.length]);
      if (w > 1) out.push([0, w]);
      return out;
    }
  }
  return [resolveSpan(L, st, from, to)];
}

/** Resolve a span. Closed spans crossing s=0 are clipped with a warning. */
export function resolveSpan(L: Layout, st: Strip, from: Loc, to: Loc): [number, number] {
  const a = st.wrap(resolveRaw(L, st, from));
  let b = resolveRaw(L, st, to, a);
  if (st.closed) {
    if (Math.abs(b - st.length) < 1e-6 || (b >= 0 && b < 1e-6 && a > 0 && typeof to !== 'number')) b = st.length;
    else if (b < a || b > st.length + 1e-6) {
      const w = mod(b, st.length);
      if (w < 1e-6 && b > a) b = st.length;
      else if (w >= a) b = w;
      else {
        warn(L, 'span-wraps', `span ${Math.round(a)}..${Math.round(w)} crosses the start line and was clipped; move def.start`, st, a);
        b = st.length;
      }
    }
  } else b = clamp(b, 0, st.length);
  return [a, Math.max(a, b)];
}

interface Key { s: number; v: number; /** Ground under the key and how strongly (0..1) it follows terrain. */ g?: number; f?: number }

/** How far the ground departs from the straight line between two keys. Zero on even or planar ground. */
function groundDev(A: Key, B: Key, u: number, g: number): number {
  const w = lerp(A.f ?? 0, B.f ?? 0, u);
  return w > 0 && A.g !== undefined && B.g !== undefined ? w * (g - lerp(A.g, B.g, u)) : 0;
}

function interpKeys(keys: Key[], st: Strip, fallback: number, out: Float64Array, i0 = 0, i1 = st.n - 1, loop = st.closed) {
  if (!keys.length) {
    for (let i = i0; i <= i1; i++) out[i] = fallback;
    return;
  }
  const ks = keys.slice().sort((a, b) => a.s - b.s);
  const m = ks.length;
  let k = 0;
  for (let i = i0; i <= i1; i++) {
    const s = i * st.sp;
    while (k < m && ks[k].s <= s) k++;
    if (m === 1) { out[i] = ks[0].v; continue; }
    if (k === 0 || k === m) {
      if (loop) {
        const A = ks[m - 1], B = ks[0];
        const span = B.s + st.length - A.s || 1;
        const u = (k === 0 ? s + st.length : s) - A.s;
        out[i] = lerp(A.v, B.v, u / span);
      } else out[i] = k === 0 ? ks[0].v : ks[m - 1].v;
      continue;
    }
    const A = ks[k - 1], B = ks[k];
    out[i] = lerp(A.v, B.v, (s - A.s) / (B.s - A.s || 1));
  }
}

const tmpF = makeFrame();
function makeHit(st: Strip): Hit { return { st, i: 0, t: 0, s: 0, d: 0, y: 0, out: 0 }; }
const tmpH = makeHit(null as unknown as Strip);

/** Find the parent surface under a point, searching around s. */
export function onStrip(st: Strip, s: number, win: number, x: number, z: number, h: Hit = tmpH): Hit | null {
  const c = Math.floor(st.wrap(s) / st.sp);
  const w = Math.ceil(win / st.sp);
  for (let q = 0; q <= w * 2; q++) {
    const off = q % 2 ? (q + 1) >> 1 : -(q >> 1);
    let i = c + off;
    if (st.closed) i = mod(i, st.n);
    else if (i < 0 || i >= st.segs) continue;
    const t = segT(st, i, x, z);
    if (t >= 0) return fillHit(st, i, t, x, z, h);
  }
  return null;
}

const BRANCH_WIDTH = { split: 11, skill: 6, boost: 8, secret: 6 };

export function buildLayout(def: TrackSpec, opts: CompileOptions): Layout {
  const baseY = def.baseY ?? 4;
  const defWater = def.waterY ?? 1;
  const rebase = def.rebase !== false;
  const L: Layout = {
    def, opts, strips: [], byId: new Map(), issues: [], branches: [],
    ground: opts.groundHeight ? (x, z) => { const g = opts.groundHeight!(x, z); return Number.isFinite(g) ? g : baseY; } : () => baseY,
    waterY: rebase && opts.waterLevel !== undefined ? opts.waterLevel : defWater,
    rebaseDy: (x, z, water) => {
      if (!rebase) return 0;
      if (water) return opts.waterLevel !== undefined ? opts.waterLevel - defWater : 0;
      if (!opts.groundHeight) return 0;
      // Terrain under water may be a riverbed; treat it as shore level.
      const g = L.ground(x, z);
      return g < lowWaterLimit(L.waterY, baseY + L.waterY - defWater) || opts.overWater?.(x, z) ? 0 : g - baseY;
    },
  };
  const sp = opts.spacing ?? 2.5;
  const closed = def.closed !== false;
  const main: PathDef = Array.isArray(def.main) ? { points: def.main } : def.main;
  const pts = (main?.points ?? []).map(normPoint);
  if (pts.length < (closed ? 3 : 2)) throw new Error(`track ${def.id}: main path needs at least ${closed ? 3 : 2} points`);
  if (closed) {
    const a = pts[0], b = pts[pts.length - 1];
    if (Math.hypot(a.x - b.x, a.z - b.z) < 0.5) pts.pop();
  }
  const smooth = { ...def.smooth, ...main.smooth };
  const curve = buildCurve(pts, { closed, spacing: sp, smooth });
  if (closed && def.start !== undefined) {
    const tmp = new Strip(0, 'main', true, curve.length, curve.spacing, curve.x, curve.z);
    pts.forEach((p, i) => p.id && (tmp.anchors[p.id] = curve.ctrlS[i]));
    rotateCurve(curve, tmp.wrap(resolveRaw(L, tmp, def.start)));
  }
  const st = addStrip(L, 'main', curve, pts, 0);
  L.branches.push(null);
  applyAttrs(L, st, main, pts, curve.ctrlS, {}, smooth.autoBank ?? 6, smooth.verticalSmooth ?? 30);

  for (const b of def.branches ?? []) addBranch(L, b, sp);
  for (const s of L.strips) {
    // Keep the inside of tight bends from folding.
    for (let i = 0; i < s.n; i++) {
      const k = s.kappa[i];
      const R = 1 / Math.max(Math.abs(k), 1e-4);
      const arr = k > 0 ? s.shL : s.shR;
      if (s.hw[i] + arr[i] > R * 0.8) arr[i] = Math.max(0, R * 0.8 - s.hw[i]);
    }
    blur(s.shL, 2, s.closed, 1);
    blur(s.shR, 2, s.closed, 1);
  }
  return L;
}

function addStrip(L: Layout, id: string, c: Curve, pts: ControlPointDef[], off: number): Strip {
  const st = new Strip(L.strips.length, id, c.closed, c.length, c.spacing, c.x, c.z);
  frames(st);
  pts.forEach((p, i) => { if (p.id) st.anchors[p.id] = c.ctrlS[i + off]; });
  for (let i = 0; i < st.n; i++) st.mainS[i] = i * st.sp;
  L.strips.push(st);
  L.byId.set(id, st);
  return st;
}

type R = Omit<RangeDef, 'path'>;

function featureRanges(def: TrackSpec, id: string): R[] {
  const out: R[] = [];
  const add = (list: { path?: string; from: Loc; to: Loc }[] | undefined, kind: TrackKind) => {
    for (const r of list ?? []) if ((r.path ?? 'main') === id) out.push({ from: r.from, to: r.to, kind });
  };
  add(def.water, 'water');
  add(def.gaps, 'gap');
  add(def.glides, 'glide');
  add(def.transfers, 'scripted');
  return out;
}

function kindEdge(k: TrackKind): EdgeType {
  return isAir(k) ? 'drop' : 'wall';
}
function kindShoulder(k: TrackKind): number {
  return k === 'road' ? 2 : 0;
}

function applyAttrs(
  L: Layout, st: Strip, path: Partial<PathDef>, pts: ControlPointDef[], ctrlS: number[],
  pre: PathAttrs & { y0?: number; y1?: number }, autoBank: number, vSmooth: number,
) {
  const def = L.def;
  const isBranch = st.index > 0;
  const dflt: PathAttrs = isBranch ? { ...pre, ...path.defaults } : { ...def.defaults, ...path.defaults };
  const n = st.n;
  const order = pts.map((_, i) => i).sort((a, b) => ctrlS[a] - ctrlS[b]);

  const sticky = <T>(get: (a: PathAttrs) => T | undefined): (T | undefined)[] => {
    const arr = new Array<T | undefined>(n).fill(undefined);
    let cur: T | undefined;
    if (st.closed) for (const i of order) { const v = get(pts[i]); if (v !== undefined) cur = v; }
    let k = 0;
    for (let i = 0; i < n; i++) {
      while (k < order.length && ctrlS[order[k]] <= (i + 0.5) * st.sp) {
        const v = get(pts[order[k++]]);
        if (v !== undefined) cur = v;
      }
      arr[i] = cur;
    }
    return arr;
  };
  const ranges = [...(path.ranges ?? []), ...(def.ranges ?? []).filter((r) => (r.path ?? 'main') === st.id), ...featureRanges(def, st.id)].flatMap((r) => {
    const parts = r.kind && isAir(r.kind) ? [resolveSpan(L, st, r.from, r.to)] : resolveSpans(L, st, r.from, r.to);
    return parts.map(([a, b], q) => ({ r, a, b, i0: Math.round(a / st.sp), i1: Math.round(b / st.sp), openA: q > 0, openB: q < parts.length - 1 }));
  });
  const each = (rg: { i0: number; i1: number }, f: (i: number) => void) => {
    const end = rg.i1 >= st.segs && !st.closed ? n : Math.min(rg.i1, n);
    for (let i = rg.i0; i < end; i++) f(i);
  };

  const kind = sticky((a) => a.kind);
  for (let i = 0; i < n; i++) st.kind[i] = kind[i] ?? dflt.kind ?? 'road';
  for (const rg of ranges) if (rg.r.kind) each(rg, (i) => (st.kind[i] = rg.r.kind!));
  for (let i = 0; i < n; i++) st.solid[i] = isAir(st.kind[i]) ? 0 : 1;

  for (const left of [true, false]) {
    const pick = (a: PathAttrs) => side(a.edge, left) ?? (side(a.walls, left) === undefined ? undefined : side(a.walls, left) ? 'wall' : (side(a.shoulder, left) ?? 1) > 0 ? 'verge' : 'drop');
    const e = sticky<EdgeType>(pick);
    const d = pick(dflt);
    const arr = left ? st.edgeL : st.edgeR;
    for (let i = 0; i < n; i++) arr[i] = st.solid[i] ? (e[i] ?? d ?? kindEdge(st.kind[i])) : st.kind[i] === 'gap' && (e[i] ?? d) === 'wall' ? 'wall' : 'drop';
    for (const rg of ranges) { const v = pick(rg.r); if (v) each(rg, (i) => (arr[i] = v)); }
  }
  const sf = sticky((a) => a.surface), ss = sticky((a) => a.shoulderSurface), sty = sticky((a) => a.style);
  for (let i = 0; i < n; i++) {
    const water = st.kind[i] === 'water';
    st.surf[i] = water ? 'water' : (sf[i] ?? dflt.surface ?? 'road');
    st.shSurf[i] = water ? 'water' : (ss[i] ?? dflt.shoulderSurface ?? 'grass');
    st.style[i] = sty[i] ?? dflt.style ?? '';
  }
  for (const rg of ranges) each(rg, (i) => {
    if (rg.r.surface) st.surf[i] = rg.r.surface;
    if (rg.r.shoulderSurface) st.shSurf[i] = rg.r.shoulderSurface;
    if (rg.r.style !== undefined) st.style[i] = rg.r.style;
  });

  const keys = (get: (a: ControlPointDef, i: number) => number | undefined): Key[] => {
    const ks: Key[] = [];
    pts.forEach((p, i) => { const v = get(p, i); if (v !== undefined) ks.push({ s: ctrlS[i], v }); });
    return ks;
  };
  const overlay = (arr: Float64Array, get: (a: PathAttrs) => number | undefined, defBlend = 15) => {
    for (const rg of ranges) {
      const v = get(rg.r);
      if (v === undefined) continue;
      const bl = Math.min(rg.r.blend ?? defBlend, (rg.b - rg.a) / 2);
      // Blend outward from the range so the full range has the value.
      const ext = Math.ceil(bl / st.sp);
      const pin = isAir(rg.r.kind ?? 'road') || bl === 0;
      each2(rg.i0 - (pin || rg.openA ? 0 : ext), rg.i1 + (pin ? 0 : ext) - (rg.openB ? ext + 1 : 0), (i) => {
        const s = i * st.sp;
        const out = Math.max(rg.openA ? 0 : rg.a - s, rg.openB ? 0 : s - rg.b, 0);
        const w = pin || s >= rg.a - st.sp / 2 && s <= rg.b + st.sp / 2 ? 1 : 1 - smoothstep(out / bl);
        arr[i] = lerp(arr[i], v, w);
      });
    }
  };
  const each2 = (a: number, b: number, f: (i: number) => void) => {
    for (let i = a; i <= b; i++) {
      if (st.closed) { if (i - a < n) f(mod(i, n)); }
      else if (i >= 0 && i < n) f(i);
    }
  };

  const wk = keys((p) => p.width);
  const dw = dflt.width ?? 16;
  interpKeys(wk, st, dw, st.hw);
  if (!wk.length && dflt.width === undefined) {
    for (let i = 0; i < n; i++) st.hw[i] = st.kind[i] === 'water' ? 24 : st.kind[i] === 'glide' ? 40 : st.kind[i] === 'rail' ? 6 : 16;
  }
  if (isBranch && dflt.width !== undefined && !wk.length) for (let i = 0; i < n; i++) if (st.kind[i] === 'glide') st.hw[i] = 30;
  overlay(st.hw, (a) => a.width);
  for (let i = 0; i < n; i++) st.hw[i] = Math.max(1.5, st.hw[i] / 2);
  blur(st.hw, 10 / st.sp, st.closed);

  for (const left of [true, false]) {
    const arr = left ? st.shL : st.shR;
    const ks = keys((p) => side(p.shoulder, left));
    const d = side(dflt.shoulder, left);
    interpKeys(ks, st, d ?? 0, arr);
    for (let i = 0; i < n; i++) {
      const k = st.kind[i];
      if (!ks.length && d === undefined) arr[i] = kindShoulder(k);
      if (isAir(k) || (!ks.length && (k === 'water' || k === 'interior' || k === 'bridge'))) arr[i] = 0;
    }
    overlay(arr, (a) => side(a.shoulder, left));
    blur(arr, 8 / st.sp, st.closed);
  }

  const hk = keys((p) => p.headroom);
  const ch = dflt.headroom ?? def.clearance?.headroom;
  interpKeys(hk, st, ch ?? 6, st.headroom);
  overlay(st.headroom, (a) => a.headroom, 0);

  // ---- elevation
  buildElevation(L, st, pts, ctrlS, pre, vSmooth);

  // ---- bank (radians)
  const bk = keys((p) => (p.bank === undefined ? undefined : p.bank * DEG));
  const bank = new Float64Array(n);
  if (dflt.bank !== undefined) interpKeys(bk, st, (dflt.bank ?? 0) * DEG, bank);
  else {
    const mx = autoBank * DEG;
    for (let i = 0; i < n; i++) {
      const k = st.kappa[i];
      // Full auto bank at r = 30 m, none below r ~ 250 m.
      const u = clamp((Math.abs(k) - 1 / 250) / (1 / 30 - 1 / 250), 0, 1);
      const kind = st.kind[i];
      bank[i] = kind === 'water' || isAir(kind) || kind === 'interior' ? 0 : Math.sign(k) * mx * u;
    }
    for (const k of bk) {
      const c = Math.round(k.s / st.sp), w = Math.ceil(40 / st.sp);
      each2(c - w, c + w, (i) => {
        const dist = Math.abs(st.delta(k.s, i * st.sp));
        bank[i] = lerp(bank[i], k.v, 1 - smoothstep((dist - 12) / 28));
      });
    }
  }
  overlay(bank, (a) => (a.bank === undefined ? undefined : a.bank * DEG), 25);
  for (let i = 0; i < n; i++) if (st.kind[i] === 'water' || isAir(st.kind[i])) bank[i] = 0;
  blur(bank, 15 / st.sp, st.closed);
  for (let i = 0; i < n; i++) st.g[i] = st.kind[i] === 'water' ? 0 : -Math.tan(bank[i]);
  if (st.kind.includes('water')) blur(st.g, 4, st.closed, 1);
  tangents(st);
}

/** Raise an elevation profile onto road decks; returns keys updated the same way. */
function addDecks(prof: TerrainProfile, y: Float64Array, ks: Key[], sp: number): Key[] {
  const D = prof.deck, G = prof.ground;
  if (!D) return ks;
  const gain = new Float64Array(y.length);
  for (let i = 0; i < y.length; i++) if (D[i] - G[i] > 0.05 && D[i] > y[i]) { gain[i] = D[i] - y[i]; y[i] = D[i]; }
  const every = Math.max(1, Math.round(10 / sp));
  const out = ks.filter((k) => gain[Math.min(y.length - 1, Math.round(k.s / sp))] === 0);
  if (ks.length) for (let i = 0; i < y.length; i += every) {
    if (gain.subarray(Math.max(0, i - every), i + every + 1).some((g) => g > 0)) out.push({ s: i * sp, v: y[i] });
  }
  return out.sort((a, b) => a.s - b.s);
}

/** Report sustained stretches where a street-level `road` is buried in or floats over the terrain. */
function warnOffGround(L: Layout, st: Strip, G: Float64Array, ks: Key[]) {
  // Only where the author meant street level: no keys, or every key a lift near zero (checked per stretch).
  const lift = new Float64Array(st.n), abs = new Float64Array(st.n);
  if (ks.length) {
    interpKeys(ks.map((k) => ({ s: k.s, v: k.v - (k.g ?? G[0]) })), st, 0, lift);
    interpKeys(ks.map((k) => ({ s: k.s, v: 1 - (k.f ?? 0) })), st, 0, abs);
  }
  let start = -1, worst = 0, told = 0;
  for (let i = 0; i <= st.n && told < 3; i++) {
    const edge = i < st.n ? st.hw[i] : 0;
    let dev = 0;
    if (i < st.n && st.kind[i] === 'road' && abs[i] === 0 && Math.abs(lift[i]) < 0.5) {
      dev = st.y[i] - lift[i] - G[i];
      for (const sg of [-1, 1]) {
        const g = L.ground(st.x[i] + st.fz[i] * edge * sg, st.z[i] - st.fx[i] * edge * sg);
        const e = st.y[i] - lift[i] - g;
        if (e < -1.5 && e < dev && g - G[i] < 8 && G[i] <= L.ground(st.x[i], st.z[i]) + 0.3) dev = e;
      }
      // Approaches to water dip by design.
      const near = Math.round(60 / st.sp);
      if (st.kind[st.ix(i - near)] === 'water' || st.kind[st.ix(i + near)] === 'water' || st.kind[st.ix(i - (near >> 1))] === 'water' || st.kind[st.ix(i + (near >> 1))] === 'water') dev = 0;
      if (L.opts.overWater?.(st.x[i], st.z[i])) dev = 0;
    }
    if (Math.abs(dev) > 1.5) {
      if (start < 0) { start = i; worst = 0; }
      if (Math.abs(dev) > Math.abs(worst)) worst = dev;
    } else {
      if (start >= 0 && (i - start) * st.sp >= 15) {
        told++;
        warn(L, 'off-ground', `road runs ${Math.abs(worst).toFixed(1)} m ${worst < 0 ? 'under' : 'over'} the terrain for ${Math.round((i - start) * st.sp)} m; lower verticalSmooth or use kind "deck"`, st, start * st.sp);
      }
      start = -1;
    }
  }
}

function buildElevation(L: Layout, st: Strip, pts: ControlPointDef[], ctrlS: number[], pre: { y0?: number; y1?: number }, vSmooth: number) {
  const n = st.n;
  const waterLevel = new Float64Array(n).fill(NaN);
  for (const w of L.def.water ?? []) if ((w.path ?? 'main') === st.id && w.y !== undefined) for (const [a, b] of resolveSpans(L, st, w.from, w.to)) {
    for (let i = Math.round(a / st.sp); i <= Math.min(n - 1, Math.round(b / st.sp)); i++) waterLevel[i] = w.y + L.rebaseDy(0, 0, true);
  }
  const isWater = (c: number) => { const i = st.near(ctrlS[c]); return st.kind[i] === 'water' || st.kind[st.ix(i - 2)] === 'water'; };
  // Decks apply unless the path pins absolute heights on land.
  const follows = pts.every((p, c) => p.y === undefined || p.lift !== undefined || isWater(c));
  const baseY = L.def.baseY ?? 4;
  const prof = L.opts.groundHeight || L.opts.deckHeight
    ? terrainProfile({ ground: L.ground, deck: follows ? L.opts.deckHeight : undefined, water: L.opts.overWater, waterY: L.waterY, streetY: baseY + L.waterY - (L.def.waterY ?? 1) }, st.x, st.z, st.sp, st.closed, (i) => st.kind[i] === 'road' || st.kind[i] === 'bridge')
    : { ground: new Float64Array(n).fill(L.ground(0, 0)) };
  const G = prof.ground;
  const ks: Key[] = [];
  pts.forEach((p, c) => {
    const i = st.near(ctrlS[c]);
    const water = isWater(c);
    const dy = water || !L.opts.groundHeight || L.def.rebase === false ? L.rebaseDy(p.x, p.z, water) : G[i] - baseY;
    if (p.lift !== undefined) ks.push({ s: ctrlS[c], v: G[i] + p.lift, g: G[i], f: 1 });
    else if (p.y !== undefined) ks.push({ s: ctrlS[c], v: p.y + dy, g: G[i], f: 0 });
  });
  const authored = ks.length > 0;
  const anyLift = ks.some((k) => k.f);
  // Water without `y` on a lift-only path sits at the track's water level, unless an author keyed that stretch.
  if (anyLift && follows) for (let i = 0; i < st.segs; i++) {
    if (st.kind[i] !== 'water' || !Number.isNaN(waterLevel[i])) continue;
    let j = i;
    while (j < st.segs && st.kind[j] === 'water') j++;
    const A = i * st.sp - 3 * st.sp, B = j * st.sp + 3 * st.sp;
    if (!ks.some((k) => k.s >= A && k.s <= B)) for (let q = i; q <= Math.min(n - 1, j); q++) waterLevel[q] = L.waterY;
    i = j;
  }
  if (authored || !(L.opts.groundHeight || L.opts.deckHeight)) {
    const f = anyLift ? 1 : 0;
    if (pre.y0 !== undefined) ks.push({ s: 0, v: pre.y0, g: G[0], f });
    if (pre.y1 !== undefined) ks.push({ s: st.length, v: pre.y1, g: G[n - 1], f });
  }
  const deviates = !!L.opts.groundHeight && anyLift && G.some((g) => Math.abs(g - G[0]) > 1e-6);
  ks.sort((a, b) => a.s - b.s);

  const y = st.y;
  // Air spans.
  const air: { a: number; b: number; split: boolean }[] = [];
  for (let i = 0; i < st.segs; i++) {
    if (st.solid[i]) continue;
    let j = i;
    while (j < st.segs && !st.solid[j]) j++;
    const A = i * st.sp, B = j * st.sp;
    const before = ks.filter((k) => k.s <= A + st.sp).pop() ?? (st.closed ? ks[ks.length - 1] : undefined);
    const after = ks.find((k) => k.s >= B - st.sp) ?? (st.closed ? ks[0] : undefined);
    const k = st.kind[i];
    let split = false;
    if (before && after && before !== after && authored) {
      const da = Math.abs(st.delta(before.s, A)), db = Math.abs(st.delta(B, after.s));
      split = k === 'scripted' || k === 'glide' || (da < 45 && db < 45);
    }
    air.push({ a: i, b: j, split });
    i = j;
  }
  if (ks.length) interpKeys(ks, st, 0, y);
  else y.set(G);
  // With terrain and lift-only keys, follow the terrain between keys.
  if ((L.opts.groundHeight || L.opts.deckHeight) && authored && pts.every((p) => p.y === undefined || p.lift !== undefined)) {
    const lk: Key[] = [];
    pts.forEach((p, c) => { if (p.lift !== undefined) lk.push({ s: ctrlS[c], v: p.lift }); });
    if (pre.y0 !== undefined) lk.push({ s: 0, v: pre.y0 - G[0] });
    if (pre.y1 !== undefined) lk.push({ s: st.length, v: pre.y1 - G[n - 1] });
    const lift = new Float64Array(n);
    interpKeys(lk, st, 0, lift);
    for (let i = 0; i < n; i++) y[i] = G[i] + lift[i];
  } else if (deviates) {
    // Mixed keys: stretches held by lift still ride over the terrain between them.
    const m = ks.length;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = i * st.sp;
      while (k < m && ks[k].s <= s) k++;
      if (m > 1 && k > 0 && k < m) y[i] += groundDev(ks[k - 1], ks[k], (s - ks[k - 1].s) / (ks[k].s - ks[k - 1].s || 1), G[i]);
      else if (m > 1 && st.closed) {
        const A = ks[m - 1], B = ks[0];
        y[i] += groundDev(A, B, ((k === 0 ? s + st.length : s) - A.s) / (B.s + st.length - A.s || 1), G[i]);
      } else { const K = ks[k === 0 ? 0 : m - 1]; y[i] += groundDev(K, K, 0, G[i]); }
    }
  }
  const splits = air.filter((a) => a.split);
  const rad = Math.max(1, (authored ? vSmooth : Math.max(vSmooth, 40)) / st.sp / 2);
  // Authored lift over a bridge already describes the deck, so take the higher of the two.
  const raised = addDecks(prof, y, ks, st.sp);
  const fixedWater = (i: number) => st.kind[i] === 'water' && (!authored || !Number.isNaN(waterLevel[i]));
  for (let i = 0; i < n; i++) if (fixedWater(i)) y[i] = Number.isNaN(waterLevel[i]) ? L.waterY : waterLevel[i];

  if (!splits.length) {
    blur(y, rad, st.closed);
  } else {
    const runs: number[][] = [];
    const m = splits.length;
    const runCount = st.closed ? m : m + 1;
    for (let r = 0; r < runCount; r++) {
      const a = st.closed ? splits[r].b : r === 0 ? 0 : splits[r - 1].b;
      let b = st.closed ? splits[(r + 1) % m].a : r === m ? n - 1 : splits[r].a;
      if (b < a || (st.closed && b === a)) b += n;
      const idx: number[] = [];
      for (let i = a; i <= b; i++) idx.push(i % n);
      runs.push(idx);
      const len = (b - a) * st.sp;
      const local: Key[] = [];
      for (const k of raised) {
        let u = k.s - a * st.sp;
        if (st.closed) { u = mod(u, st.length); if (u > st.length - st.sp * 1.5) u -= st.length; }
        if (u >= -st.sp * 1.5 && u <= len + st.sp * 1.5) local.push({ ...k, s: u });
      }
      local.sort((p, q) => p.s - q.s);
      const vals = new Float64Array(idx.length);
      idx.forEach((i, q) => {
        const u = q * st.sp;
        let v = y[i];
        if (fixedWater(i) || !local.length) v = y[i];
        else {
          let A = local[0], B = A, f = 0;
          if (u >= local[local.length - 1].s) A = B = local[local.length - 1];
          else if (u > A.s) {
            let z = 1;
            while (local[z].s < u) z++;
            A = local[z - 1]; B = local[z];
            f = (u - A.s) / (B.s - A.s || 1);
          }
          v = lerp(A.v, B.v, f) + (deviates ? groundDev(A, B, f, G[i]) : 0);
        }
        vals[q] = v;
      });
      blur(vals, rad, false);
      idx.forEach((i, q) => (y[i] = vals[q]));
    }
    for (const sgm of splits) {
      const ya = y[sgm.a], yb = y[sgm.b % n];
      for (let i = sgm.a + 1; i < sgm.b; i++) y[i] = lerp(ya, yb, (i - sgm.a) / (sgm.b - sgm.a));
    }
  }
  // Hold water flat and carry the correction into the neighbouring land over ~40 m.
  const depth = Math.ceil(40 / st.sp);
  const wl = (i: number) => (Number.isNaN(waterLevel[i]) ? L.waterY : waterLevel[i]);
  const shiftY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!fixedWater(i)) continue;
    shiftY[i] = wl(i) - y[i];
    for (const dir of [-1, 1]) {
      if (fixedWater(st.ix(i + dir)) || !st.solid[st.ix(dir > 0 ? i : i - 1)]) continue;
      for (let q = 1; q <= depth; q++) {
        const j = i + dir * q;
        if (!st.closed && (j < 0 || j >= n)) break;
        const jj = st.ix(j);
        if (fixedWater(jj) || !st.solid[jj]) break;
        shiftY[jj] += shiftY[i] * (1 - smoothstep(q / depth));
      }
    }
  }
  for (let i = 0; i < n; i++) y[i] += shiftY[i];
  for (const sgm of splits) {
    const ya = y[sgm.a], yb = y[sgm.b % n];
    for (let i = sgm.a + 1; i < sgm.b; i++) y[i] = lerp(ya, yb, (i - sgm.a) / (sgm.b - sgm.a));
  }
  if (L.opts.groundHeight && !L.opts.geometryOnly) warnOffGround(L, st, prof.deck ?? G, ks);
  if (L.def.crests) for (const c of L.def.crests) {
    if ((c.path ?? 'main') !== st.id) continue;
    const at = resolve(L, st, c.at), h = c.height ?? 3, len = c.length ?? 80;
    for (let i = 0; i < n; i++) {
      const u = st.delta(at, i * st.sp) / (len / 2);
      if (Math.abs(u) < 1) y[i] += h * 0.5 * (1 + Math.cos(Math.PI * u));
    }
  }
}

function addBranch(L: Layout, b: BranchDef, sp: number) {
  const P = getStrip(L, b.parent);
  const Q = getStrip(L, b.toPath ?? b.parent);
  if (L.byId.has(b.id)) throw new Error(`track ${L.def.id}: duplicate path id "${b.id}"`);
  const s0 = resolve(L, P, b.from);
  const s1 = resolve(L, Q, b.to);
  const span = Q === P ? (P.closed ? mod(s1 - s0, P.length) : s1 - s0) : 100;
  if (span <= 0) { warn(L, 'branch-order', `branch ${b.id} merges before it splits; skipped`, P, s0); return; }
  const mid = (b.points ?? []).map(normPoint);
  const width = b.defaults?.width ?? BRANCH_WIDTH[b.kind] ?? 8;
  const hw = width / 2;

  const f0 = P.frame(s0, makeFrame());
  const f1 = Q.frame(s1, makeFrame());
  const ref = mid.length ? mid[0] : { x: f1.x, z: f1.z };
  let sg = (ref.x - f0.x) * f0.fz - (ref.z - f0.z) * f0.fx;
  if (!mid.length && Q === P && Math.abs(sg) < P.sp) sg = 1;
  const sd: 1 | -1 = b.fromOffset !== undefined && Math.abs(b.fromOffset) > 0.5 && !mid.length ? (b.fromOffset > 0 ? 1 : -1) : sg >= 0 ? 1 : -1;
  const off0 = b.fromOffset ?? sd * Math.max(0, f0.hw - hw - 1);
  const last = mid.length ? mid[mid.length - 1] : { x: f0.x, z: f0.z };
  const sd1 = (last.x - f1.x) * f1.fz - (last.z - f1.z) * f1.fx >= 0 ? 1 : -1;
  const off1 = b.toOffset ?? sd1 * Math.max(0, f1.hw - hw - 1);

  const pt = (st: Strip, s: number, d: number): CtrlPt => { const f = st.frame(s, tmpF); return { x: frameX(f, d), z: frameZ(f, d) }; };
  const A = pt(P, s0, off0), B = pt(Q, s1, off1);
  const chord = Math.hypot(B.x - A.x, B.z - A.z);
  const dA = mid.length ? Math.hypot(mid[0].x - A.x, mid[0].z - A.z) : chord;
  const dB = mid.length ? Math.hypot(last.x - B.x, last.z - B.z) : chord;
  const leadA = clamp(dA * 0.25, 4, 12), leadB = clamp(dB * 0.25, 4, 12);
  // Leads follow the parent but drift outward, so the mouth opens gradually.
  const drift = (lead: number) => Math.min(lead * 0.12, 2);
  const ctrl: CtrlPt[] = [A, pt(P, s0 + leadA, off0 + sd * drift(leadA))];
  const off = ctrl.length;
  if (mid.length) ctrl.push(...mid);
  else if (b.kind === 'split' && Q === P) {
    const bulge = sd * (f0.hw + hw + 8);
    ctrl.push(pt(P, s0 + span * 0.35, bulge), pt(P, s0 + span * 0.65, bulge));
  }
  ctrl.push(pt(Q, s1 - leadB, off1 + sd1 * drift(leadB)), B);
  const smooth = { minRadius: 28, radius: 40, autoBank: 3, verticalSmooth: L.def.smooth?.verticalSmooth ?? 30, ...b.smooth };
  const curve = buildCurve(ctrl, { closed: false, spacing: sp, smooth, startDir: [f0.fx, f0.fz], endDir: [f1.fx, f1.fz] });
  const st = addStrip(L, b.id, curve, mid, off);
  st.parents = P === Q ? [P.index] : [P.index, Q.index];
  const ctrlS = mid.map((_, i) => curve.ctrlS[i + off]);
  const y0 = f0.y + f0.g * off0;
  const y1 = f1.y + f1.g * off1;
  applyAttrs(L, st, b, mid, ctrlS, { width, shoulder: 0, walls: true, kind: inheritable(P.kind[f0.i]), y0, y1: b.dropMerge && mid.some((m) => m.y !== undefined || m.lift !== undefined) ? undefined : y1 }, smooth.autoBank ?? 3, smooth.verticalSmooth);

  // Funnel: widen the mouth and exit.
  const fun = b.funnel ?? (b.kind === 'split' ? 3 : 2.5);
  const track = (S: Strip, sRef: number, dir: 1 | -1) => {
    const hits: ({ y: number; inside: boolean } | null)[] = [];
    let cur = sRef;
    for (let q = 0; q < st.n * 0.6; q++) {
      const i = dir > 0 ? q : st.n - 1 - q;
      const h = onStrip(S, cur, q === 0 ? 10 : 12, st.x[i], st.z[i]);
      if (!h || h.out > 0) break;
      cur = h.s + dir * st.sp * (h.st.fx[h.i] * st.fx[i] + h.st.fz[h.i] * st.fz[i]);
      hits.push({ y: S.solid[h.i] ? h.y : NaN, inside: Math.abs(h.d) <= S.hw[h.i] });
    }
    return hits;
  };
  const ha = track(P, s0, 1), hb = track(Q, s1, -1);
  const cnt = (h: typeof ha) => { let k = 0; while (k < h.length && h[k]!.inside) k++; return k; };
  const clear = cnt(ha) * st.sp, rejoin = st.length - cnt(hb) * st.sp;
  if (fun > 0) {
    const fl = clamp(st.length / 4, 12, 35);
    for (let i = 0; i < st.n; i++) {
      const s = i * st.sp;
      const wa = 1 - smoothstep((s - clear) / fl);
      const wb = 1 - smoothstep((rejoin - s) / (fl * 0.7));
      st.hw[i] += Math.max(fun * wa, fun * 0.6 * wb);
    }
  }

  const conform = (h: typeof ha, dir: 1 | -1) => {
    let lastC = 0, lastQ = -1;
    for (let q = 0; q < h.length; q++) {
      const i = dir > 0 ? q : st.n - 1 - q;
      if (Number.isNaN(h[q]!.y) || !st.solid[Math.min(i, st.segs - 1)]) break;
      lastC = h[q]!.y - st.y[i];
      st.y[i] = h[q]!.y;
      st.g[i] = 0;
      st.overlap[i] = 1;
      lastQ = q;
    }
    const fade = clamp(Math.max(40, Math.abs(lastC) * 10), 20, Math.max(20, st.length / 2));
    for (let q = lastQ + 1; q < st.n; q++) {
      const i = dir > 0 ? q : st.n - 1 - q;
      const dist = (q - lastQ) * st.sp;
      const w = 1 - smoothstep(dist / fade);
      if (w <= 0) break;
      if (!st.solid[Math.min(i, st.segs - 1)]) {
        // Carry into the air span, fading out along it.
        let e = q;
        while (e < st.n && !st.solid[Math.min(dir > 0 ? e : st.n - 1 - e, st.segs - 1)]) e++;
        for (let r = q; r < e; r++) st.y[dir > 0 ? r : st.n - 1 - r] += lastC * w * (1 - (r - q) / (e - q));
        break;
      }
      st.y[i] += lastC * w;
      st.g[i] *= smoothstep(dist / 30);
    }
  };
  conform(ha, 1);
  if (!b.dropMerge) conform(hb, -1);
  tangents(st);

  let m0 = P.mainAt(s0), m1 = Q.mainAt(s1);
  const main = L.strips[0];
  if (main.closed && m1 <= m0) m1 += main.length;
  for (let i = 0; i < st.n; i++) st.mainS[i] = lerp(m0, m1, i / (st.n - 1));
  L.branches.push({ def: b, parent: P, toParent: Q, splitS: s0, mergeS: s1, fromOffset: off0, toOffset: off1, side: sd, clearS: clear, rejoinS: rejoin });
}

function inheritable(k: TrackKind): TrackKind {
  return k === 'water' || k === 'bridge' || k === 'deck' ? k : 'road';
}
