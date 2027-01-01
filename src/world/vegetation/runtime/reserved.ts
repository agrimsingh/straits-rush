/** Stretches where overriding species definitions give way to the models they replaced. Pure. */
type XZ = [number, number];

/** Route centrelines of glide 4160–4460, chinatown 1200–1500 and marina 990–1290, held for lookdev. Empty this to release them. */
export const RESERVED: XZ[][] = [
  [[-31, 390], [-81, 357], [-131, 323], [-177, 285], [-202, 269], [-230, 275], [-248, 299], [-263, 325]],
  [[-903, 381], [-806, 496], [-704, 604]],
  [[109, -441], [91, -353], [73, -295], [50, -240], [30, -184], [43, -158]],
];
/** Upper Hokien Street, whose baked canopy shadows and crown reshaping were fitted to the replaced models. */
export const FITTED: XZ[][] = [[[-688.4, -228.8], [-867.7, -328.1]]];
const REACH = 45;

const LINES = [...RESERVED, ...FITTED];
const boxes = LINES.map((l) => [Math.min(...l.map((p) => p[0])) - REACH, Math.min(...l.map((p) => p[1])) - REACH, Math.max(...l.map((p) => p[0])) + REACH, Math.max(...l.map((p) => p[1])) + REACH]);

const freed = new Set<number>();
const spot = (x: number, z: number) => (Math.round(x * 8) + 65536) * 131072 + Math.round(z * 8) + 65536;
/** Let the single tree standing at (x, z) inside a reserved stretch take the overriding model. Returns the undo. */
export function freeSpot(x: number, z: number): () => void {
  const k = spot(Math.fround(x), Math.fround(z));
  freed.add(k);
  return () => { freed.delete(k); };
}

export function reserved(x: number, z: number): boolean {
  if (freed.size && freed.has(spot(Math.fround(x), Math.fround(z)))) return false;
  for (let k = 0; k < LINES.length; k++) {
    const b = boxes[k], l = LINES[k];
    if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) continue;
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], dx = l[i][0] - ax, dz = l[i][1] - az;
      const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
      // Ends are cut square so neighbouring stretches stay free.
      if ((t < 0 && i === 1) || (t > 1 && i === l.length - 1)) continue;
      const c = Math.max(0, Math.min(1, t));
      if ((ax + dx * c - x) ** 2 + (az + dz * c - z) ** 2 < REACH * REACH) return true;
    }
  }
  return false;
}

/** Race tracks where overriding definitions apply. Other race tracks keep the models they replaced. */
export const OVERRIDE_TRACKS: readonly string[] = ['skyline-glide', 'river-run', 'chinatown-sprint', 'marina-night'];
/** Open layouts such as free roam share the city's streets and keep the overrides. */
export const overridesOn = (track: { id: string; layout?: string }) => track.layout === 'open' || OVERRIDE_TRACKS.includes(track.id);
