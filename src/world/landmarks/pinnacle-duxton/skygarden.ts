// Pure layout of the themed sky gardens on the 26th and 50th storeys.
import { BRIDGES, lineDist, mix2, TOWERS, tp, type P2, type Tower } from './layout';

/** Deck themes; the numbers match the garden shader. */
export const Theme = { Wood: 0, Strip: 1, Mound: 2, Paving: 3, Beach: 4, Play: 5, Meadow: 6 } as const;
/** Roof theme of each tower, 1A to 1G. */
export const ROOF_THEME: number[] = [Theme.Meadow, Theme.Play, Theme.Wood, Theme.Strip, Theme.Wood, Theme.Mound, Theme.Wood];
export const BEACH = 3, LOUNGE = 5;
export const bridgeTheme = (i: number, top: boolean) => (top ? (i === BEACH ? Theme.Beach : i === LOUNGE ? Theme.Paving : Theme.Wood) : i === BEACH || i === LOUNGE ? i : 0);

/** Side of the tower the open roof lies on, relative to the crown. */
export const roofSide = (t: Tower) => (t.c0 < -6 ? 1 : -1);
export const roofEdge = (t: Tower) => (roofSide(t) > 0 ? t.c1 : t.c0);
/** Tower-local v for a distance `d` out from the crown. */
export const roofV = (t: Tower, d: number) => roofEdge(t) + roofSide(t) * d;
export const roofAt = (t: Tower, u: number, d: number): P2 => tp(t, u, roofV(t, d));
export const roofDepth = (t: Tower) => t.W - (t.c1 - t.c0);

/** Public walk along the outer edge of the roofs from 1D to 1G. */
export const ROOF_WALK: P2[] = TOWERS.slice(3).flatMap((t) => [roofAt(t, -t.L / 2, roofDepth(t) - 2.5), roofAt(t, t.L / 2, roofDepth(t) - 2.5)]);
export const offWalk = (p: P2, gap = 2.6) => lineDist(p, ROOF_WALK) > gap;

/** Nominal width used for bridge coordinates. */
export const SPAN_W = 18;
/** Point on a link bridge: x metres along its span, y metres in from the outer edge. */
export function spanAt(i: number, x: number, y: number): P2 {
  const br = BRIDGES[i], [a1, b1] = br.edges[0], [b0, a0] = br.edges[1], t = x / br.span;
  const p = mix2(mix2(a0, b0, t), mix2(a1, b1, t), y / SPAN_W), o = br.bend!(t);
  return [p[0] + o[0], p[1] + o[1]];
}
/** Heading of the span at a point. */
export function spanRot(i: number, x: number, y: number) {
  const a = spanAt(i, x - 0.5, y), c = spanAt(i, x + 0.5, y);
  return Math.atan2(-(c[1] - a[1]), c[0] - a[0]);
}

/** Inner edge of the blue pad on the beach span. */
export const PAD = { x: 16, r: 10, d: 7.2 };
export const padEdge = (x: number) => PAD.d * Math.sqrt(Math.max(0, 1 - ((x - PAD.x) / PAD.r) ** 2));
/** Lawn island facing the pad. */
export const ISLE = { x: 15.5, y: 12.6, rx: 8.5, ry: 2.9 };
export const isleEdge = (x: number) => ISLE.y - ISLE.ry * Math.sqrt(Math.max(0, 1 - ((x - ISLE.x) / ISLE.rx) ** 2));
export const LOUNGERS = [10, 12.6, 15.6, 18.2, 21];
/** Loungers on the lawn of 1D. */
export const STRIP_LOUNGERS = [-8, -5.6, -2.4, 0];

/** Height of the mound on 1F. */
export const MOUND = { u: -2, d: 3.9, ru: 11, rd: 2.6 };
export const moundH = (u: number, d: number) => {
  const r = Math.hypot((u - MOUND.u) / MOUND.ru, (d - MOUND.d) / MOUND.rd);
  return r >= 1 ? 0 : 1.5 * (1 - r * r) ** 1.5;
};
export const STONES: P2[] = [[-10, 4.6], [-7, 5.2], [-4, 4.3], [-1, 5.1], [2.2, 4.4], [5.4, 5.0]];
export const COTTAGE: P2 = [10, 5.2];
/** Climbers: [u, d, height, radius, tone]. */
export const ROCKS: [number, number, number, number, number][] = [
  [-3.4, 5.2, 1.1, 1.35, 0], [-3.7, 5.0, 3.2, 1.25, 0], [-1.3, 4.7, 1.0, 1.25, 1], [0.5, 5.3, 1.5, 1.3, 2], [2.3, 4.9, 1.0, 1.2, 1], [3.6, 5.4, 2.2, 1.35, 0], [5.0, 5.0, 1.0, 1.15, 2], [4.0, 4.6, 0.7, 0.95, 1],
];
export const LOUNGES: P2[] = [[7, 8.5], [13, 13], [19.5, 8.5], [26, 13]];
/** Round planted beds on the lounge span: [x, y, radius]. */
export const LOUNGE_BEDS: [number, number, number][] = [[6.5, 14, 1.6], [13.2, 7.6, 1.5], [19.5, 13.8, 1.8], [26, 7.6, 1.5], [31, 10.5, 1.6], [9, 15.8, 1.1], [23, 16, 1.1]];
export const GYM: P2[] = [[19, 8.5], [23, 8.5], [27, 8.5], [20, 13], [25, 13]];
export const NET: P2 = [9, 10.8];

/** Double ledge along the 26th-storey edges: distances in from the outer edge. */
export const LEDGE = { outer: 0.8, inner: 1.9, kerb: 2.25, bed: 0.08, top: 0.45, wall: 0.6 };
/** Blue humps of the Crater: [x, y, turn, length]. */
export const HUMPS: [number, number, number, number][] = [[11.5, 11, 1.45, 7], [20.5, 11.2, 1.75, 7]];
/** Bent play pipes around the Crater: [x, y, turn]. */
export const PIPES: [number, number, number][] = [[7, 9, 0.4], [9, 13.6, 2], [15.5, 8.2, 0.2], [16.5, 13.8, 2.8], [24.5, 9.2, 1], [25, 12.8, 2.4], [13.5, 14.6, 0.1], [18.5, 7.4, 3]];

/** Round planted beds on the plain timber roof spans: [x, y, radius]. */
export function roofBeds(i: number): [number, number, number][] {
  const br = BRIDGES[i];
  if (br.edges.length !== 2 || br.span < 12 || bridgeTheme(i, true) !== Theme.Wood) return [];
  const out: [number, number, number][] = [], n = Math.max(1, Math.floor(br.span / 9));
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.5) / n) * br.span, v = [13.5, 4.5, 11].find((c) => offWalk(spanAt(i, x, c), 5.5));
    if (v !== undefined) out.push([x, v, 2.2 + (k % 2) * 0.5]);
  }
  return out;
}
