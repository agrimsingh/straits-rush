// Comparison sheets for Breezeblock in one studio session.
//   node tools/vehicles/breezeblock/views.mjs --url=http://127.0.0.1:5173 --mode=liveries --out=out/liveries.jpg
//   node tools/vehicles/breezeblock/views.mjs --url=http://127.0.0.1:5173 --mode=lods --out=out/lods.jpg
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const mode = arg('mode', 'liveries'), out = resolve(arg('out', `out/${mode}.jpg`));
const [W, H, cols] = mode === 'lods' ? [640, 420, 3] : [560, 380, 3];
const roster = JSON.parse(readFileSync(new URL('../../../src/vehicles/core/catalog.json', import.meta.url), 'utf8')).racers.map((r) => r.id);
mkdirSync(dirname(out), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => console.error(String(e)));
  await page.goto(`${arg('url', 'http://127.0.0.1:5173')}/?standalone=garage&manual=1&scenario=still&kart=breezeblock&${mode === 'lods' ? 'racer=none&stock=1' : 'lineup=racers'}`);
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  const img = await page.evaluate(({ mode, W, H, cols, roster }) => {
    const g = window.garage, all = g.vehicles;
    const shots = mode === 'lods'
      ? [0, 1, 2].map((l) => ({ v: all[0], label: `LOD ${l}`, set: () => all[0].setLod(l) }))
      : ['mika', 'vela', 'dev', 'lumi', 'kip', 'shufen'].map((id) => ({ v: all[roster.indexOf(id)], label: id, set: () => {} }));
    const c = document.createElement('canvas'); c.width = W * cols; c.height = H * Math.ceil(shots.length / cols);
    const x = c.getContext('2d');
    shots.forEach(({ v, label, set }, i) => {
      for (const o of all) o.root.visible = o === v;
      if (v.racer) v.racer.object.visible = false;
      set();
      g.setView('front34'); g.setView([40, 16, 3.6, 0.42, 32]);
      g.camera.position.add(v.root.position); g.camera.updateMatrixWorld(); g.render();
      const px = (i % cols) * W, py = Math.floor(i / cols) * H;
      x.drawImage(g.renderer.domElement, px, py);
      x.fillStyle = '#fff'; x.font = '18px sans-serif'; x.fillText(label, px + 10, py + 24);
    });
    return c.toDataURL('image/jpeg', 0.9);
  }, { mode, W, H, cols, roster });
  writeFileSync(out, Buffer.from(img.split(',')[1], 'base64'));
  console.log(out);
} finally { await browser.close(); }
