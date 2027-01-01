// Capture the edge cameras in cameras.json.
//   node src/world/edge/dev/capture.mjs <baseUrl> <outDir> [scene,scene] [--before] [--software] [--size 1600x900] [--only name,name] [--quality high] [--traffic] [--fixed]
// Scenes are 'sandbox', 'freeroam' or a track id. --before also shoots each camera with the edge hidden.
// --fixed keeps every listed camera even when its closure has moved.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2), flag = (f) => args.includes(f), opt = (f, d) => (args.includes(f) ? args[args.indexOf(f) + 1] : d);
const pos = args.filter((a, i) => !a.startsWith('--') && !['--size', '--only', '--quality'].includes(args[i - 1]));
const [url = 'http://127.0.0.1:5173', out = 'out/edge', scenes = 'sandbox'] = pos;
const [width, height] = opt('--size', '1600x900').split('x').map(Number), only = opt('--only', '')?.split(',').filter(Boolean);
const list = JSON.parse(readFileSync(new URL('./cameras.json', import.meta.url), 'utf8'));
mkdirSync(out, { recursive: true });

const gpu = flag('--software') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu'];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...gpu, '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
const report = [];
try {
  for (const scene of scenes.split(',')) {
    const S = list[scene];
    if (!S) throw new Error(`no cameras for ${scene}`);
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('console', (m) => { if (m.type() === 'error' || /shader|edge/i.test(m.text())) console.log(m.text().slice(0, 2000)); });
    page.on('pageerror', (e) => console.log(String(e)));
    const q = opt('--quality', '');
    await page.goto(`${url}/?${S.query}&manual=1&hud=0${flag('--traffic') ? '' : '&without=traffic'}${q ? `&quality=${q}` : ''}`, { timeout: 300000 });
    await page.waitForFunction(() => window.__game, null, { timeout: 300000 });
    const info = await page.evaluate(async () => {
      await __game.ready;
      const gl = document.createElement('canvas').getContext('webgl2');
      window.__ev = window.__edge?.view ?? __game.services.get('edgeView');
      return { gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL), errors: __game.getState().errors, instances: window.__ev?.stats.instances ?? 0 };
    });
    console.log(scene, JSON.stringify(info));
    const shots = [];
    // In a race the trackside kit decides which closures remain. Keep a listed camera while its closure exists.
    const live = await page.evaluate(() => ({ shots: window.__ev?.shots ?? [], spots: window.__ev?.layout.spots ?? [] }));
    for (const s0 of S.shots) {
      const there = live.spots.some((p) => Math.hypot(p.x - s0.cam[3], p.z - s0.cam[5]) < 2);
      const s = { ...s0, cam: (!flag('--fixed') && S.query.startsWith('track=') && !there && live.shots.find((l) => l.name === s0.name)?.cam) || s0.cam };
      if (only.length && !only.includes(s.name)) continue;
      const r = await page.evaluate(async ({ s, game }) => {
        await __game.setEnv({ time: s.time });
        if (game) {
          // City detail streams around the kart, so park it just behind the camera.
          const [x, y, z, tx, , tz] = s.cam, l = Math.hypot(tx - x, tz - z) || 1;
          await __game.teleport({ x: x - ((tx - x) / l) * 6, y, z: z - ((tz - z) / l) * 6, heading: Math.atan2(x - tx, z - tz) }, undefined, false);
        }
        await __game.setCamera(s.cam, false);
        if (game) { __game.step(0.1); await __game.settle(120000); window.__crowds?.rewarm?.(); }
        for (let i = 0; i < 3; i++) __game.step(0.1);
        const v = window.__ev; if (!v) return null;
        const ctx = __game.ctx, R = ctx.renderer, au = R.info.autoReset, sh = R.shadowMap.autoUpdate;
        R.shadowMap.autoUpdate = false; R.info.autoReset = false; R.info.reset();
        R.render(v.group, ctx.camera);
        const m = { calls: R.info.render.calls, tris: R.info.render.triangles, ...v.stats };
        R.shadowMap.autoUpdate = sh; R.info.autoReset = au;
        __game.step(0.001);
        return m;
      }, { s, game: scene !== 'sandbox' });
      await page.screenshot({ path: `${out}/${scene}-${s.name}.jpg`, quality: 88, timeout: 300000 });
      if (flag('--before')) {
        await page.evaluate(() => { if (window.__ev) { window.__evp = window.__ev.group.parent; window.__ev.group.removeFromParent(); window.__ev.setLights(false); window.__evv = window.__ev.veil; window.__ev.veil = null; } __game.step(0.001); });
        await page.screenshot({ path: `${out}/${scene}-${s.name}-before.jpg`, quality: 88, timeout: 300000 });
        await page.evaluate(() => { if (window.__ev) window.__evp.add(window.__ev.group); window.__ev.setLights(true); window.__ev.veil = window.__evv; });
      }
      shots.push({ name: s.name, cam: s.cam, ...r });
      console.log(s.name, JSON.stringify(r));
    }
    report.push({ scene, ...info, shots });
    writeFileSync(`${out}/metrics.json`, JSON.stringify(report, null, 1));
    await page.close();
  }
} finally { await browser.close(); }
