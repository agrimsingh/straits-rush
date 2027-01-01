// Bakes each landmark into a simplified mesh with day and night textures, inside the desktop renderer.
// node tools/phone/landmarks/bake.mjs --work <dir> [--only a,b] [--level near,mid,far] [--force] [--preview] [--inspect] [--set '{json}']
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { assetIndexPlugin } from '../../../scripts/assets/vite-plugin.mjs';
import { jobs } from './levels.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
const work = path.resolve(args.work ?? path.join(ROOT, '.cache/phone-landmarks'));
const out = path.join(work, args.dir ?? 'baked');
fs.mkdirSync(out, { recursive: true });
const survey = JSON.parse(fs.readFileSync(path.join(work, 'survey.json'), 'utf8'));

const save = {
  name: 'save',
  configureServer(s) {
    s.middlewares.use('/__save', (req, res) => {
      const f = path.join(out, path.basename(decodeURIComponent(req.url)));
      const w = fs.createWriteStream(f); req.pipe(w); w.on('finish', () => res.end('ok'));
    });
  },
};
const server = await createServer({
  root: ROOT, configFile: false, logLevel: 'error', plugins: [assetIndexPlugin(), save], clearScreen: false,
  cacheDir: path.join(ROOT, '.cache/phone-lm-vite'), worker: { format: 'es' },
  optimizeDeps: { include: ['three', 'meshoptimizer', 'meshoptimizer/simplifier'] },
  server: { port: 5233, host: '127.0.0.1', hmr: false, watch: null },
});
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
const mac = process.platform === 'darwin';
const browser = await chromium.launch({ ...(mac ? { channel: 'chrome' } : {}), headless: true,
  args: [...(mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog', '--mute-audio'] });

let page, used = 0;
async function fresh(id) {
  await page?.close();
  page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  used = 0;
  const seen = new Set();
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() !== 'error' || /404|favicon|[Ww]eb[Ss]ocket/.test(t) || seen.has(t.slice(0, 80))) return;
    seen.add(t.slice(0, 80)); console.log('  [page]', t.slice(0, 700));
  });
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 600)));
  await page.goto(`${base}?sandbox=landmark:${id}&lod=2&manual=1&hud=0&quality=medium&time=11.5&weather=clear&ground=0&water=0${args.query ? '&' + args.query : ''}`, { timeout: 240000 });
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
  await page.evaluate(() => import('/tools/phone/landmarks/page.js'));
}
const timeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);

try {
  const only = args.only ? String(args.only).split(',') : null;
  if (args.inspect) {
    for (const l of survey.landmarks) {
      if (only && !only.includes(l.id)) continue;
      if (!page || used > 8) await fresh(l.id);
      used++;
      try { console.log('##', l.id, JSON.stringify(await timeout(page.evaluate((id) => window.pb.inspect(id), l.id), 180000), null, 1)); }
      catch (e) { console.log('##', l.id, 'FAILED', e.message); await page.close(); page = null; }
    }
  } else {
    const levels = String(args.level ?? 'near,mid,far').split(',');
    const set = args.set ? JSON.parse(args.set) : {};
    let last = null;
    for (const j of jobs(survey)) {
      if (only && !only.includes(j.id)) continue;
      if (!levels.includes(j.level)) continue;
      if (!args.force && fs.existsSync(path.join(out, j.cfg.name + '.json'))) continue;
      if (j.id !== last) { if (!page || used >= +(args.per ?? 6)) await fresh(j.id); used++; last = j.id; }
      try {
        const r = await timeout(page.evaluate(([id, cfg]) => window.pb.bake(id, cfg), [j.id, { ...j.cfg, ...set, preview: !!args.preview }]), 600000);
        console.log(j.cfg.name, JSON.stringify(r));
      } catch (e) { console.log(j.cfg.name, 'FAILED', String(e.message).slice(0, 1200)); await page.close(); page = null; last = null; }
    }
  }
} finally { await browser.close(); await server.close(); }
process.exit(0);
