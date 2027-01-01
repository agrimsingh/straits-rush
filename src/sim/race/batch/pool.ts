// Small process pool for headless experiments. The same entry runs as parent and as child.
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTrackRuntime, tracks } from '../../registry';
import type { TrackRuntime } from '../../trackTypes';
import { loadWorld, world } from '../../world';

/** Real raceable tracks, falling back to test tracks. */
export function realTracks(): string[] {
  const all = [...tracks.values()].filter((t) => t.layout !== 'open' && !t.params?.hidden);
  const real = all.filter((t) => !t.stub);
  return (real.length ? real : all).map((t) => t.id);
}

const cache = new Map<string, TrackRuntime>();
export async function runtimeFor(id: string): Promise<TrackRuntime> {
  let t = cache.get(id);
  if (!t) {
    const def = tracks.get(id);
    if (!def) throw new Error(`Unknown track "${id}"`);
    if (def.inCity) await loadWorld();
    cache.set(id, (t = createTrackRuntime(def, def.inCity ? [...world.colliders] : [])));
  }
  return t;
}

/** Run `n` jobs across child processes of `self`. Returns null inside a child. */
export async function pool<T>(self: string, argv: string[], o: Record<string, string>, n: number, job: (i: number) => Promise<T> | T): Promise<T[] | null> {
  if (o.child) {
    for (let i = 0; i < n; i++) {
      try { closeSync(openSync(join(o.child, `${i}.lock`), 'wx')); } catch { continue; }
      writeFileSync(join(o.child, `${i}.json`), JSON.stringify(await job(i)));
    }
    return null;
  }
  const workers = Math.max(1, Math.min(n, Number(o.workers ?? availableParallelism())));
  if (workers === 1) { const out: T[] = []; for (let i = 0; i < n; i++) out.push(await job(i)); return out; }
  const tmp = mkdtempSync(join(tmpdir(), 'race-pool-'));
  const kids = Array.from({ length: workers }, () => spawn(process.execPath, ['scripts/headless.mjs', self, ...argv, '--child', tmp], { stdio: ['ignore', 'ignore', 'inherit'] }));
  const timer = setInterval(() => console.error(`${readdirSync(tmp).filter((f) => f.endsWith('.json')).length}/${n}`), 15000);
  try {
    await Promise.all(kids.map((c) => new Promise<void>((ok, no) => { c.on('error', no); c.on('exit', (code) => (code ? no(new Error(`Worker exited with ${code}`)) : ok())); })));
    return Array.from({ length: n }, (_, i) => { const f = join(tmp, `${i}.json`); if (!existsSync(f)) throw new Error(`Job ${i} missing`); return JSON.parse(readFileSync(f, 'utf8')) as T; });
  } finally { clearInterval(timer); kids.forEach((c) => c.kill()); rmSync(tmp, { recursive: true, force: true }); }
}
