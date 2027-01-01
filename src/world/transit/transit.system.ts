/** MRT entrances, stations and trains. */
import type { GameSystem } from '../../core/world-types';
import type { TransitHost } from './runtime/host';
import { registerMenuSample } from '../engine/stream/menuSamples';
import './api';

export default function create(): GameSystem {
  let host: TransitHost | null = null, unsample = () => {};
  return {
    id: 'transit', slot: 'transit', order: 2, inSandbox: false,
    async init(ctx) {
      const { TransitHost } = await import('./runtime/host');
      host = new TransitHost(ctx);
      ctx.services.provide('transit', host.service);
      unsample = registerMenuSample('transit', async () => (await import('./runtime/sample')).transitSample());
      (window as unknown as { __transit?: unknown }).__transit = host.debug;
    },
    onRaceStart(r) { host?.onRaceStart(r); },
    onRaceEnd() { host?.onRaceEnd(); },
    update(f) { host?.update(f); },
    lateUpdate(f) { host?.late(f); },
    dispose() { unsample(); host?.dispose(); host = null; },
  };
}
