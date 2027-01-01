// Shared layout. Local +Z faces Supreme Court Lane (bearing 119.7°), +X runs toward The Adelphi.
import { toWorld, type Vec2, type Vec3 } from '../_kit/meta';

export const ORIGIN: Vec3 = [-257.9, 4, -817.8];
export const ROT = 1.0524;
export const W = (x: number, y: number, z: number): Vec3 => toWorld({ origin: ORIGIN, rotationY: ROT }, [x, y, z]).map((v) => Math.round(v * 100) / 100) as [number, number, number];
export const R = (x0: number, x1: number, z0: number, z1: number): Vec2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

/** Disc centre; both atria cross beneath it. */
export const CX = 19.1, CZ = -1.3;
export const DISC = { r: 33.3, rim: 50.3, apex: 52.6, under: 41.4, glassTop: 49.5, glassBot: 46.1, glassR0: 30.2, glassR1: 32.6, louvR: 27.2, louvY: 44.0 };

// Heights.
export const G = 0.12;          // paving
export const ARC = 4.3;         // arcade soffit
export const F0 = 6.0;          // first upper floor
export const FH = 4.6;          // podium storey
export const DECK = F0 + 4 * FH; // roof terrace, 24.4
export const TOP = 36.6;        // upper block
export const INSET = 3.2;       // depth of the ground arcade

// Upper block.
export const UX0 = -22, UX1 = 58, UZ = 28;
export const AX = 6.2;          // half width of the cross atrium
export const AZ = 7.2;          // half width of the long atrium
export const SLOT = 5.6;        // glazed strips along both long sides
export const PLANT = { x0: 49, x1: 58.4, hz: 22.5, y1: 40.4 };

// Podium.
export const PZ = 38.3, PX1 = 58;
/** x of the skewed Parliament Place edge. */
export const edgeX = (z: number) => -47 - ((z + 38.1) / 77.2) * 10.6;
export const GAP = 7.6;         // half width of the podium gaps

export interface Pav { x0: number; x1: number; z0: number; z1: number; /** open faces: -x, +x, -z, +z */ open: string; kind: 'end' | 'side' }
const end = (z0: number, z1: number, open: string): Pav => ({ x0: Math.round(edgeX((z0 + z1) / 2) * 10) / 10 + 0.6, x1: UX0, z0, z1, open, kind: 'end' });
const side = (x0: number, x1: number, s: number, open: string): Pav => ({ x0, x1, z0: s < 0 ? -PZ : CZ + UZ, z1: s < 0 ? CZ - UZ : PZ, open, kind: 'side' });
export const PAVS: Pav[] = [
  end(-PZ, CZ - 25.5, 'wns'),
  end(CZ - 22.5, CZ - GAP, 'wns'),
  end(CZ + GAP, CZ + 24, 'wns'),
  end(CZ + 27, PZ, 'wns'),
  side(UX0, CX - GAP, -1, 'wn' + 'e'), side(CX + GAP, PX1, -1, 'wne'),
  side(UX0, CX - GAP, 1, 'wse'), side(CX + GAP, PX1, 1, 'wse'),
];
/** Core under the upper block; its faces close the podium gaps. */
export const CORE = { x0: UX0, x1: UX1, z0: CZ - UZ, z1: CZ + UZ };

/** Entrances: [x, z, outward dx, outward dz, half width]. */
export const DOORS: readonly (readonly [number, number, number, number, number])[] = [
  [CX, CZ + UZ, 0, 1, AX], [CX, CZ - UZ, 0, -1, AX], [UX0, CZ, -1, 0, AZ],
];
export const LOBBY = 9;         // depth of the modelled lobbies
export const PORCH = 5.6;       // soffit of the entrance canopies

/** Footprint of the dressed ground. */
export const SITE: Vec2[] = [[edgeX(-42.5) - 2.5, -42.5], [60, -42.5], [60, 42.5], [edgeX(42.5) - 2.5, 42.5]];

/** Street planters [x0, x1, z0, z1, h]. */
export const BEDS: (readonly [number, number, number, number, number])[] = [];
for (const p of PAVS) if (p.kind === 'side') {
  const s = p.z0 < 0 ? -1 : 1, a = s * (PZ + 1.0), b = s * (PZ + 2.2);
  BEDS.push([p.x0 + 1.5, p.x1 - 1.5, Math.min(a, b), Math.max(a, b), 0.6]);
}
for (const p of PAVS) if (p.kind === 'end') BEDS.push([p.x0 - 2.0, p.x0 - 0.9, p.z0 + 1.2, p.z1 - 1.2, 0.6]);

/** Trees on the roof terrace [x, z]. */
export const TREES: Vec2[] = [];
for (const s of [-1, 1]) {
  for (let x = UX0 + 2; x < UX1 - 1; x += 4.3) if (Math.abs(x - CX) > GAP + 1.5) TREES.push([x, CZ + s * (UZ + 3.4)]);
  for (let z = GAP + 3; z < 33; z += 4.4) TREES.push([UX0 - 6 - ((z * 7) % 3), CZ + s * z]);
  for (let z = GAP + 5; z < 30; z += 6.5) TREES.push([UX0 - 13 - ((z * 3) % 4), CZ + s * z]);
}
export const PORCH_SIDE = 7, PORCH_END = 9;
