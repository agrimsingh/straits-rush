import { env } from '../../../render/lighting/shared';
import type { QualitySettings } from '../../../core/quality';
import type { NearLayer, SeamHost } from '../../shared/seam';
import { duskgap } from '../duskgap/clock';
import type { RainLayer } from './layer';

/** Whether it rains hard enough by day for people to dress for it. */
export const raining = (rain: number, night: number, was: boolean) => rain > (was ? 0.1 : 0.15) && night < (was ? 0.6 : 0.45);

/**
 * Hands nearby people to the rain layer while it rains by day. `?rainfolk=0` turns it off.
 * Nothing is loaded until rain falls.
 */
export async function withRain(host: SeamHost, dry: NearLayer | null): Promise<NearLayer | null> {
  const q = host.ctx.params?.raw?.get('rainfolk');
  if (!dry || q === '0' || q === 'off') return dry;
  let wet: RainLayer | null = null, asked = false, gone = false, on = false, quality: QualitySettings | null = null;
  const load = async () => {
    asked = true;
    try {
      const { createRain } = await import('./layer');
      const l = await createRain(host);
      if (gone) { l?.dispose(); return; }
      wet = l; if (quality) l?.setQuality(quality);
    } catch (err) { console.warn('[characters] rain layer unavailable', err); }
  };
  if (host.ctx.params?.manual && (host.ctx.env?.rain ?? 0) > 0.15) await load();
  const cur = () => (on ? wet! : dry);
  return {
    get maxLod() { return on ? 2 : dry.maxLod ?? 1; },
    get ownShadow() { return on ? true : !!dry.ownShadow; },
    assign: (L) => (on ? null : dry.assign?.(L) ?? null),
    begin(f) {
      const api = (globalThis as { __rainfolk?: { enabled: boolean } }).__rainfolk;
      const want = raining(f.frame.rain, env.night, on) && api?.enabled !== false;
      if (want && !asked) void load();
      const now = want && !!wet && !wet.broken;
      // The dry layer's own figures would otherwise stay where they were.
      if (now && !on) for (const o of host.root.children) if (o.name.startsWith('characters-')) o.visible = false;
      if (!now && on) wet!.rest();
      on = now;
      if (on) duskgap.day = false;
      cur().begin(f);
    },
    adjust: (g) => cur().adjust?.(g),
    dress: (uid, L, d, fresh) => (on ? wet!.dress(uid, L, d) : dry.dress?.(uid, L, d, fresh) ?? null),
    offer: (g) => cur().offer(g),
    end: () => cur().end(),
    setQuality(s) { quality = s; dry.setQuality(s); wet?.setQuality(s); },
    dispose() { gone = true; wet?.dispose(); dry.dispose(); },
  };
}
