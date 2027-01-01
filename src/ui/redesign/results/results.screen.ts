import { stageRace } from '../../core/fixtures';
import type { ScreenDef, Ui } from '../../core/types';
import { knockedOutScreen } from './knockout';
import { recordsScreen } from './records';
import { resultsScreen } from './results';
import { standingsScreen } from './standings';

/** Extra review staging: &none=1 drops the result, &noplayer=1 drops the player. */
const fixture = (ui: Ui, p: Record<string, any>) => {
  if (p.none) { (ui.flow as any).outcome = null; (ui.flow as any).series = null; return { outcome: null }; }
  if (p.noplayer && p.outcome) { p.outcome.result.player = null; for (const r of p.outcome.result.rows) r.isPlayer = false; }
};

export default [
  { id: 'knockedout', layer: 'overlay', hideHud: true, wrap: true, guard: 0.8, fixture: async (ui, p) => { if (p.live) await stageRace(ui, p, 'knockout'); }, create: (ui, p) => knockedOutScreen(ui, p) },
  { id: 'results', guard: 0.8, fixture, create: (ui, p, hd) => resultsScreen(ui, p, hd) },
  { id: 'standings', guard: 0.3, fixture, create: (ui, p, hd) => standingsScreen(ui, p, hd) },
  { id: 'records', create: (ui, p, hd) => recordsScreen(ui, p, hd) },
] satisfies ScreenDef[];
