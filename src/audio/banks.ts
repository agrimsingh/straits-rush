import type { SoundBank } from './bank';
import { mergeBanks, type FullBank } from './mix/commands';

const mods = import.meta.glob<SoundBank>('./banks/*.json', { eager: true, import: 'default' });

/** Every bank in ./banks merged. */
export const loadBanks = (): FullBank => mergeBanks(...Object.keys(mods).sort().map((k) => mods[k]));
