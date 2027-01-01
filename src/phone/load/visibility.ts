/** Stops the game while the page is hidden. */

export interface HideHost {
  /** True when a race is running that the player should come back to paused. */
  pausable(): boolean;
  /** Open the pause menu, or hold the simulation. Returns true when the caller must resume it itself. */
  pause(): boolean;
  resume(): void;
  stopFrames(): void;
  startFrames(): void;
}

export class HideGuard {
  hidden = false;
  private owed = false;
  private offs: (() => void)[] = [];

  constructor(private host: HideHost, doc: EventTarget & { hidden: boolean } = document, win: EventTarget = window) {
    const on = (t: EventTarget, ev: string, fn: () => void) => { t.addEventListener(ev, fn); this.offs.push(() => t.removeEventListener(ev, fn)); };
    on(doc, 'visibilitychange', () => this.set(doc.hidden));
    // iOS Safari fires pagehide when the app is switched away or the page enters the back-forward cache.
    on(win, 'pagehide', () => this.set(true));
    on(win, 'pageshow', () => this.set(doc.hidden));
    on(doc, 'freeze', () => this.set(true));
    on(doc, 'resume', () => this.set(doc.hidden));
    // Input proves the page is back, should a browser skip the event that says so.
    for (const ev of ['focus', 'pointerdown', 'keydown']) on(win, ev, () => { if (this.hidden && !doc.hidden) this.set(false); });
    if (doc.hidden) this.set(true);
  }

  set(h: boolean) {
    if (h === this.hidden) return;
    this.hidden = h;
    if (h) {
      this.owed = this.host.pausable() && this.host.pause();
      this.host.stopFrames();
    } else {
      if (this.owed) { this.owed = false; this.host.resume(); }
      this.host.startFrames();
    }
  }

  dispose() { this.offs.splice(0).forEach((f) => f()); }
}
