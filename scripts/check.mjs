// `npm run check`: typecheck and tests in parallel. Prints failing output only.
import { spawn } from 'node:child_process';

const run = (name, args) => new Promise((res) => {
  const t0 = Date.now(); let out = '';
  const c = spawn(process.execPath, args, { env: { ...process.env, FORCE_COLOR: '0' } });
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d));
  c.on('close', (code) => {
    const s = ((Date.now() - t0) / 1000).toFixed(0);
    if (code) console.error(out + `\n[check] ${name} FAILED (${s}s)`);
    else console.log(`[check] ${name} ok (${s}s) ${out.match(/Tests\s+[^\n]+/)?.[0] ?? ''}`);
    res(code ?? 1);
  });
});
const codes = await Promise.all([run('typecheck', ['--max-old-space-size=6144', 'node_modules/typescript/bin/tsc', '--noEmit']), run('tests', ['node_modules/vitest/vitest.mjs', 'run', '--reporter=dot', ...process.argv.slice(2)])]);
process.exit(codes.some(Boolean) ? 1 : 0);
