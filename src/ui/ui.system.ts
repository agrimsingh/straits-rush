import type { GameSystem } from '../core/world-types';
import { Shell } from './core/shell';
import './api';

export default (): GameSystem => {
  let shell: Shell | null = null, booted = false;
  const sys: GameSystem = {
    id: 'ui', slot: 'ui', ownsMenu: true, ownsPause: true, inSandbox: false,
    init(ctx) {
      const q = ctx.params.raw;
      shell = new Shell(ctx);
      // Review routes stage their own race after boot.
      if (q.has('demo') || (q.has('screen') && !q.has('menu'))) ctx.params.menu = true;
      else if (!q.has('screen')) { booted = true; void shell.boot(); }
    },
    async onRaceStart(r) { shell?.startRace(r); },
    onRaceEnd(r) { shell?.endRace(r); },
    lateUpdate(f, ctx) {
      if (!shell) return;
      if (!booted) { booted = true; void ctx.track(shell.boot()); }
      shell.frame(f);
    },
    dispose() { shell?.dispose(); shell = null; },
  };
  return sys;
};
