import type { RemapTable } from './remap';

/** Built-in replacements. Each applies only when its file is shipped. */
export const DEFAULT_REMAPS: RemapTable = {
  'vehicles/items/albedo-m.jpg': { to: 'phone/tex/items/albedo-m.ktx2', maxSize: 1024 },
};
