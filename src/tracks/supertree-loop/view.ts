import type { TrackView } from '../../core/world-types';
import { trackOf } from '../../sim/track';
import { tracksideView } from '../../world/trackside';
import { dressing, PALETTE } from './plan';

const opts = { theme: 'garden', crowd: 'host', dressing: dressing(), palette: PALETTE } as const;

export default {
  drawsRoad: true,
  async build(race, ctx) {
    const track = trackOf(race.track);
    if (!track) return tracksideView(opts).build!(race, ctx);
    const { prepare, buildSetPieces } = await import('./setpieces');
    const { calmShoreRail } = await import('./floor');
    const pre = await prepare(track, ctx);
    const dressing = pre.suppress ? { ...opts.dressing, suppress: [...(opts.dressing.suppress ?? []), ...pre.suppress] } : opts.dressing;
    return tracksideView({ ...opts, dressing, fixtures: pre.S.fixtures, dress: (c) => calmShoreRail(track, c), extra: (_t, kit) => buildSetPieces(pre, kit, ctx) }).build!(race, ctx);
  },
} satisfies TrackView;
