import { runJob, type Job } from './jobs';

const scope = self as unknown as { onmessage: (e: MessageEvent<{ n: number; job: Job }>) => void; postMessage(m: unknown, t?: Transferable[]): void };
scope.onmessage = async (e) => {
  const { n, job } = e.data;
  try {
    const { result, transfer } = await runJob(job);
    scope.postMessage({ n, result }, transfer);
  } catch (err) {
    scope.postMessage({ n, error: String((err as Error)?.message ?? err) });
  }
};
