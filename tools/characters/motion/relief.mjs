// Relief spectators while the karts drive past, from fixed cameras and the chase camera.
// node tools/characters/motion/relief.mjs --url http://127.0.0.1:5173 --out out/relief [--only pass-marina] [--query fanmotion=0] [--secs 8] [--cpu 1]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/relief'), secs = Number(arg('secs', '8'));
mkdirSync(out, { recursive: true });
// track, hour, camera (null for a lineup, a number for a chase drive from that track distance), fov, lead
const VIEWS = {
  'pass-marina': ['marina-night', 15, [451.2, 6.5, -750.5, 444.69, 5.16, -760.37], 24.8, 100],
  // Six people on open track, sent from watching to cheering and back through the ACT seam.
  lineup: ['marina-night', 15, null, 40, 0],
  profile: ['marina-night', 15, null, 40, 1.57],
  'pass-marina-wide': ['marina-night', 15, [451.2, 6.5, -750.5, 433, 3.2, -757.9], 57.9, 100],
  'chase-marina-day': ['marina-night', 15, 20, 0, 0],
  'chase-marina-night': ['marina-night', 20, 20, 0, 0],
  'chase-southbridge-day': ['chinatown-sprint', 10, 420, 0, 0],
  'chase-chinatown-night': ['chinatown-sprint', 19.3, 700, 0, 0],
  'pass-marina-near': ['marina-night', 15, [446.74, 6.06, -754.53, 444.69, 5.26, -760.37], 40, 100],
};
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const metrics = {};
try {
  for (const name of arg('only', Object.keys(VIEWS).join(',')).split(',')) {
    const [track, time, cam, fov, lead] = VIEWS[name];
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && /THREE|shader|trial|WebGL/i.test(m.text()) && !/KTX2Loader/.test(m.text())) console.error('[page]', m.text().slice(0, 3000)); });
    await p.goto(`${base}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${time}${arg('query') ? '&' + arg('query') : ''}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    if (!cam && !/volume=0|trial=0/.test(arg('query'))) await p.waitForFunction(() => window.__volume, null, { timeout: 20000 }).catch(() => {});
    if (typeof cam === 'number') await p.evaluate(async (s) => {
      const g = window.__game; await g.ready; await g.settle();
      await g.teleport({ s });
      try { g.ctx.services.get('cameraRig')?.setMode?.('reset'); } catch { /* optional */ }
      g.step(1 / 30); await g.settle(); window.__crowds.rewarm();
      for (let i = 0; i < 20; i++) g.step(1 / 30);
      await g.settle();
    }, cam);
    else if (!cam) await p.evaluate(async (turn) => {
      const g = window.__game; await g.ready; await g.settle();
      const { CrowdBuffer, ACT, CLIP } = await import('/src/world/crowds/shared/contract.ts');
      const rt = g.ctx.race.track;
      await g.teleport({ s: 420 }); g.setInput({}); g.step(1 / 30); await g.settle();
      const c = rt.sampleAt(300), tx = c.tangent.x, tz = c.tangent.z, B = new CrowdBuffer(8);
      const acts = [ACT.cheerBig, ACT.wave, ACT.fistPump, ACT.clap, ACT.cheer, ACT.cheerBig];
      acts.forEach((_, k) => {
        const i = B.add(900000000 + k * 977, 77 + k * 131), o = (k - 2.5) * 1.15;
        B.x[i] = c.center.x - tz * o; B.z[i] = c.center.z + tx * o; B.y[i] = c.center.y;
        B.heading[i] = turn ? Math.atan2(tx * 7.5 - tz * o, tz * 7.5 + tx * o) + (k % 2 ? turn : -turn) : Math.atan2(tx, tz) + (k % 2 ? 0.35 : -0.3); B.style[i] = 7; B.clip[i] = B.prevClip[i] = CLIP.watch; B.act[i] = ACT.watch;
      });
      // Give each person a figure whose photographed pose suits the act.
      const { Casting } = await import('/src/characters/trial/r2/cast.ts');
      const { SKELETONS } = await import('/src/characters/trial/motion/skeletons.ts');
      const suits = ['cheer', 'wave', 'fist', 'clap', 'cheer', 'clap'], choose = Casting.prototype.choose, used = new Set();
      Casting.prototype.choose = function (uid, ...rest) {
        const c = choose.call(this, uid, ...rest), k = (uid - 900000000) / 977;
        if (!Number.isInteger(k) || k < 0 || k > 5) return c;
        const fig = this.figs.findIndex((F, j) => !used.has(j) && F.kind === 'stand' && !F.stands && !F.senior && F.n > 3 && SKELETONS[`${F.id}:${F.hot}`] && F.hot === suits[k] && !F.calm.startsWith('lean') && F.calm !== 'film');
        if (fig < 0) return c;
        used.add(fig);
        return { fig, col: -1, gain: [0, 0, 0] };
      };
      const R = window.__crowds.host.renderer, u = R.update.bind(R); R.update = (_b, f) => u(B, f);
      window.__lineup = (t) => acts.forEach((a, k) => { const on = t > 1.5 + k * 0.15 && t < 5 + k * 0.1; B.act[k] = on ? a : ACT.watch; B.energy[k] = on ? 0.9 : 0; });
      await g.setCamera([c.center.x - tx * 7.5, c.center.y + 1.5, c.center.z - tz * 7.5, c.center.x, c.center.y + 1.05, c.center.z], true, 40);
      for (let i = 0; i < 5; i++) g.step(1 / 30);
      await g.settle();
    }, lead);
    else await p.evaluate(async ([cam, fov, lead]) => {
      const g = window.__game; await g.ready; await g.settle();
      const R = g.ctx.race, rt = R.track, s = rt.project({ x: cam[3], y: cam[4], z: cam[5] }).s;
      const at = (d) => (rt.loop ? (s - d + rt.length) % rt.length : Math.max(2, s - d));
      // Fill the stands with the kart close by, then send it back up the road.
      await g.teleport({ s: at(10) }); g.step(1 / 30); await g.settle();
      await g.setCamera(cam, true, fov);
      g.step(1 / 30); await g.settle(); window.__crowds.rewarm();
      for (let k = 0; k < R.sim.karts.length; k++) await g.teleport({ s: at(lead + (k === R.focus ? 0 : 15 + k * 8)) }, k, false);
      for (let i = 0; i < 10; i++) g.step(1 / 30);
      await g.settle();
    }, [cam, fov, lead]);
    if (arg('cpu')) {
      // Interleave the renderer's own per-figure work with motion's in one page.
      metrics[name] = await p.evaluate(() => {
        const g = window.__game, R = window.__crowds.host.renderer, u = R.update.bind(R), F = window.__fanmotion;
        let B, fr; R.update = (b, f) => { B = b; fr = f; u(b, f); };
        g.step(1 / 30);
        const time = (on) => { F.cpu = on; for (let i = 0; i < 20; i++) u(B, fr); const t = performance.now(); for (let i = 0; i < 100; i++) u(B, fr); return (performance.now() - t) / 100; };
        const d = [];
        for (let k = 0; k < 9; k++) { let a, b; if (k % 2) { b = time(true); a = time(false); } else { a = time(false); b = time(true); } d.push([a, b, b - a]); }
        const med = (j) => +d.map((x) => x[j]).sort((a, b) => a - b)[4].toFixed(3);
        return { figures: window.__trial.figures, beforeMs: med(0), afterMs: med(1), addedMs: med(2) };
      });
      console.log(name, JSON.stringify(metrics[name]));
      writeFileSync(`${out}/cpu.json`, JSON.stringify(metrics, null, 1));
      await p.close(); continue;
    }
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-crf', '23', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((r) => ff.on('close', r));
    const samples = [];
    for (let i = 0; i < secs * 30; i++) {
      const r = await p.evaluate(([i, cam]) => {
        const g = window.__game, T = window.__trial;
        window.__lineup?.(i / 30);
        g.step(1 / 30);
        const img = g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23);
        if (i % 15) return [img];
        const R = g.ctx.race, k = R.sim.karts[R.focus];
        return [img, { t: i / 30, kartM: Array.isArray(cam) ? Math.round(Math.hypot(k.pos.x - cam[3], k.pos.z - cam[5])) : 0, people: T?.figures, cheering: T?.cheering, cpuMs: +(T?.cpuMs ?? 0).toFixed(2) }];
      }, [i, cam]);
      ff.stdin.write(Buffer.from(r[0], 'base64'));
      if (r[1]) samples.push(r[1]);
    }
    ff.stdin.end(); await done;
    metrics[name] = samples;
    console.log(name, samples.map((s) => `${s.kartM}m:${s.cheering ?? '-'}/${s.people ?? '-'}`).join(' '));
    writeFileSync(`${out}/relief.json`, JSON.stringify(metrics, null, 1));
    await p.close();
  }
} finally { await browser.close(); }
