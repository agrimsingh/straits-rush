// Runtime side of glide forks: route choice, AI steering, per-route height and speed, lane dividers.
import type { SimApi } from '../sim';
import type { KartState } from '../types';
import { forkWeight, glideRouteAt, laneBounds, nearestGlideRoute } from './glidefork';
import { clamp, headingOf, smoothstep, wrapAngle } from './math';
import type { Track } from './track';
import type { Glide, GlideFork } from './types';

declare module '../events' {
  interface SimEventMap {
    /** A kart committed to a glide route. `route` is '' when it flew between the routes of an undivided fork. */
    'track:glideRoute': { kart: number; glide: string; route: string };
  }
}

/** g: glide index+1. want: AI's intended route. pick: committed route (-1 undecided, -2 none). */
export interface ForkState { g: number; want: number; pick: number; miss: number; dy: number; band: number }

const at = { offset: 0, dy: 0 };
const stateOf = (k: KartState): ForkState | undefined => k.ext.trackFork;

/** The glide route a kart has committed to, if any. */
export function glideRouteOf(t: Track, k: KartState): { glide: string; route: string } | null {
  const f = stateOf(k), g = f && t.data.glides[f.g - 1];
  const r = g?.fork?.routes[f!.pick];
  return r ? { glide: g!.id, route: r.id } : null;
}

export function clearFork(k: KartState) { if (k.ext.trackFork) delete k.ext.trackFork; }

const driven = (sim: SimApi, k: KartState) => k.kind === 'ai' || !!sim.services.trackDrivers || (k.kind === 'player' && (!!sim.config.options.autoplay || !!k.ext.autoplay || !!k.progress?.finished));

function choose(sim: SimApi, k: KartState, g: Glide, f: GlideFork): number {
  // Tests and tools can pin a route for every kart, or per kart.
  const o = sim.config.options.glideRoute, forced = typeof o === 'string' ? o : o?.[k.id] ?? o?.[g.id];
  if (forced !== undefined) return f.routes.findIndex((r) => r.id === forced);
  if (!driven(sim, k)) return -1;
  const rng = sim.rngFor('trackFork');
  if (f.aiFree > 0 && rng.chance(f.aiFree)) return -1;
  let x = rng.next();
  for (let i = 0; i < f.routes.length; i++) { x -= f.routes[i].share; if (x < 0) return i; }
  return -1;
}

function enter(t: Track, sim: SimApi, k: KartState, g: Glide): ForkState {
  const gi = t.data.glides.indexOf(g) + 1;
  let z = stateOf(k);
  if (!z || z.g !== gi) z = k.ext.trackFork = { g: gi, want: choose(sim, k, g, g.fork!), pick: -1, miss: sim.rngFor('trackFork').range(-1.5, 1.5), dy: 0, band: 0 };
  return z;
}

/** Before the step. `flown`: the track hook flies this kart itself. */
export function forkInput(t: Track, sim: SimApi, k: KartState, g: Glide, s: number, off: number, dt: number, flown: boolean) {
  const f = g.fork!, z = enter(t, sim, k, g), inp = sim.inputs[k.id];
  const ai = z.want >= 0;
  const i = ai ? z.want : z.pick;
  if (i >= 0 && s > f.s0 - 60 && s < f.s1 + 20) {
    const r = f.routes[i], look = Math.min(50, 12 + k.speed * 0.8), ahead = Math.min(g.s1, s + look);
    const w = smoothstep((s - f.s0 + 60) / 50) * smoothstep((f.s1 + 20 - s) / 50);
    const goal = glideRouteAt(f, r, ahead, at).offset + (ai ? z.miss * forkWeight(f, ahead) : 0);
    const p = t.pointAt(g.path, ahead, goal);
    const steer = flown ? clamp((goal - off) / 6, -1, 1) : clamp(wrapAngle(headingOf(p.x - k.pos.x, p.z - k.pos.z) - k.heading) * 3.2, -1, 1);
    const pull = ai ? w : f.assist * w * (1 - Math.min(1, Math.abs(inp.steer) * 2));
    if (pull > 0) sim.setInput(k.id, { steer: clamp(inp.steer * (1 - pull) + steer * pull, -1, 1), ...(ai ? { pitch: inp.pitch * (1 - w) } : {}) });
  }
  if (z.pick >= 0) {
    const r = f.routes[z.pick], here = glideRouteAt(f, r, s, at);
    const on = f.divided ? 1 : 1 - smoothstep((Math.abs(off - here.offset) - r.halfWidth) / 6);
    if (r.speed !== 1 && !flown) k.mods.topSpeed *= 1 + (r.speed - 1) * on * forkWeight(f, s);
    if (f.divided && !flown && inp.steer !== 0) {
      const [lo, hi] = laneBounds(g, z.pick, s);
      const room = inp.steer > 0 ? (hi < g.halfWidth ? hi - off : 99) : (lo > -g.halfWidth ? off - lo : 99);
      if (room < 5) sim.setInput(k.id, { steer: inp.steer * clamp(room / 5, 0, 1) });
    }
  }
  // Shift the neutral height toward the route being flown.
  const j = z.pick >= 0 ? z.pick : ai ? z.want : s < f.commit ? nearestGlideRoute(f, s, off) : -1;
  let want = 0;
  if (j >= 0 && s > f.s0 && s < f.s1) {
    const r = f.routes[j], here = glideRouteAt(f, r, s, at);
    want = here.dy * (f.divided && z.pick >= 0 ? 1 : 1 - smoothstep((Math.abs(off - here.offset) - r.halfWidth) / 6));
  }
  z.dy += clamp(want - z.dy, -6 * dt, 6 * dt);
  if (!flown) shiftGuide(sim, k, g, z, dt);
}

export const forkDy = (k: KartState) => stateOf(k)?.dy ?? 0;
export function forkSpeed(k: KartState, g: Glide, s: number) {
  const z = stateOf(k), r = z && g.fork?.routes[z.pick];
  return r ? 1 + (r.speed - 1) * forkWeight(g.fork!, s) : 1;
}

/** Move the controller's neutral glide height by z.dy. */
function shiftGuide(sim: SimApi, k: KartState, g: Glide, z: ForkState, dt: number) {
  const h = sim.services.handling, G = h?.tuning?.glideGuide, st = h?.state?.(k.id)?.core?.guide;
  if (!G || !st || typeof st.band !== 'number') return;
  if (G.routeBias) { st.bias = z.dy; return; }
  // Until guidance takes a bias of its own, carry it in the pitch band: keep the pilot's share here
  // and preset the band so that guidance's own easing lands on pilot + route.
  const pin = clamp(sim.inputs[k.id].pitch, -1, 1), share = G.bandShare ?? 0.8;
  const goal = -pin * (pin >= 0 ? Math.min(G.bandDown ?? 10, g.below * share) : Math.min(G.bandUp ?? 12, g.above * share));
  const a = 1 - Math.exp(-(G.bandResponse ?? 2.5) * dt);
  z.band += (goal - z.band) * a;
  st.band = (z.band + z.dy - goal * a) / (1 - a);
}

/** After the step: record the choice and hold divided lanes. */
export function forkStep(t: Track, sim: SimApi, k: KartState, g: Glide, s: number, off: number, dt: number, flown: boolean): number {
  const f = g.fork!, z = enter(t, sim, k, g);
  if (z.pick === -1 && s >= f.commit && s < f.s1) {
    let i = nearestGlideRoute(f, s, off);
    if (z.want >= 0 && Math.abs(glideRouteAt(f, f.routes[z.want], s, at).offset - off) <= f.routes[z.want].halfWidth) i = z.want;
    const r = f.routes[i];
    if (!f.divided && Math.abs(glideRouteAt(f, r, s, at).offset - off) > r.halfWidth) i = -2;
    z.pick = i;
    sim.emit('track:glideRoute', { kart: k.id, glide: g.id, route: i >= 0 ? r.id : '' });
  }
  if (!f.divided || z.pick < 0 || s >= f.s1) return off;
  const [lo, hi] = laneBounds(g, z.pick, s);
  if (flown) return clamp(off, lo, hi);
  const side = off > hi - 3 && hi < g.halfWidth ? -1 : off < lo + 3 && lo > -g.halfWidth ? 1 : 0;
  if (!side) return off;
  const over = side < 0 ? off - (hi - 3) : lo + 3 - off;
  const c = glideRouteAt(f, f.routes[z.pick], s + 30, at).offset;
  const aim = t.pointAt(g.path, s + 30, c);
  const err = wrapAngle(headingOf(aim.x - k.pos.x, aim.z - k.pos.z) - k.heading);
  if (err * side > 0) { const step = 2.5 * clamp(over / 4, 0.2, 1) * dt; k.heading = wrapAngle(k.heading + clamp(err, -step, step)); }
  if (over > 3) {
    const fr = t.frameAt(g.path, s), d = side * Math.min(over - 3, Math.min(14, 4 + (over - 3) * 3) * dt);
    k.pos.x += fr.fz * d; k.pos.z -= fr.fx * d;
  }
  return off;
}
