import { runJob, type Job } from './jobs';

const scope = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(m: unknown, t?: Transferable[]): void };
scope.onmessage = async (e) => {
  try {
    const r = await runJob(e.data);
    scope.postMessage({ r }, [...r.a, ...(r.b ?? []), ...(r.c ?? [])].map((m) => m.data.buffer as ArrayBuffer));
  } catch (err) {
    scope.postMessage({ error: String((err as Error)?.message ?? err) });
  }
};
