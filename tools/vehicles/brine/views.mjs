// Batch inspection shots of Brine in the garage studio.
//   node tools/vehicles/brine/views.mjs --url=http://127.0.0.1:5173 --out=out/brine.jpg --shots='close;portrait;[150,15,2.6,0.85,30]'
// Each shot is a studio view name or [az,el,dist,y,fov], optionally `@emote:seconds`, `@steer:n` or `@lod:n`.
// --solo=1 hides the kart; --labels=0 hides captions.
//   node tools/vehicles/brine/views.mjs --video=9 --out=out/clip.mp4   plays an emote reel
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out/brine.jpg'));
const shots = arg('shots', 'close;[25,8,2.4,0.85,30];[150,15,2.6,0.85,30];[90,5,3,0.75,30]').split(';');
const cols = Number(arg('cols', Math.min(2, shots.length)));
const [W, H] = arg('size', arg('video') ? '1280x720' : shots.length > 1 ? '800x640' : '1600x1000').split('x').map(Number);
mkdirSync(dirname(out), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => console.error(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 3000)); });
  for (let i = 0; ; i++) {
    await page.goto(`${url}/?standalone=garage&manual=1&racer=brine&kart=quayside&${arg('query', 'scenario=still')}`);
    try { await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 30000 }); break; } catch (e) { if (i > 2) throw e; }
  }
  const secs = Number(arg('video', 0));
  if (secs) {
    const fps = 30, reel = [[0.2, 'select', 3.0], [3.5, 'hit', 1.4], [5.3, 'cheer', 1.4], [7.0, 'win', 9]];
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = 0; i < secs * fps; i++) {
      const t = i / fps, cue = reel.find((c) => c[0] <= t && c[0] + 1 / fps > t);
      const img = await page.evaluate(({ t, secs, dt, cue }) => {
        const g = window.garage, v = g.vehicles[0];
        if (cue) { v.drive.trigger('none'); v.drive.trigger(cue[1], cue[2]); }
        v.step(dt); g.setView([40 - (t / secs) * 60, 18, 2.9, 0.7, 30, 0, -0.1]);
        return g.renderer.domElement.toDataURL('image/jpeg', 0.92);
      }, { t, secs, dt: 1 / fps, cue });
      ff.stdin.write(Buffer.from(img.split(',')[1], 'base64'));
    }
    ff.stdin.end(); await new Promise((r) => ff.on('close', r));
    console.log(out);
  } else {
    const data = await page.evaluate(async ({ shots, cols, W, H, solo, labels }) => {
      const g = window.garage, v = g.vehicles[0];
      if (solo) v.kart.object.traverse((c) => { if (c.isMesh && !v.racer.object.getObjectById(c.id)) c.visible = false; });
      const sheet = document.createElement('canvas'); sheet.width = W * cols; sheet.height = H * Math.ceil(shots.length / cols);
      const ctx = sheet.getContext('2d');
      shots.forEach((s, i) => {
        const [view, act] = s.split('@');
        if (act) {
          const [em, sec = '1'] = act.split(':');
          if (em === 'lod') v.setLod(Number(sec));
          else if (em === 'steer') { v.drive.input.steer = Number(sec); v.drive.input.speed = 15; for (let t = 0; t < 1.5; t += 1 / 30) v.step(1 / 30); }
          else { v.drive.trigger('none'); v.drive.trigger(em, 10); for (let t = 0; t < Number(sec); t += 1 / 30) v.step(1 / 30); }
        }
        if (view.startsWith('[')) { g.setView('front'); g.setView(JSON.parse(view)); } else g.setView(view);
        ctx.drawImage(g.renderer.domElement, (i % cols) * W, Math.floor(i / cols) * H);
        if (act && labels) { ctx.fillStyle = '#fff'; ctx.font = '20px sans-serif'; ctx.fillText(act, (i % cols) * W + 10, Math.floor(i / cols) * H + 26); }
      });
      return { img: sheet.toDataURL('image/jpeg', 0.9), stats: g.stats() };
    }, { shots, cols, W, H, solo: !!arg('solo'), labels: arg('labels', '1') !== '0' });
    writeFileSync(out, Buffer.from(data.img.split(',')[1], 'base64'));
    console.log(out, JSON.stringify(data.stats));
  }
} finally { await browser.close(); }
