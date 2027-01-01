/** Tells frames of real play apart from display refreshes that pass while the engine loads. */

/** Engine internals read defensively; any that are missing count as "not loading". */
export interface LoadState {
  /** On until the first scene has settled. The engine throttles its frames meanwhile. */
  bootTrace?: { on?: boolean };
  /** Frames are held while a race starts or settles. */
  starting?: boolean;
  held?: boolean;
  /** A start that outlasted its safety valve. */
  holdSim?: boolean;
}

export const isLoading = (g: LoadState | null | undefined): boolean => !!g && (g.bootTrace?.on === true || g.starting === true || g.held === true || g.holdSim === true);

/**
 * Passes one sample per frame the engine ran. While loading, and on refreshes the engine skipped,
 * its CPU counters are stale and the refresh interval says nothing about the cost of play.
 */
export class LoadGate {
  private idle = 0;

  /** Returns the interval to measure, or 0 to skip this refresh. */
  step(dtMs: number, stepped: boolean, loading: boolean): number {
    if (loading) { this.idle = -1; return 0; }
    // The first interval after loading still spans part of it.
    if (this.idle < 0) { this.idle = 0; return 0; }
    if (!stepped) { this.idle += dtMs; return 0; }
    const ms = this.idle + dtMs;
    this.idle = 0;
    return ms;
  }
}
