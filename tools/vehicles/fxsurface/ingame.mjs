// Drive the followed kart through surface-effect cases on a real track.
//   node tools/vehicles/fxsurface/ingame.mjs [--url=http://127.0.0.1:5173] [--time=14] [--only=water,drift] [--out=out/ingame] [--query=...]
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/ingame')); mkdirSync(out, { recursive: true });
let url = arg('url'), server;
if (!url) {
  const port = 5700 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 1500)); code = 1; } });
  const time = arg('time', '14');
  await page.goto(`${url}/?manual=1&countdown=0&hud=0&time=${time}&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
  const spots = await page.evaluate(() => {
    const g = window.__game, tr = g.sim.track;
    g.setHud(false);
    const o = { water: -1, road: 120, off: null, bend: 300 };
    let best = 0;
    for (let s = 0; s < tr.length; s += 5) {
      const m = tr.sampleAt(s);
      if (o.water < 0 && m.surface === 'water') o.water = s;
      if (s > 150 && s < 1200 && m.surface === 'asphalt' && Math.abs(m.curvature) > best) { best = Math.abs(m.curvature); o.bend = s; o.dir = Math.sign(m.curvature); }
      if (!o.off && s > 100) for (let l = -40; l <= 40; l += 4) {
        const h = tr.groundAt(tr.pointAt(s, l), 3);
        if (h && /grass|dirt|sand/.test(h.surface) && h.offroad > 0) { o.off = { s, l, surface: h.surface }; break; }
      }
    }
    return { ...o, track: tr.def.id, focus: g.ctx.race.focus };
  });
  console.log(JSON.stringify(spots));
  const cases = arg('only', 'drift,skid,water,slide,splash,offroad,impact,rescue').split(',');
  let n = 0;
  for (const c of cases) {
    const r = await page.evaluate(async ({ c, o, weather }) => {
      const g = window.__game, sim = g.sim, tr = sim.track, id = o.focus, k = sim.karts[id];
      const root = g.ctx.race.root.getObjectByName('fx');
      const run = (sec, inp = { throttle: 1 }, each) => { g.setInput(inp); for (let i = 0; i < Math.round(sec * 30); i++) { each?.(); g.step(1 / 30); } };
      const go = async (s, up = 0, l = 0, speed = 24, turn = 0) => {
        g.clearCamera();
        if (k.ext.handling) { k.ext.handling.boostTime = 0; k.ext.handling.boostSource = 'none'; }
        const p = tr.pointAt(s, l), m = tr.sampleAt(s);
        await g.teleport({ x: p.x, y: p.y + up + 0.05, z: p.z, heading: m.heading + turn });
        k.speed = speed; g.setInput({ throttle: 1 }); g.step(1 / 30); k.speed = speed;
      };
      if (c === 'wet' || weather) await g.setEnv(c === 'wet' ? { weather: 'rain' } : { weather });
      switch (c) {
        case 'drift': await go(o.bend - 25); run(0.2); run(1.6, { throttle: 1, steer: 0.5 * (o.dir || 1), drift: true }); break;
        case 'water': await go(o.water + 60); run(1.0); break;
        case 'slide': await go(o.water + 60); run(0.3); run(0.3, { throttle: 1, steer: 0.7 }); run(0.4, { throttle: 1, steer: -1 }); break;
        case 'splash': await go(o.water + 70, 4, 0, 20); for (let i = 0; i < 60 && k.mode !== 'water'; i++) run(1 / 30); run(0.2); break;
        case 'offroad': if (o.off) { await go(o.off.s, 0, o.off.l, 16); run(0.8); } break;
        case 'impact': { await go(o.road + 12, 0, 3, 24, 0.5); for (let i = 0; i < 40 && !(k.ext.handling?.wallTime > 0); i++) run(1 / 30); run(0.1); break; }
        case 'rescue': { await go(o.bend - 60); run(0.5); run(0.5, { respawn: true }); for (let i = 0; i < 60 && k.mode !== 'respawn'; i++) run(1 / 30, { respawn: true }); run(1.4, {}); break; }
        case 'skid': { await go(o.bend - 90); run(0.5); run(0.8, { brake: 1 }); const b = tr.pointAt(k.s - 16, 0); await g.setCamera({ pos: { x: b.x, y: b.y + 5, z: b.z }, target: k.pos, fov: 55 }, false); run(0.1, {}); break; }
        default: await go(o.bend - 90); run(0.8);
      }
      const inst = {};
      for (const m of root.children) if (m.visible) inst[m.name] = m.geometry.isInstancedBufferGeometry ? m.geometry.instanceCount : m.geometry.drawRange.count / 6;
      const im = new Image(); im.src = g.screenshot('image/jpeg'); await im.decode();
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
      const x = cv.getContext('2d'), fs = Math.round(cv.height / 18); x.drawImage(im, 0, 0); x.font = `600 ${fs}px sans-serif`;
      x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, x.measureText(c).width + fs, fs * 1.6); x.fillStyle = '#fff'; x.fillText(c, fs / 2, fs * 1.15);
      return { img: cv.toDataURL('image/jpeg', 0.92), info: { c, mode: k.mode, surface: k.surface, speed: +k.speed.toFixed(1), drift: k.drift.active, boost: k.boost.time > 0 && k.boost.source, cls: sim.config.speedClass, wet: g.ctx.env.wetness, inst, err: g.getState().errors } };
    }, { c, o: spots, weather: arg('weather') });
    writeFileSync(join(out, `f${String(n++).padStart(2, '0')}.jpg`), Buffer.from(r.img.split(',')[1], 'base64'));
    console.log(JSON.stringify(r.info));
    if (r.info.err.length) code = 1;
  }
  const cols = Math.min(n, Number(arg('cols', 2)));
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(out, 'f%02d.jpg'), '-vf', `tile=${cols}x${Math.ceil(n / cols)}`, '-frames:v', '1', '-q:v', '3', join(out, 'sheet.jpg')], { stdio: 'inherit' });
} finally { await browser.close(); server?.kill(); }
process.exit(code);
