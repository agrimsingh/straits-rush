// Counts the child slots in race crowds: over each whole track layout and from the chase camera along the lap.
//   node tools/characters/kit/kids-census.mjs --out out/kids.json [--samples 16] [--only track,track] [--query k=v] [--url ...]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const TRACKS = [['marina-night', 15], ['chinatown-sprint', 11], ['river-run', 17.8], ['supertree-loop', 15], ['skyline-glide', 16]];
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'out/kids.json')), only = arg('only')?.split(','), samples = +arg('samples', 16);

let url = arg('url'), server;
if (!url) {
  const port = 5400 + Math.floor(Math.random() * 300);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
mkdirSync(dirname(out), { recursive: true });
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright-core');
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
const M = {};
try {
  for (const [track, time] of TRACKS.filter((t) => !only || only.includes(t[0]))) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${time}&${arg('query', '')}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    M[track] = await p.evaluate(async (samples) => {
      const g = window.__game, C = window.__crowds;
      await g.ready; await g.settle();
      const rt = g.ctx.race.track;
      const K = await import('/src/world/crowds/shared/contract.ts');
      const { supported, seated } = await import('/src/characters/trial/r2/cast.ts');
      const quiet = (n) => {
        const sv = g.ctx.services, pipe = sv.get('pipeline');
        if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
        try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
      };
      const inc = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
      const views = [], clips = {}, left = {}, seen = new Set();
      for (let k = 0; k < samples; k++) {
        await g.teleport({ s: (rt.length * (k + 0.5)) / samples });
        g.setInput({});
        quiet(2); await g.settle();
        C.rewarm();
        quiet(30);
        const b = C.sim.buf, cam = g.ctx.camera, c = cam.position, v = c.clone();
        const drawn = new Set((window.__trial?.list?.() ?? []).map((e) => e.uid));
        const r = { live: 0, liveKids: 0, frame: 0, frameKids: 0, near40: 0, near40Kids: 0, near20Kids: 0, frameKidsDrawn: 0, adultsLeft: 0 };
        for (let i = 0; i < b.count; i++) {
          if (b.fade[i] < 0.3) continue;
          const kid = b.body[i] === K.BODY.child;
          r.live++; if (kid) r.liveKids++;
          const d = Math.hypot(b.x[i] - c.x, b.z[i] - c.z);
          v.set(b.x[i], b.y[i] + 1, b.z[i]).project(cam);
          if (!(Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1 && d < 220)) continue;
          r.frame++; if (d < 40) r.near40++;
          if (!kid) { if (!drawn.has(b.uid[i])) r.adultsLeft++; continue; }
          r.frameKids++; if (d < 40) r.near40Kids++; if (d < 20) r.near20Kids++;
          if (drawn.has(b.uid[i])) r.frameKidsDrawn++;
          if (seen.has(b.uid[i])) continue;
          seen.add(b.uid[i]);
          inc(clips, K.CLIPS[b.clip[i]]);
          const z = b.zone[i];
          const why = K.isLocomotion(b.clip[i]) || b.speed[i] > 0.05 ? 'walking' : !supported(b, i) ? 'pose' : !(z > 0 && b.zones[z]?.indoor === 0) ? 'zone' : seated(b, i) ? 'seated' : 'standing';
          inc(left, why);
        }
        views.push(r);
      }
      const layout = { people: 0, kids: 0, seatedKids: 0, standingKids: 0, walkingKids: 0, zone: C.sim.fans.zone };
      for (const s of C.sim.fans.sets.values()) for (let i = 0; i < s.n; i++) {
        layout.people++;
        if (s.body[i] !== K.BODY.child) continue;
        layout.kids++;
        if (s.kind[i] & 64) layout.walkingKids++; else if (s.kind[i] & 1) layout.seatedKids++; else layout.standingKids++;
      }
      const avg = {};
      for (const k of Object.keys(views[0])) avg[k] = +(views.reduce((a, r) => a + r[k], 0) / views.length).toFixed(1);
      return { layout, avg, viewsWithKids: views.filter((r) => r.frameKids).length, viewsWithNearKids: views.filter((r) => r.near40Kids).length, maxKids: Math.max(...views.map((r) => r.frameKids)), kinds: left, clips, views };
    }, samples);
    const { views, ...brief } = M[track];
    console.log(track, JSON.stringify(brief));
    writeFileSync(out, JSON.stringify(M, null, 1));
    await p.close();
  }
} finally {
  await browser.close(); server?.kill();
}
