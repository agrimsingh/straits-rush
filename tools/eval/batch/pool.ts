import { fork, type ChildProcess } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../lib/args';
import type { Job, JobResult, JobSpec } from './model';
import { crashResult } from './runner';

export function autoWorkers(jobs: number, cores = os.availableParallelism?.() ?? os.cpus().length, mem = os.totalmem()) {
  // Each worker holds its own copy of the sim and world data.
  const byMem = Math.max(1, Math.floor(mem / (1.2 * 2 ** 30)));
  return Math.max(1, Math.min(cores, byMem, jobs));
}

export interface PoolOptions { workers: number; wallTimeout: number; onResult: (r: JobResult) => void }

/** Distributes jobs over child processes. A worker that dies fails only its current race and is replaced. */
export function runPool(spec: JobSpec, jobs: Job[], o: PoolOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    let next = 0, active = 0, failed = false, bootFailures = 0;
    const kids = new Set<ChildProcess>();
    const abort = (err: Error) => {
      if (failed) return;
      failed = true;
      for (const c of kids) c.kill('SIGKILL');
      reject(err);
    };
    const onSig = () => { for (const c of kids) c.kill('SIGKILL'); process.exit(130); };
    process.once('SIGINT', onSig);
    process.once('SIGTERM', onSig);
    const finish = () => { process.off('SIGINT', onSig); process.off('SIGTERM', onSig); if (!failed) resolve(); };

    const spawn = () => {
      active++;
      const c = fork(path.join(ROOT, 'tools/eval/lib/node.mjs'), ['tools/eval/batch/worker.ts', JSON.stringify(spec)], {
        cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], serialization: 'advanced', execArgv: [],
      });
      kids.add(c);
      let stderr = '', job: Job | null = null, ready = false, stopping = false, hung = false, timer: NodeJS.Timeout | undefined, t0 = 0;
      c.stderr!.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
      const arm = (sec: number) => {
        clearTimeout(timer);
        if (sec > 0) timer = setTimeout(() => { hung = true; c.kill('SIGKILL'); }, sec * 1000);
      };
      const feed = () => {
        if (failed) return;
        if (next >= jobs.length) { stopping = true; c.send('stop'); arm(5); return; }
        job = jobs[next++]; t0 = performance.now();
        c.send(job); arm(o.wallTimeout);
      };
      const deliver = (r: JobResult) => { try { o.onResult(r); } catch (err) { abort(err as Error); } };
      arm(Math.max(120, o.wallTimeout));
      c.on('message', (m: JobResult | 'ready') => {
        clearTimeout(timer);
        if (m === 'ready') { ready = true; bootFailures = 0; } else { job = null; if (!failed) deliver(m); }
        feed();
      });
      c.on('error', (err) => abort(err));
      c.on('close', (code, signal) => {
        clearTimeout(timer);
        kids.delete(c); active--;
        if (failed) return;
        if (job) deliver(crashResult(job, hung ? `worker exceeded --wall-timeout ${o.wallTimeout}s` : `worker died (${signal ?? `exit ${code}`}) ${stderr.trim().slice(-500)}`.trim(), performance.now() - t0));
        else if (!ready && !stopping && ++bootFailures >= 2) return abort(new Error(`worker failed to start: ${stderr.trim() || `exit ${code}`}`));
        if (!failed && next < jobs.length) spawn();
        else if (active === 0) finish();
      });
    };
    if (!jobs.length) return finish();
    for (let i = 0; i < Math.min(o.workers, jobs.length); i++) spawn();
  });
}
