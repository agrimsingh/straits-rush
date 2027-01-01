import { cleanAssetPath, fetchAsset, setWorkerReader } from '../../../core/assets-io';
import { loadCity } from '../sim/data';
import { packObstacles } from './obstacles';
import { planOf } from './plan';

const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = async (e: MessageEvent<string>) => {
  try {
    setWorkerReader(e.data, async (p) => (await fetchAsset(e.data + cleanAssetPath(p))).buf);
    const o = packObstacles(planOf(await loadCity()));
    post(o, [o.rows.buffer as ArrayBuffer]);
  } catch (err) { post(String(err)); }
};
