import type { GameParams } from '../core/params';
import type { GameControl, WorldContext } from '../core/world-types';
import { installRecovery } from './recovery';
import { installStaleBuildGuard } from './staleBuild';

export function installSafeguards(app: GameControl & { readonly params: GameParams; readonly ctx?: WorldContext }) {
  // The stale-build check runs first so an abandoned launch is never recorded as a crash.
  installStaleBuildGuard(app.params);
  installRecovery(app);
}
