import { describe, expect, it } from 'vitest';
import { FIELD_BODY } from './glsl';
import { trimBody } from './trim';

describe('night field early exits', () => {
  it('finds its anchors and keeps braces balanced', () => {
    const s = trimBody(FIELD_BODY);
    expect(s).toContain('fBox');
    expect(s).toContain('if (fE.a > 0.0) {');
    const open = (t: string) => t.split('{').length - t.split('}').length;
    expect(open(s)).toBe(open(FIELD_BODY));
  });
});
