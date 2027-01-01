/** Fetches and decodes samples, converting them off the critical path in small slices. */
import { fetchAssetUrl } from '../../core/assets-io';
import type { Pcm } from '../mix/dsp';
import { withLead } from '../mix/dsp';
import { decode } from './output';

export type Urgency = 0 | 1 | 2; // 0 now, 1 soon, 2 background

interface Job { file: string; u: Urgency }

const SLICE = 32768; // frames per conversion step

export interface LoadStats { bytes: number; files: number; maxSliceMs: number; pcmBytes: number }

export class Loader {
  private state = new Map<string, 'queued' | 'loading' | 'ok' | 'failed'>();
  private todo: Job[] = [];
  private busy = 0;
  private slices: (() => boolean)[] = [];
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  private dead = new Set<string>();
  private sizes = new Map<string, number>();
  /** Compressed bytes of evicted files, so bringing them back costs no download. */
  private kept = new Map<string, ArrayBuffer>();
  private keptBytes = 0;
  closed = false;
  /** Background jobs wait while this is set. */
  holdBackground = false;
  keep: ((f: string) => boolean) | null = null;
  readonly stats: LoadStats = { bytes: 0, files: 0, maxSliceMs: 0, pcmBytes: 0 };

  constructor(private ctx: BaseAudioContext, private url: (f: string) => string, private done: (f: string, p: Pcm | null) => void, private drop: (f: string) => void) {}

  status(f: string) { return this.state.get(f); }
  get loaded() { return this.sizes.size; }
  get idle() { return !this.busy && !this.todo.some((j) => j.u < 2 || !this.holdBackground); }

  load(file: string | undefined, u: Urgency = 2) {
    if (!file || this.closed) return;
    this.dead.delete(file);
    const st = this.state.get(file);
    if (st) {
      if (st === 'queued') { const j = this.todo.find((q) => q.file === file); if (j && u < j.u) { j.u = u; this.sort(); this.pump(); } }
      return;
    }
    this.state.set(file, 'queued');
    this.todo.push({ file, u });
    this.sort();
    this.pump();
  }
  private sort() { this.todo.sort((a, b) => a.u - b.u); }
  release() { this.holdBackground = false; this.pump(); }

  private pump() {
    while (!this.closed && this.todo.length) {
      const j = this.todo[0];
      if (j.u === 2 && this.holdBackground) return;
      if (this.busy >= (j.u === 0 ? 8 : j.u === 1 ? 5 : 3)) return;
      this.todo.shift();
      void this.run(j.file);
    }
  }

  private async run(file: string) {
    this.busy++;
    this.state.set(file, 'loading');
    let pcm: Pcm | null = null;
    try {
      let raw = this.kept.get(file);
      if (!raw) {
        const r = await fetchAssetUrl(this.url(file));
        if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html')) throw new Error('missing');
        raw = await r.arrayBuffer();
        this.stats.bytes += raw.byteLength; this.stats.files++;
        if (this.keep?.(file) && this.keptBytes + raw.byteLength < 16e6) { this.kept.set(file, raw); this.keptBytes += raw.byteLength; }
      }
      if (this.kept.has(file)) raw = raw.slice(0); // decoding detaches the buffer
      // decodeAudioData itself runs on a browser thread.
      const buf = this.dead.has(file) || this.closed ? null : await decode(this.ctx, raw);
      if (buf?.length) pcm = await this.convert(buf);
    } catch { pcm = null; }
    this.busy--;
    if (this.closed) return;
    if (this.dead.delete(file)) this.state.delete(file);
    else {
      this.state.set(file, pcm ? 'ok' : 'failed');
      if (pcm) { const n = pcm.length * 2 * pcm.ch.length; this.sizes.set(file, n); this.stats.pcmBytes += n; }
      this.done(file, pcm);
    }
    this.pump();
  }

  free(file: string) {
    const st = this.state.get(file);
    if (st === 'queued') { this.todo = this.todo.filter((j) => j.file !== file); this.state.delete(file); }
    else if (st === 'loading') this.dead.add(file);
    else if (st === 'ok') {
      this.state.delete(file);
      this.stats.pcmBytes -= this.sizes.get(file) ?? 0; this.sizes.delete(file);
      this.drop(file);
    }
  }

  private convert(buf: AudioBuffer): Promise<Pcm> {
    const n = buf.length, nc = Math.min(2, buf.numberOfChannels);
    const src = [buf.getChannelData(0), nc > 1 ? buf.getChannelData(1) : null];
    const out = Array.from({ length: nc }, () => new Int16Array(n + 2));
    let i = 0;
    const step = () => {
      const end = Math.min(n, i + SLICE);
      for (let c = 0; c < nc; c++) {
        const s = src[c]!, d = out[c];
        for (let k = i; k < end; k++) { const v = s[k] * 32767; d[k] = v > 32767 ? 32767 : v < -32767 ? -32767 : v; }
      }
      i = end;
      return i >= n;
    };
    return new Promise((res) => {
      this.slices.push(() => { if (!step()) return false; res(withLead(buf.sampleRate, n, out)); return true; });
      this.schedule();
    });
  }
  private schedule() { if (!this.timer) this.timer = setTimeout(this.work, 8); }
  /** About 1 ms of conversion per wake-up. */
  private work = () => {
    this.timer = 0;
    if (this.closed) return;
    const t0 = performance.now();
    do { if (this.slices[0]()) this.slices.shift(); } while (this.slices.length && performance.now() - t0 < 0.8);
    this.stats.maxSliceMs = Math.max(this.stats.maxSliceMs, performance.now() - t0);
    if (this.slices.length) this.schedule();
  };
  close() { this.closed = true; this.todo = []; this.slices = []; if (this.timer) clearTimeout(this.timer); }
}
