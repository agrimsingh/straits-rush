// Coverage and cost check for the relief spectators across every track and stretch.
//   node tools/characters/trial/coverage.mjs --out out/coverage [--set core|all|coverage] [--only a,b] [--perf all|a,b] [--sweep 1] [--survey 1] [--quality high] [--url ...]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { compareCounts, install, sheet } from './drive.mjs';

// name, track, hour, camera [x, y, z, tx, ty, tz], fov, set
export const STILLS = [
  ['marina-start-night', 'marina-night', 20, [691.1, 6.5, -745.3, 671.5, 3.2, -747.8], 57.9, 'core'],
  ['marina-bend-day', 'marina-night', 15, [451.2, 6.5, -750.5, 433, 3.2, -757.9], 57.9, 'core'],
  ['marina-stand-night', 'marina-night', 20, [650, 6.2, -745, 622, 9, -764], 50, 'all'],
  ['chinatown-turn-night', 'chinatown-sprint', 19.3, [-995.8, 6.5, 74.8, -1015.5, 3.1, 74.4], 58.4, 'core'],
  ['chinatown-smith-day', 'chinatown-sprint', 11, [-959.1, 6.5, 89.8, -976.0, 3.2, 79.6], 58.4, 'all'],
  ['southbridge-day', 'chinatown-sprint', 10, [-838.8, 6.5, 57.1, -848.7, 3.2, 74.2], 58.4, 'core'],
  ['southbridge-night', 'chinatown-sprint', 19.3, [-777.2, 6.5, -51.8, -790.4, 3.2, -37.2], 58.4, 'all'],
  ['merchant-late', 'river-run', 17.8, [-805.4, 6.5, -502.8, -818.4, 3.2, -517.7], 58.4, 'core'],
  ['merchant-night', 'river-run', 20.5, [-827.3, 6.5, -428.0, -817.0, 3.3, -444.8], 59.1, 'all'],
  ['grove-night', 'supertree-loop', 19.6, [1271.6, 7.3, 78.3, 1257.0, 4.0, 91.5], 57.8, 'core'],
  ['grove-day', 'supertree-loop', 15, [1247.4, 7.3, 95.5, 1237.0, 4.0, 112.3], 57.8, 'all'],
  ['meadows-day', 'skyline-glide', 16, [129.9, 6.5, 698.3, 135.2, 3.2, 717.3], 57.8, 'core'],
  ['meadows-night', 'skyline-glide', 20.5, [157.5, 6.5, 736.5, 176.1, 3.2, 743.1], 57.8, 'all'],
  // One more view in every other lookdev stretch.
  ['cover-esplanade', 'marina-night', 20, [237.7, 6.5, -848.2, 229.1, 3.2, -830.4], 57.8, 'coverage'],
  ['cover-causeway', 'marina-night', 20, [57.5, 8.1, -150.9, 76.5, 5.2, -145.3], 57.8, 'coverage'],
  ['cover-robinson', 'chinatown-sprint', 19.3, [-551.1, 6.5, 429.0, -532.5, 3.2, 422.3], 57.8, 'coverage'],
  ['cover-heritage', 'supertree-loop', 19.6, [1175.0, 7.7, 37.5, 1180.4, 4.3, 18.5], 58.4, 'coverage'],
  ['cover-hokien', 'river-run', 17.8, [-855.1, 6.5, -321.4, -870.8, 3.2, -333.5], 57.8, 'coverage'],
];

// name, track, hour, metres along the route where the kart is placed, set
export const CLIPS = [
  ['drive-marina-night', 'marina-night', 20, 20, 'core'],
  ['drive-chinatown-night', 'chinatown-sprint', 19.3, 700, 'core'],
  ['drive-southbridge-day', 'chinatown-sprint', 10, 420, 'core'],
  ['drive-merchant-late', 'river-run', 17.8, 580, 'core'],
  ['drive-grove-night', 'supertree-loop', 19.6, 600, 'all'],
  ['drive-meadows-day', 'skyline-glide', 16, 990, 'all'],
];

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'out/spectators')), set = arg('set', 'coverage'), only = arg('only')?.split(',');
const kinds = arg('kind', 'stills').split(','), tier = arg('quality', 'medium');
const [W, H] = arg('size', '1280x720').split('x').map(Number), seconds = +arg('seconds', 7), extra = arg('query', '');
const pick = (v, s) => (only ? only.includes(v[0]) : set === 'all' ? s !== 'coverage' : set === 'coverage' || s === set);
const stills = kinds.includes('stills') ? STILLS.filter((v) => pick(v, v[5])) : [];
const clips = kinds.includes('clips') ? CLIPS.filter((v) => pick(v, v[4])) : [];

let url = arg('url'), server;
if (!url) {
  const port = 5400 + Math.floor(Math.random() * 300);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright-core');
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const file = join(out, 'views.json');
const M = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};

const measure = () => {
  const g = window.__game, C = window.__crowds, b = C.sim.buf, cam = g.ctx.camera, v = cam.position.clone();
  let inFrame = 0, near = 0;
  for (let i = 0; i < b.count; i++) {
    if (b.fade[i] < 0.3) continue;
    const d = Math.hypot(b.x[i] - cam.position.x, b.z[i] - cam.position.z);
    v.set(b.x[i], b.y[i] + 1, b.z[i]).project(cam);
    if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1 && d < 300) { inFrame++; if (d < 40) near++; }
  }
  const r = C.host?.renderer, s = r?.stats?.() ?? {};
  return { people: b.count, inFrame, near40: near, visible: s.visible, draws: s.draws, triangles: s.triangles, perLod: s.perLod && [...s.perLod], ...(r?.debug?.detail?.() ?? {}) };
};

// Who the relief renderer took over: spectators and anyone else.
const audit = () => {
  const H = window.__crowds.host, b = H.sim.buf, T = window.__trial;
  if (!T) return { trial: 'absent' };
  const took = new Set(T.slots());
  const o = { hostFans: 0, authored: 0, others: 0, replaced: took.size, leftChild: 0, leftStaff: 0, leftMoving: 0, leftOther: 0, wrong: 0, failed: T.failed };
  for (let i = 0; i < b.count; i++) {
    if (b.fade[i] <= 0.01) continue;
    const host = b.uid[i] >= 0x40000000, fan = host || b.style[i] === 7;
    if (host) o.hostFans++; else if (fan) o.authored++; else o.others++;
    if (fan && !took.has(i)) { if (b.body[i] === 2) o.leftChild++; else if (b.style[i] === 12) o.leftStaff++; else if (b.speed[i] > 0.05) o.leftMoving++; else o.leftOther++; }
    if (!fan && took.has(i)) o.wrong++;
  }
  return o;
};

// Whole-frame time with the relief renderer off and on, interleaved. Even frame counts keep half-rate passes balanced.
const perf = () => {
  const g = window.__game, R = g.ctx.renderer, gl = R.getContext(), px = new Uint8Array(4), H = window.__crowds.host, T = window.__trial;
  const run = (n = 12) => { g.render(2); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(); for (let i = 0; i < n; i++) g.render(1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / n; };
  const med = (a) => +[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(2);
  const set = (on) => { T.on = on; H.draw(H.time, 0); g.render(2); };
  const programs = () => { const s = new Set(), orig = R.renderBufferDirect; R.renderBufferDirect = function (c, sc, geo, mat, ...a) { orig.call(this, c, sc, geo, mat, ...a); s.add(R.properties.get(mat).currentProgram?.id); }; g.render(2); R.renderBufferDirect = orig; return s.size; };
  const ab = () => { const A = [], B = []; for (let k = 0; k < 7; k++) for (const on of k & 1 ? [true, false] : [false, true]) { set(on); (on ? B : A).push(run()); } return [med(A), med(B)]; };
  const side = (on) => {
    set(on);
    const d = { ...H.renderer.debug.detail() };
    // Averaged over many updates, since the timer is coarse.
    for (let i = 0; i < 10; i++) H.draw(H.time, 1 / 60);
    const t = performance.now(); for (let i = 0; i < 100; i++) H.draw(H.time, 1 / 60);
    const cpuMs = +((performance.now() - t) / 100).toFixed(2);
    set(on);
    return { programs: programs(), gpuMs: med([0, 1, 2, 3, 4].map(() => H.renderer.debug.gpuMs())), cpuMs, visible: d.visible, triangles: d.triangles, draws: d.draws };
  };
  const o = { stock: side(false), relief: side(true), frameMs: ab() };
  // The VM's paravirtual GPU stalls above about 90 programs a frame (tools/perf/README.md), so repeat below that.
  const city = g.ctx.cityRoot, hid = [];
  for (const c of [...city.children, ...g.ctx.scene.children]) {
    if (programs() < 70) break;
    if (!c.visible || c === city || c === H.root || c.isLight) continue;
    c.visible = false; hid.push(c);
  }
  o.belowCliffMs = ab();
  for (const c of hid) c.visible = true;
  set(true);
  return o;
};

try {
  for (const track of new Set([...stills, ...clips].map((v) => v[1]))) {
    const mine = stills.filter((v) => v[1] === track), drives = clips.filter((v) => v[1] === track);
    const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && /crowd|shader|spectator|\[characters\]/i.test(m.text())) console.error('[page]', m.text().slice(0, 1500)); });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=${tier}&time=${(mine[0] ?? drives[0])[2]}${extra ? '&' + extra : ''}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    await p.evaluate(async () => {
      const g = window.__game; await g.ready; await g.settle();
      // Advance without drawing.
      window.__quiet = (n) => {
        const sv = g.ctx.services, pipe = sv.get('pipeline');
        if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
        try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
      };
      window.__quiet(10);
    });
    for (const [name, , time, cam, fov] of mine) {
      await p.evaluate(async ([time, cam, fov]) => {
        const g = window.__game, rt = g.ctx.race.track;
        g.clearCamera();
        await g.setEnv({ time, weather: 'clear' });
        const dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
        const at = { x: cam[0] + fx * 6, y: cam[1] - 2.5, z: cam[2] + fz * 6 };
        const q = rt.project(at);
        await g.teleport({ x: at.x, y: q.center.y, z: at.z, heading: Math.atan2(-fx, -fz) });
        g.setInput({});
        // Keep the grid out of the foreground.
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
        for (let i = 0; i < 4; i++) g.step(1 / 30);
        try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
        g.render(12);
      }, [time, cam, fov]);
      await p.screenshot({ path: join(out, `${name}.jpg`), quality: 92 });
      M[name] = { track, time, cam, fov, ...(await p.evaluate(measure)), audit: await p.evaluate(audit), counts: await p.evaluate(compareCounts) };
      if (arg('perf') === 'all' || arg('perf')?.split(',').includes(name)) M[name].perf = await p.evaluate(perf);
      console.log(name, JSON.stringify(M[name]));
    }
    for (const [name, , time, s] of drives) {
      await p.evaluate(async ([time, s]) => {
        const g = window.__game;
        for (let k = 0; k < g.ctx.race.sim.karts.length; k++) g.setInput(null, k);
        g.clearCamera();
        await g.setEnv({ time, weather: 'clear' });
        await g.teleport({ s });
        try { g.ctx.services.get('cameraRig')?.setMode?.('reset'); } catch { /* optional */ }
        window.__quiet(2); await g.settle();
        window.__crowds.rewarm();
        window.__quiet(30); await g.settle();
        for (let i = 0; i < 6; i++) g.step(1 / 30);
      }, [time, s]);
      const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', join(out, `${name}.mp4`)]);
      const done = new Promise((r) => ff.on('close', r));
      const samples = [];
      for (let i = 0; i < seconds * 30; i++) {
        const b64 = await p.evaluate(() => { window.__game.step(1 / 30); return window.__game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23); });
        if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
        if (i % 30 === 15) samples.push(await p.evaluate(measure));
      }
      ff.stdin.end(); await done;
      const avg = (k) => Math.round(samples.reduce((a, m) => a + (m[k] ?? 0), 0) / samples.length);
      M[name] = { track, time, s, seconds, people: avg('people'), inFrame: avg('inFrame'), near40: avg('near40'), visible: avg('visible'), draws: avg('draws'), triangles: avg('triangles') };
      console.log(name, JSON.stringify(M[name]));
    }
    if (arg('sweep')) {
      const len = await p.evaluate(() => window.__game.ctx.race.track.length);
      const S = (M['sweep-' + track] = []);
      for (let k = 0; k < 8; k++) {
        await p.evaluate(async (s) => { const g = window.__game; g.clearCamera(); await g.teleport({ s }); window.__quiet(2); await g.settle(); window.__crowds.rewarm(); window.__quiet(20); g.step(1 / 30); }, (len * (k + 0.1)) / 8);
          const m = await p.evaluate(measure);
        S.push({ visible: m.visible, relief: m.trialFigures, triangles: m.triangles, draws: m.draws, ...(await p.evaluate(audit)) });
      }
      console.log('sweep', track, JSON.stringify(S));
    }
    if (arg('survey')) {
      await p.evaluate(install);
      await p.evaluate(() => { const R = window.__game.ctx.race; for (let k = 0; k < R.sim.karts.length; k++) window.__game.setInput(null, k); });
      M['survey-' + track] = { autopilot: await p.evaluate(() => window.E.survey(0)), wall: await p.evaluate(() => window.E.survey(1)) };
      console.log('survey', track, JSON.stringify(M['survey-' + track]));
    }
    writeFileSync(file, JSON.stringify(M, null, 1));
    await p.close();
  }
  if (stills.length > 1) await sheet(browser, out, 'sheet', 4, stills.map(([n]) => [n, `${n}  (${M[n].trialFigures ?? 0} of ${M[n].visible} relief)`]));
} finally {
  writeFileSync(file, JSON.stringify(M, null, 1));
  await browser.close(); server?.kill();
}
