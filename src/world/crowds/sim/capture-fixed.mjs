// Fixed race cameras, staged the way `tools/eval/cli.mjs capture still` stages a shot:
// teleport, advance 1.2 s, pin the camera, then render on a frozen clock.
// `--settle 1` also waits for streaming after each teleport, so builds without preloading are compared fairly.
//   node src/world/crowds/sim/capture-fixed.mjs --out out/crowd-fixed [--only name,name] [--track id] [--size 1600x900] [--url http://127.0.0.1:5173]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// name, track, metres along the route, hour, camera [x,y,z,tx,ty,tz] or null for the chase camera, fov
export const FIXED = [
  ['marina-start','marina-night',10,20,[691.1,6.5,-745.3,671.5,3.2,-747.8],57.9], 
  ['stand-close','marina-night',40,20,[650,6.2,-745,622,9,-764],50], 
  ['race-bend','marina-night',270,20,[451.2,6.5,-750.5,433,3.2,-757.9],57.9], 
  ['marina-corner','marina-night',600,20,[234,6.5,-838.8,221.4,3.2,-823.6],57.9], 
  ['race-unseen','marina-night',900,20,[125.2,9.5,-540.5,120.3,6.3,-521.4],57.9], 
  ['marina-2733','marina-night',2733,16,[691.1,10.1,98.5,702,5.6,82.3],57.9], 
  ['marina-close','marina-night',2733,16,[726.3,7,33.3,719.8,5,20.9],45], 
  ['river-corner','river-run',560,17,[-862.2,6.5,-377.4,-850.7,3.2,-393.5],57.9], 
  ['river-1252','river-run',1252,16,[-586.5,3.5,-756,-568,0.2,-749.1],57.8], 
  ['river-close','river-run',1252,16,[-469.2,6.8,-694.4,-469.7,4.8,-680.4],45], 
  ['chinatown-460','chinatown-sprint',460,15,[-734.9,6.5,-51.9,-753.2,3.2,-59],57.9], 
  ['high-chinatown','chinatown-sprint',440,15,[-768.8,8.5,-56.3,-788.6,4,-34.7],60], 
  ['chinatown-1380','chinatown-sprint',1380,16,[-819.2,8.1,481.2,-808.6,4.8,497.8],57.9], 
  ['supertree-659','supertree-loop',659,16,[1266.2,7.3,81.5,1249.4,4,91.9],57.9], 
  ['supertree-close','supertree-loop',659,16,[1113.2,7.4,91.3,1127.1,4.8,89.5],45], 
  ['supertree-stand','supertree-loop',1030,17,[1098.4,8.4,203.1,1098.3,5.7,183.2],57.9], 
  ['skyline-898','skyline-glide',898,16,[101.2,6.5,575,115.5,3.2,588.6],57.9], 
  ['skyline-close','skyline-glide',898,16,[136.4,6.8,683.5,147.2,4.8,692.4],45], 
  ['skyline-stand','skyline-glide',1160,17,[200.5,6.5,741.1,219.4,3.2,735.2],57.9], 
  ['river-240','river-run',240,16,null,0], 
  // Closer views where grouping is legible.
  ['close-hotspot-marina', 'marina-night', 2858, 16, [762.9, 7, -37.6, 763, 5, -51.6], 50],
  ['close-hotspot-chinatown', 'chinatown-sprint', 122, 15, [-505, 7, 93.3, -515.9, 5, 95.9], 50],
  ['close-groups-chinatown', 'chinatown-sprint', 1322, 16, [-815.8, 8.6, 493.3, -812.9, 6.6, 506.1], 50],
  ['close-groups-garden', 'supertree-loop', 1578, 16, [1223.8, 7, -240.8, 1230.1, 5, -232.4], 50],
];

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const out = arg('out', 'out/crowd-fixed'), only = arg('only')?.split(','), tracks = arg('track')?.split(','), [W, H] = arg('size', '1600x900').split('x').map(Number), tier = arg('quality', 'medium');
  let url = arg('url'), server;
  mkdirSync(`${out}/shots`, { recursive: true });
  if (!url) {
    const port = 5300 + Math.floor(Math.random() * 200);
    url = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  }
  const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
  const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
  const M = {}, views = FIXED.filter((v) => (!only || only.includes(v[0])) && (!tracks || tracks.includes(v[1])));
  try {
    for (const track of new Set(views.map((v) => v[1]))) {
      const query = `track=${track}&autoplay=1&quality=${tier}`;
      const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      p.on('pageerror', (e) => console.error('pageerror', e.message));
      await p.goto(`${url}/?hud=0&seed=1&manual=1&${query}`);
      await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
      await p.evaluate(async () => { await __game.ready; await __game.settle(); });
      for (const [name, , s, time, cam, fov] of views.filter((v) => v[1] === track)) {
        const r = await p.evaluate(async ([s, time, cam, fov, settle]) => {
          const g = __game, ctx = g.ctx, S = __crowds.sim, F = S.fans;
          g.app.camOverride = null;
          await g.setEnv({ time });
          await g.teleport(s, ctx.race.focus, false);
          try { ctx.services.get('cameraRig')?.setMode?.('reset'); } catch { /* optional */ }
          if (settle) { g.step(1 / 30); await g.settle(); g.step(1 / 30); await g.settle(); }
          const pipe = ctx.services.get('pipeline'), quiet = Object.create(pipe); quiet.render = () => {};
          ctx.services.provide('pipeline', quiet);
          for (let i = 0; i < 33; i++) g.step(1 / 30);
          ctx.services.provide('pipeline', pipe);
          for (let i = 0; i < 3; i++) g.step(1 / 30);
          if (cam) await g.setCamera(cam, true, fov);
          if (settle) for (let i = 0; i < 30; i++) S.update(1 / 30);
          g.render(1); await g.settle();
          try { ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
          g.render(12);
          const { CLIPS } = await import('/src/world/crowds/shared/contract.ts');
          const clips = {}; let seated = 0, fading = 0;
          F.each((set, i) => {
            if (set.fade[i] < 1) fading++;
            if (set.kind[i] & 1) seated++;
            if (Math.hypot(set.x[i] - S.fx, set.z[i] - S.fz) > 80) return;
            const k = set.mood?.[i] === 6 ? 'leanForward' : CLIPS[set.clip[i]]; clips[k] = (clips[k] ?? 0) + 1;
          });
          const c = ctx.camera, d = c.getWorldDirection(c.position.clone()), e = c.position;
          return { camera: cam ?? [e.x, e.y, e.z, e.x + d.x * 20, e.y + d.y * 20, e.z + d.z * 20].map((v) => +v.toFixed(1)), fov: +c.fov.toFixed(1), spectators: F.shown, seated, fading, clips, ...__crowds.stats() };
        }, [s, time, cam, fov, !!arg('settle')]);
        await p.screenshot({ path: `${out}/shots/${name}.jpg`, quality: 88 });
        M[name] = { track, s, time, query, ...r };
        console.log(name, 'shown', r.spectators, 'visible', r.visible, 'seated', r.seated, 'fading', r.fading);
      }
      await p.close();
    }
  } finally {
    writeFileSync(`${out}/views.json`, JSON.stringify(M, null, 1));
    await browser.close(); server?.kill();
  }
}
