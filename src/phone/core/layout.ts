/**
 * Screen zones in landscape, in CSS pixels inside the safe area. Touch controls live in these zones
 * and the HUD stays out of them. Also published as CSS variables on <html class="phone">.
 *
 * Each zone is inset from the safe-area edges by `margin`. The steer zone hugs the bottom-left corner
 * and the action zone the bottom-right. The pause button takes the top-right corner, which keeps the
 * top centre free for the countdown and banners.
 */
export const PHONE_LAYOUT = {
  /** Bottom-left steering zone: width as a share of the screen, height in px. */
  steer: { widthShare: 0.42, height: 190 },
  /** Bottom-right action cluster (drift, item, brake). */
  actions: { width: 250, height: 200 },
  /** Pause button in the top-right corner. Owned by touch controls. */
  pause: { size: 48 },
  /** Margin from the safe-area edge. */
  margin: 12,
  /** Stacking inside #ui: controls sit above the HUD and below menus. */
  z: { hud: 1, controls: 5 },
};

export interface PhoneRect { x: number; y: number; w: number; h: number }
export interface PhoneInsets { l: number; r: number; t: number; b: number }

/** Distance from the right safe-area edge to the right side of the pause button. */
export const pauseRight = () => PHONE_LAYOUT.margin;

/** The zones in viewport pixels. */
export function phoneZones(width: number, height: number, safe: PhoneInsets = { l: 0, r: 0, t: 0, b: 0 }): { steer: PhoneRect; actions: PhoneRect; pause: PhoneRect } {
  const L = PHONE_LAYOUT, m = L.margin, bottom = height - safe.b - m, right = width - safe.r - m;
  return {
    steer: { x: safe.l + m, y: bottom - L.steer.height, w: width * L.steer.widthShare, h: L.steer.height },
    actions: { x: right - L.actions.width, y: bottom - L.actions.height, w: L.actions.width, h: L.actions.height },
    pause: { x: width - safe.r - pauseRight() - L.pause.size, y: safe.t + m, w: L.pause.size, h: L.pause.size },
  };
}

export function publishLayout(root: HTMLElement = document.documentElement) {
  const L = PHONE_LAYOUT, set = (k: string, v: string) => root.style.setProperty(k, v);
  set('--phone-steer-w', `${L.steer.widthShare * 100}vw`);
  set('--phone-steer-h', `${L.steer.height}px`);
  set('--phone-actions-w', `${L.actions.width}px`);
  set('--phone-actions-h', `${L.actions.height}px`);
  set('--phone-pause-size', `${L.pause.size}px`);
  set('--phone-pause-r', `${pauseRight()}px`);
  set('--phone-margin', `${L.margin}px`);
  set('--phone-safe-l', 'env(safe-area-inset-left, 0px)');
  set('--phone-safe-r', 'env(safe-area-inset-right, 0px)');
  set('--phone-safe-t', 'env(safe-area-inset-top, 0px)');
  set('--phone-safe-b', 'env(safe-area-inset-bottom, 0px)');
}
