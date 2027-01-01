import { describe, expect, it } from 'vitest';
import { BODY, CLIP, CrowdBuffer, STYLES } from '../../../world/crowds/shared/contract';
import { Caster, stage, takes, type Ground } from './cast';
import type { BodyInfo } from './data';

const body = (person: string, pose: string, senior = false): BodyInfo => ({ person, pose, senior, sex: 'f', h: 1.65, v: [0, 0], t: 0, lods: [], neck: [0, 1.4, 0], sh: [[0, 0, 0], [0, 0, 0]], hip: [0, 0.9, 0], look: 1, sway: 1 });
const open: Ground = { edge: () => -1, free: () => true };
function party(n: number, clip: number, uid = 1) {
  const b = new CrowdBuffer(8);
  for (let k = 0; k < n; k++) { const i = b.add(uid * 10 + k, k); b.x[i] = 160 + k * 0.8; b.z[i] = -420; b.clip[i] = clip; }
  return b;
}

describe('promenade visitors', () => {
  it('leaves seated people, staff and people away from the bay alone', () => {
    const b = party(3, CLIP.stand);
    expect(takes(b, 0)).toBe(true);
    b.clip[0] = CLIP.sit; b.style[1] = STYLES.indexOf('staff'); b.x[2] = -900;
    expect([0, 1, 2].map((i) => takes(b, i))).toEqual([false, false, false]);
  });
  it('gives neighbours different faces and seniors senior bodies', () => {
    const c = new Caster(['a', 'b', 'c'].map((p) => body(p, 'gaze')).concat(body('old', 'gaze', true), body('a', 'walk')));
    const got = [1, 2, 3].map((u) => c.pick('gaze', u, 0, 0, BODY.adult));
    expect(new Set(got).size).toBe(3);
    expect(c.pick('gaze', 9, 0, 0, BODY.senior)).toBe(3);
    expect(c.walker(0)).toBe(4);
  });
  it('places every member of a party and keeps them close', () => {
    for (let u = 1; u < 40; u++) {
      const b = party(3, CLIP.watch, u), P = stage(b, [0, 1, 2], open, 1, 0.6);
      expect(P).toHaveLength(3);
      P.forEach((p, i) => expect(Math.hypot(p.x - b.x[i]!, p.z - b.z[i]!)).toBeLessThan(4));
    }
  });
  it('has someone talking in a chatting party and leans at the rail', () => {
    expect(stage(party(3, CLIP.talk), [0, 1, 2], open, 1, 0.6).some((p) => p.role === 'talk')).toBe(true);
    const rail: Ground = { edge: () => 1, free: () => true };
    const P = Array.from({ length: 10 }, (_, u) => stage(party(2, CLIP.watch, u + 1), [0, 1], rail, 1, 0.6)).flat();
    expect(P.some((p) => p.role === 'rail')).toBe(true);
  });
});
