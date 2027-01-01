import type { WorldContext } from '../../core/world-types';
import type { CrowdRenderer } from '../../world/crowds/shared/contract';
import { wrapTrial } from './crowd';
import { loadTrial2, wrapTrial2, type Trial2Assets } from './r2/crowd';

const pending = new WeakMap<WorldContext, Promise<Trial2Assets | null>>();
const warn = (err: unknown) => console.warn('[characters] trial spectators unavailable', err);
/** How long the crowd waits for the relief atlas before starting without it. */
const WAIT_MS = 5000;

function wanted(ctx: WorldContext) {
  const q = ctx.params?.raw?.get('trial');
  return !(q === '0' || (ctx.params?.sandbox && !q) || typeof document === 'undefined');
}

/** Start fetching the atlas while the stock crowd is generated. */
export function preloadTrialFans(ctx: WorldContext) {
  if (!wanted(ctx) || ctx.params?.raw?.get('trial') === '1' || pending.has(ctx)) return;
  pending.set(ctx, loadTrial2(ctx).catch((err) => { warn(err); return null; }));
}

/** Draws with `inner` until the relief renderer arrives. */
function adoptLater(inner: CrowdRenderer, make: () => Promise<CrowdRenderer>, ready: Promise<unknown>): CrowdRenderer {
  let cur = inner, gone = false, quality: Parameters<CrowdRenderer['setQuality']>[0] | null = null;
  void ready.then(() => (gone ? inner : make())).then((r) => {
    if (r === inner) return;
    if (quality) r.setQuality(quality);
    cur = r;
  });
  return {
    object: inner.object,
    get debug() { return (cur as { debug?: unknown }).debug; },
    update: (b, f) => cur.update(b, f),
    setQuality: (q) => { quality = q; cur.setQuality(q); },
    stats: () => cur.stats(),
    ...(inner.acts ? { acts: () => inner.acts!() } : {}),
    ...(inner.lookKey ? { lookKey: (seed: number, style: number, body: number) => inner.lookKey!(seed, style, body) } : {}),
    dispose: () => { gone = true; cur.dispose(); },
  } as CrowdRenderer;
}

/** Adds relief spectators to a crowd renderer. `?trial=0` turns them off, `?trial=1` keeps the first version, `?trial=hero` lifts the cost limits. */
export async function withTrialFans(ctx: WorldContext, inner: CrowdRenderer, capacity: number): Promise<CrowdRenderer> {
  if (!wanted(ctx)) return inner;
  if (ctx.params?.raw?.get('trial') === '1') return wrapTrial(ctx, inner, capacity).catch((err) => { warn(err); return inner; });
  preloadTrialFans(ctx);
  const assets = pending.get(ctx)!;
  pending.delete(ctx);
  const make = () => wrapTrial2(ctx, inner, capacity, assets).then((r) => r ?? inner, (err) => { warn(err); return inner; });
  if (ctx.params?.manual) return make();
  // A slow download must not hold back the whole crowd.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const inTime = await Promise.race([assets.then(() => true), new Promise<boolean>((r) => { timer = setTimeout(() => r(false), WAIT_MS); })]);
  clearTimeout(timer);
  return inTime ? make() : adoptLater(inner, make, assets);
}
