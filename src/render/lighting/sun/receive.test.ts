import { describe, expect, it } from 'vitest';
import { receiveRoad, receiveTune, shadowReceiveOn } from './receive';
import { SCAN_ROAD_AFTER } from '../../../world/trackside/scan';

describe('shadow reception', () => {
  it('is on by default', () => {
    expect(shadowReceiveOn).toBe(true);
    expect(receiveTune.value[0]).toBe(1);
  });
  it('rebalances the road fill before it is applied', () => {
    const at = SCAN_ROAD_AFTER.indexOf(receiveRoad('tsSky'));
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(SCAN_ROAD_AFTER.indexOf('* tsSky;'));
  });
});
