/** Timing helpers that keep working when a capture tool freezes rAF, timers and page clocks. */

let channel: MessageChannel | null = null;
const pending: (() => void)[] = [];

/** Yield to the event loop through a message port, so replaced timers cannot stall it. */
export function yieldNow(): Promise<void> {
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => pending.shift()?.();
    (channel.port1 as any).unref?.();
  }
  return new Promise<void>((r) => { pending.push(r); channel!.port2.postMessage(0); });
}

export const now = () => performance.now();

let timerWorker: Worker | null | undefined;
let timerSeq = 0;
const timers = new Map<number, () => void>();

/** Calls `fn` after `ms` of real time even if page timers are patched, using one shared timer worker. */
export function realTimeout(ms: number, fn: () => void): () => void {
  if (timerWorker === undefined) {
    timerWorker = null;
    if (typeof Worker !== 'undefined' && typeof window !== 'undefined') {
      try {
        const src = 'const t=new Map();onmessage=({data:[id,ms]})=>{if(ms<0){clearTimeout(t.get(id));t.delete(id)}else t.set(id,setTimeout(()=>{t.delete(id);postMessage(id)},ms))}';
        timerWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        timerWorker.onmessage = (e) => { const f = timers.get(e.data); timers.delete(e.data); f?.(); };
      } catch { timerWorker = null; }
    }
  }
  const w = timerWorker;
  if (!w) { const t = setTimeout(fn, ms); return () => clearTimeout(t); }
  const id = ++timerSeq;
  timers.set(id, fn);
  w.postMessage([id, ms]);
  return () => { if (timers.delete(id)) w.postMessage([id, -1]); };
}
