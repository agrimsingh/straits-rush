// Orbits one spectator up close, then holds while the crowd goes from watching to cheering.
//   node tools/characters/trial/orbit.mjs --url http://127.0.0.1:5173 --out out/orbit [--query trial=0] [--view 0] [--stills 1]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out/orbit')), extra = arg('query', '');
const V = JSON.parse(readFileSync(new URL('./views.json', import.meta.url), 'utf8'));
const [name, track, time, cam, fov] = V.stills[+arg('view', 0)];
const secs = +arg('seconds', 8), radius = +arg('radius', 3.2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /THREE|shader/i.test(m.text())) console.error('[page]', m.text().slice(0, 1500)); });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${time}&${extra}`);
  await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
  const info = await p.evaluate(async ([cam, fov, radius]) => {
    const g = __game; await g.ready; await g.settle();
    const rt = g.ctx.race.track, dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
    const at = { x: cam[0] + fx * 6, y: cam[1] - 2.5, z: cam[2] + fz * 6 }, q = rt.project(at);
    await g.teleport({ x: at.x, y: q.center.y, z: at.z, heading: Math.atan2(-fx, -fz) });
    g.setInput({});
    await g.setCamera(cam, true, fov);
    g.step(1 / 30); await g.settle(); __crowds.rewarm();
    for (let i = 0; i < 10; i++) g.step(1 / 30);
    await g.settle();
    const H = __crowds.host, b = __crowds.sim.buf;
    const { CrowdBuffer } = await import('/src/world/crowds/shared/contract.ts');
    // The least crowded standing adult near the view.
    let best = -1, bs = 1e9;
    for (let i = 0; i < b.count; i++) {
      if (!b.zone[i] || b.body[i] !== 0 || b.style[i] === 12 || b.speed[i] > 0 || (b.clip[i] >= 20 && b.clip[i] <= 27) || b.clip[i] === 18 || b.fade[i] < 1) continue;
      const d = Math.hypot(b.x[i] - at.x, b.z[i] - at.z);
      if (d > 40) continue;
      let n = 0; for (let j = 0; j < b.count; j++) if (j !== i && Math.hypot(b.x[i] - b.x[j], b.z[i] - b.z[j]) < 2) n++;
      const s = n * 4 + d * 0.2;
      if (s < bs) { bs = s; best = i; }
    }
    // Stand the subject on open track so the camera can circle freely; three neighbours stand behind.
    const c = rt.sampleAt(q.s + 14);
    const subj = [best];
    for (let i = 0; i < b.count && subj.length < 4; i++) if (i !== best && b.zone[i] && b.body[i] === 0 && b.style[i] !== 12 && b.speed[i] === 0 && b.fade[i] === 1 && [0, 6, 7, 11, 13, 28].includes(b.clip[i])) subj.push(i);
    const h = c.heading + Math.PI, tx = c.tangent.x, tz = c.tangent.z;
    const spots = [[0, 0], [7, -1.8], [7.5, 0], [7, 1.8]];
    const place = () => subj.forEach((i, k) => {
      const [f, s] = spots[k];
      b.x[i] = c.center.x + tx * f - tz * s; b.z[i] = c.center.z + tz * f + tx * s; b.y[i] = c.center.y;
      b.heading[i] = h; b.lookYaw[i] = 0; b.clip[i] = 28; b.uid[i] = 900000 + k * 7 + 3;
    });
    // Draw the staged people from a buffer of their own.
    const S = new CrowdBuffer(8); S.zones = b.zones;
    subj.forEach((i, k) => { S.add(0, 0); S.copy(0, 0); const j = k; for (const key of Object.keys(b)) if (ArrayBuffer.isView(b[key]) && S[key]) S[key][j] = b[key][i]; });
    place();
    subj.forEach((i, k) => { for (const key of ['x', 'y', 'z', 'heading', 'lookYaw', 'clip', 'uid']) S[key][k] = b[key][i]; S.prevClip[k] = 28; S.blend[k] = 1; S.flags[k] = 0; });
    const R = H.renderer, upd = R.update.bind(R);
    R.update = (_b, f) => upd(S, f);
    const T = window.__trial;
    if (T?.list) {
      // Feature someone in their own clothes who cheers with both arms.
      const { Casting } = await import('/src/characters/trial/r2/cast.ts');
      const man = await (await fetch(`/__cursor/assets/characters/trial-r2/${T.roster ? `roster${T.roster}/` : ''}figures.json`)).json();
      for (let u = 900003; u < 901000; u++) {
        const ch = new Casting(man.people).choose(u, 0, false, 'fan', 0, 0, 0), f = man.people[ch.fig];
        if (f.hot === 'cheer' && ['watch', 'fold', 'hips'].includes(f.calm) && ch.col < 0 && f.n > 3) { S.uid[0] = u; break; }
      }
    }
    let t = 10;
    window.__shot = async (a, hot, lift = 1.6) => {
      if (T?.list) T.force = hot;
      else for (let k = 0; k < S.count; k++) { S.clip[k] = S.prevClip[k] = hot > 0.5 ? 15 : 28; S.clipTime[k] = t; }
      const ang = h + a, ex = c.center.x - Math.sin(ang) * radius, ez = c.center.z - Math.cos(ang) * radius;
      await g.setCamera([ex, c.center.y + lift, ez, c.center.x, c.center.y + 1.0, c.center.z], true, 45);
      t += 1 / 30;
      H.draw(t, 1 / 30);
      g.render(1);
    };
    await window.__shot(0, 0); await g.settle(); await window.__shot(0, 0);
    for (let i = 0; i < 40; i++) { H.draw(t, 1 / 30); }
    g.render(10);
    return { at: c.center, subject: T?.list?.().find((e) => e.uid === S.uid[0]) };
  }, [cam, fov, radius]);
  console.log(JSON.stringify(info));
  const grab = async (a, hot, lift) => Buffer.from(await p.evaluate(async ([a, hot, lift]) => { await __shot(a, hot, lift); return __game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23); }, [a, hot, lift]), 'base64');
  if (arg('stills')) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + 0.2;
      for (let j = 0; j < 8; j++) await p.evaluate((a) => __shot(a, 0), a);
      await p.evaluate(() => __game.render(8));
      writeFileSync(join(out, `${name}-orbit${String(k).padStart(2, '0')}.jpg`), await grab(a, 0));
    }
    for (let k = 0; k <= 5; k++) {
      const w = [0, 0.4, 0.47, 0.53, 0.6, 1][k];
      for (let j = 0; j < 8; j++) await p.evaluate((w) => __shot(0.5, w), w);
      await p.evaluate(() => __game.render(8));
      writeFileSync(join(out, `${name}-swap${k}.jpg`), await grab(0.5, w));
    }
    for (let j = 0; j < 8; j++) await p.evaluate(() => __shot(0.6, 0, 3.4));
    await p.evaluate(() => __game.render(8));
    writeFileSync(join(out, `${name}-above.jpg`), await grab(0.6, 0, 3.4));
  } else {
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'fast', '-movflags', '+faststart', join(out, `orbit-${name}.mp4`)]);
    const done = new Promise((r) => ff.on('close', r));
    const N = secs * 30;
    for (let i = 0; i < N; i++) {
      const u = i / N, sec = i / 30, c01 = (v) => Math.min(1, Math.max(0, v));
      // Linger in front while the crowd rises to cheer, circle once, and linger again as it settles.
      const hot = c01((sec - 0.6) / 0.6) * c01((secs - 0.8 - sec) / 0.8);
      const k = c01((sec - 1.3) / (secs - 3.0)), turn = k * k * (3 - 2 * k);
      const buf = await grab(-0.7 + 0.8 * u + turn * Math.PI * 2, hot, 1.5 + 0.7 * Math.sin(k * Math.PI));
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end(); await done;
  }
} finally { await browser.close(); }
