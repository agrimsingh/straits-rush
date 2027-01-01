// Night occupancy of Capital Tower's offices, shared by every LOD.
// Fitted to night photos from 2023 and 2025: about a third of the offices lit in short broken rows of neutral white,
// with the light gathered in a thin band under each ceiling.

const F = 4.25;
/** Width in metres of one lighting module: two panes. */
export const MOD = 3;
const COLS = 20, HALF = (COLS * MOD) / 2;

export const NIGHT = {
  /** Share of modules lit on the lower shaft, the middle shaft and the glass top. */
  low: 0.3, mid: 0.36, top: 0.4,
  /** Level of a fully lit module. */
  level: 0.55,
  /** Faint spill in unlit glass. */
  rest: 0.008,
};

const h = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
export const floorAt = (y: number) => Math.floor(y / F + 0.3);

/** Floor ranges of the three office zones. */
const ZONES: [number, number, keyof typeof NIGHT][] = [[4, 21, 'low'], [21, 37, 'mid'], [37, 53, 'top']];

/** Relative activity of successive floors: tenants light one to three floors together. */
const PROFILE = [0.3, 1.8, 1.5, 0.5, 0.15, 1.3, 0.4, 2.0, 1.6, 1.1, 0.2, 0.6, 1.7, 0.3, 0.2, 1.4, 1.9, 0.5, 1.0, 0.25, 1.6, 0.4, 1.2];
const SHIFT = [3, 11, 17, 6];

type Row = Float32Array;
const rows = new Map<number, Row>();

function build(side: number, z: number) {
  const [a, b, key] = ZONES[z], want = NIGHT[key];
  const act: number[] = [];
  for (let fl = a; fl < b; fl++) act.push(PROFILE[(fl + SHIFT[side] + z * 5) % PROFILE.length]);
  const mean = act.reduce((s, v) => s + v, 0) / act.length;
  let centre = h(side, z, 1) * COLS;
  for (let fl = a; fl < b; fl++) {
    const row = new Float32Array(COLS), target = Math.round(Math.min(0.8, (want * act[fl - a]) / mean) * COLS);
    // neighbouring floors of one tenant light roughly the same stretch
    if (act[fl - a] < 0.8 || h(fl, side, 2) < 0.35) centre = h(fl, side, 3) * COLS; else centre += (h(fl, side, 4) - 0.5) * 4;
    let n = 0;
    for (let i = 0; n < target && i < 60; i++) {
      const spread = i === 0 ? 2 : 5 + i * 1.5;
      const start = Math.floor(centre + (h(fl, side * 97 + i, 5) - 0.5) * 2 * spread);
      const len = Math.min(target - n, 1 + Math.floor(h(fl, side * 89 + i, 6) * (target > 7 ? 4.2 : 2.8)));
      const lv = [0.6, 0.8, 1, 1.15][Math.floor(h(fl, side * 83 + i, 7) * 4)];
      for (let j = 0; j < len; j++) {
        const c = (((start + j) % COLS) + COLS) % COLS;
        if (row[c] > 0) continue;
        row[c] = lv; n++;
      }
    }
    rows.set(side * 100 + fl, row);
  }
}
for (let s = 0; s < 4; s++) for (let z = 0; z < 3; z++) build(s, z);

const rowOf = (side: number, fl: number): Row => rows.get((side & 3) * 100 + Math.min(52, Math.max(4, fl)))!;
const colOf = (u: number) => Math.min(COLS - 1, Math.max(0, Math.floor((u + HALF) / MOD)));

/** Relative light of the module at `u` metres along a face on floor `fl`; 0 when off. */
export const moduleAt = (side: number, fl: number, u: number) => rowOf(side, fl)[colOf(u)];

/** Share of modules lit and their mean relative level over a span of one floor. */
export function spanAt(side: number, fl: number, u0: number, u1: number): [number, number] {
  const n = Math.max(1, Math.round((u1 - u0) / MOD)); let on = 0, sum = 0;
  for (let i = 0; i < n; i++) { const v = moduleAt(side, fl, u0 + ((i + 0.5) * (u1 - u0)) / n); if (v > 0) { on++; sum += v; } }
  return [on / n, on ? sum / on : 0];
}

/** Neutral to slightly cool white, one temperature per tenant. */
export const kelvinAt = (side: number, fl: number) => [6600, 7400, 8200, 7000, 9000][Math.floor(h(Math.floor(fl / 3), side, 21) * 5)];

/** Side index from a world-space outward normal. */
export const sideOf = (nx: number, nz: number) => (Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 0 : 1) : nz > 0 ? 2 : 3);
