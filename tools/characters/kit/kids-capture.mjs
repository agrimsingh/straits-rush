// Photographs child slots in race crowds with stand-ins off (before) and on (after), on the same frozen frame.
//   node tools/characters/kit/kids-capture.mjs --out out/kids [--only name,name] [--views views.json] [--url ...]
// Without --views it picks a child near each shared spectator view and records the cameras in views.json.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const VIEWS = [
  ['marina-bend-day', 'marina-night', 15, [451.2, 6.5, -750.5, 433, 3.2, -757.9], 57.9],
  ['marina-stand-day', 'marina-night', 15, [650, 6.2, -745, 622, 9, -764], 50],
  ['southbridge-day', 'chinatown-sprint', 10, [-838.8, 6.5, 57.1, -848.7, 3.2, 74.2], 58.4],
  ['chinatown-turn-night', 'chinatown-sprint', 19.3, [-995.8, 6.5, 74.8, -1015.5, 3.1, 74.4], 58.4],
  ['merchant-late', 'river-run', 17.8, [-805.4, 6.5, -502.8, -818.4, 3.2, -517.7], 58.4],
  ['grove-day', 'supertree-loop', 15, [1247.4, 7.3, 95.5, 1237.0, 4.0, 112.3], 57.8],
  ['meadows-day', 'skyline-glide', 16, [129.9, 6.5, 698.3, 135.2, 3.2, 717.3], 57.8],
];
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'out/kids')), only = arg('only')?.split(',');
const fixed = arg('views') ? JSON.parse(readFileSync(arg('views'), 'utf8')) : {};
const views = VIEWS.filter((v) => !only || only.includes(v[0]));
mkdirSync(out, { recursive: true });

let url = arg('url'), server;
if (!url) {
  const port = 5400 + Math.floor(Math.random() * 300);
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
    const mine = views.filter((v) => v[1] === track);
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if (/trial spectators|shader/i.test(m.text())) console.error('[page]', m.text().slice(0, 800)); });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${mine[0][2]}&trialKids=0&${arg('query', '')}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    await p.evaluate(async () => {
      const g = window.__game; await g.ready; await g.settle();
      window.__quiet = (n) => {
        const sv = g.ctx.services, pipe = sv.get('pipeline');
        if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
        try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
      };
    });
    for (const [name, , time, cam, fov] of mine) {
      const shots = await p.evaluate(async ([time, cam, fov, given, seatedOnly]) => {
        const g = window.__game, rt = g.ctx.race.track;
        const { supported, seated } = await import('/src/characters/trial/r2/cast.ts');
        g.clearCamera();
        await g.setEnv({ time, weather: 'clear' });
        const dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
        const at = { x: cam[0] + fx * 6, y: cam[1] - 2.5, z: cam[2] + fz * 6 }, q = rt.project(at);
        await g.teleport({ x: at.x, y: q.center.y, z: at.z, heading: Math.atan2(-fx, -fz) });
        g.setInput({});
        const R = g.ctx.race;
        for (let k = 0; k < R.sim.karts.length; k++) if (k !== R.focus) {
          const back = q.s - 60 - k * 6;
          await g.teleport({ s: rt.loop ? (back + rt.length) % rt.length : Math.max(back, 0) < 5 ? Math.min(rt.length - 5, q.s + 400 + k * 6) : back }, k, false);
          g.setInput({}, k);
        }
        await g.setCamera(cam, true, fov);
        window.__quiet(2); await g.settle();
        window.__crowds.rewarm();
        window.__quiet(40); await g.settle();
        window.__quiet(20);
        if (given) return given;
        const b = window.__crowds.sim.buf, C = g.ctx.camera, v = C.position.clone();
        let best = -1, bs = -1e9;
        for (let i = 0; i < b.count; i++) {
          if (b.body[i] !== 2 || b.fade[i] < 0.9 || b.speed[i] > 0.05 || !(b.zone[i] > 0) || !supported(b, i) || (seatedOnly && !seated(b, i))) continue;
          const d = Math.hypot(b.x[i] - cam[0], b.z[i] - cam[2]);
          v.set(b.x[i], b.y[i] + 1, b.z[i]).project(C);
          if (Math.abs(v.x) > 0.95 || v.z > 1 || d > 60) continue;
          const ux = (cam[0] - b.x[i]) / d, uz = (cam[2] - b.z[i]) / d;
          let n = 0, block = 0, kin = 0;
          for (let j = 0; j < b.count; j++) {
            const ex = b.x[j] - b.x[i], ez = b.z[j] - b.z[i];
            if (j === i || Math.abs(ex) > 4 || Math.abs(ez) > 4) continue;
            n++; if (b.body[j] === 2) kin++;
            const ahead = ex * ux + ez * uz;
            if (ahead > 0.3 && Math.abs(ex * uz - ez * ux) < 1) block++;
          }
          const sc = Math.min(n, 8) + Math.min(kin, 2) * 2 - block * 5 - d * 0.25 - (seatedOnly ? b.y[i] * 2 : 0);
          if (sc > bs) { bs = sc; best = i; }
        }
        const r = { chase: [cam, fov] };
        if (best < 0) return r;
        const x = b.x[best], y = b.y[best], z = b.z[best], D = Math.hypot(cam[0] - x, cam[2] - z), ux = (cam[0] - x) / D, uz = (cam[2] - z) / D;
        const f = (a) => a.map((n) => +n.toFixed(2)), k = Math.min(D, seatedOnly ? 8 : 5.5);
        r.mid = [f([cam[0], cam[1], cam[2], x, y + 1, z]), +Math.min(50, 2 * Math.atan(2.4 / D) * 57.3).toFixed(1)];
        // Stay on the sight line from the chase camera, which is usually clear.
        const e = k / D;
        r.near = [f([x + ux * k, y + 1 + (cam[1] - y - 1) * Math.max(e, 0.5), z + uz * k, x, y + 1.0, z]), 40];
        return r;
      }, [time, cam, fov, fixed[name]?.shots ?? null, name.includes('stand')]);
      M[name] = { track, time, shots, counts: {} };
      for (const [k, [cc, cf]] of Object.entries(shots)) {
        await p.evaluate(async ([cc, cf]) => { await __game.setCamera(cc, true, cf); window.__quiet(10); await __game.settle(); for (let i = 0; i < 3; i++) __game.step(1 / 30); }, [cc, cf]);
        M[name].counts[k] = {};
        for (const m of ['before', 'after']) {
          M[name].counts[k][m] = await p.evaluate((m) => {
            const T = window.__trial, H = __crowds.host, b = __crowds.sim.buf, cam = __game.ctx.camera, v = cam.position.clone();
            T.kids = m === 'after';
            H.draw(5, 2); H.draw(5, 1 / 30);
            try { __game.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
            __game.render(12);
            let kids = 0; const at = [];
            for (let i = 0; i < b.count; i++) {
              if (b.body[i] !== 2 || b.fade[i] < 0.3) continue;
              v.set(b.x[i], b.y[i] + 0.8, b.z[i]).project(cam);
              if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1) { kids++; at.push([Math.round((v.x + 1) * 640), Math.round((1 - v.y) * 360), +Math.hypot(b.x[i] - cam.position.x, b.z[i] - cam.position.z).toFixed(1)]); }
            }
            const s = H.renderer.stats();
            return { people: b.count, kidsInFrame: kids, kidsDrawn: T.kidsDrawn, figures: T.figures, visible: s.visible, triangles: s.triangles, draws: s.draws, textureMB: T.textureMB, ...(m === 'after' ? { at: at.sort((a, c) => a[2] - c[2]).slice(0, 8) } : {}) };
          }, m);
          await p.screenshot({ path: join(out, `${name}-${k}-${m}.jpg`), quality: 92 });
        }
      }
      console.log(name, Object.entries(M[name].counts).map(([k, c]) => `${k}: ${c.after.kidsDrawn} drawn, visible ${c.before.visible}/${c.after.visible}`).join('; '));
      writeFileSync(join(out, 'views.json'), JSON.stringify(M, null, 1));
    }
    await p.close();
  }
} finally {
  await browser.close(); server?.kill();
}
