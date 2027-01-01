import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import marina from '../../../../tracks/marina-night/track';
import supertree from '../../../../tracks/supertree-loop/track';
import { buildTrackside } from '../../build';
import type { Ctx } from '../../ctx';
import { paintNight } from './art';
import { bayPlan } from './bay';
import { VARIANTS, leap2Mode } from './flag';
import { Works } from './kit';
import { nightShader } from './shader';
import { skywayPlan } from './skyway';

function setup(def: typeof marina, garden: boolean) {
  const t = trackOf(def)!;
  let K!: Ctx;
  buildTrackside(t, { quality: 'medium', dress: (c) => { K = c; }, groundHeight: () => 4 });
  const plan = (garden ? skywayPlan : bayPlan)(t, K, { ground: () => 4, water: () => (garden ? null : 1), blocked: () => false, causeway: true })!;
  return { t, plan, art: paintNight(K.atlas, garden) };
}

describe('night launch and climb structures', () => {
  it('reads its switch', () => {
    expect(leap2Mode(new URLSearchParams('it.leap2=0'))).toBeNull();
    expect(leap2Mode(new URLSearchParams(''))).toBe(VARIANTS[0]);
  });
  it('adds its own light to the kit shader', () => {
    const out = nightShader('void main() {\nvec4 mac2f = vec4(0.5);\nif (emode > 0) {\n}\nvec3 Vv = normalize(vViewPosition);\n}', [1, 1, 1], 1);
    expect(out).toContain('lnOwn * uInv');
    expect(out).toContain('if (code > 255.5 && code < 319.5) {');
  });
  const bay = setup(marina, false), sky = setup(supertree, true);
  it.each(VARIANTS)('%s keeps the driving corridors clear', (v) => {
    for (const [S, path, s0, s1] of [[bay, 0, 1540, 1588], [sky, 1, 50, 220]] as const) {
      const w = new Works(v, S.art, false, S.plan.look(v));
      S.plan.build(w);
      let bad = 0, hint: number = s0;
      const inside = new Set<number>();
      for (const p of w.parts.values()) {
        const A = p.near.pos.a;
        for (let i = 0; i < p.near.count * 3; i += 3) {
          const x = A[i]!, y = A[i + 1]!, z = A[i + 2]!;
          if (!Number.isFinite(x + y + z)) { bad++; continue; }
          if (i % 9) continue;
          const l = S.t.locateOn(path, x, y, z, hint); hint = l.s;
          const h = y - l.y;
          if (l.s > s0 && l.s < s1 && Math.abs(l.offset) < l.halfWidth - 0.4 && h > 0.2 && h < 4.2) inside.add(Math.round(l.s));
        }
      }
      expect(bad).toBe(0);
      expect([...inside]).toEqual([]);
    }
  });
});
