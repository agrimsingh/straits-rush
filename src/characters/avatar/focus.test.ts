import { afterEach, describe, expect, it } from 'vitest';
import { beginCrowdFrame, crowdFocusFade, crowdGive, GAP, given, crowdLightAt, releaseCrowdFrame, setCrowdFocus, stepAside } from '../../world/crowds/people/focus';
import { newLock } from '../../world/crowds/people/feet';
import { CLIP, CrowdBuffer } from '../../world/crowds/shared/contract';

afterEach(() => { setCrowdFocus(null); releaseCrowdFrame(); });

describe('crowd focus', () => {
  const cam = { x: 0, y: 1.8, z: 3 }, feet = { x: 0, y: 0, z: 0 };
  it('fades only figures between camera and player', () => {
    const b = new CrowdBuffer(4);
    beginCrowdFrame(b, cam, true);
    expect(crowdFocusFade(0, 0, 1.5)).toBe(1);
    setCrowdFocus(feet); beginCrowdFrame(b, cam, true);
    expect(crowdFocusFade(0, 0, 1.5)).toBeLessThan(0.2);
    expect(crowdFocusFade(0, 0, -1)).toBe(1);
    expect(crowdFocusFade(0.2, 0, -0.1)).toBe(1);
    expect(crowdFocusFade(0.3, 0, 0.2)).toBe(1);
    expect(crowdFocusFade(1.5, 0, 1.5)).toBe(1);
    expect(crowdFocusFade(0.7, 0, 2.4)).toBe(1);
    expect(crowdFocusFade(0, -4, 1.5)).toBe(1);
    beginCrowdFrame(b, cam, false);
    expect(crowdFocusFade(0, 0, 1.5)).toBe(1);
  });
  it('eases the fade over time', () => {
    const b = new CrowdBuffer(4);
    setCrowdFocus(feet); beginCrowdFrame(b, cam, true, 0.05);
    const a = crowdFocusFade(0, 0, 1.5, false, 7);
    expect(a).toBeGreaterThan(0); expect(a).toBeLessThan(1);
    for (let i = 0; i < 20; i++) crowdFocusFade(0, 0, 1.5, false, 7);
    expect(crowdFocusFade(0, 0, 1.5, false, 7)).toBe(0);
    for (let i = 0; i < 20; i++) crowdFocusFade(3, 0, 1.5, false, 7);
    expect(crowdFocusFade(3, 0, 1.5, false, 7)).toBe(1);
  });
  it('holds a fade decision', () => {
    const b = new CrowdBuffer(4);
    setCrowdFocus(feet); beginCrowdFrame(b, cam, true, 0.05);
    crowdFocusFade(0, 0, 1.5, false, 7);
    const a = crowdFocusFade(0, 0, 1.5, false, 7);
    expect(crowdFocusFade(1.5, 0, 1.5, false, 7)).toBeLessThan(a);
  });
  it('moves pedestrians out of the way', () => {
    const b = new CrowdBuffer(4), me = { x: 0, y: 0, z: 8 }, c = { x: 0, y: 1.8, z: 11 };
    b.count = 2; b.uid[0] = 1; b.uid[1] = 2; b.x[0] = 0.1; b.x[1] = -0.1; b.clip[1] = CLIP.sit;
    setCrowdFocus(me);
    let min = 9;
    for (let i = 0; i < 180; i++) {
      me.z -= 6 / 60; c.z = me.z + 3; beginCrowdFrame(b, c, true, 1 / 60);
      const moved = crowdGive(0);
      min = Math.min(min, Math.hypot((moved ? given.x : 0.1) - me.x, (moved ? given.z : 0) - me.z));
      expect(crowdGive(1)).toBe(false);
    }
    expect(min).toBeGreaterThan(GAP - 0.03);
  });
  it('steps a bystander aside one foot at a time', () => {
    const L = newLock(), lift = [0, 0], home = [-0.1, 0, 0.1, 0];
    let top = 0, held = 0;
    for (let i = 0; i < 120; i++) {
      const v = i < 60 ? 1 : 0, was = [...L.x];
      home[0] += v / 60; home[2] += v / 60;
      stepAside(L, home, v, 0, 1 / 60, 1, lift); L.on = true;
      expect(lift[0]! > 0 && lift[1]! > 0).toBe(false);
      top = Math.max(top, ...lift);
      if (i > 0 && (L.x[0] === was[0] || L.x[1] === was[1])) held++;
    }
    expect(top).toBeGreaterThan(0.04); expect(held).toBeGreaterThan(100);
    expect(Math.abs(L.ox[0]!)).toBeLessThan(0.06);
  });
  it('reports the light of nearby people', () => {
    const b = new CrowdBuffer(4), zone = { indoor: 1, skyVis: 0, r: 1, g: 1, b: 1 };
    b.zones.push(zone); b.count = 1; b.zone[0] = 1; b.x[0] = 3;
    expect(crowdLightAt(feet)).toBeNull();
    beginCrowdFrame(b, cam, true);
    expect(crowdLightAt(feet)).toBe(zone);
    expect(crowdLightAt({ x: 50, y: 0, z: 0 })).toBeNull();
  });
});
