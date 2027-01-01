// Matched in-race captures of surface effects, including rails, wall rides and gliding.
//   node tools/vehicles/fxsurface/pairs.mjs [--url=http://127.0.0.1:5173] [--times=15:00,19:30] [--groups=ground,moves] [--only=water,rail] [--out=out/surface] [--prefix=new-] [--video=1] (--only=none for clips only) [--hide=1] [--quality=medium] [--fill=1]
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/surface')), prefix = arg('prefix', '');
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
// Screen coverage of the fx batches, in fractions of the frame, estimated from their buffers.
function fill(root, cam) {
  const e = cam.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14];
  const pm = cam.projectionMatrix.elements, k = (pm[0] * pm[5]) / 4;
  const out = { lit: 0, glow: 0, decals: 0, trails: 0 };
  const depth = (x, y, z) => -((x - cx) * e[8] + (y - cy) * e[9] + (z - cz) * e[10]);
  for (const m of root.children) {
    if (!m.visible) continue;
    const key = m.name.slice(3);
    if (!(key in out)) continue;
    const g = m.geometry;
    if (g.isInstancedBufferGeometry) {
      const a = g.attributes.iPos.data.array;
      for (let i = 0; i < g.instanceCount; i++) {
        const o = i * 24, dx = cx - a[o], dy = cy - a[o + 1], dz = cz - a[o + 2], d = Math.max(0.3, Math.hypot(dx, dy, dz));
        if (depth(a[o], a[o + 1], a[o + 2]) < 0.2) continue;
        const code = a[o + 7], sh = code >> 2, mode = code & 3;
        const vap = key === 'lit' && (sh === 4 || sh === 5 || sh >= 20);
        let hw = a[o + 3] / 2;
        if (vap) hw = Math.min(hw, Math.max(d * 0.4, 0.6));
        let area = 4 * hw * hw * a[o + 15];
        if (mode === 1 || mode === 2) {
          const x = a[o + 4], y = a[o + 5], z = a[o + 6], t = (x * dx + y * dy + z * dz) / d;
          const len = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t));
          area = 2 * hw * (len + (mode === 1 ? 2 * hw : 0));
        }
        out[key] += Math.min(1, (area * k) / (d * d));
      }
    } else {
      const a = g.attributes.position.data.array, n = g.drawRange.count / 6;
      for (let i = 0; i < n; i++) {
        const o = i * 76, p = o + 38;
        const sx = a[p] - a[o], sy = a[p + 1] - a[o + 1], sz = a[p + 2] - a[o + 2], L = Math.hypot(sx, sy, sz);
        const mx = a[o] + sx / 2, my = a[o + 1] + sy / 2, mz = a[o + 2] + sz / 2;
        if (L < 1e-5 || depth(mx, my, mz) < 0.2) continue;
        let vx = cx - mx, vy = cy - my, vz = cz - mz; const d = Math.max(0.3, Math.hypot(vx, vy, vz)); vx /= d; vy /= d; vz /= d;
        let area;
        if (a[o + 6] > 0) { const t = sx * vx + sy * vy + sz * vz; area = Math.sqrt(Math.max(0, L * L - t * t)) * (a[o + 6] + a[p + 6]); }
        else { const x = a[o + 3], y = a[o + 4], z = a[o + 5]; area = 2 * Math.abs((sy * z - sz * y) * vx + (sz * x - sx * z) * vy + (sx * y - sy * x) * vz); }
        out[key] += Math.min(1, (area * k) / (d * d));
      }
    }
  }
  return out;
}
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2000)); code = 1; } });
  await page.goto(`${url}/?manual=1&countdown=0&hud=0&karts=1&quality=${arg('quality', 'medium')}&time=15:00&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
  console.log(await page.evaluate((hide) => {
    const g = window.__game, sim = g.sim, tr = sim.track, r = g.ctx.race, k = sim.karts[r.focus], def = tr.def;
    g.setHud(false);
    const root = r.root.getObjectByName('fx');
    if (hide) root.visible = false;
    const H = () => k.ext.handling;
    let water = -1, bend = 300, best = 0, dir = 1, off = null;
    for (let s = 0; s < tr.length; s += 5) {
      const m = tr.sampleAt(s);
      if (water < 0 && m.surface === 'water') water = s;
      if (s > 300 && s < 1200 && m.surface === 'asphalt' && Math.abs(m.curvature) > best) { best = Math.abs(m.curvature); bend = s; dir = Math.sign(m.curvature); }
      if (!off && s > 100) for (let l = -40; l <= 40; l += 4) {
        const ok = (q) => { const h = tr.groundAt(tr.pointAt(q, l), 3); return h && (/grass|dirt|sand/.test(h.surface) || h.offroad > 0.3) && h.offroad > 0; };
        if (ok(s) && ok(s + 8)) { off = { s, l }; break; }
      }
    }
    // A straight stretch away from the bend.
    // Prefer a stretch clear of item boxes and boost pads.
    const busy = [...(def.pickups ?? []).filter((q) => q.kind === 'itemBox').map((q) => q.pos), ...(def.boostPads ?? []).map((q) => q.shape.box?.center ?? tr.pointAt(q.shape.sStart ?? 0, 0))];
    let road = -1;
    for (const clear of [true, false]) for (let s = 150; road < 0 && s < tr.length - 100; s += 10) {
      if (Math.abs(s - bend) < 150 || ![0, 20, 40, 60, 80].every((d) => { const m = tr.sampleAt(s + d); return m.surface === 'asphalt' && Math.abs(m.curvature) < 0.004; })) continue;
      const mid = tr.pointAt(s + 40, 0);
      if (clear && (def.rails ?? []).some((r) => r.points.some((q) => Math.hypot(q.x - mid.x, q.z - mid.z) < 60))) continue;
      if (!clear || busy.every((q) => Math.hypot(q.x - mid.x, q.z - mid.z) > 70)) road = s;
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
    const step = (inp) => { g.setInput(inp ?? drive()); g.step(1 / 30); };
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
      splash: async () => { await go(water + 70, 0, 20, 0, 4); const t0 = H().ext.waterSplashTick ?? -1; until(() => (H().ext.waterSplashTick ?? -1) !== t0 || k.mode === 'water', 60); run(0.2); },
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
      'clip-drift': async () => { await go(bend - 30, -dir * 3); until(() => k.drift.active, 30, { throttle: 1, steer: 0.8 * dir, drift: true }); drive = () => steer; },
      'clip-rail': async () => { await cases.rail(0); },
      'glide-side': async () => { await cases.glide(); await view(4.5, 5, 6.5, 1.6, 2.5, 55); },
      'rail-side': async () => { await cases.rail(); await view(3.5, 1.4, 5, 0.2, 1.5, 55); },
    };
    window.__case = async (c) => {
      if (c !== 'wet' && window.__wet) { await g.setEnv({ weather: 'clear' }); window.__wet = false; }
      if (c === 'wet') window.__wet = true;
      await cases[c]();
      const inst = {};
      for (const m of root.children) if (m.visible) inst[m.name] = m.geometry.isInstancedBufferGeometry ? m.geometry.instanceCount : m.geometry.drawRange.count / 6;
      return { c, mode: k.mode, surface: k.surface, speed: Math.round(k.speed), wet: +g.ctx.env.wetness.toFixed(2), inst, err: g.getState().errors };
    };
    window.__fill = (src, n) => {
      const f = new Function(`return (${src})`)(), sum = { lit: 0, glow: 0, decals: 0, trails: 0 };
      for (let i = 0; i < n; i++) { const r = f(root, g.ctx.camera); for (const q in sum) sum[q] += r[q] / n; step(); }
      return sum;
    };
    window.__next = () => { step(); return g.screenshot('image/jpeg'); };
    window.__grab = async (label) => {
      const im = new Image(); im.src = g.screenshot('image/jpeg'); await im.decode();
      const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360;
      const x = cv.getContext('2d'); if (/side|skid|glide|lamp|wall/.test(label)) x.drawImage(im, 0, 0, 640, 360); else x.drawImage(im, 160, 180, 960, 540, 0, 0, 640, 360);
      x.font = '600 18px sans-serif'; x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, x.measureText(label).width + 18, 28); x.fillStyle = '#fff'; x.fillText(label, 9, 20);
      return cv.toDataURL('image/jpeg', 0.92);
    };
    return JSON.stringify({ water, bend, off, road, cut: !!cut });
  }, !!arg('hide')));
  const groups = { ground: 'drift,skid,offroad,impact,scrape,lamp,lamp-wall,rescue,wet', moves: 'water,slide,splash,rail,rail-side,wall,glide,glide-side' };
  if (arg('groups')) for (const k in groups) if (!arg('groups').split(',').includes(k)) delete groups[k];
  if (arg('only')) { for (const k in groups) delete groups[k]; if (arg('only') !== 'none') groups.pick = arg('only'); }
  const tmp = join(out, 'tmp');
  const fresh = () => { rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp); };
  const fr = (i) => join(tmp, `f${String(i).padStart(3, '0')}.jpg`);
  for (const time of arg('times', '15:00,19:30').split(',')) {
    await page.evaluate((t) => window.__game.setEnv({ time: t, weather: 'clear' }), time);
    const tag = time.replace(':', '');
    for (const [name, list] of Object.entries(groups)) {
      fresh();
      const cs = list.split(',');
      for (const [i, c] of cs.entries()) {
        const info = await page.evaluate((c) => window.__case(c), c);
        if (arg('fill')) {
          const r = await page.evaluate(([src]) => window.__fill(src, 15), [fill.toString()]);
          const tot = r.lit + r.glow + r.decals + r.trails;
          console.log(`fill ${c} ${(tot * 100).toFixed(1)}% (lit ${(r.lit * 100).toFixed(1)} glow ${(r.glow * 100).toFixed(1)} ribbons ${((r.decals + r.trails) * 100).toFixed(1)})`);
        }
        console.log(time, JSON.stringify(info));
        if (info.err.length) code = 1;
        save(fr(i), await page.evaluate((c) => window.__grab(c), c));
      }
      const cols = Math.min(3, cs.length);
      ff('-i', join(tmp, 'f%03d.jpg'), '-vf', `tile=${cols}x${Math.ceil(cs.length / cols)}`, '-frames:v', '1', '-q:v', '3', join(out, `${prefix}${name}-${tag}.jpg`));
    }
    if (arg('video')) {
      fresh(); let n = 0;
      for (const [c, len] of [['clip-drift', 40], ['offroad', 45], ['water', 45], ['clip-rail', 40], ['glide', 40]]) {
        await page.evaluate((c) => window.__case(c), c);
        for (let i = 0; i < len; i++) save(fr(n++), await page.evaluate(() => window.__next()));
      }
      ff('-framerate', '30', '-i', join(tmp, 'f%03d.jpg'), '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', join(out, `${prefix}clip-${tag}.mp4`));
    }
  }
  rmSync(tmp, { recursive: true, force: true });
} finally { await browser.close(); server?.kill(); }
process.exit(code);
