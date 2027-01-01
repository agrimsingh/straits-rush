// Sky route choice over the bay: records each racer's pick and spreads AI racers across both routes.
import type { SimApi, StepHooks } from '../../sim/sim';
import type { KartState } from '../../sim/types';
import { trackOf, type Glide, type Track } from '../../sim/track';
import { flightAt, routeAt, skyPlan, type SkyPlan } from './sky-routes';

declare module '../../sim/events' {
  interface SimEventMap {
    /** A racer committed to one of the glide routes ('middle' when between them). */
    'skyline:route': { kart: number; route: string };
  }
}

interface SkyKart { want: number; miss: number; picked: string }

const ID = 'skylineSky';
const at = { off: 0, dy: 0 };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const planOf = (sim: SimApi): SkyPlan => (sim.services[ID] ??= skyPlan(trackOf(sim.track)!.data)!);
const driven = (sim: SimApi, k: KartState) => k.kind === 'ai' || (k.kind === 'player' && !!sim.config.options.autoplay);
/** Controller guidance maps pitch to a height band of about 8 m around the flight line. */
const PITCH_BAND = 8;
/** Metres before touchdown over which pilots are eased toward the landing lane. */
const FUNNEL = 130;

/** Turn a late swerve back toward the landing lane before the runtime's own boundary has to. */
function funnel(sim: SimApi, t: Track, g: Glide, k: KartState) {
  const remain = g.s1 - k.s;
  if (remain >= FUNNEL) return;
  const land = t.sampleAt(0, g.s1 + 5).halfWidth * 0.5;
  const room = land + (g.halfWidth - land) * clamp((remain - 20) / (FUNNEL - 20), 0, 1);
  // Judge by where the kart will be shortly.
  const seen = k.lateral + Math.sin(wrap(k.heading - t.poseAt(0, k.s).heading)) * k.speed * 0.8;
  const far = Math.abs(seen) > Math.abs(k.lateral) ? seen : k.lateral, over = Math.abs(far) - room;
  if (over <= 0) return;
  const side = Math.sign(far), w = clamp(0.3 + over / 6, 0, 1), steer = sim.inputs[k.id].steer;
  const p = t.pointAt(0, k.s + Math.max(30, k.speed * 1.2), side * land * 0.6);
  const back = clamp(wrap(Math.atan2(k.pos.x - p.x, k.pos.z - p.z) - k.heading) * 3.2, -1, 1);
  if (back * side < steer * side) sim.setInput(k.id, { steer: steer * (1 - w) + back * w });
}

const hook: StepHooks = {
  id: ID, slot: ID, order: 29,
  enabled: (_c, rt) => { const t = trackOf(rt); return !!t && !!skyPlan(t.data); },
  init(sim) {
    const plan = planOf(sim), r = sim.rngFor(ID);
    const total = plan.routes.reduce((a, q) => a + q.share, 0);
    sim.data[ID] = sim.karts.map((k): SkyKart => {
      let x = r.next() * total, want = 0;
      while (want < plan.routes.length - 1 && (x -= plan.routes[want].share) > 0) want++;
      // A few racers hold the middle so the fork reads as a choice.
      const follow = driven(sim, k) && !r.chance(0.15);
      return { want: follow ? want : -1, miss: r.range(-3, 3), picked: '' };
    });
  },
  input(sim) {
    const t = trackOf(sim.track)!, plan = planOf(sim), g = plan.glide, list = sim.data[ID] as SkyKart[];
    for (const k of sim.karts) {
      if (k.mode !== 'glide' || k.s < g.s0 || k.s > g.s1) continue;
      if (!driven(sim, k)) { if (k.kind === 'player') funnel(sim, t, g, k); continue; }
      const z = list[k.id], f = (k.s - g.s0) / plan.length, ref = flightAt(g, k.s);
      if (z.want < 0) continue;
      const route = plan.routes[z.want];
      const ahead = Math.min(g.s1, k.s + Math.min(50, 12 + k.speed * 0.8));
      const fa = (ahead - g.s0) / plan.length;
      const spread = Math.sin(Math.PI * clamp((fa - plan.fork) / (plan.join - plan.fork), 0, 1));
      const off = routeAt(route, fa, at).off + z.miss * spread;
      const p = t.pointAt(0, ahead, off);
      const steer = clamp(wrap(Math.atan2(k.pos.x - p.x, k.pos.z - p.z) - k.heading) * 3.2, -1, 1);
      const w = clamp((g.s1 - k.s) / 50, 0, 1);
      const dy = routeAt(route, f, at).dy;
      sim.setInput(k.id, { steer: sim.inputs[k.id].steer * (1 - w) + steer * w, pitch: clamp((-dy + (k.pos.y - ref - dy) * 0.7) / PITCH_BAND, -1, 1) });
    }
  },
  lateStep(sim) {
    const plan = planOf(sim), g = plan.glide, list = sim.data[ID] as SkyKart[];
    for (const k of sim.karts) {
      const z = list[k.id];
      if (k.s < g.s0) { if (z.picked) z.picked = ''; continue; }
      if (z.picked || (k.s - g.s0) / plan.length < plan.pick) continue;
      if (k.s > g.s1 || k.mode !== 'glide') { z.picked = 'none'; continue; }
      let best = 'middle', bd = 10;
      for (const r of plan.routes) {
        const d = Math.abs(routeAt(r, plan.pick, at).off - k.lateral);
        if (d < bd) { bd = d; best = r.id; }
      }
      z.picked = best;
      sim.emit('skyline:route', { kart: k.id, route: best });
    }
  },
};

export default hook;
