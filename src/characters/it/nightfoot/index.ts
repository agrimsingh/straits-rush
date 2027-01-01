/** Ground measured ahead of time under the night crowds of `promenade` and `nightwalk`. `?nightfoot=0` turns it off. */
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { Relief, type ReliefManifest } from '../pedfit/relief';

export const PACK = 'characters/nightfoot.pack.bin';

let loading: Promise<Relief | null> | null = null;

/** Whether layers attached from now on use the measured ground. Capture tools turn it off for one copy. */
export const nightfoot = { on: true };

async function read() {
  const m = await assetIO.tryJson<ReliefManifest>(`${PACK}/ground.json`);
  if (!m) return null;
  const bin = await assetIO.read(`${PACK}/ground.bin`);
  return Relief.read(m, new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
}

/** The measured ground, or null when it is missing or switched off. */
export function measured(ctx: WorldContext): Promise<Relief | null> {
  if (ctx.params.raw.get('nightfoot') === '0' || !nightfoot.on) return Promise.resolve(null);
  return (loading ??= read().catch((e) => { console.warn('[nightfoot] unavailable:', e); return null; }));
}
