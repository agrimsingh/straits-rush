/** Message handling around a Mixer, used inside the worklet and by the main-thread fallback. */
import { Mixer } from './core';
import { withLead } from './dsp';
import type { Cmd, FullBank } from './commands';

export type ToMix =
  | { m: 'init'; bank: FullBank; seed: number | string; maxVoices: number; partial?: boolean }
  | { m: 'bank'; bank: FullBank }
  | { m: 'pcm'; file: string; sr: number; length: number; ch: Int16Array[] }
  | { m: 'drop'; file: string }
  | { m: 'cmds'; cmds: Cmd[] };

export interface MixStats { voices: number; peak: number; time: number; stolen: number; dropped: number }

export class MixHost {
  mixer: Mixer | null = null;
  private done = 0;
  constructor(readonly sr: number) {}
  receive(msg: ToMix) {
    if (msg.m === 'init') { this.mixer = new Mixer(this.sr, { bank: msg.bank, seed: msg.seed, maxVoices: msg.maxVoices, partial: msg.partial }); return; }
    const x = this.mixer;
    if (!x) return;
    if (msg.m === 'bank') x.setBank(msg.bank);
    else if (msg.m === 'pcm') x.addSample(msg.file, withLead(msg.sr, msg.length, msg.ch));
    else if (msg.m === 'drop') x.dropSample(msg.file);
    else for (const c of msg.cmds) { try { x.apply(c); } catch { /* skip malformed command */ } }
  }
  render(L: Float32Array, R: Float32Array) {
    if (!this.mixer) return;
    this.mixer.render(L, R, L.length);
    this.done += L.length;
  }
  get due() { return this.done >= this.sr / 4; }
  stats(): MixStats {
    const x = this.mixer!;
    const s = { voices: x.activeVoices, peak: x.peak, time: x.time, stolen: x.stolen, dropped: x.dropped };
    this.done = 0;
    return s;
  }
}
