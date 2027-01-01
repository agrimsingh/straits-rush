import type * as THREE from 'three';
import { disposeObject } from '../../core/materials';
import type { EnvState, FrameInfo, GameSystem, WorldContext } from '../../core/world-types';
import type { ExploreService, Release } from '../../explore/api';
import type { CrowdHandle, CrowdsLike, VenueDef, VenueInstance } from './types';
import { landmarkIndex } from '../landmarks/_kit/api';
import { VENUES } from './venues';

interface Slot {
  def: VenueDef; y: number; shell: THREE.Object3D | null;
  inst: VenueInstance | null; job: Promise<void> | null; abort: AbortController | null;
  offs: Release[]; crowds: { h: CrowdHandle; n: number; occ?: (h: number) => number }[];
  inside: boolean; far: number; failed: boolean;
}

export default (): GameSystem => {
  let ctx: WorldContext;
  const slots: Slot[] = [];
  let shut = false, live = false, clock = 0; const offs: Release[] = [];
  const explore = () => ctx.services.get<ExploreService>('explore');

  const setIndoor = (v: number) => {
    const env = ctx.env as EnvState, m = (env.indoorBy ??= {});
    if ((m.interiors ?? 0) === v) return;
    m.interiors = v; env.indoor = Math.max(0, ...Object.values(m) as number[]);
  };

  const openLandmark = (s: Slot, open: boolean) => {
    const l = s.def.landmark; if (!l) return;
    landmarkIndex.setInteriorOpen(l.id, l.interior, open && !shut);
    (ctx.services.get('landmarks' as string) as { setHidden?(id: string, part: string, on: boolean): void } | undefined)?.setHidden?.(l.id, `contents:${l.interior}`, open);
  };

  /** Door plugs stay in place while driving so karts keep out of walk-in venues. */
  const gate = (mode: string) => {
    if (shut === (mode === 'kart')) return;
    shut = !shut;
    for (const s of slots) { const l = s.def.landmark; if (l && s.inst) landmarkIndex.setInteriorOpen(l.id, l.interior, !shut); }
  };

  function load(s: Slot) {
    if (s.inst || s.failed) return s.job ?? Promise.resolve();
    if (s.job) return s.job;
    const abort = (s.abort = new AbortController());
    s.job = ctx.track((async () => {
      try {
        const mod = await s.def.load();
        const inst = await mod.build(ctx, s.y, abort.signal);
        if (abort.signal.aborted) { inst.dispose(); return; }
        s.inst = inst;
        ctx.cityRoot.add(inst.object);
        if (s.shell) s.shell.visible = false;
        openLandmark(s, true);
        const ex = explore();
        if (ex) {
          for (const sp of inst.spaces) s.offs.push(ex.addSpace(sp));
          for (const i of inst.interactions?.(ex) ?? []) s.offs.push(ex.addInteraction(i));
        }
        const cr = ctx.services.get<CrowdsLike>('crowds');
        if (cr) for (const c of inst.crowds ?? []) {
          const n = c.group.count, count = Math.round(n * (c.occupancy?.(ctx.env.timeOfDay) ?? 1));
          s.crowds.push({ h: cr.place({ ...c.group, count }), n, occ: c.occupancy });
        }
      } catch (e) {
        if (!abort.signal.aborted) { s.failed = true; ctx.events.emit('error', { source: `interiors:${s.def.id}`, message: String((e as Error)?.message ?? e) }); console.error(e); }
      } finally { if (s.abort === abort) s.job = null; }
    })());
    return s.job;
  }

  function unload(s: Slot) {
    s.abort?.abort(); s.abort = null; s.job = null;
    if (s.inside) { s.inside = false; ctx.events.emit('interiors:leave', { id: s.def.id, kind: s.def.kind }); }
    s.offs.splice(0).forEach((f) => f());
    s.crowds.splice(0).forEach((c) => c.h.release());
    if (s.inst) { openLandmark(s, false); s.inst.object.removeFromParent(); s.inst.dispose(); s.inst = null; }
    if (s.shell) s.shell.visible = true;
  }
  const distTo = (s: Slot, p: { x: number; z: number }) => Math.hypot(p.x - s.def.center.x, p.z - s.def.center.z) - s.def.radius;

  return {
    id: 'interiors', slot: 'interiors', order: 4, inSandbox: false,
    init(c) {
      ctx = c;
      for (const def of VENUES) {
        const y = def.floorY((x, z) => c.world.groundHeight(x, z));
        const shell = def.shell?.(c, y) ?? null;
        if (shell) { shell.name = `interior-shell:${def.id}`; c.cityRoot.add(shell); }
        slots.push({ def, y, shell, inst: null, job: null, abort: null, offs: [], crowds: [], inside: false, far: 0, failed: false });
      }
      c.services.provide('interiors', {
        list: () => slots.map((s) => ({ id: s.def.id, name: s.def.name, kind: s.def.kind, arrival: s.def.arrival(s.y), loaded: !!s.inst, inside: s.inside })),
        current: () => slots.find((s) => s.inside)?.def.id ?? null,
        /** Load a venue regardless of the player, e.g. for captures with a debug camera. */
        preload: (id: string) => { const s = slots.find((q) => q.def.id === id); return s ? load(s) : Promise.resolve(); },
      });
    },
    onRaceStart(race) {
      const mode: string = race.config.mode ?? '';
      live = !!race.track.def.inCity && (mode === 'freeroam' || mode === 'lepak_cruise');
      if (!live) return;
      const ex = explore();
      if (!ex) return;
      gate(ex.mode);
      offs.push(ctx.events.on('explore:prepare', (e) => gate(e.mode)), ctx.events.on('explore:mode', (e) => gate(e.mode)));
      offs.push(ex.addLoader((pos) => Promise.all(slots.filter((s) => distTo(s, pos) < s.def.loadDistance).map(load)).then(() => {})));
      for (const s of slots) {
        const a = s.def.arrival(s.y);
        offs.push(ex.addDestination({ id: s.def.id, name: s.def.name, kind: 'venue', pos: a.pos, heading: a.heading }));
      }
    },
    update(f: FrameInfo) {
      const spectate = !ctx.race && ctx.inCity && ctx.params.raw.has('interiors');
      if (!live && !spectate) return;
      const ex = explore(), cam = ctx.camera.position;
      const focus = ex && live ? ex.player().pos : f.focus;
      clock -= f.dt;
      const slow = clock <= 0; if (slow) clock = 5;
      for (const s of slots) {
        const d = Math.min(distTo(s, focus), distTo(s, cam));
        const range = s.def.loadDistance * Math.min(1.3, Math.max(0.7, ctx.quality.distanceScale));
        if (d < range) { s.far = 0; if (!s.inst && !s.job) void load(s); }
        else if (s.inst && d > range + 40 && (s.far += f.dt) > 4) unload(s);
        if (!s.inst) continue;
        const inside = s.inst.contains(ex && live && ex.mode !== 'aerial' ? focus : cam);
        if (inside !== s.inside) {
          s.inside = inside;
          ctx.events.emit(inside ? 'interiors:enter' : 'interiors:leave', { id: s.def.id, kind: s.def.kind });
          if (!inside) ctx.env.indoorExposure = 0;
          if (inside) (ctx.services.get('ui' as string) as { announce?(a: string): void } | undefined)?.announce?.(s.def.name);
        }
        if (inside) ctx.env.indoorExposure = s.def.exposure ?? 0;
        if (slow) for (const c of s.crowds) if (c.occ) c.h.setCount(Math.round(c.n * c.occ(ctx.env.timeOfDay)));
        s.inst.update?.(f, ctx, inside);
      }
      if (spectate) setIndoor(slots.some((s) => s.inside) ? 1 : 0);
    },
    onRaceEnd() {
      for (const s of slots) unload(s);
      offs.splice(0).forEach((f) => f());
      setIndoor(0); ctx.env.indoorExposure = 0; live = false; shut = false;
    },
    dispose() { for (const s of slots) { unload(s); if (s.shell) disposeObject(s.shell); } },
  };
};
