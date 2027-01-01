/** Hourly activity profiles and population mixes. */
import { BODY, CLIP, STYLES, type StyleName } from '../shared/contract';
import { smooth } from './geom';

export const PROFILES = ['street', 'office', 'tourist', 'show', 'civic', 'nightlife', 'market', 'park'] as const;
export type ProfileName = (typeof PROFILES)[number];
export const P = Object.fromEntries(PROFILES.map((p, i) => [p, i])) as { [K in ProfileName]: number };

//                 0    1    2    3    4    5    6    7    8    9    10   11   12   13   14   15   16   17   18   19   20   21   22   23
const TABLE: number[][] = [
  /* street  */ [.10, .05, .03, .03, .03, .05, .14, .28, .58, .55, .38, .43, .55, .52, .46, .44, .49, .72, 1.0, .64, .48, .44, .30, .16],
  /* office  */ [.03, .02, .02, .02, .02, .03, .10, .35, 1.0, .85, .28, .32, .80, .70, .25, .20, .24, .55, 1.0, .40, .14, .10, .07, .04],
  /* tourist */ [.14, .06, .04, .03, .03, .05, .12, .20, .26, .34, .46, .52, .54, .54, .56, .60, .68, .80, .95, 1.0, 1.0, .85, .60, .32],
  /* show    */ [.10, .05, .03, .02, .02, .04, .10, .16, .20, .26, .36, .42, .44, .44, .46, .50, .58, .68, .80, .90, 1.0, .85, .55, .28],
  /* civic   */ [.08, .04, .03, .03, .03, .05, .13, .24, .50, .55, .40, .40, .46, .45, .42, .45, .48, .68, 1.0, .80, .70, .62, .40, .15],
  /* night   */ [.60, .40, .22, .10, .05, .03, .05, .10, .20, .25, .25, .30, .40, .38, .32, .32, .38, .52, .70, .88, 1.0, 1.0, .95, .80],
  /* market  */ [.06, .04, .03, .03, .03, .05, .12, .25, .40, .48, .58, .75, .95, .85, .70, .68, .72, .85, 1.0, .95, .80, .60, .35, .15],
  /* park    */ [.05, .03, .02, .02, .02, .06, .35, .70, .50, .35, .32, .30, .28, .28, .30, .36, .50, .80, 1.0, .90, .70, .50, .25, .10],
];

/** Show windows for the evening light shows. */
const SHOWS: [number, number][] = [[19.75, 20.25], [20.75, 21.25]];
export function showLevel(h: number) {
  let v = 0;
  for (const [a, b] of SHOWS) v = Math.max(v, smooth(a - 0.3, a - 0.02, h) * (1 - smooth(b - 0.02, b + 0.15, h)));
  return v;
}

/** 0..1 activity of a kind of place at local hour h. */
export function activity(p: number, h: number): number {
  h = ((h % 24) + 24) % 24;
  const u = h - 0.5 < 0 ? h + 23.5 : h - 0.5, i = Math.floor(u) % 24, t = u - Math.floor(u);
  const row = TABLE[p] ?? TABLE[0];
  const v = row[i] + (row[(i + 1) % 24] - row[i]) * t;
  return p === P.show ? Math.min(1, v * 0.85 + showLevel(h) * 0.3) : v;
}

/** Activity from a supplied hourly curve when present. */
export function activityOf(o: { profile: number; curve?: Float32Array }, h: number) {
  if (!o.curve) return activity(o.profile, h);
  const u = (((h - 0.5) % 24) + 24) % 24, i = Math.floor(u);
  return o.curve[i] + (o.curve[(i + 1) % 24] - o.curve[i]) * (u - i);
}

/** Share of walkers who jog. */
export function jogShare(h: number, rain: number) {
  const m = smooth(5.6, 6.6, h) * (1 - smooth(8, 9.5, h)), e = smooth(17.3, 18.5, h) * (1 - smooth(20.5, 22, h));
  return (0.015 + 0.55 * m + 0.06 * e) * (1 - rain * 0.8);
}

export const S = Object.fromEntries(STYLES.map((s, i) => [s, i])) as { [K in StyleName]: number };

export interface Mix {
  senior: number; child: number; group: number; pace: number; roam: number;
  idle: number[]; phone: number;
}
const C = CLIP;
const mix = (senior: number, child: number, group: number, pace: number, roam: number, idle: number[], phone = 0.08): Mix => ({ senior, child, group, pace, roam, idle, phone });
export const MIX: Mix[] = STYLES.map((s): Mix => {
  switch (s) {
    case 'commuter': return mix(0.05, 0.01, 0.18, 1.1, 0.7, [C.wait, C.phone, C.stand], 0.2);
    case 'office': return mix(0.04, 0, 0.25, 1.06, 0.6, [C.phone, C.talk, C.stand, C.wait], 0.18);
    case 'tourist': return mix(0.1, 0.08, 0.72, 0.92, 0.5, [C.photo, C.look, C.selfie, C.stand], 0.06);
    case 'visitor': return mix(0.14, 0.08, 0.6, 0.8, 0.4, [C.look, C.look, C.browse, C.stand], 0.03);
    case 'hawker': return mix(0.18, 0.06, 0.45, 0.97, 0.5, [C.queue, C.wait, C.talk, C.stand]);
    case 'shopper': return mix(0.1, 0.1, 0.6, 0.93, 0.6, [C.browse, C.phone, C.stand, C.talk]);
    case 'worship': return mix(0.22, 0.05, 0.4, 0.85, 0.3, [C.pray, C.stand, C.pray], 0);
    case 'spectator': return mix(0.08, 0.12, 0.6, 1, 0.15, [C.cheer, C.clap, C.look], 0.03);
    case 'nightlife': return mix(0.02, 0, 0.65, 0.95, 0.45, [C.talk, C.drinkStand, C.phone, C.stand], 0.1);
    case 'family': return mix(0.05, 0.45, 1, 0.9, 0.5, [C.stand, C.look, C.talk], 0.03);
    case 'seniors': return mix(0.9, 0, 0.5, 1, 0.4, [C.talk, C.stand, C.look], 0.02);
    case 'jogger': return mix(0, 0, 0.15, 1, 0.95, [C.stand, C.phone], 0);
    case 'staff': return mix(0.05, 0, 0, 1, 0.3, [C.stand, C.work, C.wait], 0);
    case 'mixed': return mix(0.12, 0.07, 0.42, 1, 0.55, [C.stand, C.phone, C.wait, C.look, C.talk]);
    default: { const never: never = s; return never; }
  }
});

/** Body for the k-th member of a party. The first member is always grown up. */
export function pickBody(style: number, k: number, r: number): number {
  if (style === S.jogger) return BODY.kit;
  const m = MIX[style];
  if (k > 0 && r < Math.min(0.8, m.child * 2.6)) return BODY.child;
  return r > 1 - m.senior ? BODY.senior : BODY.adult;
}

/** Profile used by placed groups flagged ambient. */
export function styleProfile(style: number) {
  switch (style) {
    case S.commuter: case S.office: return P.office;
    case S.tourist: case S.family: return P.tourist;
    case S.nightlife: return P.nightlife;
    case S.hawker: case S.shopper: case S.visitor: return P.market;
    default: return P.street;
  }
}

/** Dominant style of ordinary streets for a profile and hour. */
export function streetStyle(p: number, h: number, r: number): number {
  const rush = (h > 7.3 && h < 9.8) || (h > 17 && h < 19.5);
  switch (p) {
    case P.office: return r < 0.55 ? S.office : r < 0.9 ? S.commuter : S.mixed;
    case P.tourist: case P.show: return h > 21.5 && r < 0.3 ? S.nightlife : r < 0.68 ? S.tourist : r < 0.78 ? S.family : S.mixed;
    case P.civic: return rush && r < 0.4 ? S.commuter : r < 0.6 ? S.mixed : r < 0.85 ? S.tourist : S.family;
    case P.nightlife: return h > 17.5 || h < 3 ? (r < 0.8 ? S.nightlife : S.mixed) : (rush && r < 0.5 ? S.office : S.mixed);
    case P.market: return r < 0.45 ? S.tourist : r < 0.75 ? S.hawker : S.mixed;
    case P.park: return r < 0.2 ? S.seniors : r < 0.35 ? S.family : S.mixed;
    default: return rush && r < 0.6 ? S.commuter : r < 0.85 ? S.mixed : S.shopper;
  }
}
