import { asphaltAt } from '../kit/footway';
import { alongFullerton, isFitted } from '../kit/fullerton';
import { sectionSpans, spanBetween, stationOf, stretchSide } from '../kit/fullerton-sections';
import { clamp, hash, hashStr, laneCenter, smooth } from '../kit/geom';
import type { Crossing } from '../kit/types';
import { eastLanes } from './fullerton-paint';
import type { P, Painter } from './painter';
import { DIVIDED_FORK, EAST_TEXT, PAINT_SITES, type KerbLine } from './sites';
import { arrowFor, intersect, isTurn, pocketSide, kerbLat, laneSpan, paintedEdge, subtract, type Approach, type Bus, type Dir, type EdgePlan, type Plan, type Span } from './plan';
import { decalStyle, extent, STYLE as S, STYLES, SYMBOL_L, SYMBOL_W, type Paint } from './styles';

const BUS: Record<Exclude<Bus, 'none'>, { line: number; gap: number; ink: Paint }> = {
  full: { line: S.q, gap: S.q6, ink: 'yellow' },
  part: { line: S.l, gap: S.yDash, ink: 'yellow' },
  only: { line: S.rLine, gap: S.rDash, ink: 'red' },
};

const span = (a: number, b: number): Span => (a < b ? [a, b] : [b, a]);
const zone = (s: number, h: number): Span => [s - h, s + h];
/** Span between distances k0 and k1 upstream of s for direction d. */
const upstream = (s: number, d: Dir, k0: number, k1: number): Span => span(s - d * k0, s - d * k1);
const FAR = 1e9;
const beyond = (s: number, d: Dir): Span => (d === 1 ? [s, FAR] : [-FAR, s]);
const inside = (sp: Span[], s: number, m: number) => sp.some(([x, y]) => s - m >= x && s + m <= y);
/** The parts of `sp` covered by `cuts`, merged. */
const within = (sp: Span[], cuts: Span[]) => subtract(sp, subtract(sp, cuts));

interface Tools {
  pt: Painter;
  across(style: number, s: number, l0: number, l1: number, dy?: number): void;
  decal(ink: Paint, sym: string, s: number, lat: number, d: Dir, w?: number, l?: number, dy?: number): void;
}

export function paintEdge(pl: Plan, pt: Painter, g: EdgePlan, step: number) {
  const { e, t } = g, lod = pt.lod, low = pt.ctx.quality === 'low';
  const seed = hashStr(e.name ?? e.geo[0] ?? 'x');
  const stretch = stretchSide(e), site = PAINT_SITES[e.geo[0]], zone0 = site?.stopZone;
  pt.wear = stretch ? 0.95 : 0.75 + 0.45 * hash(seed, 7);
  pt.age = stretch ? 0.55 : 0.25 + 0.5 * hash(seed, 8);

  const L = laneWarp(pl, g);
  const park = e.parking ?? [];
  const parkOn = (side: number, m = 0): Span[] => park.filter((p) => p.side === side).map((p) => [p.s0 - m, p.s1 + m]);
  /** Lane whose outer edge borders the bays on `side`. */
  const outerLane = (side: number) => { const n = (side < 0 && e.bwd.length ? e.bwd : e.fwd).length; return side < 0 && !e.bwd.length ? n - 1 : 0; };
  /** Where a symbol of the kerb lane goes beside parked cars; NaN when that lane is given over to them. */
  const passLat = (s: number, lat: number, d: Dir) => {
    for (const p of park) {
      if (p.dir !== d || s < p.s0 - 4 || s > p.s1 + 4 || Math.abs(laneCenter(e, d, outerLane(p.side)) - lat) > 0.1) continue;
      return (d === 1 ? e.fwd : e.bwd).length > 1 ? NaN : p.drive;
    }
    return lat;
  };

  const run = (style: number, lat: number | ((s: number) => number), spans: Span[], flip = false, phase = 0) => {
    const f = typeof lat === 'number' ? (s: number) => L(s, lat) : lat;
    for (const [a, b] of spans) {
      if (b - a < (a > 0.5 && b < e.length - 0.5 ? 2.5 : 0.6)) continue;
      const st = t.stations(a, b, step, typeof lat === 'number' && L === flat ? 0 : 1);
      let pts: P[] = [], vs: number[] = [], p0 = t.pt(st[0], f(st[0]));
      for (let i = 0; i + 1 < st.length; i++) {
        const p1 = t.pt(st[i + 1], f(st[i + 1]));
        if (pt.ctx.owns((p0.x + p1.x) / 2, (p0.z + p1.z) / 2)) {
          if (!pts.length) { pts.push(p0); vs.push(st[i] - phase); }
          pts.push(p1); vs.push(st[i + 1] - phase);
        } else if (pts.length) { pt.stroke(style, pts, 0, flip, vs); pts = []; vs = []; }
        p0 = p1;
      }
      if (pts.length) pt.stroke(style, pts, 0, flip, vs);
    }
  };
  const across: Tools['across'] = (style, s, l0, l1, dy = 0) => {
    let a = L(s, l0), b = L(s, l1);
    const len = Math.abs(b - a);
    if (len > 3) {
      // keep only the longest unbroken stretch of a transverse line
      const n = Math.ceil(len / 0.5), at = (i: number) => a + ((b - a) * i) / n;
      const sg = Math.sign(b - a);
      let best = 0, bi = 0, cur = -1;
      for (let i = 0; i <= n + 1; i++) {
        const ok = i <= n && pt.ok(t.pt(s, at(i))) && pt.ok(t.pt(s - 0.2, at(i))) && pt.ok(t.pt(s + 0.2, at(i)));
        if (ok && cur < 0) cur = i;
        if (!ok && cur >= 0) { if (i - cur > best || best === 0) { best = i - cur; bi = cur; } cur = -1; }
      }
      if (best === 0) return;
      if (best <= n) {
        if ((best - 1) * (len / n) < Math.max(2.2, len * 0.35)) return;
        [a, b] = [at(bi) + (bi ? sg * 0.1 : 0), at(bi + best - 1) - (bi + best - 1 < n ? sg * 0.1 : 0)];
      }
    }
    pt.line(style, t.pt(s, a, dy), t.pt(s, b, dy), undefined, 8);
  };
  /** Direction of travel over a few metres either way, steady across kinks. */
  const dirAt = (s: number, lat: number, d: Dir) => {
    const a = t.pt(s - 4, L(s - 4, lat)), b = t.pt(s + 4, L(s + 4, lat)), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return [(dx / l) * d, (dz / l) * d];
  };
  const spot = (s: number, lat: number, dy = 0) => t.pt(s, L(s, lat), dy);
  const slope = (s: number, d: Dir) => ((t.at(s + 2).y - t.at(s - 2).y) / 4) * d;
  const decal: Tools['decal'] = (ink, sym, s, lat, d, w = SYMBOL_W, l = SYMBOL_L, dy = 0) => {
    const [dx, dz] = dirAt(s, lat, d);
    if (park.length && !dy && Number.isNaN((lat = passLat(s, lat, d)))) return;
    pt.decal(decalStyle(ink), sym, spot(s, lat, dy), dx, dz, Math.min(w, e.laneWidth - 1.3), l, slope(s, d));
  };
  const text = (ink: Paint, str: string, s: number, lat: number, d: Dir, h = 2.4, w = Math.min(2.5, e.laneWidth - 1)) => {
    const [dx, dz] = dirAt(s, lat, d);
    if (park.length && Number.isNaN((lat = passLat(s, lat, d)))) return;
    pt.text(decalStyle(ink), str, spot(s, lat), dx, dz, w, h, slope(s, d));
  };
  /** Rows listed in reading order; the first row lies farthest ahead. */
  const legend = (ink: Paint, rows: string[], s: number, lat: number, d: Dir, h = 2.4, gapY = 0.5, style = decalStyle(ink), w = Math.min(2.5, e.laneWidth - 1)) =>
  {
    if (park.length && Number.isNaN((lat = passLat(s, lat, d)))) return;
    const [dx, dz] = dirAt(s, lat, d), c = spot(s, lat), half = (rows.length * (h + gapY) - gapY) / 2;
    if (!pt.ctx.owns(c.x, c.z) || !pt.area(c, dx, dz, 1.2, half)) return;
    // rows share one centre of ownership so a legend never splits
    pt.anchor = c;
    rows.forEach((r, i) => { const o = ((rows.length - 1) / 2 - i) * (h + gapY); pt.text(style, r, { x: c.x + dx * o, y: c.y, z: c.z + dz * o, up: c.up }, dx, dz, w, h, slope(s, d)); });
    pt.anchor = null;
  };

  for (const x of g.xing) paintCrossing(g, x, { pt, across, decal });
  if (g.s1 - g.s0 < 1) return;
  if (lod === 2 && (g.rank < 4 || g.e.grade === 'tunnel')) return;

  const xCuts: Span[] = g.xing.map((x) => zone(x.at.s, Math.max(2.4, x.width) / 2 + (x.kind === 'signal' ? 0.6 : 1.2)));
  const hCuts: Span[] = g.humps.map((h) => zone(h.s, h.len / 2 + 1));
  let main = subtract([[g.s0, g.s1]], [...xCuts, ...hCuts]);
  const kCuts = g.xing.filter((x) => x.kind === 'zebra').map((x) => zone(x.at.s, x.width / 2 + 17.2));
  const boxCuts = (l: number): Span[] => g.boxes.filter((b) => l > b.l0 - 0.1 && l < b.l1 + 0.1).map((b) => [b.s0, b.s1]);
  const clearOfBoxes = (s: number, m: number, l: number) => !g.boxes.some((b) => l > b.l0 - 0.5 && l < b.l1 + 0.5 && s + m > b.s0 && s - m < b.s1);

  const mids: { s: number; d: Dir }[] = [];
  for (const x of g.xing) {
    if (x.kind !== 'signal' || x.vehicleGroup < 0) continue;
    for (const a of g.app) {
      const s = x.at.s - a.dir * (x.width / 2 + 1.5);
      if (a.stop !== null && Math.abs(a.stop - s) < 10) continue;
      if (s > g.s0 + 0.5 && s < g.s1 - 0.5 && Math.abs(s - a.up) > 3) mids.push({ s, d: a.dir });
    }
  }
  if (g.app.length === 1 && g.app[0].stop !== null) main = subtract(main, [beyond(g.app[0].stop, g.app[0].dir)]);
  const laneArea = main;

  const taken: { s: number; m: number; d: Dir; lane: number }[] = [];
  const claim = (s: number, m: number, d: Dir, sp: Span[], lane: number) => {
    if (lane >= 0 && !clearOfBoxes(s, m, laneCenter(e, d, lane))) return false;
    if (!inside(sp, s, m) || hCuts.some(([x, y]) => s + m > x && s - m < y)) return false;
    if (taken.some((q) => q.d === d && (q.lane === lane || lane < 0 || q.lane < 0) && Math.abs(q.s - s) < q.m + m + 1)) return false;
    taken.push({ s, m, d, lane });
    return true;
  };
  const marks = pl.marksOn(g);
  const kL = kerbProfile(pl, g, 1), kR = kerbProfile(pl, g, -1);
  const prof = (side: number) => (side > 0 ? kL : kR);
  const kerbTaken: Record<string, Span[]> = {};

  if (e.geo[0] === DIVIDED_FORK.main) kerbTaken[-1] = [[0, 40]];
  if (e.geo[0] === DIVIDED_FORK.slip) kerbTaken[1] = [[0, 42]];
  for (const a of g.app) paintApproach(a);

  function paintApproach(a: Approach) {
    const d = a.dir, n = a.lanes.length, [l0, l1] = laneSpan(e, d), two = g.app.length > 1;
    const i0 = two && d === 1 ? 0.25 : 0, i1 = two && d === -1 ? 0.25 : 0;
    const here = mids.filter((m) => m.d === d);
    let sp = laneArea;
    if (two && a.stop !== null) sp = subtract(sp, [beyond(a.stop, d)]);
    sp = subtract(sp, here.map((m) => span(m.s, m.s + d * 2)));
    // stubs swallowed by their junctions carry no lane lines
    if (roomyOf(g) < 9 && g.ends.every((en) => en.j && !en.through && !en.carry)) sp = [];

    if (a.stop !== null) {
      if (a.control === 'signal') across(S.stop, a.stop, l0 + i0, l1 - i1);
      else if (lod < 2) across(S.d, a.stop - d * 0.35, l0 + i0 + 0.1, l1 - i1 - 0.1);
    }
    for (const m of here) across(S.stop, m.s, l0 + i0, l1 - i1);

    const ah = pl.ahead(g, a), off = ah?.dist ?? 0;
    const ctl = ah && ah.app.control === 'signal' ? ah : null;
    const at = (k: number) => a.down - d * (k - off);
    const near = (k0: number, k1: number) => upstream(a.down, d, k0 - off, k1 - off);
    const from = (k0: number, k1: number) => span(a.up + d * k0, a.up + d * k1);
    const end = g.ends[d === 1 ? 1 : 0], start = g.ends[d === 1 ? 0 : 1];
    const stops = g.stops.filter((q) => q.dir === d);
    const laneLat = (i: number) => laneCenter(e, d, i);
    const rightOf = (i: number) => laneLat(i) - (d * e.laneWidth) / 2;
    // where lanes split off at a slip fork the surviving lanes continue on the right
    const rn = ah?.app.lanes.length ?? n, role = rn === n ? ah?.app.lanes ?? a.lanes : a.lanes.map((l, i) => ah!.app.lanes[i - (n - rn)] ?? { ...l, turns: [] });
    const cCuts: Span[] = [...g.dense, ...(ctl ? [near(0, 42)] : []), ...here.map((m) => upstream(m.s, d, 0, 30))];
    const roomy = g.s1 - g.s0;
    const mine = marks.filter((m) => m.dir === d);
    const surveyed = mine.filter((m) => m.sym).length;
    // sparse survey coverage near a signal gives way to a full generated set
    const close = mine.filter((m) => m.sym && (a.down - m.s) * d + off < 60);
    const realArrows = ctl ? close.length >= Math.min(2, n) || (!stretch && close.some((m) => isTurn(m.sym) && !role[m.lane]?.inferred && arrowFor(role[m.lane].turns) === m.sym)) : surveyed > 0;
    const pocket = !stretch && !g.fast && d === 1 ? pocketSide(pl.city, e) : 0;

    // ---- bus stops and taxi bays
    const bays: Span[] = [];
    if (a.bus === 'none' && !g.fast && g.rank < 6) {
      const K = prof(d), outer = kerbLat(e, d) - d * 0.45;
      for (const q of g.s1 - g.s0 > 14 ? stops : []) {
        const z = intersect(subtract(sp, [...boxCuts(laneLat(0)), ...K.open, ...(cCuts.length ? [near(0, 20)] : [])]), q.s - 9, q.s + 9).sort((u, v) => v[1] - v[0] - (u[1] - u[0]))[0];
        if (!z || z[1] - z[0] < 10) continue;
        // fit the bay inside the tightest kerb along its length
        let o = Infinity; for (let s = z[0]; s <= z[1] + 0.01; s += (z[1] - z[0]) / 8) o = Math.min(o, K.at(s));
        const out = d * (o - 0.4), width = Math.min(3, e.laneWidth - 0.5), inn = out - d * width;
        if ((out - rightOf(0)) * d < 2.3 && n > 1) continue;
        const ring = [t.pt(z[0], inn), t.pt(z[1], inn), t.pt(z[1], out), t.pt(z[0], out), t.pt(z[0], inn)];
        if (!pt.clear(ring, 0.25)) continue;
        bays.push([z[0] - 1, z[1] + 1]);
        taken.push({ s: (z[0] + z[1]) / 2, m: (z[1] - z[0]) / 2, d, lane: 0 });
        if (lod === 2) continue;
        const ms = (z[0] + z[1]) / 2;
        run(S.yLine, () => inn, [z]); run(S.yLine, () => out, [z]);
        pt.line(S.yLine, t.pt(z[0], inn), t.pt(z[0], out)); pt.line(S.yLine, t.pt(z[1], inn), t.pt(z[1], out));
        const [dx, dz] = dirAt(ms, 0, d);
        if (lod === 0) pt.text(decalStyle('yellow'), 'BUS', t.pt(ms, (inn + out) / 2), dx, dz, width - 0.6, 2.4, slope(ms, d));
      }
      for (const q of g.taxis) {
        if (q.dir !== d || n < 2 || e.laneWidth < 3) continue;
        const z = intersect(subtract(sp, [...bays, ...cCuts, ...boxCuts(laneLat(0))]), q.s0, q.s1)[0];
        if (!z || z[1] - z[0] < 10) continue;
        bays.push([z[0] - 1, z[1] + 1]);
        taken.push({ s: (z[0] + z[1]) / 2, m: (z[1] - z[0]) / 2, d, lane: 0 });
        if (lod > 0) continue;
        const inn = outer - d * 2.3;
        run(S.yDash, inn, [z]); across(S.yTick, z[0], inn, outer); across(S.yTick, z[1], inn, outer);
        text('yellow', 'TAXI', (z[0] + z[1]) / 2, (inn + outer) / 2, d);
      }
    }
    kerbTaken[d] = bays;

    // ---- bus lane
    let busSolid: Span[] = [];
    if (a.bus !== 'none' && roomy > 4) {
      const B = BUS[a.bus], lat = rightOf(0), flip = d === -1 || stretch === 'west';
      const contUp = !zone0 && pl.busContinues(g, a, false);
      // a box that begins at the bus line leaves the line itself in place
      let bsp = subtract(sp, g.boxes.filter((b) => lat > b.l0 + 0.1 && lat < b.l1 - 0.1).map((b): Span => [b.s0, b.s1]));
      if (zone0) {
        const z: Span = [0, Math.min(e.length, zone0.until)], w0 = pt.wear, a0 = pt.age;
        pt.wear = 1.5; pt.age = 1;
        run(S.l, lat, within(bsp, [z]));
        if (zone0.legend !== undefined && lod === 0) {
          taken.push({ s: zone0.legend, m: 4, d, lane: 0 });
          legend('yellow', ['STOP', 'BUS'], zone0.legend, laneLat(0) - 0.1, d, 3, 0.8, S.decalWorn, 2.1);
        }
        pt.wear = w0; pt.age = a0;
        bsp = subtract(bsp, [z]);
        kerbTaken[d] = [z];
        if (zone0.hatch) {
          const [h0, h1r, w0h, w1h] = zone0.hatch, h1 = Math.min(e.length, h1r), K = prof(1);
          const W = (s: number) => w0h + ((w1h - w0h) * (s - h0)) / (h1 - h0), inn = (s: number) => K.at(s) - 0.3 - W(s);
          run(S.hatchFaint, inn, [[h0, h1]]);
          if (lod === 0) for (let s = h0 + 1; s < h1 - 1; s += 4) if (W(s) > 0.35) pt.line(S.hatchFaint, t.pt(s + 0.9, inn(s + 0.9)), t.pt(s, K.at(s) - 0.25));
        }
        if (zone0.until < e.length) run(S.i, (s) => prof(1).at(s) - 0.25 - extent(S.i), [[zone0.hatch?.[1] ?? 0, zone0.until]]);
      }
      if (start.j && !start.through && !start.carry) {
        bsp = subtract(bsp, [from(-50, 3)]);
        for (const x of g.xing) if ((x.at.s - a.up) * d < 20) bsp = subtract(bsp, [span(x.at.s - d * 50, x.at.s + d * (x.width / 2 + 6))]);
      }
      const gaps = busGaps(pl, g, a);
      if (a.bus === 'full') {
        // a solid yellow line flanks the dashes on the bus side at stops
        for (const q of stops) run(S.yLine, lat + d * 0.62, within(within(bsp, g.breaks), [zone(q.s, 16)]));
      }
      if (!stretch && lod === 0) {
        // a solid line and a legend mark the bus zone inside a continuous bus lane
        for (const q of stops) {
          const z = intersect(subtract(bsp, gaps), q.s - 9, q.s + 9).sort((u, v) => v[1] - v[0] - (u[1] - u[0]))[0];
          if (!z || z[1] - z[0] < 10) continue;
          const inner = lat + d * 0.6, outer = kerbLat(e, d) - d * 0.75, ms = (z[0] + z[1]) / 2;
          if (e.geo[0] === 'w670664313:1' || !claim(ms, 2, d, bsp, 0)) continue;
          run(S.yLine, inner, [z]);
          for (const s of z) across(S.yTick, s, inner, outer);
          text(B.ink, 'BUS', ms, (inner + outer) / 2, d, 3, 2.2);
        }
      }
      // the northbound bus lane begins where the survey starts it, past the Fullerton Square fork
      const lead = stretch === 'west' ? spanBetween(e, 0, 49) : null;
      if (lead) { run(S.b, lat, within(bsp, [lead])); bsp = subtract(bsp, [lead]); }
      busSolid = subtract(bsp, gaps);
      if (stretch === 'west' && lod === 0) {
        // transverse ticks inside the solid bus lane, and the box at the stop
        const bay = spanBetween(e, 139, 156);
        const inner = lat + 0.6, outer = e.width / 2 - 0.75;
        if (bay) {
          run(S.yLine, inner, [bay]);
          for (const u of [139, 156]) { const s = stationOf(e, u); if (s >= 0) across(S.yTick, s, inner, outer); }
        }
        for (let u = 84; u < 160; u += 18) {
          const s = stationOf(e, u);
          if (s >= 0 && inside(busSolid, s, 1) && !(bay && s > bay[0] - 2 && s < bay[1] + 2)) across(S.yTick, s, laneLat(0) - 0.7, laneLat(0) + 0.7);
        }
      }
      run(B.line, lat, busSolid, flip);
      if (g.ticks && lod === 0) for (let s = 9; s < e.length; s += 18) if (inside(busSolid, s, 1) && claim(s, 0.3, d, bsp, 0)) across(S.yTick, s, laneLat(0) - 0.7, laneLat(0) + 0.7);
      if (stretch === 'east' && lod === 0) {
        // the legend sits just inside the start of the continuous line
        const s = stationOf(e, EAST_TEXT);
        if (s >= 0) { taken.push({ s, m: 40, d, lane: 0 }); text('yellow', 'BUS', s, lat + 1.9, d, 3.4, 2.4); }
      }
      if (site?.busText !== undefined && lod === 0) {
        taken.push({ s: site.busText, m: 6, d, lane: 0 });
        text('yellow', 'BUS', site.busText, laneLat(0), d, 3.2, 2.4);
      }
      if (e.geo[0] === 'w670664313:1' && isFitted(e) && lod < 2) {
        // surveyed bus zone at stop 03019
        const bay = spanBetween(e, -16.5, 3.2), inner = lat + 0.6, outer = e.width / 2 - 0.65;
        if (bay) {
          run(S.yLine, inner, [bay]);
          for (const s of bay) across(S.yTick, s, inner, outer);
          kerbTaken[d] = [bay];
        }
      }
      run(stretch && a.bus === 'full' ? S.q6w : B.gap, lat, within(bsp, gaps), flip);
      const hours = mine.find((m) => m.text === '07:30-');
      if (lod === 0 && a.bus === 'full' && hours) {
        if (claim(hours.s, 4, d, bsp, 0)) legend('yellow', ['07:30-', '23:00'], hours.s, laneLat(0), d, 1.9, 0.5);
      } else if (lod === 0 && !contUp && busSolid.length) {
        const first = d === 1 ? busSolid[0][0] : busSolid[busSolid.length - 1][1];
        const s = first + d * 7, L = laneLat(0);
        if (claim(s, 4, d, busSolid, 0)) {
          if (a.bus === 'full') legend('yellow', ['07:30-', '23:00'], s, L, d, 1.9, 0.5);
          else if (a.bus === 'only') legend('red', ['BUS', 'ONLY'], s, L, d);
          else text('yellow', 'BUS', s, L, d, 2.7);
        }
      }
    }

    // ---- lane dividers
    for (let i = a.bus !== 'none' ? 1 : 0; i < n - 1; i++) {
      if (lod === 2) break;
      let base = subtract(sp, i === 0 ? bays : []);
      const lat = rightOf(i);
      if (park.length) {
        if (i === 0) base = subtract(base, parkOn(d, 2));
        if (i === n - 2 && !two) base = subtract(base, parkOn(-1, 2));
      }
      if (stretch === 'west' && n === 5 && i === 3) { run(S.a, lat, base); continue; }
      for (const v of g.dividers) if (v.after === (d === 1 ? i + 1 : e.fwd.length + n - 1 - i)) {
        run(v.dbl ? S.h : S.f, lat, within(base, [[v.s0, v.s1]]));
        base = subtract(base, [[v.s0, v.s1]]);
      }
      if ((pocket === -1 && i === n - 2) || (pocket === 1 && i === 0)) { run(S.a, lat, base); continue; }
      run(S.c, lat, within(base, cCuts), false, ctl ? (d === 1 ? at(0) - 4 : at(0)) : 0);
      run(g.fast ? S.b1 : g.wide ? S.b2 : S.b, lat, subtract(base, cCuts));
    }

    // ---- arrows and symbols (LOD1 starts near 150 m in the engine)
    if (lod === 1 && !low && ctl && !realArrows && !g.fast && g.rank >= 3) {
      for (let i = a.bus !== 'none' ? 1 : 0; i < n; i++) {
        const sym = arrowFor(role[i].turns), s = at(9);
        if (sym && claim(s, 3.2, d, sp, i)) decal('white', sym, s, laneLat(i), d);
      }
    }
    if (lod === 0 || (lod === 1 && !low && g.rank >= 3)) for (const m of mine) {
      if (m.sym) {
        if ((!realArrows && (a.down - m.s) * d + off < 60) || (m.lane === 0 && a.bus !== 'none')) continue;
        // keep clear of the stop line
        let s = m.s;
        if (a.stop !== null && (a.stop - s) * d < 6) s = a.stop - d * 9;
        // slide along the lane when the surveyed spot is taken
        const free = [0, 4, 8, -4, 12].map((o) => s + d * o).find((q) => claim(q, 3.4, d, sp, m.lane));
        if (free !== undefined) decal('white', m.sym, free, laneLat(m.lane), d);
      } else if (lod === 0 && !low && m.text === 'BUS' && a.bus !== 'none') {
        if (claim(m.s, 1.6, d, sp, 0)) text(BUS[a.bus].ink, 'BUS', m.s, laneLat(0), d, 2.7);
      } else if (lod === 0 && !low && (WORDS.has(m.text) || m.text === 'BUS') && !(m.lane === 0 && a.bus !== 'none') && claim(m.s, 1.6, d, sp, m.lane)) text('white', m.text, m.s, laneLat(m.lane), d);
    }
    if (lod === 0) {
      if (ah && ah.app.control === 'giveway' && !low) {
        for (let i = 0; i < Math.min(n, 2); i++) { const s = at(10); if (claim(s, 2.2, d, sp, i)) decal('white', 'giveWay', s, laneLat(i), d, 1.3, 3.8); }
      } else if (ah && ah.app.control === 'giveway') {
        const s = at(10); if (n && claim(s, 2.2, d, sp, 0)) decal('white', 'giveWay', s, laneLat(0), d, 1.3, 3.8);
      }
      if (pocket && !low) {
        // arrows marking where a turn lane opens
        const i = pocket < 0 ? n - 1 : 0, sym = arrowFor(a.lanes[i].turns);
        for (const s of [a.up + 5, a.up + 16]) if (sym && !mine.some((m) => m.sym && m.lane === i && Math.abs(m.s - s) < 8) && claim(s, 3.2, d, sp, i)) decal('white', sym, s, laneLat(i), d);
      }
      if (ctl && realArrows && !g.fast && !low) {
        // explicit turn lanes repeat their arrow further up the approach
        for (let i = a.bus !== 'none' ? 1 : 0; i < n; i++) {
          const l = role[i], sym = arrowFor(l.turns);
          if (l.inferred || !sym || sym === 'through' || mine.some((m) => m.sym && m.lane === i && Math.abs(m.s - at(34)) < 10)) continue;
          const s = at(34);
          if (claim(s, 3.2, d, sp, i)) decal('white', sym, s, laneLat(i), d);
        }
      }
      if (ctl && !realArrows && !g.fast) {
        for (const k of low ? [9] : [9, 34]) {
          for (let i = 0; i < n; i++) {
            if (i === 0 && a.bus !== 'none' && !role[0].turns.includes('left')) continue;
            const sym = arrowFor(role[i].turns), s = at(k);
            if (sym && claim(s, 3.2, d, sp, i)) decal('white', sym, s, laneLat(i), d);
          }
        }
      } else if (!ah && !realArrows && !low && (!end.next || roomy > 40)) {
        // explicit turn data or a merge arrow away from signals
        const s = a.down - d * 15;
        for (let i = 0; i < n; i++) {
          const l = a.lanes[i];
          if (l.inferred || (i === 0 && a.bus !== 'none')) continue;
          const sym = arrowFor(l.turns);
          if (!sym || (sym === 'through' && (end.next || end.through || !end.j))) continue;
          if (claim(s, 3.2, d, sp, i)) decal('white', sym, s, laneLat(i), d);
        }
        // lanes about to be dropped get a merge arrow
        const nx = end.next ?? (end.through ? pl.city.edge(end.through.edge) : null);
        if (nx && n > 1 && roomy > 40) {
          const same = end.through ? end.through.atA : nx.a === (d === 1 ? e.b : e.a);
          const m = (same ? nx.fwd : nx.bwd).length, s2 = a.down - d * 25, i = 0;
          if (m > 0 && m < n && a.bus === 'none' && claim(s2, 3.2, d, sp, i)) decal('white', 'mergeRight', s2, laneLat(i), d);
        }
      }
      for (const h of g.humps) for (let i = 0; i < n; i++) {
        const s = h.s - d * 22;
        if (claim(s, 3.5, d, sp, i)) legend('white', ['AHEAD', 'HUMP'], s, laneLat(i), d, 2.2, 1.5);
      }
      for (const x of kZones(g)) {
        const s = x - d * 45;
        if (!g.fast && !low) for (let i = 0; i < n; i++) if (claim(s, 3.5, d, sp, i)) legend('white', ['AHEAD', 'X-ING'], s, laneLat(i), d, 2.2, 1.5);
      }
    }
  }

  // ---- centre line
  if (e.fwd.length && e.bwd.length && lod < 2) {
    let cs = subtract(laneArea, boxCuts(e.split));
    // drivers lean over the middle to pass parked cars
    if (park.length && e.fwd.length === 1 && e.bwd.length === 1) cs = subtract(cs, [...parkOn(1, 3), ...parkOn(-1, 3)]);
    const solid: Span[] = [];
    for (const a of g.app) if (a.stop !== null) { cs = subtract(cs, [beyond(a.stop, a.dir)]); solid.push(upstream(a.stop, a.dir, -1, 30)); }
    for (const m of mids) solid.push(upstream(m.s, m.d, -1, 20));
    for (const z of g.xing) if (z.kind === 'zebra') for (const sg of [1, -1]) {
      const q = z.at.s + sg * (z.width / 2 + 1.2);
      run(S.k, e.split, intersect(cs, ...span(q, q + sg * 16)), false, q);
    }
    cs = subtract(cs, kCuts);
    const multi = e.fwd.length > 1 || e.bwd.length > 1;
    if (multi || g.rank >= 3 || g.solidCentre) run(multi ? S.h : S.f, e.split, cs);
    else { run(S.f, e.split, within(cs, solid)); run(S.e, e.split, subtract(cs, solid)); }
  }

  // ---- kerb-side lines, following the generated kerb
  if (lod === 0 || (lod === 1 && (g.fast || (!low && g.rank >= 4)))) for (const side of [1, -1] as const) {
    const edgeLat = side === 1 ? e.split + e.fwd.length * e.laneWidth : e.split - e.bwd.length * e.laneWidth;
    const K = prof(side);
    const along = (style: number, gap: number) => { const o = gap + extent(style); return (s: number) => side * (K.at(s) - o); };
    let kerbArea = laneArea;
    if (!stretch && !g.fast && e.grade === 'ground') {
      // kerb paint runs on past the trimmed end of an exit, up to the corner
      const ext: Span[] = [];
      if (g.ends[0].j && g.s0 > 1 && !g.app.some((a) => a.dir === -1 && a.stop !== null)) ext.push([Math.max(0, g.s0 - 8), g.s0]);
      if (g.ends[1].j && g.s1 < e.length - 1 && !g.app.some((a) => a.dir === 1 && a.stop !== null)) ext.push([g.s1, Math.min(e.length, g.s1 + 8)]);
      if (ext.length) kerbArea = subtract([[ext[0][0] < g.s0 ? ext[0][0] : g.s0, ext[ext.length - 1][1] > g.s1 ? ext[ext.length - 1][1] : g.s1]], [...xCuts, ...hCuts]);
    }
    let ks = subtract(kerbArea, [...parkOn(side, 1), ...(kerbTaken[side] ?? []), ...(stretch ? boxCuts(edgeLat) : []), ...K.open]);
    if (g.fast || e.grade === 'tunnel' || e.grade === 'trench') {
      run(S.j, e.width / 2 - side * edgeLat < 1.2 ? along(S.j, 0.1) : edgeLat + side * 0.1, ks);
      continue;
    }
    if (e.fwd.length && e.bwd.length) for (const a of g.app) if (a.dir === side && a.stop !== null) ks = subtract(ks, [beyond(a.stop, a.dir)]);
    /** Whole zigzag legs only, so every leg has the same length and swing. */
    const zig = (style: number, spans: Span[], gap: number, leg = STYLES[style].zig![1]): Span[] => {
      const done: Span[] = [];
      for (const [x, y] of spans) {
        const legs = Math.floor((y - x) / leg / 2) * 2;
        if (legs < 4 - (style === S.k ? 2 : 0)) continue;
        const z0 = x + (y - x - legs * leg) / 2, z1 = z0 + legs * leg;
        // zigzags need a steady kerb
        let jolt = false; for (let s = z0; s < z1; s += 1.5) if (Math.abs(K.at(s + 1.5) - K.at(s)) > 0.2) { jolt = true; break; }
        if (jolt) continue;
        // real mitred geometry keeps corners crisp and the pair parallel
        const [amp] = STYLES[style].zig!, mid = along(style, gap), pts: P[] = [];
        for (let i = 0; i <= legs; i++) { const s = z0 + i * leg; pts.push(t.pt(s, mid(s) + side * (i % 2 ? -amp : amp))); }
        // short runs keep each piece near its own tile
        for (let i = 0; i < legs; i += 2) pt.stroke(style === S.p ? S.zz2 : style === S.o ? S.zz : S.zzW, pts.slice(i, i + 3));
        done.push([z0, z1]);
      }
      return done;
    };
    if (lod === 0) for (const z of g.xing) if (z.kind === 'zebra') {
      // 8 m + 8 m of white zigzags either side of the crossing
      const z0 = z.width / 2 + 1.2;
      for (const sg of [1, -1]) zig(S.k, intersect(ks, ...span(z.at.s + sg * z0, z.at.s + sg * (z0 + 16.05))), 0.2);
    }
    ks = subtract(ks, kCuts);
    const line = kerbLine(g, side, K, seed), whiteEdge = line !== 'doubleYellow';
    if (line === 'none' && (seenKerb(g, side) || bareKerb(g, side, seed))) continue;
    const zigs: { s0: number; s1: number; dbl: boolean }[] = [...g.zigs.filter((z) => z.side === side)];
    if (!whiteEdge && !pl.surveyed(e.pts[0], e.pts[2]) && !pl.hasSurveyLines) {
      for (const q of g.stops) if (q.dir === side) for (const o of [-1, 1]) zigs.push({ s0: q.s + o * 18 - 8, s1: q.s + o * 18 + 8, dbl: false });
      for (const a of g.app) if (a.dir === side && a.control === 'signal' && hash(seed + g.e.a, 3) < 0.4) { const [s0, s1] = upstream(a.stop!, a.dir, 1, 22); zigs.push({ s0, s1, dbl: true }); }
    }
    const zc: Span[] = [];
    for (const z of lod || whiteEdge ? [] : zigs) zc.push(...(site?.crispZig ? zig(z.dbl ? S.p : S.o, intersect(subtract(ks, zc), z.s0, z.s1), 0.3, 1) : zig(z.dbl ? S.p : S.o, intersect(subtract(ks, zc), z.s0, z.s1), 0.15)));
    // no isolated stubs of kerb line
    const rest = subtract(e.noParking ? within(ks, e.noParking.filter((q) => q[0] === side).map((q): Span => [q[1], q[2]])) : ks, zc).filter(([x, y]) => y - x >= 5 || (x < 0.5 && (g.ends[0].next || g.ends[0].through || g.ends[0].carry)) || (y > e.length - 0.5 && (g.ends[1].next || g.ends[1].through || g.ends[1].carry)));
    if (stretch === 'east' || stretch === 'west') {
      if (side < 0) {
        const line = stretch === 'east' ? rest : within(rest, sectionSpans(e, (q) => q.medianLine));
        const aux = stretch === 'west' ? spanBetween(e, 174, 210) : null;
        if (stretch === 'east') {
          // held clear of the kerb and kept bright, as photographed
          const w0 = pt.wear; pt.wear = 0.6;
          run(S.j, along(S.j, 0.45), line);
          pt.wear = w0;
        } else run(S.m, along(S.m, 0.4), aux ? subtract(line, [aux]) : line);
        if (aux) hatch(aux, -1, 1.1);
      } else {
        const drop = stretch === 'east' ? spanBetween(e, 146, 186) : null, aux = stretch === 'west' ? spanBetween(e, 176, 210) : null;
        run(S.i, along(S.i, 0.3), subtract(rest, [drop, aux].filter((q): q is Span => !!q)));
        if (drop) run(S.e, along(S.e, 0.35), within(rest, [drop]));
        if (aux) hatch(aux, 1, 1.1);
      }
      continue;
    }
    const st = KERB_STYLE[line];
    if (st !== undefined) run(st, along(st, 0.25), rest);
  }

  // ---- kerbside parking bays: a T where two bays meet and an L at each end of the row
  if (lod === 0) for (const p of park) {
    const st = p.paint === 'white' ? S.bayW : S.bayY, len = (p.s1 - p.s0) / p.bays, inn = p.lat - (p.side * p.width) / 2;
    const white = p.paint === 'white', arm = low ? 0 : 0.4, stem = 0.8;
    for (let i = 0; i <= p.bays; i++) {
      const s = p.s0 + i * len, c = t.pt(s, inn);
      if (!pt.ctx.owns(c.x, c.z)) continue;
      if (arm) pt.line(white ? st : S.bayArm, t.pt(i ? s - arm : s - 0.05, inn), t.pt(i < p.bays ? s + arm : s + 0.05, inn));
      pt.line(st, c, t.pt(s, inn + p.side * stem));
    }
  }

  /** Hatched shoulder between a kerb and the lanes, tapering in from upstream. */
  function hatch([s0, s1]: Span, side: 1 | -1, w: number) {
    const K = prof(side), f = t.at(s0), u0 = alongFullerton(f.x, f.z), start = side > 0 ? 176 : 174;
    const W = (s: number) => w * clamp((u0 + s - s0 - start) / 12, 0.15, 1);
    run(S.m, (s) => side * (K.at(s) - 0.3 - W(s)), [[s0, s1]]);
    if (lod === 0) for (let s = s0 + 2; s < s1 - 1.5; s += 4) if (W(s) > 0.5) pt.line(S.chev, t.pt(s + 1.2, side * (K.at(s) - 0.3 - W(s + 1.2))), t.pt(s, side * (K.at(s) - 0.25)));
  }

  // ---- mid-block yellow boxes
  for (const b of g.boxes) {
    const small = stretch !== 'east' && (b.s1 - b.s0 < 7 || b.l1 - b.l0 < 5), inset = small ? 0.3 : 0.45;
    const edgeIn = (l: number) => (stretch || Math.abs(l) < e.width / 2 - 1.2 ? inset : 0.8);
    const l0 = b.l0 + edgeIn(b.l0), l1 = b.l1 - (stretch === 'east' ? 0.6 : site?.box ? 0.55 : edgeIn(b.l1)), st = small ? S.boxSmall : S.boxSide;
    run(st, l0, [[b.s0, b.s1]]); run(st, l1, [[b.s0, b.s1]]);
    across(st, b.s0, l0, l1); across(st, b.s1, l0, l1);
    if (lod < 2) for (const [u, v] of [[l0, l1], [l1, l0]]) {
      const k = Math.max(1, Math.ceil((b.s1 - b.s0) / step));
      pt.stroke(S.boxDiag, Array.from({ length: k + 1 }, (_, i) => t.pt(b.s0 + ((b.s1 - b.s0) * i) / k, u + ((v - u) * i) / k)));
    }
  }

  // ---- humps
  if (lod === 0) for (const h of g.humps) {
    if (h.s < g.s0 + 3 || h.s > g.s1 - 3 || g.xing.some((x) => Math.abs(x.at.s - h.s) < 4)) continue;
    for (const a of g.app) {
      const [l0, l1] = laneSpan(e, a.dir), s = h.s - a.dir * (h.len / 2 - 0.6);
      const w = l1 - l0, k = Math.max(2, Math.round(w / 1.6));
      across(S.thin, h.s - (a.dir * h.len) / 2, l0 + 0.8, l1 - 0.8, HUMP_DY);
      for (let i = 0; i < k; i++) decal('white', 'tooth', s, l0 + 0.7 + ((i + 0.5) * (w - 1.4)) / k, a.dir, 0.8, 1.1, HUMP_DY);
    }
  }
}
const roomyOf = (g: EdgePlan) => g.s1 - g.s0;
const HUMP_DY = 0.08;
const WORDS = new Set(['SLOW', 'AHEAD', 'HUMP', 'X-ING', '60', '50', '40', '70', '80', 'TURN', 'LEFT', 'KEEP', 'CLEAR']);

type Warp = (s: number, lat: number) => number;
const flat: Warp = (_s, lat) => lat;
const warps = new WeakMap<EdgePlan, Warp>();

/** Eases lane lines sideways into the neighbouring edge over a joint where the lane count is unchanged. */
function laneWarp(pl: Plan, g: EdgePlan): Warp {
  let w = warps.get(g);
  if (w) return w;
  const e = g.e;
  const shift = (k: 0 | 1): [number, number] | null => {
    const en = g.ends[k], via = en.through ?? en.carry, raw = via ? pl.city.edge(via.edge) : en.next;
    if (!raw) return null;
    const nx = paintedEdge(raw);
    const same = via ? via.atA === (k === 1) : (k === 1 ? nx.a === e.b : nx.b === e.a);
    const f = same ? nx.fwd.length : nx.bwd.length, b = same ? nx.bwd.length : nx.fwd.length;
    if ((f !== e.fwd.length && !via) || b !== e.bwd.length) return null;
    // with differing counts the right-hand lanes line up
    const sp = f !== e.fwd.length ? e.split + ((nx.split - e.split) % e.laneWidth) : same ? nx.split : -nx.split;
    // half the difference on each side of the joint
    let ds = (sp - e.split) / 2;
    const dw = (nx.laneWidth - e.laneWidth) / 2;
    if (Math.abs(ds) > 1.5) ds = 0;
    return Math.abs(ds) < 0.02 && Math.abs(dw) < 0.01 ? null : [ds, dw];
  };
  const A = shift(0), B = shift(1), reach = Math.min(40, A && B ? e.length / 2 : e.length * 0.8);
  w = !A && !B ? flat : (s, lat) => {
    const ka = A ? 1 - smooth(0, reach, s) : 0, kb = B ? 1 - smooth(0, reach, e.length - s) : 0;
    const ds = (A ? A[0] * ka : 0) + (B ? B[0] * kb : 0), dw = (A ? A[1] * ka : 0) + (B ? B[1] * kb : 0);
    return lat + ds + ((lat - e.split) / e.laneWidth) * dw;
  };
  if (stretchSide(e) === 'east' || (e.geo[0] === 'w670664313:1' && isFitted(e))) w = eastLanes(e, (s) => { const f = g.t.raw(s); return alongFullerton(f.x, f.z); }, w);
  const line = PAINT_SITES[e.geo[0]]?.straight;
  if (line) {
    const [x0, z0, x1, z1] = line.axis, len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    w = (s, lat) => {
      const f = g.t.at(s), along = (f.x - x0) * ux + (f.z - z0) * uz;
      // where the cross-section at s meets the straight line offset by lat
      const k = Math.max(0.7, f.dx * ux + f.dz * uz), off = ((f.x - x0) * uz - (f.z - z0) * ux);
      const on = (lat + (line.shift ?? 0) - off) / k;
      return line.ease ? on + (lat - on) * smooth(0, line.ease, along - len) : on;
    };
  }
  warps.set(g, w);
  return w;
}

export interface Kerb { at: (s: number) => number; open: Span[]; median: boolean; low: boolean; narrow: boolean }
const kerbs = new WeakMap<EdgePlan, (Kerb | undefined)[]>();

/** Distance from the centreline to the generated kerb along one side, with spans where no kerb closes it. */
export function kerbProfile(pl: Plan, g: EdgePlan, side: 1 | -1): Kerb {
  let both = kerbs.get(g);
  if (!both) kerbs.set(g, (both = []));
  const slot = side > 0 ? 0 : 1;
  if (both[slot]) return both[slot]!;
  const { e, t } = g, c = pl.city, n = Math.max(1, Math.ceil(e.length / 2)), ds = e.length / n;
  const v = new Float64Array(n + 1), open = new Uint8Array(n + 1);
  let med = 0, cnt = 0;
  for (let i = 0; i <= n; i++) {
    const s = clamp(i * ds, 0.05, e.length - 0.05), f = t.at(s), lx = f.dz * side, lz = -f.dx * side;
    const on = (o: number) => asphaltAt(c, f.x + lx * o, f.z + lz * o, f.y) !== null;
    const nom = pl.road.halfWidth(e, s);
    let o = nom;
    if (!on(Math.max(0.5, nom - 2.5))) open[i] = 1;
    else if (!on(nom - 0.08)) {
      let a = Math.max(0.5, nom - 2.5), b = nom - 0.08;
      for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (on(m)) a = m; else b = m; }
      o = a;
    } else if (on(nom + 0.15)) {
      // another carriageway, a flare or a side-road mouth
      let far = nom + 0.15;
      while (far < nom + 3 && on(far + 0.5)) far += 0.5;
      const other = pl.road.owner(f.x + lx * (nom + 0.4), f.z + lz * (nom + 0.4), f.y);
      if (far >= nom + 3 || other >= 0) open[i] = 1;
      else {
        let a = far, b = far + 0.5;
        for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (on(m)) a = m; else b = m; }
        // follow gentle flares; returns that widen fast are left to corner hatching
        o = a;
      }
    }
    v[i] = o;
    if (!open[i] && i % 6 === 3) { cnt++; if (pl.road.median(e.id, side, s)) med++; }
  }
  // close narrow gaps in the kerb and drop abrupt excursions
  for (let i = 1; i < n; i++) {
    const nom = pl.road.halfWidth(e, i * ds);
    if (v[i] - nom > 0.4 && Math.max(Math.abs(v[i] - v[i - 1]), Math.abs(v[i + 1] - v[i])) > 0.7) open[i] = 1;
  }
  const sm = Float64Array.from(v);
  for (let i = 1; i < n; i++) if (!open[i - 1] && !open[i] && !open[i + 1]) sm[i] = Math.min(v[i] + 0.05, (v[i - 1] + 2 * v[i] + v[i + 1]) / 4);
  const spans: Span[] = [];
  for (let i = 0; i <= n; i++) if (open[i]) {
    const a = i * ds - ds / 2 - 0.5, b = i * ds + ds / 2 + 0.5, l = spans[spans.length - 1];
    if (l && a <= l[1] + 2) l[1] = b; else spans.push([a, b]);
  }
  const m = t.at(e.length / 2);
  return (both[slot] = {
    at: (s) => { const u = clamp(s / ds, 0, n - 1e-6), i = Math.floor(u); return sm[i] + (sm[i + 1] - sm[i]) * (u - i); },
    open: spans, median: cnt > 0 && med * 2 > cnt, low: m.y - c.ground(m.x, m.z) < 2, narrow: e.twin >= 0 && e.median < 2.5,
  });
}


const KERB_STYLE: Partial<Record<KerbLine, number>> = { doubleYellow: S.i, yellow: S.g, white: S.m, wideWhite: S.j };
const seenKerb = (g: EdgePlan, side: 1 | -1) => { const q = PAINT_SITES[g.e.geo[0]]; return side > 0 ? q?.left : q?.right; };

/** The line painted along one kerb of an edge, outside zigzags and openings. */
export function kerbLine(g: EdgePlan, side: 1 | -1, K: Kerb, seed = hashStr(g.e.name ?? g.e.geo[0] ?? 'x')): KerbLine {
  const { e } = g, stretch = stretchSide(e);
  if (g.fast || e.grade === 'tunnel' || e.grade === 'trench') return 'wideWhite';
  const seen = seenKerb(g, side);
  if (seen) return seen;
  if (bareKerb(g, side, seed)) return 'none';
  if (stretch === 'east' || stretch === 'west') return side > 0 ? 'doubleYellow' : stretch === 'east' ? 'wideWhite' : 'white';
  const sheltered = e.grade !== 'ground' && !K.low, median = (side === -1 && e.oneway && e.twin >= 0) || K.median;
  if (!(median || sheltered || (e.link && g.rank >= 4))) return 'doubleYellow';
  const white = sheltered ? !(median && e.grade === 'elevated') : median ? g.rank >= 4 && e.fwd.length >= 3 && !K.narrow && e.name !== 'Fullerton Road' : e.fwd.length >= 2;
  return white ? 'white' : 'none';
}

/** Stretches where the bus line of an approach is broken. */
export function busGaps(pl: Plan, g: EdgePlan, a: Approach): Span[] {
  const { e } = g, d = a.dir;
  if (a.bus === 'none') return [];
  if (stretchSide(e)) return [...g.breaks];
  const ah = pl.ahead(g, a), ctl = ah && ah.app.control === 'signal' ? ah : null;
  const end = g.ends[d === 1 ? 1 : 0], start = g.ends[d === 1 ? 0 : 1];
  const from = (k0: number, k1: number) => span(a.up + d * k0, a.up + d * k1);
  const contUp = !PAINT_SITES[e.geo[0]]?.stopZone && pl.busContinues(g, a, false), contDn = pl.busContinues(g, a, true);
  let gaps: Span[] = g.stops.filter((q) => q.dir === d).map((q) => zone(q.s, 14));
  const cEnd = ctl ? ctl.plan.ends[ctl.app.dir === 1 ? 1 : 0] : null;
  if (cEnd?.leftTurn) gaps.push(upstream(a.down, d, -1 - ctl!.dist, 50 - ctl!.dist));
  if (end.through && end.leftTurn) gaps.push(upstream(a.down, d, -1, 20));
  if (start.through && start.branch === d) gaps.push(from(-1, 20));
  if (!contUp && (!start.j || start.carry)) gaps.push(from(-1, 10));
  if (!contDn && (!end.j || end.through || end.carry)) gaps.push(upstream(a.down, d, -1, 10));
  if (g.solidBus.length) gaps = subtract(within([[-50, e.length + 50]], gaps), g.solidBus);
  gaps.push(...g.breaks);
  return gaps;
}

const kZones = (g: EdgePlan) => g.xing.filter((x) => x.kind === 'zebra').map((x) => x.at.s);
/** Quiet unnamed local streets often have no kerb paint. */
const bareKerb = (g: EdgePlan, side: number, seed: number) => g.rank === 1 && (!g.e.name || (!g.e.walkL && !g.e.walkR && hash(seed, side + 5) < 0.5)) && !g.zigs.length;

function paintCrossing(g: EdgePlan, x: Crossing, T: Tools) {
  const { e } = g, lod = T.pt.lod, h = e.width / 2 - 0.2, s = x.at.s, w = Math.max(2.4, x.width) / 2;
  if (x.kind === 'zebra') {
    const pitch = 1.2, k = Math.max(2, Math.floor((2 * h + 0.6) / pitch)), start = -((k - 1) * pitch) / 2;
    for (let i = 0; i < k; i++) { const l = start + i * pitch; T.pt.stroke(S.zebra, [g.t.pt(s - w, l), g.t.pt(s + w, l)]); }
    if (lod === 0) for (const a of g.app) {
      const [l0, l1] = laneSpan(e, a.dir), ls = s - a.dir * (w + 1.2);
      if (ls < 0.5 || ls > e.length - 0.5) continue;
      T.across(S.thin, ls, l0 + 0.2, l1 - 0.2);
      const m = Math.max(2, Math.round((l1 - l0) / 1.5));
      for (let i = 0; i < m; i++) T.decal('white', 'tooth', ls - a.dir * 0.33, l0 + ((i + 0.5) * (l1 - l0)) / m, (-a.dir) as Dir, 0.45, 0.5);
    }
    return;
  }
  if (lod === 2) return;
  T.across(S.a4, s - w, -h, h);
  T.across(S.a4, s + w, -h, h);
}
