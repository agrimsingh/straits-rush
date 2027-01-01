import { expect, it } from 'vitest';
import { FRAG_MAIN, FRAG_PARS } from './glsl';
import { BODY_GROUPS, BODY_KINDS, createBodyMaterial } from './material';
import { flagBits, unify } from './unify';

it('folds known flags and branches on the rest', () => {
  const src = '#ifdef FL_FAR\na;\n#elif defined(FL_NEAR)\nb;\n#else\nc;\n#endif';
  expect(unify(src, { FL_FAR: false, FL_NEAR: true }, false)).toBe('b;');
  expect(unify(src, { FL_FAR: false }, false)).toBe(`if (((uFlKind & ${flagBits(['FL_NEAR'])}) != 0)) {\nb;\n} else {\nc;\n}`);
  expect(unify('/* a\n{ */\n#ifndef FL_FAR\nuniform float u;\n#endif', {}, true).trim()).toBe('uniform float u;');
});

it('leaves no body switches in the shader', () => {
  for (const fixed of [{}, { FL_NEAR: false }, { FL_CAR: true, FL_NEAR: true, FL_BUS: false, FL_FAR: false }] as Record<string, boolean>[]) {
    const out = unify(FRAG_PARS, fixed, true) + unify(FRAG_MAIN, fixed, false);
    expect(out).not.toMatch(/#.*FL_(CAR|NEAR|LET|BUS|FAR|DETAIL)/);
  }
});

it('gives grouped kinds one program key', () => {
  const keys = (g: string) => new Set((Object.keys(BODY_KINDS) as (keyof typeof BODY_KINDS)[]).map((k) => createBodyMaterial({}, k, BODY_GROUPS[g]).customProgramCacheKey())).size;
  expect(keys('split')).toBe(5);
  expect(keys('two')).toBe(2);
  expect(keys('one')).toBe(1);
});
