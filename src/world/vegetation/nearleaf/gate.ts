/** Shows near foliage only in races on its tracks, whether the race opened directly or from the menu. */

export const NEARLEAF_TRACKS: readonly string[] = ['river-run'];
export const nearleafOn = (track: string | null | undefined) => !!track && NEARLEAF_TRACKS.includes(track);

/** Keeps near foliage to one set of site models, `base` to `base + count`, with changes to its look. */
export interface NearOnly { base: number; count: number; look: Record<string, readonly [number, number, number, number]> }

export interface NearHost { showNear(on: boolean): Promise<void> | undefined }

export class NearGate {
  private host: NearHost | null = null;
  private on = false;

  /** The renderer may arrive after the race has started. */
  attach(h: NearHost) { this.host = h; if (this.on) void h.showNear(true); }
  start(track: string): Promise<void> | undefined { this.on = nearleafOn(track); return this.host?.showNear(this.on); }
  stop() { this.on = false; void this.host?.showNear(false); }
  dispose() { this.on = false; this.host = null; }
}
