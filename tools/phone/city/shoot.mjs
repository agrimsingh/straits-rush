// Captures chase-height views along each track and reports draw cost.
// node tools/phone/city/shoot.mjs <dist> <outdir> [tracks,comma] [fractions,comma] [extraQuery]
// 'sweep' in place of fractions reports the heaviest view along each route.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [dist, out, tr = 'marina-night,river-run,skyline-glide,supertree-loop,chinatown-sprint', fr = '0.02,0.3,0.6', extra = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const root = path.resolve(dist);
const srv = http.createServer((q, s) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(root, p === '/' ? 'index.html' : p);
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': st.size });
    fs.createReadStream(f).pipe(s);
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'chrome', headless: !process.env.HEADED, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-blink-features=AutomationControlled'] });
const [w, h] = (process.env.VIEW || '1280,640').split(',').map(Number);
const page = await browser.newPage({ viewport: { width: w, height: h } });
const errs = [];
page.on('console', (m) => { if ((m.type() === 'error' || /phone-city|THREE/.test(m.text())) && errs.length < 20) errs.push(m.text().slice(0, 1500)); });
page.on('pageerror', (e) => errs.push(String(e)));
const tracks = tr.split(',');
await page.goto(`http://127.0.0.1:${srv.address().port}/?mobile=1&track=${tracks[0]}&autoplay=1&countdown=0&dynres=0&${extra}`);
await page.waitForFunction(() => window.__game?.isReady && window.__game.sim, null, { timeout: 120000 });
const report = {};
for (let i = 0; i < tracks.length; i++) {
  const id = tracks[i];
  if (i) await page.evaluate((t) => window.__game.start({ track: t, skipCountdown: true, options: { autoplay: true } }), id);
  await page.evaluate(() => { window.__game.setHud(false); window.__game.setManual(true); window.__game.step(0.5); });
  const rows = (report[id] = []);
  if (fr === 'sweep') {
    rows.push(await page.evaluate(async () => {
      const g = window.__game, t = g.app.session.track; let best = { tris: 0 }, draws = 0;
      for (let s = 0; s < t.length - 30; s += 40) {
        const b = t.sampleAt(s + 30), back = t.pointAt(s, 0);
        await g.setCamera([back.x, back.y + 3, back.z, b.center.x, b.center.y + 4, b.center.z], false, 62);
        g.step(0.02); g.render(1);
        const c = window.__phoneCity.stats(); draws = Math.max(draws, c.draws);
        if (c.tris > best.tris) best = { s, tris: c.tris, all: g.renderer.info.render.triangles };
      }
      return { ...best, draws };
    }));
  } else
  for (const f of fr.split(',')) {
    const st = await page.evaluate(async (f) => {
      const g = window.__game, t = g.app.session.track;
      // 'l0.3' / 'r0.3': street-level view angled toward the buildings on that side
      const air = f.startsWith('a'), side = f[0] === 'l' ? 1 : f[0] === 'r' ? -1 : 0, s = parseFloat(air || side ? f.slice(1) : f) * (f.includes('m') ? 1 : t.length);
      const a = t.sampleAt(s), b = t.sampleAt(Math.min(t.length, s + 30));
      const back = t.pointAt(Math.max(0, s - 7), 0);
      if (side) {
        const nx = a.tangent.z * side, nz = -a.tangent.x * side;
        await g.setCamera([a.center.x - nx * 4, a.center.y + 1.8, a.center.z - nz * 4, a.center.x + a.tangent.x * 22 + nx * 14, a.center.y + 8, a.center.z + a.tangent.z * 22 + nz * 14], false, 65);
      } else if (air) await g.setCamera([a.center.x - a.tangent.x * 80, a.center.y + 70, a.center.z - a.tangent.z * 80, b.center.x, b.center.y, b.center.z], false, 60);
      else await g.setCamera([back.x, back.y + 3, back.z, b.center.x, b.center.y + 4, b.center.z], false, 62);
      g.step(0.05); g.render(2);
      const c = window.__phoneCity?.stats();
      return c && { f, draws: c.draws, tris: c.tris, mem: { ...g.renderer.info.memory } };
    }, f);
    const url = await page.evaluate(() => window.__game.screenshot('image/jpeg'));
    fs.writeFileSync(`${out}/${id}-${f}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    rows.push(st);
  }
  await page.evaluate(() => { window.__game.clearCamera(); window.__game.setManual(false); });
}
console.log(JSON.stringify(report));
if (errs.length) console.log(errs.join('\n'));
await browser.close(); srv.close();
