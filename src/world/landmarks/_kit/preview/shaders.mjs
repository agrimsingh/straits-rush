#!/usr/bin/env node
// Compile every landmark shader in the real game. Exits 1 on any failure.
// Race mode is used because free camera mode can lose the GPU context.
// node src/world/landmarks/_kit/preview/shaders.mjs [--id a,b] [--quality medium] [--query a=b]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, serveDev } from '../../../../../scripts/qa/lib/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
process.chdir(ROOT);
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const server = await serveDev(ROOT);
const browser = await launchBrowser(ROOT);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('console', (m) => { const t = m.text(); if ((args.verbose && t.startsWith('[lmcheck]')) || /context lost|CONTEXT_LOST/i.test(t)) console.log(t.slice(0, 200)); });
  page.on('pageerror', (e) => console.error(String(e)));
  await page.goto(`${server.url}/?track=marina-night&mode=race&karts=1&view=merlion&manual=1&hud=0&shadercheck=1&lmpack=0&quality=${args.quality || 'medium'}${args.query ? '&' + args.query : ''}`, { timeout: 120000 });
  await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
  await page.evaluate(() => window.__game.ready);
  const t = Date.now();
  const r = await page.evaluate((ids) => window.__game.services.get('landmarks').checkShaders(ids), args.id ? args.id.split(',') : undefined);
  for (const [n, ms] of r.slow) console.log(`slow ${ms} ms: ${n}`);
  for (const f of r.failures) console.error(`FAIL ${f}`);
  console.log(`${r.programs} landmark programs from ${r.landmarks} landmarks in ${Math.round((Date.now() - t) / 1000)} s, ${r.failures.length} failed`);
  if (r.failures.length || !r.programs) code = 1;
} catch (e) { console.error(e); code = 1; }
finally { await browser.close(); server.close(); }
process.exit(code);
