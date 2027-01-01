import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { Ledges } from './barrier';
import { bind } from './bind';
import { ledgeKind } from './front';
import { MotionBank } from './index';
import { bake, CHANNELS, FRAMES, lean, leanArms, LEVELS } from './clips';
import { ACTS, body, legacySpec, riggedBody, skinFitted, skinRigged, type Body } from './skeleton';

const q = (C: Float32Array, c: number, ch: number, i: number) => new Quaternion().fromArray(C, ((c * CHANNELS + ch) * FRAMES + i) * 4);
function wrist(S: Body, C: Float32Array, c: number, a: number, i: number) {
  const A = S.arms[a]!, u = q(C, c, 3 + a * 2, i), f = u.clone().multiply(q(C, c, 4 + a * 2, i));
  return new Vector3().subVectors(A.wr, A.el).applyQuaternion(f).add(new Vector3().subVectors(A.el, A.sh).applyQuaternion(u)).add(A.sh);
}

describe('photo motion', () => {
  it('bakes closed loops for every act', () => {
    for (const act of ACTS) {
      const C = bake(riggedBody(act));
      expect(C.every(Number.isFinite)).toBe(true);
      for (let c = 0; c < LEVELS; c++) for (const ch of [0, 2, 3, 4, 5, 6]) {
        expect(q(C, c, ch, 0).dot(q(C, c, ch, FRAMES - 1))).toBeGreaterThan(0.95);
        if (c) expect(q(C, c - 1, ch, 0).dot(q(C, c, ch, 0))).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it('raises a rigged arm from rest', () => {
    const S = riggedBody('cheer'), C = bake(S);
    expect(wrist(S, C, 0, 0, 10).y).toBeLessThan(1);
    expect(wrist(S, C, 2, 0, 10).y).toBeGreaterThan(1.5);
  });
  it('relaxes a fitted cheer and keeps fixed arms still', () => {
    const M = { sh: [[-0.18, 1.4, 0], [0.18, 1.4, 0]], hand: [[-0.4, 1.85, 0.05], [0.4, 1.85, 0.05]], h: 1.7 };
    const S = body(legacySpec('none', 'cheer', M));
    expect(wrist(S, bake(S), 0, 0, 5).y).toBeLessThan(1.7);
    const F = body(legacySpec('none', 'fold', M));
    expect(F.act).toBe('bob');
    expect(Math.abs(q(bake(F), 1, 3, 5).w)).toBeCloseTo(1);
    expect(skinFitted(S, { pos: [0, 1.6, 0, -0.4, 1.85, 0.05, 0, 1, 0], stride: 3, count: 3, index: [0, 1, 2], arm: [0, -1, 0] }, false)[4]).toBe(-1);
  });
  it('seats legacy bodies', () => {
    const S = body(legacySpec('x', 'cheer', { sh: [[-0.14, 0.96, 0], [0.14, 0.96, 0]], hand: [[-0.3, 1.25, 0.1], [0.3, 1.25, 0.1]], h: 1.25 }, false, true));
    expect(S.seated).toBe(true);
    expect(S.pelvis.y).toBeGreaterThan(0.4);
    const C = bake(S);
    for (let i = 0; i < FRAMES; i++) expect(C[((2 * CHANNELS + 1) * FRAMES + i) * 4 + 1]).toBe(0);
  });
  it('rests hands on a ledge and holds them there', () => {
    const S = riggedBody('cheer');
    expect(leanArms(S)).toEqual([true, true]);
    for (const kind of [0, 1, 2, 3]) for (const gap of [0.22, 0.35, 0.48]) {
      const L = lean(S, kind, gap, 0.4, kind ? 'fist' : 'cheer'), C = bake(S, 0.4, 0, 0, undefined, L);
      expect(C.every(Number.isFinite)).toBe(true);
      L.arms.forEach((R, a) => {
        if (!R) return;
        const w = wrist(S, C, 0, a, 7).sub(S.pelvis).applyQuaternion(q(C, 0, 0, 7)).add(S.pelvis).add(L.shift);
        expect(w.distanceTo(R.wr)).toBeLessThan(0.01);
        expect(w.y - L.h).toBeGreaterThan(0.02); expect(w.y - L.h).toBeLessThan(0.16);
        expect(Math.abs(w.z - L.d)).toBeLessThan(0.15);
        if (!R.lifts) expect(q(C, 2, 3 + a * 2, 30).angleTo(q(C, 0, 3 + a * 2, 7))).toBeLessThan(0.01);
      });
    }
  });
  it('finds a barrier top and stops at a fence', () => {
    const G = new Ledges(), v = (x: number, z: number) => ({ x, y: 0.95, z });
    G.add(v(-3, 0.8), v(3, 0.8), v(3, 1.2)); G.add(v(-3, 0.8), v(3, 1.2), v(-3, 1.2));
    const L = G.find(0, 0, 0, 0.3, Math.sqrt(0.91))!;
    expect(L.y).toBeCloseTo(0.95); expect(L.z).toBeCloseTo(0.8, 1); expect(L.dz).toBeGreaterThan(0.99); expect(L.depth).toBeGreaterThan(0.35);
    G.addFence(-3, 0.92, 3, 0.92, 0.9, 4);
    expect(G.find(0, 0, 0, 0, 1)!.depth).toBeCloseTo(0.12, 1);
    G.addFence(-3, 0.5, 3, 0.5, 0, 4);
    expect(G.find(0, 0, 0, 0, 1)).toBeNull();
  });
  it('bakes several ways of cheering and grips rails', () => {
    const B = new MotionBank(), id = B.add(riggedBody('cheer'));
    expect(B.variants(id)).toBe(5);
    expect(new Set([0, 1, 2, 3].map((v) => B.look(id + v))).size).toBe(4);
    expect(B.leanFor(id, 1.0, 0.1, 'rail')!.lean.kind).toBe(3);
    const L = { x: 0, y: 1, z: 0, dx: 0, dz: 1, gap: 1, depth: 0.06, fenced: false };
    expect(ledgeKind(L, '')).toBe('rail'); expect(ledgeKind({ ...L, fenced: true }, 'wall')).toBe('wall'); expect(ledgeKind({ ...L, depth: 0.4 }, 'wall')).toBe('deep');
  });
  it('lets seated arms rise from the thighs', () => {
    const S = body({ pose: 'watch', act: 'cheer', h: 1.3, seated: true, free: [1, 1], pelvis: [0, 0.52, 0], head: [0, 1.2, 0], sh: [[-0.15, 1, 0], [0.15, 1, 0]], el: [[-0.16, 0.77, 0.04], [0.16, 0.77, 0.04]], hand: [[-0.13, 0.65, 0.24], [0.13, 0.65, 0.24]] });
    expect(S.act).toBe('cheer');
    expect(wrist(S, bake(S), 2, 0, 10).y).toBeGreaterThan(1.1);
  });
  it('binds each vertex to two bones', () => {
    const S = riggedBody(), b = bind(Float32Array.from([0, 0, 0, 0, -1, 1, 1, 0, 1, 0.5, 0, 0, 0, 0, 0, 1]), [0, 0, 0, 0, 1, 0, 0, 1.3, 0, 0, 1.6, 0], S);
    expect(Array.from(b.slice(0, 3))).toEqual([0, 0, 0]);
    expect(b[4]).toBe(4); expect(Array.from(b.slice(8, 11))).toEqual([1, 5, 0.5]); expect(b[12]).toBe(2);
  });
  it('folds canonical weights', () => {
    const w = skinRigged([8, 9, 0, 0, 26, 0, 0, 0, 4, 0, 0, 0], [128, 127, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]);
    expect(w[0]).toBe(-1); expect(w[2]).toBeCloseTo(0.5, 1);
    expect(Array.from(w.slice(4, 7))).toEqual([1, 1, 1]);
    expect(w[11]).toBe(1);
  });
});
