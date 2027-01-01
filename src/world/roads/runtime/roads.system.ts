import type { GameSystem } from '../../../core/world-types';
import { activeEngine } from './engine';

const system: GameSystem = {
  id: 'roads',
  inSandbox: false,
  onRaceStart(race) { activeEngine?.setRace(race.track); },
  onRaceEnd() { activeEngine?.setRace(null); },
  lateUpdate(f, ctx) { if (ctx.inCity) activeEngine?.update(f.focus); },
  onQuality() { if (activeEngine) activeEngine.ctx.streamer.invalidate('roads'); },
};
export default system;
