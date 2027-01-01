import type { GameSystem } from '../../../core/world-types';
import type { FreeRoam } from '../../../sim/race/modes/roam/runtime';
import { readLightInfo, setRenderLive } from '../../core/renderBridge';
import { roamEnts, roamTargets } from './session';
import { RoamWorld } from './world';

declare module '../../../core/world-types' { interface ServiceMap { roamViews: { stats(): ReturnType<RoamWorld['stats']> | null } } }

const headingOf = (x: number, z: number) => Math.atan2(-x, -z);

export default function roamSystem(): GameSystem {
  let w: RoamWorld | null = null;
  const clear = () => { w?.dispose(); w = null; };
  return {
    id: 'roam-views', order: 21, inSandbox: false,
    init(ctx) { ctx.services.provide('roamViews', { stats: () => w?.stats() ?? null }); },
    update(f, ctx) {
      const r = ctx.race;
      if (!r || (!w && !roamEnts.size && !roamTargets.size)) return;
      if (!w) {
        setRenderLive(!!ctx.services.get('render'));
        const roam = () => r.sim.services.freeroam as FreeRoam | undefined;
        const q = { x: 0, y: 0, z: 0 };
        w = new RoamWorld({
          materials: ctx.materials,
          ground: (x, y, z) => { q.x = x; q.y = y + 0.5; q.z = z; return r.track.groundAt(q, 2)?.y ?? null; },
          blocked: (x, y, z, rad) => { q.x = x; q.y = y + 0.5; q.z = z; return !!r.track.wallAt(q, rad); },
          facing: (e) => {
            const s = roam();
            if (e.type === 'trackEntry') { const en = s?.entryFor?.(e.data.trackId); return en ? headingOf(e.pos.x - s!.exitOf(en).x, e.pos.z - s!.exitOf(en).z) : null; }
            if (e.type === 'errandGoal') { const st = s?.errand?.(e.data.ref)?.start; return st ? headingOf(e.pos.x - st.x, e.pos.z - st.z) : null; }
            return null;
          },
          engaged: (e) => { const s = roam(); return !!s && (e.type === 'errandStart' ? s.offer === e.data.ref : s.entry?.trackId === e.data.trackId); },
          progress: () => { const a = roam()?.active; return a ? a.progress / Math.max(1e-3, a.goal) : 0; },
          posOf: (e) => r.entityPos(e),
        });
        r.root.add(w.root);
      }
      readLightInfo(ctx.env, w.light);
      w.update(roamEnts, ctx.camera, f.time, roamTargets);
    },
    onRaceEnd() { clear(); roamEnts.clear(); roamTargets.clear(); },
    dispose() { clear(); roamEnts.clear(); roamTargets.clear(); },
  };
}
