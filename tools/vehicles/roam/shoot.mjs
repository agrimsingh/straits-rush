// Capture free-roam markers in the real city and save labelled sheets.
//   node tools/vehicles/roam/shoot.mjs [--url=http://127.0.0.1:5173] [--times=15:00,21:00] [--groups=world,states,run,cues] [--only=kiosk,gate] [--out=out/roam] [--video=8]
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/roam')), prefix = arg('prefix', '');
mkdirSync(out, { recursive: true });
let url = arg('url'), server;
if (!url) {
  const port = 5700 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ff = (...a) => spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2500)); code = 1; } });
  await page.goto(`${url}/?manual=1&mode=freeroam&hud=0&quality=medium&time=15:00`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
  await page.evaluate(() => {
    const g = window.__game, sim = g.sim, F = sim.services.freeroam, k = sim.karts[F.kart];
    g.setHud(false);
    const run = (s, inp = {}) => { g.setInput(inp); for (let i = 0; i < Math.round(s * 30); i++) g.step(1 / 30); };
    const hd = (x, z) => Math.atan2(-x, -z);
    // Point `back` metres behind p and `side` to its right.
    const off = (p, h, back, side = 0, up = 0) => ({ x: p.x + Math.sin(h) * back + Math.cos(h) * side, y: (p.y ?? 4) + up, z: p.z + Math.cos(h) * back - Math.sin(h) * side });
    const go = async (p, h, back) => { g.clearCamera(); const q = off(p, h, back, 0, 0.1); await g.teleport({ ...q, heading: h }); run(0.6); };
    const cam = (p, h, back, side, up, tx = 0, ty = 2, fov = 50) => g.setCamera({ pos: off(p, h, back, side, up), target: off(p, h, 0, tx, ty), fov }, false);
    // A heading whose approach stays on open road.
    const approach = (p, len) => {
      let best = 0, score = -1;
      for (let i = 0; i < 16; i++) {
        const h = (i / 16) * Math.PI * 2; let n = 0;
        for (let d = 4; d <= len; d += 4) { const q = off(p, h, d, 0, 0.5), hit = sim.track.groundAt(q, 2); if (!hit || sim.track.wallAt(q, 1.5) || Math.abs(hit.y - (p.y ?? 4)) > 1.5) break; n += hit.surface === 'asphalt' ? 2 : 0.2; }
        if (n > score) { score = n; best = h; }
      }
      return best;
    };
    const live = (type) => sim.entities.filter((e) => e.alive && e.type === type);
    const begin = async (id) => { F.quit(); g.clearCamera(); const s = F.errand(id).start; await g.teleport({ x: s.x, y: (s.y ?? 4) + 0.1, z: s.z, heading: F.headingFor(F.errand(id)) }); F.start(id); await g.teleport({ ...k.pos, heading: k.heading }); run(3.3); return F.errand(id).objective; };
    const E = (id) => F.errand(id), S = E('five_foot_slalom').start;
    const entry = F.entries[0], eh = hd(entry.x - entry.exit.x, entry.z - entry.exit.z);
    const card = F.collectibles.find((c) => c.id === 'pc_bridge') ?? F.collectibles[0];
    const grade = async (gr, found = true) => { F.quit(); const s = F.progress.of('five_foot_slalom'); s.grade = gr; s.found = found; run(0.4); };
    const cases = {
      'start-chase': async () => { await grade(null); await go(S, S.heading, 22); },
      // Look back at a start from along its own route.
      'start-far': async () => { await grade(null); const e = E('gantry_gates'), p = e.objective.gates[1]; await go(p, hd(e.start.x - p.x, e.start.z - p.z), 0); },
      'entry-chase': async () => { F.quit(); await go(entry, eh, 32); },
      'entry-34': async () => { F.quit(); await go(entry, eh, 40); await cam(entry, eh, 24, 5, 3.5, 0, 4); },
      'card-chase': async () => { F.quit(); await go(card, 0, 14); await go(card, approach(card, 16), 13); },
      'card-close': async () => { await cases['card-chase'](); await cam(card, k.heading, 4.2, 0.6, 1.9, 0, 1.5, 45); },
      'kiosk-found': async () => { await grade(null); await go(S, S.heading, 16); await cam(S, S.heading, 6, 1.5, 2.8, 5.5, 2.7); },
      'kiosk-pass': async () => { await cases['kiosk-found'](); await grade('pass'); },
      'kiosk-gold': async () => { await cases['kiosk-found'](); await grade('gold'); },
      'kiosk-new': async () => {
        await cases['kiosk-found']();
        const e = sim.entities.find((e) => e.alive && e.data.ref === 'five_foot_slalom');
        Object.defineProperty(e.data, 'found', { get: () => false, set: () => {}, configurable: true }); run(0.2);
        window.__undo = () => Object.defineProperty(e.data, 'found', { value: true, writable: true, enumerable: true, configurable: true });
      },
      'start-inside': async () => { await grade(null); await go(S, S.heading, 2); },
      'entry-inside': async () => { F.quit(); await go(entry, eh, 6); },
      gates: async () => { await begin('gantry_gates'); },
      'gate-near': async () => { const o = await begin('gantry_gates'); const e = sim.entities.find((e) => e.alive && e.type === 'errandGate' && e.data.next); await go(o.gates[0], e.heading, 20); },
      'gate-last': async () => { const o = await begin('gantry_gates'); const n = o.gates.length; for (let i = 0; i < n - 1; i++) { await g.teleport({ ...o.gates[i], y: (o.gates[i].y ?? 4) + 0.1 }, F.kart, false); run(0.1); } const e = sim.entities.find((e) => e.alive && e.type === 'errandGate'); await go(e.pos, e.heading, 24); },
      pickups: async () => { const o = await begin('bayfront_run'); const s = E('bayfront_run').start, p = o.points[0]; await go(p, hd(p.x - s.x, p.z - s.z), 12); },
      'pickup-close': async () => { const o = await begin('bayfront_run'); const s = E('bayfront_run').start, p = o.points[0], h = hd(p.x - s.x, p.z - s.z); await go(p, h, 12); await cam(p, h, 3.2, 1, 1.9, 0, 1.2, 45); },
      goal: async () => { const o = await begin('kopi_delivery'); const s = E('kopi_delivery').start; await go(o.goal, hd(o.goal.x - s.x, o.goal.z - s.z), 28); },
      'goal-far': async () => { await begin('merchant_dash'); },
      area: async () => { const o = await begin('open_lot_drift'); await go({ ...o.area, x: o.area.x + o.area.radius - 28 }, -Math.PI / 2, 0); },
      'area-high': async () => { const o = await begin('open_lot_drift'); await cam(o.area, 0.5, o.area.radius + 40, 0, 110, 0, 0, 60); },
      zones: async () => { const o = await begin('chope_patrol'); const z = o.zones[0]; await go(z, approach(z, 24), 24); },
      'zone-fill': async () => { const o = await begin('chope_patrol'); const z = o.zones[0]; await go(z, approach(z, 8), 8); run(0.8); },
      'zone-high': async () => { await cases['zone-fill'](); const z = live('errandZone')[0].pos; await cam(z, k.heading, 30, 10, 28, 0, 0, 55); },
      'shadow-out': async () => { await begin('last_ride'); const e = live('errandTarget')[0]; await go(e.pos, e.heading, 32); },
      'shadow-in': async () => { await begin('last_ride'); const e = live('errandTarget')[0]; await go(e.pos, e.heading, 12); for (let i = 0; i < 20; i++) { await g.teleport({ ...off(e.pos, e.heading, 12, 0, 0.1), heading: e.heading }, F.kart, false); run(0.15); } },
      'shadow-high': async () => { await cases['shadow-in'](); const e = live('errandTarget')[0]; await cam(e.pos, e.heading, 34, 0, 16, 0, 0, 65); },
      chase: async () => { await begin('courier_chase'); const e = live('errandTarget')[0]; await go(e.pos, e.heading, 22); },
      'chase-burst': async () => { await begin('courier_chase'); const e = live('errandTarget')[0]; await g.teleport({ ...off(e.pos, e.heading, 2, 0, 0.1), heading: e.heading }, F.kart, false); run(0.7, { throttle: 1 }); },
      'chase-burst-side': async () => { await cases['chase-burst'](); const e = live('errandTarget')[0]; await cam(e.pos, e.heading, 5, 3.5, 1.6, 0, 0.6, 50); },
    };
    window.__case = async (c) => {
      window.__undo?.(); window.__undo = null;
      await cases[c](); run(0.1);
      const tg = live('errandTarget')[0];
      return { c, target: tg && { inside: tg.data.inside, burst: tg.data.burst }, stats: g.services.get('roamViews')?.stats(), err: g.getState().errors };
    };
    window.__clip = async () => { const o = await begin('gantry_gates'); await go(o.gates[0], live('errandGate')[0].heading, 40); };
    window.__next = () => {
      const t = F.active?.target;
      let steer = 0;
      if (t) { const a = hd(t.x - k.pos.x, t.z - k.pos.z) - k.heading; steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a)) * 3)); }
      g.setInput({ throttle: 1, steer }); g.step(1 / 30);
      return g.screenshot('image/jpeg');
    };
    window.__grab = async (label) => {
      const im = new Image(); im.src = g.screenshot('image/jpeg'); await im.decode();
      const cv = document.createElement('canvas'); cv.width = 800; cv.height = 450;
      const x = cv.getContext('2d'); x.drawImage(im, 0, 0, 800, 450);
      x.font = '600 20px sans-serif'; x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, x.measureText(label).width + 20, 32); x.fillStyle = '#fff'; x.fillText(label, 10, 23);
      return cv.toDataURL('image/jpeg', 0.92);
    };
  });
  const groups = { world: 'start-chase,start-far,entry-chase,entry-34,card-chase,card-close', states: 'kiosk-new,kiosk-found,kiosk-pass,kiosk-gold,start-inside,entry-inside', cues: 'zones,zone-fill,zone-high,shadow-out,shadow-in,shadow-high,chase,chase-burst,chase-burst-side', run: 'gates,gate-near,gate-last,pickups,pickup-close,goal,goal-far,area,area-high' };
  if (arg('groups')) for (const k in groups) if (!arg('groups').split(',').includes(k)) delete groups[k];
  if (arg('only')) { for (const k in groups) delete groups[k]; groups.pick = arg('only'); }
  for (const time of arg('times', '15:00,21:00').split(',')) {
    await page.evaluate((t) => window.__game.setEnv({ time: t, weather: 'clear' }), time);
    const tag = time.replace(':', ''), tmp = join(out, 'tmp'); mkdirSync(tmp, { recursive: true });
    const fresh = () => { rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp); };
    for (const [name, list] of Object.entries(groups)) {
      const cs = list.split(',');
      for (const [i, c] of cs.entries()) {
        const info = await page.evaluate((c) => window.__case(c), c);
        console.log(time, JSON.stringify(info));
        if (info.err.length) code = 1;
        save(join(tmp, `f${String(i).padStart(3, '0')}.jpg`), await page.evaluate((c) => window.__grab(c), c));
      }
      const cols = Math.min(3, cs.length);
      ff('-i', join(tmp, 'f%03d.jpg'), '-vf', `tile=${cols}x${Math.ceil(cs.length / cols)}`, '-frames:v', '1', '-q:v', '3', join(out, `${prefix}${name}-${tag}.jpg`));
      fresh();
    }
    if (arg('video')) {
      await page.evaluate(() => window.__clip());
      for (let i = 0; i < Number(arg('video')) * 30; i++) save(join(tmp, `f${String(i).padStart(3, '0')}.jpg`), await page.evaluate(() => window.__next()));
      ff('-framerate', '30', '-i', join(tmp, 'f%03d.jpg'), '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', join(out, `${prefix}clip-${tag}.mp4`));
    }
    rmSync(tmp, { recursive: true, force: true });
  }
} finally { await browser.close(); server?.kill(); }
process.exit(code);
