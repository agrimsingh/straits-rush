import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ShaderChunk, ShaderLib } from 'three';
import { lintGlsl, lintSource } from '../../scripts/qa/lib/glsl.mjs';
import { SR_GLSL, fogGlsl, installSharedShaders } from '../../src/render/lighting/shared/shader';

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') && !e.name.endsWith('.test.ts') ? [join(d, e.name)] : []));

describe('glsl lint', () => {
  it('catches common patching damage', () => {
    expect(lintGlsl('float f() { return 1.0; #if defined(X)\nx *= 2.0;\n#endif\n}')[0]).toMatch(/directive/);
    expect(lintGlsl('#ifdef X\nfloat a;')[0]).toMatch(/unterminated/);
    expect(lintGlsl('void f() {\n}')).toEqual([]);
    expect(lintGlsl('void f() {')).toHaveLength(1);
    expect(lintGlsl('float a = undefined;')).toHaveLength(1);
    expect(lintGlsl('#ifdef X\nif (a) {\n#else\nif (b) {\n#endif\n}')).toEqual([]);
  });
  it('shared render shaders are well formed', () => {
    installSharedShaders();
    const all: Record<string, string> = { SR_GLSL, fogGlsl: fogGlsl(), ...ShaderChunk };
    for (const [k, l] of Object.entries(ShaderLib)) { all[`${k}.vert`] = l.vertexShader; all[`${k}.frag`] = l.fragmentShader; }
    const bad = Object.entries(all).flatMap(([k, s]) => lintGlsl(s).map((e) => `${k} ${e}`));
    expect(bad).toEqual([]);
  });
  it('no source has a mid-line preprocessor directive', () => {
    const bad = walk('src').flatMap((f) => { const s = readFileSync(f, 'utf8'); return s.includes('#') ? lintSource(s).map((e) => `${f}:${e}`) : []; });
    expect(bad).toEqual([]);
  });
});
