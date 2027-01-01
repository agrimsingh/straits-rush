// Sheet of every item, one per cell.
//   node tools/vehicles/items/capture.mjs --out=out/items.jpg [--ids=a,b] [--cell=400] [--cols=4] [--view=icon|front34|...] [--query=itemlod=1]
//   --px=48 renders each item at 48 px and enlarges it.
//   --icons=1 captures the 48 px icon board on the dark HUD colour.
//   --demo=az,el,dist,y[@kart] --times=1,2,3 captures the motion demo following a kart.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url = arg('url', 'http://127.0.0.1:5400'), out = resolve(arg('out', 'out/items.jpg'));
const cell = Number(arg('cell', 400)), cols = Number(arg('cols', 4)), px = Number(arg('px', cell));
const views = arg('view', 'icon').split(','), state = JSON.parse(arg('state', '{}')), zoom = Number(arg('zoom', 1));
mkdirSync(dirname(out), { recursive: true });
const browser = await chromium.launch({ executablePath: process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const tmp = mkdtempSync(join(tmpdir(), 'items-'));
let code = 0;
try {
  const icons = arg('icons');
  const page = await browser.newPage({ viewport: icons ? { width: 1400, height: 460 } : { width: px, height: arg('demo') ? Math.round(px * 0.625) : px } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 3000)); code = 1; } });
  await page.goto(`${url}/?standalone=garage&manual=1&show=items&${icons ? 'mode=icons' : arg('demo') ? 'mode=demo' : 'item=guli'}&${arg('query', '')}`);
  await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 90000 });
  if (!(await page.evaluate(() => !!window.ready))) throw new Error(await page.evaluate(() => document.getElementById('ui').textContent));
  if (icons) await page.screenshot({ path: out, type: 'jpeg', quality: 92 });
  const ids = arg('demo') || icons ? [] : arg('ids')?.split(',') ?? (await page.evaluate(() => window.garage.exhibit.ids));
  let n = 0;
  if (arg('demo')) {
    const [cam, ki] = arg('demo').split('@');
    for (const t of arg('times', '1').split(',').map(Number)) {
      const d = await page.evaluate(([t, cam, ki]) => {
        const g = window.garage, c = g.camera, [az, el, dist, y] = cam;
        g.seek(t);
        const b = g.vehicles[ki].root.position, A = (az * Math.PI) / 180, E = (el * Math.PI) / 180;
        c.fov = 45; c.updateProjectionMatrix();
        c.position.set(b.x + Math.sin(A) * Math.cos(E) * dist, b.y + y + Math.sin(E) * dist, b.z - Math.cos(A) * Math.cos(E) * dist);
        c.lookAt(b.x, b.y + y, b.z);
        g.exhibit.world.update(0, t, c); g.render();
        return g.renderer.domElement.toDataURL('image/png');
      }, [t, cam.split(',').map(Number), Number(ki ?? 0)]);
      writeFileSync(join(tmp, `f${String(n++).padStart(3, '0')}.png`), Buffer.from(d.split(',')[1], 'base64'));
    }
  }
  for (const id of ids) for (const v of views) {
    const d = await page.evaluate(([id, v, state, zoom]) => {
      const g = window.garage, r = g.exhibit.select(id, {}, state), c = g.camera;
      const std = { front34: [35, 12], rear34: [145, 16], side: [90, 4], front: [0, 6], top: [0, 70], chase: [160, 14] }[v];
      const [az, el] = (std ?? [r.view.azimuth, r.view.elevation]).map((x) => (x * Math.PI) / 180);
      const dist = r.view.distance * (std ? 1.2 : 1.05) / zoom, t = r.target;
      c.fov = r.view.fov; c.updateProjectionMatrix();
      c.position.set(t.x + Math.sin(az) * Math.cos(el) * dist, Math.max(0.1, t.y + Math.sin(el) * dist), t.z - Math.cos(az) * Math.cos(el) * dist);
      c.lookAt(t); g.render();
      return g.renderer.domElement.toDataURL('image/png');
    }, [id, v, state, zoom]);
    writeFileSync(join(tmp, `f${String(n++).padStart(3, '0')}.png`), Buffer.from(d.split(',')[1], 'base64'));
  }
  const c = Math.min(cols, n);
  if (n) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, 'f%03d.png'), '-vf', `scale=${cell}:${arg('demo') ? -2 : cell}:flags=neighbor,tile=${c}x${Math.ceil(n / c)}`, '-frames:v', '1', '-q:v', '2', out], { stdio: 'inherit' });
  console.log(out);
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
