import { nearAtStart } from '../../../perf/mem/crowds/near';
import { assetIO } from '../../../core/assets-io';
import type { QualitySettings } from '../../../core/quality';
import type { NearLayer, SeamHost } from '../../shared/seam';
import { wanted } from '../duskgap/clock';
import { withRain } from '../rain';
import { PACK } from './format';

type Make = () => Promise<NearLayer | null>;

async function load(host: SeamHost, fallback: Make, stock?: NearLayer | null): Promise<NearLayer | null> {
  try {
    const { createPedfit } = await import('./layer');
    return await createPedfit(host, fallback, stock);
  } catch (err) { console.warn('[characters] fitted pedestrians unavailable', err); return fallback(); }
}

/** Lets a capture tool draw another layer in the same frame. Only with `?pedfitSwap=1`. */
function swappable(host: SeamHost, own: NearLayer): NearLayer {
  let cur = own;
  (globalThis as { __pedfitSwap?: unknown }).__pedfitSwap = { host, own, use: (l: NearLayer | null) => { cur = l ?? own; } };
  return {
    get maxLod() { return cur.maxLod ?? 1; },
    get ownShadow() { return !!cur.ownShadow; },
    get keepTo() { return cur.keepTo ?? 0; },
    keep: (uid, slot, d) => cur.keep?.(uid, slot, d) ?? false,
    assign: (L) => cur.assign?.(L) ?? null,
    begin: (f) => cur.begin(f),
    adjust: (g) => cur.adjust?.(g),
    dress: (uid, L, d, fresh) => cur.dress?.(uid, L, d, fresh) ?? null,
    offer: (g) => cur.offer(g),
    end: () => cur.end(),
    setQuality: (s) => own.setQuality(s),
    dispose: () => own.dispose(),
  };
}

/** Fitted pedestrians by day, dressed for rain when it falls, with `fallback` drawing after dark. `?pedfit=0` turns them off. */
export async function withPedfit(host: SeamHost, fallback: Make): Promise<NearLayer | null> {
  const q = host.ctx.params?.raw?.get('pedfit');
  const l = q === '0' || q === 'off' || q === 'always' ? await withDry(host, fallback) : await nearAtStart(host.ctx, () => withDry(host, fallback));
  return q === '0' || q === 'off' ? l : withRain(host, l);
}

async function withDry(host: SeamHost, fallback: Make): Promise<NearLayer | null> {
  const q = host.ctx.params?.raw?.get('pedfit');
  if (q === '0' || q === 'off' || typeof document === 'undefined' || typeof DecompressionStream === 'undefined') return fallback();
  if (!(await assetIO.has(PACK).catch(() => false))) return fallback();
  const hour = host.ctx.env?.timeOfDay ?? 12;
  if (host.ctx.params?.raw?.get('pedfitSwap') === '1') { const l = await load(host, fallback); return l && swappable(host, l); }
  if (q === 'always' || (hour > 6.5 && hour < 19.5)) return load(host, fallback);

  // After dark nothing is fetched until daylight comes.
  let cur = await fallback(), asked = false, gone = false, quality: QualitySettings | null = null;
  return {
    get maxLod() { return cur?.maxLod ?? 1; },
    get ownShadow() { return !!cur?.ownShadow; },
    get keepTo() { return cur?.keepTo ?? 0; },
    keep: (uid, slot, d) => cur?.keep?.(uid, slot, d) ?? false,
    assign: (L) => cur?.assign?.(L) ?? null,
    begin(f) {
      if (!asked && (host.ctx.env.night < 0.45 || (wanted(host.ctx.env.night) && !f.race && !f.frame.race))) {
        asked = true;
        const stock = cur;
        void load(host, async () => stock, stock).then((l) => {
          if (l === stock) return;
          if (gone) { l?.dispose(); return; }
          cur = l; if (quality) l?.setQuality(quality);
        });
      }
      cur?.begin(f);
    },
    dress: (uid, L, d, fresh) => cur?.dress?.(uid, L, d, fresh) ?? null,
    adjust: (g) => cur?.adjust?.(g),
    offer: (g) => (cur ? cur.offer(g) : -1),
    end: () => cur?.end() ?? 0,
    setQuality(s) { quality = s; cur?.setQuality(s); },
    dispose() { gone = true; cur?.dispose(); },
  };
}
