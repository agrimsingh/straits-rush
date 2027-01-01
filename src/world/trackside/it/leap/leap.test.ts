import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/skyline-glide/track';
import { buildTrackside } from '../../build';
import type { Ctx } from '../../ctx';
import { paintArt } from './art';
import { buildDeck } from './deck';
import { VARIANTS, leapMode } from './flag';
import { Yard } from './kit';
import { buildLaunch } from './launch';
import { buildMeadow } from './meadow';
import { L, leapShader } from './shader';
import { Site } from './site';

const t = trackOf(def)!;
let K!: Ctx;
buildTrackside(t, { quality: 'medium', dress: (c) => { K = c; }, groundHeight: () => 4 });

describe('launch infrastructure', () => {
  it('reads its switch', () => {
    expect(leapMode(new URLSearchParams('it.leap=0'))).toBeNull();
    expect(leapMode(new URLSearchParams(''))).toBe(VARIANTS[0]);
  });
  it('leaves higher pattern codes to other splices', () => {
    const out = leapShader('void main() {\nvec4 mac2f = vec4(0.5);\nif (emode > 0) {\n}\n}');
    expect(out).toContain('if (code > 287.5 && code < 319.5) {');
    expect(Math.max(...Object.values(L))).toBeLessThan(320);
  });
  it.each(VARIANTS)('%s keeps the driving corridor clear', (v) => {
    const S = new Site(t, K, { ground: () => 4, blocked: () => false, onRoad: () => false, trunks: [], bayfront: true });
    const y = new Yard(v, paintArt(K.atlas), false);
    buildMeadow(y, S); buildLaunch(y, S); buildDeck(y, S);
    const tr = t.data.transfers[0]!, gl = t.data.glides[0]!;
    let bad = 0, hint = 1600;
    const inside: number[] = [];
    for (const p of y.parts.values()) {
      const A = p.near.pos.a;
      for (let i = 0; i < p.near.count * 3; i += 3) {
        const x = A[i]!, h0 = A[i + 1]!, z = A[i + 2]!;
        if (!Number.isFinite(x + h0 + z)) { bad++; continue; }
        if (i % 21) continue;
        const l = t.locateOn(0, x, h0, z, hint); hint = l.s;
        const h = h0 - l.y;
        if ((l.s > 1395 && l.s < 1415) || (l.s > tr.s0 - 4 && l.s < tr.s1 + 2) || l.s > gl.s0 - 12) continue;
        if (Math.abs(l.offset) < l.halfWidth - 0.5 && h > 0.2 && h < 4.5) inside.push(Math.round(l.s));
      }
    }
    expect(bad).toBe(0);
    expect([...new Set(inside)]).toEqual([]);
  });
});
