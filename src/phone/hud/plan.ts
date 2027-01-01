/** Where each race HUD cluster goes on a landscape phone, clear of the touch zones. */
import { PHONE_LAYOUT } from '../core/layout';

export interface Box { x: number; y: number; w: number; h: number }
export interface Insets { l: number; r: number; t: number; b: number }
export const NO_INSETS: Insets = { l: 0, r: 0, t: 0, b: 0 };

/** Sizes at scale 1, in CSS px. hudStyle.ts mirrors them. */
export const HUD = {
  /** Position, lap, timer and coins. */
  left: { w: 236, h: 64 },
  map: 104,
  speed: { w: 100, h: 50 },
  /** Item slots, shown only when no touch controls carry them. */
  item: { w: 80, h: 44 },
  gap: 8,
  tight: { left: { w: 200, h: 46 }, map: 76, speed: { w: 72, h: 34 } },
  /** Narrowest gap that takes centre messages in the top row. */
  midMin: 150,
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const overlaps = (a: Box, b: Box) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

/** Scale of the HUD for a viewport. */
export function hudScale(w: number, h: number): number {
  const long = Math.max(w, h), short = Math.min(w, h);
  return clamp(Math.min(long / 820, short / 390), 0.88, 1.5);
}

export interface PauseSpec { size: number; right: number }
export const PAUSE: PauseSpec = { size: Math.max(48, PHONE_LAYOUT.pause.size), right: PHONE_LAYOUT.margin };

/** Touch zones in viewport px. Each sits `margin` inside the safe area. */
export function touchZones(w: number, h: number, s: Insets = NO_INSETS, p: PauseSpec = PAUSE) {
  const L = PHONE_LAYOUT, m = L.margin, bottom = h - s.b - m, right = w - s.r - m;
  return {
    steer: { x: s.l + m, y: bottom - L.steer.height, w: w * L.steer.widthShare, h: L.steer.height },
    actions: { x: right - L.actions.width, y: bottom - L.actions.height, w: L.actions.width, h: L.actions.height },
    pause: { x: w - s.r - p.right - p.size, y: s.t + m, w: p.size, h: p.size },
  };
}

export interface HudPlan {
  k: number;
  /** Slim layout for short viewports. */
  tight: boolean;
  left: Box; map: Box; speed: Box; item: Box; fx: Box;
  /** Column for centre messages. */
  mid: Box;
  /** Whether that column starts in the top row. */
  midTop: boolean;
  /** Callout stack under the left cluster. */
  calls: Box;
}

/** `leftW` is the measured width of the left cluster at scale 1. */
export function planHud(w: number, h: number, s: Insets = NO_INSETS, pause: Box = touchZones(w, h, s).pause, leftW = 0): HudPlan {
  const m = PHONE_LAYOUT.margin, z = touchZones(w, h, s);
  const x0 = s.l + m, x1 = w - s.r - m;
  // The pause button normally holds the top-right corner; elsewhere the clusters step around it.
  const corner = pause.y < s.t + m + 70 && pause.x + pause.w > x1 - 20;
  const right = corner ? pause.x - 8 : x1;
  const floor = Math.min(z.steer.y, z.actions.y) - 6;
  // Short viewports, such as a browser with its bars showing, get a slimmer row.
  const tight = floor - (s.t + m) < 118;
  const y0 = s.t + (tight ? 6 : m), room = floor - y0;
  const L = tight ? HUD.tight : HUD;
  const across = L.left.w + L.speed.w + L.map + HUD.gap * 3;
  // Give up some size before giving up the top centre.
  const want = Math.min(hudScale(w, h), (right - x0) / across, room / (L.left.h + (tight ? 30 : 50)));
  const k = Math.max(tight ? 0.8 : 0.72, Math.min(want, Math.max(0.84, (right - x0 - HUD.midMin) / (across + HUD.gap))));
  const g = (tight ? 5 : HUD.gap) * k, S = (b: { w: number; h: number }) => ({ w: b.w * k, h: b.h * k });
  const pad = { x: pause.x - 6, y: pause.y - 6, w: pause.w + 12, h: pause.h + 12 };
  const dodge = (b: Box) => { if (!corner && overlaps(b, pad)) b.x = pad.x - b.w; return b; };

  const left: Box = { x: x0, y: y0, ...S({ w: leftW > 0 ? Math.max(leftW, 120) : L.left.w, h: L.left.h }) };
  if (!corner && overlaps(left, pad)) left.x = pad.x + pad.w;
  const ms = Math.min(L.map * k, Math.max(56, room));
  const map = dodge({ x: right - ms, y: y0, w: ms, h: ms });
  const sp = S(L.speed);
  const speed = dodge({ x: map.x - g - sp.w, y: y0, ...sp });

  const from = left.x + left.w + g, to = speed.x - g, free = to - from;
  // Under the speedometer, which keeps the top centre free.
  const it = S(HUD.item);
  let item: Box = { x: speed.x + speed.w - it.w, y: speed.y + speed.h + g, ...it };
  if (item.y + item.h > z.actions.y && free >= it.w) item = { x: from, y: y0, ...it };
  const fx = 26 * k;
  const fxAt: Box = tight ? { x: speed.x - g - fx, y: y0, w: fx, h: fx } : { x: speed.x + speed.w - fx, y: speed.y + speed.h + g, w: fx, h: fx };

  const under = left.y + left.h + g;
  const calls: Box = { x: x0, y: under, w: left.w, h: Math.max(24, z.steer.y - under) };

  const end = tight ? fxAt.x - g : to, gap = end - from;
  const midTop = gap >= (tight ? 120 : HUD.midMin);
  let mid: Box;
  if (midTop) {
    const mw = Math.min(gap, 340 * k);
    mid = { x: clamp(w / 2 - mw / 2, from, end - mw), y: y0, w: mw, h: h * 0.5 - y0 };
  } else {
    const mw = Math.min(w * 0.46, 320 * k), top = Math.max(under + 32 * k, map.y + map.h + g);
    mid = { x: (w - mw) / 2, y: top, w: mw, h: Math.max(60, h * 0.6 - top) };
  }
  return { k, tight, left, map, speed, item, fx: fxAt, mid, midTop, calls };
}

/**
 * Threat markers flank the kart at about its mid-height, centred on it and clear of the space beneath.
 * `kart` is the kart's centre on screen when known; `avoid` holds the drawn controls.
 */
export function threatAt(w: number, h: number, side: number, lift: number, kart?: [number, number], avoid: readonly Box[] = []): [number, number] {
  const cx = clamp(kart?.[0] ?? w / 2, w * 0.4, w * 0.6), cy = clamp(kart?.[1] ?? h * 0.7, h * 0.58, h * 0.76);
  const x = cx + side * clamp(h * 0.27, 88, 150), r = 24;
  let y = cy - h * 0.06 * lift;
  // Where a drawn control crowds the kart, rise just above it.
  for (const b of avoid) if (overlaps({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }, b)) y = Math.max(h * 0.45, b.y - r);
  return [x, y];
}
