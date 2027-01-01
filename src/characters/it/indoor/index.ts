import { assetIO } from '../../../core/assets-io';
import type { QualitySettings } from '../../../core/quality';
import { crowdHosts } from '../../../world/crowds/sim/host';
import type { NearLayer, SeamHost } from '../../shared/seam';
import { before } from '../duskgap/clock';
import { hallOf, PACK2, service, wanted } from '../indoor2/ids';
import { PACK, venueOf } from './ids';

/**
 * Draws visitors inside walkable venues and leaves everyone else to `outer`.
 * Nothing is fetched until one of those venues has people in it. `?indoor=0` turns it off and `?indoor=all` adds the conservatory.
 */
export async function withIndoor(host: SeamHost, outer: Promise<NearLayer | null>): Promise<NearLayer | null> {
  const { ctx } = host, q = ctx.params?.raw, flag = q?.get('indoor'), day = q?.get('pedfit');
  const base = await outer;
  if (flag === '0' || flag === 'off' || day === '0' || day === 'off' || typeof document === 'undefined' || typeof DecompressionStream === 'undefined') return base;
  if (!(await assetIO.has(PACK).catch(() => false))) return base;
  const more = wanted(q) && (await assetIO.has(PACK2).catch(() => false)), every = q?.get('indoor2') === 'all';

  let cur: NearLayer | null = null, asked: Promise<void> | null = null, gone = false, quality: QualitySettings | null = null, wait = 0;
  const load = () => (asked ??= (async () => {
    try {
      const { createIndoor } = await import('./layer');
      const l = await createIndoor(host, base, more);
      if (gone) { l?.dispose(); return; }
      cur = l; if (quality) l?.setQuality(quality);
    } catch (err) { console.warn('[characters-indoor] unavailable', err); }
  })());
  (globalThis as { __indoorLoad?: unknown }).__indoorLoad = load;

  return {
    get maxLod() { return (cur ?? base)?.maxLod ?? 1; },
    get ownShadow() { return !!(cur ?? base)?.ownShadow; },
    get keepTo() { return (cur ?? base)?.keepTo ?? 0; },
    keep: (uid, slot, d) => (cur ?? base)?.keep?.(uid, slot, d) ?? false,
    assign: (L) => base?.assign?.(L) ?? null,
    begin(f) {
      if (cur) { cur.begin(f); return; }
      if (!asked && --wait <= 0) {
        wait = 20;
        const s = crowdHosts.get(ctx)?.sim;
        const here = more ? s?.groups.some((g) => g && (g.active ? venueOf(g.def.id, flag === 'all') || ((every || ctx.env.night > 0.1) && hallOf(g.def.id, every)) : g.visible && g.dist <= g.radius && service(s.hour) > 0 && venueOf(g.def.id) === 'temple'))
          : (day === 'always' || before(ctx.env.night, ctx.env.night < 0.45)) && s?.groups.some((g) => g && g.active && venueOf(g.def.id, flag === 'all'));
        if (here) {
          const p = load();
          if (ctx.params?.manual && ctx.track) void ctx.track(p);
        }
      }
      base?.begin(f);
    },
    adjust: (g) => base?.adjust?.(g),
    dress: (uid, L, d, fresh) => (cur ?? base)?.dress?.(uid, L, d, fresh) ?? null,
    offer: (g) => { const l = cur ?? base; return l ? l.offer(g) : -1; },
    end: () => (cur ?? base)?.end() ?? 0,
    setQuality(s) { quality = s; (cur ?? base)?.setQuality(s); },
    dispose() { gone = true; (cur ?? base)?.dispose(); },
  };
}
