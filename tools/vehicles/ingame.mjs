// In-game capture harness.
// node tools/vehicles/ingame.mjs --url=http://127.0.0.1:5173 --query='autoplay=1' --steps='[["a", "advance:3"], ["b", "js:<expr>"]]' --out=out/g
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const steps = JSON.parse(arg('file') ? readFileSync(arg('file'), 'utf8') : arg('steps', '[["a","advance:3"]]'));
const out = arg('out', 'out/g'); mkdirSync(out, { recursive: true });
const [width, height] = arg('size', '1280x720').split('x').map(Number);
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let code = 0;
try {
  const p = await b.newPage({ viewport: { width, height } });
  p.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 1500)); else if (m.type() === 'log') console.log(m.text().slice(0, 1500)); });
  await p.goto(`${arg('url', 'http://127.0.0.1:5173')}/?manual=1&hud=0&${arg('query', 'autoplay=1')}`);
  await p.waitForFunction(() => window.__game, null, { timeout: 60000 });
  await p.evaluate(() => window.__game.ready);
  for (const [name, cmd] of steps) {
    const r = await p.evaluate(async (cmd) => {
      const g = window.__game;
      let res;
      if (cmd.startsWith('advance:')) { const n = Math.round(Number(cmd.slice(8)) * 30); for (let i = 0; i < n; i++) g.advance(1 / 30); }
      else res = await (0, eval)(`(async (g) => { ${cmd} })`)(g);
      g.render();
      return res === undefined ? '' : JSON.stringify(res);
    }, cmd);
    if (!name.startsWith('_')) await p.screenshot({ path: join(out, name + '.jpg'), quality: 85 });
    console.log(name, r);
  }
  const errs = await p.evaluate(() => window.__game.getState().errors);
  if (errs.length) { console.error(JSON.stringify(errs)); code = 1; }
} finally { await b.close(); }
process.exit(code);
