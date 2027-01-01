#!/usr/bin/env node
// Landmark preview and capture. See ../README.md.
import fs from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');
const [cmd, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) args[rest[i].slice(2)] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;

const HELP = `Usage: node src/world/landmarks/_kit/preview/shoot.mjs <cmd> --id <id[,id]> [options]
  stats                      print triangles, draw calls, build ms and problems per LOD
  views --views v.json --out dir   render each view to dir/<name>.jpg and write dir/views.out.json
  auto --out dir [--from 220]      standard turnaround set (day x4, aerial, night, lod1, lod2, debug)
  video --file a.mp4 [--from 200 --arc 90 --elev 15 --seconds 8 --tod night]
  serve [--port 5199]        interactive preview
Common: --geo <processed geo dir>  --refs <refs dir>  --assets <dir containing <id>/*.glb>  --tier <low|medium|high|ultra>
A view may give just {"name":"a","refId":"<id>"} to take its camera from the reference index.`;
if (!cmd || args.help) { console.log(HELP); process.exit(0); }

// --geo / --refs default from <repo>/.cache/lm-preview.json or env.
let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache/lm-preview.json'), 'utf8')); } catch {}
const geoDir = args.geo || process.env.LM_GEO || cfg.geo;
function readGeo(n) { try { return JSON.parse(fs.readFileSync(path.join(geoDir, n + '.json'), 'utf8')).items; } catch { return []; } }
let geoCache;
function context(x, z, r) {
  geoCache ??= { land: readGeo('land'), green: readGeo('green'), b: readGeo('buildings') };
  const near = (f, R) => { let a = 1e9, c = -1e9, d = 1e9, e = -1e9; for (const [px, pz] of f) { a = Math.min(a, px); c = Math.max(c, px); d = Math.min(d, pz); e = Math.max(e, pz); } return c > x - R && a < x + R && e > z - R && d < z + R; };
  const buildings = [];
  for (const b of geoCache.b) {
    if (Math.hypot(b.centroid[0] - x, b.centroid[1] - z) > r + 900) continue;
    for (const p of b.parts) buildings.push({ id: b.id, f: p.footprint, y0: p.minHeight || 0, y1: p.height });
  }
  return {
    land: geoCache.land.filter((l) => near(l.footprint, 4000)).map((l) => ({ f: l.footprint, h: l.holes || [] })),
    green: geoCache.green.filter((l) => !['pitch', 'playground', 'beach'].includes(l.kind) && near(l.footprint, r + 400)).slice(0, 60).map((l) => ({ f: l.footprint, h: l.holes || [] })),
    buildings,
  };
}
const MIME = { '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.ktx2': 'image/ktx2' };
const plugin = {
  name: 'landmark-preview',
  configureServer(s) {
    s.middlewares.use((req, res, next) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/__ctx') {
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify(context(+u.searchParams.get('x'), +u.searchParams.get('z'), +u.searchParams.get('r'))));
      }
      if (args.assets && u.pathname.startsWith('/__cursor/assets/landmarks/')) {
        const f = path.join(args.assets, decodeURIComponent(u.pathname.slice('/__cursor/assets/landmarks/'.length)));
        if (fs.existsSync(f) && fs.statSync(f).isFile()) { res.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); return fs.createReadStream(f).pipe(res); }
        res.statusCode = 404; return res.end();
      }
      next();
    });
  },
};

const server = await createServer({
  root: ROOT, configFile: false, logLevel: 'error', plugins: [plugin], clearScreen: false,
  cacheDir: path.join(ROOT, '.cache/lm-vite'), optimizeDeps: { entries: ['src/world/landmarks/_kit/preview/index.html', 'src/world/landmarks/*/build.ts'] },
  server: { port: +(args.port || 5199), host: '127.0.0.1', hmr: cmd === 'serve', fs: { strict: true } },
});
await server.listen();
const port = server.httpServer.address().port;
const url = `http://127.0.0.1:${port}/src/world/landmarks/_kit/preview/index.html?` + new URLSearchParams({ ...(args.id ? { id: args.id } : {}), ...(geoDir ? { ctx: '1' } : {}), ...(cmd === 'serve' ? {} : { capture: '1' }), ...(args.tier ? { lmtier: args.tier } : {}) }) + (args.query ? '&' + args.query : '');
if (cmd === 'serve') { console.log(url); await new Promise(() => {}); }

function refIndex() {
  const dir = args.refs || process.env.LM_REFS || cfg.refs; const m = new Map();
  if (!dir) return m;
  for (const f of fs.readdirSync(path.join(dir, 'index'))) if (f.endsWith('.jsonl'))
    for (const l of fs.readFileSync(path.join(dir, 'index', f), 'utf8').split('\n')) { let r; try { r = JSON.parse(l); } catch { continue; } m.set(r.id, { ...r, abs: path.join(dir, r.file) }); }
  return m;
}

let browser, code = 0;
try {
  const mac = process.platform === 'darwin';
  browser = await chromium.launch({ ...(mac ? { channel: 'chrome' } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), headless: true,
    args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /landmark/.test(m.text()))) { if (!/favicon|404/.test(m.text())) errors.push(m.text()); } });
  let fatal; const failed = new Promise((_, rej) => { fatal = rej; }); failed.catch(() => {});
  page.on('pageerror', (e) => { errors.push(String(e.stack || e)); fatal(new Error(e.stack || String(e))); });
  await page.goto(url, { timeout: 120000 });
  await Promise.race([failed, page.waitForFunction(() => window.ready, null, { timeout: 120000 })]).catch((e) => { throw new Error(errors.join('\n') || e.message); });
  const err = await page.evaluate(() => window.lmError);
  if (err) throw new Error(err);
  const gpu = await page.evaluate(() => window.lm.gpu);
  if (mac && /swiftshader|llvmpipe/i.test(gpu)) throw new Error('software renderer: ' + gpu);

  const out = path.resolve(args.out || 'out/landmarks');
  const shoot = async (views) => {
    fs.mkdirSync(out, { recursive: true });
    const done = [];
    for (const v of views) {
      const r = await page.evaluate((v) => window.lm.renderView(v), v);
      const file = path.join(out, v.name + (v.mode === 'mask' ? '.png' : '.jpg'));
      fs.writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64'));
      done.push({ ...v, lods: r.lods });
      console.log('wrote', file);
    }
    fs.writeFileSync(path.join(out, 'views.out.json'), JSON.stringify(done, null, 1));
  };
  if (cmd === 'stats' || args.stats) {
    const st = await page.evaluate(() => window.lm.stats());
    console.log(JSON.stringify(st, null, 1));
    if (args.out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'stats.json'), JSON.stringify(st, null, 1)); }
  }
  if (cmd === 'views') {
    const refs = refIndex();
    const views = JSON.parse(fs.readFileSync(args.views, 'utf8')).map((v) => {
      if (!v.refId) return v;
      const r = refs.get(v.refId);
      if (!r) throw new Error('unknown ref ' + v.refId + ' (pass --refs)');
      return { tod: r.timeOfDay || (r.kind === 'night' ? 'night' : 'day'), ...v, ref: r.abs,
        camera: { position: [r.x, r.eyeHeightM ?? 6, r.z], bearingDeg: r.bearingDeg, pitchDeg: r.pitchDeg ?? 0, fovDeg: r.fovDeg, width: r.width, height: r.height, ...(v.camera || {}) } };
    });
    await shoot(views);
  } else if (cmd === 'auto') {
    const from = +(args.from ?? 250);
    const [c, R] = await page.evaluate(() => [window.lm.center, window.lm.radius]);
    const g = await page.evaluate(() => window.lm.meta[0].origin[1]);
    const spec = [['front', from, {}], ['right', from + 90, {}], ['back', from + 180, {}], ['left', from + 270, {}],
      ['aerial', from + 30, { elevDeg: 35 }], ['night', from, {}, { tod: 'night' }], ['dusk', from + 45, { elevDeg: 10 }, { tod: 'dusk' }],
      ['lod1', from, {}, { lod: 1 }], ['lod2', from, {}, { lod: 2 }], ['debug', from + 30, { elevDeg: 40 }, { mode: 'debug', lod: 0 }],
      ['close', from + 20, { y: g + 2.5, dist: Math.max(R * 1.1, c[1] - g + 15), fovDeg: 75 }, { lod: 0 }]];
    const views = [];
    for (const [n, b, o, extra] of spec) {
      const opts = { y: g + 6, ...o }; if (o.elevDeg) delete opts.y;
      views.push({ ...(await page.evaluate(([n, b, o]) => window.lm.orbitView(n, b, o), [n, b % 360, opts])), tod: 'day', ...(n === 'front' || n === 'night' ? { lod: 0 } : {}), ...extra });
    }
    await shoot(views);
  } else if (cmd === 'video') {
    // Orbit clip: needs ffmpeg on PATH.
    const secs = +(args.seconds || 8), fps = 30, from = +(args.from ?? 200), arc = +(args.arc ?? 90);
    const o = { elevDeg: +(args.elev ?? 15), width: 1280, height: 720, ...(args.dist ? { dist: +args.dist } : {}) };
    const vs = await page.evaluate(([from, arc, n, o]) => Array.from({ length: n }, (_, i) => window.lm.orbitView('v', from + (arc * i) / n, o)), [from, arc, secs * fps, o]);
    const extra = { tod: args.tod || 'day', lod: +(args.lod ?? 0) };
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate((v) => window.lm.prepVideo(v), { ...vs[0], ...extra });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lmv-'));
    for (let i = 0; i < vs.length; i++) {
      const d = await page.evaluate((v) => { window.lm.frame(v); return document.querySelector('canvas').toDataURL('image/jpeg', 0.93); }, { ...vs[i], ...extra, t: 10 + i / fps });
      fs.writeFileSync(path.join(tmp, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(d.split(',')[1], 'base64'));
    }
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(tmp, '%04d.jpg'), '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', args.file || 'orbit.mp4'], { stdio: 'inherit' });
    fs.rmSync(tmp, { recursive: true });
  } else if (cmd !== 'stats') console.log(HELP);
  if (errors.length) { console.error('PAGE ERRORS:\n' + [...new Set(errors)].join('\n').slice(0, 6000)); code = 1; }
} catch (e) { console.error(e.message || e); code = 1; }
finally { await browser?.close(); await server.close(); }
process.exit(code);
