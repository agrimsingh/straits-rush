import { assetIO } from '../../../core/assets-io';
import type { SeamHost } from '../../shared/seam';
import type { PropMesh } from '../pedfit/props';
import { PACK } from './data';
import type { Host, MarketLayer } from './layer';

export type { MarketLayer };

/** Whether market people are wanted. `?market=0` turns them off. */
export async function marketWanted(host: SeamHost) {
  const q = host.ctx.params?.raw?.get('market');
  if (q === '0' || q === 'off') return false;
  return assetIO.has(PACK).catch(() => false);
}

// Loaded on demand, like the pedestrians they join.
/** `taken` vertices of the shared store are already used; without room to spare the bags are left out. */
export async function marketProps(taken = 0): Promise<[string, PropMesh][]> {
  const all = await import('./props').then((m) => m.marketProps(), () => []);
  return taken + 40000 + all.reduce((n, [, p]) => n + p.ao.length, 0) < 262144 ? all : [];
}

export async function startMarket(H: Host): Promise<MarketLayer | null> {
  try { return await (await import('./layer')).createMarket(H); }
  catch (err) { console.warn('[characters] market unavailable', err); return null; }
}
