// Garage comparison of coat variants.  node tools/vehicles/coat/look.mjs --url=URL --racers=mika,boro --variants=0,a --out=dir [--light=day] [--scenario=win] [--times=1,2] [--q=lod=1]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = arg('out', '/tmp/look'); mkdirSync(out, { recursive: true });
const cams = arg('cam', '180,18,2.6,30,0,0.75,0.4|130,15,2.4,30,0,0.75,0.3|50,8,1.6,30,0,0.95,0.1').split('|');
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 640, height: 640 } });
page.on('pageerror', (e) => console.error(String(e)));
page.on('console', (m) => { if (m.type() === 'error' || /creature|coat/.test(m.text())) console.error(m.text().slice(0, 1500)); });
const vs = arg('variants', '0,1').split(','), times = arg('times', '0').split(',').map(Number);
for (const r of arg('racers', 'mika').split(',')) {
  await page.goto(`${arg('url')}/?standalone=garage&manual=1&racer=${r}&kart=${arg('kart', 'quayside')}&scenario=${arg('scenario', 'still')}&${arg('q', '')}&light=${arg('light', 'day')}&quality=medium&coatswap=1&coat=${vs[0]}`);
  await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 120000 });
  for (const [ti, t] of times.entries()) for (const v of vs) {
    if (t) await page.evaluate((t) => window.garage.seek(t), t);
    await page.evaluate((v) => window.__coat(v), v);
    for (const [ci, c] of cams.entries()) {
      const i = ti * cams.length + ci;
      const d = await page.evaluate((spec) => {
        const g = window.garage; let [az, el, dist, fov, x, y, z] = spec.split(',').map(Number);
        const o = g.vehicles[0]?.root.position; if (o) { x += o.x; y += o.y; z += o.z; }
        const a = az * Math.PI / 180, e = el * Math.PI / 180;
        g.camera.fov = fov; g.camera.updateProjectionMatrix();
        g.camera.position.set(x + Math.sin(a) * Math.cos(e) * dist, y + Math.sin(e) * dist, z - Math.cos(a) * Math.cos(e) * dist);
        g.camera.lookAt(x, y, z); g.render(); g.render();
        return g.renderer.domElement.toDataURL('image/jpeg', 0.9);
      }, c);
      writeFileSync(`${out}/${r}-${i}-${v}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
    }
  }
}
await b.close();
