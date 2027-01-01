// Synthetic free-roam collision for tests and cost checks.
import { createFallbackTrack } from '../../fallback/track';
import type { CollisionProvider, GroundHit, TrackDef, TrackRuntime, WallHit } from '../../trackTypes';

export type Solid =
  | { box: [number, number, number, number]; y0?: number; y1?: number }
  | { pole: [number, number, number]; y0?: number; y1?: number };
export interface Deck { rect: [number, number, number, number]; y: number | ((x: number, z: number) => number) }
export interface FieldSpec {
  /** Heightfield; null is unloaded or void. */
  height?: (x: number, z: number) => number | null;
  decks?: Deck[];
  solids?: Solid[];
  flatNormals?: boolean;
}

const inRect = (r: Deck['rect'], x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];

export function makeProvider(f: FieldSpec): CollisionProvider & { calls: { ground: number; wall: number } } {
  const calls = { ground: 0, wall: 0 };
  const H = f.height ?? (() => 0);
  return {
    id: 'synthetic', calls,
    groundAt(p, up): GroundHit | null {
      calls.ground++;
      const top = p.y + up;
      let y = H(p.x, p.z);
      let field = true;
      if (y !== null && y > top) y = null;
      for (const d of f.decks ?? []) {
        if (!inRect(d.rect, p.x, p.z)) continue;
        const dy = typeof d.y === 'number' ? d.y : d.y(p.x, p.z);
        if (dy <= top && (y === null || dy > y)) { y = dy; field = false; }
      }
      if (y === null) return null;
      let nx = 0, nz = 0;
      if (field && !f.flatNormals) {
        const e = 0.2;
        nx = -((H(p.x + e, p.z) ?? y) - y) / e; nz = -((H(p.x, p.z + e) ?? y) - y) / e;
        if (Math.hypot(nx, nz) > 3) nx = nz = 0;
      }
      const l = Math.hypot(nx, 1, nz);
      return { y, normal: { x: nx / l, y: 1 / l, z: nz / l }, surface: 'asphalt', offroad: 0, route: '' };
    },
    wallAt(p, r): WallHit | null {
      calls.wall++;
      let best: WallHit | null = null;
      for (const s of f.solids ?? []) {
        if (p.y >= (s.y1 ?? 50) - 0.3 || p.y + 1.2 <= (s.y0 ?? -50)) continue;
        let nx: number, nz: number, depth: number;
        if ('pole' in s) {
          const [cx, cz, cr] = s.pole;
          const d = Math.hypot(p.x - cx, p.z - cz);
          depth = cr + r - d;
          if (depth <= 0) continue;
          nx = d > 1e-6 ? (p.x - cx) / d : 1; nz = d > 1e-6 ? (p.z - cz) / d : 0;
        } else {
          const [x0, z0, x1, z1] = s.box;
          if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) {
            const o: [number, number, number][] = [[p.x - x0, -1, 0], [x1 - p.x, 1, 0], [p.z - z0, 0, -1], [z1 - p.z, 0, 1]];
            o.sort((a, b) => a[0] - b[0]);
            [depth, nx, nz] = o[0]; depth += r;
          } else {
            const cx = Math.min(x1, Math.max(x0, p.x)), cz = Math.min(z1, Math.max(z0, p.z));
            const d = Math.hypot(p.x - cx, p.z - cz);
            depth = r - d;
            if (depth <= 0) continue;
            nx = (p.x - cx) / d; nz = (p.z - cz) / d;
          }
        }
        if (!best || depth > best.depth) best = { point: { x: p.x, y: p.y, z: p.z }, normal: { x: nx, y: 0, z: nz }, depth };
      }
      return best;
    },
  };
}

/** Open runtime composed from providers alone. */
export function makeWorld(colliders: CollisionProvider[], o: Partial<TrackDef> = {}): TrackRuntime {
  const def: TrackDef = {
    id: 'field', name: 'Field', layout: 'open', laps: 1, killY: -300,
    main: { id: 'main', points: [{ x: 0, y: 0, z: 500, width: 20 }, { x: 0, y: 0, z: -500, width: 20 }] },
    spawn: [{ pos: { x: 0, y: 0, z: 0 }, heading: 0 }],
    ...o, params: { terrain: true, floor: false, ...o.params },
  };
  const rt = createFallbackTrack(def, colliders);
  rt.respawnPose = () => ({ pos: { x: 400, y: 0, z: 400 }, heading: 0 });
  return rt;
}
