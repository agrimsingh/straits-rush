import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { QualitySettings } from '../../../core/quality';
import { AA_TIERS, aaTierFor, jitterAt, phaseCount } from './index';
import { Motion } from './motion';
import type { GameLike } from './motion';

const camera = () => { const c = new PerspectiveCamera(60, 16 / 9, 0.4, 8000); c.position.set(1000, 5, -800); c.updateMatrixWorld(); return c; };

describe('temporal aa', () => {
  it('runs on high and above and recognises cinematic', () => {
    expect(AA_TIERS.low).toBeUndefined();
    expect(AA_TIERS.medium).toBeUndefined();
    for (const t of ['high', 'ultra', 'cinematic'] as const) expect(AA_TIERS[t]).toBeDefined();
    const game = { quality: { tier: 'ultra', custom: { cinematic: true } } as unknown as QualitySettings };
    expect(aaTierFor(game, 'ultra')).toBe('cinematic');
    expect(aaTierFor(game, 'high')).toBe('high');
  });

  it('jitters inside the pixel', () => {
    for (let i = 0; i < 16; i++) for (const j of jitterAt(i, 16)) expect(Math.abs(j)).toBeLessThanOrEqual(0.5);
    expect(phaseCount(8, 1)).toBe(8);
    expect(phaseCount(8, 1.5)).toBeGreaterThan(8);
  });

  it('reprojects static points and detects cuts', () => {
    const m = new Motion(), c = camera();
    expect(m.update(c, c.projectionMatrix, 1600, 900)).toBe(false);
    c.position.x += 1; c.updateMatrixWorld();
    expect(m.update(c, c.projectionMatrix, 1600, 900)).toBe(true);
    expect(new Vector3(0, 0, -10).applyMatrix4(m.reproject).x).toBeCloseTo(0.1 * c.projectionMatrix.elements[0]!, 5);
    expect(new Vector3(0, 0, -100).applyMatrix4(m.reprojectSky).x).toBeCloseTo(0, 5);
    c.position.x += 100; c.updateMatrixWorld();
    expect(m.update(c, c.projectionMatrix, 1600, 900)).toBe(false);
  });

  it('gives moving traffic its own motion', () => {
    let x = 1000;
    const traffic = { forEachDrawn: (_x: number, _z: number, _r: number, f: (...a: number[]) => void) => f(1, x, 4, -820, 0, 0, 4.5, 1.8, 1.5, 10) };
    const game: GameLike = { services: { get: <T>(k: string) => (k === 'traffic' ? traffic : undefined) as T } };
    const m = new Motion(), c = camera();
    m.update(c, c.projectionMatrix, 1600, 900, game);
    expect(m.count).toBe(0);
    x += 0.5;
    m.update(c, c.projectionMatrix, 1600, 900, game);
    expect(m.count).toBe(1);
    const p = new Vector3(0.5, -0.2, -20);
    const b = p.clone().applyMatrix4(m.toBox[0]!);
    expect(Math.max(Math.abs(b.x), Math.abs(b.y), Math.abs(b.z))).toBeLessThan(1);
    expect(p.clone().applyMatrix4(m.toPrev[0]!).x).toBeCloseTo(0, 5);
  });
});
