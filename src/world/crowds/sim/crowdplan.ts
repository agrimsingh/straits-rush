/** Where along a route the crowd gathers thickest, and where corner signs hide it. */
import { hash01, inRing, segDist2 } from './geom';

interface V { x: number; y: number; z: number }
interface Route { length: number; loop: boolean; sampleAt(s: number): { center: V; tangent: V; curvature?: number; traversal?: string } }

export interface Hotspot { s: number; half: number; /** Side that draws the crowd; 0 for both. */ side: number }

/** The start and a handful of the sharpest corners, spread around the lap. */
export function crowdHotspots(rt: Route): Hotspot[] {
  const L = rt.length, out: Hotspot[] = [{ s: 70, half: 70, side: 0 }];
  if (!(L > 300)) return out;
  const at = (s: number) => rt.sampleAt(rt.loop ? ((s % L) + L) % L : Math.max(0, Math.min(L, s)));
  const gap = (a: number, b: number) => { const d = Math.abs(a - b); return rt.loop ? Math.min(d, L - d) : d; };
  const cand: { s: number; k: number; side: number }[] = [];
  const N = Math.floor(L / 10), c: number[] = [];
  for (let i = 0; i < N; i++) { const q = at(i * 10); c.push(q.traversal && q.traversal !== 'road' ? 0 : q.curvature ?? 0); }
  for (let i = 0; i < N; i++) {
    const k = Math.abs(c[i]);
    if (k < 0.012) continue;
    let peak = true, turn = 0;
    for (let j = -5; j <= 5; j++) {
      const m = rt.loop ? c[(i + j + N) % N] : c[i + j] ?? 0;
      if (Math.abs(m) > k || (j < 0 && Math.abs(m) === k)) peak = false;
      turn += Math.abs(m) * 10;
    }
    // The first corner after the start draws the biggest crowd.
    if (peak) cand.push({ s: i * 10, k: Math.min(turn, 1.6) + hash01(i * 71) * 0.3, side: c[i] > 0 ? -1 : 1 });
  }
  const first = cand.find((q) => q.s > 220); if (first && first.s < 800) first.k += 5;
  cand.sort((a, b) => b.k - a.k);
  const want = Math.max(4, Math.min(9, Math.round(L / 450)));
  for (const q of cand) {
    if (out.length > want) break;
    if (out.some((h) => gap(h.s, q.s) < (h.side ? Math.max(160, L / (want * 3)) : 150))) continue;
    out.push({ s: q.s, half: 30, side: q.side });
  }
  return out;
}

export function hotspotAt(list: Hotspot[], rt: { length: number; loop: boolean }, s: number): Hotspot | null {
  for (const h of list) {
    let d = Math.abs(h.s - s);
    if (rt.loop) d = Math.min(d % rt.length, rt.length - (d % rt.length));
    if (d <= h.half) return h;
  }
  return null;
}

interface Board { x: number; y: number; z: number; ax: number; az: number; half: number }

/** Corner boards read from the kit's sign faces: wide, low quads of four to one. */
export class SignShadow {
  private grid = new Map<number, Board[]>();
  count = 0;
  private static key(x: number, z: number) { return Math.floor(x / 16) * 65536 + Math.floor(z / 16); }
  add(ax: number, y: number, az: number, bx: number, bz: number) {
    const w = Math.hypot(bx - ax, bz - az);
    if (w < 0.5) return;
    const b: Board = { x: (ax + bx) / 2, y, z: (az + bz) / 2, ax: (bx - ax) / w, az: (bz - az) / w, half: w / 2 };
    this.count++;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const k = SignShadow.key(b.x + i * 16, b.z + j * 16), l = this.grid.get(k);
      if (l) l.push(b); else this.grid.set(k, [b]);
    }
  }
  /** Scan indexed quads laid out as bottom left, bottom right, top right, top left. */
  addQuads(pos: ArrayLike<number>, idx: ArrayLike<number> | null) {
    if (!idx) return;
    for (let t = 0; t + 5 < idx.length; t += 3) {
      const a = idx[t];
      if (idx[t + 1] !== a + 1 || idx[t + 2] !== a + 2 || idx[t + 3] !== a || idx[t + 5] !== a + 3) continue;
      t += 3;
      const i = a * 3, w = Math.hypot(pos[i + 3] - pos[i], pos[i + 5] - pos[i + 2]), h = pos[i + 7] - pos[i + 1];
      if (w < 3 || w > 6.5 || h < 0.7 || Math.abs(w / h - 4) > 0.15) continue;
      this.add(pos[i], pos[i + 1], pos[i + 2], pos[i + 3], pos[i + 5]);
    }
  }
  /** True where a board stands between a person and the track. (ox, oz) points away from the track. */
  hides(x: number, y: number, z: number, ox: number, oz: number) {
    const l = this.grid.get(SignShadow.key(x, z));
    if (!l) return false;
    for (const b of l) {
      const rx = x - b.x, rz = z - b.z;
      if (b.y - y > 3.5 || y - b.y > 2) continue;
      const back = rx * ox + rz * oz;
      if (back < -1 || back > 10) continue;
      // Behind the board as seen from the track, or straight behind its face.
      const across = Math.abs(rx * oz - rz * ox), reach = Math.abs(b.ax * oz - b.az * ox) * b.half;
      if (across < Math.max(reach, b.half * 0.7) + 0.6) return true;
      if (back < 8 && Math.abs(rx * b.ax + rz * b.az) < b.half + 0.5) return true;
    }
    return false;
  }
}

interface Placed {
  id: string; owner: string; inRaces?: boolean; parent?: unknown;
  spots?: readonly { pos: V }[]; paths?: readonly { points: readonly V[]; width?: number }[]; areas?: readonly { ring: ReadonlyArray<readonly [number, number]>; y: number }[];
}
/** Groups other teams author for a race. The kit's own areas are handled where onlookers are derived. */
export const authored = (g: Placed) => !!g && g.inRaces === true && !g.parent && g.owner !== 'tracks' && g.owner !== 'crowds';

/** Ground claimed by authored groups, which derived spectators leave to them. */
export function claimedBy(groups: Iterable<Placed>): ((x: number, y: number, z: number) => boolean) | null {
  const R = 4, C = 16, grid = new Map<number, number[]>(), areas: { ring: ReadonlyArray<readonly [number, number]>; y: number; b: number[] }[] = [];
  const key = (i: number, j: number) => i * 65536 + j;
  const seg = (a: V, b: V, r: number) => {
    for (let i = Math.floor((Math.min(a.x, b.x) - r) / C); i <= Math.floor((Math.max(a.x, b.x) + r) / C); i++)
      for (let j = Math.floor((Math.min(a.z, b.z) - r) / C); j <= Math.floor((Math.max(a.z, b.z) + r) / C); j++) {
        const k = key(i, j); let l = grid.get(k); if (!l) grid.set(k, (l = []));
        l.push(a.x, a.y, a.z, b.x, b.z, r);
      }
  };
  for (const g of groups) {
    for (const s of g.spots ?? []) if (s?.pos) seg(s.pos, s.pos, R);
    for (const p of g.paths ?? []) for (let i = 1; i < (p.points?.length ?? 0); i++) seg(p.points[i - 1], p.points[i], (p.width ?? 2) / 2 + 1.5);
    for (const a of g.areas ?? []) if (a.ring?.length > 2) {
      const xs = a.ring.map((q) => q[0]), zs = a.ring.map((q) => q[1]);
      areas.push({ ring: a.ring, y: a.y, b: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] });
    }
  }
  if (!grid.size && !areas.length) return null;
  return (x, y, z) => {
    const l = grid.get(key(Math.floor(x / C), Math.floor(z / C)));
    if (l) for (let i = 0; i < l.length; i += 6) if (Math.abs(l[i + 1] - y) < 4 && segDist2(x, z, l[i], l[i + 2], l[i + 3], l[i + 4]) < l[i + 5] ** 2) return true;
    for (const a of areas) if (x > a.b[0] && x < a.b[2] && z > a.b[1] && z < a.b[3] && Math.abs(a.y - y) < 4 && inRing(x, z, a.ring)) return true;
    return false;
  };
}
