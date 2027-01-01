import { describe, expect, it } from 'vitest';
import { BODY, CLIP, CrowdBuffer, STYLES } from '../../../world/crowds/shared/contract';
import { AREAS, areaAt, areaNear } from './areas';
import { Caster, dressOf, stage, takes, type Ground, type Role } from './cast';
import type { BodyInfo } from './data';
import { quayLane } from './extras';

const body = (person: string, pose: string, dress = 'night', senior = false): BodyInfo => ({ person, pose, dress, senior, sex: 'f', h: 1.65, v: [0, 0], t: 0, lods: [], neck: [0, 1.4, 0], sh: [[0, 0, 0], [0, 0, 0]], hip: [0, 0.9, 0], look: 1, sway: 1 });
const open: Ground = { edge: () => -1, free: () => true };
const area = (id: string) => AREAS.find((a) => a.id === id)!;
function party(n: number, clip: number, uid = 1, at = 'clarke-quay') {
  const b = new CrowdBuffer(8), [x, z] = area(at).hub;
  for (let k = 0; k < n; k++) { const i = b.add(uid * 10 + k, k); b.x[i] = x + k * 0.8; b.z[i] = z; b.clip[i] = clip; }
  return b;
}
const roles = (at: string, n = 3, clip: number = CLIP.stand, g = open) => {
  const seen = new Set<Role>();
  for (let u = 1; u < 60; u++) for (const p of stage(party(n, clip, u, at), Array.from({ length: n }, (_, i) => i), g, 1, 0.4)) seen.add(p.role);
  return seen;
};

describe('nightwalk people', () => {
  it('takes market-goers and people under cover, and leaves seated people, staff, children and the bay alone', () => {
    const b = party(5, CLIP.stand);
    b.style[0] = STYLES.indexOf('hawker'); b.body[4] = BODY.child; b.flags[1] = 2; b.clip[2] = CLIP.sit; b.style[3] = STYLES.indexOf('staff'); expect([0, 1, 2, 3, 4].map((i) => !!takes(b, i))).toEqual([true, true, false, false, false]);
    b.x[0] = 160; b.z[0] = -420; expect(takes(b, 0)).toBeNull();
  });
  it('keeps clear of Marina Bay', () => {
    expect(areaAt(160, -420)).toBeNull(); expect(areaAt(600, -120)).toBeNull();
    expect(areaNear(-400, -500, 50)?.id).toBe('boat-quay'); expect(areaNear(3000, 3000, 50)).toBeNull();
  });
  it('does what suits each place', () => {
    expect(roles('boat-quay').has('drink')).toBe(true);
    expect(roles('clarke-quay').has('sway')).toBe(true);
    expect(roles('boat-quay').has('sway')).toBe(false);
    expect(roles('chinatown').has('browse')).toBe(true);
    expect(roles('chinatown').has('drink')).toBe(false);
    expect(roles('gardens').has('lookup')).toBe(true);
    expect(roles('clarke-quay', 2, CLIP.watch, { edge: () => 1, free: () => true }).has('rail')).toBe(true);
  });
  it('dresses for the place', () => {
    expect(dressOf(area('gardens'), 1, 1, BODY.adult, 0)).toBe('garden');
    expect(dressOf(area('clarke-quay'), 1, 1, BODY.senior, 0)).toBe('market');
    const all = Array.from({ length: 100 }, (_, i) => dressOf(area('boat-quay'), i, i, BODY.adult, 0));
    expect(all.filter((d) => d === 'office').length).toBeGreaterThan(50);
  });
  it('casts within a kind of dress and gives neighbours different faces', () => {
    const c = new Caster([body('a', 'drink'), body('b', 'drink'), body('c', 'drink', 'office'), body('a', 'walk'), body('a', 'listen')]);
    const got = [1, 2].map((u) => c.pick('drink', u, 0, 0, BODY.adult, undefined, false, 'night'));
    expect(new Set(got)).toEqual(new Set([0, 1]));
    expect(c.pick('drink', 3, 0, 0, BODY.adult, undefined, false, 'office')).toBe(2);
    expect(c.pick('snack', 3, 0, 0, BODY.adult, undefined, false, 'night')).toBe(4);
    expect(c.walker(0)).toBe(3);
  });
  it('lays the Boat Quay lane inside its area', () => {
    const e = quayLane(() => 4);
    expect(e.len).toBeGreaterThan(200);
    for (let i = 0; i < e.n; i++) expect(areaAt(e.x[i]!, e.z[i]!)?.id).toBe('boat-quay');
  });
});
