/** Landscape-only racing: the rotate prompt, the pause behind it and the Android fullscreen lock. */

export const isPortrait = (w: number, h: number) => h > w;

export interface HoldTarget {
  /** A race exists. */
  racing(): boolean;
  /** A race is being launched or loaded. */
  loading(): boolean;
  paused(): boolean;
  pause(on: boolean): void;
  /** A menu that owns the pause is open. */
  menuOpen(): boolean;
}

/**
 * Covers the game while a race is held in portrait and pauses it. Only a pause taken here is
 * released again, and never from under an open menu.
 */
export class RotateHold {
  shown = false;
  private owned = false;
  private asking = false;
  private waiting: ((go: boolean) => void)[] = [];
  constructor(private t: HoldTarget, private show: (on: boolean, launching: boolean) => void) {}

  get pending() { return this.waiting.length > 0; }

  /** Resolves true once the screen is landscape, or false when the player backs out. */
  whenLandscape(portrait: boolean): Promise<boolean> {
    if (!portrait) return Promise.resolve(true);
    const p = new Promise<boolean>((r) => this.waiting.push(r));
    this.sync(true);
    return p;
  }
  cancel(portrait: boolean) { this.release(false); this.sync(portrait); }
  private release(go: boolean) { for (const r of this.waiting.splice(0)) r(go); }

  sync(portrait: boolean) {
    const t = this.t;
    if (!portrait && this.waiting.length) this.release(true);
    const racing = t.racing(), launching = this.waiting.length > 0 || t.loading();
    const want = portrait && (racing || launching);
    const asking = want && this.waiting.length > 0 && !racing;
    if (want !== this.shown || asking !== this.asking) { this.shown = want; this.asking = asking; this.show(want, asking); }
    if (want) {
      // Loading pauses and resumes on its own; take over once it is done.
      if (racing && !t.loading() && !t.paused()) { t.pause(true); this.owned = true; }
    } else if (this.owned) {
      this.owned = false;
      if (racing && t.paused() && !t.menuOpen() && !t.loading()) t.pause(false);
    }
  }
  /** The race went away, and its pause with it. */
  forget() { this.owned = false; }
}

interface LockEnv {
  userAgent: string;
  doc: { fullscreenElement?: Element | null; fullscreenEnabled?: boolean; documentElement: { requestFullscreen?(o?: FullscreenOptions): Promise<void> } };
  orientation?: { lock?(o: string): Promise<void> } | null;
  standalone?: boolean;
}

export const canLock = (e: LockEnv) => /android/i.test(e.userAgent) && (!!e.doc.fullscreenEnabled || !!e.standalone);

/** Ask for fullscreen and a landscape lock. Must run inside a user gesture. Never throws. */
export async function lockLandscape(e: LockEnv): Promise<boolean> {
  if (!canLock(e)) return false;
  try {
    if (!e.standalone && !e.doc.fullscreenElement && e.doc.fullscreenEnabled) await e.doc.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
  } catch { /* refused */ }
  try {
    if (!e.orientation?.lock) return false;
    await e.orientation.lock('landscape');
    return true;
  } catch { return false; }
}

export const lockEnv = (): LockEnv => ({
  userAgent: navigator.userAgent, doc: document, orientation: screen.orientation as unknown as LockEnv['orientation'],
  standalone: matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches,
});
