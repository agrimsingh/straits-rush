import { heroMarker } from './hero';
import { buildCircuitKit } from './circuitkit';
import { brakeCell, chevronCell, notedCue, notedOn } from './it/circuit-b/record';
import { OPEN_STREET, RAILING } from './openbarriers';
import type { Side, TrackSample } from './contract';
import { fitClear } from './chase/stands';
import { authoredCrowd, fitStand, spectatorLine, stand, standFits } from './crowd';
import { Ctx, lateral, on, type PathInfo } from './ctx';
import { E, Frame, add, lin, mat, UP, type V3 } from './geo';
import * as K from './props';
import * as Sc from './scenery';
import type { PropOverride } from './types';

const sd = (s: Side | undefined, d: 1 | -1 = 1): 1 | -1 => (s ? (s === 'left' ? 1 : -1) : d);

/** Outside frame with +z toward the road. */
const facing = (ctx: Ctx, pi: PathInfo, s: number, side: 1 | -1, setback: number, turn = 0) => ctx.outside(pi, s, side, setback).child(0, 0, 0, Math.PI + turn);
const kitAt = (ctx: Ctx, pi: PathInfo, s: number) => K.kit(ctx, ctx.sample(pi, s).mainS, ctx.style(pi, s).theme);
const atGround = (ctx: Ctx, q: TrackSample) => q.kind === 'road' && !ctx.raised(q);
const groundKind = (ctx: Ctx, pi: PathInfo, s: number) => atGround(ctx, ctx.sample(pi, s));

function placeProp(ctx: Ctx, o: PropOverride) {
  const pi = ctx.path(o.path);
  let s = ctx.loc(pi, o.at ?? 0);
  const side = sd(o.side, (o.offset ?? 0) < 0 ? -1 : 1);
  if (o.pos) s = ctx.loc(pi, [o.pos[0], o.pos[2]]);
  const k = kitAt(ctx, pi, s);
  const yaw = o.yaw ?? 0;
  let f: Frame = o.pos ? Frame.at(o.pos, yaw) : o.side ? facing(ctx, pi, s, side, o.setback ?? 2.5, yaw) : ctx.frame(pi, s, o.offset ?? 0, yaw);
  if (o.scale && o.scale !== 1) f = Frame.at(f.o, Math.atan2(f.z[0], f.z[2]), o.scale);
  const v = o.variant ?? Math.floor(s);
  switch (o.kind) {
    case 'gantry': K.gantry(k, pi, s, 'banner'); break;
    case 'trussBridge': K.gantry(k, pi, s, 'bridge'); break;
    case 'chevron': K.chevron(k, f, sd(o.dir, -side as 1 | -1)); break;
    case 'distance': K.distanceBoard(k, f, o.size ?? 100); break;
    case 'lightTower': K.lightTower(k, f, o.size ?? 13); break;
    case 'lightPole': K.lightPole(k, f, o.size ?? 8); break;
    case 'lanternPole': K.lanternPole(k, f); break;
    case 'flag': K.flag(k, f, v); break;
    case 'banner': K.banner(k, f, v); break;
    case 'marshal': K.marshal(k, f); break;
    case 'closure': K.closure(k, pi, s, side, o.size ?? 12); break;
    case 'tent': K.tent(k, f); break;
    case 'screen': K.screen(k, f); break;
    case 'cones': K.cones(k, f, o.size ?? 6); break;
    case 'tyres': for (let i = -1; i <= 1; i++) K.tyreStack(k.g, f.p(i * 0.75, 0, 0), 4); break;
    case 'bollard': K.bollard(k, f); break;
    case 'buoy': K.buoy(k.g, f.o, 0xc0743c, 1); break;
    case 'planter': K.planter(k, f); break;
    case 'crate': K.crate(k, f); break;
    case 'spectators': spectatorLine(k, pi, s - (o.size ?? 40) / 2, s + (o.size ?? 40) / 2, side, 1, o.setback ?? 3, true); break;
    default: { const n: never = o.kind; console.warn(`trackside: unknown prop ${String(n)}`); }
  }
  if (o.kind !== 'spectators' && o.kind !== 'gantry' && o.kind !== 'trussBridge' && o.kind !== 'closure') { ctx.take(f.o[0], f.o[2], 3); ctx.claim(pi, side, s - 3, s + 3); }
}

export function placeDressing(ctx: Ctx) {
  const { track, meta, rand } = ctx;
  const main = ctx.paths[0]!;
  const L = main.p.length, spectatorsOn = ctx.auto('spectators') && !ctx.authoredSpectators;

  // ---- start / finish
  if (on(ctx.style(main, track.startS + 1), 'gantries')) K.gantry(kitAt(ctx, main, track.startS + 1), main, track.closed ? track.startS : Math.max(1, track.startS), 'start');
  if (!track.closed && on(ctx.style(main, track.finishS), 'gantries')) K.gantry(kitAt(ctx, main, track.finishS), main, track.finishS, 'finish');

  // ---- hand overrides first so they win space
  for (const c of meta.closures ?? []) { const pi = ctx.path(c.path), s = ctx.loc(pi, c.at); K.closure(kitAt(ctx, pi, s), pi, s, sd(c.side), c.width ?? 12, c.angle ?? 90); }
  for (const st of meta.stands ?? []) { const pi = ctx.path(st.path), s = ctx.loc(pi, st.at); const f = fitClear(ctx, (gap) => fitStand(ctx, pi, s, sd(st.side), st.length ?? 48, st.rows ?? 12, st.setback ?? 5, gap)); if (f) stand(kitAt(ctx, pi, f.s), pi, f.s, sd(st.side), f.length, f.rows, f.setback, st.roof ?? true); }
  for (const sp of meta.spectators ?? []) { const pi = ctx.path(sp.path), a = ctx.loc(pi, sp.from), b = ctx.loc(pi, sp.to); spectatorLine(kitAt(ctx, pi, a + 1), pi, a, b < a ? b + pi.p.length : b, sd(sp.side), sp.density ?? 1, sp.setback ?? 3, true); }
  for (const p of meta.props ?? []) placeProp(ctx, p);

  // Keep gantries and lighting off flights.
  const flights = (track.ramps ?? []).filter((r) => r.path === 0 && r.height > 0.3).map((r) => [r.s - r.length - 5, r.s + 70] as const);
  const inFlight = (s: number) => flights.some(([a, b]) => ctx.inSpan(main, ctx.wrap(main, s), a, b));
  let built = 0;
  const tryStand = (s: number, side: 1 | -1, len: number, rows: number) => {
    const st = ctx.style(main, s);
    if (!on(st, 'stands', side) || !on(st, 'crowd', side) || st.density < 0.6) return false;
    for (const [l, r] of [[len, rows], [len * 0.6, Math.round(rows * 0.7)]] as const) {
      if (!(main.p.closed) && (s - l / 2 < 0 || s + l / 2 > L)) continue;
      if (standFits(ctx, main, ctx.wrap(main, s), side, l, r, 5)) { const id = st.theme.id, covered = id === 'night-circuit' ? built % 3 === 2 : id !== 'heritage'; built++; stand(kitAt(ctx, main, s), main, ctx.wrap(main, s), side, l, r, 5, covered); return true; }
    }
    return false;
  };
  let seated = false;
  if (ctx.authoredSpectators) {
    const groups = new Map<string, typeof track.spectators>();
    for (const sp of track.spectators) { const key = `${sp.path}|${sp.id.replace(/(\d+)$/, '')}`; const l = groups.get(key); if (l) l.push(sp); else groups.set(key, [sp]); }
    for (const rows of groups.values()) { const pi = ctx.path(rows[0]!.path); if (authoredCrowd((s) => kitAt(ctx, pi, s), ctx, pi, rows)) seated = true; }
  }
  const crowdOn = () => ctx.auto('stands') && !meta.stands && !seated;
  const cuts = ctx.opts.site?.cuts;
  const closuresOn = ctx.opts.inCity ? meta.auto?.closures === true : ctx.auto('closures');
  if (closuresOn && !meta.closures && cuts) for (const c of cuts) if (on(ctx.style(main, c.s), 'barriers', c.side)) K.closure(kitAt(ctx, main, c.s), main, c.s, c.side, c.width, 90, c);

  if (crowdOn()) {
    let n = 0;
    const small = Sc.isLocal(ctx.theme.id);
    for (const off of [-10, 20, -40, 60, 90]) { if (n >= (small ? 1 : 2)) break; for (const side of [-1, 1] as const) if (tryStand(track.startS + off, side, small ? 40 : 60, small ? 8 : 12)) { n++; break; } }
    if (!track.closed) for (const side of [1, -1] as const) tryStand(track.finishS, side, 48, 10);
    let extra = Math.round((L / 900) * ctx.theme.crowd);
    for (const c of [...main.corners].sort((a, b) => b.turnDeg - a.turnDeg)) {
      if (extra <= 0) break;
      const out = -c.dir as 1 | -1;
      if (tryStand(c.s0 - 35, out, small ? 28 : 40, small ? 6 : 9) || tryStand(c.s1 + 35, out, small ? 28 : 40, small ? 6 : 9)) extra--;
    }
  }

  // ---- corner signage
  for (const pi of ctx.paths) {
    if (!pi) continue;
    const cs = [...pi.corners].sort((a, b) => a.s0 - b.s0);
    cs.forEach((c, i) => {
      const out = -c.dir as 1 | -1;
      const st = ctx.style(pi, c.apex), q = ctx.sample(pi, c.apex);
      if (!q.solid || q.kind === 'water') return;
      if (ctx.auto('signs') && c.turnDeg > 40 && c.radius < 110) {
        const prev = cs[i - 1] ?? (pi.p.closed ? cs[cs.length - 1] : undefined);
        const run = prev ? (pi.p.closed ? ctx.wrap(pi, c.s0 - prev.s1) : c.s0 - prev.s1) : c.s0;
        const len = c.length || c.s1 - c.s0;
        const quiet = st.theme.id === 'night-circuit';
        const n = quiet ? Math.min(4, Math.max(2, Math.round(len / 26))) : Math.min(7, Math.max(2, Math.round(len / 18)));
        for (let j = 0; j < n; j++) {
          const s = c.s0 + len * (0.25 + (0.6 * j) / Math.max(1, n - 1));
          const qq = ctx.sample(pi, s), ss = ctx.style(pi, s);
          if (!qq.solid || !on(ss, 'signs', out) || (out > 0 ? qq.rideL : qq.rideR)) continue;
          const off = out * (Ctx.edge(qq, out) + 1.7);
          // Face back up the approach.
          const eye = ctx.pt(pi, s - 55, 0), p = ctx.pt(pi, s, off);
          if (!ctx.clear(p, 1, pi.p.index > 0 ? undefined : qq) ) continue;
          const k = kitAt(ctx, pi, s); notedOn(ctx, pi, s, out, chevronCell(c.dir), () => { leg(ctx, k, p, qq); K.chevron(k, Frame.at(p, Math.atan2(eye[0] - p[0], eye[2] - p[2])), c.dir, quiet ? 3.6 : 4.8, Sc.isLocal(ss.theme.id) || (ss.theme.id === 'skyline' && !ctx.theme.chevron)); });
        }
        if (pi.p.index === 0 && c.turnDeg > 55) for (const d of [150, 100, 50]) {
          if (run < d + 40) continue;
          const s = c.s0 - d, side = out, qq = ctx.sample(pi, s);
          if (!qq.solid || !on(ctx.style(pi, s), 'signs', side) || Math.abs(qq.curvature) > 1 / 150 || (side > 0 ? qq.rideL : qq.rideR)) continue;
          const f = ctx.frame(pi, s, side * (Ctx.edge(qq, side) + 1.8), -side * 0.25);
          if (ctx.clear(f.o, 1, qq)) { const k = kitAt(ctx, pi, s); notedCue(ctx, s, side, brakeCell(d), () => { leg(ctx, k, f.o, qq); K.distanceBoard(k, f, d); }); }
        }
      }
      if (pi.p.index !== 0) return;
      if (closuresOn && !cuts && !meta.closures && c.turnDeg > 70 && c.turnDeg < 120 && i % 2 === 0 && groundKind(ctx, pi, c.s0) && on(st, 'props', out)) {
        const s = c.s0 + (c.apex - c.s0) * 0.1, p = ctx.outside(pi, s, out, 10).o;
        if (ctx.free(p[0], p[1], p[2], 7, ctx.sample(pi, s))) K.closure(kitAt(ctx, pi, s), pi, s, out, 12, 70);
      }
      if (ctx.auto('props') && groundKind(ctx, pi, c.s1) && on(st, 'props') && ctx.theme.id === 'night-circuit') tryProp(ctx, pi, c.s0 + 10, c.dir, 6, 3, (k, f) => K.marshal(k, f));
      if (spectatorsOn && on(st, 'crowd') && c.turnDeg > 50) spectatorLine(kitAt(ctx, pi, c.apex), pi, c.apex - 20, c.apex + 36, out, st.density * ctx.theme.crowd, 3.5);
    });
  }

  for (const h of track.hazards ?? []) {
    const pi = ctx.path(h.path), s = h.s - 55, q = ctx.sample(pi, s);
    if (!ctx.auto('signs') || !q.solid || q.kind === 'water' || !on(ctx.style(pi, s), 'signs')) continue;
    for (const sd2 of [-1, 1]) { const f = ctx.frame(pi, s, sd2 * (Ctx.edge(q, sd2) + 1.8)); if (ctx.clear(f.o, 1, q)) K.warnBoard(kitAt(ctx, pi, s), f); }
  }

  if (spectatorsOn) for (const side of [1, -1] as const) {
    const st = ctx.style(main, track.startS + 1);
    if (on(st, 'crowd', side)) spectatorLine(kitAt(ctx, main, track.startS + 1), main, track.closed ? track.startS - 60 : Math.max(0, track.startS - 60), track.startS + 100, side, st.density * ctx.theme.crowd, 3);
  }

  // ---- overhead banners on straights
  if (ctx.auto('gantries')) {
    let last = track.startS, n = 0;
    for (let d = 250; d < L - 150; d += 25) {
      const s = ctx.wrap(main, track.startS + d), q = ctx.sample(main, s), st = ctx.style(main, s);
      if (Math.abs(ctx.delta(main, last, s)) < (ctx.theme.id === 'night-circuit' ? 1100 : 450) || !on(st, 'gantries') || inFlight(s) || Math.abs(q.curvature) > 1 / 250 || q.rideL || q.rideR) continue;
      if (q.kind !== 'road' && q.kind !== 'deck') continue;
      if (ctx.onTrack(q.pos.x, q.pos.y, q.pos.z, 20, q)) continue;
      const bridge = n === 1 && ctx.theme.id !== 'night-circuit' && atGround(ctx, q) && [1, -1].every((sd2) => { const p = Ctx.pt(q, sd2 * (Ctx.edge(q, sd2) + 8)); return ctx.free(p[0], p[1], p[2], 4) && !ctx.busy(main, sd2 as 1 | -1, s - 5, s + 5); });
      const cell = n % 3 === 2 ? ctx.atlas.brand : ctx.atlas.sponsors[(n * 3 + 1) % ctx.atlas.sponsors.length]!;
      if (K.gantry(kitAt(ctx, main, s), main, s, bridge && !Sc.isLocal(st.theme.id) ? 'bridge' : 'banner', cell, true)) { last = s; n++; }
    }
  }

  placeLights(ctx, inFlight);

  // A few low fixtures break up long bare straights. They belong to the barrier line, so `auto.props` leaves them on.
  if (ctx.theme.id === 'night-circuit' && ctx.auto('signs')) {
    let n = 0;
    for (let s0 = 130; s0 < L - 100; s0 += 170) for (let tries = 0; tries < 4; tries++) {
      const s = s0 + tries * 15, side: 1 | -1 = (n + tries) % 2 ? 1 : -1, q = ctx.sample(main, s), st = ctx.style(main, s);
      if (st.theme.id !== 'night-circuit' || !atGround(ctx, q) || Math.abs(q.curvature) > 1 / 150 || !(side > 0 ? q.wallL : q.wallR) || (side > 0 ? q.rideL : q.rideR)) continue;
      if (!on(st, 'signs', side) || !on(st, 'barriers', side) || !on(st, 'markers', side) || (side > 0 ? st.bL : st.bR) === 'none') continue;
      if (ctx.busy(main, side, s - 6, s + 6) || Math.abs(ctx.delta(main, track.startS, s)) < 90) continue;
      const far = Ctx.pt(q, side * (Ctx.edge(q, side) + 15));
      if (ctx.wet(far[0], far[2]) !== null) continue;
      const f = facing(ctx, main, s, side, n % 2 ? 1.3 : 1.4);
      if (Math.abs(f.o[1] - q.pos.y) > 1 || !ctx.free(f.o[0], f.o[1], f.o[2], n % 2 ? 0.5 : 1.1, q)) continue;
      const k = kitAt(ctx, main, s);
      if (n % 2) K.tyreRow(k, f, 4 + (n % 3)); else K.marshalBay(k, f, side);
      ctx.take(f.o[0], f.o[2], 2); ctx.claim(main, side, s - 3, s + 3);
      n++; break;
    }
  }

  // ---- flags and set dressing
  const dens = ctx.opts.propDensity ?? 0.85;
  if (ctx.auto('flags')) for (let d = -80; d < 220; d += 12) for (const side of [1, -1] as const) {
    const s = track.startS + d + (side > 0 ? 6 : 0);
    if (!track.closed && s < 0) continue;
    const st = ctx.style(main, s);
    if (!on(st, 'flags', side) || !groundKind(ctx, main, s) || ctx.sample(main, s)[side > 0 ? 'rideL' : 'rideR']) continue;
    const local = Sc.isLocal(st.theme.id);
    if (local && (st.theme.id === 'garden' || Math.round(d / 12) % 2)) continue;
    const quiet = st.theme.id === 'night-circuit';
    if (quiet && (d > 60 || Math.round(d / 12) % 2 !== 0)) continue;
    if (ctx.busy(main, side, ctx.wrap(main, s), ctx.wrap(main, s) + 0.5) && (local || quiet)) continue;
    const f = facing(ctx, main, s, side, 2.6, local ? 0.6 : 0.9);
    if (ctx.free(f.o[0], f.o[1], f.o[2], 0.3, ctx.sample(main, s))) (local ? Sc.pennant : K.flag)(kitAt(ctx, main, s), f, Math.floor(d / 48 + 10));
  }
  for (let s = 40; s < L - 20; s += 55 / Math.max(0.3, dens)) {
    const at = s + rand() * 20, side: 1 | -1 = rand() < 0.5 ? 1 : -1, r = rand();
    const st = ctx.style(main, at);
    if (Sc.isLocal(st.theme.id)) continue;
    if (!groundKind(ctx, main, at) || rand() > 0.7 * st.density) continue;
    if (r < 0.3) { if (st.theme.id !== 'night-circuit' && ctx.auto('flags') && on(st, 'flags', side)) for (let i = 0; i < 4; i++) tryProp(ctx, main, at + i * 7, side, 3, 0.6, (k, f) => K.flag(k, f, i + Math.floor(at)), 0.9); continue; }
    if (!ctx.auto('props') || !on(st, 'props', side)) continue;
    const id = st.theme.id;
    if (r < 0.45) tryProp(ctx, main, at, side, 4.5, 4.5, (k, f) => K.banner(k, f, Math.floor(at)));
    else if (id !== 'night-circuit' && r < 0.6) { for (let i = 0; i < 3; i++) tryProp(ctx, main, at + i * 6, side, 4.5, 2, K.planter); }
    else if (r < 0.62) { tryProp(ctx, main, at, side, 10, 5, K.tent); tryProp(ctx, main, at + 8, side, 10, 4, K.tent); }
    else if (r < 0.72) tryProp(ctx, main, at, side, 7, 2, (k, f) => { for (let i = 0; i < 4; i++) K.tyreStack(k.d, f.p((i % 2) * 0.8, 0, Math.floor(i / 2) * 0.8), 4 + (i % 2)); });
    else if (r < 0.8) tryProp(ctx, main, at, side, 10, 5, (k, f) => K.screen(k, f), side * 0.5);
    else if (r < 0.88) tryProp(ctx, main, at, side, 10, 4, K.crate);
    else tryProp(ctx, main, at, side, 5, 2, (k, f) => K.cones(k, f, 6));
  }
  localScenery(ctx, main, dens);
  if (!ctx.theme.openSides) buildCircuitKit(ctx, 'ground');
}

function localScenery(ctx: Ctx, pi: PathInfo, dens: number) {
  const L = pi.p.length, r = ctx.rand;
  if (!ctx.auto('props')) return;
  const open = !ctx.opts.inCity;
  for (let s = 20; s < L - 15; s += 30 / Math.max(0.4, dens)) for (const side of [1, -1] as const) {
    const at = s + r() * 12, u = r(), st = ctx.style(pi, at), q = ctx.sample(pi, at), put = (b: number, rad: number, fn: (k: K.Kit, f: Frame) => void, turn = 0) => tryProp(ctx, pi, at, side, b, rad, fn, turn);
    if (!Sc.isLocal(st.theme.id) || !on(st, 'props', side) || !q.solid) continue;
    if (st.theme.id === 'river' && !atGround(ctx, q) && ctx.clear(Ctx.pt(q, side * (Ctx.edge(q, side) + 7)), 6, q)) {
      const p = Ctx.pt(q, side * (Ctx.edge(q, side) + 6)), w = ctx.wet(p[0], p[2]) ?? null;
      if (w !== null && u < 0.6 && ctx.auto('boats')) {
        const k = kitAt(ctx, pi, at);
        Sc.boat(k.g, k.d, Frame.at([p[0], w, p[2]], q.heading + side * Math.PI / 2), [0x26302c, 0x2c3a33, 0x3a2a26][Math.floor(u * 5)]!);
        ctx.take(p[0], p[2], 6); ctx.count('boats');
      }
      continue;
    }
    if (!atGround(ctx, q) || r() > 0.75 * st.density) continue;
    switch (st.theme.id) {
      case 'garden': if (u < 0.5) put(5, 3, Sc.bed); else if (u < 0.85) put(4.5, 2.5, Sc.rocks); else put(5.5, 4, Sc.pergola); break;
      case 'river':
        if (u < 0.4) put(4.5, 3, Sc.cargo); else if (u < 0.7) put(2.2, 1, Sc.lifebuoy); else if (u < 0.85) put(12, 3, Sc.crane, (r() - 0.5) * 1.5); else put(3, 1.8, K.planter);
        break;
      case 'heritage': if (u < 0.45) put(3.8, 2.2, Sc.stall); else if (u < 0.8) put(2.4, 1.5, Sc.jars); else put(3.5, 2, Sc.oldCart, 0.4); break;
      default: { const n: never = st.theme.id; return n; }
    }
  }
  // Outside the city a few terraces of shophouses stand in for the street.
  if (open && ctx.theme.id === 'heritage') for (let s = 250; s < L - 100; s += 260) for (const side of [1, -1] as const) {
    if (((s - 250) / 260 + (side > 0 ? 1 : 0)) % 2) continue;
    for (let i = 0; i < 9; i++) {
      const at = s + i * 6, st = ctx.style(pi, at), q = ctx.sample(pi, at);
      if (st.theme.id !== 'heritage' || !atGround(ctx, q) || !on(st, 'props', side) || Math.abs(q.curvature) > 1 / 120 || ctx.busy(pi, side, at - 3, at + 3)) continue;
      const f = facing(ctx, pi, at, side, 9), b = f.p(0, 0, -3);
      if (ctx.free(b[0], b[1], b[2], 2.9, q)) Sc.shophouse(kitAt(ctx, pi, at), f, i + s);
    }
  }
}

/** Bracket carrying a roadside board back to a raised deck. */
function leg(ctx: Ctx, k: K.Kit, p: V3, q: TrackSample) {
  if (atGround(ctx, q)) return;
  const c = Ctx.pt(q, lateral(q, p) * 0.85, -0.4);
  k.g.tube(c, add(p, UP, -0.1), 0.1, 0.1, K.dark, 4);
  k.d.tube(add(p, UP, -0.3), add(p, UP, 2), 0.07, 0.07, K.dark, 4);
}

function tryProp(ctx: Ctx, pi: PathInfo, s: number, side: 1 | -1, setback: number, r: number, fn: (k: K.Kit, f: Frame) => void, turn = 0) {
  if (ctx.busy(pi, side, s - r, s + r)) return;
  const f = facing(ctx, pi, s, side, setback, turn);
  if (Math.abs(f.o[1] - ctx.sample(pi, s).pos.y) > 4 || !ctx.free(f.o[0], f.o[1], f.o[2], r)) return;
  fn(kitAt(ctx, pi, s), f); ctx.take(f.o[0], f.o[2], r * 0.8);
}

/** Low lamps set into both barrier kerbs, throwing light across the deck. */
function railLights(ctx: Ctx, pi: PathInfo, s0: number, span: number, lux: number) {
  const n = Math.max(1, Math.round(span / 10));
  for (let j = 0; j < n; j++) {
    const s = s0 + (j * span) / n;
    if (s >= pi.p.length) break;
    const q = ctx.frameAt(pi, s), st = ctx.style(pi, s);
    if (!q.solid || st.surface === 'none' || on(st, 'lights') || !on(st, 'markers')) continue;
    const g = ctx.geo(q.mainS, 'feature'), m = mat(st.theme.light, { glow: 2.4, mode: E.night });
    for (const side of [1, -1]) {
      if (!(side > 0 ? q.wallL : q.wallR) || (side > 0 ? st.bL : st.bR) === 'none' || !on(st, 'barriers', side)) continue;
      const e = side * Ctx.edge(q, side), f = Frame.at(Ctx.pt(q, e, 0.17), q.heading);
      g.box(f, 0, 0, 0, 0.06, 0.07, 0.9, m, true);
      if ((j + (side > 0 ? 0 : 1)) % 2 === 0) {
        ctx.spot(Ctx.pt(q, e - side * 0.8, 4), Ctx.pt(q, e * 0.2), lux * 0.22, 22, 1.35, true);
        // Each lit kerb lamp leaves its own pool; the middle of the deck stays dimmer.
        ctx.pools.push({ p: Ctx.pt(q, e * 0.65), r: 7, k: 0.85 });
      }
    }
    if (j % 2 === 0) ctx.lamp(Ctx.pt(q, 0, 6), 30, 0.8);
  }
}

function placeLights(ctx: Ctx, inFlight: (s: number) => boolean) {
  for (const pi of ctx.paths) {
    if (!pi) continue;
    const L = pi.p.length; let sp = ctx.theme.lightSpacing * (pi.p.index ? 1.5 : 1);
    let i = 0;
    const base = sp;
    for (let s = 12; s < L - 4; s += sp, i++) {
      const q = ctx.sample(pi, s), st = ctx.style(pi, s);
      ctx.lightGain = Math.max(0, st.gain ?? 1);
      sp = st.spacing ? Math.max(4, st.spacing) : base;
      if (!q.solid || q.kind === 'water' || q.overlap || !ctx.sample(pi, s + 15).solid) continue;
      const lux = st.theme.lux;
      const unseen = (k: number) => { if (lux) ctx.spot(Ctx.pt(q, (i % 2 ? 1 : -1) * q.halfWidth * 0.5, 13), Ctx.pt(q, 0), lux * k * 1.1, 42, 1.15, true); };
      if (!on(st, 'lights') || st.lights === 'none') {
        if (lux && st.lights !== 'none' && on(st, 'surface') && on(st, 'markers') && st.surface !== 'none') {
          // No masts here: low fittings in the barrier kerb carry the light.
          if (i % 2 === 0) { unseen(0.6); ctx.pools.pop(); }
          railLights(ctx, pi, s, sp, lux);
          continue;
        }
        // Hidden fixtures keep a cooler wash so the suppressed stretch stays readable.
        if (st.lights !== 'none' && on(st, 'surface') && on(st, 'markers') && st.surface !== 'none') ctx.lamp(Ctx.pt(q, (i % 2 ? 1 : -1) * q.halfWidth * 0.6, 9), sp * 1.3, 1.0);
        continue;
      }
      const interior = q.kind === 'interior';
      if (!ctx.auto('lights') && !interior) unseen(1);
      if (!ctx.auto('lights') || interior) { ctx.lamp(Ctx.pt(q, 0, interior ? 4 : 10), sp * 1.3, 1.3, interior ? 'interior' : undefined); continue; }
      const k = kitAt(ctx, pi, s);
      let side: 1 | -1 = i % 2 ? 1 : -1;
      if ((side > 0 ? q.rideL : q.rideR) || !on(st, 'lights', side)) side = -side as 1 | -1;
      const real = i % 2 === 0 || pi.p.index > 0;
      const elevated = !atGround(ctx, q);
      const edgeD = side * (Ctx.edge(q, side) + 0.9);
      const attach = ctx.frame(pi, s, edgeD, (side * Math.PI) / 2);
      const fill = () => { ctx.lamp(Ctx.pt(q, 0, 11), sp * 1.3, 1.3); unseen(1); };
      const inside = (f: Frame, rad = 0.6) => !elevated && (!!ctx.opts.site?.blocked?.(f.o[0], f.o[2], rad) || (!!ctx.opts.canPlace && !ctx.opts.canPlace(f.o[0], f.o[2], rad)));
      switch (st.lights) {
        case 'tower':
          if (elevated) { if (ctx.clear(attach.o, 0.5, q)) K.lightTower(k, attach, 8, real); else fill(); }
          else {
            const f = facing(ctx, pi, s, side, ctx.busy(pi, side, s - 2, s + 2) ? 2.3 : 3);
            if (inside(f) || ctx.onTrack(f.o[0], f.o[1], f.o[2], 1, q)) { const near = facing(ctx, pi, s, side, 1.2); if (!inside(near, 0) && !ctx.onTrack(near.o[0], near.o[1], near.o[2], 0.5, q)) K.lightTower(k, near, 11, real); else fill(); }
            else K.lightTower(k, f, 13, real);
          }
          break;
        case 'pole': {
          const f = elevated ? attach : facing(ctx, pi, s, side, 2.0);
          if (inside(f, 0.3) || (elevated && !ctx.clear(f.o, 0.3, q))) fill(); else K.lightPole(k, f, 8, real);
          break;
        }
        case 'lantern': {
          const ok = (x: number) => { const c = ctx.frameAt(pi, x); return !inFlight(x + 30) && !c.rideL && !c.rideR && K.overheadHeight(pi, ctx, x, 7) > 0 && [1, -1].every((e) => ctx.clear(Ctx.pt(c, e * (Ctx.edge(c, e) + 0.8)), 0.5, c)); };
          if (pi.p.index === 0 && on(st, 'gantries') && Math.abs(ctx.delta(pi, ctx.track.startS, s + sp / 2)) > sp + 30 && Math.abs(q.curvature) < 0.03 && ok(s) && ok(s + sp)) { Sc.lanternCanopy(k, pi, s, sp, real); break; }
          const f = elevated ? attach : facing(ctx, pi, s, side, 1.2);
          if (inside(f, 0.2)) { fill(); break; }
          K.lanternPole(k, f, 5.5, real);
          break;
        }
        case 'lowbollard':
        case 'bollard':
          if (elevated && st.lights === 'lowbollard') {
            // Low fittings stand just inside the edge of a deck.
            const n = st.spacing || !ctx.local ? 1 : 3;
            for (let j = 0; j < n; j++) {
              const x = s + (j * sp) / n, sd2 = j % 2 ? -side : side, c = ctx.frameAt(pi, x);
              if (x >= L || !c.solid || (sd2 > 0 ? c.rideL || pi.openL[c.index] : c.rideR || pi.openR[c.index])) continue;
              const f = ctx.frame(pi, x, sd2 * (Ctx.edge(c, sd2) - 0.2), (sd2 * Math.PI) / 2);
              if (!ctx.onTrack(f.o[0], f.o[1], f.o[2], 0.3, c)) K.bollard(k, f);
            }
            ctx.lamp(Ctx.pt(q, 0, 10), sp * 1.3, 1.1);
          } else if (elevated) K.lightPole(k, attach, 4.5, i % 3 === 0); else {
            // Without masts, each bollard marks one distinct pool from the street lighting above.
            if (lux && ctx.hero) ctx.spot(Ctx.pt(q, side * (Ctx.edge(q, side) + 0.5), 10), Ctx.pt(q, side * q.halfWidth * 0.15), lux * 1.5, 32, 0.95, true);
            K.bollard(k, facing(ctx, pi, s, side, 1)); ctx.lamp(Ctx.pt(q, 0, 10), sp * 1.3, 1.1);
            // Each pool on the baked road needs a fitting of its own, so add a few more.
            if (ctx.local && !st.spacing) for (const [ds, sd2] of [[sp / 3, -side], [(2 * sp) / 3, side]] as const) {
              const f = facing(ctx, pi, s + ds, sd2 as 1 | -1, 1);
              if (s + ds < L && !inside(f, 0.2) && !ctx.onTrack(f.o[0], f.o[1], f.o[2], 0.3, q)) K.bollard(k, f);
            }
          }
          break;
        default: { const n: never = st.lights; return n; }
      }
    }
    ctx.lightGain = 1;
    // Lit edge markers so the corridor reads at night.
    const gap = 10;
    for (let s = 3; s < L - 1; s += gap) {
      const j = ctx.idx(pi, s), q = pi.p.samples[j]!, st = pi.styles[j]!;
      if (!q.solid || q.kind === 'water' || q.overlap) continue;
      // The Lau Pa Sat landmark carries its own markers on the railing through its hall.
      if (ctx.opts.inCity && q.style === 'ironhall') continue;
      for (const side of [1, -1] as const) {
        if (!on(st, 'markers', side)) continue;
        const wall = side > 0 ? q.wallL : q.wallR, b = side > 0 ? st.bL : st.bR, edge = side > 0 ? q.edgeL : q.edgeR;
        if (side > 0 ? q.rideL : q.rideR) continue;
        const corner = side > 0 ? pi.impactL[j] || pi.kerbL[j] : pi.impactR[j] || pi.kerbR[j];
        if (side > 0 ? pi.openL[j] : pi.openR[j]) continue;
        const col = corner ? 0xe8a060 : edge === 'drop' ? 0xe07060 : 0xfff0d8;
        const g = ctx.geo(q.mainS, 'feature');
        const h = wall && b !== 'none' ? ({ hoarding: 1.68, glass: 1.27, hedge: st.theme.id === 'garden' ? 0.24 : 0.45, quay: 1.18, street: ctx.tier >= 1 ? OPEN_STREET.top : 1.08, hull: 1.02, railing: RAILING.top } as Record<string, number>)[b] ?? 1.1 : 0;
        const p: V3 = Ctx.pt(q, side * (Ctx.edge(q, side) + (b === 'railing' ? RAILING.o : b === 'street' && ctx.tier >= 1 ? OPEN_STREET.o : b === 'hedge' || b === 'street' ? 0.17 : b === 'hull' ? 0.12 : 0.3)), h);
        const f = Frame.at(p, q.heading);
        if (h === 0) g.box(f, 0, 0.35, 0, 0.12, 0.9, 0.12, K.white);
        const ht = h === 1.1 && st.theme.id === 'night-circuit' ? ctx.heroOn(pi, q.s) : -1;
        if (ht >= 0 && pi.p.index === 0 && ctx.insetAt(q.s, side)) continue;
        if (ht >= 0) ctx.lod(ht).add((n) => heroMarker(n, p, q.heading, col));
        (ht >= 0 ? ctx.lod(ht).far : ctx.geo(q.mainS, 'detail')).tube(add(p, UP, h === 0 ? 0.78 : 0), add(p, UP, h === 0 ? 0.94 : 0.14), 0.1, 0.08, mat(col, { glow: 2.2, mode: E.paper }), 4);
        K.glow(ctx.geo(q.mainS, 'fx'), add(p, UP, h === 0 ? 0.9 : 0.15), lin(col), 0.8, corner ? 0.7 : 0.4);
      }
    }
  }
}
