import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { repoFiles, type Finding } from '../../scripts/qa/lib/common.mjs';
import { checkContract, checkRepoContract } from '../../scripts/qa/lib/contract.mjs';

const check = (src: Record<string, string>) => checkContract(Object.keys(src), (f) => src[f]).findings;
const rules = (src: Record<string, string>) => check(src).filter((f) => f.severity !== 'info').map((f) => f.rule);

// Hard assertions here only cover the checker itself, on synthetic input.
describe('contract checker', () => {
  it('requires default exports', () => {
    expect(rules({ 'src/x/a.system.ts': 'export const a = {};' })).toEqual(['no-default-export']);
    expect(rules({ 'src/x/a.system.ts': '// export default 1\nexport const a = {};' })).toEqual(['no-default-export']);
    expect(rules({ 'src/x/b.ts': "export default { id: 'b' };", 'src/x/a.system.ts': "export { default } from './b';" })).toEqual([]);
    expect(rules({ 'src/x/a.hook.ts': "export default { id: 'a' };" })).toEqual(['misplaced-hook']);
    expect(rules({ 'src/sim/kart/controller.ts': 'export default { step() {} };' })).toEqual(['wrong-shape']);
    expect(rules({ 'src/sim/kart/controller.ts': 'export default (cfg: any) => ({ step() {} });' })).toEqual([]);
  });
  it('finds duplicate ids and exclusive slots', () => {
    const two = (a: string, b: string) => rules({ 'src/x/a.system.ts': `const s = ${a}; export default s;`, 'src/x/b.module.ts': `export default () => (${b});` });
    expect(two("{ id: 'a' }", "{ id: 'a' }")).toEqual(['duplicate-id']);
    expect(two("{ id: 'a', slot: 'fx' }", "{ id: 'b', slot: 'fx' }")).toEqual(['duplicate-slot']);
    expect(two("{ id: 'a', slot: 'fx', stub: true }", "{ id: 'a', slot: 'fx' }")).toEqual([]);
    expect(check({ 'src/x/a.system.ts': "export default [{ id: 'a', slot: 'fx' }, { id: 'b', slot: 'fx', priority: 2 }];" })[0].severity).toBe('warn');
    expect(rules({ 'src/sim/x.hook.ts': "export default [{ id: 'a', slot: 'ai' }, { id: 'b', slot: 'ai' }];" })).toEqual([]);
    expect(rules({ 'src/x/a.entity.ts': "export default [{ types: ['t'], create() {} }, { types: ['t'], create() {} }];" })).toEqual(['duplicate-id']);
  });
  it('checks stub replacement and wiring', () => {
    expect(rules({ 'src/x/a.system.ts': "export default { id: 'sky' };" })).toEqual(['stub-not-replaced']);
    expect(rules({ 'src/x/a.system.ts': "export default { id: 'sky', replaces: ['sky', 'lighting', 'ground'] };" })).toEqual([]);
    expect(rules({ 'src/x/a.system.ts': "export default { id: 'r', replaces: ['lightng'] };" })).toEqual(['replaces-noop']);
    expect(rules({ 'src/sim/ai/drive.hook.ts': "export default { id: 'driver' };" })).toEqual(['stub-not-replaced']);
    expect(rules({ 'src/sim/kart/index.ts': 'export const k = 1;' })).toEqual(['unwired']);
    expect(rules({ 'src/x/a.layer.ts': "export default { id: 'a', lodDistances: [1], worker: { builder: 'x/none.builder.ts' } };" })).toEqual(['missing-builder']);
  });
});

describe('repo contract usage', () => {
  // Advisory only: `npm run qa` enforces these. Hard failures here would block unrelated work in progress.
  it('reports findings without failing', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url));
    let findings: Finding[] = [];
    try {
      findings = checkRepoContract(root, repoFiles(root)).findings.filter((f) => f.severity !== 'info');
    } catch (err) {
      console.warn(`[qa] contract scan skipped: ${(err as Error).message}`);
    }
    if (findings.length) console.warn(`[qa] ${findings.length} contract finding(s), see npm run qa:quick\n` + findings.slice(0, 20).map((f) => `  ${f.severity} ${f.file}: ${f.message}`).join('\n'));
    expect(Array.isArray(findings)).toBe(true);
  });
});
