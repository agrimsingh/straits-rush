import { pastThreshold } from '../landmarks/lau-pa-sat/route';
import { heroKerb } from './hero';
import type { TrackSample } from './contract';
import { Ctx, lateral, on, type PathInfo, type Style } from './ctx';
import { Frame, Geo, P, UP, extrude, cross, lerp, lin, mat, mul, norm, sub, add, type V3 } from './geo';
import { SURF, type SurfId } from './materials';
import { SIGNALS, type Theme } from './themes';
import type { SurfaceStyle } from './types';

export function surfColor(id: SurfId, t: Theme): V3 {
  const own = t.surfaces?.[id];
  if (own !== undefined) return lin(own);
  switch (id) {
    case 'asphalt': return lin(t.asphalt);
    case 'worn': return mul(lin(t.asphalt), 1.12);
    case 'runoff': return mul(lin(t.asphalt), t.id === 'night-circuit' ? 1.15 : 1.25);
    case 'deck': return t.id === 'night-circuit' ? mul(lin(t.asphalt), 1.1) : [0.075, 0.075, 0.08];
    case 'steel': return [0.2, 0.205, 0.215];
    case 'timber': return [0.155, 0.1, 0.076];
    case 'paving': return t.id === 'heritage' ? [0.215, 0.198, 0.18] : t.id === 'garden' ? [0.19, 0.185, 0.175] : [0.2, 0.198, 0.192];
    case 'brick': return [0.21, 0.145, 0.12];
    case 'stone': return [0.17, 0.165, 0.16];
    case 'resin': return mul(lin(t.asphalt), 0.85);
    case 'concrete': return t.id === 'garden' ? mul(lin(t.asphalt), 0.85) : [0.2, 0.198, 0.192];
    case 'alley': return [0.15, 0.153, 0.165];
    case 'grass': return [0.068, 0.105, 0.038];
    case 'dirt': return t.id === 'night-circuit' ? [0.15, 0.105, 0.07] : [0.17, 0.105, 0.06];
    case 'sand': return [0.5, 0.4, 0.27];
    default: { const n: never = id; return n; }
  }
}
const blend = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rough = (s: SurfaceStyle) => s === 'grass' || s === 'dirt' || s === 'sand';
const paved = (s: SurfaceStyle) => s === 'timber' || s === 'resin' || s === 'brick' || s === 'concrete' || s === 'alley';

function shoulderOf(st: Style): SurfId | null {
  const s = st.shoulder;
  if (s === 'none' || s === 'markings') return null;
  if (s === 'paving' && st.theme.painted && st.theme.id !== 'river') return 'runoff';
  if (s === 'asphalt') return 'runoff';
  return s;
}

export const normalOf = (q: TrackSample): V3 => {
  if (q.normal) return [q.normal.x, q.normal.y, q.normal.z];
  const c = Math.cos(q.heading), s = Math.sin(q.heading), g = q.grade ?? 0;
  return norm([c * q.crossSlope + s * g, 1, -s * q.crossSlope + c * g]);
};

/** Contiguous runs of segments where key(i) is equal and non-null. */
export function runs<K>(ctx: Ctx, pi: PathInfo, key: (q: TrackSample, i: number, st: Style) => K | null, fn: (k: K, idx: number[]) => void, maxLen = Infinity) {
  const S = pi.p.samples, n = pi.p.closed ? S.length : S.length - 1;
  let cur: K | null = null, run: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = key(S[i]!, i, pi.styles[i]!);
    if (cur !== null && (k !== cur || run.length * pi.p.spacing > maxLen || Math.floor(S[i]!.mainS / ctx.chunkLen) !== Math.floor(S[run[0]!]!.mainS / ctx.chunkLen))) { run.push(i); fn(cur, run); run = []; }
    cur = k;
    if (k !== null) run.push(i);
  }
  if (cur !== null && run.length) { run.push(pi.p.closed ? 0 : S.length - 1); fn(cur, run); }
}
const sOf = (pi: PathInfo, run: number[], j: number) => (j > 0 && run[j] === 0 ? pi.p.length : pi.p.samples[run[j]!]!.s);

/** Drop samples on straights. */
function thin(pi: PathInfo, run: number[], maxStep: number, keep?: (i: number) => boolean): number[] {
  const out = [0]; let acc = 0, turn = 0;
  for (let j = 1; j < run.length - 1; j++) {
    const q = pi.p.samples[run[j]!]!;
    acc += pi.p.spacing; turn += Math.abs(q.curvature) * pi.p.spacing;
    const prev = pi.p.samples[run[out[out.length - 1]!]!]!;
    if (acc >= maxStep || keep?.(run[j]!) || turn > 0.06 || Math.abs((q.grade ?? 0) - (prev.grade ?? 0)) > 0.012) { out.push(j); acc = 0; turn = 0; }
  }
  out.push(run.length - 1);
  return out;
}

const isChild = (ctx: Ctx, pi: PathInfo, p: V3, m = 0) => {
  if (!pi.p.branch || !ctx.joined.has(pi.p.index)) return false;
  const b = pi.p.branch, par = [b.parent, b.toParent ?? b.parent];
  const h = ctx.under(pi, p, m, false);
  return !!h && par.includes(h.path);
};

/** Lateral range of a branch cross-section that lies outside its parent's road. */
function clip(ctx: Ctx, pi: PathInfo, q: TrackSample, i: number): [number, number, boolean] {
  const hw = q.halfWidth;
  if (!pi.p.branch || !(pi.openL[i] || pi.openR[i] || q.overlap)) return [hw, -hw, false];
  const h = ctx.under(pi, Ctx.pt(q, 0), hw + 1, false);
  if (!h) return [hw, -hw, false];
  const hs = ctx.paths[h.path]!.styles[h.index]!.surface;
  if (hs === 'none' || (hs === 'markings' && pi.styles[i]!.surface !== 'markings')) return [hw, -hw, false];
  const N = 12, inside: boolean[] = [];
  for (let k = 0; k <= N; k++) inside.push(isChild(ctx, pi, Ctx.pt(q, hw - (2 * hw * k) / N), -0.15));
  const refine = (a: number, b: number) => { // a outside, b inside
    for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (isChild(ctx, pi, Ctx.pt(q, m), -0.15)) b = m; else a = m; }
    return b;
  };
  const dAt = (k: number) => hw - (2 * hw * k) / N;
  const first = inside.indexOf(false), last = inside.lastIndexOf(false);
  if (first < 0) return [0, 0, true];
  return [first > 0 ? refine(dAt(first), dAt(first - 1)) : hw, last < N ? refine(dAt(last), dAt(last + 1)) : -hw, false];
}

/**
 * Where a surface meets the Lau Pa Sat hall, end it along the gate instead of square to the route,
 * so no wedge of it lies over the hall floor. Returns the shift along the route for a vertex, or null elsewhere.
 */
function hallJoin(ctx: Ctx, pi: PathInfo, run: number[], sa: number, sb: number): ((s: number, d: number) => number) | null {
  if (!ctx.opts.inCity) return null;
  const S = pi.p.samples, REACH = 8;
  const meets = (q: TrackSample | undefined, end: TrackSample) => q?.style === 'ironhall' && Math.abs(pastThreshold(end.pos.x, end.pos.z)) < 4;
  const a = meets(ctx.prev(pi, run[0]!), S[run[0]!]!), b = meets(S[run[run.length - 1]!], S[run[run.length - 1]!]!);
  if ((!a && !b) || sb - sa < 2 * REACH) return null;
  const at = (s: number, d: number) => { const p = ctx.pt(pi, s, d); return pastThreshold(p[0], p[2]); };
  // Distance along the route from the end of the run to the threshold line.
  const shift = (s: number, d: number) => { const k = (at(s + 1, d) - at(s - 1, d)) / 2; return Math.abs(k) < 0.3 ? 0 : Math.max(-REACH / 2, Math.min(REACH / 2, -at(s, d) / k)); };
  return (s, d) => (a && s - sa < REACH ? shift(sa, d) * (1 - (s - sa) / REACH) : b && sb - s < REACH ? shift(sb, d) * (1 - (sb - s) / REACH) : 0);
}

export function buildSurface(ctx: Ctx) {
  for (const pi of ctx.paths) {
    if (!pi) continue;
    const S = pi.p.samples;
    const lift0 = ctx.lift + (pi.p.index > 0 ? -0.008 : 0);
    runs<string>(ctx, pi, (q, _i, st) => (q.solid && st.surface !== 'none' && on(st, 'surface') ? `${st.surface}|${st.theme.id}|${on(st, 'markings')}|${q.shoulderL > 0.02 || q.shoulderR > 0.02 ? shoulderOf(st) : ''}${ctx.hero?.whole && st.surface !== 'markings' ? detailId(st.surface as SurfId, st, q) : ''}|${st.lift ?? 0}` : null), (_k, run) => {
      const st = pi.styles[run[0]!]!;
      const lift = lift0 + (st.lift ?? 0);
      const over = st.surface === 'markings';
      const id: SurfId = over ? 'asphalt' : (st.surface as SurfId);
      const g = ctx.geo(S[run[0]!]!.mainS, over ? 'overlay' : 'road');
      const shown = ctx.hero?.whole && !over ? detailId(id, st, S[run[0]!]!) : id;
      const col = colorOf(id, shown, st.theme);
      const marks = on(st, 'markings') && !rough(st.surface) && !paved(st.surface) ? 1 : 0;
      const cols = S[run[0]!]!.halfWidth > 6 ? (st.theme.lux ? 5 : 4) : 2;
      const joined = ctx.joined.has(pi.p.index);
      // Soften joins with a neighbouring surface by easing the colour toward it.
      const soft = ctx.local && !over;
      const other = (k: number | undefined): V3 | null => {
        if (!soft || k === undefined) return null;
        const o = pi.styles[k]!, q = S[k]!;
        if (!q.solid || o.surface === 'none' || !on(o, 'surface')) return null;
        if (o.surface === 'markings') return [0.085, 0.085, 0.088];
        const oid = o.surface as SurfId;
        const os = detailId(oid, o, q); return os === shown ? null : colorOf(oid, os, o.theme);
      };
      const j0 = other(ctx.prev(pi, run[0]!)?.index), j1 = other(run[run.length - 1]), sa = sOf(pi, run, 0), sb = sOf(pi, run, run.length - 1), EASE = 4;
      // The city road cannot ease toward us, so the kit surface takes the whole blend there.
      const full = (k: number | undefined) => (k !== undefined && pi.styles[k]!.surface === 'markings' ? 1 : 0.5);
      const w0 = full(ctx.prev(pi, run[0]!)?.index), w1 = full(run[run.length - 1]);
      const join = over ? null : hallJoin(ctx, pi, run, sa, sb);
      const js = thin(pi, run, id === 'dirt' && pi.p.branch ? 4 : 7.5, join || joined || j0 || j1 ? (i) => !!(pi.openL[i] || pi.openR[i]) || (!!join && (S[i]!.s - sa < 10 || sb - S[i]!.s < 10)) || (!!j0 && S[i]!.s - sa < EASE + 1) || (!!j1 && sb - S[i]!.s < EASE + 1) : undefined);
      const base = g.count;
      // Packed dirt thins into the tarmac only across the mouth of a branch.
      const dirt = id === 'dirt' && !!pi.p.branch && st.theme.id === 'night-circuit';
      let m0 = 0, m1 = pi.p.length;
      if (dirt) {
        const clear = (i: number) => !isChild(ctx, pi, Ctx.pt(S[i]!, 0));
        let a = 0, b = S.length - 1;
        while (a < b && !clear(a)) a++;
        while (b > a && !clear(b)) b--;
        m0 = S[a]!.s; m1 = S[b]!.s;
      }
      const fade = Math.min(8, pi.p.length * 0.07);
      const cl = js.map((j) => clip(ctx, pi, S[run[j]!]!, run[j]!));
      // Tuck fully hidden rows in line with their visible neighbour.
      cl.forEach((c, k) => {
        if (!c[2]) return;
        for (let o = 1; o < cl.length; o++) {
          const nb = cl[k - o]?.[2] === false ? cl[k - o] : cl[k + o]?.[2] === false ? cl[k + o] : null;
          if (nb) { const e = nb[0]! < S[run[js[k]!]!]!.halfWidth - 0.01 ? -S[run[js[k]!]!]!.halfWidth : S[run[js[k]!]!]!.halfWidth; c[0] = c[1] = e; return; }
        }
      });
      if (over) {
        // Only the edge lines show, so emit one narrow strip under each.
        // The Lau Pa Sat hall has a swept timber floor, which takes no road wear.
        const swept = ctx.opts.inCity && S[run[0]!]!.style === 'ironhall';
        if (marks && ctx.local && !swept) {
          // Wear multiplied onto the city road, kept apart from the paint the roads layer reads.
          const w = ctx.geo(S[run[0]!]!.mainS, 'wear'), b = w.count, s0 = sOf(pi, run, 0), s1 = sOf(pi, run, run.length - 1);
          const prevS = ctx.prev(pi, run[0]!), nextS = S[run[run.length - 1]!]!;
          const open0 = !prevS || pi.styles[prevS.index]!.surface !== 'markings', open1 = pi.styles[nextS.index]!.surface !== 'markings' || !nextS.solid;
          js.forEach((j, k) => {
            const i = run[j]!, q = S[i]!, s = sOf(pi, run, j), n = normalOf(q);
            const fadeIn = Math.min(1, open0 ? (s - s0) / 8 : 1, open1 ? (s1 - s) / 8 : 1);
            for (let c = 0; c <= 2; c++) { const d = lerp(cl[k]![0], cl[k]![1], c / 2); w.raw(Ctx.pt(q, d, lift), n, d, s, col, [q.halfWidth, 0, pi.line[i]!, pi.rubber[i]!], [fadeIn, 0, 0, 0]); }
          });
          strip(w, b, js.length, 3);
          ctx.roadSpans.push({ path: pi.p.index, g: w, a: b, b: w.count });
        }
        if (marks) for (const side of [1, -1]) {
          const b = g.count, open = side > 0 ? pi.openL : pi.openR;
          js.forEach((j, k) => {
            const i = run[j]!, q = S[i]!, s = sOf(pi, run, j), n = normalOf(q), on1 = open[i] ? 0 : 1;
            for (const c of [0, 1]) {
              const inset = (c === 0) === (side > 0) ? 0 : 1.6;
              const d = Math.max(cl[k]![1], Math.min(cl[k]![0], side * Math.max(0, q.halfWidth - inset)));
              g.raw(Ctx.pt(q, d, lift), n, d, s, col, [q.halfWidth, SURF[id], pi.line[i]!, pi.rubber[i]!], [on1, 0, on1, 0]);
            }
          });
          for (let k = 0; k < js.length - 1; k++) if (!open[run[js[k]!]!] || !open[run[js[k + 1]!]!]) strip(g, b + k * 2, 2, 2);
        }
      } else js.forEach((j, k) => {
        const i = run[j]!, q = S[i]!, s = sOf(pi, run, j), n = normalOf(q);
        const e = [marks && !pi.openL[i] ? 1 : 0, 0, marks && !pi.openR[i] ? 1 : 0, 0];
        let row = col, ease = 0;
        if (j0 && s - sa < EASE) { ease = 1 - (s - sa) / EASE; row = blend(col, j0, w0 * ease); }
        else if (j1 && sb - s < EASE) { ease = 1 - (sb - s) / EASE; row = blend(col, j1, w1 * ease); }
        const par = soft && pi.p.branch && (pi.openL[i] || pi.openR[i]) ? ctx.under(pi, Ctx.pt(q, 0), q.halfWidth + 6, false) : null;
        const pst = par ? ctx.paths[par.path]!.styles[par.index]! : null;
        const pc = pst && pst.surface !== 'none' ? (pst.surface === 'markings' ? [0.085, 0.085, 0.088] as V3 : surfColor(pst.surface as SurfId, pst.theme)) : null;
        for (let c = 0; c <= cols; c++) {
          const d = lerp(cl[k]![0], cl[k]![1], c / cols);
          let c0 = dirt ? blend(lin(st.theme.asphalt), col, Math.min(1, Math.max(0, (Math.min(s - m0, m1 - s) + fade * 0.5) / fade))) : row;
          let k2 = ease;
          if (par && pc) { const m = Math.min(1, Math.max(0, 1 - (Math.abs(lateral(par, Ctx.pt(q, d))) - par.halfWidth) / 5)); c0 = blend(c0, pc, 0.9 * m); k2 = Math.max(k2, m); }
          // A negative ext.y tells the scanned shader to dissolve its pattern into the join.
          const ds = join ? join(s, d) : 0;
          g.raw(ds ? ctx.pt(pi, s + ds, d, lift) : Ctx.pt(q, d, lift), n, d, s + ds, c0, [q.halfWidth, SURF[shown], pi.line[i]!, pi.rubber[i]!], k2 > 0 ? [e[0]!, -k2, e[2]!, 0] : e);
        }
      });
      if (!over) { strip(g, base, js.length, cols + 1); if (ctx.hero && (ctx.local || st.theme.id === 'night-circuit')) ctx.roadSpans.push({ path: pi.p.index, g, a: base, b: g.count }); }
      for (const side of [1, -1]) {
        const sid = shoulderOf(st);
        if (!sid || !on(st, 'shoulders', side) || !run.some((i) => (side > 0 ? S[i]!.shoulderL : S[i]!.shoulderR) > 0.05)) continue;
        const g2 = ctx.geo(S[run[0]!]!.mainS, 'road');
        const b2 = g2.count, c2 = ctx.local ? colorOf(sid, detailId(sid, st, S[run[0]!]!), st.theme) : surfColor(sid, st.theme);
        const painted = sid === 'runoff' || sid === 'deck' ? 1 : 0;
        for (const j of js) {
          const i = run[j]!, q = S[i]!, s = sOf(pi, run, j), n = normalOf(q);
          // Shoulders give way to the other road at a junction.
          const hidden = joined && (side > 0 ? pi.openL[i] : pi.openR[i]) && !!ctx.under(pi, Ctx.pt(q, side * (q.halfWidth + 0.4)), 0.6, false);
          const w = hidden ? 0 : side > 0 ? q.shoulderL : q.shoulderR;
          const paint = painted && (side > 0 ? pi.kerbL[i] || pi.impactL[i] : pi.kerbR[i] || pi.impactR[i]) ? 1 : 0;
          for (let c = 0; c <= 1; c++) {
            const f = side > 0 ? 1 - c : c;
            const d = side * (q.halfWidth + w * f);
            const ds = join ? join(s, d) : 0;
            g2.raw(ds ? ctx.pt(pi, s + ds, d, lift) : Ctx.pt(q, d, lift), n, d, s + ds, c2, [q.halfWidth, SURF[ctx.local ? detailId(sid, st, q) : sid], pi.line[i]!, 0], [0, paint, 0, 0], f === 1 ? 0.8 : 1);
          }
        }
        strip(g2, b2, js.length, 2);
        if (ctx.hero && (ctx.local || st.theme.id === 'night-circuit')) ctx.roadSpans.push({ path: pi.p.index, g: g2, a: b2, b: g2.count });
      }
    });
    if (ctx.opts.cutGround || pi.styles.some((x) => x.cut)) cutUnder(ctx, pi);
    if (!ctx.opts.cutGround && ctx.opts.inCity && ctx.opts.roadOverlay === 'markings') coverPaint(ctx, pi);
    for (const side of [1, -1] as const) buildKerbs(ctx, pi, side);
    buildStructure(ctx, pi);
  }
  fillMouths(ctx);
  buildMarkings(ctx);
}

/** Surface drawn on the detailed route: garden paths are smooth concrete and raised circuit decks show their joints. */
function detailId(id: SurfId, st: Style, q: TrackSample): SurfId {
  if (st.theme.id === 'garden' && (id === 'asphalt' || id === 'worn' || id === 'runoff' || id === 'resin')) return 'concrete';
  if (id === 'asphalt' && st.theme.id === 'night-circuit' && (q.kind === 'bridge' || (q.kind === 'deck' && st.structure !== 'embankment' && st.structure !== 'none'))) return 'deck';
  return id;
}

/** Garden tarmac drawn as concrete takes the concrete colour. */
const colorOf = (id: SurfId, shown: SurfId, t: Theme) => surfColor(shown === 'concrete' && t.surfaces?.[id] === undefined ? shown : id, t);

const onDeck = (pi: PathInfo, i: number) => !Number.isNaN(pi.deck[i]!);

/** Hide city paint under kit surfaces laid over the city road. Plain tarmac keeps the lane paint unless asked. */
function coverPaint(ctx: Ctx, pi: PathInfo) {
  const S = pi.p.samples, gh = ctx.opts.groundHeight;
  runs<number>(ctx, pi, (q, _i, st) => ((st.hidePaint ?? (st.surface !== 'asphalt' && st.surface !== 'worn')) && q.solid && (q.kind === 'road' || q.kind === 'deck') && st.surface !== 'none' && st.surface !== 'markings' && on(st, 'surface') && (!gh || Math.abs(q.pos.y - gh(q.pos.x, q.pos.z)) < 1.5) ? 1 : null), (_k, run) => {
    const st = pi.styles[run[0]!]!;
    const reach = (q: TrackSample, sd: number) => sd * (shoulderOf(st) && on(st, 'shoulders', sd) ? Ctx.edge(q, sd) : q.halfWidth);
    for (let j = 0; j < run.length - 1; j++) {
      const a = S[run[j]!]!, b = S[run[j + 1]!]!;
      ctx.cover.push([Ctx.pt(a, reach(a, 1)), Ctx.pt(a, reach(a, -1)), Ctx.pt(b, reach(b, -1)), Ctx.pt(b, reach(b, 1))]);
    }
  });
}

/** Outline of resurfaced stretches that replace the city road, kept inside the race surface. */
function cutUnder(ctx: Ctx, pi: PathInfo) {
  const S = pi.p.samples, gh = ctx.opts.groundHeight;
  const covers = (q: TrackSample, i: number, st: Style) => {
    if (!q.solid || st.surface === 'none' || st.surface === 'markings' || !on(st, 'surface')) return null;
    if (st.cut) return 1;
    if (!ctx.opts.cutGround || q.kind !== 'road') return null;
    if (onDeck(pi, i)) return 2;
    return !gh || Math.abs(q.pos.y - gh(q.pos.x, q.pos.z)) < 2 ? 1 : null;
  };
  const P2 = (q: TrackSample, side: number, ext: number): [number, number] => {
    const p = Ctx.pt(q, side * (Ctx.edge(q, side) - 0.6));
    return [+(p[0] - Math.sin(q.heading) * ext).toFixed(2), +(p[2] - Math.cos(q.heading) * ext).toFixed(2)];
  };
  runs<number>(ctx, pi, covers, (k, run) => {
    const qs = thin(pi, run, 24).map((j) => S[run[j]!]!), ys = qs.map((q) => q.pos.y), last = qs.length - 1;
    // Neighbouring pieces overlap so no seam is left between them.
    const side = (sd: number) => qs.map((q, i) => P2(q, sd, i === 0 ? -0.5 : i === last ? 0.5 : 0));
    const ring = [...side(1), ...side(-1).reverse()], lo = Math.min(...ys), hi = Math.max(...ys);
    if (k === 2) ctx.cuts.push({ ring, minY: Math.min(lo, ...run.map((i) => pi.deck[i]!).filter((y) => !Number.isNaN(y))) - 0.5, maxY: hi + 3, keepStructure: true });
    else ctx.cuts.push({ ring, minY: lo - 2.5, maxY: hi + 1.5 });
  }, 60);
  runs<number>(ctx, pi, (q, i, st) => (covers(q, i, st) === 2 ? 1 : null), (_k, run) => {
    const st = pi.styles[run[0]!]!;
    const reach = (q: TrackSample, sd: number) => sd * (shoulderOf(st) && on(st, 'shoulders', sd) ? Ctx.edge(q, sd) : q.halfWidth);
    for (let j = 0; j < run.length - 1; j++) {
      const a = S[run[j]!]!, b = S[run[j + 1]!]!;
      ctx.cover.push([Ctx.pt(a, reach(a, 1)), Ctx.pt(a, reach(a, -1)), Ctx.pt(b, reach(b, -1)), Ctx.pt(b, reach(b, 1))]);
    }
  });
  // Close any gap between the tarmac and the deck carrying it.
  runs<number>(ctx, pi, (q, i, st) => (covers(q, i, st) === 2 && on(st, 'structure') && !overParent(ctx, pi, q, i) ? 1 : null), (_k, run) => {
    const q0 = S[run[0]!]!, g = ctx.geo(q0.mainS, 'solid'), m = mat(pi.styles[run[0]!]!.theme.concrete, { pat: P.concrete });
    const js = thin(pi, run, 10).map((j) => run[j]!);
    const drop = (i: number) => Math.max(0.3, S[i]!.pos.y - (Number.isNaN(pi.deck[i]!) ? S[i]!.pos.y : pi.deck[i]!) + 0.3);
    for (const sd of [1, -1]) for (let j = 0; j < js.length - 1; j++) {
      const a = js[j]!, b = js[j + 1]!, A = Ctx.pt(S[a]!, sd * Ctx.edge(S[a]!, sd), ctx.lift), B = Ctx.pt(S[b]!, sd * Ctx.edge(S[b]!, sd), ctx.lift);
      const da = drop(a), db = drop(b), v = S[a]!.s, L = (b > a ? S[b]!.s : pi.p.length) - v;
      g.quad2(add(A, UP, -da), add(B, UP, -db), B, A, m, [v, 0.6, v + L, 0.6, v + L, 0.6 + db, v, 0.6 + da]);
    }
  }, 200);
}

export function strip(g: Geo, base: number, rows: number, cols: number) {
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = base + r * cols + c;
    g.idx.push(a, a + 1, a + cols + 1, a, a + cols + 1, a + cols);
  }
}

function buildKerbs(ctx: Ctx, pi: PathInfo, side: 1 | -1) {
  const S = pi.p.samples;
  runs<string>(ctx, pi, (q, i, st) => ((side > 0 ? pi.kerbL[i] : pi.kerbR[i]) && q.solid && st.kerbs !== 'none' && st.surface !== 'none' && !rough(st.surface) && on(st, 'kerbs', side) && on(st, 'markings', side) && (side > 0 ? q.edgeL : q.edgeR) !== 'drop' && !(side > 0 ? pi.openL[i] : pi.openR[i]) ? `${st.kerbs}|${st.theme.id}` : null), (kk, run) => {
    const k = kk.split('|')[0];
    const t = pi.styles[run[0]!]!.theme;
    const g = ctx.geo(S[run[0]!]!.mainS, 'solid');
    const a = S[run[0]!]!.s, L = (run.length - 1) * pi.p.spacing;
    if (L < 6) return;
    const city = k === 'city';
    const N = Math.max(2, Math.round(L / (city ? 1 : 2)));
    const kp = t.id === 'garden' ? { pat: P.stone } : { pat: ctx.opts.scanned && (t.id === 'night-circuit' || ctx.local) ? P.kerb : P.paint, rough: 0.6 };
    const mA = mat(t.kerb[0], kp), mB = mat(t.kerb[1], kp);
    const prof = (f: number, w: number, out: number): [number, number][] => {
      const h = (city ? 0.14 : 0.07) * Math.min(1, f), o = out ? -0.1 : -0.1 - w;
      return city ? [[o, -0.02], [o + 0.08, h + 0.02], [o + w, h + 0.02], [o + w + 0.05, -0.02]]
        : [[o, 0.0], [o + w * 0.7, h + 0.02], [o + w * 0.85, h + 0.05 * Math.min(1, f) + 0.02], [o + w, -0.02]];
    };
    for (let n = 0; n < N; n++) {
      const s0 = a + (n / N) * L, s1 = a + ((n + 1) / N) * L;
      const q0 = ctx.frameAt(pi, s0), q1 = ctx.frameAt(pi, s1);
      const sh = side > 0 ? q0.shoulderL : q0.shoulderR;
      const w = city ? 0.35 : 1.2;
      const out = sh >= w ? 1 : 0;
      const o0 = Ctx.pt(q0, side * q0.halfWidth, ctx.lift), o1 = Ctx.pt(q1, side * q1.halfWidth, ctx.lift);
      if (joinedK(ctx, pi, o0, o1)) continue;
      const f = Math.min(n, N - 1 - n);
      const stations = [{ o: o0, out: Ctx.outDir(q0, side), v: s0 }, { o: o1, out: Ctx.outDir(q1, side), v: s1 }];
      if (n === 0) stations[0]!.o = add(o0, UP, -0.08);
      if (n === N - 1) stations[1]!.o = add(o1, UP, -0.08);
      const ht = !city && t.id === 'night-circuit' ? ctx.heroOn(pi, s0) : -1;
      if (ht >= 0) {
        const cell = ctx.lod(ht), m = n % 2 ? mB : mA;
        extrude(cell.far, stations, prof(f + 1, w, out), m, { caps: n === 0 || n === N - 1 });
        cell.add((n) => heroKerb(n, stations[0]!, stations[1]!, out ? -0.1 : -0.1 - w, w, Math.min(1, f + 1), m));
      } else extrude(g, stations, prof(f + 1, w, out), n % 2 ? mB : mA, { caps: n === 0 || n === N - 1 });
    }
    ctx.count('kerbs');
  });
}

/** Frame sheared to the deck's banking and grade, so cross members stay under the surface. */
function deckFrame(ctx: Ctx, pi: PathInfo, s: number, halfLen: number, halfW: number): Frame {
  const q = ctx.frameAt(pi, s), lv = ctx.frame(pi, s);
  const f = new Frame(lv.o, [lv.x[0], -q.crossSlope, lv.x[2]], UP, [lv.z[0], -(q.grade ?? 0), lv.z[2]]);
  // Lower it wherever twist or a crest brings the real surface below that plane.
  let sag = 0;
  for (const z of [-halfLen, 0, halfLen]) {
    const r = ctx.frameAt(pi, s - z);
    for (const d of [-halfW, 0, halfW]) sag = Math.max(sag, f.p(-d, 0, z)[1] - Ctx.pt(r, d)[1]);
  }
  return new Frame([lv.o[0], lv.o[1] - sag, lv.o[2]], f.x, UP, f.z);
}

function buildStructure(ctx: Ctx, pi: PathInfo) {
  const S = pi.p.samples;
  runs<string>(ctx, pi, (q, i, st) => (q.solid && !onDeck(pi, i) && st.structure !== 'none' && st.surface !== 'none' && on(st, 'structure') && !overParent(ctx, pi, q, i) ? st.structure : null), (kind, run) => {
    const q0 = S[run[0]!]!, st = pi.styles[run[0]!]!, t = st.theme;
    const g = ctx.geo(q0.mainS, 'solid'), gd = ctx.geo(q0.mainS, 'detail'), gf = ctx.geo(q0.mainS, 'fence');
    const js = thin(pi, run, 10).map((j) => run[j]!);
    if (kind === 'hull') { hullStructure(ctx, pi, run, js); return; }
    if (kind === 'embankment' || kind === 'trestle' || (kind === 'pontoon' && st.surface === 'timber')) { lowStructure(ctx, pi, run, js, kind); return; }
    const concrete = kind === 'concrete' || kind === 'solid';
    const float = kind === 'pontoon';
    const depth = kind === 'steel' ? 1.1 : kind === 'concrete' ? 1.4 : 0.5;
    const body = concrete ? mat(t.concrete, { pat: P.concrete }) : float ? mat(0x3a4046, { pat: P.paint, rough: 0.6 }) : mat(t.trim, { pat: P.metal, metal: 0.4, rough: 0.5 });
    const steel = mat(t.metal, { pat: P.metal, metal: 0.7, rough: 0.45 });
    const lip = mat(0xa8a69e, { pat: P.concrete });
    let acc = 0;
    // Fascia and underside.
    for (const side of [1, -1]) {
      const stations = js.map((i, j) => { if (j) acc += (pi.p.spacing * (run.length - 1)) / (js.length - 1); const q = S[i]!; return { o: Ctx.pt(q, side * Ctx.edge(q, side), ctx.lift), out: Ctx.outDir(q, side), v: acc }; });
      extrude(g, stations, [[0, 0], [0.12, 0], [0.12, -0.15]], lip);
      extrude(g, stations, [[0.12, -0.15], [0.12, -depth], [-0.6, -depth]], body, { ao: [1, 0.8, 0.6] });
    }
    for (let j = 0; j < js.length - 1; j++) {
      const a = S[js[j]!]!, b = S[js[j + 1]!]!;
      g.quad(Ctx.pt(a, Ctx.edge(a, 1) - 0.6, -depth), Ctx.pt(b, Ctx.edge(b, 1) - 0.6, -depth), Ctx.pt(b, -Ctx.edge(b, -1) + 0.6, -depth), Ctx.pt(a, -Ctx.edge(a, -1) + 0.6, -depth), body, undefined, 0.6);
    }
    // End faces where the next stretch is open.
    const i0 = run[0]!, il = run[run.length - 1]!;
    for (const [i, dirI] of [[i0, -1], [il, 1]] as const) {
      const nb = dirI < 0 ? ctx.prev(pi, i) : S[i];
      if (nb?.solid) continue;
      const q = S[i]!; const L = Ctx.edge(q, 1), R = Ctx.edge(q, -1);
      const a = Ctx.pt(q, -L * dirI, -depth), b = Ctx.pt(q, R * dirI, -depth), c = Ctx.pt(q, R * dirI, ctx.lift), d = Ctx.pt(q, -L * dirI, ctx.lift);
      g.quad2(a, b, c, d, body);
      g.quad2(add(a, UP, depth - 0.4), add(b, UP, depth - 0.4), c, d, mat(SIGNALS.caution, { pat: P.hazard, c2: 0x151515 }));
    }
    const len = (run.length - 1) * pi.p.spacing;
    const pitch = kind === 'scaffold' ? 5 : kind === 'solid' ? 8 : float ? 6 : kind === 'steel' ? 18 : 24;
    const skirt = mat(t.cloth[1] ?? t.trim, { pat: P.cloth, rough: 0.9 });
    let prevRow: { top: V3; bot: V3 }[] | null = null;
    for (let s = pitch / 2 > len ? len / 2 : 0; s <= len + 0.01; s += pitch) {
      const q = ctx.frameAt(pi, q0.s + s);
      const W = [Ctx.edge(q, 1), Ctx.edge(q, -1)];
      // Cross members follow the banking and grade so they stay under the deck.
      const f = deckFrame(ctx, pi, q0.s + s, float ? 2.7 : 0.6, Math.max(W[0]!, W[1]!));
      const cx = (W[1]! - W[0]!) / 2;
      const nCol = kind === 'scaffold' ? Math.max(2, Math.round((W[0]! + W[1]!) / 5) + 1) : W[0]! + W[1]! > 18 ? 3 : 2;
      const row: { top: V3; bot: V3 }[] = [];
      for (let c = 0; c < nCol; c++) {
        const inset = kind === 'scaffold' || kind === 'solid' || float ? 0.5 : Math.min(3, W[0]! * 0.4);
        const d = lerp(W[0]! - inset, -W[1]! + inset, c / (nCol - 1));
        const top = Ctx.pt(q, d, -depth);
        const by = ctx.base(top[0], top[2], top[1], q.kind);
        row.push({ top, bot: [top[0], by - 0.3, top[2]] });
      }
      const h = Math.max(row[0]!.top[1] - row[0]!.bot[1], row[nCol - 1]!.top[1] - row[nCol - 1]!.bot[1]);
      if (float) {
        const hull = mat(0x9a9c9a, { pat: P.paint, rough: 0.7 });
        g.box(f, cx, -0.8, 0, W[0]! + W[1]! - 0.4, 0.6, 5.4, hull);
        // A raised floating deck still needs legs down to the water.
        if (h > 1.2 && (Math.round(s / pitch) % 3 === 0 || s + pitch > len) && !ctx.covered(q.pos.x, q.pos.y, q.pos.z)) {
          g.box(f, cx, -1.4, 0, (W[0]! + W[1]!) * 0.8, 0.6, 1, steel, true);
          for (const c of [0, nCol - 1]) {
            const d = c ? -W[1]! * 0.6 : W[0]! * 0.6, top = Ctx.pt(q, d, -1.4), y = ctx.base(top[0], top[2], top[1], q.kind) - 0.5;
            g.tube([top[0], y, top[2]], top, 0.5, 0.5, steel, 8);
            g.tube([top[0], y, top[2]], [top[0], Math.min(top[1], y + 1.8), top[2]], 0.85, 0.8, mat(t.concrete, { pat: P.concrete }), 8, true);
          }
        }
      } else if (kind === 'solid') {
        if (prevRow) for (const c of [0, prevRow.length - 1]) { const A = prevRow[c ? prevRow.length - 1 : 0]!, B = row[c ? row.length - 1 : 0]!; g.quad2(A.bot, B.bot, add(B.top, UP, 0.1), add(A.top, UP, 0.1), body); }
        // Cross rib: sloped top tucked under the deck, foot in the ground.
        const hw = (W[0]! + W[1]!) / 2 - 0.6, foot = Math.min(row[0]!.bot[1], row[nCol - 1]!.bot[1]);
        const A = f.p(cx - hw, -0.4, -0.25), B = f.p(cx + hw, -0.4, -0.25), C = f.p(cx + hw, -0.4, 0.25), E2 = f.p(cx - hw, -0.4, 0.25);
        const lo = (p: V3): V3 => [p[0], Math.min(foot, p[1]), p[2]];
        g.quad(E2, C, B, A, body);
        for (const [m, n] of [[E2, C], [C, B], [B, A], [A, E2]] as const) g.quad(lo(m), lo(n), n, m, body, undefined, 0.85);
      } else if (row.some((r) => r.top[1] - r.bot[1] > 0.5) && !ctx.covered(q.pos.x, q.pos.y, q.pos.z)) {
        if (kind === 'scaffold') {
          for (let c = 0; c < nCol; c++) {
            const { top, bot } = row[c]!;
            (c === 0 || c === nCol - 1 ? g : gd).tube(bot, top, 0.07, 0.07, steel, 4);
            gd.tube(add(bot, UP, 0.2), add(bot, UP, 0.36), 0.3, 0.3, steel, 4, true, true);
            if (prevRow?.length === nCol && (c === 0 || c === nCol - 1)) {
              const A = prevRow[c]!;
              const levels = Math.min(4, Math.max(1, Math.round(h / 2.2)));
              for (let l = 0; l < levels; l++) {
                const dy = Math.min(h - 0.6, 13) / levels, y = -l * dy;
                gd.tube(add(A.top, UP, y - dy), add(top, UP, y - dy), 0.04, 0.04, steel, 3);
                if ((l + Math.round(s / pitch)) % 2 === 0) gd.tube(add(A.top, UP, y), add(top, UP, y - dy), 0.035, 0.035, steel, 3);
              }
            }
            if (c > 0) gd.tube(add(row[c - 1]!.top, UP, -0.1), add(top, UP, -0.1), 0.06, 0.06, steel, 3);
          }
          // Fabric skirt hanging from the fascia, with netting below.
          if (prevRow?.length === nCol) for (const c of [0, nCol - 1]) {
            const A = prevRow[c]!, B = row[c]!;
            const drop = Math.min(h - 0.3, 1.6);
            const off = mul(norm(sub(B.top, [q.pos.x, B.top[1], q.pos.z])), 0.55);
            const a1 = add(add(A.top, off), UP, 0.05), b1 = add(add(B.top, off), UP, 0.05);
            g.quad2(add(a1, UP, -drop), add(b1, UP, -drop), b1, a1, skirt);
            if (h > 2.5) fenceQuad(gf, A.bot, B.bot, add(B.top, UP, -drop), add(A.top, UP, -drop), 2, [0.05, 0.05, 0.06], 0.5);
          }
        } else {
          g.box(f, cx, -depth - 0.5, 0, (W[0]! + W[1]!) * 0.85, 1.1, 1.2, concrete ? body : steel, true);
          const hh = Math.max(h, 1);
          for (const { top, bot } of row) {
            const r = concrete ? 0.9 : 0.45;
            g.tube(bot, top, r, r, kind === 'steel' ? steel : body, 8);
            if (!concrete) g.tube(bot, add(bot, UP, 1.8), r * 1.6, r * 1.5, mat(t.concrete, { pat: P.concrete }), 8, true);
            if (hh > 4.5) g.tube(add(top, UP, -3.5), [lerp(top[0], q.pos.x, -0.3), lerp(top[1], q.pos.y - depth, -0.3) - 0.2, lerp(top[2], q.pos.z, -0.3)], r * 0.5, r * 0.5, concrete ? body : steel, 4);
          }
          if (!concrete && hh > 6) {
            const mid: V3 = [(row[0]!.top[0] + row[1]!.top[0]) / 2, row[0]!.top[1] - Math.min(h * 0.6, 8), (row[0]!.top[2] + row[1]!.top[2]) / 2];
            for (const { top } of row) g.tube(mid, add(top, UP, -1.5), 0.2, 0.2, steel, 4);
            g.tube(add(row[0]!.top, UP, mid[1] - row[0]!.top[1]), add(row[1]!.top, UP, mid[1] - row[1]!.top[1]), 0.2, 0.2, steel, 4);
          }
        }
      }
      prevRow = row;
    }
    if (kind === 'steel') for (const k of [-0.5, 0.5]) {
      const stations = js.map((i) => ({ o: Ctx.pt(S[i]!, S[i]!.halfWidth * k, -depth + 0.1), out: Ctx.outDir(S[i]!, 1), v: S[i]!.s }));
      extrude(g, stations, [[0.2, 0.2], [0.2, -0.9], [-0.2, -0.9], [-0.2, 0.2]], steel);
    }
    ctx.count('structures');
  }, 200);
}

export function fenceQuad(g: Geo, a: V3, b: V3, c: V3, d: V3, kind: number, col: V3, extra = 0, u0 = 0) {
  const ab = sub(b, a), ad = sub(d, a);
  const w = Math.hypot(...ab), h = Math.hypot(...ad);
  const n = norm([ab[1] * ad[2] - ab[2] * ad[1], ab[2] * ad[0] - ab[0] * ad[2], ab[0] * ad[1] - ab[1] * ad[0]]);
  const m = [kind, extra, 0, 0], z = [0, 0, 0, 0];
  const i = g.raw(a, n, u0, 0, col, m, z);
  g.raw(b, n, u0 + w, 0, col, m, z); g.raw(c, n, u0 + w, h, col, m, z); g.raw(d, n, u0, h, col, m, z);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

export const D = { rect: 0, grid: 1, start: 2, arrow: 3, shadow: 4, foot: 5, landing: 6, hatch: 7, ring: 8, launch: 9, brake: 10, wornHatch: 11, ripple: 12 } as const;

/** Decal draped over the surface, centred at (s, d). */
export function decal(ctx: Ctx, pi: PathInfo, s: number, d: number, hw: number, hl: number, kind: number, col: V3 = [0.62, 0.62, 0.6], k = 1) {
  const g = ctx.at(pi, s, 'decal');
  const rows = Math.max(1, Math.ceil(hl / 1.5)); const base = g.count;
  for (let r = 0; r <= rows; r++) {
    const y = -hl + (2 * hl * r) / rows;
    const q = ctx.frameAt(pi, s + y), n = normalOf(q);
    for (const x of [-hw, hw]) g.raw(Ctx.pt(q, d - x, ctx.lift + 0.006), n, x, y, col, [kind, hw, hl, k], [0, 0, 0, 0]);
  }
  strip(g, base, rows + 1, 2);
}

function buildMarkings(ctx: Ctx) {
  const main = ctx.paths[0]!, t = ctx.track;
  const ok = (pi: PathInfo, s: number) => { const q = ctx.sample(pi, s), st = ctx.style(pi, s); return q.solid && st.surface !== 'none' && on(st, 'markings') && on(st, 'surface'); };
  const lines = t.closed ? [t.startS] : [t.startS, t.finishS];
  for (const s of lines) {
    const ss = t.closed ? s : clampS(s, main.p.length);
    if (ok(main, ss)) decal(ctx, main, ss, 0, ctx.sample(main, ss).halfWidth - 0.6, 1.35, D.start);
  }
  for (const g of t.grid ?? []) {
    let best = Infinity, bs = 0, bd = 0;
    ctx.near(g.x, g.z, 20, (q) => {
      if (q.path !== 0) return;
      const dd = (q.pos.x - g.x) ** 2 + (q.pos.z - g.z) ** 2 + (q.pos.y - g.y) ** 2 * 4;
      if (dd < best) {
        best = dd; const dx = g.x - q.pos.x, dz = g.z - q.pos.z, c = Math.cos(q.heading), sn = Math.sin(q.heading);
        bs = q.s + (-sn * dx - c * dz); bd = -c * dx + sn * dz;
      }
    });
    if (best < 400 && ok(main, bs)) {
      decal(ctx, main, bs, bd, 1.25, 1.5, D.grid); ctx.count('gridBoxes');
      if (ctx.theme.id === 'night-circuit' && (t.closed || bs > 0)) decal(ctx, main, bs + 3.5, bd, 1, 4.5, D.launch, [0.012, 0.012, 0.012], 0.8);
    }
  }
  for (const pi of ctx.paths) {
    if (!pi) continue;
    for (const h of (t.hazards ?? []).filter((h) => h.path === pi.p.index)) {
      for (let k = 0; k < 3; k++) { const s = h.s - 30 - k * 5 - (h.motion?.travel ?? 0); if (ok(pi, s)) decal(ctx, pi, s, h.offset, Math.max(1.2, Math.min(3, h.radius)), 1.6, D.arrow, lin(SIGNALS.caution)); }
    }
    for (const gl of (t.glides ?? []).filter((g) => g.path === pi.p.index)) {
      const L = Math.min(80, gl.landing1 - gl.landing0);
      if (L > 20 && ok(pi, gl.landing0 + L / 2)) decal(ctx, pi, gl.landing0 + L / 2, 0, ctx.sample(pi, gl.landing0 + L / 2).halfWidth - 1, L / 2, D.landing, lin(SIGNALS.glide), 0.9);
    }
    // Worn braking ticks beside the edge line ahead of hard corners.
    if (ctx.theme.id === 'night-circuit' && pi.p.index === 0) for (const c of pi.corners) {
      if (c.turnDeg < 55 || c.radius > 110) continue;
      for (let k = 0; k < 5; k++) {
        const s = c.s0 - 12 - k * 9, q = ctx.sample(pi, s), st = ctx.style(pi, s);
        if ((!pi.p.closed && s < 0) || !ok(pi, s) || st.surface !== 'asphalt' || !on(st, 'markings', -c.dir) || (c.dir > 0 ? pi.openR[q.index] : pi.openL[q.index])) continue;
        decal(ctx, pi, s, -c.dir * (q.halfWidth - 1.6), 0.9 - k * 0.1, 0.5, D.brake, [0.5, 0.49, 0.46], 0.75);
      }
    }
    // Hatched threshold before partial-width ramps.
    for (const r of (t.ramps ?? []).filter((r) => r.path === pi.p.index)) {
      const s = r.s - r.length - 2;
      if (ok(pi, s) && !r.glide && !r.auto && r.height > 0.05) {
        if (!ctx.local && ctx.heroOn(pi, s) >= 0) decal(ctx, pi, s, r.offset, r.width / 2 - 0.7, 0.8, D.wornHatch, mul(lin(SIGNALS.caution), 0.72), 0.95);
        else decal(ctx, pi, s, r.offset, r.width / 2, 1, D.hatch, lin(SIGNALS.caution), 0.85);
      }
    }
  }
}
const clampS = (s: number, L: number) => Math.min(L - 2, Math.max(2, s));

/** Junction stretch of a branch, where underside slabs would poke through the parent road. */
const overParent = (ctx: Ctx, pi: PathInfo, q: TrackSample, i: number) => !!pi.p.branch && !!(q.overlap || pi.openL[i] || pi.openR[i]) && !!ctx.under(pi, Ctx.pt(q, 0), q.halfWidth * 0.5, true);
const joinedK = (ctx: Ctx, pi: PathInfo, a: V3, b: V3) => ctx.joined.has(pi.p.index) && !!(ctx.under(pi, a, 1.5) || ctx.under(pi, b, 1.5));

/** Fill the thin wedges left between a parent road and a branch where their walls were cut away. */
function fillMouths(ctx: Ctx) {
  for (const pi of ctx.paths) {
    if (!pi?.p.branch) continue;
    const S = pi.p.samples, lift = ctx.lift - 0.02;
    for (const side of [1, -1]) {
      let prev: [V3, V3] | null = null;
      for (let i = 0; i < S.length; i++) {
        const q = S[i]!, st = pi.styles[i]!, at = (d: number) => Ctx.pt(q, side * d, lift);
        const wall = (k: number) => { const r = S[k]; return !!r && (side > 0 ? r.wallL : r.wallR); };
        const edge = Ctx.edge(q, side);
        let cur: [V3, V3] | null = null, o: TrackSample | null = null;
        if (q.solid && (side > 0 ? pi.openL[i] : pi.openR[i]) && (!wall(i) || !wall(i - 1) || !wall(i + 1)) && st.surface !== 'none' && st.surface !== 'markings' && on(st, 'surface')) {
          o = ctx.under(pi, at(edge), 12, true);
          if (o) {
            const l = lateral(o, at(edge)), sg = Math.sign(l) || 1, inner = Math.min(Math.abs(l), o.halfWidth - 0.6);
            const p = Ctx.pt(o, sg * inner, lift);
            const along = -(at(edge)[0] - o.pos.x) * Math.sin(o.heading) - (at(edge)[2] - o.pos.z) * Math.cos(o.heading);
            cur = [at(Math.max(0, edge - 1)), [p[0] - Math.sin(o.heading) * along, p[1], p[2] - Math.cos(o.heading) * along]];
          }
        }
        if (prev && cur && o) {
          const pst = ctx.paths[o.path]!.styles[o.index]!;
          const id = (pst.surface === 'none' || pst.surface === 'markings' || rough(pst.surface) ? st.surface : pst.surface) as SurfId;
          const g = ctx.geo(q.mainS, 'road'), c = mul(surfColor(id, pst.theme), 0.97), k = g.count, n = normalOf(q);
          const par = ctx.paths[o.path]!, mapped = !!ctx.hero?.whole && (ctx.local || par.styles[o.index]!.theme.id === 'night-circuit') && ctx.hero.spans.some((sp) => sp.path === par.p.index);
          for (const p of [prev[0], prev[1], cur[1], cur[0]]) {
            // On the baked route the wedge borrows its parent's coordinates.
            const f = -(p[0] - o.pos.x) * Math.sin(o.heading) - (p[2] - o.pos.z) * Math.cos(o.heading);
            g.raw(p, n, mapped ? lateral(o, p) : p[0], mapped ? o.s + f : p[2], c, [0, SURF[mapped ? detailId(id, pst, o) : id], 0, 0.2], [0, 0, 0, 0]);
          }
          if (mapped) ctx.roadSpans.push({ path: par.p.index, g, a: k, b: g.count });
          if (dot(cross(sub(prev[1], prev[0]), sub(cur[1], prev[0])), UP) > 0) g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); else g.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
        }
        prev = cur;
      }
    }
  }
}

function dot(a: V3, b: V3) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

/** Plated steel hull of a barge, reaching below the waterline. */
function hullStructure(ctx: Ctx, pi: PathInfo, run: number[], js: number[]) {
  const S = pi.p.samples, q0 = S[run[0]!]!, g = ctx.geo(q0.mainS, 'solid'), gd = ctx.geo(q0.mainS, 'detail');
  const body = mat(0x4a403a, { pat: P.rust, rough: 0.8 }), band = mat(0x5a3a32, { pat: P.rust, rough: 0.85 }), fender = mat(0x1c1c1c, { pat: P.rubber, rough: 0.9 });
  const drop = (q: TrackSample) => Math.min(6, Math.max(1.2, q.pos.y - ctx.base(q.pos.x, q.pos.z, q.pos.y, 'deck')));
  const D0 = drop(S[run[run.length >> 1]!]!), mid = Math.min(D0 * 0.6, Math.max(0.5, D0 - 1.5));
  for (const side of [1, -1]) {
    const stations = js.map((i) => ({ o: Ctx.pt(S[i]!, side * Ctx.edge(S[i]!, side), ctx.lift), out: Ctx.outDir(S[i]!, side), v: S[i]!.s }));
    extrude(g, stations, [[0, 0], [0.25, 0], [0.25, -mid]], body, { ao: [1, 1, 0.8] });
    extrude(g, stations, [[0.25, -mid], [0.2, -D0], [-0.8, -D0]], band, { ao: [0.8, 0.6, 0.5] });
    extrude(gd, stations, [[0.25, -0.12], [0.35, -0.18], [0.35, -0.32], [0.25, -0.38]], fender);
  }
  for (const [i, sg] of [[run[0]!, -1], [run[run.length - 1]!, 1]] as const) {
    const q = S[i]!, a = Ctx.pt(q, Ctx.edge(q, 1) + 0.25, ctx.lift), b = Ctx.pt(q, -Ctx.edge(q, -1) - 0.25, ctx.lift);
    const f: V3 = [-Math.sin(q.heading) * sg * 0.8, -D0, -Math.cos(q.heading) * sg * 0.8];
    g.quad2(add(a, f), add(b, f), b, a, body);
  }
  ctx.count('structures');
}

/** Ground-hugging and timber structures. Skirts always reach the ground or water. */
function lowStructure(ctx: Ctx, pi: PathInfo, run: number[], js: number[], kind: 'embankment' | 'trestle' | 'pontoon') {
  const S = pi.p.samples, q0 = S[run[0]!]!, t = pi.styles[run[0]!]!.theme;
  const g = ctx.geo(q0.mainS, 'solid'), gd = ctx.geo(q0.mainS, 'detail');
  const masonry = t.id === 'river' || t.id === 'garden' || t.id === 'heritage';
  const wall = masonry ? mat(t.concrete, { pat: P.stone }) : mat(t.concrete, { pat: P.concrete });
  const wood = mat(0x6b4a30, { pat: P.wood, rough: 0.85 });
  const edgeAt = (i: number, side: number, h = 0) => Ctx.pt(S[i]!, side * Ctx.edge(S[i]!, side), ctx.lift + h);
  const skirt = (a: V3, b: V3, m: typeof wall, v: number, drop = Infinity, slope = 0, out: V3 = [0, 0, 0]) => {
    const foot = (p: V3): V3 => {
      const y = Math.max(p[1] - drop, Math.min(p[1], ctx.base(p[0], p[2], p[1], 'deck')) - (drop < Infinity ? 0.05 : 0.4));
      return [p[0] + out[0] * (p[1] - y) * slope, y, p[2] + out[2] * (p[1] - y) * slope];
    };
    const fa = foot(a), fb = foot(b), L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const uv = [v, 0, v + L, 0, v + L, b[1] - fb[1], v, a[1] - fa[1]];
    g.quad2(fa, fb, b, a, m, uv);
  };
  const face = (body: typeof wall, drop = Infinity, slope = 0, off = 0) => {
    for (const side of [1, -1]) for (let j = 0; j < js.length - 1; j++) {
      const i = js[j]!, k = js[j + 1]!;
      if (side > 0 ? pi.openL[i] || pi.openL[k] : pi.openR[i] || pi.openR[k]) continue;
      const o = Ctx.outDir(S[i]!, side), a = add(edgeAt(i, side, off), o, 0.03), b = add(edgeAt(k, side, off), Ctx.outDir(S[k]!, side), 0.03);
      skirt(a, b, body, S[i]!.s, drop, slope, o);
    }
  };
  if (kind === 'embankment') { face(mat(t.concrete, { pat: P.concrete }), 0.18); for (const side of [1, -1]) for (let j = 0; j < js.length - 1; j++) { const i = js[j]!, k = js[j + 1]!; if (side > 0 ? pi.openL[i] || pi.openL[k] : pi.openR[i] || pi.openR[k]) continue; skirt(edgeAt(i, side, -0.18), edgeAt(k, side, -0.18), wall, S[i]!.s, Infinity, masonry ? 0.12 : 0.25, Ctx.outDir(S[i]!, side)); } ctx.count('structures'); return; }
  const hull = mat(0x30363c, { pat: P.rubber, rough: 0.6 });
  face(wood, 0.35);
  const under = (h: number, m: typeof wall) => { for (let j = 0; j < js.length - 1; j++) { const i = js[j]!, k = js[j + 1]!; g.quad(edgeAt(i, 1, h), edgeAt(k, 1, h), edgeAt(k, -1, h), edgeAt(i, -1, h), m, undefined, 0.6); } };
  under(-0.35, wood);
  const len = (run.length - 1) * pi.p.spacing, pitch = 9;
  for (let s = 0; s <= len; s += pitch) {
    const q = ctx.frameAt(pi, q0.s + s), L = Ctx.edge(q, 1), R = Ctx.edge(q, -1), f = ctx.frame(pi, q0.s + s);
    const n = Math.max(2, Math.round((L + R) / 5) + 1);
    const floor = ctx.base(q.pos.x, q.pos.z, q.pos.y, 'deck'), h = q.pos.y - floor;
    if (h < 0.5 || ctx.covered(q.pos.x, q.pos.y, q.pos.z)) continue;
    if (kind === 'pontoon' && (ctx.wet(q.pos.x, q.pos.z) !== null || !ctx.opts.site)) {
      for (const d of [-R + 2, 0, L - 2]) { g.box(f, -d, -0.75 + q.crossSlope * d - Math.abs(q.crossSlope) * 1.6 - Math.abs(q.grade ?? 0) * pitch * 0.5, 0, 3.2, 0.8, pitch - 0.6, hull, true); }
      for (const d of [-R, L]) gd.tube(f.p(-d * 1.02 - Math.sign(d) * 0.2, -0.6, -2), f.p(-d * 1.02 - Math.sign(d) * 0.2, -0.6, 2), 0.3, 0.3, mat(0x1a1a1a, { pat: P.rubber }), 6);
      if (h < 2.5) continue;
    }
    const top = kind === 'pontoon' ? -1.1 : -0.35;
    g.box(deckFrame(ctx, pi, q0.s + s, 0.15, Math.max(L, R)), (R - L) / 2, top - 0.15, 0, L + R - 0.2, 0.3, 0.3, wood, true);
    let last: V3 | null = null;
    for (let c = 0; c < n; c++) {
      const p = Ctx.pt(q, lerp(L - 0.4, -R + 0.4, c / (n - 1)), top), y = ctx.base(p[0], p[2], p[1], 'deck') - 0.5;
      (c === 0 || c === n - 1 ? g : gd).tube([p[0], y, p[2]], p, 0.25, 0.22, wood, 4, false, true);
      if (last && p[1] - y > 2.5) gd.tube(add(last, UP, -0.3), add(p, UP, -Math.min(3, p[1] - y)), 0.08, 0.08, wood, 3);
      last = p;
    }
  }
  ctx.count('structures');
}
