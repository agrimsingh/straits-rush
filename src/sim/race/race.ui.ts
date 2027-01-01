// Menu content read by the UI (`UiContent` in src/ui/api.ts). Shaped loosely so this compiles without the UI.
// Cups are left out on purpose: the UI builds them from the installed tracks with `assembleCups`,
// and a fixed list here would switch that off. Plug-in modes are left to the UI's own detection.
import items from '../items/catalog.json';
import classes from './classes/classes.json';
import roster from './roster.json';

interface UiItem { id: string; family: string; name: string; role: string; set: string; description: string; color: string; charges: number }
interface UiClass { id: string; name: string; pips: number; scale: number }
interface UiMode { id: string; mode: string; name: string; available: boolean; description?: string; unavailableReason?: string }

const BUILT_IN: Record<string, string> = { open_heat: 'race', island_series: 'gp', last_train: 'knockout' };
const ABOUT: Record<string, Partial<UiMode>> = {
  last_train: { description: 'Twelve start. Only the top 9, 6 and 3 pass the gates, and the last three race for the win.', unavailableReason: undefined },
};

const content: { items: UiItem[]; speedClasses: UiClass[]; modes: UiMode[] } = {
  items: items.map(({ id, family, name, role, set, description, color, charges }) => ({ id, family, name, role, set, description, color, charges })),
  speedClasses: classes.classes.map(({ id, name, pips, scale }) => ({ id, name, pips, scale })),
  modes: roster.modes.filter((m) => BUILT_IN[m.id]).map((m) => ({ id: m.id, mode: BUILT_IN[m.id], name: m.name, available: true, ...ABOUT[m.id] })),
};
export default content;
