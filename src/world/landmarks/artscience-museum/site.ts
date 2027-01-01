// Site plan traced from OpenStreetMap (ponds w827855855, w687668442, w827855909; entry pavilion w827855854).
import { lerp, type P2 } from './vec';

export const SITE: P2[] = [[-29.9,27.4],[-17.8,44.1],[-5.5,54.0],[-0.2,40.8],[9.3,31.6],[13.2,31.0],[15.8,34.7],[27.2,26.7],[26.5,25.6],[41.4,10.7],[43.4,0.8],[50.9,-3.4],[47.3,-14.8],[53.5,-14.6],[56.6,-37.1],[47.1,-38.3],[39.0,-32.8],[32.1,-40.8],[37.3,-45.4],[36.5,-47.1],[40.9,-48.2],[53.8,-46.0],[51.5,-52.6],[30.0,-57.8],[18.6,-57.4],[-5.2,-49.1],[-24.7,-31.6],[-23.2,-30.3],[-32.0,-17.8],[-34.5,2.3],[-34.1,12.0]];
const TRACED: P2[][] = [
  [[-28.8,25.5],[-26.8,24.9],[-27.6,20.9],[-25.5,20.1],[-23.8,26.4],[-27.2,28.1],[-23.2,34.9],[-16.7,43.0],[-6.1,51.6],[-1.5,40.0],[11.7,27.3],[7.7,21.7],[0.0,23.1],[-7.1,22.0],[-13.6,18.7],[-18.7,13.6],[-22.0,7.1],[-23.1,-0.0],[-22.0,-7.1],[-18.7,-13.6],[-14.5,-17.8],[-23.8,-26.9],[-30.5,-17.2],[-33.0,2.3],[-32.6,11.8]],
  [[23.2,-0.3],[22.0,7.1],[17.7,14.6],[20.5,18.7],[37.3,2.5],[48.9,-4.1],[47.4,-7.3]],
  [[1.7,-28.1],[2.7,-22.6],[3.7,-27.4],[1.4,-30.4],[5.8,-37.3],[2.5,-43.5],[12.1,-41.6],[22.4,-36.9],[30.3,-41.2],[35.5,-45.8],[34.4,-48.2],[40.8,-49.7],[51.5,-47.9],[50.4,-51.3],[29.8,-56.3],[18.9,-55.9],[7.4,-52.7],[8.6,-51.1],[6.2,-44.2],[3.9,-44.8],[6.0,-50.9],[4.8,-51.9],[-4.4,-47.8],[-22.5,-31.6],[-10.1,-20.5],[-8.6,-21.2],[-9.4,-26.6]],
  [[40.3,-17.9],[45.0,-19.3],[45.9,-16.3],[52.2,-16.1],[54.9,-35.8],[47.4,-36.7],[44.0,-34.6],[40.6,-30.4],[36.4,-24.2]],
];

/** Quadratic curve from a to b through the pull of c. */
export function curve(a: P2, c: P2, b: P2, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i): P2 => {
    const t = i / n, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
  });
}
/** Round off the corners of a closed ring. */
function fillet(r: P2[], d: number, n = 3): P2[] {
  const out: P2[] = [];
  r.forEach((p, i) => {
    const A = r[(i + r.length - 1) % r.length], B = r[(i + 1) % r.length];
    const la = Math.hypot(A[0] - p[0], A[1] - p[1]), lb = Math.hypot(B[0] - p[0], B[1] - p[1]);
    const k = Math.min(d, la * 0.4, lb * 0.4);
    const turn = ((p[0] - A[0]) * (B[0] - p[0]) + (p[1] - A[1]) * (B[1] - p[1])) / (la * lb);
    if (turn > 0.97) { out.push(p); return; }
    out.push(...curve([lerp(p[0], A[0], k / la), lerp(p[1], A[1], k / la)], p, [lerp(p[0], B[0], k / lb), lerp(p[1], B[1], k / lb)], n));
  });
  return out;
}
/** True circle through the traced arc around the bowl. */
const arc = (from: P2, to: P2, r: number, n: number): P2[] => {
  const a = Math.atan2(from[0], -from[1]);
  let b = Math.atan2(to[0], -to[1]);
  if (b < a) b += Math.PI * 2;
  return Array.from({ length: n + 1 }, (_, i): P2 => { const t = lerp(a, b, i / n); return [Math.sin(t) * r, -Math.cos(t) * r]; });
};

/** Sweeping south edge of the pond in front of the lobby, where the letters stand. */
export const SHORE = curve([21.5, 18.2], [31.5, 1.5], [47.6, -3.6], 16);
/** Point on SHORE at t 0..1, pushed `off` metres toward the paving. */
export function shore(t: number, off = 0): P2 {
  const f = Math.min(Math.max(t, 0), 0.9999) * (SHORE.length - 1), i = Math.floor(f), A = SHORE[i], B = SHORE[i + 1];
  const dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz);
  return [lerp(A[0], B[0], f - i) - (dz / l) * off, lerp(A[1], B[1], f - i) + (dx / l) * off];
}

const T0 = TRACED[0];
export const PONDS: P2[][] = [
  fillet([...T0.slice(0, 11), ...arc(T0[11], T0[20], 23.1, 24), ...T0.slice(21)], 1.2),
  fillet([[23.6, 0.2], ...arc([23.6, 0.2], [17.7, 14.6], 23.6, 6).slice(1), ...SHORE, [47.2, -7.2]], 1.0),
  fillet(TRACED[2], 0.8, 2),
  fillet(TRACED[3], 1.6),
];

/** Point in a frame whose +a axis points along compass bearing `deg`, +c to its right. */
export const frame = (deg: number, a: number, c: number): P2 => {
  const t = (deg * Math.PI) / 180, s = Math.sin(t), k = Math.cos(t);
  return [a * s + c * k, -a * k + c * s];
};
export const PAV_AXIS = 45;
export const pav = (a: number, c: number) => frame(PAV_AXIS, a, c);
/**
 * Glass entry hall as stations from back to front: [a, cLeft, cRight, hLeft, hRight].
 * Its roof falls toward the entrance.
 */
export const HALL: [number, number, number, number, number][] = [[25, -2, 7.5, 9, 9.2], [38, -9.9, 7.4, 8.6, 9.2], [49.5, -6.4, 6.4, 6.0, 5.6]];
/** Lower wing on the north side of the hall, in pavilion coordinates. */
export const WING_AC: P2[] = [[23, -20], [32, -22], [38, -9.9], [25, -2]];
export const WING: P2[] = WING_AC.map(([a, c]) => pav(a, c));
export const HALL_RING: P2[] = [...HALL.map((s) => pav(s[0], s[1])), ...HALL.slice().reverse().map((s) => pav(s[0], s[2]))];
/** Lift shaft behind the hall: [a, c, half depth, half width]. */
export const LIFT = [26.6, 1.2, 1.5, 2.9] as const;

export const DECK_Y = 0.15;
/** Water stands just above the paving behind a low kerb; 4.3 m in the world. */
export const WATER_Y = 0.3;
export const KERB_Y = 0.4;
export const CORE_R = 9.3;
/** Radius of the glazing behind the diagrid. */
export const CORE_GLASS = 8.1;
export const COL_FOOT_R = 18.0;
export const COL_TOP_R = 21.6;
/** Escape stairs: [bearing, radius]. */
export const STAIRS: [number, number][] = [[-2, 23.4]];
/** Tangential offset of the stair tower. */
export const STAIR_C = -3.5;
/** Raised round planters on the open paving: [x, z, radius]. */
export const PLANTERS: [number, number, number][] = [[12, -39.2, 1.4], [40.3, 7.6, 1.4]];

/** Planted strip along the outer edge of the south-east apron. */
export const VERGE: P2[] = [[30.2, 21.2], [37.4, 13.6]];
/** Curved timber bench following SHORE: [t0, t1, offset]. */
export const BENCH = [0.16, 0.62, 1.5] as const;
/** Freestanding letters in the water: [t0, t1, offset]. */
export const LETTERS = [0.2, 0.72, -1.2] as const;
/** Seating terraces and railings on the inner edge of the western pond, in degrees. */
export const TERRACES: P2[] = [[168, 196], [214, 242], [262, 290]];
export const RAILS: P2[] = [[198, 212], [292, 318]];
export const STAIR_BED: P2[] = [[-7.5, -26.6], [-0.8, -26.8]];
