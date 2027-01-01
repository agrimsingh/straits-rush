import { describe, expect, it } from 'vitest';
import type { BodyInfo, Decoded, Manifest, V3 } from './data';
import { mend } from './posture';

const S: [V3, V3] = [[-0.18, 1.4, 0], [0.18, 1.4, 0]];
const E: [V3, V3] = [[-0.22, 1.16, 0.05], [0.2, 1.15, -0.02]];
const H: [V3, V3] = [[-0.12, 1.15, 0.265], [0.23, 0.93, 0.05]];

/** A crude figure holding a drink in the right hand, the left arm hanging, knees pushed forward. */
function figure(pose: string, kind: number, sway = 1) {
  const P: number[] = [], W: number[] = [], UV: number[] = [], N: number[] = [];
  const put = (p: V3, c: number, w: number, uv?: number) => {
    P.push(...p); const q = [0, 0, 0, 0]; q[c] = Math.round(w * 127); W.push(...q); N.push(0, 0, 127, uv === undefined ? 100 : 127);
    UV.push(uv ?? P.length / 10000, uv ?? 0.5);
  };
  for (let y = 0.05; y < 0.9; y += 0.05) for (const g of [-1, 1]) put([g * 0.1, y, 0.05], 3, g * Math.max(0.02, (0.9 - y) / 0.9));
  for (let i = 0; i < 10; i++) put([0, 1.65 + i * 0.004, 0.02], 0, 1);
  for (const s of [0, 1]) for (let i = 1; i <= 40; i++) for (const o of [-0.03, 0.03]) {
    const a = i / 40, [A, B, t] = a < 0.5 ? [S[s]!, E[s]!, a * 2] : [E[s]!, H[s]!, ((a - 0.5) * 0.6) / 0.237];
    put([A[0] + (B[0] - A[0]) * t + o, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t], 1 + s, a * 0.1);
  }
  const own = P.length / 3;
  for (let i = 0; i < 12; i++) put([-0.1, 1.15 + i * 0.01, 0.33], 1, 0.1, 0.9);
  const n = P.length / 3;
  const b: BodyInfo = { person: 'a', sex: 'm', senior: false, pose, kind, h: 1.7, v: [0, n], t: 0, lods: [], neck: [0, 1.5, 0], sh: S, hip: [0, 0.9, 0], look: 0.6, sway };
  const M: Manifest = { v: 1, size: [8, 8], rail: { h: 1, reach: 0.3 }, blocks: [], bodies: [b] };
  const D: Decoded = { pos: new Float32Array(P), nrm: new Int8Array(N), w: new Int8Array(W), uv: new Float32Array(UV), idx: new Uint16Array(0), vertices: n };
  return { M, D, own, n };
}
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('mending baked bodies', () => {
  it('draws bent knees back and leaves the feet', () => {
    const { M, D } = figure('drink', 1);
    mend(M, D);
    expect(D.pos[2]).toBeCloseTo(0.05);
    expect(D.pos[18 * 3 + 2]).toBeLessThan(0.015);
  });
  it('finds elbow and hand and plans a sip', () => {
    const { M, D, own } = figure('drink', 1);
    const I = mend(M, D)[0]!;
    expect(dist(I.arms[0].el, E[0])).toBeLessThan(0.04);
    expect(dist(I.arms[0].hand, H[0])).toBeLessThan(0.04);
    expect(I.sips).toBe(1);
    expect(I.arms[0].style).toBe(3);
    expect(I.arms[1].style).toBe(1);
    expect(I.arms[0].fore[3]).toBeGreaterThan(0.2);
    expect(D.w[own * 4 + 1]).toBe(127);
  });
  it('keeps the weights of walkers', () => {
    const { M, D, own } = figure('walk', 0, 0);
    expect(mend(M, D)[0]).toBeNull();
    expect(D.w[own * 4 + 1]).toBe(13);
  });
});
