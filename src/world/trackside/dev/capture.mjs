// Dev capture for the trackside sandbox.
// node src/world/trackside/dev/capture.mjs <baseUrl> <outDir> [theme] [shots]  shots: "name=16:-30[:side[:height]],aer=21:a,free=16:c:x:y:z:tx:ty:tz"
// QUERY=track=marina-night captures a real race; SWEEP=n measures cost along the lap.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const [url = 'http://127.0.0.1:5173', out = 'out/trackside', theme = 'night-circuit',
  list = 'start-day=13:-34,corner-day=13:470,aerial-day=13:a,start-night=21:-34,corner-night=21:470,aerial-night=21:a', extra = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
const metrics = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error' || /shader/i.test(m.text())) console.log(m.text().slice(0, 1500)); });
  page.on('pageerror', (e) => console.log(String(e)));
  const page0 = process.env.QUERY ?? `sandbox=trackside&theme=${theme}`;
  await page.goto(`${url}/?${page0}&manual=1&hud=0${extra}`);
  await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
  const info = await page.evaluate(async () => {
    await __game.ready;
    const gl = document.createElement('canvas').getContext('webgl2');
    return { gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL), errors: __game.getState().errors, buildMs: window.__trackside?.buildMs, stats: window.__trackside?.kit.stats };
  });
  console.log(JSON.stringify(info));
  // In a real race, find the kit through its service.
  await page.evaluate(async (settle) => {
    window.__settle = settle;
    if (window.__trackside) return;
    const ctx = __game.ctx, { trackOf } = await import('/src/sim/track/index.ts');
    const kit = ctx.services.get('trackside'), track = trackOf(ctx.race.track), L = track.data.length, w = (d) => ((d % L) + L) % L;
    // Leave out pickups and karts.
    for (const o of ctx.race.root.children) if (!o.getObjectById(kit.group.id)) o.traverse((c) => c.layers.disableAll());
    window.__trackside = { kit, track, bg: { visible: true }, chase: (d, o = 0, h = 2) => { const a = track.pointAt(0, w(d), o, h), c = track.pointAt(0, w(d + 25), o * 0.5, 1.2); return [a.x, a.y, a.z, c.x, c.y, c.z, 62]; } };
  }, !!process.env.QUERY);
  for (const item of list.split(',')) {
    const [name, spec] = item.split('='); const [time, cam, side = '0', h = '2', ...rest] = spec.split(':');
    const r = await page.evaluate(async ({ time, cam, side, h, rest }) => {
      const T = __trackside, c = T && (cam === 'a' ? [260, 170, 470, -60, 0, 80, 55] : cam === 'c' ? [side, h, ...rest].map(Number) : T.chase(+cam, +side, +h));
      await __game.setEnv({ time: +time });
      await __game.setCamera(c, !!window.__settle);
      for (let i = 0; i < 4; i++) __game.step(0.05);
      const ctx = __game.ctx, R = ctx.renderer;
      // Main-pass cost of the kit alone.
      const au = R.info.autoReset, sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.info.autoReset = false; R.info.reset();
      const bgv = T.bg?.visible; if (T.bg) T.bg.visible = false;
      R.render(T.kit.group, ctx.camera);
      if (T.bg) T.bg.visible = bgv;
      const m = { calls: R.info.render.calls, tris: R.info.render.triangles };
      R.shadowMap.autoUpdate = sh; R.info.autoReset = au;
      __game.step(0.001);
      return { cam: c.map((v) => Math.round(v * 10) / 10), ...m };
    }, { time, cam, side, h, rest });
    await page.screenshot({ path: `${out}/${name}.jpg`, quality: 88 });
    metrics.push({ name, time: +time, ...r });
  }
  writeFileSync(`${out}/metrics.json`, JSON.stringify({ ...info, shots: metrics }, null, 1));
  if (process.env.SWEEP) {
    const sw = await page.evaluate(async (n) => {
      const T = __trackside, ctx = __game.ctx, R = ctx.renderer, L = T.track.data.length; T.bg.visible = false;
      const out = []; R.shadowMap.autoUpdate = false;
      for (let i = 0; i < n; i++) { await __game.setCamera(T.chase((i * L) / n), false); __game.step(0.001); const au = R.info.autoReset; R.info.autoReset = false; R.info.reset(); R.render(T.kit.group, ctx.camera); out.push([R.info.render.calls, R.info.render.triangles]); R.info.autoReset = au; }
      T.bg.visible = true; return out;
    }, +process.env.SWEEP);
    const q = (k, p) => sw.map((v) => v[k]).sort((a, b) => a - b)[Math.min(sw.length - 1, Math.floor(sw.length * p))];
    const sweep = { callsP95: q(0, 0.95), callsMax: q(0, 1), trisMedian: q(1, 0.5), trisP95: q(1, 0.95), trisMax: q(1, 1) };
    writeFileSync(`${out}/sweep.json`, JSON.stringify(sweep)); console.log(JSON.stringify(sweep));
  }
  console.log(metrics.map((m) => `${m.name} ${m.calls} ${m.tris}`).join('\n'));
} finally { await browser.close(); }
