import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { clearBuild, dropLinks } from '../../scripts/qa/lib/build.mjs';

const script = resolve('scripts/qa/lib/build.mjs');
const vite = resolve('node_modules/vite/bin/vite.js');
let dir: string, root: string, src: string, dist: string, linked: string;

const run = (...args: string[]) => {
  const env = { ...process.env };
  delete env.NODE_ENV; delete env.VITEST;
  return spawnSync(process.execPath, args, { cwd: root, env, encoding: 'utf8' });
};
const linkedBuild = () => run(script, root);
const intact = () => expect(readFileSync(join(src, 'team', 'a.bin'), 'utf8')).toBe('asset');

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'qa-build-')));
  root = join(dir, 'repo'); src = join(root, 'public', '__cursor', 'assets');
  dist = join(root, 'dist'); linked = join(dist, '__cursor', 'assets');
  mkdirSync(join(src, 'team'), { recursive: true });
  writeFileSync(join(src, 'team', 'a.bin'), 'asset');
  writeFileSync(join(root, 'public', 'robots.txt'), 'hi');
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  writeFileSync(join(root, 'index.html'), '<script type="module" src="/main.js"></script>');
  writeFileSync(join(root, 'main.js'), 'console.log(import.meta.env.MODE);');
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction');
});
afterEach(() => { clearBuild(join(root, 'node_modules')); rmSync(dir, { recursive: true, force: true }); });

it('links the assets and leaves the source alone on rebuilds and cleanup', () => {
  expect(linkedBuild().status).toBe(0);
  expect(lstatSync(linked).isSymbolicLink()).toBe(true);
  expect(lstatSync(join(dist, '__cursor')).isDirectory()).toBe(true);
  expect(readFileSync(join(linked, 'team', 'a.bin'), 'utf8')).toBe('asset');
  expect(lstatSync(join(dist, 'robots.txt')).isFile()).toBe(true);

  expect(linkedBuild().status).toBe(0);
  expect(lstatSync(linked).isSymbolicLink()).toBe(true);
  intact();

  // A plain build afterwards replaces the link with a copy.
  expect(run(vite, 'build', '--logLevel', 'error').status).toBe(0);
  expect(lstatSync(linked).isDirectory()).toBe(true);
  intact();

  expect(linkedBuild().status).toBe(0);
  expect(lstatSync(linked).isSymbolicLink()).toBe(true);
  clearBuild(dist);
  expect(existsSync(dist)).toBe(false);
  intact();
});

it('survives recursive removal of dist and a dangling link', () => {
  const elsewhere = join(dir, 'elsewhere');
  mkdirSync(join(elsewhere, 'team'), { recursive: true });
  writeFileSync(join(elsewhere, 'team', 'a.bin'), 'asset');
  rmSync(src, { recursive: true });
  symlinkSync(elsewhere, src, 'junction');
  expect(linkedBuild().status).toBe(0);
  rmSync(dist, { recursive: true, force: true });
  intact();

  expect(linkedBuild().status).toBe(0);
  clearBuild(src);
  expect(existsSync(join(elsewhere, 'team', 'a.bin'))).toBe(true);
  dropLinks(dist);
  expect(lstatSync(linked, { throwIfNoEntry: false })).toBeUndefined();
  expect(linkedBuild().status).toBe(0);
  expect(existsSync(linked)).toBe(false);
});

it('reports build errors the way vite build does', () => {
  writeFileSync(join(root, 'main.js'), 'import "./missing.js";');
  const r = linkedBuild();
  expect(r.status).toBe(1);
  expect(r.stderr).toContain('error during build:');
  expect(r.stderr).toContain('missing.js');
});
