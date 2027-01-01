/** Streams a music loop: the compressed pieces stay in memory, only the next two or three are decoded. */
import type { Pieces } from './bank';
import { decode, decoder, type Fetch } from './loader';

const RATE = 32000;
/** Overlap between pieces hides any seam. */
const SEAM = 0.03;
const AHEAD = 3;

interface Playing { src: AudioBufferSourceNode; g: GainNode; end: number; bytes: number }

export class MusicStream {
  private dec: BaseAudioContext;
  private cache = new Map<string, ArrayBuffer>();
  private loading = new Map<string, Promise<ArrayBuffer>>();
  private out: GainNode | null = null;
  private ref: Pieces | null = null;
  private data: ArrayBuffer | null = null;
  private live: Playing[] = [];
  private gen = 0;
  private next = 0;
  private at = 0;
  private rate = 1;
  private filling = false;
  private timer: ReturnType<typeof setInterval> | 0 = 0;
  bytes = 0;

  constructor(private ctx: BaseAudioContext, private dest: AudioNode, private fetch: Fetch) { this.dec = decoder(ctx, RATE); }

  get pcm() { let n = 0; for (const p of this.live) n += p.bytes; return n; }
  get held() { let n = 0; for (const b of this.cache.values()) n += b.byteLength; return n; }
  get playing() { return this.live.length > 0; }

  private get(file: string): Promise<ArrayBuffer> {
    const hit = this.cache.get(file);
    if (hit) { this.cache.delete(file); this.cache.set(file, hit); return Promise.resolve(hit); }
    let p = this.loading.get(file);
    if (p) return p;
    p = this.fetch(file).then((b) => {
      this.bytes += b.byteLength;
      this.cache.set(file, b);
      // The menu theme and one race theme are enough to hold.
      while (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value!);
      return b;
    }).finally(() => this.loading.delete(file));
    this.loading.set(file, p);
    return p;
  }
  prefetch(ref: Pieces) { this.get(ref.file).catch(() => {}); }

  start(ref: Pieces, gain: number, fade: number, rate = 1, offset = 0) {
    this.stop(fade);
    const gen = ++this.gen;
    const out = (this.out = this.ctx.createGain());
    out.gain.value = 0;
    out.connect(this.dest);
    this.ref = ref; this.rate = rate; this.data = null; this.filling = false;
    this.get(ref.file).then((b) => {
      if (gen !== this.gen) return;
      this.data = b;
      const o = ((offset % ref.dur) + ref.dur) % ref.dur;
      this.next = Math.max(0, ref.cuts.findIndex((c) => o < c[2] + c[3]));
      this.skip = o - ref.cuts[this.next][2];
      this.at = 0;
      this.level = gain; this.fadeIn = Math.max(0.02, fade);
      this.timer = setInterval(() => this.fill(), 500);
      this.fill();
    }).catch(() => {});
    this.level = gain;
  }
  private skip = 0;
  private level = 0;
  private fadeIn = 0;

  setGain(gain: number, t = 0.3) {
    this.level = gain;
    if (!this.out || !this.at) return;
    const g = this.out.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(gain, now + Math.max(0.02, t));
  }

  private async fill() {
    const ref = this.ref, data = this.data, out = this.out;
    if (this.filling || !ref || !data || !out) return;
    const now = this.ctx.currentTime;
    if (this.live.length && this.live[0].end < now) this.live = this.live.filter((p) => p.end >= now);
    if (this.at > now + AHEAD) return;
    const gen = this.gen;
    this.filling = true;
    try {
      while (gen === this.gen && this.at < this.ctx.currentTime + AHEAD) {
        const [off, len, , dur] = ref.cuts[this.next];
        const buf = await decode(this.dec, data.slice(off, off + len));
        if (gen !== this.gen) return;
        const t = this.ctx.currentTime;
        if (!this.at) {
          this.at = t + 0.05;
          out.gain.setValueAtTime(0, this.at); out.gain.linearRampToValueAtTime(this.level, this.at + this.fadeIn);
        } else if (this.at < t + 0.02) this.at = t + 0.05; // the page stalled; carry on from here
        const skip = this.skip; this.skip = 0;
        const span = (dur - skip) / this.rate, seam = SEAM / this.rate;
        const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
        src.buffer = buf; src.playbackRate.value = this.rate;
        g.gain.setValueAtTime(0, this.at); g.gain.linearRampToValueAtTime(1, this.at + seam);
        g.gain.setValueAtTime(1, this.at + span); g.gain.linearRampToValueAtTime(0, this.at + span + seam);
        src.connect(g); g.connect(out);
        src.start(this.at, ref.pad + skip, dur - skip + SEAM);
        src.onended = () => { src.disconnect(); g.disconnect(); };
        this.live.push({ src, g, end: this.at + span + seam, bytes: buf.length * 4 });
        this.at += span;
        this.next = (this.next + 1) % ref.cuts.length;
      }
    } catch { if (gen === this.gen) this.at = Infinity; /* give up on this loop */ }
    finally { if (gen === this.gen) this.filling = false; }
  }

  stop(fade = 0.3) {
    this.gen++;
    if (this.timer) clearInterval(this.timer);
    this.timer = 0;
    const out = this.out, now = this.ctx.currentTime, f = Math.max(0.02, fade);
    if (out) {
      out.gain.cancelScheduledValues(now); out.gain.setValueAtTime(out.gain.value, now); out.gain.linearRampToValueAtTime(0, now + f);
      for (const p of this.live) try { p.src.stop(now + f + 0.02); } catch { /* already stopped */ }
      setTimeout(() => out.disconnect(), (f + 0.2) * 1000);
    }
    this.out = null; this.ref = null; this.data = null; this.live = []; this.at = 0; this.filling = false;
  }

  close() { this.stop(0.02); this.cache.clear(); }
}
