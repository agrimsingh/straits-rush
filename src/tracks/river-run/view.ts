import type { TrackView } from '../../core/world-types';
import { trackOf } from '../../sim/track';
import { MERCHANT, dressesMerchant } from '../../world/lookdev/stretches/merchant/plan';
import { tracksideView, type DressingMeta } from '../../world/trackside';

const view = (o: { roadOverlay?: 'full'; dressing?: DressingMeta } = {}) => tracksideView({
  theme: 'river',
  crowd: 'host',
  propDensity: 0.6,
  ...o,
  extra: async (track, _kit, race, ctx) => (await import('./setpieces')).buildSetPieces(track, race, ctx),
});
const normal = view(), paved = view({ roadOverlay: 'full' });

export default {
  drawsRoad: true,
  // Draw a full road surface while the city has only placeholder ground.
  build: async (race, ctx) => {
    if (ctx.streamer.stats().layers?.includes('ground')) return paved.build!(race, ctx);
    if (!(await dressesMerchant(ctx))) return normal.build!(race, ctx);
    // The authored Merchant Road stretch draws its own kerbs, verges and railings.
    const track = trackOf(race.track), was = (track?.data.meta.dressing ?? {}) as DressingMeta;
    const inside = (at: unknown) => {
      if (!track || !Array.isArray(at)) return false;
      const l = track.locate(at[0] as number, 4, at[1] as number);
      return l.s > MERCHANT.s0 - 20 && l.s < MERCHANT.s1;
    };
    return view({ dressing: {
      suppress: [...(was.suppress ?? []), { from: MERCHANT.s0, to: MERCHANT.s1, layers: ['barriers', 'kerbs', 'shoulders', 'props', 'flags', 'stands', 'signs'] }, { from: MERCHANT.s1, to: MERCHANT.s1 + 25, layers: ['signs'] }],
      closures: (was.closures ?? []).filter((c) => !inside(c.at)),
    } }).build!(race, ctx);
  },
} satisfies TrackView;
