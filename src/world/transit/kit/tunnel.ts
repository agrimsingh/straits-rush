/** Track wall and tunnel bore geometry. Everything in the bore repeats every TUNNEL_PERIOD metres. */
import { P, setLight, type MeshArrays, type MeshBuf, type Surf } from './mesh';
import { Geo, type V2 } from './train-geo';

export const TUNNEL_PERIOD = 84;
/** Tunnel lamps sit at z = (k + 0.5) * LAMP_GAP. */
export const LAMP_GAP = 14;
/** Length of one lining ring; divides TUNNEL_PERIOD. */
export const RING = 1.5;
export const PAT_BORE = 40, PAT_WALL = 41;
/** How far beyond the modelled length the bore carries on, so its end stays out of sight. */
export const BORE_EXTRA = 120;

const R = 2.75, CY = 1.0, BED = -1.15;
const A0 = -0.3 * Math.PI, A1 = 1.3 * Math.PI;
/** Lamp position in bore coordinates, where +x points away from the platform. */
export const LAMP_AT: V2 = [2.4, 1.68];

export interface TrackSpec { x: number; side: number; y: number; len: number; half: number; chunk: string }
const specs = new WeakMap<object, TrackSpec[]>();
export const trackSpecs = (owner: object) => specs.get(owner) ?? [];

const wallX = (y: number) => Math.sqrt(Math.max(0, R * R - (y - CY) ** 2));
const dark: Surf = { c: 0x1e1f21, r: 0.5 };
const orange: Surf = { c: 0xb8621c, r: 0.5 };
const galv: Surf = { c: 0x9a9ea2, r: 0.45, m: 0.3 };
const red: Surf = { c: 0x9a2a22, r: 0.4 };

/** Four-sided run along z. */
function run(g: Geo, f: Surf, x: number, y: number, r: number, z0: number, z1: number, n = 4) {
  const p: V2[] = Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
  g.sweep(f, p, [z0, z1], 1, { closed: true, soft: -0.5 });
}

/**
 * Dresses the wall of the box section beside the platform and records the track so its bores can be built.
 * Wall uv is (z, height above the floor) in metres.
 */
export function trackWall(owner: { chunks: Map<string, { o: MeshBuf }> }, o: MeshBuf, x: number, side: number, y: number, len: number, half: number, shared = false) {
  let chunk = ''; for (const [k, c] of owner.chunks) if (c.o === o) chunk = k;
  const list = trackSpecs(owner); list.push({ x, side, y, len, half, chunk }); specs.set(owner, list);
  const g = new Geo(), W = x + side * 2.3, X = (d: number) => W - side * d;
  const wall: Surf = { c: 0x7e8080, p: PAT_WALL, r: 0.55 };
  const n = Math.ceil(half), ys = [BED, -0.2, 0.8, 1.8, 2.7, 3.6];
  for (let i = 0; i <= n && !shared; i++) {
    const z = -half + (i / n) * half * 2;
    ys.forEach((h, j) => {
      const k = g.vert(wall, W, y + h, z, -side, 0, 0, z, h);
      if (i && j) { g.triF(k - ys.length - 1, k - ys.length, k); g.triF(k - ys.length - 1, k, k - 1); }
    });
  }
  // ceiling over the track, in the same lining
  const lid: Surf = { ...wall, c: 0x5e6060 }, inner = x - side * 1.7;
  for (let i = 0; i <= n; i++) {
    const z = -half + (i / n) * half * 2;
    [inner, (inner + W) / 2, W].forEach((cx, j) => {
      const k = g.vert(lid, cx, y + 3.6, z, 0, -1, 0, z, 2.3 + Math.abs(cx - inner) * 0.7);
      if (i && j) { g.triF(k - 4, k - 3, k); g.triF(k - 4, k, k - 1); }
    });
  }
  if (shared) { o.copy(g.build(), 0, 0, 0); return; }
  const trays = [0.42, 0.68, 2.45, 2.7];
  trays.forEach((h, i) => {
    g.box(galv, X(0.04), y + h, -half, X(0.3), y + h + 0.03, half);
    run(g, dark, X(0.1), y + h + 0.065, 0.035, -half, half, 6);
    run(g, i === 1 || i === 2 ? orange : dark, X(0.18), y + h + 0.06, 0.03, -half, half, 6);
    run(g, dark, X(0.25), y + h + 0.055, 0.025, -half, half, 6);
  });
  run(g, red, X(0.12), y + 3.15, 0.06, -half, half, 8);
  const back = side > 0 ? 'X' : 'x';
  for (let z = -half + 1.2; z < half - 0.5; z += 2.4) {
    g.box(galv, X(0), y + 0.3, z - 0.025, X(0.04), y + 0.85, z + 0.025, back);
    g.box(galv, X(0), y + 2.35, z - 0.025, X(0.04), y + 2.85, z + 0.025, back);
    for (const h of trays) g.box(galv, X(0.04), y + h - 0.03, z - 0.02, X(0.3), y + h, z + 0.02, back);
  }
  for (let z = -half + 9, i = 0; z < half - 4; z += 14.4, i++) {
    if (i % 2) {
      g.box(red, X(0), y + 1.05, z - 0.25, X(0.2), y + 1.75, z + 0.25, back);
      g.box({ c: 0xd8d8d0, r: 0.5 }, X(0.2), y + 1.5, z - 0.15, X(0.205), y + 1.65, z + 0.15, back);
    } else {
      g.box({ c: 0xa4a6a4, r: 0.45, m: 0.2 }, X(0), y + 1.1, z - 0.4, X(0.22), y + 2.0, z + 0.4, back);
      g.box(dark, X(0.22), y + 1.15, z - 0.006, X(0.225), y + 1.95, z + 0.006, back);
      g.box({ c: 0xd8a018, r: 0.5 }, X(0.22), y + 1.7, z + 0.1, X(0.226), y + 1.85, z + 0.3, back);
      g.box(galv, X(0.05), y + 2.0, z - 0.03, X(0.11), y + 2.45, z + 0.03, back);
    }
  }
  o.copy(g.build(), 0, 0, 0);
}

/**
 * Bore geometry for one track in bore coordinates (+x away from the platform), covering both ends beyond ±half.
 */
export function boreGeometry(half: number, len: number): MeshArrays {
  const g = new Geo(), L = TUNNEL_PERIOD, N = 20, end = len + BORE_EXTRA;
  const arc = (i: number, r = R): V2 => { const a = A0 + ((A1 - A0) * i) / N; return [Math.cos(a) * r, CY + Math.sin(a) * r]; };
  const lining: Surf = { c: 0x85827c, p: PAT_BORE, r: 0.85 };
  const bed: Surf = { c: 0x5c5954, r: 0.9 };
  /** Calls fn for every repeat of offset `o` with spacing `gap` inside [a, b]. */
  const each = (a: number, b: number, o: number, gap: number, fn: (z: number) => void, margin = 1) => {
    for (let k = Math.ceil((a + margin - o) / gap); k * gap + o < b - margin; k++) fn(k * gap + o);
  };
  for (const [a, b] of [[-end, -half], [half, end]]) {
    const base = g.count;
    for (const z of [a, b]) for (let i = 0; i <= N; i++) {
      const [x, y] = arc(i), t = A0 + ((A1 - A0) * i) / N;
      g.vert(lining, x, y, z, -Math.cos(t), -Math.sin(t), 0, z, t * R);
    }
    for (let i = 1; i <= N; i++) { const k = base + N + 1 + i; g.triF(k - N - 2, k - N - 1, k); g.triF(k - N - 2, k, k - 1); }
    const strip = (f: Surf, p: V2[]) => g.sweep(f, p, [a, b], -1);
    strip(bed, [[-1.9, BED], [1.9, BED]]);
    strip({ c: 0x77746e, r: 0.8 }, [[-2.8, -0.1], [-1.9, -0.1], [-1.9, BED]]);
    strip({ c: 0xd0a820, r: 0.6 }, [[-2.04, -0.095], [-1.93, -0.095]]);
    for (const s of [-0.72, 0.72]) strip({ c: 0x8a8580, r: 0.35, m: 0.6 }, [[s - 0.035, BED], [s - 0.035, BED + 0.06], [s + 0.035, BED + 0.06], [s + 0.035, BED]]);
    strip({ c: 0x7a6a48, r: 0.6 }, [[1.4, BED + 0.3], [1.58, BED + 0.3], [1.58, BED + 0.18]]);
    g.rz({ c: 0x000000, r: 1 }, a < 0 ? a : b, -3, 3, -1.5, 4, a < 0 ? 1 : -1);

    // cable bank on the outer wall, at window height
    const bank = [1.0, 1.22, 2.15];
    bank.forEach((y, i) => {
      run(g, i === 1 ? orange : i === 2 ? { c: 0x4a5c6c, r: 0.5 } : dark, wallX(y) - 0.14, y, 0.04, a, b);
      run(g, dark, wallX(y) - 0.25, y, 0.035, a, b);
    });
    run(g, red, wallX(0.45) - 0.2, 0.45, 0.07, a, b, 6);
    // handrail and cables on the walkway side
    run(g, galv, -wallX(0.95) + 0.14, 0.95, 0.028, a, b);
    const inner = [2.1, 2.35];
    inner.forEach((y, i) => run(g, i === 1 ? orange : dark, -wallX(y) + 0.16, y, 0.04, a, b));

    // brackets: a flat arm seen from both sides and end on
    const arm = (tip: number, root: number, y: number, z: number, dir: number) => {
      g.rz(galv, z, tip, root, y - 0.025, y + 0.025, 1); g.rz(galv, z, tip, root, y - 0.025, y + 0.025, -1);
      g.rx(galv, tip, y - 0.025, y + 0.025, z - 0.035, z + 0.035, dir);
    };
    each(a, b, 1.5, 3, (z) => {
      for (const y of bank) arm(wallX(y) - 0.34, wallX(y) + 0.02, y - 0.055, z, -1);
      g.box(galv, wallX(1.1) - 0.08, 0.85, z - 0.04, wallX(1.1) + 0.1, 1.3, z + 0.04, 'XyY');
      arm(-wallX(0.95) + 0.14, -wallX(0.95) - 0.02, 0.95, z, 1);
      for (const y of inner) arm(-wallX(y) + 0.24, -wallX(y) - 0.02, y - 0.055, z, 1);
    }, 0.2);

    each(a, b, 0.75, 6, (z) => g.q({ c: 0xd8d0b0, r: 0.6 }, [-wallX(0.3) + 0.03, 0.3, z - 0.12], [-wallX(0.3) + 0.03, 0.3, z + 0.12], [-wallX(0.8) + 0.03, 0.8, z + 0.12], [-wallX(0.8) + 0.03, 0.8, z - 0.12], [1, 0, 0]), 0.3);
    // smaller lamps over the walkway, midway between the main ones
    each(a, b, 0, LAMP_GAP, (z) => {
      g.box(galv, -2.7, 1.6, z - 0.4, -2.5, 1.76, z + 0.4, 'x');
      g.box({ c: 0xfff0dc, p: P.glow, e: 3.5 }, -2.5, 1.63, z - 0.35, -2.44, 1.73, z + 0.35, 'x');
    });
    each(a, b, LAMP_GAP / 2, LAMP_GAP, (z) => {
      const [lx, ly] = LAMP_AT;
      g.box(galv, lx + 0.02, ly - 0.1, z - 0.75, lx + 0.3, ly + 0.1, z + 0.75, 'X');
      g.box({ c: 0xffe4c0, p: P.glow, e: 5 }, lx - 0.1, ly - 0.08, z - 0.65, lx + 0.08, ly + 0.04, z + 0.65);
      // distance marker on the walkway wall
      const mx = -wallX(1.5);
      g.box({ c: 0xe0e0d8, r: 0.5 }, mx - 0.05, 1.35, z + 3, mx + 0.1, 1.65, z + 3.45, 'x');
      g.rx(dark, mx + 0.105, 1.46, 1.54, z + 3.1, z + 3.35, 1);
    }, 4);

    // sparser features, once or twice per period
    each(a, b, 26, L / 2, (z) => {
      const x = -wallX(1.5);
      g.box({ c: 0xa8adb0, r: 0.45, m: 0.2 }, x - 0.1, 1.15, z - 0.5, x + 0.32, 1.9, z + 0.5, 'x');
      g.rx({ c: 0xd8a018, r: 0.5 }, x + 0.325, 1.62, 1.8, z - 0.2, z + 0.2, 1);
      g.rx(dark, x + 0.325, 1.2, 1.85, z - 0.01, z + 0.01, 1);
    });
    each(a, b, 12, L / 2, (z) => {
      g.box({ c: 0x30d070, p: P.glow, e: 1.8 }, -wallX(1.8) - 0.05, 1.75, z - 0.3, -wallX(1.8) + 0.16, 1.92, z + 0.3, 'x');
      g.box(red, wallX(1.6) - 0.3, 1.35, z - 0.3, wallX(1.6) + 0.05, 1.95, z + 0.3, 'X');
      g.rx({ c: 0xe0e0d8, r: 0.5 }, wallX(1.6) - 0.305, 1.7, 1.85, z - 0.18, z + 0.18, -1);
    });
    each(a, b, 40, L, (z) => g.box({ c: 0x3060ff, p: P.glow, e: 3 }, wallX(1.65) - 0.25, 1.58, z, wallX(1.65) + 0.05, 1.72, z + 0.2));
    each(a, b, 75, L, (z) => {
      g.box(dark, wallX(1.7) - 0.5, 1.4, z, wallX(1.7) - 0.25, 1.95, z + 0.2);
      g.box({ c: 0x40ff80, p: P.glow, e: 4 }, wallX(1.7) - 0.52, 1.73, z - 0.02, wallX(1.7) - 0.31, 1.86, z + 0.22);
    });
    // expansion joint bands
    each(a, b, 21, L / 2, (z) => {
      for (let i = 0; i < N; i++) {
        const [ax, ay] = arc(i, R - 0.03), [bx, by] = arc(i + 1, R - 0.03);
        g.q({ c: 0x403e3a, r: 0.8 }, [ax, ay, z - 0.2], [bx, by, z - 0.2], [bx, by, z + 0.2], [ax, ay, z + 0.2], [-ax, CY - ay, 0]);
      }
    });
  }
  const m = g.build();
  for (let i = 0; i < m.pos.length / 3; i++) setLight(m, i, 1, 1, 1, 1);
  return m;
}
