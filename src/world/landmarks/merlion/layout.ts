// Site layout in the local frame: +X east (the way the Merlion faces), +Z south, y 0 = ground (world y 4).
import type { Vec2, Vec3 } from '../_kit/pure';

export const ORIGIN: Vec3 = [167.33, 4, -418.33];
export const DECK = 0.1;
export const WATER = -3;
export const BED = -4.5;

/** Placement baked into merlion.glb. */
export const STATUE_Y = 0.85;
export const STATUE_TOP = 8.87;
export const MOUTH: Vec3 = [1.7, 7.02, 0];
export const CUB: Vec3 = [-22.51, 0.75, -1.58];
export const CUB_MOUTH: Vec3 = [-22.96, 2.20, -1.58];
export const CUB_R = 2.1;

// Jet: leaves the nozzle horizontally and falls to the bay.
export const JET_V = 7.8;
export const JET_VY = 0.3;
export const JET_T = (JET_VY + Math.sqrt(JET_VY * JET_VY + 2 * 9.81 * (MOUTH[1] - WATER))) / 9.81;
export const jetAt = (s: number): Vec3 => {
  const t = s * JET_T;
  return [MOUTH[0] + JET_V * t, MOUTH[1] + JET_VY * t - 4.905 * t * t, 0];
};

// Shoreline and pier corners from OSM w687917300.
export const G: Vec2 = [14.71, 18.61];
export const F: Vec2 = [6.01, 11.66];
export const E: Vec2 = [2.6, -20.17];
export const D: Vec2 = [12.78, -23.17];
export const A: Vec2 = [28.34, -9.48];
export const B: Vec2 = [36.09, -17.19];
export const C: Vec2 = [18.86, -32.8];
export const J: Vec2 = [-5.56, -24.11];
export const J2: Vec2 = [-11.69, -21.94];
export const H: Vec2 = [11.2, 25.7];

export const PIER: Vec2[] = [J, C, B, A, D, E];
export const PLAZA: Vec2[] = [E, F, G, H, [3, 22.5], [-6, 21.5], [-17, 27.5], [-31, 24.5], [-42.5, 20.5], [-39.5, -12], J2, J];

/** Bastion carrying the statue: half width, rear x and the centre x of its round nose. */
export const BAST_W = 3.4;
export const BAST_REAR = -3.4;
export const BAST_NOSE = 2.8;
export const POOL = { x0: -3.1, x1: BAST_NOSE, w: 3.0 };

/** Stadium-like outline from the rear corner around the nose. */
export function bastion(w = BAST_W, rear = BAST_REAR, nose = BAST_NOSE, n = 20, back = 2.6): Vec2[] {
  const r: Vec2[] = [];
  const arc = (cx: number, cz: number, rad: number, a0: number, a1: number, k: number) => {
    for (let i = 0; i <= k; i++) { const a = a0 + ((a1 - a0) * i) / k; r.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]); }
  };
  arc(nose, 0, w, -Math.PI / 2, Math.PI / 2, n);
  const kb = Math.max(1, n >> 2);
  arc(rear + back, w - back, back, Math.PI / 2, Math.PI, kb);
  arc(rear + back, back - w, back, Math.PI, Math.PI * 1.5, kb);
  return r;
}

/** Centreline of the hedge that wraps the landward half of the bastion. */
export function hedge(off = 0.55, n = 16): Vec2[] {
  const pts: Vec2[] = [], w = BAST_W + off, r = 2.6 + off, cx = BAST_REAR + 2.6, k = n >> 1;
  pts.push([1.2, w]);
  for (let i = 0; i <= k; i++) { const a = Math.PI / 2 + (i / k) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, w - r + Math.sin(a) * r]); }
  for (let i = k; i >= 0; i--) { const a = Math.PI / 2 + (i / k) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, -(w - r + Math.sin(a) * r)]); }
  pts.push([1.2, -w]);
  return pts;
}

export const shoreX = (z: number) => E[0] + ((F[0] - E[0]) * (z - E[1])) / (F[1] - E[1]);

// Steps run seaward from the OSM shoreline.
export const STEPS = 7;
export const TREAD = 0.48;
export const RISE = 0.36;
export const RUN = STEPS * TREAD;

/** Mitred offset of an open polyline toward the water when walking G → F → E. */
export function offsetLine(pts: readonly Vec2[], d: number, ends?: [Vec2, Vec2]): Vec2[] {
  const nrm = pts.slice(1).map((q, i) => { const p = pts[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; });
  return pts.map((p, i) => {
    const a = nrm[Math.max(0, i - 1)], b = nrm[Math.min(nrm.length - 1, i)];
    let nx = a[0] + b[0], nz = a[1] + b[1]; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    let k = d / (nx * a[0] + nz * a[1]);
    const e = ends && (i === 0 ? ends[0] : i === pts.length - 1 ? ends[1] : undefined);
    if (e) { const el = Math.hypot(e[0], e[1]); nx = e[0] / el; nz = e[1] / el; k = d / (nx * a[0] + nz * a[1]); }
    return [p[0] + nx * k, p[1] + nz * k];
  });
}
export const SOUTH_STEPS: Vec2[] = [G, F, [shoreX(BAST_W), BAST_W]];
export const NORTH_STEPS: Vec2[] = [[shoreX(-BAST_W), -BAST_W], E];
export const SOUTH_ENDS: [Vec2, Vec2] = [[G[0] - H[0], G[1] - H[1]], [1, 0]];
export const NORTH_ENDS: [Vec2, Vec2] = [[1, 0], [D[0] - E[0], D[1] - E[1]]];

/** Drive corridor across the plaza, north to south like marina-night on the bridge. */
export const DRIVE: Vec2[] = [[-8.8, -22.5], [-10.5, -12], [-11.5, 0], [-11, 10], [-10, 21.5]];
export const CUB_LOOP: Vec2[] = [DRIVE[1], [-21, -13], [-28.5, -7], [-28.5, 5], [-21, 13], DRIVE[3]];
export const PIER_WALK: Vec2[] = [[-6, -19], [2, -23.5], [17.5, -28.5], [29.5, -17.5]];
export const RAIL_INSET = 0.25;
/** Railed pier edge; stops short of J to leave the Jubilee Bridge landing open. */
export const PIER_EDGE: Vec2[] = [[-4, -24.66], C, B, A, D, E];
/** Open edge of the pier, from E around to the Jubilee Bridge landing. */
export const PIER_OPEN: Vec2[] = [[E[0] + 0.3, E[1] - 0.1], D, A, B, C, PIER_EDGE[0]];
/** First posts of the Jubilee Bridge railings, east and west. */
export const BRIDGE_POST_E: Vec2 = [-5.79, -24.26], BRIDGE_POST_W: Vec2 = [-11.83, -22.28];
/** Railing line along the pier, ending on the bridge's east post. */
export const PIER_RAIL: Vec2[] = [...offsetLine([...PIER_OPEN].reverse(), RAIL_INSET).reverse(), BRIDGE_POST_E];
/** River-side edge of the plaza west of Jubilee Bridge. */
export const RIVER_EDGE: Vec2[] = [[-39.5, -12], [-13.5, -21.29]];
/** Railing along that edge, from the bridge's west post toward the west. */
export const RIVER_RAIL: Vec2[] = [BRIDGE_POST_W, ...offsetLine(RIVER_EDGE, 0.3).reverse()];
/** Land edges of the plaza, with the outside on the right. */
export const LAND_EDGE: Vec2[] = PLAZA.slice(3, PLAZA.length - 2).reverse();
/** Width of the ramp that eases the land edges down to the surrounding ground. */
export const EDGE_RUN = 1.6;
