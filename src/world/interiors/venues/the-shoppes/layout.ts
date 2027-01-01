// Pure plan and section of the galleria. Shared by geometry, lighting and collision.
import { F0, F1 } from './frame';
export { F0, F1 };

export type P2 = [number, number];
export const RISE = F1 - F0;
export const SLAB = 0.72;

// ---- footprint ----
/** Outer limits of the built interior. */
export const XW = -16.15, XE = 15.45;
/** Landmark glazing on the promenade side and the ring edge on the Bayfront side. */
export const GLASS: [P2, P2] = [[-30.95, 29.04], [12.51, 2.78]];
export const GLASS_BAYS = 8;
const gk = (GLASS[1][1] - GLASS[0][1]) / (GLASS[1][0] - GLASS[0][0]);
export const glassZ = (x: number) => GLASS[0][1] + gk * (x - GLASS[0][0]);
/** Inner curtain walls. */
export const FRONT_K = gk, BACK_K = (120.78 - 128.25) / (15.93 + 16.39);
/** Chamfer where the promenade glazing turns back along the casino side. */
export const CHAMFER = 21.2;
export const frontZ = (x: number) => Math.max(glassZ(x) + 1.1, x * 2.05 - CHAMFER);
export const backZ = (x: number) => 128.25 + BACK_K * (x + 16.39) - 0.75;

// ---- section ----
/** Shop front lines: column side (-x) and glazed vault side (+x). */
export const FC = -11.0, FV = 11.0;
export const DEPTH_C = FC - XW - 0.1, DEPTH_V = XE - FV - 0.1;
export const SHOP0 = RISE - SLAB, SHOP1_C = 4.1, SHOP1_V = 3.5;
/**
 * Upper section. The landmark shell ends at TOP, so everything above KNEE is modelled at its apparent
 * height and drawn with its depth folded into the band between KNEE and TOP (see `foldY`).
 */
export const F2 = F1 + SHOP1_C + 0.7, KNEE = F2, FOLD = 12.9, HIGH = 23;
/** Third gallery: shopfront line, shop height and the curve of its balcony edge. */
export const FC2 = -13.8, SHOP2 = 4.2;
export const EDGE2 = [-9.7, 0.7, 70, 1.0];
export const edge2 = (z: number) => EDGE2[0] + EDGE2[1] * Math.sin((z / EDGE2[2]) * Math.PI * 2 + EDGE2[3]);
/** Tall quarter-elliptical glazed vault springing above the upper shops. */
export const CROWN = 21.5;
export const VAULT = { cx: -3.0, cy: F2, rx: 17.6, ry: CROWN - F2 };
export const vaultAt = (t: number): P2 => [VAULT.cx + VAULT.rx * Math.cos(t * Math.PI / 2), VAULT.cy + VAULT.ry * Math.sin(t * Math.PI / 2)];
/** In front of this station the upper deck runs out under the vault; behind it a row of shops stands beneath the glass. */
export const GALLERY_END = 66, GALLERY_X = 13.6, DEPTH_V1 = 3.1;
/** Curved slatted ceiling from the crown down to the column line. */
export const CEIL_X = FC2 - 0.3;
export const ceilY = (x: number) => { const u = (VAULT.cx - x) / (VAULT.cx - CEIL_X); return CROWN - 0.02 - 4.2 * u * u - 0.3 * u; };
export function roofY(x: number) {
  if (x >= VAULT.cx) { const u = Math.min(1, (x - VAULT.cx) / VAULT.rx); return VAULT.cy + VAULT.ry * Math.sqrt(1 - u * u); }
  return x >= CEIL_X ? ceilY(x) : F2 + SHOP2;
}
/** Height at which a point modelled at y is stored in depth for a camera at height c. */
export function foldY(y: number, c: number) {
  if (y <= KNEE) return y;
  const k = KNEE - c, m = FOLD - c, h = HIGH - c, a = (1 / k - 1 / m) / (1 / k - 1 / h);
  return c + 1 / (a / (y - c) + (1 - a) / k);
}
export const RIB = 1.5, BAY = 9, PURLINS = 28;
/** Share of the vault arc, measured from the springing, above which louvres hang. */
export const LOUVRE = 0.68;
/** Structural grid starts here. */
export const Z_GRID = 39;

// ---- voids in the upper deck ----
export interface Void { z0: number; z1: number; c: (z: number) => number; v: (z: number) => number; r: number; /** Edge waves [mid, amp, period, phase] on the c and v sides. */ w?: number[][] }
const wave = (z: number, p: number, ph: number) => Math.sin((z / p) * Math.PI * 2 + ph);
const mk = (z0: number, z1: number, w: number[][]): Void => { const [c, v] = w.map(([m, a, p, ph]) => (z: number) => m + a * wave(z, p, ph)); return { z0, z1, r: 3, c, v, w }; };
export const VOIDS: Void[] = [
  mk(40, 74, [[-5.4, 0.7, 44, 0.4], [6.0, 0.5, 46, 2.0]]),
  mk(79.5, 110, [[-5.6, 0.6, 44, 2.4 - (74 / 44) * Math.PI * 2], [5.9, 0.5, 46, 2.0]]),
];
const inset = (d: Void, z: number) => { const e = Math.min(z - d.z0, d.z1 - z); if (e >= d.r) return 0; const q = d.r - e; return d.r - Math.sqrt(Math.max(0, d.r * d.r - q * q)); };
export const voidC = (d: Void, z: number) => d.c(z) + inset(d, z);
export const voidV = (d: Void, z: number) => d.v(z) - inset(d, z);
export function inVoid(x: number, z: number) {
  for (const d of VOIDS) if (z > d.z0 && z < d.z1 && x > voidC(d, z) && x < voidV(d, z)) return true;
  return false;
}
/** Signed-ish distance into the void (positive inside), coarse. */
export function voidDepth(x: number, z: number) {
  let best = -99;
  for (const d of VOIDS) {
    const zz = Math.min(d.z1, Math.max(d.z0, z));
    const dx = Math.min(x - voidC(d, zz), voidV(d, zz) - x), dz = Math.min(z - d.z0, d.z1 - z);
    const v = dx > 0 && dz > 0 ? Math.min(dx, dz) : -Math.hypot(Math.max(0, -dx), Math.max(0, -dz));
    if (v > best) best = v;
  }
  return best;
}

// ---- escalators ----
export const LANE = 1.2, PITCH = 1.9, FLAT = 0.7, EASE = 1.2, RUN = RISE / Math.tan(Math.PI / 6), ELEN = RUN + EASE + FLAT * 2;
export const ESC_SPEED = 0.75;
export interface Escalator { x: number; zTop: number; dir: 1 | -1; up: boolean }
const pair = (x: number, zTop: number, dir: 1 | -1): Escalator[] => [
  { x: x - (PITCH / 2) * dir, zTop, dir, up: true }, { x: x + (PITCH / 2) * dir, zTop, dir, up: false },
];
/** Top landings sit on deck edges. */
export const ESCALATORS: Escalator[] = [...pair(1.6, 74, 1), ...pair(-0.6, 110, 1)];
export const escBase = (e: Escalator) => e.zTop - e.dir * ELEN;
/** Height of the step line at distance s from the bottom edge. */
export function escY(s: number) {
  const b = EASE, k = RISE / RUN, u = s - FLAT, T = RUN + b;
  if (u <= 0) return F0;
  if (u >= T) return F1;
  if (u < b) return F0 + (k * u * u) / (2 * b);
  if (u > RUN) { const w = T - u; return F1 - (k * w * w) / (2 * b); }
  return F0 + k * (u - b / 2);
}
export const escS = (e: Escalator, z: number) => (z - escBase(e)) * e.dir;
export function voidOutline(d: Void, step = 1): P2[] {
  const zs: number[] = [];
  const n = 10;
  for (let i = 0; i <= n; i++) zs.push(d.z0 + d.r * (1 - Math.cos((i / n) * Math.PI / 2)));
  const m = Math.max(1, Math.round((d.z1 - d.z0 - 2 * d.r) / step));
  for (let i = 1; i < m; i++) zs.push(d.z0 + d.r + ((d.z1 - d.z0 - 2 * d.r) * i) / m);
  for (let i = n; i >= 0; i--) zs.push(d.z1 - d.r * (1 - Math.cos((i / n) * Math.PI / 2)));
  return [...zs.map((z): P2 => [voidV(d, z), z]), ...zs.reverse().map((z): P2 => [voidC(d, z), z])];
}

// ---- entrances ----
/** `sill` is the distance outside the wall where the ramp down to the street starts; `reach` ends the apron. */
export interface Door { id: string; x: number; z: number; out: P2; half: number; sill: number; reach: number }
const norm = (x: number, z: number): P2 => { const l = Math.hypot(x, z); return [x / l, z / l]; };
const bayX = (k: number) => GLASS[0][0] + ((GLASS[1][0] - GLASS[0][0]) * (k + 0.5)) / GLASS_BAYS;
const fOut = norm(FRONT_K, -1), bOut = norm(-BACK_K, 1);
export const DOORS: Door[] = [
  ...[4, 5].map((k): Door => ({ id: 'shoppes-main', x: bayX(k), z: frontZ(bayX(k)), out: fOut, half: 1.7, sill: 0.4, reach: 3.5 })),
  { id: 'shoppes-bayfront', x: 2.5, z: backZ(2.5), out: bOut, half: 2.2, sill: 1.2, reach: 4 },
];
/** Along-wall and outward offsets from a door. */
export function doorLocal(d: Door, x: number, z: number): P2 {
  const dx = x - d.x, dz = z - d.z;
  return [dx * d.out[1] - dz * d.out[0], dx * d.out[0] + dz * d.out[1]];
}

// ---- shop slots ----
export interface Slot { side: -1 | 1; level: 0 | 1; z0: number; z1: number; x: number; y: number; depth: number; h: number; open: boolean; /** Half width of the walk-in opening. */ gap: number }
function run(side: -1 | 1, level: 0 | 1, z0: number, widths: number[], open: number[], wide = false): Slot[] {
  let z = z0;
  return widths.map((w, i) => {
    const s: Slot = { side, level, z0: z, z1: z + w, x: side < 0 ? FC : FV, y: level ? F1 : F0, depth: side < 0 ? DEPTH_C : level ? DEPTH_V1 : DEPTH_V,
      h: level ? (side < 0 ? SHOP1_C : SHOP1_V) : SHOP0, open: open.includes(i), gap: wide ? w / 2 - PIER : OPEN_HALF };
    z += w; return s;
  });
}
/** Half width of the opening of walk-in bays, and the solid pier at each end of a bay. */
export const OPEN_HALF = 1.8, PIER = 0.55, INSET = 0.25;
export const SLOTS: Slot[] = [
  ...run(-1, 0, 30, [9, 9, 13.5, 9, 9, 13.5, 9, 9, 9], [2, 3, 5, 8]),
  ...run(1, 0, 12, [9, 9, 9, 13.5, 9, 9, 9, 13.5, 9, 9], [3, 4, 7]),
  ...run(-1, 1, 30, [9, 9, 13.5, 9, 13.5, 9, 9, 9], [2, 4, 5]),
  ...run(1, 1, GALLERY_END, [9, 9, 9, 9, 9], [2, 4], true),
];

export const ESC_HALF = PITCH; // half width of a pair
/** Distance along the truss from which people can walk underneath, and where its columns stand. */
export const UNDER = 6.1, COLUMN = 8.6;

/** Balustrade polylines around each void, open where escalators meet the deck, curved corners included. */
export function rails(): P2[][] {
  const out: P2[][] = [];
  for (const d of VOIDS) {
    const gaps = ESCALATORS.filter((e, i) => i % 2 === 0 && (Math.abs(e.zTop - d.z1) < 0.01 || Math.abs(e.zTop - d.z0) < 0.01)).map((e) => {
      const c = e.x + (PITCH / 2) * e.dir;
      return { lo: c - ESC_HALF, hi: c + ESC_HALF, z: e.zTop };
    });
    const gapAt = (p: P2) => gaps.find((g) => Math.abs(p[1] - g.z) < d.r && p[0] > g.lo && p[0] < g.hi);
    const ring = voidOutline(d, 1.5);
    // split the outline at gap edges
    const pts: P2[] = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], ts = [0];
      for (const g of gaps) for (const x of [g.lo, g.hi]) { const t = (x - a[0]) / (b[0] - a[0]); if (t > 0 && t < 1) ts.push(t); }
      for (const t of ts.sort((p, q) => p - q)) pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    });
    const n = pts.length, open = pts.map((a, i) => { const b = pts[(i + 1) % n]; return !!gapAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); });
    const s0 = open.indexOf(true);
    if (s0 < 0) { out.push([...ring, ring[0]]); continue; }
    let cur: P2[] | null = null;
    for (let k = 1; k < n; k++) {
      const i = (s0 + k) % n;
      if (open[i]) { cur = null; continue; }
      if (!cur) out.push((cur = [pts[i]]));
      cur.push(pts[(i + 1) % n]);
    }
  }
  return out;
}

/** Corners of the interior footprint. */
export function footprint(): P2[] {
  // intersection of the front line and the chamfer
  const xc = (glassZ(0) + 1.1 + CHAMFER) / (2.05 - FRONT_K);
  return [[XW, frontZ(XW)], [xc, frontZ(xc)], [XE, frontZ(XE)], [XE, backZ(XE)], [XW, backZ(XW)]];
}
export const insidePlan = (x: number, z: number) => x > XW && x < XE && z > frontZ(x) && z < backZ(x);
