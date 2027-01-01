// Matched chase-camera captures of the richer effects tier.
//   node tools/vehicles/fxultra/pairs.mjs [--url=http://127.0.0.1:5173] [--track=marina-night] [--quality=ultra] [--times=15:00,20:30] [--only=drift,boost] [--out=out/ultra] [--prefix=new-] [--video=1] [--full=1] [--bench=1] [--sheets=name:a,b;name2:c] [--clip=case:frames,...]
//   --views=tools/vehicles/fxultra/refcams.json [--only=name,name] [--track=...] captures each fixed reference view of that track to <prefix><name>.jpg.
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/ultra')), prefix = arg('prefix', '');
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
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2000)); code = 1; } });
  await page.goto(`${url}/?manual=1&countdown=0&hud=0&karts=1&quality=${arg('quality', 'ultra')}&track=${arg('track', 'marina-night')}&time=15:00&${arg('query', '')}`, { timeout: 180000 });
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
  const found = await page.evaluate((hide) => {
    const g = window.__game, sim = g.sim, tr = sim.track, r = g.ctx.race, k = sim.karts[r.focus], def = tr.def;
    g.setHud(false);
    const root = r.root.getObjectByName('fx');
    if (hide) root.visible = false;
    const H = () => k.ext.handling;
    let water = -1, bend = 300, best = 0, dir = 1, off = null;
    for (let s = 0; s < tr.length; s += 5) {
      const m = tr.sampleAt(s);
      if (water < 0 && m.surface === 'water') water = s;
      if (s > 300 && s < Math.min(1200, tr.length - 100) && /asphalt|concrete|road|pav/.test(m.surface) && Math.abs(m.curvature) > best) { best = Math.abs(m.curvature); bend = s; dir = Math.sign(m.curvature); }
      if (!off && s > 100) for (let l = -40; l <= 40; l += 4) {
        const ok = (q) => { const h = tr.groundAt(tr.pointAt(q, l), 3); return h && (/grass|dirt|sand/.test(h.surface) || h.offroad > 0.3) && h.offroad > 0 && Math.abs(h.y - tr.pointAt(q, 0).y) < 1.5; };
        if (ok(s) && ok(s + 8)) { off = { s, l }; break; }
      }
    }
    // A straight stretch away from the bend.
    // Prefer a stretch clear of item boxes and boost pads.
    const busy = [...(def.pickups ?? []).filter((q) => q.kind === 'itemBox').map((q) => q.pos), ...(def.boostPads ?? []).map((q) => q.shape.box?.center ?? tr.pointAt(q.shape.sStart ?? 0, 0))];
    let road = -1;
    for (const clear of [true, false]) for (let s = 150; road < 0 && s < tr.length - 100; s += 10) {
      if (Math.abs(s - bend) < 150 || ![0, 20, 40, 60, 80].every((d) => { const m = tr.sampleAt(s + d); return /asphalt|concrete|road|pav/.test(m.surface) && Math.abs(m.curvature) < 0.004; })) continue;
      const mid = tr.pointAt(s + 40, 0);
      if (clear && (def.rails ?? []).some((r) => r.points.some((q) => Math.hypot(q.x - mid.x, q.z - mid.z) < 45))) continue;
      if (!clear || busy.every((q) => Math.hypot(q.x - mid.x, q.z - mid.z) > 50)) road = s;
    }
    if (road < 0) road = 120;
    // Drive along a shortcut where the loose ground is on one.
    let cut = null;
    for (const c of def.shortcuts ?? []) {
      const P = c.points;
      for (let i = 0; !cut && i < P.length - 1; i++) {
        const h = tr.groundAt(P[i], 3);
        if (!h || !(h.offroad > 0.3)) continue;
        const j = P.findIndex((q, n) => n > i && Math.hypot(q.x - P[i].x, q.z - P[i].z) > 10);
        if (j > 0) cut = { p: P[i], heading: Math.atan2(P[i].x - P[j].x, P[i].z - P[j].z) };
      }
    }
    let drive = () => ({ throttle: 1 });
    // Drain the GPU queue now and then; a long backlog of frames can trip the driver watchdog.
    const gl0 = g.ctx.renderer.getContext(), px0 = new Uint8Array(4);
    let queued = 0;
    const advance = (dt) => { g.step(dt); if (++queued % 4 === 0) gl0.readPixels(0, 0, 1, 1, gl0.RGBA, gl0.UNSIGNED_BYTE, px0); };
    const step = (inp) => { g.setInput(inp ?? drive()); advance(1 / 30); };
    const run = (sec, inp = { throttle: 1 }) => { for (let i = 0; i < Math.round(sec * 30); i++) step(inp); };
    const until = (f, max = 90, inp) => { for (let i = 0; i < max && !f(); i++) step(inp); return f(); };
    const put = async (p, heading, speed = 24) => {
      g.clearCamera(); drive = () => ({ throttle: 1 });
      await g.teleport({ x: p.x, y: p.y + 0.05, z: p.z, heading });
      k.speed = speed; step(); k.speed = speed;
    };
    const go = (s, l = 0, speed = 24, turn = 0, up = 0) => { const p = tr.pointAt(s, l); return put({ x: p.x, y: p.y + up, z: p.z }, tr.sampleAt(s).heading + turn, speed); };
    const view = (x, y, z, ty = 0.5, tz = 1, fov = 50) => {
      const c = Math.cos(k.heading), s = Math.sin(k.heading), p = k.pos;
      const at = (a, b, d) => ({ x: p.x + c * a + s * d, y: p.y + b, z: p.z - s * a + c * d });
      return g.setCamera({ pos: at(x, y, z), target: at(0, ty, tz), fov }, false);
    };
    const steer = { throttle: 1, steer: 0.25 * dir, drift: true };
    const boost = (source, level = 0) => sim.controller.applyBoost(k, { source, level, duration: 2, power: 1 }, r.api);
    const charge = async (l, after = 0.6) => {
      await go(bend - 30, -dir * 3);
      until(() => k.drift.active, 30, { throttle: 1, steer: 0.8 * dir, drift: true });
      H().charge = [0, 0.85, 1.8, 2.75][l] - 0.02; drive = () => steer; run(after, steer);
    };
    const cases = {
      drift: async () => { await go(bend - 30, -dir * 3); until(() => k.drift.active, 30, { throttle: 1, steer: 0.8 * dir, drift: true }); drive = () => steer; run(0.7, steer); },
      skid: async () => { await cases.drift(); run(0.6, steer); const b = tr.pointAt(k.s - 22, 0); await g.setCamera({ pos: { x: b.x, y: b.y + 4, z: b.z }, target: { ...k.pos }, fov: 55 }, false); },
      offroad: async () => { if (cut) await put(cut.p, cut.heading, 18); else await go(off.s, off.l, 18); run(0.8); },
      impact: async () => { const hw = tr.sampleAt(road).halfWidth; await go(road, hw - 4, 26, 0.6); until(() => H().wallTime > 0, 60); run(0.1); },
      scrape: async () => { const hw = tr.sampleAt(road).halfWidth; await go(road, hw - 3, 26, 0.3); drive = () => ({ throttle: 1, steer: 0.3 }); until(() => H().wallTime > 0, 60); run(0.4, drive()); },
      lamp: async () => { await go(road); run(1.6, { throttle: 0.6 }); },
      'lamp-wall': async () => { const hw = tr.sampleAt(road).halfWidth; await go(road, hw - 5, 6, 0.8); run(0.5, { throttle: 0.2 }); },
      rescue: async () => { await go(bend - 60); run(0.4); until(() => k.mode === 'respawn', 90, { respawn: true }); drive = () => ({}); run(1.4, {}); },
      wet: async () => { await g.setEnv({ weather: 'rain' }); await go(road); run(0.8); },
      water: async () => { await go(water + 60); run(1); },
      slide: async () => { await go(water + 60); run(0.3); run(0.3, { throttle: 1, steer: 0.7 }); run(0.4, { throttle: 1, steer: -1 }); },
      splash: async () => { await go(water + 70, 0, 20, 0, 4); const t0 = H().ext.waterSplashTick ?? -1; until(() => ((H().ext.waterSplashTick ?? -1) !== t0 && k.surface === 'water') || k.mode === 'water', 60); run(0.2); },
      rail: async (hold = 0.5) => {
        for (const q of def.rails ?? []) {
          const [a, b] = q.points, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
          await put({ x: a.x + (dx / l) * 2, y: a.y + 0.6, z: a.z + (dz / l) * 2 }, Math.atan2(-dx, -dz));
          if (until(() => k.mode === 'rail', 20)) { run(hold); return; }
        }
      },
      wall: async () => {
        const z = (def.wallRides ?? [])[0]; if (!z) return;
        const sd = z.side === 'left' ? 1 : -1;
        const ramp = (def.ramps ?? []).map((q) => q.shape).find((q) => Math.abs(q.sEnd - z.shape.sStart) < 40);
        const s0 = ramp ? ramp.sEnd : z.shape.sStart, l0 = ramp ? (ramp.lateralMin + ramp.lateralMax) / 2 : sd * (tr.sampleAt(s0).halfWidth - 3);
        for (const turn of [0, 0.15, 0.3]) {
          await go(s0 - 20, l0, 28);
          until(() => k.mode === 'air', 60);
          H().heading += sd * turn; k.heading += sd * turn;
          if (until(() => k.mode === 'wall', 45, { throttle: 1, steer: sd * 0.5 })) { run(0.5); return; }
        }
      },
      glide: async () => {
        const q = (def.ramps ?? []).find((q) => q.glide)?.shape; if (!q) return;
        await go(q.sEnd - 30, (q.lateralMin + q.lateralMax) / 2, 28);
        until(() => k.mode === 'glide', 90);
        drive = () => ({ throttle: 1, steer: 0.6 });
        run(1.3, drive());
      },
      drive: async () => { await go(road); run(1.2); },
      brake: async () => { await go(road); run(0.8); drive = () => ({ brake: 1 }); run(0.3, drive()); },
      boost: async () => { await go(road); run(0.4); boost('item'); run(0.5); },
      pad: async () => { await go(road); run(0.4); boost('pad'); run(0.5); },
      ignite: async () => { await go(road); run(0.4); boost('drift', 3); run(0.1); },
      'boost-side': async () => { await cases.boost(); await view(3.6, 0.9, 3.2, 0.35, 1.2, 40); },
      spark: async () => { await charge(1); },
      flare: async () => { await charge(2); },
      release: async () => { await go(road); run(0.4); boost('drift', 3); run(0.5); },
      surge: async () => { await charge(3); },
      'clip-boost': async () => { await go(road); run(0.4); boost('item'); },
      'clip-surge': async () => { await charge(3, 0); },
      'clip-spark': async () => { await charge(1, 0); },
      'clip-flare': async () => { await charge(2, 0); },
      'clip-drift': async () => { await go(bend - 30, -dir * 3); until(() => k.drift.active, 30, { throttle: 1, steer: 0.8 * dir, drift: true }); drive = () => steer; },
      'clip-rail': async () => { await cases.rail(0); },
      'glide-side': async () => { await cases.glide(); await view(4.5, 5, 6.5, 1.6, 2.5, 55); },
      'rail-side': async () => { await cases.rail(); await view(3.5, 1.4, 5, 0.2, 1.5, 55); },
    };
    window.__case = async (c, cam) => {
      if (c !== 'wet' && window.__wet) { await g.setEnv({ weather: 'clear' }); window.__wet = false; }
      if (c === 'wet') window.__wet = true;
      // Let the previous case's particles die out away from the staged spots.
      await go(40, 0, 0); g.setInput({}); for (let i = 0; i < 8; i++) advance(0.25);
      await cases[c]();
      if (cam) { await view(...cam); step(); step(); }
      const inst = {};
      for (const m of root.children) if (m.visible) inst[m.name] = m.geometry.isInstancedBufferGeometry ? m.geometry.instanceCount : m.geometry.drawRange.count / 6;
      return { c, mode: k.mode, surface: k.surface, speed: Math.round(k.speed), wet: +g.ctx.env.wetness.toFixed(2), inst, err: g.getState().errors };
    };
    window.__bench = (n) => {
      const gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      sync(); const t0 = performance.now();
      for (let i = 0; i < n; i++) { g.setInput(drive()); g.step(1 / 30); }
      sync(); return (performance.now() - t0) / n;
    };
    window.__next = () => { step(); return g.screenshot('image/jpeg'); };
    window.__grab = async (label, full) => {
      const im = new Image(); im.src = g.screenshot('image/jpeg'); await im.decode();
      const cv = document.createElement('canvas'); cv.width = 800; cv.height = 450;
      const x = cv.getContext('2d'); const W = im.width, Hh = im.height;
      if (full || /side|drive|lamp/.test(label)) x.drawImage(im, 0, 0, 800, 450); else x.drawImage(im, W * 0.15, Hh * 0.3, W * 0.7, Hh * 0.7, 0, 0, 800, 450);
      x.font = '600 18px sans-serif'; x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, x.measureText(label).width + 18, 28); x.fillStyle = '#fff'; x.fillText(label, 9, 20);
      return cv.toDataURL('image/jpeg', 0.92);
    };
    return { water, bend, off: !!off || !!cut, road, rail: !!def.rails?.length, wall: !!def.wallRides?.length, glide: !!(def.ramps ?? []).some((q) => q.glide) };
  }, !!arg('hide'));
  console.log(JSON.stringify(found));
  const has = (c) => /water|splash/.test(c) ? found.water >= 0 : c === 'offroad' ? found.off : /rail/.test(c) ? found.rail : c === 'wall' ? found.wall : /glide/.test(c) ? found.glide : true;
  const list = arg('only', 'drive,drift,boost,surge,pad,impact,scrape,offroad,water,splash,rail,wet').split(',').filter(has);
  const groups = list[0] === 'none' ? {} : { [arg('name', arg('track', 'marina-night'))]: list };
  const tmp = join(out, `tmp-${process.pid}`);
  const fresh = () => { rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp); };
  const fr = (i) => join(tmp, `f${String(i).padStart(3, '0')}.jpg`);
  if (arg('views')) {
    const only = arg('only')?.split(',');
    for (const v of JSON.parse(readFileSync(arg('views'), 'utf8'))) {
      if (v.track !== arg('track', 'marina-night') || (only && !only.includes(v.name))) continue;
      await page.evaluate((t) => window.__game.setEnv({ time: t, weather: 'clear' }), v.time);
      await page.evaluate(() => { window.__wet = false; });
      const info = await page.evaluate(([c, cam]) => window.__case(c, cam), [v.case, v.cam]);
      console.log(v.name, JSON.stringify(info));
      if (info.err.length) code = 1;
      save(join(out, `${prefix}${v.name}.jpg`), await page.evaluate(() => window.__game.screenshot('image/jpeg')));
    }
  }
  // --sheets=name:case,case;name2:case,case captures several sheets in one page load, also after --views.
  const sheets = arg('sheets')?.split(';').map((s) => [s.split(':')[0], s.split(':')[1].split(',').filter(has)]);
  if (sheets) { for (const k of Object.keys(groups)) delete groups[k]; Object.assign(groups, Object.fromEntries(sheets)); }
  for (const time of arg('views') && !sheets ? [] : arg('times', '15:00,20:30').split(',')) {
    await page.evaluate((t) => window.__game.setEnv({ time: t, weather: 'clear' }), time);
    const tag = time.replace(':', '');
    for (const [name, list] of Object.entries(groups)) {
      fresh();
      const cs = list;
      for (const [i, c] of cs.entries()) {
        const info = await page.evaluate((c) => window.__case(c), c);
        console.log(time, JSON.stringify(info));
        if (info.err.length) code = 1;
        save(fr(i), await page.evaluate(([c, f]) => window.__grab(c, f), [c, !!arg('full')]));
        if (arg('bench')) console.log(`bench ${c} ${(await page.evaluate(() => window.__bench(20))).toFixed(1)} ms`);
      }
      const cols = Math.min(3, cs.length);
      ff('-i', join(tmp, 'f%03d.jpg'), '-vf', `tile=${cols}x${Math.ceil(cs.length / cols)}`, '-frames:v', '1', '-q:v', '3', join(out, `${prefix}${name}-${tag}.jpg`));
    }
    if (arg('video')) {
      fresh(); let n = 0;
      // --clip=case:frames,case:frames picks the shots.
      const shots = arg('clip') ? arg('clip').split(',').map((s) => [s.split(':')[0], +s.split(':')[1]]) : [['clip-surge', 45], ['clip-boost', 45], ['impact', 20], ['offroad', 40], ['water', 40], ['clip-rail', 35]];
      for (const [c, len] of shots.filter(([c]) => has(c))) {
        await page.evaluate((c) => window.__case(c), c);
        for (let i = 0; i < len; i++) save(fr(n++), await page.evaluate(() => window.__next()));
      }
      ff('-framerate', '30', '-i', join(tmp, 'f%03d.jpg'), '-vf', 'scale=1280:720:in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', join(out, `${prefix}${arg('name', arg('track', 'marina-night'))}-clip-${tag}.mp4`));
    }
  }
  rmSync(tmp, { recursive: true, force: true });
} finally { await browser.close(); server?.kill(); }
process.exit(code);
