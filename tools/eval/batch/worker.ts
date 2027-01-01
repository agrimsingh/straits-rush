/** Child process: runs one race per message. */
import type { Job, JobSpec } from './model';
import { createRunner, prepareWorld } from './runner';

export default async function worker([specJson]: string[]) {
  if (!process.send) throw new Error('worker.ts must be started by the batch command');
  await prepareWorld();
  const run = createRunner(JSON.parse(specJson) as JobSpec);
  await new Promise<void>((done) => {
    process.on('disconnect', () => process.exit(0));
    process.on('message', (job: Job | 'stop') => {
      if (job === 'stop') done();
      else process.send!(run(job));
    });
    process.send!('ready');
  });
}
