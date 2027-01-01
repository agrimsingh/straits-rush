import { fitTier, ownsEdge } from '../roads/iterate/cross-fit/plan';
import { Ctx, lateral, on, type LodCell, type PathInfo, type Style } from './ctx';
import { Frame, cross, dot, E, lerp3, Geo, P, UP, add, extrude, len, lin, mat, norm, rng, shade, sub, type Mat, type V3 } from './geo';
import { HULL_STEEL, heroHull, heroBalustrade, heroBoardMount, heroEdging, heroFence, heroFoam, heroGlass, heroHoard, heroHoarding, heroQuay, heroTimber, heroTyreWall, heroWall } from './hero';
import { buildCircuitKit } from './circuitkit';
import { mineBranch, recordOf } from './it/circuit-b/record';
import { openStreet, railing } from './openbarriers';
import { frond, shrub } from './planting';
import { D, fenceQuad, runs, strip } from './surface';
import type { Cell } from './textures';
import { SIGNALS, type Theme } from './themes';
import type { BarrierStyle } from './types';

export interface Station { o: V3; out: V3; v: number; m?: Mat }
const at = (s: Station, o: number, y: number): V3 => [s.o[0] + s.out[0] * o, s.o[1] + s.out[1] * o + y, s.o[2] + s.out[2] * o];

/** Flat sign. a = bottom-left, b = bottom-right as seen by the viewer. */
export function sign(g: Geo, a: V3, b: V3, c: V3, d: V3, cell: Cell, glow = 0.15, retro = 0, opt: { back?: boolean; flip?: boolean; u?: [number, number]; wave?: [number, number, number]; tint?: V3; age?: number } = {}) {
  const n = norm(cross(sub(b, a), sub(d, a)));
  const m = [glow, retro, opt.age ?? 0, opt.back ? 1 : 0];
  let [u0, u1] = opt.flip ? [cell.u1, cell.u0] : [cell.u0, cell.u1];
  if (opt.u) { const w = u1 - u0; [u0, u1] = [u0 + w * opt.u[0], u0 + w * opt.u[1]]; }
  const col = opt.tint ?? [1, 1, 1];
  const pts: [V3, number, number][] = [[a, u0, cell.v0], [b, u1, cell.v0], [c, u1, cell.v1], [d, u0, cell.v1]];
  const base = g.count;
  for (const [p, u, v] of pts) g.raw(p, n, u, v, col, m, opt.wave ? [opt.wave[0], opt.wave[1], opt.wave[2], 1] : [0, 0, 0, v === cell.v1 ? 1 : 0]);
  g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Which way u must run so text reads correctly from the inside. */
// Viewer looks along `out`, so their right is out x up.
const readsForward = (a: Station, b: Station) => dot(cross(a.out, UP), sub(b.o, a.o)) > 0;

function resample(st: Station[], step: number): Station[] {
  const out: Station[] = []; const acc = st[0]!.v; const total = st[st.length - 1]!.v - acc;
  const n = Math.max(1, Math.round(total / step)); let j = 0;
  for (let i = 0; i <= n; i++) {
    const v = acc + (total * i) / n;
    while (j < st.length - 2 && st[j + 1]!.v < v) j++;
    const A = st[j]!, B = st[j + 1]!, t = Math.min(1, Math.max(0, (v - A.v) / Math.max(1e-6, B.v - A.v)));
    out.push({ o: add(A.o, sub(B.o, A.o), t), out: add(A.out, sub(B.out, A.out), t), v });
  }
  return out;
}
function simplify(st: Station[], max = 8): Station[] {
  const out = [st[0]!];
  for (let i = 1; i < st.length - 1; i++) {
    const L = out[out.length - 1]!, c = st[i]!, n = st[i + 1]!;
    const d1 = norm(sub(c.o, L.o)), d2 = norm(sub(n.o, c.o));
    if (c.v - L.v >= max || d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2] < 0.9985) out.push(c);
  }
  out.push(st[st.length - 1]!);
  return out;
}

export function buildNoses(ctx: Ctx) {
  const trimmed = new Set<string>();
  for (const pi of ctx.paths) if (pi?.p.branch) nose(ctx, pi, trimmed);
  return trimmed;
}

/** Where catch fencing earns its place: in front of crowds, behind hard impact zones and beside landing zones. 1 = low, 2 = tall. */
export function fencePlan(ctx: Ctx, pi: PathInfo, side: 1 | -1): Uint8Array {
  const S = pi.p.samples, n = S.length, plan = new Uint8Array(n);
  const mark = (a: number, b: number, v: number) => {
    for (let s = a; s <= b; s += pi.p.spacing) { if (!pi.p.closed && (s < 0 || s > pi.p.length)) continue; const i = ctx.idx(pi, s); plan[i] = Math.max(plan[i]!, v); }
  };
  for (const c of pi.corners) if (c.dir !== side && c.turnDeg > 70 && c.radius < 70) mark(c.s0, c.apex + (c.length || c.s1 - c.s0) * 0.3, 2);
  for (const r of ctx.track.ramps ?? []) if (r.path === pi.p.index && r.height > 0.8) mark(r.s, r.s + 50, 1);
  for (const h of ctx.track.hazards ?? []) if (h.path === pi.p.index && h.offset * side >= 0) mark(h.s - 15, h.s + 15, 1);
  // Keep water frontage open.
  if (ctx.opts.site?.waterAt) for (let i = 0; i < n; i++) if (plan[i]) {
    const q = S[i]!;
    for (let o = 4; o <= 40; o += 12) { const p = Ctx.pt(q, side * (Ctx.edge(q, side) + o)); if (ctx.wet(p[0], p[2]) !== null) { plan[i] = 0; break; } }
  }
  for (const a of ctx.spectators) if (a.path === pi.p.id && a.side === side && a.kind !== 'marshal' && a.rows.length) mark(Math.min(a.s0, a.s1) - 6, Math.max(a.s0, a.s1) + 6, a.kind === 'stand' ? 2 : 1);
  return plan;
}

/** Stretches that run along open water, where a see-through barrier keeps the view. */
function shorePlan(ctx: Ctx, pi: PathInfo, side: 1 | -1) {
  const S = pi.p.samples, n = S.length, out = new Uint8Array(n), k = Math.max(1, Math.round(10 / pi.p.spacing));
  for (let i = 0; i < n; i += k) {
    const q = S[i]!;
    if (!q.solid || !pi.styles[i]!.picky[side > 0 ? 0 : 1]) continue;
    let open = false;
    for (const o of [3, 10, 20]) {
      const p = Ctx.pt(q, side * (Ctx.edge(q, side) + o));
      if (ctx.opts.site?.inBuilding?.(p[0], p[2], 0)) break;
      if (ctx.wet(p[0], p[2]) !== null) { open = true; break; }
    }
    if (open) for (let j = -k; j < 2 * k; j++) { const m = pi.p.closed ? (i + j + n) % n : i + j; if (m >= 0 && m < n && pi.styles[m]!.picky[side > 0 ? 0 : 1]) out[m] = 1; }
  }
  return out;
}

export function buildBarriers(ctx: Ctx, trimmed = buildNoses(ctx)) {
  fitTier.medium = !!ctx.opts.inCity && ctx.tier > 0;
  // Here, so wall hardware only goes on barriers that are actually drawn.
  buildCircuitKit(ctx, ctx.theme.openSides ? 'all' : 'wall');
  const walls = ctx.track.walls ?? [];
  for (const pi of ctx.paths) {
    if (!pi) continue;
    for (const side of [1, -1] as const) {
      const need = pi.styles.some((x) => x.picky[side > 0 ? 0 : 1]) ? fencePlan(ctx, pi, side) : null;
      const shore = need && ctx.opts.site?.waterAt ? shorePlan(ctx, pi, side) : null;
      const guard = (i: number, st: Style) => (side > 0 ? st.bL : st.bR) === 'fence' && on(st, 'fence', side) ? (st.picky[side > 0 ? 0 : 1] ? need![i]! : 2) : 0;
      const crossed = crossings(ctx, pi, side);
      const pick = (i: number, st: Style): BarrierStyle | null => {
        const q = pi.p.samples[i]!;
        if (crossed?.[i]) return null;
        if (!q.solid || !(side > 0 ? q.wallL : q.wallR) || (trimmed.size && trimmed.has(`${q.path}:${side}:${i}`)) || (side > 0 ? q.rideL : q.rideR) || !on(st, 'barriers', side)) return null;
        let b = side > 0 ? st.bL : st.bR;
        if (shore?.[i] && st.picky[side > 0 ? 0 : 1] && !guard(i, st)) return 'balustrade';
        if ((side > 0 ? pi.impactL[i] : pi.impactR[i]) && (b === 'fence' || b === 'wall' || b === 'hoarding' || b === 'timber' || b === 'quay' || b === 'hedge' || b === 'street' || b === 'railing')) b = st.impact;
        if (b === 'fence' && !guard(i, st)) b = 'wall';
        return b === 'none' ? null : b;
      };
      runs<string>(ctx, pi, (_q, i, st) => { const b = pick(i, st); // The Lau Pa Sat landmark builds its own railing along the corridor through its hall.
          const own = b && ctx.opts.inCity && (pi.p.samples[i]!.style === 'ironhall' || ownsEdge(ctx.track.id, pi.p.index, pi.p.samples[i]!.s, b, ctx.tier));
          return b && `${b}|${b === 'fence' || b === 'foam' || b === 'tyre' ? guard(i, st) : 0}${own ? '|own' : ''}`; }, (key, run) => {
        const [name, lv, own] = key.split('|'), b = name as BarrierStyle, level = Number(lv);
        const q0 = pi.p.samples[run[0]!]!, st = pi.styles[run[0]!]!;
        const stations: Station[] = run.map((i, j) => { const q = pi.p.samples[i]!; return { o: Ctx.pt(q, side * Ctx.edge(q, side)), out: Ctx.outDir(q, side), v: q0.s + j * pi.p.spacing }; });
        // A run carries one sample past its end. Where the wall stops at a junction, that sample lies on the other road.
        const tail = pi.p.samples[run[run.length - 1]!]!;
        if (ctx.joined.has(pi.p.index) && !(side > 0 ? tail.wallL : tail.wallR)) {
          const last = stations[stations.length - 1]!.o, prev = stations[stations.length - 2]!.o;
          const cut = walls.some((w) => { const c = w.points[w.points.length - 1]; return w.path === pi.p.index && w.side === side && !!c && Math.hypot(c.x - prev[0], c.z - prev[2]) < 5; });
          if (cut || ctx.under(pi, last, -0.3)) stations.pop();
        }
        // Join the precise cut end of the collision wall at junctions.
        if (ctx.joined.has(pi.p.index) && stations.length > 1) for (const end of [false, true]) {
          if (!end && trimmed.has(`${pi.p.index}:${side}:${run[0]! - 1}`)) continue;
          if (crossed?.[end ? run[run.length - 1]! : run[0]! - 1]) continue;
          const e = stations[end ? stations.length - 1 : 0]!, o = stations[end ? stations.length - 2 : 1]!;
          let best: V3 | null = null, bd = 5;
          for (const w of walls) {
            if (w.path !== pi.p.index || w.side !== side) continue;
            const c = w.points[end ? w.points.length - 1 : 0]!, p: V3 = [c.x, c.y, c.z], dd = len(sub(p, e.o));
            if (dd < bd && dot(sub(p, e.o), sub(e.o, o.o)) > 0) { bd = dd; best = p; }
          }
          if (best && bd > 0.1) { const st2 = { o: best, out: e.out, v: e.v + (end ? bd : -bd) }; if (end) stations.push(st2); else stations.unshift(st2); }
        }
        if (stations.length < 2) return;
        ctx.edgeCover.barriers.push({ points: stations.map((s) => s.o), kind: b });
        if (own) return;
        const fenceBehind = (b === 'foam' || b === 'tyre') && level > 0;
        const faced = pi.p.index === 0 ? ctx.hoardings.filter((h) => h.side === side) : [];
        const draw = (ss: Station[], hero: LodCell | null) => drawBarrier(ctx, q0.mainS, ss, b, st.theme, fenceBehind, on(st, 'signs', side), level === 1 ? 2.3 : undefined, hero, false, faced);
        const main = pi.p.index === 0;
        const emit = () => {
        if (ctx.hero && (main || ctx.hero.whole) && (ctx.local ? b !== 'fence' : st.theme.id === 'night-circuit' && HERO_KINDS.has(b))) {
          // Cut the run at the ends of the hero stretch and at each LOD cell.
          const key = (s: Station) => { const t = ctx.heroOn(pi, s.v); if (t < 0) return -1; if (!main) return ctx.lodIndex(t); const ins = b === 'wall' || (b === 'fence' && ctx.insetAt(s.v, side)?.kind === 'hoarding') ? ctx.insetAt(s.v, side) : undefined; return ins ? 1000 + ctx.insets.indexOf(ins) : ctx.lodIndex(t); };
          let i0 = 0;
          for (let i = 1; i <= stations.length; i++) if (i === stations.length || key(stations[i]!) !== key(stations[i0]!)) {
            const part = stations.slice(i0, Math.min(stations.length, i + 1)), k = key(stations[i0]!);
            if (part.length > 1 && k >= 1000 && part[part.length - 1]!.v - part[0]!.v >= 5) {
              const c = ctx.lod(ctx.heroT(part[0]!.v));
              if (ctx.insets[k - 1000]!.kind === 'tyre') heroTyreWall(c, part, st.theme);
              else if (ctx.insets[k - 1000]!.kind === 'painted') {
                extrude(c.far, simplify(part), [[0, -0.3], [0.06, 0.25], [0.14, 0.4], [0.16, 1.0], [0.21, 1.05], [0.5, 1.05], [0.62, -0.3]], mat(0xa88078, { pat: P.concrete }), { caps: true });
                heroWall(c, part, st.theme, true);
              }
              else {
                const gs = ctx.geo(q0.mainS, 'sign'), list = [...ctx.atlas.sponsors, ctx.atlas.brand], cell = list[(k * 3) % list.length]!, fwd = readsForward(part[0]!, part[1]!);
                if (b === 'fence') drawBarrier(ctx, q0.mainS, part, b, st.theme, false, false, level === 1 ? 2.3 : undefined, c, true);
                heroHoarding(c, part, st.theme, cell.aspect, b === 'fence', (v0, v1, o, y0, y1) => {
                  for (let n = 0; n < 2; n++) {
                    const a = fwd ? v0 + ((v1 - v0) * n) / 2 : v1 - ((v1 - v0) * n) / 2, e = a + ((fwd ? 1 : -1) * (v1 - v0)) / 2, A = find(part, a), B = find(part, e);
                    sign(gs, at(A, o, y0), at(B, o, y0), at(B, o, y1), at(A, o, y1), cell, 0.06, 0, { age: 0.35, tint: [0.92, 0.92, 0.9], u: [n / 2, n / 2 + 0.5] });
                  }
                  ctx.count('boards');
                });
              }
              ctx.count(`hero:${ctx.insets[k - 1000]!.kind}`);
            } else if (part.length > 1) draw(part, k < 0 ? null : ctx.lod(ctx.heroOn(pi, part[0]!.v)));
            i0 = i;
          }
        } else draw(stations, null);
        };
        const rec = (main || mineBranch(pi)) && HERO_KINDS.has(b) ? recordOf(ctx) : null;
        if (!rec?.edge({ kind: b, side, st: stations, fenced: b === 'fence' || fenceBehind, signs: on(st, 'signs', side), path: pi.p.index || undefined }, emit)) emit();
        // Keep trunks out of catch fences.
        if ((b === 'fence' || fenceBehind) && ctx.opts.inCity) {
          // Only the footprint of the barrier and its fence.
          const depth = fenceBehind ? 1.8 : 0.6;
          ctx.clearings.push({ corridor: simplify(stations, 16).map((s) => at(s, depth / 2, 0)), halfWidth: depth / 2, headroom: 5 });
        }
        // Edge occlusion.
        if (b !== 'glass' && (on(st, 'markings') || ctx.local) && st.surface !== 'none') {
          const g = ctx.geo(q0.mainS, 'shade');
          let seg: Station[] = [];
          const flush = () => {
            const sm = seg.length > 1 ? simplify(seg) : [];
            if (sm.length) {
              const base = g.count;
              for (const s of sm) for (const x of side > 0 ? [0, 2] : [2, 0]) g.raw(at(s, -x, ctx.lift + 0.004), UP, x, s.v, [0, 0, 0], [D.foot, 2, 1, ctx.local ? (b === 'timber' || b === 'balustrade' || b === 'railing' || b === 'street' ? 0.8 : 1.3) : 1], [0, 0, 0, 0]);
              strip(g, base, sm.length, 2);
            }
            seg = [];
          };
          for (const s of stations) if (ctx.joined.has(pi.p.index) && ctx.under(pi, at(s, -1, 0), 0.5)) flush(); else seg.push(s);
          flush();
        }
        ctx.count(`barrier:${b}`);
      }, 200);
    }
  }
  // Free-standing walls not tied to a side.
  for (const w of walls) {
    if (w.side !== 0 || w.invisible || w.rideable || w.points.length < 2) continue;
    const st = wallStations(w.points.map((p) => [p.x, p.y, p.z] as V3));
    const pi = ctx.path(w.path);
    ctx.edgeCover.barriers.push({ points: st.map((s) => s.o), kind: 'foam' });
    drawBarrier(ctx, ctx.sample(pi, w.s0).mainS, st, 'foam', ctx.theme, false, false);
  }
}

/** Samples where a barrier would stand in or against the raised deck of a joined path, such as a ledge beside the road. */
function crossings(ctx: Ctx, pi: PathInfo, side: 1 | -1): Uint8Array | null {
  const rel = ctx.joined.get(pi.p.index);
  if (!rel) return null;
  const S = pi.p.samples, n = S.length, hit = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    const q = S[i]!;
    if (!q.solid || !(side > 0 ? q.wallL : q.wallR)) continue;
    const p = Ctx.pt(q, side * (Ctx.edge(q, side) + 0.15));
    hit[i] = +ctx.near(p[0], p[2], 20, (o) => {
      if (o.path === q.path || !o.solid || !rel.includes(o.path)) return false;
      const d = Math.max(-o.halfWidth, Math.min(o.halfWidth, lateral(o, p)));
      const dy = o.pos.y + o.crossSlope * d - p[1], sp = ctx.paths[o.path]!.p.spacing * 0.6;
      if (dy < 0.3 || dy > 2.5) return false;
      // The face of a deck raised just outside the edge already closes it off.
      return Ctx.inside(o, sp, p[0], o.pos.y, p[2], 2.5, 1, false);
    });
    if (hit[i]) any = true;
  }
  if (!any) return null;
  // End a little before the surfaces meet.
  const out = hit.slice();
  for (let i = 0; i < n; i++) if (hit[i]) for (const j of [i - 1, i + 1]) if (j >= 0 && j < n) out[j] = 1;
  return out;
}

/** Crash cushion capping the gore where a branch leaves its parent. */
function nose(ctx: Ctx, pi: PathInfo, trimmed: Set<string>) {
  const b = pi.p.branch!, par = ctx.paths[b.parent]; if (!par) return;
  const S = pi.p.samples, side = -b.side as 1 | -1, wall = (i: number) => !!S[i]?.solid && (side > 0 ? S[i]!.wallL : S[i]!.wallR);
  let i = 0; while (i < S.length && !wall(i)) i++;
  if (i === 0 || i > S.length * 0.7) return;
  const st = pi.styles[i]!, bs = side > 0 ? st.bL : st.bR;
  if (bs === 'none' || !on(st, 'barriers', side)) return;
  const edgeOf = (q: (typeof S)[0]) => Ctx.pt(q, side * Ctx.edge(q, side));
  // Farthest point forward, then walk back until the gore is wide enough to hold a cushion.
  for (let k = i; k < Math.min(S.length - 4, i + 8); k++) {
    const q = S[k]!, p = edgeOf(q);
    const ms = ctx.loc(par, [p[0], p[2]]), m = ctx.frameAt(par, ms), o = Ctx.pt(m, b.side * Ctx.edge(m, b.side));
    if (Math.abs(o[1] - p[1]) > 1) return;
    const gap = len(sub(o, p));
    if (gap > 9) return;
    if (gap < 0.7) continue;
    const t = st.theme, g = ctx.geo(q.mainS, 'solid');
    const c = lerp3(o, p, 0.5), fwd: V3 = norm([-Math.sin(m.heading), 0, -Math.cos(m.heading)]);
    const calm = t.id !== 'night-circuit' && t.id !== 'skyline';
    const w = Math.min(calm ? 1.0 : 1.3, Math.max(0.75, gap / 2 + 0.2));
    const f = Frame.along(c, fwd);
    const A = mat(t.id === 'garden' ? 0x7a6a58 : t.foam[0], { pat: t.id === 'garden' ? P.wood : P.foam, rough: 0.55 }), B0 = mat(t.id === 'night-circuit' ? 0xa88c4c : t.foam[1], { pat: P.foam, rough: 0.55 }), B = calm ? shade(B0, 0.6) : B0;
    const rec = mineBranch(pi) ? recordOf(ctx) : null;
    const emit = () => {
    ([[2.2, 0.7, B], [1.0, 0.9, A], [-0.4, 1.05, B], [-1.9, 1.1, A]] as [number, number, Mat][]).forEach(([z, r, mm]) => {
      const R = w * r;
      g.lathe(f, 0, -0.05, z, calm ? [[R, 0], [R, 1.0], [R * 0.94, 1.08], [0.01, 1.1]] : [[R, 0], [R * 1.04, 0.5], [R * 0.98, 1.15], [R * 0.8, 1.3], [0.01, 1.32]], mm, 10);
    });
    g.tube(f.p(0, calm ? 1.0 : 1.3, 0.2), f.p(0, 1.75, 0.2), 0.07, 0.07, mat(0x30343a), 4);
    g.blob(f.p(0, 1.85, 0.2), 0.16, 0.16, 0.16, mat(SIGNALS.caution, { glow: 1.8, mode: E.blink }), 6, 3);
    };
    if (rec) rec.nose(pi, { c, fwd, w, s: ms }, emit); else emit();
    for (let j = i; j <= k; j++) trimmed.add(`${pi.p.index}:${side}:${j}`);
    for (let ds = 1; ds > -25; ds -= par.p.spacing) { const j = ctx.idx(par, ms + ds), r = par.p.samples[j]!; if (ds < 0 && !(b.side > 0 ? r.wallL : r.wallR)) break; trimmed.add(`${par.p.index}:${b.side}:${j}`); }
    ctx.edgeCover.barriers.push({ points: [o, p], kind: 'foam' });
    ctx.claim(par, b.side, ms - 8, ms + 6); ctx.claim(pi, side, q.s - 8, q.s + 6);
    ctx.count('cushions');
    return;
  }
}

export function wallStations(pts: V3[]): Station[] {
  let v = 0;
  return pts.map((o, i) => {
    if (i) v += len(sub(o, pts[i - 1]!));
    const f = norm(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
    return { o, out: norm([f[2], 0, -f[0]]), v };
  });
}

const HERO_KINDS = new Set<BarrierStyle>(['wall', 'fence', 'foam', 'balustrade', 'hull', 'railing']);
/** Random stream tied to one stretch of barrier, so every tier places the same boards. */
const seeded = (raw: Station[]) => rng(Math.floor(Math.abs(raw[0]!.o[0] * 73.1 + raw[0]!.o[2] * 19.7) * 10) + 1);

export function drawBarrier(ctx: Ctx, ms: number, raw: Station[], kind: BarrierStyle, t: Theme, fenceBehind: boolean, signs = true, fenceTop?: number, lodCell: LodCell | null = null, fenceOnly = false, faced: { a: number; b: number }[] = []) {
  const taken = (a: number, b: number) => faced.some((h) => a < h.b + 1 && b > h.a - 1);
  const circuit = t.id === 'night-circuit';
  // On the hero stretch the plain geometry becomes the far level.
  const g = lodCell?.far ?? ctx.geo(ms, 'solid'), gd = lodCell?.far ?? ctx.geo(ms, 'detail'), gf = ctx.geo(ms, 'fence');
  const st = simplify(raw);
  const L = raw[raw.length - 1]!.v - raw[0]!.v;
  if (L < 0.5) return;
  const conc = mat(t.concrete, { pat: P.concrete });
  const galv = mat(0xa8adb2, { pat: P.metal, metal: 0.8, rough: 0.4 });
  const metal = mat(t.metal, { pat: P.metal, metal: 0.7, rough: 0.4 });
  const fence = (o: number, y0: number) => {
    if (circuit || fenceTop) {
      // Slim dark posts and a fine mesh that leaves the view through.
      const H = fenceTop ?? 3.0, post = mat(0x3c4045, { pat: P.metal, metal: 0.5, rough: 0.55 }), ps = resample(raw, 6);
      if (lodCell) heroFence(lodCell, raw, o, y0, H);
      for (const s of ps) g.tube(at(s, o, y0 - 0.1), at(s, o, H), 0.045, 0.035, post, 3);
      for (let i = 0; i < st.length - 1; i++) {
        const A = st[i]!, B = st[i + 1]!;
        fenceQuad(gf, at(A, o, y0), at(B, o, y0), at(B, o, H), at(A, o, H), 0, [0.16, 0.17, 0.18], 0, A.v);
      }
      extrude(g, st, [[o - 0.02, H - 0.03], [o, H + 0.01], [o + 0.02, H - 0.03]], post);
      return;
    }
    const ps = resample(raw, 5);
    for (const s of ps) {
      g.tube(at(s, o, y0 - 0.1), at(s, o, 3.6), 0.07, 0.07, galv, 3);
      gd.tube(at(s, o, 3.6), at(s, o - 0.7, 4.3), 0.06, 0.06, galv, 3);
    }
    for (let i = 0; i < st.length - 1; i++) {
      const A = st[i]!, B = st[i + 1]!;
      fenceQuad(gf, at(A, o, y0), at(B, o, y0), at(B, o, 3.6), at(A, o, 3.6), 0, [0.4, 0.42, 0.44], 0, A.v);
      fenceQuad(gf, at(A, o, 3.6), at(B, o, 3.6), at(B, o - 0.7, 4.3), at(A, o - 0.7, 4.3), 0, [0.4, 0.42, 0.44], 0, A.v);
    }
    extrude(g, st, [[o - 0.03, 3.55], [o, 3.63], [o + 0.03, 3.55]], galv);
  };
  /** Scattered, aged boards of mixed size. */
  const sparse = (o: number, y0: number, h: number, gap: number) => {
    const gs = ctx.geo(ms, 'sign'), list = [...ctx.atlas.sponsors, ctx.atlas.brand], r = seeded(raw);
    const fwd = readsForward(raw[0]!, raw[1]!), dir = fwd ? 1 : -1, v0 = raw[0]!.v;
    let v = v0 + 1 + r() * (lodCell ? Math.min(gap, Math.max(4, L - 12)) : gap), last = -1;
    while (v < v0 + L - 8) {
      const id = (last + 1 + Math.floor(r() * (list.length - 1))) % list.length; last = id;
      const cell = list[id]!, bh = h * (r() < 0.4 ? 0.72 : 1), bw = bh * cell.aspect * (0.9 + r() * 0.2);
      const count = r() < 0.3 ? 2 + Math.floor(r() * 2) : 1, spacing = r() < 0.5 ? 0.15 : 1.5 + r() * 2, aged = 0.25 + r() * 0.6, dim = 0.85 + r() * 0.15;
      for (let c = 0; c < count && v + bw < v0 + L; c++) {
        const tilt = r() < 0.2 ? (r() - 0.5) * 0.05 : 0, yb = y0 + (h - bh) / 2, opt = { age: Math.min(1, aged + r() * 0.15), tint: [dim, dim, dim * 0.98] as V3 };
        if (taken(v, v + bw)) { v += bw + spacing; continue; }
        const va = fwd ? v : v + bw, segs = 2;
        for (let k = 0; k < segs; k++) {
          const fa = k / segs, fb = (k + 1) / segs, A = find(raw, va + dir * bw * fa), B = find(raw, va + dir * bw * fb);
          const ya = yb + tilt * (fa - 0.5), yc = yb + tilt * (fb - 0.5);
          sign(gs, at(A, o, ya), at(B, o, yc), at(B, o, yc + bh), at(A, o, ya + bh), cell, 0.06, 0, { ...opt, u: [fa, fb] });
        }
        if (lodCell) heroBoardMount(lodCell, raw, v, v + bw, o, yb, bh);
        ctx.count('boards');
        v += bw + spacing;
      }
      v += gap * (0.6 + r() * 1.2);
    }
  };
  const boards = (o: number, y0: number, h: number, every = 1) => {
    if (!signs || L < 7) return;
    const gs = ctx.geo(ms, 'sign'); const sp = ctx.atlas.sponsors;
    const ps = resample(raw, 16);
    const fwd = readsForward(ps[0]!, ps[1]!);
    const pick = seeded(raw);
    let id = Math.floor(pick() * sp.length);
    const list = [...sp, ctx.atlas.brand];
    for (let i = 0; i < ps.length - 1; i++) {
      if ((i + Math.floor(ms)) % every) continue;
      if (i % 3 === 0) id = (id + 1 + Math.floor(pick() * 3)) % list.length;
      const A = ps[i]!, B = ps[i + 1]!;
      if (taken(A.v, B.v)) continue;
      const cell = list[id]!, span = B.v - A.v - 1, width = Math.min(span, h * cell.aspect * 1.15);
      const dir = fwd ? 1 : -1, vA = (fwd ? A.v : B.v) + dir * 0.5;
      const n = Math.max(1, Math.floor(span / (width + 0.4)));
      for (let r = 0; r < n; r++) for (let k = 0; k < 2; k++) {
        const v = vA + dir * r * (span / n);
        const a0 = find(raw, v + (dir * width * k) / 2), a1 = find(raw, v + (dir * width * (k + 1)) / 2);
        sign(gs, at(a0, o, y0), at(a1, o, y0), at(a1, o, y0 + h), at(a0, o, y0 + h), cell, 0.15, 0, { u: [k / 2, (k + 1) / 2] });
      }
    }
  };
  /** One sponsor board fitted into a barrier panel. */
  const panel = (v0: number, v1: number, o: number, y0: number, y1: number, i: number) => {
    const list = [...ctx.atlas.sponsors, ctx.atlas.brand], cell = list[Math.abs(i * 7) % list.length]!;
    const w = Math.min(v1 - v0, (y1 - y0) * cell.aspect * 1.1), h = Math.min(y1 - y0, w / cell.aspect), c = (v0 + v1) / 2, yb = (y0 + y1 - h) / 2;
    const fwd = readsForward(raw[0]!, raw[1]!), A = find(raw, c + (fwd ? -w : w) / 2), B = find(raw, c + (fwd ? w : -w) / 2);
    sign(ctx.geo(ms, 'sign'), at(A, o, yb), at(B, o, yb), at(B, o, yb + h), at(A, o, yb + h), cell, 0.08, 0, { age: 0.4, tint: [0.88, 0.88, 0.86] });
    ctx.count('boards');
  };
  if (fenceOnly) { fence(0.42, 1.05); return; }
  switch (kind) {
    case 'fence': case 'wall': {
      extrude(g, st, [[0, -0.3], [0.06, 0.25], [0.14, 0.4], [0.16, 1.0], [0.21, 1.05], [0.5, 1.05], [0.62, -0.3]], conc, { caps: true, ao: [0.55, 0.95, 1, 1, 1, 1, 0.6] });
      if (lodCell) heroWall(lodCell, raw, t);
      if (circuit) {
        // Worn painted band along the foot; modelled walls leave it off so it does not double the edge line.
        if (!lodCell) extrude(g, st, [[0.0, 0.04], [0.035, 0.15]], mat(0x9c8236, { pat: P.paint, rough: 0.7 }));
        if (kind === 'fence') fence(0.42, 1.05);
        if (signs && L >= 12) sparse(0.135, 0.45, 0.54, kind === 'fence' ? 14 : lodCell ? 30 : 45);
      } else if (kind === 'fence') { fence(0.42, 1.05); boards(0.13, 0.42, 0.6, 2); }
      else boards(0.13, 0.42, 0.6, 3);
      break;
    }
    case 'hoarding': {
      if (lodCell) heroHoard(lodCell, raw, t);
      extrude(g, st, [[0, -0.3], [0.05, 0.35], [0.55, 0.35], [0.6, -0.3]], conc, { caps: true });
      const panel = mat(t.accent, { pat: P.plain, rough: 0.6 });
      extrude(g, st, [[0.15, 0.3], [0.15, 1.6], [0.25, 1.6], [0.25, 0.3]], panel, { caps: true });
      extrude(g, st, [[0.13, 1.55], [0.13, 1.68], [0.27, 1.68], [0.27, 1.55]], mat(0xe8e4da));
      boards(0.135, 0.5, 1.0);
      for (const s of resample(raw, 3)) gd.tube(at(s, 0.3, 1.4), at(s, 1.1, 0), 0.04, 0.04, galv, 3);
      break;
    }
    case 'foam': {
      const ps = resample(raw, 2);
      const mA = mat(t.foam[0], { pat: P.foam, rough: 0.55 }), mB = mat(t.foam[1], { pat: P.foam, rough: 0.55 });
      // Circuit foam runs in longer, quieter colour blocks.
      const blockN = circuit ? 2 + (Math.floor(ms / 50) % 2) : 1;
      for (let i = 0; i < ps.length - 1; i += 2) { const e = Math.min(i + 2, ps.length - 1); extrude(g, [{ ...ps[i]!, v: i * 2 }, { ...ps[e]!, v: e * 2 }], [[0, -0.1], [0, 1.0], [0.12, 1.12], [1.1, 1.12], [1.2, 1.0], [1.2, -0.1]], (circuit ? Math.floor((i / 2 + 1) / blockN) % 2 === 1 : Math.floor(i / 2) % 2) ? mB : mA, { caps: i === 0 || e === ps.length - 1, ao: [0.6, 1, 1, 1, 1, 0.6] }); }
      if (lodCell) heroFoam(lodCell, raw, t, ms);
      if (fenceBehind) { extrude(g, st, [[1.3, -0.2], [1.3, 1.05], [1.8, 1.05], [1.8, -0.2]], conc); lodCell?.add((n) => extrude(n, st, [[1.3, -0.2], [1.3, 1.05], [1.8, 1.05], [1.8, -0.2]], conc)); fence(1.55, 1.05); }
      break;
    }
    case 'tyre': {
      if (lodCell) heroTyreWall(lodCell, raw, t, false);
      const rub = mat(0x1e1e1f, { pat: P.rubber, rough: 0.85 });
      extrude(g, st, [[0, 0.05], [0, 0.95], [0.05, 0.95]], shade(rub, 1.2));
      const belt = mat(t.foam[0], { pat: P.foam, rough: 0.6 });
      extrude(g, st, [[-0.01, 0.3], [-0.01, 0.7]], belt);
      for (const s of resample(raw, ctx.q < 1 ? 1.4 : 0.72)) {
        const c = at(s, 0.38, 0);
        gd.tube(add(c, UP, 0.5), add(c, UP, 1.05), 0.34, 0.32, rub, 6, true);
      }
      extrude(g, st, [[0.05, 0.95], [0.3, 0.92], [1.3, 0.92], [1.3, -0.1]], rub);
      if (fenceBehind) fence(1.7, 0);
      break;
    }
    case 'glass': {
      if (lodCell) heroGlass(lodCell, raw, t);
      extrude(g, st, [[0, -0.2], [0, 0.18], [0.2, 0.18], [0.2, -0.2]], metal, { caps: true });
      extrude(g, st, [[0.05, 1.2], [0.05, 1.27], [0.15, 1.27], [0.15, 1.2]], galv);
      extrude(g, st, [[-0.01, 0.1], [-0.01, 0.15]], mat(t.light, { glow: 1.5, mode: E.night }));
      for (let i = 0; i < st.length - 1; i++) { const A = st[i]!, B = st[i + 1]!; fenceQuad(gf, at(A, 0.1, 0.18), at(B, 0.1, 0.18), at(B, 0.1, 1.2), at(A, 0.1, 1.2), 1, [0.25, 0.35, 0.38], 0, A.v); }
      for (const s of resample(raw, 2)) gd.tube(at(s, 0.1, 0.15), at(s, 0.1, 1.22), 0.025, 0.025, galv, 4);
      break;
    }
    case 'balustrade': {
      if (lodCell) heroBalustrade(lodCell, raw, t);
      extrude(g, st, [[0, -0.2], [0, 0.25], [0.3, 0.25], [0.3, -0.2]], conc, { caps: true });
      extrude(g, st, [[0.08, 1.08], [0.08, 1.16], [0.22, 1.16], [0.22, 1.08], [0.08, 1.08]], metal);
      extrude(g, st, [[0.13, 0.68], [0.13, 0.73], [0.17, 0.73], [0.17, 0.68]], metal);
      for (const s of resample(raw, 3)) g.tube(at(s, 0.15, 0.25), at(s, 0.15, 1.1), 0.06, 0.06, metal, 3);
      for (let i = 0; i < st.length - 1; i++) { const A = st[i]!, B = st[i + 1]!; fenceQuad(lodCell?.fence ?? gf, at(A, 0.15, 0.3), at(B, 0.15, 0.3), at(B, 0.15, 1.08), at(A, 0.15, 1.08), 2, lin(t.metal), 0, A.v); }
      break;
    }
    case 'timber': {
      if (lodCell) heroTimber(lodCell, raw);
      const wood = mat(0x6e5a48, { pat: P.wood, rough: 0.8 });
      for (const y of [0.45, 0.95]) extrude(g, st, [[0, y], [0, y + 0.16], [0.08, y + 0.16], [0.08, y]], wood, { caps: true });
      for (const s of resample(raw, 3)) g.tube(at(s, 0.16, -0.3), at(s, 0.16, 1.2), 0.13, 0.13, shade(wood, 0.8), 4, false, true);
      break;
    }
    case 'hedge': {
      if (t.id === 'garden') extrude(g, st, [[0, -0.6], [0.02, 0.24], [0.26, 0.24], [0.27, -0.3]], mat(0x8c8a86, { pat: P.concrete }), { caps: true, ao: [0.5, 1, 1, 0.7] });
      else extrude(g, st, [[0, -0.6], [0.03, 0.45], [0.4, 0.45], [0.42, -0.3]], mat(t.concrete, { pat: P.stone }), { caps: true, ao: [0.5, 1, 1, 0.7] });
      // Only the edging changes with distance.
      if (lodCell) heroEdging(lodCell, raw, t);
      if (lodCell && ctx.opts.hostPlanting) {
        // Real planting from the vegetation system; segments face left of travel.
        const left = dot(cross(UP, sub(raw[raw.length - 1]!.o, raw[0]!.o)), raw[0]!.out) < 0;
        ctx.planting.push({ species: 'bed-layered', points: simplify(raw, 12).map((s) => at(s, t.id === 'garden' ? 1.2 : 1.4, -0.1)), flip: !left });
        break;
      }
      const hg = ctx.geo(ms, 'solid'), hd = ctx.geo(ms, 'detail');
      extrude(hg, st, [[0.4, 0.4], [0.6, 1.0], [1.2, 1.3], [2.0, 1.1], [2.4, -0.5]], mat(0x2f5420, { pat: P.foliage, rough: 0.9 }), { caps: true, ao: [0.5, 0.8, 1, 0.9, 0.5] });
      let i = 0;
      for (const s of resample(raw, 4 / Math.min(1, ctx.q))) {
        const r = ctx.rand, fl = [0xa86a80, null, 0xc0a868, null, 0xa8684c, null][Math.floor(s.v / 12 + 6) % 6] ?? undefined;
        shrub(i % 3 === 2 ? hg : hd, at(s, 1.5 + r() * 0.6, 0.2), 1.3 + r() * 0.6, 1.3 + r() * 0.9, r, fl);
        if (i++ % 4 === 0) frond(hd, at(s, 0.8, 0.6), 1.2, r, 4);
      }
      break;
    }
    case 'quay': {
      if (lodCell) heroQuay(lodCell, raw, t);
      const stone = mat(t.concrete, { pat: P.stone });
      extrude(g, st, [[0, -0.6], [0, 0.7], [0.55, 0.7], [0.55, -0.8]], stone, { caps: true, ao: [0.5, 1, 1, 0.6] });
      extrude(g, st, [[-0.05, 0.68], [-0.05, 0.8], [-0.01, 0.84], [0.62, 0.84], [0.62, 0.68]], shade(conc, 1.15), { caps: true });
      const iron = mat(0x25282a, { pat: P.metal, metal: 0.6, rough: 0.5 });
      extrude(g, st, [[0.24, 1.12], [0.24, 1.18], [0.32, 1.18], [0.32, 1.12]], iron);
      let i = 0;
      const rope = mat(0xa08a60, { rough: 1 });
      for (const s of resample(raw, 5)) {
        if (i++ % 2 === 1) gd.tube(at(s, 0.28, 0.84), at(s, 0.28, 1.15), 0.06, 0.06, iron, 4);
        else {
          gd.tube(at(s, -0.08, 0.3), at(s, -0.08, 0.65), 0.13, 0.13, mat(0x1c1c1c, { pat: P.rubber }), 6);
          g.lathe(Frame.at(at(s, 0.28, 0.84), 0), 0, 0, 0, [[0.24, 0], [0.16, 0.15], [0.16, 0.45], [0.28, 0.6], [0.01, 0.68]], iron, 6);
          gd.tube(at(s, -0.06, 0.62), at(s, -0.06, 0.75), 0.02, 0.02, rope, 3);
        }
      }
      break;
    }
    case 'railing': railing(g, gf, lodCell, raw, st, t); break;
    case 'street': {
      if (ctx.tier >= 1) { openStreet(g, lodCell, gf, raw, st, t, signs ? panel : undefined); break; }
      // Gapped timber boards in shophouse colours.
      extrude(g, st, [[0, -0.5], [0.02, 0.2], [0.3, 0.2], [0.32, -0.3]], shade(conc, 0.9), { caps: true });
      const ps = resample(raw, 6), wood = mat(0x4a3222, { pat: P.wood });
      const pal = [0x7a4c44, 0x4a5a52, 0x9a8460, 0x74483f, 0x5b4a3e].map((c) => mat(c, { pat: P.planks }));
      for (let i = 0; i < ps.length - 1; i++) {
        const A = ps[i]!, B = ps[i + 1]!, m = pal[Math.floor(A.v / 24 + 10) % pal.length]!;
        const a: Station = { ...A, o: add(A.o, sub(B.o, A.o), 0.02) }, b: Station = { ...B, o: add(B.o, sub(A.o, B.o), 0.02) };
        extrude(g, [a, b], [[0.12, 0.3], [0.12, 1.0], [0.18, 1.0], [0.18, 0.3]], m, { ao: [0.7, 1, 1, 0.7] });
        gd.tube(at(A, 0.15, 0), at(A, 0.15, 1.2), 0.08, 0.08, wood, 4);
        if (Math.floor(A.v / 24) % 2) gd.tube(at(A, 0.22, 0.9), at(A, 0.75, 0), 0.04, 0.04, wood, 3);
      }
      extrude(g, st, [[0.08, 1.0], [0.08, 1.08], [0.24, 1.08], [0.24, 1.0]], mat(0x9c8a6a, { pat: P.wood, rough: 0.75 }));
      break;
    }
    case 'hull': {
      if (lodCell) heroHull(lodCell, raw);
      extrude(g, st, [[0.08, -0.1], [0.08, 0.95], [0.03, 0.95], [0.03, 1.02], [0.22, 1.02], [0.22, 0.95], [0.14, 0.95], [0.14, -0.1]], HULL_STEEL, { caps: true });
      break;
    }
    case 'none': break;
    default: { const n: never = kind; return n; }
  }
}

function find(st: Station[], v: number): Station {
  let lo = 0, hi = st.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (st[m]!.v <= v) lo = m; else hi = m; }
  const A = st[lo]!, B = st[hi]!, t = Math.min(1, Math.max(0, (v - A.v) / Math.max(1e-6, B.v - A.v)));
  return { o: add(A.o, sub(B.o, A.o), t), out: add(A.out, sub(B.out, A.out), t), v };
}
