import { describe, expect, it } from 'vitest';
import { adaptCalib } from '../core/calib';
import { calibKit, calibPlan } from '../core/calib-model';
import { CALIB_PRIORS } from '../core/calib-priors';
import { hexToRgb, orient } from '../core/geom';
import { collectOverrides } from '../core/overrides';
import { resolveBuilding } from '../core/resolve';
import { skylineLook } from '../core/skyline-look';
import type { OverrideFile, SrcBuilding, Vec2 } from '../core/types';
import { KITS } from '../registry';

const b = (id: string, x: number, site?: string) => ({ id, c: [x, 0], site }) as unknown as SrcBuilding;
const list = [b('w1', 0), b('w2', 100), b('w3', 200, 'estate'), b('w4', 300)];
const file = (group: string, buildings: OverrideFile['buildings'], sites?: OverrideFile['sites']): OverrideFile => ({ group, version: 1, buildings, sites });

describe('calibrated overrides', () => {
  it('yield to hand fits by id, site and orphaned position', () => {
    const auto = { wall: '#111111', glass: '#222222' };
    const out = collectOverrides([
      file('calib-river-run', { w1: auto, w2: auto, w3: auto, w4: auto }),
      file('zz-hand', { w1: { wall: '#aaaaaa' }, gone: { at: [302, 0], wall: '#bbbbbb' } }, { estate: { wall: '#cccccc' } }),
    ], list);
    expect(out.get('w1')).toEqual({ wall: '#aaaaaa' });
    expect(out.get('w2')).toEqual(auto);
    expect(out.get('w3')).toEqual({ wall: '#cccccc' });
    expect(out.get('w4')).toEqual({ at: [302, 0], wall: '#bbbbbb' });
  });

  const ring: Vec2[] = orient([[0, 0], [30, 0], [30, 20], [0, 20]]);
  const src: SrcBuilding = { id: 'w9', poly: ring, holes: [], c: [15, 10], tile: '0_0', area: 600, h: 90, hSrc: 0, type: 'office', district: 'cbd', ground: 4,
    parts: [{ id: 'w9', poly: ring, holes: [], y0: 0, y1: 90, edges: ring.map(() => ({ abut: 0, road: 12, roadClass: 4, street: null })) }] };
  const adapt = (kits: typeof KITS, o = { wall: '#cccccc' }) => adaptCalib(collectOverrides([file('calib-x', { w9: o })], [src]), [src], kits).get('w9');

  it('yield to buildings a kit curates', () => {
    const kit = resolveBuilding(src, KITS).p.kit;
    expect(adapt({ ...KITS, [kit]: { ...KITS[kit], curated: () => true } })).toBeUndefined();
  });

  it('keep the composed scheme of a kit that has one', () => {
    const kit = resolveBuilding(src, KITS).p.kit, K = KITS[kit];
    const kits = { ...KITS, [kit]: { ...K, curated: () => false, knobs: { ...K.knobs, scheme: { values: ['none', 'bands', 'lattice'], default: 'none' } },
      defaults: (...a: Parameters<typeof K.defaults>) => ({ ...K.defaults(...a), x: { scheme: 'bands' } }) } };
    expect(adapt(kits)).toEqual({ wall: '#cccccc', x: { scheme: 'bands' } });
  });

  it('draw a fitted model only while its override names it', () => {
    const s: SrcBuilding = { ...src, id: 'w171999350', h: 60, parts: [{ ...src.parts![0], id: 'w171999350', y1: 60 }] };
    const on = resolveBuilding(s, KITS, { kit: 'concrete', x: { calibModel: 'exchange' } }), off = resolveBuilding(s, KITS, { kit: 'concrete' });
    expect(calibKit(on, on.parts, KITS.concrete).build).not.toBe(KITS.concrete.build);
    expect(calibPlan(on, on.parts[0])?.edges).toBe('none');
    expect(calibKit(off, off.parts, KITS.concrete)).toBe(KITS.concrete);
    expect(calibPlan(off, off.parts[0])).toBeUndefined();
  });

  it('tone only unfitted towers of unowned kits', () => {
    expect(Object.keys(CALIB_PRIORS).sort()).toEqual(['condo', 'hdb']);
    const look = (o: Parameters<typeof resolveBuilding>[2]) => skylineLook(resolveBuilding({ ...src, district: 'chinatown', use: 'residential:hdb' }, KITS, o), KITS)!.b.p;
    const [r, g, b] = hexToRgb(look(undefined).wall);
    expect(g).toBeGreaterThan(190); expect(r - b).toBeLessThan(10);
    expect(look({ wall: '#654321' }).wall).toBe('#654321');
  });
});
