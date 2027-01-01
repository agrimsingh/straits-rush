/** Guarded downloads of assets that have a stand-in. */
import { AssetError, assetIO, assetKey, indexFailed, isNotFound, loadedIndex } from './assets-io';
import { loadGuard, retryLoad } from './loadGuard';

/** True when a body is a web page served in place of a missing binary file. */
export function isHtmlBody(b: ArrayBuffer): boolean {
  const u = new Uint8Array(b, 0, Math.min(b.byteLength, 64));
  let i = 0;
  while (i < u.length && (u[i] === 32 || u[i] === 9 || u[i] === 10 || u[i] === 13)) i++;
  if (u[i] !== 60) return false;
  return /^<(!doctype|html|head|body|!--)/i.test(String.fromCharCode(...u.subarray(i, i + 10)));
}

const listed = (path: string) => { const f = loadedIndex()?.files; return !!f && Object.prototype.hasOwnProperty.call(f, assetKey(path)); };

/** Whether a failed read deserves another try: the file is expected, or the failure was not a plain 404. */
export function expectAsset(path: string, err: unknown): boolean {
  return listed(path) || !isNotFound(err) || indexFailed();
}

/** After one download used up its retries, others fail at once for a while. */
export const outage = { until: 0, holdMs: 10000 };

/** Read an asset, retrying while the guard is on and the file is expected. */
export async function guardedRead(path: string, read: () => Promise<ArrayBuffer>): Promise<ArrayBuffer> {
  if (!loadGuard.on) return read();
  const once = async () => {
    const b = await read();
    if (isHtmlBody(b)) throw new AssetError(`asset not found: ${path} (got a web page)`, 404);
    return b;
  };
  try { return await once(); } catch (err) {
    await assetIO.index();
    if (!expectAsset(path, err)) throw err;
    let first: unknown = err;
    try {
      if (Date.now() < outage.until) throw err;
      const b = await retryLoad(path, () => {
        if (first) { const e = first; first = null; return Promise.reject(e); }
        return once();
      }, undefined, 2);
      outage.until = 0;
      return b;
    } catch (e) {
      if (Date.now() >= outage.until) outage.until = Date.now() + outage.holdMs;
      throw e;
    }
  }
}
