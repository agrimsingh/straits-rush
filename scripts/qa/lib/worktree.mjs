// Throwaway detached worktrees for testing refs without touching the caller's checkout.
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, mkdirSync, lstatSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dropLinks } from './build.mjs';
import { git, HOME_ROOT, run } from './common.mjs';

export const GIT_ID = ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'merge.conflictStyle=merge'];

export function addWorktree(repo, ref) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'qa-wt-')));
  const r = git(repo, [...GIT_ID, 'worktree', 'add', '--detach', '--quiet', dir, ref]);
  if (!r.ok) { rmSync(dir, { recursive: true, force: true }); throw new Error(`git worktree add ${ref}: ${r.err}`); }
  return {
    dir,
    remove() {
      try { dropLinks(join(dir, 'dist')); } catch {}
      for (const l of ['node_modules', 'public/__cursor/assets']) { const p = join(dir, l); try { if (lstatSync(p).isSymbolicLink()) unlinkSync(p); } catch {} }
      git(repo, ['worktree', 'remove', '--force', '--force', dir]);
      rmSync(dir, { recursive: true, force: true });
      git(repo, ['worktree', 'prune']);
    },
  };
}

/** Reuse installed dependencies when the lockfile matches; otherwise install fresh. */
export async function prepare(dir, from = HOME_ROOT, { linkAssets = false } = {}) {
  const lock = (d) => { try { return readFileSync(join(d, 'package-lock.json'), 'utf8'); } catch { return null; } };
  let how = 'reused';
  rmSync(join(dir, 'node_modules'), { recursive: true, force: true });
  if (existsSync(join(from, 'node_modules')) && lock(dir) && lock(dir) === lock(from)) {
    // APFS clone keeps vite's caches private; elsewhere fall back to a directory of links.
    let ok = false;
    if (process.platform === 'darwin') ok = (await run('cp', ['-cR', realpathSync(join(from, 'node_modules')), join(dir, 'node_modules')])).ok;
    if (!ok) {
      rmSync(join(dir, 'node_modules'), { recursive: true, force: true });
      const src = realpathSync(join(from, 'node_modules'));
      mkdirSync(join(dir, 'node_modules'));
      for (const e of readdirSync(src)) if (!/^\.(vite|cache)/.test(e)) symlinkSync(join(src, e), join(dir, 'node_modules', e));
    }
  } else {
    how = 'installed';
    const r = await run('npm', [lock(dir) ? 'ci' : 'install', '--no-audit', '--no-fund'], { cwd: dir, timeout: 600000 });
    if (!r.ok) throw new Error(`npm install failed: ${r.out.slice(-1500)}`);
  }
  const a = 'public/__cursor/assets';
  if (existsSync(join(from, a)) && !existsSync(join(dir, a))) {
    mkdirSync(join(dir, 'public/__cursor'), { recursive: true });
    if (linkAssets) symlinkSync(realpathSync(join(from, a)), join(dir, a));
    else {
      // Copy (clone where possible) so the build sees real files.
      const r = await run('cp', [process.platform === 'darwin' ? '-cR' : '-R', join(from, a), join(dir, a)]);
      if (!r.ok) cpSync(join(from, a), join(dir, a), { recursive: true, force: true });
    }
  }
  return how;
}
