import type { UiContent } from '../../../../ui/api';
import { SHORTCUTS, type Shortcut } from './hud';

const group = 'Singapore Flyer';
const LABEL: Record<Shortcut, string> = { skip: 'Skip ahead', back: 'Skip back', pace: 'Switch between scenic and real pace', leave: 'Leave the ride' };
const content: UiContent = {
  controls: SHORTCUTS.map((s) => ({ action: `flyer.${s.id}`, label: LABEL[s.id], keys: [s.key], pad: s.padName, group })),
};
export default content;
