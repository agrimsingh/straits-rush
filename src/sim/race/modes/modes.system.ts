// App-side bridge: persistent storage, paced echo building and the UI services.
import type { GameOptions, GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { createTrackRuntime } from '../../registry';
import { setPacerBuild, setPacerRuntime, type ClockRun } from './clockrun/mode';
import { ClockRecords } from './clockrun/records';
import { setModesEnabled, setRoamTracks } from './hooks';
import { clearZones, type ClearZone } from './roam/clearance';
import type { EntryDef } from './roam/types';
import { FreeRoam, type RoamMarker, type RoamObjective } from './roam/runtime';
import { indexedStore, setModeClock, setModeStore } from './storage';
import { MODES_TUNING } from './tuning';

interface UiLike {
  objective?(o: RoamObjective | null): void;
  toast?(t: { text: string; sub?: string; tone?: string }): void;
  waypoint?: { x: number; z: number; label?: string } | null;
  launchFromRoam?(p: Launch): Promise<void>;
  setWaypoint?(w: { x: number; z: number; label?: string } | null): void;
}

interface Launch { trackId: string; mode: string }

const PROMPT = 'modes:errand';

export default (): GameSystem => {
  let clock: ClockRun | undefined, roam: FreeRoam | undefined, ui: UiLike | undefined;
  let shown: string | null = null, wait = 0, syncing = false, offered = false;
  let records: ClockRecords | undefined;
  let svc: ReturnType<typeof service> | undefined;
  let ret: { track: string; opts: GameOptions } | null = null;
  let held: (() => void)[] = [];
  const release = () => { for (const f of held) f(); held = []; };

  const clearPrompt = () => { if (shown) prompt(null); };
  let bus: { emit(t: string, p: unknown): void; on(t: string, f: (p: any) => void): () => void };
  const prompt = (p: { label: string; detail?: string; onTrigger: () => void } | null) => { bus.emit('ui:prompt', { id: PROMPT, prompt: p && { id: PROMPT, action: 'interact', ...p } }); };
  const toast = (text: string, sub?: string, tone = 'info') => ui?.toast?.({ text, sub, tone });
  const trackId = (ctx: WorldContext, e: EntryDef) => ctx.game.tracks.find((t) => t.id === e.trackId || e.aliases?.includes(t.id));

  const service = (ctx: WorldContext) => ({
    get session() { return roam; },
    markers(): RoamMarker[] {
      return (roam?.markers() ?? []).map((m) => {
        const e = m.trackId ? roam!.entryFor(m.trackId) : undefined, t = e && trackId(ctx, e);
        return t ? { ...m, trackId: t.id, name: t.name } : m;
      });
    },
    /** Set by the UI to start races from an entry through its own flow. */
    launcher: null as ((p: Launch) => void | Promise<void>) | null,
    districts: () => roam?.districts() ?? [],
    rewards: () => roam?.rewards() ?? [],
    equip: (...a: Parameters<FreeRoam['equip']>) => roam?.equip(...a) ?? false,
    loadout: () => roam?.loadout() ?? null,
    start: (id?: string) => roam?.start(id) ?? false,
    retry: () => roam?.retry() ?? false,
    quit: () => roam?.quit() ?? false,
    setWaypoint: (w: Parameters<FreeRoam['setWaypoint']>[0]) => roam?.setWaypoint(w) ?? false,
    /** Launch the track of the entry the player stands in. */
    enter: async (mode = 'race') => {
      const e = roam?.entry, t = e && trackId(ctx, e), r = ctx.race;
      if (!e || !t || !r) return false;
      const go = svc?.launcher ?? ui?.launchFromRoam?.bind(ui);
      if (go) { await go({ trackId: t.id, mode }); return true; }
      const c = r.sim.config, me = r.sim.karts[roam!.kart];
      const racers = [{ name: me.name, racerId: me.racerId, kartId: me.kartId, kind: 'player' as const, assist: me.assist }];
      const options = { ...c.options };
      for (const k of ['roam', 'errand', 'waypoint', 'fromTrack']) delete options[k];
      ret = { track: e.trackId, opts: { track: r.track.def.id === 'freeroam' ? undefined : r.track.def.id, mode: 'freeroam', speedClass: c.speedClass, racers, options } };
      await ctx.game.start({ track: t.id, mode, speedClass: mode === 'timetrial' && c.speedClass !== 'expert' ? 'standard' : c.speedClass, racers: mode === 'timetrial' ? racers : undefined, options });
      return true;
    },
    /** Return to free roam outside the entry used. */
    leave: async () => { if (!ret) return false; await ctx.game.start(ret.opts); return true; },
  });

  return {
    id: 'modes', order: 5, inSandbox: false,
    enabled(ctx) {
      const on = ctx.params?.raw?.get('perf') !== 'bench';
      setModesEnabled(on);
      return on;
    },
    async init(ctx) {
      const store = indexedStore();
      setModeStore(store);
      setModeClock(() => Date.now());
      setPacerBuild('sliced');
      setRoamTracks(ctx.game.tracks.map((t) => t.id));
      setPacerRuntime((t) => createTrackRuntime(t.def));
      bus = ctx.events as unknown as typeof bus;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try { await Promise.race([store.ready, new Promise((r) => (timer = setTimeout(r, 1500)))]); } catch { /* run from cache */ }
      clearTimeout(timer);
      records = new ClockRecords(store);
      for (const t of ctx.game.tracks) {
        if (t.layout === 'open') continue;
        if (t.version) records.versions.set(t.id, t.version);
        records.laps.set(t.id, t.layout === 'circuit' ? t.laps : 1);
      }
      ctx.services.provide('uiRecords' as string, records);
      svc = service(ctx);
      ctx.services.provide('uiRoam' as string, svc);
      // The UI places travellers itself; travelling abandons the errand.
      bus.on('ui:travel', ({ phase }) => { if (phase === 'start') roam?.quit(); });
      bus.on('ui:waypoint', ({ waypoint }) => {
        if (!roam || syncing) return;
        if (waypoint && roam.waypoint && waypoint.x === roam.waypoint.x && waypoint.z === roam.waypoint.z) return;
        if (!waypoint && !roam.waypoint) return;
        syncing = true; roam.setWaypoint(waypoint ? { ...waypoint } : null); syncing = false;
      });
    },
    onRaceStart(race: RaceSession, ctx) {
      ui = ctx.services.get<UiLike>('ui' as string);
      clock = race.sim.services.clockRun;
      if (clock) { records?.versions.set(clock.key.trackId, clock.version); records?.handlings.set(clock.key.classId, clock.handling); }
      roam = race.sim.services.freeroam instanceof FreeRoam ? race.sim.services.freeroam : undefined;
      shown = null; offered = false;
      const r = roam;
      if (!r) return;
      if (r.unmeasured.length && !ctx.params?.manual) console.warn(`[modes] ${race.track.def.id}: ${r.unmeasured.length} errands use estimated targets. Run npm run headless -- src/sim/race/modes/tools/measure.ts - bake`);
      const traffic = ctx.services.get<{ suppress?(id: string, z: ClearZone): () => void }>('traffic' as string);
      race.onType('errand:start', (e) => {
        release();
        const d = r.errand(e.id);
        if (d && traffic?.suppress) try { held = clearZones(d).map((z, i) => traffic.suppress!(`errand:${i}`, z)); } catch { release(); }
      });
      race.onType('roam:unlock', (e) => toast(`Unlocked: ${e.name}`, e.kind === 'horn' ? 'Horn' : e.kind === 'trim' ? 'Trim' : 'Paint', 'accent'));
      if (ui?.waypoint && !r.waypoint) { ui.setWaypoint?.({ ...ui.waypoint }); r.setWaypoint({ ...ui.waypoint }); }
      if (ret && !race.sim.config.options.fromTrack) r.arriveFrom(ret.track);
      ret = null;
      race.onType('errand:discovered', (e) => toast(`Errand found: ${e.name}`));
      race.onType('errand:end', (e) => {
        release();
        if (e.status === 'quit') return;
        const name = r.errand(e.id)?.name;
        if (e.grade) toast(e.grade === 'gold' ? 'Errand complete: Gold' : 'Errand complete', e.credits ? `${name} · +${Math.round(e.credits)} credits` : name, 'good');
        else toast(e.reason === 'escaped' ? 'The courier got away' : e.reason === 'outclaimed' ? 'Your rival claimed too many' : 'Errand failed', name, 'bad');
      });
      race.onType('roam:collected', (e) => toast(e.name, `Postcards ${e.collected}/${e.total}`, 'good'));
      race.onType('roam:district', (e) => toast(`${e.name} cleared`, `Errands ${e.passed}/${e.errands}`, 'accent'));
      race.onType('roam:waypoint', (e) => {
        if (syncing) return;
        syncing = true;
        ui?.setWaypoint?.(e.arrived || !e.waypoint ? null : { x: e.waypoint.x, z: e.waypoint.z, label: e.waypoint.label });
        const kept = ui?.waypoint;
        if (kept && !e.arrived && e.waypoint && (kept.x !== e.waypoint.x || kept.z !== e.waypoint.z)) r.setWaypoint({ ...e.waypoint, x: kept.x, z: kept.z });
        syncing = false;
      });
    },
    update(f, ctx) {
      if (clock?.pacerState === 'building') {
        const C = MODES_TUNING.clock;
        if (ctx.params?.manual) {
          // Fixed slices on a manual clock keep captures repeatable.
          if (f.dt > 0) clock.pump(Math.ceil(f.dt * C.pacerManualRate * 120));
        } else {
          const end = performance.now() + (f.dt > 0 ? C.pacerBudget : C.pacerBudgetPaused);
          while (!clock.pump(C.pacerSlice) && performance.now() < end) { /* next slice */ }
        }
      }
      if (f.dt <= 0) return;
      const r = roam;
      if (!r || !ui) return;
      wait -= f.dt;
      if (wait > 0) return;
      wait = 0.1;
      const o = r.objective();
      if (o || offered) ui.objective?.(o);
      offered = !!o;
      const def = r.offer ? r.errand(r.offer) : undefined;
      const gate = !def && r.entry ? trackId(ctx, r.entry) : undefined;
      // Yield to exploration while the player is out of the kart or another prompt is up.
      const ex = ctx.services.get<{ mode?: string; prompt?: () => unknown }>('explore' as string);
      const busy = !!ctx.game.traversal || (!!ex?.mode && ex.mode !== 'kart') || !!ex?.prompt?.();
      const key = busy ? null : def ? `s:${def.id}` : gate ? `t:${gate.id}` : !r.active && r.canRetry ? `r:${r.last?.id}` : null;
      if (key === shown) return;
      if (!key) clearPrompt();
      else if (def) prompt({ label: def.theme === 'duel' ? `Accept ${def.name}` : `Start ${def.name}`, detail: def.description, onTrigger: () => void r.start(def.id) });
      else if (gate) prompt({ label: `Race ${gate.name}`, detail: 'Open Heat', onTrigger: () => void svc?.enter('race') });
      else if (key) prompt({ label: 'Retry errand', detail: r.errand(r.last!.id)?.name, onTrigger: () => void r.retry() });
      else clearPrompt();
      shown = key;
    },
    onRaceEnd() {
      if (offered) ui?.objective?.(null);
      clearPrompt(); release();
      offered = false; shown = null; clock = roam = undefined;
    },
  };
};
