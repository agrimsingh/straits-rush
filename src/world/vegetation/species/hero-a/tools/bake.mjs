// Renders hero module G-buffers in headless Chrome. Usage: node bake.mjs <outdir> [atlas...]
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const [out = resolve(root, '.cache/hero/bake'), ...ids] = process.argv.slice(2);
let dir = out;
const server = await createServer({
  root, configFile: false, optimizeDeps: { noDiscovery: true }, logLevel: 'error', server: { port: 5313, host: '127.0.0.1' },
  plugins: [{ name: 'sink', configureServer(s) {
    s.middlewares.use('/__bake', (req, res) => {
      const parts = [];
      req.on('data', (d) => parts.push(d));
      req.on('end', () => { writeFileSync(`${dir}/${req.url.slice(1).replace(/[^\w.-]/g, '')}`, Buffer.concat(parts)); res.end('ok'); });
    });
  } }],
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.text()); });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(server.resolvedUrls.local[0] + 'src/world/vegetation/species/hero-a/tools/bake.html');
  await page.waitForFunction('window.ready');
  for (const id of ids.length ? ids : ['spreading', 'fine', 'tufts', 'grove']) {
    dir = `${out}/${id}`; mkdirSync(dir, { recursive: true });
    const meta = await page.evaluate((i) => window.runBake(i), id);
    writeFileSync(`${dir}/meta.json`, JSON.stringify(meta));
    console.log(id, meta.mods.map((m) => `${m.id}:${m.leaves}/${m.view.size.map((x) => x.toFixed(1)).join('x')}`).join(' '));
  }
} finally { await browser.close(); await server.close(); }
