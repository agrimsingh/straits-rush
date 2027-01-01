import { describe, expect, it } from 'vitest';
import { addLights } from '../../lighting/shared/hooks';
import { readFileSync } from 'node:fs';
import { RICH_LIGHT_GLSL } from '../rich/lights';
import { BEAM_GLSL, BEAM_NL } from './beam';
import { beamOutput, beamUnderLamps, StreetLight } from './lamps';

describe('kart headlights', () => {
  it('share one beam on every tier', () => {
    expect(RICH_LIGHT_GLSL).toContain(BEAM_GLSL);
    expect(readFileSync('src/render/fx/rich/lights.ts', 'utf8')).toContain(BEAM_NL);
  });
  it('stay off by day and dim at dusk', () => {
    expect(beamOutput(0)).toBe(0);
    expect(beamOutput(0.6)).toBeLessThan(0.5);
    expect(beamOutput(1)).toBeCloseTo(1);
  });
  it('dim under street lights', () => {
    const s = new StreetLight();
    expect(beamUnderLamps(s.at({ x: 0, y: 0, z: 0 }, 0.1))).toBe(1);
    const off = addLights([-20, 0, 20].map((z) => ({ position: { x: 6, y: 10, z }, preset: 'street' as const })));
    const lit = beamUnderLamps(s.at({ x: 0, y: 0, z: 0 }, 1));
    expect(lit).toBeLessThan(0.85);
    expect(lit).toBeGreaterThan(0.3);
    expect(s.at({ x: 500, y: 0, z: 0 }, 0.1)).toBe(0);
    off();
  });
});
