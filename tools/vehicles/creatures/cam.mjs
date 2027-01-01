// Custom-camera captures of a racer in the garage.
//   node tools/vehicles/creatures/cam.mjs --query='racer=mika' --cam='az,el,dist,fov,x,y,z[;name]' --out=dir/prefix
// Several --cam may be given, separated by '|'. Named studio views work too.
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/cam'));
const cams = arg('cam', 'portrait').split('|');
const [W, H] = arg('size', '800x800').split('x').map(Number);
mkdirSync(dirname(out), { recursive: true });
let url = arg('url'), server;
if (!url) {
  spawnSync(process.execPath, ['scripts/sync-assets.mjs'], { stdio: 'inherit' });
  const port = 5700 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const mac = process.platform === 'darwin';
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text()); code = 1; } });
  await page.goto(`${url}/?standalone=garage&manual=1&${arg('query', '')}`);
  await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 180000 });
  if (!(await page.evaluate(() => !!window.ready))) throw new Error(await page.evaluate(() => document.getElementById('ui').textContent));
  console.log(await page.evaluate(() => { const r = window.garage.renderer, gl = r.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return (e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '') + ' ' + JSON.stringify(window.garage.stats()); }));
  const js = arg('eval');
  if (js) { const r = await page.evaluate(js); if (r !== undefined) console.log(JSON.stringify(r)); }
  for (const [i, c] of cams.entries()) {
    const [spec, name] = c.split(';');
    const d = await page.evaluate((spec) => {
      const g = window.garage;
      if (/^[a-z]/.test(spec)) g.setView(spec);
      else {
        let [az, el, dist, fov, x, y, z] = spec.split(',').map(Number);
        const o = g.vehicles[0]?.root.position;
        if (o) { x += o.x; y += o.y; z += o.z; }
        const a = az * Math.PI / 180, e = el * Math.PI / 180;
        g.camera.fov = fov; g.camera.updateProjectionMatrix();
        g.camera.position.set(x + Math.sin(a) * Math.cos(e) * dist, y + Math.sin(e) * dist, z - Math.cos(a) * Math.cos(e) * dist);
        g.camera.lookAt(x, y, z);
        g.render();
      }
      return g.renderer.domElement.toDataURL('image/jpeg', 0.93);
    }, spec);
    writeFileSync(`${out}${name ?? i}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
  }
} finally { await browser.close(); server?.kill(); }
process.exit(code);
