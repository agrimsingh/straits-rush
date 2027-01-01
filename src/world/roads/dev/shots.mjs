// In-engine review captures. node src/world/roads/dev/shots.mjs views.json outDir [--root=dir] [--query=extra]
// views.json: [{ name, aspect?, view: { x, y, z, bearing, pitch, fov /* horizontal */, mode: day|night|dusk|wet, snap? } }]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const arg = (k, d = '') => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const [file, outDir] = process.argv.slice(2);
const root = resolve(arg('root', '.'));
const views = JSON.parse(readFileSync(file, 'utf8'));
mkdirSync(outDir, { recursive: true });
const port = 5300 + Math.floor(Math.random() * 300);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`;
const mac = process.platform === 'darwin';
const ENV = { day: [15.5, 'clear'], dusk: [19.4, 'clear'], night: [21.5, 'clear'], wet: [14, 'rain'] };
const browser = await chromium.launch({ executablePath: mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
const report = { errors: [], views: {} };
try {
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  const W = 1280, page = await browser.newPage({ viewport: { width: W, height: 720 } });
  page.on('pageerror', (e) => report.errors.push(String(e)));
  page.on('console', (m) => { if ((m.type() === 'error' || /\[roads\]/.test(m.text())) && report.errors.length < 30) report.errors.push(m.text().slice(0, 400)); });
  const v0 = views[0].view;
  await page.goto(`${url}/?mode=spectate&hud=0&manual=1&seed=1&quality=medium&cam=look:${v0.x},${v0.y},${v0.z},0&${arg('query')}`);
  await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
  await page.evaluate(() => window.__game.ready);
  for (const { name, view: v, aspect = 16 / 9 } of views) {
    const H = Math.round(W / aspect);
    await page.setViewportSize({ width: W, height: H });
    const vfov = (2 * Math.atan(Math.tan((v.fov * Math.PI) / 360) / aspect) * 180) / Math.PI;
    report.views[name] = await page.evaluate(async ({ v, vfov, env }) => {
      const g = window.__game, ctx = g.ctx;
      await g.setEnv({ time: env[0], weather: env[1] });
      const roads = ctx.world.services.get('roads');
      if (env[1] !== 'rain') ctx.setEnv({ wetness: 0 });
      // Photo poses can be ~10 m off; stand on the nearest carriageway.
      if (v.snap != null && roads && !roads.isOnRoad(v.x, v.z, v.y - v.snap)) { const n = roads.nearestEdge(v.x, v.z, { maxDist: 25, y: v.y - v.snap }); if (n) v = { ...v, x: n.x, z: n.z }; }
      const deck = v.snap != null ? roads?.deckHeight(v.x, v.z, v.y - v.snap) : null;
      const y = deck != null ? deck + v.snap : v.y;
      ctx.world.clock = v.t ?? 20;
      await g.setCamera({ position: [v.x, y, v.z], bearingDeg: v.bearing, pitchDeg: v.pitch, fov: vfov });
      await g.settle(45000);
      for (let i = 0; i < 12; i++) g.step(1 / 30);
      // Count roads-only draws and triangles in view.
      const rv = ctx.services.get('roadsView');
      let tris = 0, draws = 0;
      if (rv) {
        const cam = ctx.camera; cam.updateMatrixWorld();
        const THREE_m = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
        const e = THREE_m.elements;
        const pl = [[e[3] + e[0], e[7] + e[4], e[11] + e[8], e[15] + e[12]], [e[3] - e[0], e[7] - e[4], e[11] - e[8], e[15] - e[12]], [e[3] + e[1], e[7] + e[5], e[11] + e[9], e[15] + e[13]], [e[3] - e[1], e[7] - e[5], e[11] - e[9], e[15] - e[13]]];
        rv.world.group.updateMatrixWorld(true);
        rv.world.group.traverseVisible((o) => {
          if (!o.isMesh) return;
          const s = o.boundingSphere ?? o.geometry.boundingSphere;
          if (s && o.frustumCulled) { const c = s.center.clone().applyMatrix4(o.matrixWorld); if (pl.some((p) => (p[0] * c.x + p[1] * c.y + p[2] * c.z + p[3]) / Math.hypot(p[0], p[1], p[2]) < -s.radius)) return; }
          // chunked meshes keep unused indices beyond their draw range
          draws++; tris += (Math.max(0, Math.min(o.geometry.drawRange.count, (o.geometry.index?.count ?? o.geometry.attributes.position.count) - o.geometry.drawRange.start)) / 3) * (o.count ?? 1);
        });
      }
      const p = g.perf();
      return { y, roadDraws: draws, roadTris: tris, frameDraws: p.drawCalls, frameTris: p.triangles, pending: p.stream?.pending, streamErrors: p.stream?.errors };
    }, { v, vfov, env: ENV[v.mode] ?? ENV.day });
    await page.screenshot({ path: `${outDir}/${name}.jpg`, type: 'jpeg', quality: 88 });
    console.log(name, JSON.stringify(report.views[name]));
  }
  report.errors.push(...(await page.evaluate(() => (window.__game.getState().errors ?? []).map((e) => JSON.stringify(e).slice(0, 300)))));
} finally {
  writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1));
  await browser.close(); server.kill();
}
if (report.errors.length) console.log(report.errors.join('\n'));
