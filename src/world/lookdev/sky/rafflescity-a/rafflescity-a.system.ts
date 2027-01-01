// Hand-modelled Raffles City and Swissôtel The Stamford, streamed by the hero runtime so the cluster
// shares its materials, LOD budget and merged draws. `?sky.rafflescity-a=0` keeps the kit building.
import { assetIO } from '../../../../core/assets-io';
import type { GameSystem } from '../../../../core/world-types';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import { HERO_DIR } from '../../../buildings/hero/format';
import type { HeroEntry } from '../../../buildings/hero/format';
import { BUNDLE, BUNDLE_DIR, MOUNT, unpackBundle } from './bundle';

const KEY = 'sky.rafflescity-a', PREFIX = HERO_DIR + MOUNT;
let installed: Promise<void> | null = null;

async function load() {
  const [buf, list] = await Promise.all([assetIO.tryRead(BUNDLE_DIR + BUNDLE), loadCatalogue()]);
  if (!buf) return;
  let B: ReturnType<typeof unpackBundle>;
  try { B = unpackBundle(buf); } catch { return; }
  const read = assetIO.read;
  assetIO.read = (p) => {
    if (!p.startsWith(PREFIX)) return read(p);
    const b = B.blob(p.slice(PREFIX.length));
    return b ? Promise.resolve(b) : Promise.reject(new Error(`missing ${p}`));
  };
  const taken = (e: HeroEntry) => list.some((o) => o.id === e.id || o.replaces.some((id) => e.replaces.includes(id)));
  for (const e of B.entries) if (!taken(e)) list.push(e);
}

// Runs before the buildings system, which reads the catalogue when it starts.
export default (): GameSystem => ({
  id: 'lookdev-sky-rafflescity-a', order: -5, inSandbox: false,
  enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get(KEY) !== '0' && ctx.params.raw.get('hero') !== '0',
  init: () => (installed ??= load()),
});
