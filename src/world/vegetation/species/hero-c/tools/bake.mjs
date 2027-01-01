// Renders shoot G-buffers in headless Chrome. Usage: node bake.mjs (expects .cache/hero/sheet.*)
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../../../..');
const name = process.argv[2] ?? 'leaves';
const out = resolve(root, name === 'leaves' ? '.cache/hero/gbuf' : `.cache/hero/gbuf-${name}`);
mkdirSync(out, { recursive: true });
const server = await createServer({
  root, configFile: false, optimizeDeps: { noDiscovery: true }, logLevel: 'error', server: { port: 5331, host: '127.0.0.1' },
  plugins: [{ name: 'sink', configureServer(s) {
    s.middlewares.use('/__bake', (req, res) => {
      const parts = [];
      req.on('data', (d) => parts.push(d));
      req.on('end', () => { writeFileSync(`${out}/${req.url.slice(1).replace(/[^\w.-]/g, '')}`, Buffer.concat(parts)); res.end('ok'); });
    });
  } }],
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.text()); });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  const url = server.resolvedUrls.local[0] + 'src/world/vegetation/species/hero-c/tools/baker/index.html?' + name;
  await page.goto(url);
  await page.waitForFunction('window.ready');
  const meta = await page.evaluate('window.runBake()');
  writeFileSync(`${out}/${name}.json`, JSON.stringify(meta));
  console.log(meta.cells.map((c) => `${c.name}:${c.leaves}`).join(' '));
} finally { await browser.close(); await server.close(); }
