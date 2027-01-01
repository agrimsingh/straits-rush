// Renders in-game course previews for the menus.
//   node src/ui/menus/dev/capture.mjs                      every raceable track
//   node src/ui/menus/dev/capture.mjs river-run,marina-night
// Options:
//   --out=DIR          default public/__cursor/assets/ui/courses
//   --stale            only tracks that are missing or whose version changed
//   --shot=ID          use this viewpoint id (or --shot=track:ID,...)
//   --auto             ignore authored viewpoints
//   --tries=3          viewpoints compared per track
//   --keep=DIR         also save every compared viewpoint as JPEG
//   --guide=FILE       tracks-centrelines.json (found in the studio store by default)
//   --quality=high --empty (no karts) --query=a=b --url=http://127.0.0.1:5173
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const argv = process.argv.slice(2);
const arg = (k, d) => argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const has = (k) => argv.includes(`--${k}`);
if (has('help')) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n')); process.exit(0); }

const HERO = [1920, 1080], THUMB = [480, 270];
// About 3 MB for five tracks.
const HERO_BYTES = 520_000, THUMB_BYTES = 40_000;
const out = resolve(arg('out', join(root, 'public/__cursor/assets/ui/courses')));
const keep = arg('keep');
const ids = argv.filter((a) => !a.startsWith('--')).concat(arg('tracks', '')).join(',').split(',').map((s) => s.trim()).filter(Boolean);
const shots = Object.fromEntries(arg('shot', '').split(',').filter(Boolean).map((s) => (s.includes(':') ? s.split(':') : ['*', s])));

function findGuide() {
  return arg('guide') || null;
}
const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const guidePath = findGuide(), guide = guidePath ? readJson(guidePath) : null;
const guideFor = (id) => (Array.isArray(guide?.tracks) ? guide.tracks.find((t) => t.id === id) : guide?.tracks?.[id]) ?? null;

mkdirSync(out, { recursive: true });
if (keep) mkdirSync(keep, { recursive: true });
const manifestPath = join(out, 'manifest.json');
const manifest = readJson(manifestPath) ?? {};
manifest.schema = 1; manifest.courses ??= {};
const save = () => { manifest.updated = new Date().toISOString(); writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n'); };

let url = arg('url'), server;
if (!url) {
  // No hot reload, so edits made while capturing cannot reset the page.
  server = await createServer({ root, logLevel: 'error', cacheDir: join(root, 'node_modules/.vite-courses'), server: { port: 5600 + Math.floor(Math.random() * 300), hmr: false, watch: null } });
  await server.listen();
  url = `http://127.0.0.1:${server.httpServer.address().port}`;
}
const mac = process.platform === 'darwin';
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: [...(mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--mute-audio'] });

const common = `hud=0&manual=1&mute=1&seed=3&countdown=0&autoplay=1&karts=6&quality=${arg('quality', 'high')}${arg('query') ? '&' + arg('query') : ''}`;
async function open(q) {
  const page = await browser.newPage({ viewport: { width: HERO[0], height: HERO[1] } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', (e) => console.warn('  page error:', String(e).slice(0, 200)));
  await page.goto(`${url}/?${q}&${common}`);
  await page.waitForFunction(() => window.ready, null, { timeout: 240000 });
  await page.evaluate(async () => { window.__courses = await import('/src/ui/menus/dev/page.ts'); });
  return page;
}
const call = (page, fn, ...a) => page.evaluate(([fn, a]) => window.__courses[fn](...a), [fn, a]);
const bytes = (b64) => Buffer.from(b64, 'base64');
const r1 = (v) => [v.x, v.y, v.z].map((n) => Math.round(n * 10) / 10);

let failed = 0, first = null;
try {
  let todo = ids;
  if (!todo.length || has('stale')) {
    first = await open(ids[0] ? `track=${encodeURIComponent(ids[0])}` : 'mode=race');
    const list = await call(first, 'raceable');
    todo = list.filter((t) => (!ids.length || ids.includes(t.id)) && (!has('stale') || manifest.courses[t.id]?.version !== t.version)).map((t) => t.id);
    if (!todo.length) console.log('Every course preview is current.');
  }
  for (const id of todo) {
    const t0 = Date.now();
    let page;
    try {
      if (first && (await first.evaluate(() => window.__game.ctx.race?.track.def.id)) === id) { page = first; first = null; }
      else { await first?.close(); first = null; page = await open(`track=${encodeURIComponent(id)}`); }
      if (!(await call(page, 'known', id))) throw new Error('no such track');
      const p = await call(page, 'plan', { guide: guideFor(id), pick: shots[id] ?? shots['*'], auto: has('auto'), tries: Number(arg('tries', '3')) });
      if (p.id !== id || !p.views.length) throw new Error('the track did not load');
      const opts = { warmup: 18, pack: !has('empty') };
      let best = null, top = -Infinity;
      for (const v of p.views) {
        const score = v.prior + (await call(page, 'shoot', v, opts));
        console.log(`  ${id} ${v.source}:${v.id} score ${score.toFixed(2)}`);
        if (keep) writeFileSync(join(keep, `${id}--${v.id}.jpg`), bytes(await call(page, 'encode', 960, 540, 1e7, 'image/jpeg')));
        if (score > top) { top = score; best = v; }
      }
      if (best !== p.views[p.views.length - 1]) await call(page, 'shoot', best, opts);
      const hero = bytes(await call(page, 'encode', ...HERO, HERO_BYTES)), thumb = bytes(await call(page, 'encode', ...THUMB, THUMB_BYTES));
      const hash = createHash('sha1').update(hero).digest('hex').slice(0, 8), stem = `${id.replace(/[^\w.-]/g, '_')}.${hash}`;
      const prev = manifest.courses[id];
      writeFileSync(join(out, `${stem}.webp`), hero); writeFileSync(join(out, `${stem}.thumb.webp`), thumb);
      manifest.courses[id] = { id, version: p.version, hero: `${stem}.webp`, thumb: `${stem}.thumb.webp`, width: HERO[0], height: HERO[1], bytes: hero.length + thumb.length, timeOfDay: p.timeOfDay, weather: p.weather,
        view: { id: best.id, label: best.label, source: best.source, pos: r1(best.pos), target: r1(best.target), fov: Math.round(best.fov) }, captured: new Date().toISOString() };
      save();
      for (const f of [prev?.hero, prev?.thumb]) if (f && !f.startsWith(stem)) rmSync(join(out, f), { force: true });
      console.log(`${id} (${p.version}): ${best.id}, ${Math.round((hero.length + thumb.length) / 1024)} KB, ${Math.round((Date.now() - t0) / 1000)} s`);
    } catch (e) { failed++; console.error(`${id}: ${e.message ?? e}`); }
    await page?.close();
  }
} finally { await browser.close(); await server?.close(); }
process.exit(failed ? 1 : 0);
