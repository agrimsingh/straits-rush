// Fixed review and reference cameras for crowds. Run from the repo root:
//   node src/world/crowds/sim/capture-views.mjs --out out/crowd-views [--only name,name] [--size 1600x900] [--url http://127.0.0.1:5173]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// name, track ('' outside races), metres along the route, hour, camera [x,y,z,tx,ty,tz] or null for the chase camera, fov
export const VIEWS = [
  ['merlion-day', '', 0, 15, 'merlion', 0],
  ['plaza-day', '', 0, 16, [600, 9, -100, 600, 5, -140], 55],
  ['marina-start', 'marina-night', 10, 20, null, 0],
  ['stand-close', 'marina-night', 40, 20, [650, 6.2, -745, 622, 9, -764], 50],
  ['race-bend', 'marina-night', 270, 20, null, 0],
  ['marina-corner', 'marina-night', 600, 20, null, 0],
  ['race-unseen', 'marina-night', 900, 20, null, 0],
  ['marina-2733', 'marina-night', 2733, 16, null, 0],
  ['marina-close', 'marina-night', 2733, 16, [726.3, 7, 33.3, 719.8, 5, 20.9], 45],
  ['river-corner', 'river-run', 560, 17, null, 0],
  ['river-1252', 'river-run', 1252, 16, null, 0],
  ['river-close', 'river-run', 1252, 16, [-469.2, 6.8, -694.4, -469.7, 4.8, -680.4], 45],
  ['chinatown-460', 'chinatown-sprint', 460, 15, null, 0],
  ['high-chinatown', 'chinatown-sprint', 440, 15, 'high', 60],
  ['chinatown-1380', 'chinatown-sprint', 1380, 16, null, 0],
  ['supertree-659', 'supertree-loop', 659, 16, null, 0],
  ['supertree-close', 'supertree-loop', 659, 16, [1113.2, 7.4, 91.3, 1127.1, 4.8, 89.5], 45],
  ['supertree-stand', 'supertree-loop', 1030, 17, null, 0],
  ['supertree-seated', 'supertree-loop', 659, 16, 'stool', 45],
  ['skyline-898', 'skyline-glide', 898, 16, null, 0],
  ['skyline-close', 'skyline-glide', 898, 16, [136.4, 6.8, 683.5, 147.2, 4.8, 692.4], 45],
  ['skyline-stand', 'skyline-glide', 1160, 17, null, 0],
];

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const out = arg('out', 'out/crowd-views'), only = arg('only')?.split(','), [W, H] = arg('size', '1600x900').split('x').map(Number), tier = arg('quality', 'medium');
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
  const M = {}, views = VIEWS.filter((v) => (!only || only.includes(v[0])) && (!v[1] || existsSync(`src/tracks/${v[1]}/track.ts`)));
  try {
    for (const track of new Set(views.map((v) => v[1]))) {
      const list = views.filter((v) => v[1] === track);
      const query = track ? `mode=race&track=${track}&autoplay=1&countdown=0&time=${list[0][3]}&quality=${tier}` : `mode=spectate&crowdAt=merlion&time=15&quality=${tier}`;
      const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      p.on('pageerror', (e) => console.error('pageerror', e.message));
      await p.goto(`${url}/?hud=0&seed=11&manual=1&${query}`);
      await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
      await p.evaluate(async () => { await __game.ready; await __game.settle(); });
      for (const [name, , s, time, cam, fov] of list) {
        const r = await p.evaluate(async ([track, s, time, cam, fov]) => {
          const S = __crowds.sim, F = S.fans;
          await __game.setEnv({ time, weather: 'clear' });
          if (track) {
            __game.clearCamera(); await __game.teleport({ s }); __game.step(1 / 30); await __game.settle();
            for (let i = 0; i < (cam ? 10 : 30); i++) __game.step(1 / 30);
            if (cam === 'high') { const rt = __game.ctx.race.track, a = rt.sampleAt(s + 10).center, b = rt.sampleAt(s + 40).center; cam = [a.x, a.y + 4.5, a.z, b.x, b.y, b.z].map((v) => +v.toFixed(1)); }
            if (cam === 'stool') {
              const rt = __game.ctx.race.track; let at = null;
              F.eachStool?.((x, y, z) => { at ??= { x, y, z }; });
              if (at) { const e = rt.sampleAt(rt.project(at).s - 3).center, k = Math.max(0, 1 - 7 / Math.hypot(at.x - e.x, at.z - e.z)); cam = [e.x + (at.x - e.x) * k, at.y + 2.2, e.z + (at.z - e.z) * k, at.x, at.y + 0.7, at.z].map((v) => +v.toFixed(1)); } else cam = null;
            }
            if (cam) {
              await __game.setCamera(cam, true, fov); __game.step(1 / 30); await __game.settle();
              F.excite(cam[3], cam[5], 0.8, 60, 6);
              for (let i = 0; i < 45; i++) S.update(1 / 30);
            }
          } else {
            if (cam === 'merlion') await __crowds.goto('merlion'); else await __game.setCamera(cam, true, fov);
            __game.step(1 / 30); await __game.settle(); __crowds.rewarm();
            for (let i = 0; i < 30; i++) S.update(1 / 30);
          }
          await __game.settle(); __game.step(1 / 30); __game.render(8);
          const { CLIPS } = await import('/src/world/crowds/shared/contract.ts');
          const clips = {}, live = []; let stand = 0, fading = 0;
          F.each((set, i) => {
            if (set.fade[i] < 1) fading++;
            if (set.kind[i] & 1 && !(set.kind[i] & 8)) stand++;
            if (Math.hypot(set.x[i] - S.fx, set.z[i] - S.fz) > 80) return;
            const k = set.mood[i] === 6 ? 'leanForward' : CLIPS[set.clip[i]]; clips[k] = (clips[k] ?? 0) + 1;
            if (!(set.kind[i] & 3)) live.push([set.x[i], set.z[i], set.clip[i] * 16 + (set.role ? set.role[i] : 0)]);
          });
          // Share of standing spectators whose nearest neighbour holds the same pose.
          let pairs = 0, same = 0;
          for (const a of live) {
            let b = null, bd = 1.5;
            for (const c of live) if (c !== a) { const d = Math.hypot(a[0] - c[0], a[1] - c[1]); if (d < bd) { bd = d; b = c; } }
            if (b) { pairs++; if (a[2] >> 4 === b[2] >> 4) same++; }
          }
          const c = __game.ctx.camera, d = c.getWorldDirection(c.position.clone()), e = c.position;
          return { camera: Array.isArray(cam) ? cam : [e.x, e.y, e.z, e.x + d.x * 20, e.y + d.y * 20, e.z + d.z * 20].map((v) => +v.toFixed(1)), fov: +c.fov.toFixed(1), spectators: F.shown, inStands: stand, fading, samePoseAsNeighbour: pairs ? +(same / pairs).toFixed(2) : null, clips, ...__crowds.stats() };
        }, [track, s, time, cam, fov]);
        await p.screenshot({ path: `${out}/shots/${name}.jpg`, quality: 88 });
        M[name] = { track, s, time, query, ...r };
        console.log(name, r.people, r.visible, 'stand', r.inStands, 'same', r.samePoseAsNeighbour);
      }
      await p.close();
    }
  } finally {
    writeFileSync(`${out}/views.json`, JSON.stringify(M, null, 1));
    await browser.close(); server?.kill();
  }
}
