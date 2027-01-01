// Photographs the densest seated crowd near a race view, then stands half of it up to check identity holds.
// Cameras follow tools/characters/kit/stands-capture.mjs.
//   node tools/characters/trial/stands.mjs --out out/stands [--url http://127.0.0.1:5173] [--only name] [--query trial=0]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const VIEWS = [
  ['marina-stand-day', 'marina-night', 15, [650, 6.2, -745, 622, 9, -764], 50],
];
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'out/stands')), only = arg('only')?.split(',');
const views = VIEWS.filter((v) => !only || only.includes(v[0]));
mkdirSync(out, { recursive: true });

let url = arg('url'), server;
if (!url) {
  const port = 5700 + Math.floor(Math.random() * 200);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright-core');
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const M = {};
try {
  for (const track of new Set(views.map((v) => v[1]))) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if (/trial spectators|shader/i.test(m.text())) console.error('[page]', m.text().slice(0, 800)); });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${views[0][2]}&${arg('query', '')}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    await p.evaluate(async () => {
      const g = window.__game; await g.ready; await g.settle();
      window.__quiet = (n) => {
        const sv = g.ctx.services, pipe = sv.get('pipeline');
        if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
        try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
      };
      window.__shoot = async (cam, fov) => {
        await g.setCamera(cam, true, fov);
        window.__quiet(20); await g.settle();
        for (let i = 0; i < 4; i++) g.step(1 / 30);
        try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
        g.render(12);
        return window.__trial?.figures ?? 0;
      };
    });
    for (const [name, , time, cam, fov] of views.filter((v) => v[1] === track)) {
      const shots = await p.evaluate(async ([time, cam, fov]) => {
        const g = window.__game, rt = g.ctx.race.track;
        const { CLIP } = await import('/src/world/crowds/shared/contract.ts');
        const seated = new Set([CLIP.sit, CLIP.drink, CLIP.sitphone, CLIP.sitCheer]);
        g.clearCamera();
        await g.setEnv({ time, weather: 'clear' });
        const q = rt.project({ x: cam[0], y: cam[1], z: cam[2] });
        await g.teleport({ x: cam[0], y: q.center.y, z: cam[2], heading: Math.atan2(cam[0] - cam[3], cam[2] - cam[5]) });
        g.setInput({});
        await g.setCamera(cam, true, fov);
        window.__quiet(2); await g.settle();
        window.__crowds.rewarm();
        window.__quiet(40); await g.settle();
        const b = window.__crowds.sim.buf, S = [];
        for (let i = 0; i < b.count; i++) if (seated.has(b.clip[i]) && b.fade[i] > 0.5 && Math.hypot(b.x[i] - cam[3], b.z[i] - cam[5]) < 120) S.push(i);
        let best = -1, bs = 0;
        for (const i of S) {
          let n = 0;
          for (const j of S) if (Math.abs(b.x[i] - b.x[j]) < 4 && Math.abs(b.z[i] - b.z[j]) < 4) n++;
          // Prefer the front rows, which sit lowest.
          const sc = n - b.y[i] * 1.5;
          if (best < 0 || sc > bs) { bs = sc; best = i; }
        }
        const r = { seated: S.length, wide: [cam, fov] };
        if (best >= 0) {
          const x = b.x[best], y = b.y[best], z = b.z[best], h = b.heading[best] + 0.45;
          const fx = -Math.sin(h), fz = -Math.cos(h);
          r.near = [[x + fx * 9, y + 2.6, z + fz * 9, x, y + 1.0, z], 40];
          r.mid = [[x + fx * 20, y + 5, z + fz * 20, x, y + 1.5, z], 40];
        }
        return r;
      }, [time, cam, fov]);
      M[name] = { seated: shots.seated };
      for (const k of ['wide', 'mid', 'near']) {
        if (!shots[k]) continue;
        const figures = await p.evaluate(([c, f]) => window.__shoot(c, f), shots[k]);
        await p.screenshot({ path: join(out, `${name}-${k}.jpg`), quality: 90 });
        M[name][k] = { cam: shots[k][0].map((v) => +v.toFixed(2)), fov: shots[k][1], figures };
      }
      if (shots.near) {
        await p.evaluate(() => {
          const H = __crowds.host, R = H.renderer, upd = R.update.bind(R), T = window.__trial;
          const id = () => new Map((T?.list?.() ?? []).map((e) => [e.uid, e]));
          const st = (window.__rise = { on: false, t: 20, before: null, moved: new Set() });
          R.update = (b, f) => {
            const keep = [];
            for (let i = 0; i < b.count; i++) {
              if (!st.on || b.uid[i] % 2 || ![20, 22, 24, 27].includes(b.clip[i])) continue;
              keep.push([i, b.clip[i], b.x[i], b.z[i]]);
              b.clip[i] = 15; b.x[i] -= Math.sin(b.heading[i]) * 0.3; b.z[i] -= Math.cos(b.heading[i]) * 0.3; st.moved.add(b.uid[i]);
            }
            try { upd(b, f); } finally { for (const [i, c, x, z] of keep) { b.clip[i] = c; b.x[i] = x; b.z[i] = z; } }
          };
          st.step = (n) => { for (let i = 0; i < n; i++) { st.t += 1 / 30; H.draw(st.t, 1 / 30); } __game.render(8); };
          st.step(30); st.before = id();
          st.report = () => {
            let same = 0, other = 0, stayed = 0;
            for (const [u, e] of id()) {
              const o = st.before.get(u);
              if (!o || !st.moved.has(u)) continue;
              if (o.id === e.id) stayed++; else if (o.person && o.person === e.person && o.col === e.col) same++; else other++;
            }
            return { risenBefore: st.risen0, risenAfter: T?.risen, stoodAsSamePerson: same, changedPerson: other, stayedSeated: stayed };
          };
          st.risen0 = T?.risen;
        });
        await p.screenshot({ path: join(out, `${name}-seated.jpg`), quality: 90 });
        await p.evaluate(() => { __rise.on = true; __rise.step(6); });
        await p.screenshot({ path: join(out, `${name}-rising.jpg`), quality: 90 });
        await p.evaluate(() => __rise.step(40));
        await p.screenshot({ path: join(out, `${name}-standing.jpg`), quality: 90 });
        M[name].rise = await p.evaluate(() => __rise.report());
      }
      console.log(name, JSON.stringify(M[name]));
    }
    await p.close();
  }
} finally {
  writeFileSync(join(out, 'views.json'), JSON.stringify(M, null, 1));
  await browser.close(); server?.kill();
}
