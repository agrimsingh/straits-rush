// How hard two karts push each other apart after a contact, by how fast they closed.
import { tuning as liveTuning, type Tuning } from './tuning';
import type { KartState } from './types';

type Bump = Tuning['bump'];

/** Metres `k` may still be shoved along (nx, nz) before it nears an edge, wall or drop. */
export type ShoveRoom = (k: KartState, nx: number, nz: number, want: number) => number;

const ramp = (x: number, x0: number, x1: number, y0: number, y1: number) =>
  x1 > x0 ? y0 + (y1 - y0) * Math.min(1, Math.max(0, (x - x0) / (x1 - x0))) : y1;

/**
 * Relative separation speed (m/s) for a contact closing at `closing` m/s, before the mass split.
 * A graze gets `minPush`, a typical first contact `midPush` and a hard hit `maxPush`.
 * The anchors come from closing speeds measured in races, which barely change with speed class.
 */
export function bumpPush(closing: number, b: Bump = liveTuning.bump): number {
  const mid = Math.min(b.maxPush, Math.max(b.minPush, b.midPush));
  if (closing <= b.grazeClosing) return b.minPush;
  if (closing < b.midClosing) return ramp(closing, b.grazeClosing, b.midClosing, b.minPush, mid);
  return ramp(closing, b.midClosing, b.hardClosing, mid, b.maxPush);
}

/** Push of a clean side hit with room to spare: `bumpPush` plus the extra that hard side hits earn. */
export function sidePush(closing: number, b: Bump = liveTuning.bump): number {
  return bumpPush(closing, b) + Math.max(0, ramp(closing, b.extraFrom, b.extraFull, 0, b.sideExtra));
}

/** 0 for a graze up to 1 for a hard side hit, following the same curve as `sidePush`. */
export function bumpStrength(closing: number, b: Bump = liveTuning.bump): number {
  const span = b.maxPush + Math.max(0, b.sideExtra) - b.minPush;
  return span > 1e-6 ? Math.min(1, Math.max(0, (sidePush(closing, b) - b.minPush) / span)) : 0;
}

const settled = (k: KartState) => k.mode === 'ground' && !k.onOffroad && k.wallTime <= 0 && k.rampLaunch < 0 && k.surface !== 'glidePad';

/**
 * Push for one contact. `nx, nz` points from `a` to `c`; `wa, wc` are their shares.
 * The extra fades out toward front-to-back contacts and where either kart lacks room.
 * Both karts get the same share of it, so the mass split holds.
 */
export function contactPush(closing: number, a: KartState, c: KartState, nx: number, nz: number, wa: number, wc: number, b: Bump, room?: ShoveRoom): number {
  const base = bumpPush(closing, b);
  let extra = sidePush(closing, b) - base;
  if (extra <= 0 || !settled(a) || !settled(c) || Math.cos(a.heading - c.heading) < 0.3) return base;
  const along = Math.min(Math.abs(-Math.sin(a.heading) * nx - Math.cos(a.heading) * nz), Math.abs(-Math.sin(c.heading) * nx - Math.cos(c.heading) * nz));
  extra *= ramp(along, b.sideAlong, b.rearAlong, 1, 0);
  if (extra <= 0) return base;
  if (room) {
    const d = Math.max(0.5, b.decay);
    const fit = (k: KartState, s: number, w: number) => {
      const have = (base * w) / d, more = (extra * w) / d;
      return more > 1e-6 ? Math.min(1, Math.max(0, (room(k, nx * s, nz * s, have + more) - have) / more)) : 1;
    };
    extra *= fit(a, -1, wa);
    if (extra > 0) extra *= fit(c, 1, wc);
  }
  return base + extra;
}
