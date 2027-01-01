import { stageRace, type Fixture } from '../core/fixtures';
import type { Ui } from '../core/types';

const load = (ui: Ui, name: string, p: Record<string, any>) => import('./staging').then((m) => m.stage(ui, name, p));
const roam = (name: string): Fixture => async (ui, p) => { await stageRace(ui, p, 'freeroam'); return load(ui, name, p); };

export default {
  map: (ui, p) => load(ui, 'map', p),
  rewards: roam('rewards'),
  'roam-duel': roam('duel'),
  roam: roam('roam'),
  'roam-entry': roam('entry'),
  'roam-offer': roam('offer'),
  'roam-objective': roam('objective'),
  'roam-transit': roam('transit'),
  'roam-walk': roam('walk'),
} satisfies Record<string, Fixture>;
