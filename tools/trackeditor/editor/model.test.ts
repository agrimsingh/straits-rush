import { describe, expect, it } from 'vitest';
import { compileTrack, type TrackSpec } from '../../../src/sim/track';
import { provingSpec } from '../../../src/sim/track/fixtures/proving';
import * as M from './model';

describe('track editor model', () => {
  it('inserts on the nearest segment and protects anchors', () => {
    const s = M.newSpec();
    expect(M.insertPoint(s, 'main', 120, 10)).toBe(4);
    expect(M.insertPoint(s, 'main', -5, -150)).toBe(1);
    expect(M.deletePoint(s, 'main', 1)).toBeNull();
    M.editPoint(s, 'main', 1).id = 'a';
    s.ramps = [{ at: { at: 'a', plus: 10 } }];
    expect(M.deletePoint(s, 'main', 1)).toMatch(/anchor/);
  });

  it('keeps generated features and matches placed ones', () => {
    const s = M.newSpec();
    const before = compileTrack(s).data.itemRows.length;
    const sels = [M.addFeature(s, 'boostPads', 'main', 100, 3), M.addFeature(s, 'ramps', 'main', 180, 0), M.addFeature(s, 'itemRows', 'main', 600, 0)];
    const d = compileTrack(s).data;
    expect(d.itemRows.length).toBe(before + 1);
    const got = M.placed(s, d).filter((f) => f.sel).map((f) => f.sel);
    expect(got).toEqual(sels);
    M.freezeAuto(s, 'itemRows', d);
    expect(s.extra?.itemRows).toBeUndefined();
    expect(M.placed(s, compileTrack(s).data).filter((f) => f.kind === 'itemRows').every((f) => f.sel)).toBe(true);
  });

  it('matches every authored feature of the proving ground', () => {
    const s = M.clone<TrackSpec>(provingSpec);
    expect(M.placed(s, compileTrack(s).data).filter((f) => !f.auto && !f.sel)).toEqual([]);
    expect(M.parseSpec(M.format(s))).toEqual(s);
  });

  it('undoes and redoes', () => {
    const h = new M.History(M.newSpec());
    h.push(); h.spec.name = 'x';
    expect(h.undo() && h.spec.name).toBe('New track');
    expect(h.redo() && h.spec.name).toBe('x');
  });
});
