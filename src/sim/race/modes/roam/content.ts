// Where roam content comes from: race options, track params, the registry and a generator.
import type { TrackDef, TrackRuntime } from '../../../trackTypes';
import { hashSeed } from '../../rng';
import { MODES_TUNING } from '../tuning';
import { cityNetwork, entrySeed, generateFromWorld } from './citygen';
import { districtSigs, fitEntry, type DistrictFile, type EntrySeed } from './generate';
import { AREA_MARGIN, inArea } from './network';
import measured from './measured.json';
import { planChase, limitFor, planClaim, planShadow, pathLength } from './targets';
import type { CollectibleDef, EntryDef, ErrandDef, ErrandKind, ObjectiveDef, RoamContent, FullContent, Spot } from './types';

const R = MODES_TUNING.roam;

type Provider = RoamContent | ((track: TrackRuntime) => RoamContent | null);
const registry = new Map<string, Provider[]>();

/**
 * Add content for a track id, 'city' (open in-city layouts) or '*' (every layout).
 * Returns a function that removes it.
 */
export function registerRoamContent(scope: string, p: Provider): () => void {
  const list = registry.get(scope) ?? [];
  registry.set(scope, list);
  list.push(p);
  return () => { const i = list.indexOf(p); if (i >= 0) list.splice(i, 1); };
}

function bakedFiles(): DistrictFile[] {
  try {
    const mods = import.meta.glob<{ default: DistrictFile }>('./city/*.json', { eager: true });
    return Object.keys(mods).sort().map((k) => mods[k].default);
  } catch { return []; }
}
/** Baked city content, one file per district under `city/`. */
export const CITY_DISTRICTS: readonly DistrictFile[] = bakedFiles();
/** The baked city set. Districts are used as baked while their roads match, and whenever no roads are loaded. */
export const CITY_CONTENT: RoamContent = {
  districts: Object.fromEntries(CITY_DISTRICTS.map((d) => [d.id, d.name])),
  errands: CITY_DISTRICTS.flatMap((d) => d.errands),
  entries: CITY_DISTRICTS.flatMap((d) => d.entries),
  collectibles: CITY_DISTRICTS.flatMap((d) => d.collectibles),
  rivals: CITY_DISTRICTS.flatMap((d) => d.rivals ?? []),
};

let defs: TrackDef[] | null = null;
/** Courses shipped with the game. */
export function shippedTracks(): TrackDef[] {
  if (!defs) {
    try { defs = Object.values(import.meta.glob<{ default?: TrackDef }>('../../../../tracks/*/track.ts', { eager: true })).flatMap((m) => (m.default?.id ? [m.default] : [])); }
    catch { defs = []; }
  }
  return defs;
}

export const entrySeeds = (): EntrySeed[] => (CITY_CONTENT.entries ?? []).map((e) => ({ trackId: e.trackId, name: e.name, x: e.x, z: e.z, y: e.y, aliases: e.aliases, area: e.district && CITY_CONTENT.districts?.[e.district] }));

let cityCache: { net: object; content: RoamContent; source: 'baked' | 'generated'; own: Set<object> } | null = null;

/** City content for the loaded roads: the baked set when it still fits, else a freshly generated one. */
export function cityContent(): { content: RoamContent; source: 'baked' | 'generated' | 'fallback' } {
  let c: ReturnType<typeof cityNetwork> = null;
  try { c = cityNetwork(); } catch (err) { console.error('[modes] could not read the road network', err); c = null; }
  if (!c) return { content: CITY_CONTENT, source: 'fallback' };
  if (cityCache?.net === c.net) return cityCache;
  let content: RoamContent = CITY_CONTENT, source: 'baked' | 'generated' = 'baked';
  try {
    const sigs = districtSigs(c.net), ids = Object.keys(sigs);
    if (ids.length !== CITY_DISTRICTS.length || CITY_DISTRICTS.some((d) => sigs[d.id] !== d.network)) {
      const g = generateFromWorld({ entries: entrySeeds(), keep: CITY_DISTRICTS });
      if (g && g.content.errands.length) {
        const old = new Map((CITY_CONTENT.errands ?? []).map((e) => [e.id, e]));
        g.content.errands = g.content.errands.map((e) => { const b = old.get(e.id); return b && e.estimated && layoutSig(b) === layoutSig(e) ? b : e; });
        content = g.content; source = 'generated';
      }
    }
    const entries = [...(content.entries ?? [])];
    for (const d of shippedTracks()) {
      if (entries.some((e) => e.trackId === d.id || e.aliases?.includes(d.id))) continue;
      const seed = entrySeed(d), e = seed && fitEntry(c.net, seed, [...entries, ...(content.errands ?? []).map((x) => x.start)]);
      if (e) entries.push(e);
    }
    content = { ...content, entries };
  } catch (err) { console.error('[modes] city content generation failed; using the baked set', err); content = CITY_CONTENT; source = 'baked'; }
  const own = new Set<object>([...(content.errands ?? []), ...(content.collectibles ?? []), ...(content.entries ?? []), ...(content.rivals ?? [])]);
  cityCache = { net: c.net, content, source, own };
  return cityCache;
}
const FIXED = new Set<object>([...(CITY_CONTENT.errands ?? []), ...(CITY_CONTENT.collectibles ?? []), ...(CITY_CONTENT.entries ?? []), ...(CITY_CONTENT.rivals ?? [])]);
/** Whether an item came from the built-in or generated city set. */
export const isCityItem = (x: object) => FIXED.has(x) || !!cityCache?.own.has(x);

type Plan = [ErrandKind, string, string, number, number, number];
// kind, name, description, start fraction, length m, difficulty
const PLANS: Record<string, Plan[]> = {
  test_loop: [
    ['reach', 'Kampong Kopi Run', 'Get the kopi across before it cools.', 0.03, 580, 1],
    ['gates', 'Hoarding Gates', 'Slip through every gate in order.', 0.3, 600, 2],
    ['collect', 'Lost Parcels', 'Gather most of the dropped parcels.', 0.62, 760, 1],
    ['chase', 'Runaway Courier', 'Keep tagging the courier before they finish the loop.', 0.1, 1400, 1],
    ['stunts', 'Drift Circle', 'Rack up drift points anywhere on the loop.', 0.15, 0, 2],
  ],
  test_sprint: [
    ['collect', 'Flotsam Hunt', 'Pick up parcels along the water.', 0.36, 760, 2],
    ['gates', 'One-Way Gates', 'Hit each gate to buy more time.', 0.05, 600, 1],
    ['chase', 'Last Crossing', 'Keep tagging the courier before the far end.', 0.3, 1400, 3],
  ],
  test_streets: [
    ['stunts', 'Backstreet Drifter', 'Link drifts through the city corners.', 0.1, 0, 2],
    ['reach', 'Tiffin Express', 'Deliver without crashing.', 0.2, 580, 2],
    ['gates', 'Street Corner Gates', 'Follow the gates around the block.', 0.6, 580, 3],
  ],
};
const GENERIC: Plan[] = [
  ['reach', 'Quick Delivery', 'Reach the drop-off in time.', 0.05, 580, 1],
  ['gates', 'Gate Run', 'Pass the gates in order.', 0.35, 620, 1],
  ['collect', 'Parcel Sweep', 'Collect the scattered parcels.', 0.65, 760, 1],
  ['chase', 'Courier on the Loose', 'Keep tagging the courier ahead.', 0.2, 1500, 2],
  ['shadow', 'Draft and Dash', 'Stay close to the rider, then beat them to the line.', 0.5, 700, 2],
  ['claim', 'Chope the Grid', 'Hold the spots along the course before your rival reserves them.', 0.8, 480, 1],
];

function spot(t: TrackRuntime, s: number, lat = 0): Spot {
  const q = t.sampleAt(s), p = t.pointAt(s, lat * q.halfWidth);
  return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) };
}

const STEP = 5;
/** Estimated clean-run seconds between points of the main route, and how awkward each stretch is. */
function profile(t: TrackRuntime) {
  const n = Math.max(2, Math.ceil(t.length / STEP)), d = t.length / n;
  const v = new Float64Array(n + 1), time = new Float64Array(n + 1), hard = new Float64Array(n + 1);
  // Racing lines above normal pace mark boosted stretches.
  const boost = new Float64Array(n + 1).fill(1);
  for (const q of t.racingLines?.find((l) => !l.shortcut)?.points ?? []) {
    if (!q.speed || q.s === undefined || q.speed <= 28.5) continue;
    const i = Math.round(q.s / d);
    for (let j = Math.max(0, i - 4); j <= Math.min(n, i + 4); j++) boost[j] = Math.max(boost[j], q.speed / 28);
  }
  for (const b of t.def.boostPads ?? []) {
    const { sStart, route } = b.shape;
    if (sStart === undefined || (route && route !== 'main')) continue;
    const i = Math.round(sStart / d), hold = Math.round(((b.duration ?? 1) * R.pace) / d);
    for (let j = i; j <= Math.min(n, i + hold); j++) boost[j] = Math.max(boost[j], 1.25);
  }
  // Speed carries on past the end of a boost.
  for (let i = 1; i <= n; i++) boost[i] = Math.max(boost[i], boost[i - 1] - R.boostFade * d);
  for (let i = 0; i <= n; i++) {
    const q = t.sampleAt(i * d), c = Math.abs(q.curvature || 0);
    v[i] = Math.max(R.paceMin, Math.min(R.pace * boost[i], (Math.sqrt(R.paceGrip / Math.max(c, 1e-4))) * boost[i]));
    const odd = !!q.traversal && q.traversal !== 'road' && q.traversal !== 'water';
    if (i < n) hard[i + 1] = hard[i] + (odd ? 1 : 0) + Math.max(0, c / R.hardCurv - 0.7) / 0.6;
  }
  for (let k = 0; k < (t.loop ? 2 : 1); k++) {
    for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * (boost[i] > 1 ? 20 : 8) * d));
    for (let i = n - 1; i >= 0; i--) if (boost[i] <= 1) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 10 * d));
    if (t.loop) v[0] = v[n] = Math.min(v[0], v[n]);
  }
  for (let i = 0; i < n; i++) time[i + 1] = time[i] + (2 * d) / (v[i] + v[i + 1]);
  const at = (a: Float64Array, s: number) => {
    const laps = t.loop ? Math.floor(s / t.length) : 0, f = Math.max(0, Math.min(n, (s - laps * t.length) / d)), i = Math.min(n - 1, Math.floor(f));
    return laps * a[n] + a[i] + (a[i + 1] - a[i]) * (f - i);
  };
  const dur = (a: number, b: number) => at(time, b) - at(time, a);
  const mode = (s: number) => { const q = t.sampleAt(s); return q.surface === 'water' ? 'water' : (q.traversal ?? 'road'); };
  return { mode, time: dur, stretch: (a: number, len: number) => { let l = len; for (let k = 0; k < 3; k++) { const want = len / R.pace; l = Math.max(len * 0.8, Math.min(len * 2.2, (l * want) / Math.max(1, dur(a, a + l)))); } return l; }, hard: (a: number, b: number) => at(hard, b) - at(hard, a) };
}

/** Clean-run seconds measured off line for generated errands, valid while the layout is unchanged. */
export interface Measured { sig: string; par: number; grip?: number; gold?: number; time?: number; target?: number; rival?: { speed: number; hold: number }; chase?: { lead: number; catches: number; burst: number; share: number; speed: number; profile: number[]; gold: number; time: number } }
export const MEASURED = measured as Record<string, Measured>;
const shape = (o: ObjectiveDef): unknown => (o.type === 'chase' ? o.path : o.type === 'claim' && o.driver ? [o.zones, o.hold, o.count, o.driver.from] : o.type === 'stunts' && o.line ? [o.line, o.kinds] : o);
export const layoutSig = (e: Pick<ErrandDef, 'start' | 'objective'>) => hashSeed(JSON.stringify([e.start, shape(e.objective)])).toString(36);

export { AREA_MARGIN, inArea };

function spotsOf(o: ObjectiveDef): Spot[] {
  switch (o.type) {
    case 'reach': return [o.goal];
    case 'gates': return o.gates;
    case 'collect': return o.points;
    case 'chase': case 'shadow': return o.path;
    case 'claim': return o.zones;
    case 'stunts': return o.area ? [o.area] : [];
    default: { const x: never = o; return x; }
  }
}

/** Ids of city content with any point outside the play area. */
export function contentOutside(c: RoamContent, margin = AREA_MARGIN): string[] {
  const out = (pts: (Spot | undefined)[]) => pts.some((p) => p && !inArea(p, margin));
  return [
    ...(c.errands ?? []).filter((e) => out([e.start, ...spotsOf(e.objective)])).map((e) => e.id),
    ...(c.collectibles ?? []).filter((p) => out([p])).map((p) => p.id),
    ...(c.entries ?? []).filter((e) => out([e, e.exit])).map((e) => e.trackId),
    ...(c.rivals ?? []).filter((e) => out([...e.patrol, e.duel.start, ...spotsOf(e.duel.objective)])).map((e) => e.id),
  ];
}

function applyMeasured(e: ErrandDef, known: Record<string, Measured>): ErrandDef {
  const m = known[e.id];
  if (!m || m.sig !== layoutSig(e)) return { ...e, estimated: true };
  let o = e.objective;
  if (o.type === 'stunts') return { ...e, objective: { ...o, target: m.target ?? o.target }, time: m.time ?? e.time, ...(m.gold ? { gold: m.gold } : {}) };
  if (o.type === 'claim' && o.driver && m.rival) o = { ...o, driver: { ...o.driver, ...m.rival } };
  const grip = m.grip && m.grip > m.par ? m.grip : undefined;
  return { ...e, objective: o, par: m.par, ...(grip ? { grip } : {}), gold: m.gold ?? e.gold, time: m.time ?? limitFor(m.par, e.difficulty, grip) };
}

/** Errands built on a course's rails, glides and water. */
function traversalErrands(t: TrackRuntime, P: ReturnType<typeof profile>, road: (a: number, b: number) => boolean, lo: number, hi: number): ErrandDef[] {
  const out: ErrandDef[] = [], d = t.def, main = d.main?.id ?? 'main';
  const onMain = (r?: string) => !r || r === main;
  const startAt = (s: number, lat = 0) => ({ ...spot(t, s, lat), heading: +t.sampleAt(s).heading.toFixed(3) });
  const fits = (a: number, b: number) => t.loop || (a >= Math.min(lo, 20) && b <= hi);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const timed = (a: number, b: number, diff: number) => { const par = r1(P.time(a, b) + R.launch); return { par, time: Math.max(20, limitFor(par, diff)) }; };

  // Longest rail on the main route with road before it.
  let rail: { a: number; b: number; len: number; pts: Spot[] } | null = null;
  for (const r of d.rails ?? []) {
    if (!onMain(r.route) || r.points.length < 2) continue;
    const len = pathLength(r.points);
    if (len < 50 || (rail && len <= rail.len)) continue;
    const a = t.project(r.points[0]).s;
    if (fits(a - 90, a + len) && road(a - 90, a - 5)) rail = { a, b: a + len, len, pts: r.points };
  }
  if (rail) {
    const m = t.project({ x: rail.pts[0].x, y: rail.pts[0].y!, z: rail.pts[0].z }), lat = m.lateral / Math.max(1, m.halfWidth);
    const line: Spot[] = [spot(t, rail.a - 60, lat), spot(t, rail.a - 25, lat), ...rail.pts.filter((_, i) => i % 4 === 0 || i === rail!.pts.length - 1).map((p) => ({ x: p.x, y: p.y, z: p.z }))];
    const full = (rail.len / 30) * R.score.rail;
    out.push({ id: `${d.id}_rail`, name: 'Rail Thread', description: 'Follow the guide gates onto the start of the rail and grind along it. Tricks add points.', district: d.id, difficulty: 2, theme: 'rail', start: startAt(rail.a - 90, lat * 0.5), time: Math.max(20, Math.ceil(P.time(rail.a - 90, rail.b) + 12)), objective: { type: 'stunts', target: Math.round((full * 0.6) / 10) * 10, kinds: ['rail', 'trick'], line } });
  }

  // Longest glide.
  const glide = (d.glideZones ?? []).filter((g) => onMain(g.shape.route) && g.shape.sStart !== undefined && g.shape.sEnd !== undefined && g.shape.sEnd - g.shape.sStart >= 70).sort((a, b) => (b.shape.sEnd! - b.shape.sStart!) - (a.shape.sEnd! - a.shape.sStart!))[0];
  if (glide) {
    const a = glide.shape.sStart!, b = glide.shape.sEnd!, f = (glide as { flight?: { y0: number; slope: number; above: number; below: number; halfWidth: number } }).flight;
    let s0 = a - Math.max(120, 520 - (b - a));
    while (s0 < a - 120 && !(fits(s0, b) && road(s0, a - 20))) s0 += 20;
    while (s0 < a - 60 && !road(s0, s0 + 20)) s0 += 10;
    if (fits(s0, b) && road(s0, s0 + 20)) {
      const n = Math.max(3, Math.min(10, Math.round((b - a) / 60)));
      const points = Array.from({ length: n }, (_, i) => {
        const s = a + 25 + ((b - a - 40) * i) / (n - 1), p = spot(t, s);
        return { ...p, y: f ? +(f.y0 + f.slope * (s - a)).toFixed(2) : p.y, radius: 12, height: Math.max(10, f ? Math.max(f.above, f.below) : 12) };
      });
      out.push({ id: `${d.id}_glide`, name: 'Skyline Rings', description: 'Launch into a glide and fly through the markers.', district: d.id, difficulty: 2, theme: 'glide', start: startAt(s0), ...timed(s0, b, 2), objective: { type: 'collect', points, count: Math.ceil(n * 0.6) } });
    }
  }

  // Longest stretch of water.
  let wa = 0, wl = 0;
  for (let s = 0, run = -1; s <= t.length + 10; s += 10) {
    const wet = s <= t.length && P.mode(s) === 'water';
    if (wet && run < 0) run = s;
    if (!wet && run >= 0) { if (s - run > wl) { wl = s - run; wa = run; } run = -1; }
  }
  if (wl >= 180) {
    // Short stretches start on the road before them.
    let s0 = wa + 15;
    while (wl < 450 && s0 > wa - (480 - wl) && fits(s0 - 20, wa) && road(s0 - 20, wa - 10)) s0 -= 20;
    const from = Math.max(40, wa + 20 - s0), len = Math.min(wa + wl - 25 - s0, 650), n = Math.max(3, Math.round((len - from) / 45));
    if (fits(s0, s0 + len)) {
      const points = Array.from({ length: n }, (_, i) => ({ ...spot(t, s0 + from + ((len - from) * i) / (n - 1), i % 2 ? 0.3 : -0.3), radius: 5 }));
      const count = Math.ceil(n * 0.75);
      out.push({ id: `${d.id}_water`, name: 'Wake Run', description: 'Skim across the water and scoop up the floating markers.', district: d.id, difficulty: 2, theme: 'water', start: startAt(s0), ...timed(s0, s0 + from + ((len - from) * (count - 1)) / (n - 1), 2), objective: { type: 'collect', points, count } });
    }
  }
  return out;
}

/** Ids of generated errands on a course that still rely on estimated targets. */
export const missingTargets = (t: TrackRuntime): string[] => (t.length > 300 && t.def.layout !== 'open' ? contentFor(t).errands.filter((e) => e.estimated).map((e) => e.id) : []);

/** Lay errands along a track's main route. */
export function contentAlong(t: TrackRuntime, plan: Plan[] = PLANS[t.def.id] ?? GENERIC, known: Record<string, Measured> = MEASURED): RoamContent {
  const L = t.length, lo = t.loop ? 0 : Math.min(70, L * 0.05), hi = t.loop ? Infinity : L - 10, span = t.loop ? L : hi - lo;
  const dist = t.def.id, P = profile(t), used: number[] = [];
  const road = (a: number, b: number) => { for (let s = a; s <= b; s += 10) { if (!t.loop && (s < 0 || s > L)) return false; if (P.mode(s) !== 'road') return false; } return true; };
  const dry = plan === GENERIC && !!t.def.params?.spec;
  const grounded = (a: number, b: number) => { for (let s = a; s <= b; s += 10) { const m = P.mode(s); if (m === 'scripted' || m === 'glide' || (dry && m === 'water')) return false; } return true; };
  // Boost pads, hazards, ramps and rails get in the way of stopping in a zone.
  let busy: [number, number, number][] | null = null;
  const clutter = (a: number, b: number) => {
    if (!busy) {
      const main = (r?: string) => !r || r === (t.def.main?.id ?? 'main'), out: [number, number, number][] = (busy = []);
      const add = (zs: { shape: { route?: string; sStart?: number; sEnd?: number } }[] | undefined, w: number) => { for (const z of zs ?? []) if (main(z.shape.route) && z.shape.sStart !== undefined) out.push([z.shape.sStart, z.shape.sEnd ?? z.shape.sStart, w]); };
      add(t.def.boostPads, 4);
      for (const c of t.def.shortcuts ?? []) out.push([c.sStart, c.sEnd, 6]); add(t.def.hazards, 4); add(t.def.ramps, 4);
      for (const r of t.def.rails ?? []) if (main(r.route) && r.points.length > 1) { const s = t.project(r.points[0]).s; out.push([s, s + pathLength(r.points), 5]); }
    }
    let c = 0;
    for (const [x, y, w] of busy) for (const o of t.loop ? [0, L, -L] : [0]) if (y + o > a && x + o < b) c += w;
    return c;
  };
  const errands: ErrandDef[] = plan.flatMap(([kind, name, description, f, len, difficulty], n): ErrandDef | ErrandDef[] => {
    let length = Math.min(len, span * 0.9);
    const clampS = (s: number) => (t.loop ? ((s % L) + L) % L : Math.max(lo, Math.min(s, hi - length)));
    const reach = kind === 'stunts' ? 60 : Math.min(length, 700);
    // Move off the hardest corners and away from other starts.
    let s0 = clampS(lo + f * span), best = Infinity;
    const home = s0;
    for (let k = 0; k <= 16; k++) {
      const shift = Math.ceil(k / 2) * 25 * (k % 2 ? 1 : -1), s = clampS(home + shift);
      const cost = P.hard(s, s + reach) * 2 + P.hard(s - 15, s + 50) * 4 + Math.abs(shift) / 50 + (used.some((u) => Math.abs(t.deltaS(u, s)) < 30) ? 100 : 0) + (s - 15 < 0 && !t.loop ? 100 : 0);
      if (cost < best) { best = cost; s0 = s; }
      if (best === 0) break;
    }
    if (kind !== 'claim' && kind !== 'shadow' && kind !== 'stunts' && !grounded(s0, s0 + Math.min(P.stretch(s0, length), span * 0.9, hi - s0))) {
      // Keep ordinary errands off scripted carries and glides.
      for (let k = 1; k * 50 < span; k++) {
        const s = clampS(home + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 50), l = Math.min(P.stretch(s, length), span * 0.9, hi - s);
        if (l > 300 && grounded(s - 10, s + l + 10) && !used.some((u) => Math.abs(t.deltaS(u, s)) < 30)) { s0 = s; break; }
      }
    }
    if (kind === 'claim' || kind === 'shadow') {
      // These need plain road from start to end.
      let need = 0, found = false, least = Infinity;
      for (const want of kind === 'claim' ? [len] : [Math.min(len, span * 0.6), 560]) {
        if (found) break;
        need = want;
        for (let k = 0; k * 40 < span; k++) {
          const s = clampS(home + k * 40);
          if (s + need + 50 <= hi && road(s - 10, s + need + 50) && !used.some((u) => Math.abs(t.deltaS(u, s)) < 30)) {
            const c = kind === 'claim' ? P.time(s, s + need) + k * 0.05 : 0;
            if (c < least) { least = c; s0 = s; found = true; }
            if (kind !== 'claim') break;
          }
        }
      }
      if (found && kind === 'claim' && R.clearClaims.includes(dist)) {
        least = Infinity;
        for (let k = 0; k * 40 < span; k++) {
          const s = clampS(home + k * 40);
          if (s + need + 50 <= hi && road(s - 10, s + need + 50) && !used.some((u) => Math.abs(t.deltaS(u, s)) < 30)) {
            const c = P.time(s, s + need) + k * 0.05 + clutter(s, s + need);
            if (c < least) { least = c; s0 = s; }
          }
        }
      }
      if (!found) return [];
      length = need;
    }
    used.push(s0);
    if (len && kind !== 'claim' && kind !== 'shadow') length = Math.min(P.stretch(s0, len), span * 0.9, hi - s0);
    const along = (step: number, from = step, zig = 0) => { const k = Math.max(1, Math.round((length - from) / step)); return Array.from({ length: k + 1 }, (_, i) => spot(t, s0 + from + ((length - from) * i) / k, zig * (i % 2 ? 1 : -1))); };
    let par = P.time(s0, s0 + length) + R.launch;
    let o: ObjectiveDef;
    switch (kind) {
      case 'reach': o = { type: 'reach', goal: spot(t, s0 + length), knockPenalty: 2 }; break;
      case 'collect': { const pts = along(45, 60, 0.35); o = { type: 'collect', points: pts, count: Math.ceil(pts.length * 0.8) }; par = P.time(s0, s0 + 60 + ((length - 60) * (o.count! - 1)) / (pts.length - 1)) + R.launch; break; }
      case 'gates': o = { type: 'gates', gates: along(80, 70, 0.2) }; break;
      case 'chase': o = { type: 'chase', path: along(15, 0) }; break;
      case 'stunts': o = { type: 'stunts', target: 2800 }; break;
      case 'shadow': o = { type: 'shadow', path: along(15, 0), hold: 8 }; break;
      case 'claim': {
        const easy = R.clearClaims.includes(dist);
        const zones = along(length / R.claimZones, length / R.claimZones, easy ? 0 : 0.25).slice(0, R.claimZones).map((z) => ({ ...z, radius: easy ? 20 : 13 }));
        o = { type: 'claim', zones, hold: R.claimHold };
        break;
      }
      default: { const x: never = kind; throw new Error(`unknown errand ${x}`); }
    }
    const base = { id: `${dist}_${n}_${kind}`, name, description, district: dist, difficulty, start: { ...spot(t, s0), heading: +t.sampleAt(s0).heading.toFixed(3) }, objective: o, revealed: n === 0 };
    if (o.type === 'shadow' || o.type === 'claim') {
      let plan2: Pick<ErrandDef, 'objective' | 'par' | 'gold' | 'time'>;
      if (o.type === 'shadow') plan2 = planShadow(o.path, length / Math.max(1, P.time(s0, s0 + length)), difficulty);
      else {
        // The rival works back from the far end, so the two meet in the middle.
        const gap = length / R.claimZones, lead = length + 40, at = (i: number) => (i < 0 ? lead : gap * (i + 1));
        const legs: Record<string, Spot[]> = {};
        for (let i = -1; i < o.zones.length; i++) for (let j = 0; j < (i < 0 ? o.zones.length : i); j++) {
          const k = Math.ceil((at(i) - at(j)) / 25);
          legs[`${i < 0 ? 's' : i}>${j}`] = Array.from({ length: k - 1 }, (_, q) => spot(t, s0 + at(i) + ((at(j) - at(i)) * (q + 1)) / k));
        }
        const c = planClaim(base.start, o.zones, { from: spot(t, s0 + lead), legs, backward: true }, difficulty, (a, b) => at(b) - (a < 0 ? 0 : at(a)));
        c.objective.driver!.hold = 8;
        // Wide zones with a short hold can be claimed while rolling through, even off a boost.
        if (R.clearClaims.includes(dist)) c.objective.hold = 0.8;
        plan2 = c;
      }
      return applyMeasured({ ...base, ...plan2 }, known);
    }
    if (kind === 'stunts') return { ...base, time: 40 };
    const m = known[base.id]?.sig === layoutSig(base) ? known[base.id] : undefined;
    if (o.type === 'chase') {
      if (m?.chase) { const { gold, time, ...c } = m.chase; return { ...base, objective: { type: 'chase', path: o.path, ...c }, par: m.par, gold, time }; }
      // Without a measurement, replay the estimate from a standing start.
      const trace = [0];
      for (let d = 0, v = 0; d < length;) { v = Math.min((10 / Math.max(0.05, P.time(s0 + d, s0 + d + 10))), v + 5); d += v * 0.5; trace.push(d); }
      return { ...base, ...planChase(o.path, trace, 0.5, difficulty), estimated: true };
    }
    if (m) par = m.par;
    par = Math.round(par * 10) / 10;
    const grip = m?.grip && m.grip > par ? m.grip : undefined;
    return { ...base, time: limitFor(par, difficulty, grip), par, ...(grip ? { grip } : {}), ...(m ? {} : { estimated: true }) };
  });
  if (plan === GENERIC) errands.push(...traversalErrands(t, P, road, lo, hi).map((e) => applyMeasured(e, known)));
  const collectibles: CollectibleDef[] = [0.22, 0.48, 0.83].map((f, i) => ({ id: `${dist}_pc${i}`, name: `Postcard ${i + 1}`, district: dist, ...spot(t, lo + f * Math.min(L, hi - lo), i % 2 ? 0.75 : -0.75) }));
  const entry: EntryDef = { trackId: t.def.id, name: t.def.name, district: dist, ...spot(t, lo + 15), exit: { ...spot(t, lo + 45), heading: t.sampleAt(lo + 45).heading } };
  return { errands, collectibles, entries: [entry], districts: { [dist]: t.def.name } };
}

export function mergeContent(...parts: (RoamContent | null | undefined)[]): FullContent {
  const out: FullContent = { errands: [], collectibles: [], entries: [], districts: {} };
  for (const p of parts) {
    if (!p || typeof p !== 'object') continue;
    if (Array.isArray(p.errands)) out.errands.push(...p.errands);
    if (Array.isArray(p.collectibles)) out.collectibles.push(...p.collectibles);
    if (Array.isArray(p.entries)) out.entries.push(...p.entries);
    if (Array.isArray(p.rivals)) (out.rivals ??= []).push(...p.rivals);
    if (p.districts) for (const [k, v] of Object.entries(p.districts)) if (typeof v === 'string') out.districts[k] = v;
  }
  const uniq = <X>(xs: X[], id: (x: X) => string) => [...new Map(xs.filter((x) => x && typeof x === 'object').map((x) => [id(x), x])).values()];
  out.errands = uniq(out.errands, (x) => x.id);
  out.collectibles = uniq(out.collectibles, (x) => x.id);
  out.entries = uniq(out.entries, (x) => x.trackId);
  if (out.rivals) out.rivals = uniq(out.rivals, (x) => x.id);
  return out;
}

const call = (scope: string, t: TrackRuntime) => (registry.get(scope) ?? []).map((p) => (typeof p === 'function' ? p(t) : p));

/** The city-wide set belongs to open layouts; a walled course gets its own. */
export const inOpenCity = (def: TrackDef) => !!def.inCity && def.layout === 'open';

/** Assemble content for a layout. Later sources override earlier ids. */
export function contentFor(t: TrackRuntime, extra?: RoamContent): FullContent {
  const prm = t.def.params ?? {};
  const own: RoamContent = { ...prm.roam, errands: prm.errands ?? prm.roam?.errands };
  const authored = mergeContent(inOpenCity(t.def) ? cityContent().content : null, ...(inOpenCity(t.def) ? call('city', t) : []), ...call('*', t), ...call(t.def.id, t), own, extra);
  const empty = !authored.errands.length && !authored.collectibles.length && !authored.entries.length;
  const auto = prm.generateErrands ?? (empty && t.def.layout !== 'open' && t.length > 300);
  return auto ? mergeContent(contentAlong(t), authored) : authored;
}
