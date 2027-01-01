// Measured proportions of Ocean Financial Centre. Plan arcs are circles fitted to the mapped footprint;
// storey, bay and band sizes and the crown slope were read off photographs.
export type P2 = [number, number];

export const BUILDING = 'w172915346';
export const CENTRE: P2 = [-110.5, -11.5];
export const GROUND = 4;
/** Top of the 12 m lobby. */
export const BASE = 16;
export const FLOOR = 4.6;
export const BAY = 1.6;
/** Share of each storey taken by the aluminium spandrel band, from the slab up. */
export const BAND = 0.42;
export const TOP = 249;
/** Height lost by the sloping crown from the north-east end to the south-west end. */
export const DROP = 31;
export const WING_FLOORS = 40;
/** First of the two louvred plant storeys. */
export const PLANT = 21;
/** Storey where the flush crown glazing begins. */
export const CROWN = 44;
/** Storeys of open glass screen under the roof line. */
export const SCREEN = 3.6;
export const TEX_W = 256, TEX_H = 64;

export const yOf = (f: number) => BASE + f * FLOOR;

export const KIND = { office: 0, screen: 1, band: 2, soffit: 3, roof: 4, lobby: 5, steel: 6, podium: 7, plant: 8, lip: 9 } as const;

/** One run of facade between two hard corners. */
/** face: 0 curved wall, 1 narrow end, 2 wing. */
export interface Run { pts: P2[]; nrm: P2[]; s: number[]; hidden?: boolean; ao?: number[]; face?: number }

const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: P2) => Math.hypot(a[0], a[1]);
const unit = (a: P2): P2 => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
/** Outward normal of a ring wound counter-clockwise seen from above. */
export const outward = (a: P2, b: P2): P2 => { const d = unit(sub(b, a)); return [-d[1], d[0]]; };

function arc(c: P2, r: number, a: P2, b: P2, n: number): P2[] {
  const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
  let d = Math.atan2(b[1] - c[1], b[0] - c[0]) - a0;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, ang = a0 + d * t;
    // Ease onto the mapped corners so neighbouring runs meet exactly.
    const rr = len(sub(a, c)) * (1 - t) + len(sub(b, c)) * t, k = Math.min(1, Math.min(t, 1 - t) * 6);
    const rad = rr + (r - rr) * k;
    out.push(i === 0 ? a : i === n ? b : [c[0] + Math.cos(ang) * rad, c[1] + Math.sin(ang) * rad]);
  }
  return out;
}

const FRONT: { c: P2; r: number } = { c: [-167.59, -86.47], r: 113.81 };
const BACK: { c: P2; r: number } = { c: [-76.94, 86.84], r: 119.84 };
const SW0: P2 = [-145.2, -11.6], SW1: P2 = [-128.4, 20.6], NE0: P2 = [-72.2, -24.8], NE1: P2 = [-77, -33];
const W0: P2 = [-155.7, -11.4], W1: P2 = [-138.4, 20.6], W2: P2 = [-130.5, 16.6], W3: P2 = [-107.7, -28.6], W4: P2 = [-111.1, -34.6];

const AXIS = unit(sub([(NE0[0] + NE1[0]) / 2, (NE0[1] + NE1[1]) / 2], [(SW0[0] + SW1[0]) / 2, (SW0[1] + SW1[1]) / 2]));
const along = (p: P2) => p[0] * AXIS[0] + p[1] * AXIS[1];
const A0 = Math.min(along(SW0), along(SW1)), A1 = Math.max(along(NE0), along(NE1));

/** Roof line of the main tower. */
export function roofAt(p: P2): number {
  const t = Math.min(1, Math.max(0, (along(p) - A0) / (A1 - A0)));
  return TOP - DROP * (1 - t);
}

function run(pts: P2[], s0: number, hidden = false): Run {
  const s = [s0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)));
  const total = s[s.length - 1]! - s0, k = (Math.max(1, Math.round(total / BAY)) * BAY) / total;
  const nrm = pts.map((_, i) => {
    const a = outward(pts[Math.max(0, i - 1)]!, pts[Math.max(1, i)]!), b = outward(pts[Math.min(pts.length - 2, i)]!, pts[Math.min(pts.length - 1, i + 1)]!);
    return unit([a[0] + b[0], a[1] + b[1]]);
  });
  return { pts, nrm, s: s.map((v) => s0 + (v - s0) * k), hidden };
}

const next = (r: Run) => Math.ceil(r.s[r.s.length - 1]! / (BAY * 6)) * BAY * 6;

/** Facade runs of the main tower and of the lower wing that wraps its west side. */
export function plan(seg: number): { main: Run[]; wing: Run[] } {
  const n = (m: number) => Math.max(2, Math.round((m / 75) * seg));
  const main: Run[] = [];
  let s = 0;
  const add = (list: Run[], pts: P2[], hidden = false) => { const r = run(pts, s, hidden); list.push(r); if (!hidden) s = next(r); return r; };
  add(main, [SW0, SW1]);
  add(main, arc(FRONT.c, FRONT.r, SW1, NE0, n(74)));
  add(main, [NE0, NE1]);
  const back = add(main, [...arc(BACK.c, BACK.r, NE1, W3, n(31)), ...arc(BACK.c, BACK.r, W3, SW0, n(42)).slice(1)]);
  // Contact shade where the wing steps out from the back wall.
  const joint = back.pts.indexOf(W3);
  back.ao = back.s.map((v, i) => (i <= joint ? 0.55 + 0.45 * Math.min(1, (back.s[joint]! - v) / 7) : 1));
  main[0]!.ao = [0.7, 1];
  main[0]!.face = main[2]!.face = 1;

  const wing: Run[] = [];
  add(wing, [W0, W1]);
  add(wing, [W1, W2]);
  add(wing, [W2, SW0], true);
  add(wing, arc(BACK.c, BACK.r, SW0, W3, n(42)), true);
  add(wing, [W3, W4]);
  add(wing, [W4, W0]);
  for (const r of wing) r.face = 2;
  return { main, wing };
}

export const PODIUM: { ring: P2[]; y0: number; y1: number }[] = [
  { ring: [[-153.9, -70.7], [-138.9, -47.1], [-96.8, -33.3], [-62.7, -43.1], [-62.2, -44.2], [-153.5, -72.3]], y0: GROUND - 1, y1: 18.4 },
  { ring: [[-144.5, -60.1], [-78.1, -39.4], [-75.9, -46.4], [-142.4, -67]], y0: 18.4, y1: 24 },
  { ring: [[-155.7, -11.4], [-93, -44.1], [-144.5, -60.1], [-143.4, -63.7], [-150.8, -65.8]], y0: 18, y1: 19 },
];
