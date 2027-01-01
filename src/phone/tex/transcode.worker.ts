import { startBasis, transcode, type TranscodeJob } from './transcode';

let basis: Promise<any>;
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = async (e: MessageEvent<{ js: string; wasm: ArrayBuffer } | { id: number; job: TranscodeJob }>) => {
  const m = e.data;
  if ('js' in m) { basis = startBasis(m.js, m.wasm); basis.catch(() => {}); return; }
  let b: any;
  try { b = await basis; } catch (err) { post({ id: m.id, broken: true, error: String(err) }); return; }
  try {
    const r = transcode(b, m.job);
    post({ id: m.id, r }, r.faces.flat().map((x) => x.data.buffer as ArrayBuffer));
  } catch (err) { post({ id: m.id, error: String((err as Error)?.message ?? err) }); }
};
