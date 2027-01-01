import type { ResolvedRaceConfig, SimApi } from '../../sim';
import type { CollisionProvider, Pose as CorePose, TrackRuntime } from '../../trackTypes';
import { world } from '../../world';
import type { TerrainBounds, TerrainOptions, TerrainProbe, TerrainTuning } from '../terrain';
import { type WallHit } from '../types';

/** Optional extensions a free-roam runtime may offer. */
export interface FreeRoamRuntime {
  respawnNear?(pos: { x: number; y: number; z: number }): CorePose | null;
  colliders?: readonly CollisionProvider[];
}

function param(sim: SimApi, key: string): unknown {
  const cfg: ResolvedRaceConfig = sim.config;
  return cfg.options[key] ?? sim.track.def.params?.[key];
}

/**
 * Terrain handling is on for open in-city layouts. `terrain: true|false|{...}` in
 * RaceConfig.options or TrackDef.params overrides that and may override tuning.terrain.
 */
export function terrainOptions(sim: SimApi): TerrainOptions | null {
  const tr = sim.track as TrackRuntime & FreeRoamRuntime;
  const flag = param(sim, 'terrain');
  if (flag === false) return null;
  if (!flag && !(tr.def.layout === 'open' && tr.def.inCity)) return null;
  const given = param(sim, 'bounds') as TerrainBounds | null | undefined;
  const bounds = given === undefined ? (tr.def.inCity ? world.bounds : null) : given;
  const flat = (p: CorePose | null | undefined) => (p ? { x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading } : null);
  const near = tr.respawnNear || tr.colliders?.some((c) => c.respawnNear);
  return {
    bounds,
    tuning: typeof flag === 'object' ? (flag as Partial<TerrainTuning>) : undefined,
    respawnNear: near
      ? (x, y, z) => {
          const at = { x, y, z };
          let p = flat(tr.respawnNear?.(at));
          for (const c of tr.colliders ?? []) p ??= flat(c.respawnNear?.(at));
          return p;
        }
      : undefined,
  };
}

/** Raw, allocation-light queries for terrain probes; skips pads, ramps and route hints. */
export function terrainProbe(tr: TrackRuntime, walls: (x: number, y: number, z: number, r: number, out: WallHit[]) => number): TerrainProbe {
  const p = { x: 0, y: 0, z: 0 };
  return {
    walls,
    ground(x, y, z, up, out) {
      p.x = x; p.y = y; p.z = z;
      let g = tr.groundAt(p, up);
      if (g && (g.surface === 'void' || !Number.isFinite(g.y))) g = null;
      const top = y + up;
      const w = tr.waterAt?.(p);
      if (w && w.y <= top && (!g || w.y >= g.y - 0.01)) {
        if (!w.drivable) return null;
        out.y = w.y; out.normal.x = out.normal.z = 0; out.normal.y = 1;
        out.surface = 'water'; out.ramp = false; out.launch = 0;
        return out;
      }
      if (!g) return null;
      out.y = g.y;
      out.normal.x = g.normal.x; out.normal.y = g.normal.y; out.normal.z = g.normal.z;
      out.surface = g.surface === 'water' ? 'water' : 'road';
      out.launch = g.launch ?? 0;
      out.ramp = !!g.trickable || out.launch > 0;
      return out;
    },
  };
}
