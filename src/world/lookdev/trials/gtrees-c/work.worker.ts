import { runWork, type Work } from './work';

const scope = self as unknown as { onmessage: (e: MessageEvent<{ id: number; j: Work }>) => void; postMessage(m: unknown, t?: Transferable[]): void };
scope.onmessage = async (e) => {
  const { id, j } = e.data;
  try {
    const { result, move } = await runWork(j);
    scope.postMessage({ id, result }, move);
  } catch (err) {
    scope.postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
