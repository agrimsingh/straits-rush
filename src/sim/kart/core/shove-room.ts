// Room beside a kart on a track, read straight from the runtime so the kart's own queries stay untouched.
import type { TrackRuntime } from '../../trackTypes';
import type { ShoveRoom } from '../shove';
import type { Tuning } from '../tuning';

const p = { x: 0, y: 0, z: 0 };
const at = (x: number, y: number, z: number) => { p.x = x; p.y = y; p.z = z; return p; };

/** `hint` gives each kart's last known route position. */
export function trackRoom(track: TrackRuntime, t: Tuning, hint: (id: number) => { s: number; route: string } | undefined): ShoveRoom {
  const open = track.def.layout === 'open';
  return (k, nx, nz, want) => {
    const b = t.bump, h = hint(k.id);
    const fx = -Math.sin(k.heading) * k.speed, fz = -Math.cos(k.heading) * k.speed;
    let room = want;
    for (const ahead of [0, b.roomAhead]) {
      const x = k.pos.x + fx * ahead, z = k.pos.z + fz * ahead, y = k.pos.y - k.hopHeight;
      if (!open) {
        const m = track.project(at(x, y, z), h?.s, h?.route);
        if (m.traversal && m.traversal !== 'road' && m.traversal !== 'water') return 0;
        const toward = -Math.cos(m.heading) * nx + Math.sin(m.heading) * nz;
        if (Math.abs(toward) > 0.2) {
          const left = toward > 0, edge = left ? m.left : m.right;
          const drop = !!edge && edge.kind !== 'wall' && edge.kind !== 'verge';
          const gap = m.halfWidth - (left ? m.lateral : -m.lateral) - (drop ? b.dropMargin : b.edgeMargin);
          room = Math.min(room, gap / Math.abs(toward));
        }
      }
      if (room <= 0) return 0;
      const q = at(x + nx * (room + 0.5), y, z + nz * (room + 0.5));
      const w = track.def.water?.length ? track.waterAt?.(q) : null;
      const g = track.groundAt(q, 1.5);
      const wet = !!w && w.drivable && (!g || w.y >= g.y - 0.01) && w.y <= y + 1.5;
      if (wet !== k.onWater) return 0;
      if (!wet && (!g || g.surface === 'void' || g.offroad > 0.3 || g.trickable || (g.launch ?? 0) > 0)) return 0;
      if (Math.abs((wet ? w!.y : g!.y) - y) > 0.5 + ahead * Math.abs(k.speed) * 0.25) return 0;
      if (track.wallAt(q, t.wall.radius) || track.rampAt?.(q)) return 0;
    }
    return room;
  };
}
