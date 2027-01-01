import { greybox } from '../../fallback/greybox';
import type { ResolvedRaceConfig, StepHooks } from '../../sim';
import type { TrackDef, TrackRuntime } from '../../trackTypes';
import { world } from '../../world';
import { liveBounds } from '../edge/shape';
import { attach } from '../race';
import { attachClockRun, type ClockRun } from './clockrun/mode';
import { contentFor, inOpenCity, isCityItem } from './roam/content';
import { cityNetwork } from './roam/citygen';
import { duelFrom, welcomeErrand } from './roam/generate';
import { cityGround, settleContent, type Settled } from './roam/placement';
import { FreeRoam, validErrand } from './roam/runtime';
import type { FullContent, Spot } from './roam/types';
import { getModeStore, memoryStore, type ModeStore } from './storage';


const clock = (sim: { services: Record<string, any> }): ClockRun | undefined => sim.services.clockRun;
const roam = (sim: { services: Record<string, any> }): FreeRoam | undefined => (sim.services.freeroam instanceof FreeRoam ? sim.services.freeroam : undefined);

let known: ReadonlySet<string> | null | undefined;
/** Tracks the app can launch; entries to any other are hidden. Null keeps all. By default only built-in city
 * entries are checked, against the shipped tracks. */
export const setRoamTracks = (ids?: Iterable<string> | null) => void (known = ids ? new Set(ids) : ids);

let shipped: ReadonlySet<string> | null | undefined;
function roamTracks(): ReadonlySet<string> | null {
  if (known !== undefined) return known;
  if (shipped === undefined) {
    try {
      const mods = import.meta.glob<{ default?: TrackDef }>('../../../tracks/*/track.ts', { eager: true });
      shipped = new Set([greybox.id, ...Object.values(mods).flatMap((m) => (m.default?.id ? [m.default.id] : []))]);
    } catch {
      shipped = null; // plain Node without glob support
    }
  }
  return shipped;
}

let modesOn = true;
/** App-wide switch, used to stay out of benchmark runs. */
export const setModesEnabled = (on: boolean) => void (modesOn = on);

const ASKED = ['echo', 'record', 'roam', 'errand'];
/** Only sessions with a player seat; all-AI batches and replays stay untouched unless asked. */
function wanted(c: ResolvedRaceConfig): boolean {
  const o = c.options;
  if (o.gameplay === false || o.modes === false) return false;
  if (o.modes === true || ASKED.some((k) => o[k] !== undefined)) return true;
  if (!modesOn) return false;
  return c.racers?.length ? c.racers.some((r, i) => (r.kind ?? (i === 0 ? 'player' : 'ai')) === 'player') : (c.kartCount ?? 1) > 0;
}

export const clockRunHook: StepHooks = {
  id: 'clockRun', order: 30,
  enabled: (c, t) => (c.mode === 'timetrial' || c.mode === 'clock_run') && t.def.layout !== 'open' && wanted(c),
  init: (sim) => { attach(sim); attachClockRun(sim); },
  lateStep: (sim) => clock(sim)?.step(),
  onRestore: (sim) => { attach(sim); attachClockRun(sim); },
};

/** Fit built-in city content to the loaded roads and colliders. `all` includes custom content; `false` skips it. */
function fit(sim: Parameters<typeof attach>[0], c: FullContent, mode: unknown): Settled | null {
  const roads = world.services.get('roads');
  if (mode === false || !inOpenCity(sim.track.def) || typeof roads?.surfaceAt !== 'function') return null;
  const ok = (x: any) => (mode === 'all' ? (x.objective ? validErrand(x) : Number.isFinite(x.x) && Number.isFinite(x.z) && (x.exit === undefined || Number.isFinite(x.exit?.x))) : isCityItem(x));
  try { return settleContent(cityGround(roads, sim.track), c, ok); } catch { return null; }
}

/** Waypoints for a claim rival: along the course, or through the streets either way. */
function routeBetween(t: TrackRuntime, a: Spot, b: Spot): Spot[] | null {
  if (inOpenCity(t.def)) {
    const N = cityNetwork()?.net, i = N?.near(a.x, a.z, 40, { y: a.y }), j = N?.near(b.x, b.z, 40, { y: b.y });
    return N && i && j ? (N.roamLine(N.roam(i.w, i.s, 1200), j.w, j.s)?.thin(2, 60).slice(1, -1) ?? null) : null;
  }
  if (t.def.layout === 'open' || !(t.length > 0)) return null;
  const s0 = t.project({ x: a.x, y: a.y ?? 0, z: a.z }).s, d = t.deltaS(s0, t.project({ x: b.x, y: b.y ?? 0, z: b.z }).s), n = Math.ceil(Math.abs(d) / 20);
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ ...t.pointAt(s0 + (d * (i + 1)) / n) }));
}

function attachRoam(sim: Parameters<typeof attach>[0], store?: ModeStore) {
  const k = sim.karts[0];
  if (!k || (sim.services.freeroam && !roam(sim))) return; // another owner has the service
  const o = sim.config.options, def = sim.track.def;
  // Autoplay runs never write to the player's save.
  const keep = store ?? o.roamStore ?? (o.autoplay || k.kind !== 'player' ? memoryStore() : getModeStore());
  const have = roamTracks(), raw = contentFor(sim.track, o.roam);
  const own = new Set(known === undefined ? raw.entries.filter((e) => !isCityItem(e)).map((e) => e.trackId) : []);
  if (inOpenCity(def) && o.roamRepair !== false && def.spawn?.[0]) {
    try {
      const N = cityNetwork()?.net, sp = def.spawn[0], e = N && welcomeErrand(N, { ...sp.pos, heading: sp.heading }, raw);
      if (e) raw.errands.push(e);
    } catch (err) { console.error('[modes] could not add an errand near the spawn', err); }
  }
  const settled = fit(sim, raw, o.roamRepair), content = settled?.content ?? raw;
  const r = new FreeRoam(sim, content, {
    world: inOpenCity(def) ? 'city' : def.id, store: keep, bounds: o.edge === false ? null : liveBounds(sim.track, o), roads: def.inCity ? world.services.get('roads') : null,
    // The kart drives at one speed in every class here; a host that scales it passes the scale.
    scale: typeof o.errandScale === 'number' ? o.errandScale : 1, hasTrack: have ? (id) => have.has(id) || own.has(id) : undefined,
    route: (a, b) => routeBetween(sim.track, a, b),
    duel: inOpenCity(def) ? (base, at) => { const N = cityNetwork()?.net; return N ? duelFrom(N, base, at) : null; } : undefined,
    countdown: o.errandCountdown, autoStart: !!o.autoStart, ground: def.inCity ? (x, z) => world.groundHeight(x, z) : undefined,
  });
  if (settled) r.placement = { repaired: settled.repaired, dropped: settled.dropped };
  r.unmeasured = r.errands.filter((e) => e.estimated).map((e) => e.id);
  sim.services.freeroam = r;
  if (o.fromTrack) r.arriveFrom(o.fromTrack);
  if (o.waypoint) r.setWaypoint(o.waypoint);
  if (typeof o.errand === 'string') r.start(o.errand);
}

export const freeRoamHook: StepHooks = {
  id: 'freeRoam', order: 40,
  enabled: (c) => (c.mode === 'freeroam' || c.mode === 'lepak_cruise') && wanted(c),
  init: (sim) => attachRoam(sim),
  preStep: (sim) => roam(sim)?.pre(),
  postStep: (sim, dt) => roam(sim)?.step(dt),
  onEvent: (sim, e) => roam(sim)?.event(e),
  onRestore: (sim) => attachRoam(sim, roam(sim)?.store),
};
