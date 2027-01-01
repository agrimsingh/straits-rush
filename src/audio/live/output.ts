import workletUrl from '../mix/worklet.ts?worker&url';
import { MixHost, type MixStats, type ToMix } from '../mix/host';

export interface Output {
  ctx: AudioContext;
  kind: 'worklet' | 'main';
  node: AudioNode;
  stats: MixStats;
  send(msg: ToMix, transfer?: Transferable[]): void;
  close(): void;
  onFail?: () => void;
}

export function audioCtor(): typeof AudioContext | undefined {
  const g = globalThis as any;
  return g.AudioContext ?? g.webkitAudioContext;
}

/** Must be called synchronously inside a user gesture where possible. */
export function openContext(): AudioContext | null {
  const C = audioCtor();
  if (!C) return null;
  let ctx: AudioContext;
  try { ctx = new C({ latencyHint: 'interactive' }); } catch { try { ctx = new C(); } catch { return null; } }
  try {
    // Older iOS Safari only unlocks once a buffer has been started inside the gesture.
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, 22050);
    s.connect(ctx.destination);
    s.start(0);
  } catch { /* ignore */ }
  resume(ctx);
  return ctx;
}

export function resume(ctx: AudioContext) {
  try { if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume()?.catch?.(() => {}); } catch { /* ignore */ }
}

const zero = (): MixStats => ({ voices: 0, peak: 0, time: 0, stolen: 0, dropped: 0 });

export async function connect(ctx: AudioContext, forceMain = false): Promise<Output> {
  const out: Output = { ctx, kind: 'worklet', node: null as any, stats: zero(), send() {}, close: () => { try { void ctx.close()?.catch?.(() => {}); } catch { /* ignore */ } } };
  if (!forceMain && ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      const node = new AudioWorkletNode(ctx, 'straits-mixer', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = (e) => { if (e.data?.error) out.onFail?.(); else out.stats = e.data; };
      node.onprocessorerror = () => out.onFail?.();
      node.connect(ctx.destination);
      out.node = node;
      out.send = (m, tr) => node.port.postMessage(m, tr ?? []);
      return out;
    } catch { /* fall through to main-thread rendering */ }
  }
  const host = new MixHost(ctx.sampleRate);
  const sp = ctx.createScriptProcessor(2048, 0, 2);
  sp.onaudioprocess = (e) => {
    try {
      host.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
      if (host.due) out.stats = host.stats();
    } catch { sp.onaudioprocess = null; out.onFail?.(); }
  };
  sp.connect(ctx.destination);
  out.kind = 'main'; out.node = sp;
  out.send = (m) => host.receive(m);
  return out;
}

/** decodeAudioData with both promise and callback forms. Resolves null on failure. */
export function decode(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer | null> {
  return new Promise((res) => {
    try {
      const p = ctx.decodeAudioData(data, (b) => res(b), () => res(null)) as Promise<AudioBuffer> | undefined;
      p?.then?.(res, () => res(null));
    } catch { res(null); }
  });
}
