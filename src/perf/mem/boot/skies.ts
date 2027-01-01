import type { Texture, WebGLRenderer } from 'three';

/** The skies a crossfade actually samples. */
export function skiesFor<K>(a: K, b: K, t: number): K[] {
  if (t >= 1) return [b];
  return t > 0 && a !== b ? [a, b] : [a];
}

export interface SkyIO<K, B> {
  load(id: K): Promise<B | null>;
  decode(blob: B): Promise<Texture | null>;
  /** Lets a loading screen wait for a decode. */
  track(p: Promise<unknown>): void;
  /** Called once the wanted skies are decoded. */
  arrived(): void;
  upload?(t: Texture): void;
}

/**
 * Keeps every sky photograph compressed and only the ones the current hour shows decoded.
 * Time of day is fixed for a race, so that is one or two of the five.
 */
export class SkyShelf<K, B = Blob> {
  private blobs = new Map<K, B>();
  private live = new Map<K, Texture>();
  private busy = new Set<K>();
  private want = new Set<K>();
  private ready = false;
  private dead = false;
  /** Once the clock runs, keep whatever has been decoded. */
  keepAll = false;

  constructor(private ids: readonly K[], private io: SkyIO<K, B>) {}

  /** Fetch the compressed files. False when any is missing. */
  async open(): Promise<boolean> {
    await Promise.all(this.ids.map(async (id) => {
      const b = await this.io.load(id).catch(() => null);
      if (b && !this.dead) this.blobs.set(id, b);
    }));
    this.ready = !this.dead && this.blobs.size === this.ids.length;
    return this.ready;
  }

  get available(): boolean { return this.ready; }
  get resident(): K[] { return [...this.live.keys()]; }
  get(id: K): Texture | undefined { return this.live.get(id); }

  /** Ask for these skies. True when all are decoded; otherwise `arrived` fires later. */
  need(ids: readonly K[]): boolean {
    if (!this.ready) return false;
    this.want = new Set(ids);
    let ok = true;
    for (const id of ids) {
      if (this.live.has(id)) continue;
      ok = false;
      if (!this.busy.has(id)) {
        const p: Promise<void> = this.load(id).finally(() => pending.delete(p));
        pending.add(p);
        this.io.track(p);
      }
    }
    return ok;
  }

  private async load(id: K) {
    this.busy.add(id);
    const t = await this.io.decode(this.blobs.get(id)!).catch(() => null);
    this.busy.delete(id);
    if (!t) { if (!this.dead) { this.ready = false; this.io.arrived(); } return; }
    if (this.dead || (!this.keepAll && !this.want.has(id))) { dropSky(t); return; }
    this.io.upload?.(t);
    this.live.set(id, t);
    if ([...this.want].every((k) => this.live.has(k))) this.io.arrived();
  }

  /** Free decoded skies the current hour does not use. Call after drawing with the wanted ones. */
  trim() {
    if (this.keepAll) return;
    for (const [id, t] of this.live) if (!this.want.has(id)) { dropSky(t); this.live.delete(id); }
  }

  dispose() {
    this.dead = true; this.ready = false;
    for (const t of this.live.values()) dropSky(t);
    this.live.clear(); this.blobs.clear();
  }
}

function dropSky(t: Texture) {
  t.dispose();
  (t.image as { close?: () => void } | null)?.close?.();
}

/** Put a sky on the GPU now and let go of its decoded pixels; the shelf decodes again if it needs them. */
export function uploadSky(r: WebGLRenderer, t: Texture) {
  r.initTexture(t);
  const img = t.image as ImageBitmap;
  const { width, height } = img;
  t.source.dataReady = false;
  t.source.data = { width, height };
  img.close?.();
}

/** Pending decodes of every shelf, for callers that change the hour and draw at once. */
const pending = new Set<Promise<unknown>>();
export const skiesLoading = (): boolean => pending.size > 0;
export async function skiesReady(): Promise<void> { while (pending.size) await Promise.all([...pending]); }
