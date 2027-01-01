// Reference-matched studio views of Mika.
//   node tools/vehicles/hero/heromika2/shoot.mjs --url=http://127.0.0.1:5173 --out=out/new- [--pick=mika-face,tail-side] [--quality=medium] [--kart=louvre] [--suffix=-medium]
// Camera: [azimuth, elevation, distance, targetY, fov, targetX, targetZ].
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = arg('out', 'out/mika-');
const [width, height] = arg('size', '960x640').split('x').map(Number);
const pick = arg('pick')?.split(',');
const views = Object.entries(JSON.parse(readFileSync(new URL('./views.json', import.meta.url), 'utf8'))).filter(([k]) => !pick || pick.includes(k));
mkdirSync(dirname(out + 'x'), { recursive: true });

const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch(existsSync(mac)
  ? { executablePath: mac, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }
  : { headless: true });
const pages = {};
for (const [name, v] of views) {
  const sc = v.scenario ?? 'still', kart = arg('kart') ?? v.kart ?? 'quayside', key = `${kart}/${sc}`;
  if (!pages[key]) {
    const page = pages[key] = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => console.error(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('hero racer')) console.error(m.text().slice(0, 2000)); });
    await page.goto(`${arg('url', 'http://127.0.0.1:5173')}/?standalone=garage&manual=1&kart=${kart}&racer=mika&scenario=${sc}&quality=${arg('quality', 'ultra')}`);
    await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 120000 });
  }
  const d = await pages[key].evaluate(({ cam, time }) => {
    const g = window.garage;
    if (time) g.seek(time);
    g.setView('front34'); g.setView(cam.slice(0, 5));
    g.camera.position.x += cam[5] ?? 0; g.camera.position.z += cam[6] ?? 0; g.camera.updateMatrixWorld();
    g.render();
    return g.renderer.domElement.toDataURL('image/jpeg', 0.93);
  }, v);
  writeFileSync(`${out}${name}${arg('suffix', '')}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
}
const first = Object.values(pages)[0];
if (first) console.log(await first.evaluate(() => JSON.stringify(window.garage.stats())));
await browser.close();
