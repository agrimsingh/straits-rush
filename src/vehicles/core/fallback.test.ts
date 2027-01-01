import { afterEach, expect, it, vi } from 'vitest';
import { createEnv } from '../../core/env';
import { disableLoadGuard, enableLoadGuard } from '../../core/loadGuard';
import { QUALITY_PRESETS } from '../../core/quality';
import { Assets } from '../../world/engine/assets';
import { createVehicle, racerModels } from './vehicle';

const env = { renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: false };
afterEach(() => { disableLoadGuard(); vi.restoreAllMocks(); });

it('keeps the kart when a driver cannot load in live play', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(racerModels.get('dev')!, 'build').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
  const make = () => createVehicle(env, { racerId: 'dev', kartId: 'proxy' });
  await expect(make()).rejects.toThrow('dynamically imported');
  enableLoadGuard(() => {});
  const v = await make();
  expect(v.kart).toBeTruthy();
  expect(v.racer).toBeTruthy();
  v.dispose();
});
