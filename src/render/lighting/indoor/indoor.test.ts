import { describe, expect, it } from 'vitest';
import { addLight } from '../shared/hooks';
import { canFold, foldComposite } from './glsl';
import { addIndoorFixtures, addIndoorSpace, indoorKind, indoorState } from './index';
import { castToLogChroma, easeWeight, ExposureStep, INDOOR_KINDS, INDOOR_PLACES, resolveLook } from './profiles';
import { IndoorDetector, nearestFixtures, spaceWeight } from './registry';

const at = (x: number, y = 1.6, z = 0) => ({ x, y, z });

describe('indoor', () => {
  it('maps venue kinds and keeps every profile sane', () => {
    expect(indoorKind('mall')).toBe('mall');
    expect(indoorKind('Food-Court')).toBe('hawker');
    expect(indoorKind('temple')).toBe('generic');
    for (const k of INDOOR_KINDS) for (const n of [0, 0.5, 1]) {
      const l = resolveLook(k, n);
      expect(l.adapt).toBeLessThan(1); // indoorExposure must still have an effect
      expect(l.range[0]).toBeLessThanOrEqual(0);
      expect(l.range[1]).toBeGreaterThanOrEqual(0);
      expect(l.shadows[0]).toBeLessThanOrEqual(l.shadows[1]);
      expect(l.highlights[0]).toBeLessThanOrEqual(l.highlights[1]);
    }
    expect(indoorKind('gallery')).toBe('museum');
    expect(resolveLook('mall', 0, { bias: 0.5 }).bias).toBe(0.5);
    expect(resolveLook('station', 0, undefined, 'nowhere')).toEqual(resolveLook('station'));
    for (const id of Object.keys(INDOOR_PLACES)) expect(resolveLook('station', 0, undefined, id).adapt).toBeLessThan(1);
  });

  it('converts casts to channel ratios', () => {
    const [r, b] = castToLogChroma(0, 0);
    expect(Math.abs(r) + Math.abs(b)).toBeLessThan(0.01);
    expect(castToLogChroma(0, 5)[1]).toBeLessThan(0);
    expect(castToLogChroma(5, 0)[0]).toBeGreaterThan(0);
  });

  it('eases transitions and settles exactly', () => {
    let w = 0;
    for (let i = 0; i < 48; i++) w = easeWeight(w, 1, 1 / 60, 0.8);
    expect(w).toBeGreaterThan(0.85);
    expect(w).toBeLessThan(0.95);
    for (let i = 0; i < 300; i++) w = easeWeight(w, 0, 1 / 60, 0.8);
    expect(w).toBe(0);
  });

  it('eases exposure steps at doorways only', () => {
    const s = new ExposureStep();
    s.update(1, 0, 0.016, true, 1.2);
    expect(s.update(1.2, 0, 0.016, false, 1.2)).toBe(0);
    expect(s.update(2.4, 1, 0.016, false, 1.2)).toBeLessThan(-0.9);
    for (let i = 0; i < 300; i++) s.update(2.4, 1, 0.016, false, 1.2);
    expect(s.hold).toBe(0);
    expect(s.update(1, 0, 0.016, true, 1.2)).toBe(0);
  });

  it('feathers bounded spaces', () => {
    const box = { kind: 'mall', box: [-5, 0, -5, 5, 4, 5] as const, feather: 2 };
    expect(spaceWeight(box, at(0))).toBe(1);
    expect(spaceWeight(box, at(6))).toBeCloseTo(0.5);
    expect(spaceWeight(box, at(0, 9))).toBe(0);
    const poly = { kind: 'mall', polygon: [[-5, -5], [5, -5], [5, 5], [-5, 5]] as const, feather: 2 };
    expect(spaceWeight(poly, at(1))).toBe(1);
    expect(spaceWeight(poly, at(6))).toBeCloseTo(0.5);
  });

  it('detects existing content and stays off outdoors', () => {
    let cur: string | null = null, space: string | null = null;
    const by: Record<string, number> = {};
    const svc: Record<string, unknown> = {
      interiors: { current: () => cur, list: () => [{ id: 'dome', kind: 'conservatory', loaded: true, arrival: { pos: at(0) } }] },
      explore: { player: () => ({ space }) },
      transit: { where: () => null, stations: () => [{ id: 'bayfront', pos: at(50), interior: true }] },
    };
    const d = new IndoorDetector({ env: { indoorBy: by }, services: { get: (n) => svc[n] } });
    expect(d.detect(at(0), 0, 0)).toBeNull();
    cur = 'dome';
    expect(d.detect(at(0), 0.2, 0)).toMatchObject({ kind: 'conservatory', weight: 1 });
    cur = null;
    expect(d.detect(at(10), 0.4, 0)).toMatchObject({ kind: 'conservatory', weight: 0.4 });
    expect(d.detect(at(900), 0.4, 0)).toMatchObject({ kind: 'generic' });
    space = 'transit:bayfront';
    expect(d.detect(at(10), 0.7, 0)).toMatchObject({ kind: 'station', weight: 0.7, id: 'bayfront' });
    expect(d.detect(at(900), 0.7, 0)?.id).toBe('transit');
    const s = addIndoorSpace({ kind: 'hawker' });
    expect(d.detect(at(10), 0.7, 0)?.kind).toBe('station');
    s.weight = 1;
    expect(d.detect(at(10), 0, 0)?.kind).toBe('hawker');
    s.release();
    expect(d.detect(at(10), 0, 0)).toBeNull();
    expect(indoorState().weight).toBe(0);
  });

  it('picks nearby fixtures and interior lights', () => {
    const off = addIndoorFixtures([{ position: at(2, 4) }, { position: at(8, 4), to: at(12, 4) }, { position: at(200, 4) }]);
    const off2 = addLight({ position: at(5, 4), preset: 'interior' });
    const off3 = addLight({ position: at(3, 4), preset: 'street' });
    expect(nearestFixtures(at(0), 8)).toHaveLength(3);
    expect(nearestFixtures(at(0), 1)[0]!.f.a.x).toBe(2);
    off(); off2(); off3();
    expect(nearestFixtures(at(0), 8)).toHaveLength(0);
  });

  it('folds into the known composite and declines others', () => {
    const COMPOSITE = 'varying vec2 vUv;\nvoid main() { float a = bad( src.a ) ? 1.0 : src.a; }';
    const BLOOM_PRE = 'varying vec2 vUv;\nvoid main() { vec3 o = s.rgb / s.a; }';
    expect(canFold(COMPOSITE, BLOOM_PRE)).toBe(true);
    expect(foldComposite(COMPOSITE, { light: 'coarse', contact: true })).toContain('c = srIndoor( c, a, vUv );');
    expect(canFold('void main() {}', BLOOM_PRE)).toBe(false);
    const gi = foldComposite(COMPOSITE.replace('}', 'c = sgApply( c, a, sgG, uAOAmount ); }'), { light: 'fine', contact: false })!;
    expect(gi.indexOf('c = srIndoor( c, a, vUv );')).toBeGreaterThan(gi.indexOf('c = sgApply('));
  });
});
