/** Stages Skip's rescues over the simulation's recovery. */
import type { GameSystem, RaceSession } from '../../core/world-types';
import type {} from '../../render/fx/core/types';
import { tuning } from '../../sim/kart/tuning';
import { SIM_DT, type KartState } from '../../sim/types';
import { envFromCtx } from '../core/system';
import { RescueDirector, type Carry } from './director';
import { syncLook } from './index';

export function readCarry(k: KartState | undefined, o: Carry): Carry | null {
  if (!k || (k.mode !== 'respawn' && !(k.respawnTime > 0)) || k.ext.race?.out) return null;
  const h = k.ext.handling, cut = tuning.camera?.recoverCutFrac ?? 0.4;
  o.cut = cut;
  if (h?.recoverFrom && h.recoverTo && h.mode === 'recover') {
    o.t = h.recoverTime;
    o.duration = Math.max(0.6, h.recoverTime + k.respawnTime || tuning.recovery.duration);
    o.fromY = h.recoverFrom.y; o.toY = h.recoverTo.y;
    // Mirrors stepRecovery in the kart simulation.
    o.moved = h.recoverTime + SIM_DT * 0.01 >= o.duration * cut || h.pos.x !== h.recoverFrom.x || h.pos.z !== h.recoverFrom.z;
  } else {
    o.duration = Math.max(tuning.recovery.duration, k.respawnTime);
    o.t = o.duration - k.respawnTime;
    o.fromY = o.toY = undefined; o.moved = undefined;
  }
  return o;
}

export default function recoverySystem(): GameSystem {
  let dir: RescueDirector | null = null, race: RaceSession | null = null;
  const clear = () => { dir?.dispose(); dir = null; race = null; };
  const read = (i: number, o: Carry) => readCarry(race?.sim.karts[i], o);
  return {
    id: 'recovery', order: 15, inSandbox: true,
    onRaceStart(r, ctx) {
      clear();
      race = r;
      const lvl = ctx.quality.level;
      const d = (dir = new RescueDirector({
        env: envFromCtx(ctx),
        max: [1, 2, 3, 3][lvl] ?? 2,
        range: 60 * ctx.quality.distanceScale,
        ground(p) {
          const g = r.track.groundAt(p, 1), w = r.track.waterAt?.(p);
          if (w && w.y <= p.y + 1.5 && (!g || w.y > g.y)) return w.y;
          return g ? g.y : null;
        },
        burst(pos, scale, kart) { ctx.services.get('fx')?.burst('downwash', { x: pos.x, y: pos.y, z: pos.z }, { scale, kart }); },
      }));
      r.root.add(d.root);
      r.onType('respawn', (e) => {
        if (dir !== d || r.sim.status.phase === 'countdown' || r.sim.karts[e.kart]?.ext.race?.out) return;
        d.respawned(ctx.services.get('vehicles')?.get(e.kart), e.kart, e.kart === r.focus, ctx.camera.position, e.pos);
      });
    },
    update(f, ctx) {
      const views = ctx.services.get('vehicles')?.views;
      if (!dir || !race || !views) return;
      dir.update(f.dt, ctx.camera.position, views, race.focus, read);
      if (dir.live) syncLook(ctx.env.night);
    },
    onRaceEnd: clear,
    dispose: clear,
  };
}
