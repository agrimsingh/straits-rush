/** Where spectators stand, read from the live crowd so planting keeps around them. */

interface FanSet { n: number; x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number> }
interface Fans { sets?: Map<string, FanSet>; defs?(): Iterable<{ id: string; spots?: { pos: { x: number; y: number; z: number } }[] }> }
export type Box = [number, number, number, number];

const fans = () => (globalThis as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;
const G = 4, key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;

/** Changes whenever spectator groups are added, dropped or laid out again. */
export function crowdStamp() {
  const F = fans();
  if (!F?.sets) return '';
  let n = 0;
  for (const s of F.sets.values()) n += s.n;
  return `${F.sets.size}:${n}`;
}

export class Crowd {
  private grid = new Map<number, number[]>();
  count = 0;

  constructor(b: Box) {
    const F = fans();
    if (!F?.sets) return;
    const add = (x: number, y: number, z: number) => {
      if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) return;
      const k = key(Math.floor(x / G), Math.floor(z / G)), l = this.grid.get(k);
      if (l) l.push(x, y, z); else this.grid.set(k, [x, y, z]);
      this.count++;
    };
    for (const s of F.sets.values()) for (let i = 0; i < s.n; i++) add(s.x[i], s.y[i], s.z[i]);
    // Groups announced but not laid out yet.
    if (F.defs) for (const d of F.defs()) if (!F.sets.has(d.id)) for (const q of d.spots ?? []) add(q.pos.x, q.pos.y, q.pos.z);
  }

  /** Whether a spectator stands within `r` metres. */
  near(x: number, y: number, z: number, r: number) {
    for (let i = Math.floor((x - r) / G); i <= Math.floor((x + r) / G); i++) for (let j = Math.floor((z - r) / G); j <= Math.floor((z + r) / G); j++) {
      const l = this.grid.get(key(i, j));
      if (l) for (let k = 0; k < l.length; k += 3) if ((l[k] - x) ** 2 + (l[k + 2] - z) ** 2 < r * r && Math.abs(l[k + 1] - y) < 3) return true;
    }
    return false;
  }
}
