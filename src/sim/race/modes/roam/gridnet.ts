// A synthetic street grid for tests of the city generator.
import { headingFrom, wrapAngle } from '../../../../core/math';
import type { EdgeLike, LaneLike, Pose3, RoadsSource } from './network';

interface Seg { ax: number; az: number; bx: number; bz: number }

/** `n` by `m` blocks of two-way streets, split into districts along x. */
export function gridRoads(n = 12, m = 12, gap = 150, districts = ['west-side', 'east-side'], x0 = -900, z0 = -900): RoadsSource {
  const lanes: LaneLike[] = [], segs: Seg[] = [], edges: EdgeLike[] = [];
  const into = new Map<string, number[]>(), out = new Map<string, number[]>();
  const add = (key: string, map: Map<string, number[]>, id: number) => (map.get(key) ?? map.set(key, []).get(key)!).push(id);
  const lane = (s: Seg, edge: number, kind: string, dir: number, turn = 'through') => {
    const id = lanes.length;
    lanes.push({ id, kind, edge, dir, index: 0, length: Math.hypot(s.bx - s.ax, s.bz - s.az), width: 8, turn, roadKind: 'primary', grade: 'ground', restricted: false, next: [] });
    segs.push(s);
    return id;
  };
  const street = (i: number, j: number, k: number, l: number, name: string) => {
    const e = edges.length, ax = x0 + i * gap, az = z0 + j * gap, bx = x0 + k * gap, bz = z0 + l * gap, ux = (bx - ax) / gap, uz = (bz - az) / gap;
    edges.push({ id: e, name, width: 16, district: districts[Math.min(districts.length - 1, Math.floor((i / (n + 1)) * districts.length))] });
    for (const dir of [1, -1]) {
      const [sx, sz, ex, ez] = dir > 0 ? [ax, az, bx, bz] : [bx, bz, ax, az], dx = ux * dir, dz = uz * dir, ox = dz * 4, oz = -dx * 4;
      const id = lane({ ax: sx + dx * 10 + ox, az: sz + dz * 10 + oz, bx: ex - dx * 10 + ox, bz: ez - dz * 10 + oz }, e, 'lane', dir);
      add(dir > 0 ? `${i},${j}` : `${k},${l}`, out, id); add(dir > 0 ? `${k},${l}` : `${i},${j}`, into, id);
    }
  };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (i < n) street(i, j, i + 1, j, `Row${j} Road`);
    if (j < m) street(i, j, i, j + 1, `Col${i} Street`);
  }
  const hd = (s: Seg) => headingFrom(s.bx - s.ax, s.bz - s.az);
  for (const [key, ins] of into) for (const a of ins) for (const b of out.get(key) ?? []) {
    if (lanes[a].edge === lanes[b].edge) continue;
    const t = wrapAngle(hd(segs[b]) - hd(segs[a]));
    const c = lane({ ax: segs[a].bx, az: segs[a].bz, bx: segs[b].ax, bz: segs[b].az }, lanes[a].edge, 'connector', 0, Math.abs(t) < 0.5 ? 'through' : t > 0 ? 'left' : 'right');
    (lanes[a].next as number[]).push(c); lanes[c].next = [b];
  }
  const sample = (id: number, s: number, lat = 0): Pose3 => {
    const q = segs[id], L = lanes[id].length, u = Math.max(0, Math.min(1, s / L)), dx = (q.bx - q.ax) / L, dz = (q.bz - q.az) / L;
    return { x: q.ax + (q.bx - q.ax) * u + dz * lat, y: 0, z: q.az + (q.bz - q.az) * u - dx * lat, heading: headingFrom(dx, dz) };
  };
  return {
    edge: (id) => edges[id],
    laneGraph: {
      lanes, sample,
      nearest(x, z, o) {
        let best: (Pose3 & { lane: number; s: number; dist: number }) | null = null;
        for (const l of lanes) {
          if (l.kind !== 'lane') continue;
          const q = segs[l.id], dx = q.bx - q.ax, dz = q.bz - q.az, u = Math.max(0, Math.min(1, ((x - q.ax) * dx + (z - q.az) * dz) / (l.length * l.length)));
          const d = Math.hypot(x - q.ax - dx * u, z - q.az - dz * u);
          if (d > (o.maxDist ?? 50) || (best && d >= best.dist) || (o.filter && !o.filter(l))) continue;
          best = { ...sample(l.id, u * l.length), lane: l.id, s: u * l.length, dist: d };
        }
        return best;
      },
    },
  };
}
