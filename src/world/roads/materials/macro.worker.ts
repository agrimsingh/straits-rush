import { macroData } from './macro';

const ctx = self as unknown as Worker;
ctx.onmessage = (e: MessageEvent<{ n: number; rich: boolean }>) => {
  const m = macroData(e.data.n, e.data.rich);
  ctx.postMessage(m, [m.data.buffer]);
};
