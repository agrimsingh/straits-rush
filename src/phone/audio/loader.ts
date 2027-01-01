/** Fetches and decodes phone sounds on demand. */
import { assetIO } from '../../core/assets-io';
import { AUDIO_BASE, BANK, SFX_RATE, spriteShift } from './bank';

export interface Sound { buf: AudioBuffer; shift: number }
export type Fetch = (file: string) => Promise<ArrayBuffer>;

export const fetchSound: Fetch = (file) => assetIO.read(AUDIO_BASE + file);

/** decodeAudioData in both its promise and callback forms. */
export function decode(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((res, rej) => {
    try {
      const p = ctx.decodeAudioData(data, res, rej) as Promise<AudioBuffer> | undefined;
      p?.then?.(res, rej);
    } catch (e) { rej(e); }
  });
}

/** A decoder at `rate`, so buffers stay small whatever rate the output runs at. */
export function decoder(ctx: BaseAudioContext, rate: number): BaseAudioContext {
  const g = globalThis as any, O = g.OfflineAudioContext ?? g.webkitOfflineAudioContext;
  try { if (O) return new O(1, 1, rate); } catch { /* fall back to the output rate */ }
  return ctx;
}

const isSprite = (f: string) => !f.startsWith('s-');

export class Sounds {
  private ready = new Map<string, Sound>();
  private pending = new Map<string, Promise<Sound | null>>();
  private tokens = new Map<string, object>();
  private dec: BaseAudioContext;
  bytes = 0;
  pcm = 0;
  failed = 0;
  private closed = false;

  constructor(ctx: BaseAudioContext, readonly fetch: Fetch = fetchSound) { this.dec = decoder(ctx, SFX_RATE); }

  get(file: string): Sound | undefined { return this.ready.get(file); }
  get count() { return this.ready.size; }

  load(file: string): Promise<Sound | null> {
    const hit = this.ready.get(file);
    if (hit) return Promise.resolve(hit);
    let p = this.pending.get(file);
    if (p) return p;
    const token = {};
    this.tokens.set(file, token);
    p = (async () => {
      try {
        const data = await this.fetch(file);
        this.bytes += data.byteLength;
        const buf = await decode(this.dec, data);
        if (this.closed || this.tokens.get(file) !== token) return null;
        const s = { buf, shift: isSprite(file) ? spriteShift(buf.getChannelData(0), buf.sampleRate, BANK.mark) : 0 };
        this.ready.set(file, s); this.pending.delete(file); this.tokens.delete(file);
        this.pcm += buf.length * 4 * buf.numberOfChannels;
        return s;
      } catch { this.failed++; return null; } // stays in `pending`, so a missing file is asked for once
    })();
    this.pending.set(file, p);
    return p;
  }

  drop(file: string) {
    const s = this.ready.get(file);
    if (s) { this.pcm -= s.buf.length * 4 * s.buf.numberOfChannels; this.ready.delete(file); }
    this.pending.delete(file); this.tokens.delete(file);
  }

  /** Drop every loaded file that `keep` rejects. */
  retain(keep: (file: string) => boolean) {
    for (const f of [...this.ready.keys(), ...this.pending.keys()]) if (!keep(f)) this.drop(f);
  }

  close() { this.closed = true; this.ready.clear(); this.pending.clear(); this.tokens.clear(); this.pcm = 0; }
}
