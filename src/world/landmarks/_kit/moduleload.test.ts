import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { afterEach, expect, it, vi } from 'vitest';
import { assetIO } from '../../../core/assets-io';
import guoco from '../guoco-tower/meta';
import sail from '../the-sail/meta';
import { findUber, uberRecipe } from './material';
import { importLandmark, moduleLoad, moduleLoadsReady } from './moduleload';
import { loadDef } from './register';

const ROOT = 'src/world/landmarks';
const tick = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** Lines holding an await outside any function. */
function topLevelAwaits(file: string, src: string): string[] {
  if (!src.includes('await')) return [];
  const f = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true), out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isAwaitExpression(n) || (ts.isForOfStatement(n) && n.awaitModifier)) out.push(`${file}:${f.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
    ts.forEachChild(n, visit);
  };
  visit(f);
  return out;
}

function* sources(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* sources(p);
    else if (/\.(ts|js)$/.test(p) && !/\.(test|d)\.ts$/.test(p)) yield p;
  }
}

it('keeps top-level await out of landmark modules; use moduleLoad()', () => {
  expect(topLevelAwaits('x.ts', 'const a = await f(); for await (const b of c) {} async function g() { await h(); } const i = async () => await j();')).toHaveLength(2);
  expect([...sources(ROOT)].flatMap((f) => topLevelAwaits(f, readFileSync(f, 'utf8')))).toEqual([]);
});

it('waits for loads started by an imported module', async () => {
  let done = false;
  const m = await importLandmark('x', async () => { moduleLoad(tick().then(() => { done = true; })); return 7; });
  expect([m, done]).toEqual([7, true]);
});

it('does not fail a landmark over a rejected load', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  moduleLoad(Promise.reject(new Error('gone')));
  await moduleLoadsReady();
  expect(warn).toHaveBeenCalledOnce();
});

it('holds loadDef until pending loads settle', async () => {
  let release!: () => void, got = false;
  moduleLoad(new Promise<void>((r) => { release = r; }));
  const def = loadDef(guoco).then((d) => { got = true; return d; });
  await new Promise((r) => setTimeout(r, 50));
  expect(got).toBe(false);
  release();
  expect((await def).id).toBe('guoco-tower');
});

it('settles the atlas of The Sail before its material is made', async () => {
  // As in a build worker, where the loader only checks that the atlas exists.
  vi.stubGlobal('createImageBitmap', () => undefined);
  vi.stubGlobal('document', {});
  vi.spyOn(assetIO, 'tryRead').mockImplementation(async (p) => { await tick(); return p.includes('sail-mat') ? new ArrayBuffer(1) : null; });
  await loadDef(sail);
  const ext = uberRecipe(findUber('the-sail-night')!)![2]!;
  expect(Object.keys(ext.uniforms!)).toContain('uSmField');
  expect(ext.pars).toContain('uSmField');
});
