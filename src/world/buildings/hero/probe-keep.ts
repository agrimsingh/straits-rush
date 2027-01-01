// Finished probe captures of sites that left the live set, kept so a site that returns need not capture again.

/** The conditions a capture was drawn under. */
export interface Conditions { hours: number; weather: string; quality: string; light: number[] }

/** Hours of drift and change in any lighting term beyond which a kept capture is stale. */
export const DRIFT_HOURS = 0.25, DRIFT_LIGHT = 0.1;

export function sameConditions(a: Conditions, b: Conditions) {
  if (a.weather !== b.weather || a.quality !== b.quality || a.light.length !== b.light.length) return false;
  const h = Math.abs(a.hours - b.hours) % 24;
  if (Math.min(h, 24 - h) > DRIFT_HOURS) return false;
  return a.light.every((v, i) => Math.abs(v - b.light[i]!) <= DRIFT_LIGHT);
}

interface Kept<T> { key: string; mb: number; value: T; at: Conditions }

/** Least recently parked captures go first once `budget` MB is exceeded. */
export class KeptCaptures<T> {
  private list: Kept<T>[] = [];
  constructor(public budget: number, private free: (v: T) => void) {}
  get mb() { return this.list.reduce((s, k) => s + k.mb, 0); }
  get size() { return this.list.length; }

  /** False when the capture cannot be kept; the caller still owns it then. */
  park(key: string, mb: number, value: T, at: Conditions): boolean {
    if (!(mb <= this.budget)) return false;
    const old = this.remove(key); if (old) this.free(old.value);
    this.list.push({ key, mb, value, at });
    while (this.mb > this.budget) this.free(this.list.shift()!.value);
    return true;
  }
  private remove(key: string) {
    const i = this.list.findIndex((k) => k.key === key);
    return i < 0 ? undefined : this.list.splice(i, 1)[0];
  }
  /** The kept capture, unless conditions have moved on, in which case it is freed. */
  take(key: string, now: Conditions): T | undefined {
    const k = this.remove(key); if (!k) return undefined;
    if (sameConditions(k.at, now)) return k.value;
    this.free(k.value); return undefined;
  }
  /** Free every capture drawn under other conditions. */
  prune(now: Conditions) {
    if (!this.list.length) return;
    this.list = this.list.filter((k) => { if (sameConditions(k.at, now)) return true; this.free(k.value); return false; });
  }
  clear() { for (const k of this.list.splice(0)) this.free(k.value); }
}
