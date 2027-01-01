import type { TrackView } from '../../core/world-types';
import { tracksideView } from '../../world/trackside';

const view: TrackView = tracksideView({
  theme: 'heritage',
  crowd: 'host',
  extra: async (track, kit, _race, ctx) => (await import('./setpieces')).buildSetPieces(track, ctx, kit),
});
export default view;
