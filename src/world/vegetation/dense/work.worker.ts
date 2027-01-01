import { runWork, type Work } from './work';

const scope = self as unknown as { onmessage: (e: MessageEvent<Work>) => void; postMessage(m: unknown, t?: Transferable[]): void };
scope.onmessage = async (e) => {
  try {
    const { result, move } = await runWork(e.data);
    scope.postMessage({ result }, move);
  } catch (err) {
    scope.postMessage({ error: String((err as Error)?.message ?? err) });
  }
};
