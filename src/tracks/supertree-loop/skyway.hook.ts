// Draws karts onto the skyway handrail so the controller's own grind catches them.
import type { StepHooks } from '../../sim/sim';
import { makeLoc, trackOf, type SpecRuntime, type Track } from '../../sim/track';
import { clamp, wrapAngle } from '../../sim/track/math';
import type { Rail } from '../../sim/track/types';
import type { KartState } from '../../sim/types';

const ROUTE = 'skyway';
const RAIL = 'skyway-grind';
/** Metres before the rail over which karts are drawn to its centre. */
const LEAD = 40;
const loc = makeLoc();

const railOf = (t: Track): Rail | undefined => t.data.rails.find((r) => r.name === RAIL);

function where(t: Track, k: KartState, r: Rail) {
  if (k.route !== ROUTE || k.mode !== 'ground' || k.speed <= 8) return null;
  const l = t.locateOn(r.path, k.pos.x, k.pos.y, k.pos.z, t.toPath(r.path, k.s), loc);
  return Math.abs(k.pos.y - l.y) < 4 ? l : null;
}

const knocked = (k: KartState) => k.effects.some((e) => e.kind === 'spinout' || e.kind === 'tumble');

/** Ease a kart sideways onto the centre line. */
function draw(t: Track, k: KartState, path: number, s: number, off: number, rate: number, maxStep: number, dt: number, turn: number) {
  const next = off - clamp(off * Math.min(1, rate * dt), -maxStep * dt, maxStep * dt);
  const p = t.poseAt(path, s, next);
  k.pos.x = p.x; k.pos.z = p.z;
  k.heading = wrapAngle(k.heading + wrapAngle(p.heading - k.heading) * Math.min(1, turn * dt));
}

const hook: StepHooks = {
  // Shares the track slot so bare validation runs guide karts the same way a race does.
  id: 'skyway', slot: 'track', order: 35,
  enabled: (cfg, rt) => rt.def.id === 'supertree-loop' && !!(rt as SpecRuntime).track && cfg.options?.skywayAssist !== false,
  postStep(sim, dt) {
    const t = trackOf(sim.track)!, r = railOf(t);
    if (!r) return;
    for (const k of sim.karts) {
      const l = where(t, k, r);
      if (!l || l.s < r.s0 - LEAD || l.s > r.s1 || knocked(k)) continue;
      const s = l.s, off = l.offset;
      if (Math.abs(wrapAngle(t.poseAt(r.path, s).heading - k.heading)) > 1.2) continue;
      if (s < r.s0) {
        const w = 1 - (r.s0 - s) / LEAD;
        draw(t, k, r.path, s, off, 1 + 5 * w, 2 + 4 * w, dt, 2 + 4 * w);
      } else {
        // Missed the mouth (for example while drifting): centre the kart so the next chance catches.
        draw(t, k, r.path, s, off, 8, 8, dt, 10);
      }
    }
  },
};

export default hook;
