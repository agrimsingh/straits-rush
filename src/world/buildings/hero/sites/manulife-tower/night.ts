// Which offices of Manulife Tower are lit after dusk, read from night photographs taken on Cross Street and Cecil Street.

/**
 * One entry per office floor, lowest first: [from, to, level] along the south-east corner seen from the track.
 * 0 is the far end of the Cross Street face, 0.4 to 0.55 the south chamfer, and 1 the far end of the Cecil Street face.
 */
type Run = [number, number, number];
const SEEN: Run[][] = [
  [[0.84, 1, 0.6]],
  [[0.47, 1, 0.9]],
  [[0.4, 0.52, 0.7], [0.85, 1, 0.8]],
  [[0.1, 0.3, 0.7], [0.56, 0.68, 0.6]],
  [[0.7, 0.95, 0.7], [0.25, 0.4, 0.6]],
  [[0.4, 1, 0.85]],
  [[0.6, 0.9, 0.7], [0.15, 0.35, 0.6]],
  [[0.4, 0.9, 0.9]],
  [[0.4, 0.75, 0.85], [0.05, 0.2, 0.6]],
  [[0.44, 0.52, 0.6], [0.6, 1, 0.75]],
  [[0.4, 0.85, 0.9]],
  [[0.62, 0.8, 0.5]],
  [[0.15, 0.4, 0.7]],
  [[0.45, 1, 0.8]],
  [[0.4, 0.7, 0.7], [0.8, 1, 0.6]],
  [],
  [[0.2, 0.55, 0.75], [0.7, 0.95, 0.7]],
  [[0.4, 1, 0.85]],
  [[0.55, 0.9, 0.7], [0, 0.25, 0.6]],
  [[0.4, 0.8, 0.8]],
  [[0.1, 0.6, 0.7]],
  [[0.5, 1, 0.85]],
  [[0.3, 0.75, 0.7]],
  [[0.45, 0.6, 0.5]],
];

const hash = (a: number, b: number, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
export { hash };

/** Position of a point on face `fi` along the run of faces the photographs cover. Unseen faces reuse it shifted. */
function along(fi: number, u: number) {
  if (fi === 0) return u * 0.4;
  if (fi === 1) return 0.4 + u * 0.15;
  if (fi === 2) return 0.55 + u * 0.45;
  return (0.13 * fi + u * (fi % 2 ? 0.15 : 0.42)) % 1;
}

/** Light level 0..1 of the office at `u` (0..1) across face `fi` on floor `i`. */
export function occupancy(fi: number, i: number, u: number): number {
  const row = SEEN[fi <= 2 ? i : (i + 5 * fi) % 23] ?? [], x = along(fi, u);
  for (const [a, b, l] of row) if (x >= a && x <= b) return l;
  return 0;
}

/** Cool white office lighting, with the odd warmer tenant. */
export const kelvinOf = (fi: number, i: number) => (hash(fi > 2 ? 1 : 0, i, 7) < 0.1 ? 5000 : 6200 + Math.floor(hash(i, 3) * 4) * 400);
