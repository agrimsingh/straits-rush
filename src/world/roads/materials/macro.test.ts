import { describe, expect, it } from 'vitest';
import { encodeLayer, lawnGain, MACRO_LAYERS, macroData, macroSteps } from './macro';
import { buildMacro } from './textures';

describe('road wear masks', () => {
  it('encodes the same masks in one go as layer by layer', async () => {
    const n = 64, want = new Uint8Array(n * n * 4 * MACRO_LAYERS), layers = [...macroSteps(n)];
    layers.forEach((ch, l) => encodeLayer(want, l, ch, n));
    const m = macroData(n);
    expect(m.data).toEqual(want);
    expect(m.gain).toEqual(lawnGain(layers[2]));
    // Without a Worker the main-thread fallback gives the same result.
    const t = await buildMacro(n);
    expect((t.image as { data: Uint8Array }).data).toEqual(want);
    expect(t.userData.lawnGain).toEqual(m.gain);
    expect(buildMacro(n)).toBe(buildMacro(n));
  });
});
