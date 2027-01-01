// Dimensions shared by the geometry and the per-pixel lighting of the hotel body.
import { FACES, H, TURRETS, faceF, faceLen, frame, inFrame, type Face, type Fr, type V } from '../plan';

/** Levels of one two-storey loggia bay. */
export const BAY = {
  sill: H.base + 0.12, transom: 11.55, head: 12.75, upper: 14.05, top: 16.85, frieze: 17.35, reveal: 0.4,
  lamp: 11.1, pendant: 15.75,
};
/** Entablature levels. */
export const ENT = { arch: 19.2, frieze: 19.42, dentil: 20.28, soffit: 20.62, top: H.cornice, out: 1.15 };
/** Rusticated base. `groove` is the depth of each channel and `chan` half its height. */
export const BASE = { plinth: 0.75, course: 1.05, courses: 6, band: 7.05, out: 0.14, groove: 0.07, chan: 0.035, head: 5.0, reveal: 0.77 };
/** Hooded uplight on the plinth: lens height and how far out it sits. */
export const FIT = { y: 0.82, z: 0.2 };
/** Main entrance in the west front: half-widths of the portal and side passages, and the levels inside. */
export const PORTAL = { half: 1.8, top: 4.9, side: 3.75, sideHalf: 0.7, sideTop: 4.5, globe: 2.25, rise: 0.9, steps: -2.6, door: -6.9, hall: -12.0 };
/** Terrace storey over the colonnades. */
export const TER = { wall: -3.3, eave: -0.75, soffit: H.eave - 0.32, run: 5.2, back: -10.6 };
export const TUR = { s: 3.0, k: 2.55, foot: H.deck, top: H.turret, plinth: H.turret + 1.35 };

export const Zone = { Plain: 0, Colon: 1, Portico: 2, Entry: 3, Wing: 4, Pier: 5, Turret: 6 } as const;
export type Zone = (typeof Zone)[keyof typeof Zone];

export interface Elev {
  i: number; f?: Face; F: Fr; L: number; zone: Zone; depth: number;
  /** First fitting, spacing and count. */
  s0: number; step: number; n: number;
  cols: number[]; mids: number[];
  /** Width of a loggia bay opening. */
  w: number;
  /** Column radius and setback. */
  r: number; cz: number;
  /** 1 on the hero front. */
  hero: boolean;
}

const ZONE: Record<Face['kind'], Zone> = { plain: Zone.Plain, colon: Zone.Colon, portico: Zone.Portico, entry: Zone.Entry, wing: Zone.Wing, pier: Zone.Pier };

export const ELEVS: Elev[] = FACES.map((f, i) => {
  const F = faceF(f), L = faceLen(f), cols = f.cols ?? [];
  const e: Elev = { i, f, F, L, zone: ZONE[f.kind], depth: f.depth ?? 0, s0: L / 2, step: 10, n: 1, cols, mids: [], w: 0, r: 0.78, cz: -1.0, hero: f.tag === 'east' };
  if (f.tag === 'north') { e.s0 = 2.1; e.step = L - 4.2; e.n = 2; e.mids = [L / 2]; e.w = 3.6; }
  else if (cols.length) {
    e.s0 = cols[0]; e.step = cols[1] - cols[0]; e.n = cols.length;
    e.mids = cols.slice(1).map((c, k) => (c + cols[k]) / 2);
    e.w = Math.min(3.15, e.step * 0.54);
    e.r = e.step > 5.2 ? 0.76 : 0.68;
    if (f.kind === 'portico') e.r = 0.8;
    if (f.kind === 'entry') { e.r = 0.72; e.w = 3.0; }
  } else if (f.kind === 'wing' && L > 3.5) { e.s0 = 0.85; e.step = L - 1.7; e.n = 2; }
  else if (f.kind === 'pier' && L > 3.5) { e.s0 = 0.7; e.step = L - 1.4; e.n = 2; }
  else e.zone = Zone.Plain;
  return e;
});

/** Turret faces, centred on the turret axis: s runs -3..3. */
export const TURRET_ELEVS: Elev[] = TURRETS.flatMap((t, n) => [0, 1, 2, 3].map((k) => {
  const a = t.rot + (k * Math.PI) / 2, d: V = [Math.cos(a), -Math.sin(a)];
  return { i: FACES.length + n * 4 + k, F: frame(t.o, d), L: 6, zone: Zone.Turret, depth: 0, s0: -2.25, step: 4.5, n: 2, cols: [], mids: [0], w: 0, r: 0, cz: 0, hero: false };
}));
export const ALL_ELEVS = [...ELEVS, ...TURRET_ELEVS];

/** Elevation nearest to a plan point, for surfaces swept around the whole outline. */
export function nearestElev(x: number, z: number, nx = 0, nz = 0): number {
  let best = 1e9, id = 0;
  for (const e of ELEVS) {
    const [s, o] = inFrame(e.F, [x, z]);
    const out = Math.max(-s, s - e.L, 0);
    const c = Math.abs(o) + out * 3 + (1 - (nx * e.F.n[0] + nz * e.F.n[1])) * 0.8;
    if (c < best) { best = c; id = e.i; }
  }
  return id;
}

export const hash = (i: number) => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
