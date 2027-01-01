import { setLean } from '../../perf/mem/workers/lean';
import { BuildHost, type BuilderTable } from './stream/host';

const host = new BuildHost(import.meta.glob('/src/**/*.builder.ts') as BuilderTable);

self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data;
  if (m.type === 'lean') { setLean(true); return; }
  if (m.type === 'cancel') { host.cancel(m.job); return; }
  if (m.type === 'warm') { host.warm(m.path, m.base); return; }
  const { msg, transfer } = await host.run(m, () => self.postMessage({ job: m.job, started: true }));
  try { self.postMessage(msg, { transfer }); }
  catch (err: any) { self.postMessage({ job: m.job, error: `tile output not transferable: ${err?.message ?? err}` }); }
};
