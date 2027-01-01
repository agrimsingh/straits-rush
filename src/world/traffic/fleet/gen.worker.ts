import { generateNow, transferables } from './generate';

const scope = self as unknown as Worker;
try {
  const g = generateNow();
  scope.postMessage(g, transferables(g));
} catch (e) {
  scope.postMessage({ error: String(e) });
}
