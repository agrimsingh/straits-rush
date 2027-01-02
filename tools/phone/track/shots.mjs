// Captures chase views along every track and records draw cost.
// node tools/phone/track/shots.mjs <distDir> <outDir> [track,track] [extraQuery]
// DESKTOP=1 captures the desktop game, WAIT and HOLD set settling times in ms.
// POINTS=n samples per lap, AT='s;route:s;s@back,up,side' exact views, SHEET=1 also writes a contact sheet per track.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const [dist = 'dist', out = 'out/shots', list = 'marina-night,river-run,skyline-glide,supertree-loop,chinatown-sprint', extra = ''] = process.argv.slice(2);
const D = path.resolve(dist);
fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(D, p === '/' ? 'index.html' : p);
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': st.size });
    fs.createReadStream(f).pipe(s);
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const ids = list.split(',');
const browser = await chromium.launch({ channel: 'chrome', headless: !process.env.HEADED, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-blink-features=AutomationControlled'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1.5 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || /phone track|THREE/.test(m.text())) errors.push(m.text().slice(0, 1500)); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${srv.address().port}/?${process.env.DESKTOP ? 'mobile=0' : 'mobile=1&shadercheck=1'}&track=${ids[0]}${extra ? '&' + extra : ''}`);
await page.waitForFunction(() => window.__game?.isReady && window.__game.app.session, null, { timeout: 180000 });
const report = {};
for (const [n, id] of ids.entries()) {
  if (n) await page.evaluate((track) => window.__game.start({ track, options: {} }), id);
  await page.waitForTimeout(+(process.env.WAIT || 1500));
  const info = await page.evaluate(() => {
    const g = window.__game, r = g.app.session, root = r.root.getObjectByName('phone-track');
    g.step(5);
    return { len: r.track.length, stats: root?.userData.stats, mem: { ...g.renderer.info.memory }, errors: g.app.errors.map((e) => JSON.stringify(e).slice(0, 300)) };
  });
  const N = +(process.env.POINTS || 8);
  // AT entries: s | route:s | s@back,up,side (free camera behind the point)
  const pts = process.env.AT ? process.env.AT.split(';') : [info.len > 0 && id === 'skyline-glide' ? 30 : -30, ...Array.from({ length: N }, (_, i) => Math.round(((i + 0.5) / N) * info.len))];
  const files = [], cost = [];
  for (const s of pts) {
    const c = await page.evaluate(async ({ s, exact, hold }) => {
      const g = window.__game, r = g.app.session, t = r.track;
      g.setHud(false);
      g.clearCamera();
      if (typeof s === 'string') {
        const [where, cam] = s.split('@'), [route, at] = where.includes(':') ? where.split(':') : [undefined, where];
        const q = t.sampleAt(+at, route);
        await g.teleport({ x: q.center.x, y: q.center.y, z: q.center.z, heading: q.heading });
        if (cam) {
          const [back, h, side] = cam.split(',').map(Number), fx = -Math.sin(q.heading), fz = -Math.cos(q.heading), c = q.center;
          await g.setCamera({ position: [c.x - fx * back + fz * side, c.y + h, c.z - fz * back - fx * side], target: [c.x + fx * 10, c.y, c.z + fz * 10] }, false);
        }
      } else if (s < 0 || exact) {
        const q = t.sampleAt(s < 0 ? t.length + s : s);
        await g.teleport({ x: q.center.x, y: q.center.y, z: q.center.z, heading: q.heading });
      } else await g.teleport(s);
      g.step(0.6);
      await new Promise((k) => setTimeout(k, hold));
      g.render(2);
      const root = r.root.getObjectByName('phone-track');
      const all = { ...g.renderer.info.render };
      let draws = 0, tris = 0;
      if (root) {
        root.visible = false; g.render(1); const off = { ...g.renderer.info.render }; root.visible = true; g.render(1);
        const on = g.renderer.info.render; draws = on.calls - off.calls; tris = on.triangles - off.triangles;
      }
      return { s: Math.round(r.sim.karts[r.focus].s), draws, tris, calls: all.calls };
    }, { s, exact: !!process.env.AT, hold: +(process.env.HOLD || 250) });
    const f = path.join(out, `${id}-${typeof s === 'string' ? s.replace(/[:@,]/g, '_') : String(Math.round(s)).padStart(4, '0')}.jpg`);
    await page.screenshot({ path: f, type: 'jpeg', quality: 85 });
    files.push(f); cost.push(c);
  }
  report[id] = { ...info, cost };
  console.log(id, JSON.stringify({ tris: info.stats?.tris, ms: info.stats?.ms, mem: info.mem, maxDraws: Math.max(...cost.map((c) => c.draws)), maxTris: Math.max(...cost.map((c) => c.tris)), at: cost.map((c) => c.s).join(' '), errors: info.errors }));
  if (process.env.SHEET) {
    const sheet = await browser.newPage({ viewport: { width: 1500, height: 400 } });
    const imgs = files.map((f, i) => `<div><img src="data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}"><b>${cost[i].s}</b></div>`).join('');
    await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(3,500px);background:#000}div{position:relative}img{width:500px;display:block}b{position:absolute;left:4px;top:2px;color:#fff;font:14px sans-serif;text-shadow:0 0 3px #000}</style>${imgs}`);
    await sheet.screenshot({ path: path.join(out, `sheet-${id}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
    await sheet.close();
  }
}
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
if (errors.length) console.log([...new Set(errors)].slice(0, 10).join('\n'));
await browser.close();
srv.close();
