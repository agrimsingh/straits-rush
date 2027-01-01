// Captures the fixed reference views.
//   node tools/vehicles/hero/herodriver/shoot.mjs --url=<vite> --out=<dir>/new- [--only=a,b] [--query=extra] [--racer=nadia]
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const views = JSON.parse(readFileSync(new URL('./views.json', import.meta.url), 'utf8'));
const only = arg('only')?.split(',');
const out = resolve(arg('out', 'out/hd/')) + (arg('out', '').endsWith('/') ? '/' : '');
mkdirSync(dirname(out + 'x'), { recursive: true });
const [W, H] = arg('size', '960x720').split('x').map(Number);
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const groups = new Map();
for (const [k, v] of Object.entries(views)) if (!only || only.includes(k)) groups.set(v.query ?? '', [...(groups.get(v.query ?? '') ?? []), [k, v]]);
let code = 0;
try {
  for (const [q, list] of groups) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
    page.on('console', (m) => { if (m.type() === 'error' || /herodriver|human/.test(m.text())) { console.error(m.text()); if (m.type() === 'error') code = 1; } });
    await page.goto(`${arg('url', 'http://127.0.0.1:5173')}/?standalone=garage&manual=1&${arg('query', '')}&racer=${arg('racer', 'nadia')}&kart=quayside&scenario=still&quality=ultra&${q}`);
    await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 180000 });
    console.log(await page.evaluate(() => {
      const g = window.garage, gl = g.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info');
      let s = ''; g.vehicles[0].racer.object.traverse((o) => { if (o.isMesh) s += `${o.name} ${o.geometry.index.count / 3} tris ${o.material.name}`; });
      return `${gl.getParameter(e.UNMASKED_RENDERER_WEBGL)} | ${s}`;
    }));
    if (arg('eval')) await page.evaluate(arg('eval'));
    for (const [k, v] of list) {
      // A view may rake the key light across the surface and hide the kart to expose relief.
      await page.evaluate(({ sun, solo }) => {
        const g = window.garage, key = g.scene.children.find((o) => o.isDirectionalLight && o.castShadow);
        key.userData.base ??= [key.intensity, g.scene.environmentIntensity];
        const [ki, ei] = key.userData.base;
        // the studio places the sun with addScaledVector just before each render
        delete key.position.addScaledVector;
        if (sun) key.position.addScaledVector = function (_, s) { return this.add({ x: sun[0] * s, y: sun[1] * s, z: sun[2] * s }); };
        key.intensity = sun ? ki * 1.1 : ki;
        g.scene.environmentIntensity = sun ? ei * 0.55 : ei;
        Object.assign(key.shadow.camera, sun ? { left: -0.8, right: 0.8, top: 0.8, bottom: -0.8 } : { left: -3, right: 3, top: 3, bottom: -3 });
        key.shadow.camera.updateProjectionMatrix();
        key.shadow.normalBias = sun ? 0.002 : 0.01;
        const veh = g.vehicles[0], keep = new Set();
        for (let o = veh.racer.object; o; o = o.parent) keep.add(o);
        const hide = (o) => { for (const c of o.children) { if (c === veh.racer.object) continue; if (keep.has(c)) hide(c); else { c.userData.vis ??= c.visible; c.visible = solo ? false : c.userData.vis; } } };
        hide(veh.root);
      }, v);
      const d = await page.evaluate(([az, el, dist, fov, x, y, z]) => { window.garage.setView([az, el, dist, y, fov, x, z]); return window.garage.renderer.domElement.toDataURL('image/jpeg', 0.92); }, v.cam);
      writeFileSync(`${out}${k}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
    }
    await page.close();
  }
} finally { await browser.close(); }
process.exit(code);
