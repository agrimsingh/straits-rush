import type { TrackView } from '../../core/world-types';

// Styles, stands and clearances live in track.json under meta.dressing.
export default {
  drawsRoad: true,
  build: async (race, ctx) => (await import('./host')).build(race, ctx),
} satisfies TrackView;
