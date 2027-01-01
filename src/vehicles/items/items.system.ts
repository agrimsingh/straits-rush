import type * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import type { GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import { SIM_DT } from '../../sim/types';
import type {} from '../../render/fx/core/types';
import { ITEM_KIND, itemFeed } from '../core/items';
import { envFromCtx } from '../core/system';
import type { VehicleEnv } from '../core/types';
import type { ItemEnv } from './index';
import { PICKUP_TYPES, session, syncPickups, trackPickup } from './session';
import { loadBakedPickups } from './baked';
import { itemLook } from './material';
import { ItemWorld, type ItemEntityView, type PickupView } from './world';

export interface ItemViewService {
  entity(id: number): ItemEntityView | undefined;
  held(kart: number, i: number): THREE.Vector3 | undefined;
  readonly pickups: readonly PickupView[];
  stats(): { draws: number; triangles: number; instances: number };
}
declare module '../../core/world-types' { interface ServiceMap { itemViews: ItemViewService } }

const NONE: PickupView[] = [];
const AIR = new Set(['air', 'glide', 'rail', 'wall', 'scripted']);
const svc: ItemViewService = {
  entity: (id) => session.world?.entity(id),
  held: (k, i) => session.world?.held(k, i),
  get pickups() { return session.world?.pickups ?? NONE; },
  stats: () => session.world?.stats() ?? { draws: 0, triangles: 0, instances: 0 },
};

export default function itemsSystem(): GameSystem {
  let env: VehicleEnv | ItemEnv = {};
  let seen = 0;
  let pend: number[] = [];
  const probe = { x: 0, y: 0, z: 0 };
  const clear = () => { session.world?.dispose(); session.world = null; session.ents.clear(); session.collectors.clear(); pend = []; };
  const scan = (r: RaceSession, from: number) => {
    const list = r.sim.entities;
    // New pickups usually append; fall back to a full scan if the list shrank.
    for (let i = list.length < from ? 0 : from; i < list.length; i++) if (list[i].alive && PICKUP_TYPES.includes(list[i].type) && !session.ents.has(list[i])) trackPickup(list[i]);
    seen = list.length;
  };
  let models: Promise<void> | null = null, turn = 0;
  const end = () => { turn++; clear(); };
  const begin = (r: RaceSession, ctx: WorldContext) => {
    clear();
    const feed = itemFeed(r);
    const w = session.world = new ItemWorld({
      env, feed, focus: r.focus, tick: SIM_DT,
      view: (i) => (i >= 0 ? ctx.services.get('vehicles')?.get(i) : undefined),
      ground: (p: Vec3) => { probe.x = p.x; probe.y = p.y + 0.5; probe.z = p.z; return r.track.groundAt(probe)?.y ?? null; },
      water: (p: Vec3) => { probe.x = p.x; probe.y = p.y + 0.5; probe.z = p.z; return r.track.groundAt(probe)?.surface === 'water'; },
      site: (p: Vec3) => {
        probe.x = p.x; probe.y = p.y + 0.5; probe.z = p.z;
        const hit = r.track.groundAt(probe);
        if (!hit) return null;
        const at = r.track.project(p);
        return { normal: hit.normal, heading: at.heading, air: AIR.has(at.traversal ?? '') || !!r.track.railNear?.(p, 1.5) };
      },
      burst: (n, p, o) => ctx.services.get('fx')?.burst(n, p, o),
    });
    r.root.add(w.root);
    w.prewarm(['tingkat', ...Object.keys(ITEM_KIND), '@festoons', '@fender', '@rope', 'chope_lane']);
    scan(r, 0);
    r.onType('itemBox', (e) => session.collectors.set(e.box, e.kart));
    r.onType('coin', (e) => { if (e.delta > 0) pend.push(e.kart); });
    feed.on((e) => { if (e.type === 'pickup' && session.ents.size) for (const s of session.ents) if (s.id === e.entity || s.data?.id === e.entity) if (Math.abs(s.pos.x - e.pos.x) + Math.abs(s.pos.z - e.pos.z) < 4) session.collectors.set(s.id, e.racer); });
  };
  return {
    id: 'items', order: 20, inSandbox: false,
    async init(ctx) {
      env = envFromCtx(ctx); itemLook.kernel = !!ctx.services.get('render'); ctx.services.provide('itemViews', svc);
      const load = loadBakedPickups(ctx.assets, ctx.quality.level >= 2);
      // Behind the menu the models download in the background; only a race needs them.
      if (ctx.params?.menu && !ctx.params.manual) models = ctx.track(load).then(() => { models = null; });
      else await load;
    },
    onRaceStart(r: RaceSession, ctx: WorldContext) {
      if (!models) return begin(r, ctx);
      const mine = ++turn;
      return models.then(() => { if (mine === turn) begin(r, ctx); });
    },
    update(f, ctx) {
      const w = session.world, r = ctx.race;
      if (!w || !r) return;
      w.focus = r.focus; w.cullOff = ctx.views.length > 1;
      if (r.sim.entities.length !== seen) scan(r, seen);
      if (pend.length) {
        for (const e of session.ents) {
          if (e.active && e.alive) continue;
          for (const p of pend) { const k = r.sim.karts[p]?.pos; if (k && Math.abs(k.x - e.pos.x) + Math.abs(k.z - e.pos.z) < 6) session.collectors.set(e.id, p); }
        }
        pend = [];
      }
      syncPickups();
      w.update(f.dt, f.time, ctx.camera, f.alpha);
    },
    onRaceEnd: end,
    dispose: end,
  };
}
