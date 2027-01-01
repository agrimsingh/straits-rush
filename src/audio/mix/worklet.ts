import { MixHost, type ToMix } from './host';

declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(); }
declare function registerProcessor(name: string, ctor: unknown): void;

registerProcessor('straits-mixer', class extends AudioWorkletProcessor {
  host = new MixHost(sampleRate);
  failed = false;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<ToMix>) => { try { this.host.receive(e.data); } catch { /* drop bad message */ } };
  }
  process(_in: Float32Array[][], out: Float32Array[][]) {
    const o = out[0];
    if (o?.[1] && !this.failed) {
      try {
        this.host.render(o[0], o[1]);
        if (this.host.due) this.port.postMessage(this.host.stats());
      } catch {
        this.failed = true;
        o[0].fill(0); o[1].fill(0);
        this.port.postMessage({ error: true });
      }
    }
    return !this.failed;
  }
});
