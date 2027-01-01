// Starts a real race, holds the respawn key and records Skip's rescue from the chase camera.
//   node tools/vehicles/recovery/ingame.mjs --url=http://127.0.0.1:5173 --out=out/rescue.mp4 [--repeat=2] [--drive=1]
//   .jpg output makes a contact sheet. --instant=1 forces an instant respawn. --s=150 teleports first.
//   --at=1.2,2.0 picks moments for a sheet; --zoom=18 narrows the chase camera onto Skip.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/rescue.jpg'));
const [W, H] = arg('size', out.endsWith('.mp4') ? '1280x720' : '640x360').split('x').map(Number);
const repeat = Number(arg('repeat', 1)), drive = arg('drive', '1') === '1', fps = 30;
mkdirSync(dirname(out), { recursive: true });
const mac = process.platform === 'darwin';
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const tmp = mkdtempSync(join(tmpdir(), 'skip-'));
let code = 0, n = 0;

try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2000)); code = 1; } });
  await page.goto(`${arg('url', 'http://127.0.0.1:5173')}/?countdown=0&hud=0&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 180000 });
  const grab = (d) => writeFileSync(join(tmp, `f${String(n++).padStart(4, '0')}.jpg`), Buffer.from(d.split(',')[1], 'base64'));

  await page.evaluate(async (s) => {
    const g = window.__game, r = g.ctx.race;
    g.setManual(true);
    if (s !== null) await g.teleport({ s: Number(s) });
    const fx = g.services.get('fx'), log = (window.__skip = { events: [], wash: 0, trace: [] });
    if (fx) { const orig = fx.burst; fx.burst = (name, p, o) => { if (name === 'downwash' && o?.kart === r.focus) log.wash++; return orig(name, p, o); }; }
    r.on((e) => { if (e.kart === r.focus && ['respawn', 'fall', 'stuck'].includes(e.type)) log.events.push(e.type); });
    log.root = r.root.getObjectByName('recovery');
    log.look = () => {
      const k = g.sim.karts[r.focus], v = g.services.get('vehicles').get(r.focus);
      const sk = log.root?.children.filter((c) => c.visible) ?? [];
      const p = sk[0]?.position.clone().project(g.camera);
      return { mode: k.mode, carry: v.carry.active, lift: +v.carry.lift.toFixed(2), skips: sk.length, ndc: p ? [+p.x.toFixed(2), +p.y.toFixed(2)] : null };
    };
    g.step(1, { throttle: 1 }); g.step(0.5, {});
  }, arg('s', null));

  for (let i = 0; i < repeat; i++) {
    if (arg('instant') === '1') await page.evaluate(() => { const g = window.__game; g.sim.controller.respawn(g.sim.karts[g.ctx.race.focus], g.ctx.race.api); });
    else {
      // Run live so the real key binding is used, and freeze on the first tick of the recovery.
      await page.evaluate(() => {
        const g = window.__game, r = g.ctx.race, k = g.sim.karts[r.focus], step = r.step.bind(r);
        g.setInput(null); g.setManual(false);
        r.step = () => { step(); if (k.mode === 'respawn') { r.step = step; g.setManual(true); } };
      });
      await page.keyboard.down('KeyR');
      await page.waitForFunction(() => window.__game.app.manual, null, { timeout: 10000 });
      await page.keyboard.up('KeyR');
    }
    const video = out.endsWith('.mp4');
    const picks = arg('at')?.split(',').map((s) => Math.round(s * fps));
    for (let f = 0; f < Math.round((video ? 4.3 : 4.0) * fps); f++) {
      const shoot = video || (picks ? picks.includes(f) : f % 10 === 4);
      const res = await page.evaluate(async ([dt, shoot, drive, f, zoom]) => {
        const g = window.__game, l = window.__skip;
        g.step(dt, { throttle: drive && f > 75 ? 0.7 : 0 });
        if (f % 10 === 4) l.trace.push({ t: +(f * dt).toFixed(2), ...l.look() });
        if (!shoot) return null;
        const sk = l.root.children.find((c) => c.visible);
        if (zoom && sk) await g.setCamera({ pos: g.camera.position.clone(), target: sk.position.clone().setY(sk.position.y - 0.6), fov: zoom }, false);
        const img = g.renderer.domElement.toDataURL('image/jpeg', 0.9);
        if (zoom) g.clearCamera();
        return img;
      }, [1 / fps, shoot, drive, f, Number(arg('zoom', 0))]);
      if (res) grab(res);
    }
    const end = await page.evaluate(() => window.__skip.look());
    if (end.carry || end.skips || end.mode === 'respawn') { console.error('rescue did not finish cleanly', end); code = 1; }
  }
  const rep = await page.evaluate(() => { const { events, wash, trace, root } = window.__skip; return { events, wash, pooled: root?.children.length, errors: window.__game.app.errors, trace }; });
  for (const t of rep.trace) console.log(JSON.stringify(t));
  console.log(JSON.stringify({ ...rep, trace: undefined }));
  if (rep.errors.length || !rep.events.includes('respawn')) code = 1;
  const src = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f%04d.jpg')];
  const enc = out.endsWith('.mp4') ? ['-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p'] : ['-vf', `tile=${Math.min(4, n)}x${Math.ceil(n / 4)}`, '-frames:v', '1', '-q:v', '3'];
  if (spawnSync('ffmpeg', [...src, ...enc, out], { stdio: 'inherit' }).status) code = 1;
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
