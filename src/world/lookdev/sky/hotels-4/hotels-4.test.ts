import { describe, expect, it } from 'vitest';
import { FRAG_MAIN, FRAG_PARS } from '../../../buildings/render/glsl';
import { splice } from './material';
import { Pen } from './pen';
import { CX, CZ, site } from './site';

const build = (lod: number) => { const P = new Pen(lod, 4, CX, CZ); site(P); return P.build(); };

describe('hotels-4', () => {
  it('splices into the shared building shader', () => {
    const f = splice(FRAG_PARS + FRAG_MAIN);
    expect(f).toContain('int st = int(vBKind.y');
    expect(f).not.toContain('if (kind == 1 || kind == 2) {');
  });
  it('keeps each LOD inside its triangle budget', () => {
    const t = [0, 1, 2].map((l) => build(l));
    for (const m of t) expect(m.pos.every(Number.isFinite)).toBe(true);
    expect(t[0]!.tris).toBeLessThan(30000);
    expect(t[1]!.tris).toBeLessThan(12000);
    expect(t[2]!.tris).toBeLessThan(2500);
    expect(t[1]!.tris).toBeLessThan(t[0]!.tris);
    expect(t[2]!.tris).toBeLessThan(t[1]!.tris);
  });
});
