// Runs a baker page in headless Chrome. The page calls window.save(name, base64) and window.log(...).
// node tools/phone/karts/run.mjs [page=bake] [--out=dir] [--q=extra] [--url=http://127.0.0.1:5199]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const page = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'bake';
const out = resolve(arg('out', page === 'bake' ? 'public/__cursor/assets/phone/karts' : 'out/karts'));
const port = 5700 + Math.floor(Math.random() * 200), url = arg('url', `http://127.0.0.1:${port}`);
const server = arg('url') ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
for (let i = 0; i < 200; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let code = 0;
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  let fail; const failed = new Promise((_, r) => { fail = r; });
  p.on('pageerror', (e) => { console.error(String(e)); code = 1; fail(e); });
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') { console.error(m.text().slice(0, 1500)); if (/\[vite\]|Internal Server Error|Shader Error/.test(m.text())) fail(new Error('vite error')); }
    else if (!m.text().startsWith('[vite]')) console.log(m.text());
  });
  await p.exposeFunction('save', (name, b64) => {
    const f = join(out, name); mkdirSync(dirname(f), { recursive: true });
    const b = Buffer.from(b64, 'base64'); writeFileSync(f, b);
    console.log(`wrote ${name} ${(b.length / 1024).toFixed(0)} KB`);
  });
  await p.goto(`${url}/tools/phone/karts/${page}.html?coat=0&vehmerge=0&${arg('q', '')}`);
  await Promise.race([failed, p.waitForFunction(() => window.done, null, { timeout: 900000, polling: 500 })]);
  const d = await p.evaluate(() => window.done);
  if (d !== 'ok') { console.error(d); code = 1; }
} catch (e) { console.error(String(e)); code = 1; } finally { await browser.close(); server?.kill(); }
process.exit(code);
