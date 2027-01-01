// Drives a race with real multi-touch events and checks that the simulation responds.
// usage: node tools/phone/touch/check.mjs <dist> [outDir] [WxH] [track] [sideInset,bottomInset]
import fs from 'node:fs';
import { findBend, offsetFor, open, road, serve, sleep } from './rig.mjs';

const [dist = 'dist', out = 'out/touch', size = '844x390', track = 'river-run', insets = '0,0'] = process.argv.slice(2);
const [il, ib] = insets.split(',').map(Number);
const [width, height] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const srv = await serve(dist), R = await open({ width, height });
const { page, touch: T, rect, state, until } = R;
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${typeof info === 'string' ? info : JSON.stringify(info)}`); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const reset = async (s) => { await page.evaluate((s) => window.__game.teleport(s, undefined, false), s); await sleep(200); };
const fast = () => until((s) => s.speed > 20 && s.mode === 'ground', 12000, 'speed');

try {
  await page.goto(`${srv.url}?track=${track}&karts=1&loadGuard=1&touchHints=1`);
  await page.waitForFunction(() => window.__game?.isReady && window.__game.app.session, null, { timeout: 90000 });
  await R.watch();
  if (il || ib) await page.evaluate(([l, b]) => { const s = document.documentElement.style; s.setProperty('--phone-safe-l', `${l}px`); s.setProperty('--phone-safe-r', `${l}px`); s.setProperty('--phone-safe-b', `${b}px`); dispatchEvent(new Event('resize')); }, [il, ib]);
  let s = await until((s) => s.visible, 15000, 'controls');
  ok('controls appear in countdown', s.phase === 'countdown', s.phase);
  ok('auto-accelerate and assist default on', s.auto && s.assist);
  await sleep(400);
  s = await state();
  if (s.phase === 'countdown') ok('no throttle before GO', s.input.throttle === 0 && Math.abs(s.speed) < 0.1);
  await R.shot(`${out}/countdown.jpg`);

  for (const k of ['steer', 'drift', 'item', 'brake', 'pause']) { const r = await rect(k); ok(`${k} target >= 48 and on screen`, r && r.w >= 48 && r.h >= 48 && r.x >= il && r.y >= 0 && r.x + r.w <= width - il && r.y + r.h <= height - ib, r && [r.x, r.y, r.w, r.h].map(Math.round)); }

  s = await until((s) => s.phase === 'racing' && s.speed > 8, 15000, 'go');
  ok('auto-accelerate drives after GO', s.input.throttle === 1, s.speed.toFixed(1));
  await sleep(500);
  await R.shot(`${out}/hint.jpg`);
  await fast();

  const st = await rect('steer'), dr = await rect('drift'), it = await rect('item'), br = await rect('brake'), pa = await rect('pause');
  const x0 = st.x + 110, y0 = st.y + st.h - 60;

  // steer
  let a = await state();
  await T.down(1, x0, y0); await T.glide(1, x0 - 30, y0, 100); await sleep(250);
  s = await state();
  ok('partial steer left', s.input.steer > 0.2 && s.input.steer < 0.8 && s.down.includes('steer'), s.input.steer.toFixed(2));
  await T.glide(1, x0 + 65, y0, 100); await sleep(400);
  const b = await state();
  ok('full steer right turns the kart', b.input.steer < -0.95 && wrap(b.heading - s.heading) < -0.1, wrap(b.heading - s.heading).toFixed(2));
  await R.shot(`${out}/steer.jpg`);
  await T.up(1); await sleep(250);
  s = await state();
  ok('steer recentres', s.input.steer === 0 && !s.down.length);

  // drift with two fingers, into a real bend
  const bend = await findBend(page);
  await reset(Math.max(0, bend.s - 110));
  await T.down(1, x0, y0);
  const follow = async (ms, stop) => { const end = Date.now() + ms; let q; while (Date.now() < end) { q = await road(page); await T.move(1, x0 + offsetFor(q.steer), y0); if (stop?.(q)) break; await sleep(30); } return q; };
  await follow(9000, (q) => q.s > bend.s - 8 && q.speed > 18);
  await T.glide(1, x0 - bend.dir * 50, y0, 60);
  await T.down(2, dr.cx, dr.cy);
  s = await until((s) => s.drift !== 0, 2000, 'drift').catch(() => state());
  ok('two-finger drift', s.drift === bend.dir && s.down.includes('drift') && s.down.includes('steer'), s.drift);
  await follow(4000, (q) => q.level >= 1 || !q.drift);
  s = await state();
  await R.shot(`${out}/drift.jpg`);
  ok('drift charges', s.level >= 1, s.level);
  const m = await page.evaluate(() => { const e = document.querySelector('.pt-meter'); if (e.hidden) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, level: e.dataset.level }; });
  ok('charge meter under the kart', m && m.level !== '0' && m.y > height * 0.6 && m.y + m.h <= height - ib && m.x + m.w <= br.x, m && [m.x, m.y, m.w, m.h].map(Math.round));
  await T.up(2); await follow(300); await T.up(1); await sleep(100);
  s = await state();
  ok('release ends drift with boost', !s.drift && s.events.includes('boost'), s.events.join(','));

  // item
  await reset(a.s); await sleep(300);
  await R.give('kopi_boost'); await sleep(400);
  await R.shot(`${out}/item.jpg`);
  await T.down(1, x0, y0); await T.glide(1, x0 + 15, y0, 60);
  await T.tap(it.cx, it.cy); await sleep(250);
  s = await state();
  ok('item used while steering', !s.item && s.events.some((e) => e.startsWith('itemUse')) && s.down.includes('steer'), s.events.filter((e) => e.startsWith('item')).join(','));
  await T.up(1);
  await sleep(500);
  await R.give('takraw_ball'); await sleep(400);
  await R.shot(`${out}/aim.jpg`);
  await T.down(3, it.cx, it.cy - 10); await T.glide(3, it.cx, it.cy + 30, 80); await sleep(60);
  await R.shot(`${out}/aim-back.jpg`);
  await T.up(3); await sleep(250);
  s = await state();
  ok('swipe down throws back', !s.item && s.events.some((e) => e.includes(':back')), s.events.filter((e) => e.startsWith('item')).join(','));
  await sleep(500);
  await R.give('takraw_ball'); await sleep(300);
  await page.evaluate(() => { const r = window.__game.app.session; r.sim.services.items.give(r.focus, 'kopi_x3'); }); await sleep(400);
  ok('spare item badge beside the item', await page.evaluate(() => { const e = document.querySelector('.pt-spare'), i = document.querySelector('[data-touch=item]').getBoundingClientRect(), r = e.getBoundingClientRect(); return !e.hidden && e.dataset.spare === 'kopi_x3' && r.right <= i.left + 1 && r.right > i.left - 20; }));
  await R.shot(`${out}/spare.jpg`);
  await T.down(3, it.cx, it.cy); await sleep(600);
  s = await state();
  ok('aimable item waits for a slow swipe', s.item === 'takraw_ball');
  await page.evaluate(() => { window.__ev.length = 0; });
  await T.glide(3, it.cx, it.cy + 30, 100); await sleep(200); await T.up(3);
  s = await state();
  ok('slow swipe throws back', s.events.some((e) => e.includes(':back')), s.events.join(','));

  // a stray second finger
  await T.down(1, x0, y0); await T.glide(1, x0 - 40, y0, 60); await sleep(150);
  await T.down(6, x0 + 60, y0 - 60); await sleep(100); await T.up(6); await sleep(150);
  s = await state();
  ok('stray finger leaves steering alone', s.input.steer > 0.5, s.input.steer.toFixed(2));
  await T.up(1); await sleep(200);

  // brake
  await reset(a.s); await sleep(2500);
  a = await state();
  await T.down(4, br.cx, br.cy); await sleep(700);
  s = await state();
  ok('brake slows', s.input.brake === 1 && s.speed < a.speed - 5, `${a.speed.toFixed(1)} -> ${s.speed.toFixed(1)}`);
  s = await until((s) => s.speed < -2, 5000, 'reverse').catch(() => state());
  ok('holding brake reverses', s.speed < -2, s.speed.toFixed(1));
  await R.shot(`${out}/brake.jpg`);
  await T.up(4);

  // cancel
  await T.down(1, x0, y0); await T.glide(1, x0 + 50, y0, 60); await T.down(2, dr.cx, dr.cy); await sleep(100);
  await T.cancel(); await sleep(250);
  s = await state();
  ok('cancel releases all', !s.down.length && s.input.steer === 0 && !s.input.drift);

  // blur
  await T.down(2, dr.cx, dr.cy); await sleep(80);
  await page.evaluate(() => dispatchEvent(new Event('blur'))); await sleep(100);
  s = await state();
  ok('blur releases all', !s.down.length && !s.input.drift);
  await T.up(2); await page.evaluate(() => dispatchEvent(new Event('focus')));

  // rotation
  await T.down(2, br.cx, br.cy); await sleep(80);
  await page.setViewportSize({ width: height, height: width }); await sleep(300);
  s = await state();
  ok('rotation releases all', !s.down.length && (s.paused || s.input.brake === 0));
  await T.up(2);
  await page.setViewportSize({ width, height }); await sleep(400);

  // recovery
  await page.evaluate(() => { const r = window.__game.app.session, k = r.sim.karts[r.focus], p = r.track.sampleAt(k.s); window.__game.teleport({ x: p.center.x, y: p.center.y + 0.2, z: p.center.z, heading: p.heading + Math.PI }, undefined, false); });
  let rc = null;
  for (let i = 0; i < 80 && !rc; i++) { await sleep(100); rc = await rect('recover'); }
  ok('recovery offered when going the wrong way', !!rc);
  if (rc) {
    await sleep(300); await R.shot(`${out}/recover.jpg`);
    await T.tap(rc.cx, rc.cy);
    s = await until((s) => s.mode === 'recover', 1500, 'recover').catch(() => state());
    ok('recover button recovers', s.mode === 'recover', s.mode);
    await until((s) => s.mode === 'ground', 5000, 'landed');
  }

  // keyboard still works
  await page.keyboard.down('ArrowLeft'); await sleep(300);
  s = await state(); await page.keyboard.up('ArrowLeft');
  ok('keyboard still steers', s.input.steer > 0.5);

  // page gestures
  const g = await page.evaluate(() => ({ ta: getComputedStyle(document.querySelector('[data-touch=drift]').parentElement).touchAction, us: getComputedStyle(document.querySelector('.pt')).webkitUserSelect || getComputedStyle(document.querySelector('.pt')).userSelect, scale: visualViewport.scale, y: scrollY }));
  ok('page gestures blocked', g.ta === 'none' && g.us === 'none' && g.scale === 1 && g.y === 0, g);

  // pause with another finger down
  await T.down(1, x0, y0); await T.glide(1, x0 + 40, y0, 60);
  await T.tap(pa.cx, pa.cy); await sleep(400);
  s = await state();
  ok('pause opens the pause menu', s.top === 'pause' && s.paused && !s.visible && !s.down.length, s.top);
  await R.shot(`${out}/pause.jpg`);
  await T.up(1);
  await page.evaluate(() => window.__ui.flow.resume());
  s = await until((s) => s.visible, 3000, 'resume'); await sleep(200); s = await state();
  ok('resume restores controls with nothing held', !s.down.length && s.input.steer === 0);

  // manual throttle
  await page.evaluate(() => { window.__game.services.get('phoneTouch').autoAccel = false; }); await sleep(200);
  const ac = await rect('accel'); s = await state();
  ok('manual mode shows a throttle', ac && ac.w >= 48 && s.input.throttle === 0);
  if (ac) {
    const d2 = await rect('drift');
    await T.down(5, ac.cx, ac.cy); await sleep(200); s = await state(); ok('throttle button drives', s.input.throttle === 1); await R.shot(`${out}/manual.jpg`);
    await T.glide(5, d2.cx, d2.cy, 100); await sleep(600); s = await state();
    ok('sliding from Go to Drift keeps both', s.input.drift && s.input.throttle === 1);
    await T.up(5); await sleep(100); await T.tap(it.cx, it.cy); await sleep(400); s = await state();
    ok('throttle carries through an item tap', s.input.throttle === 1);
    await sleep(800); s = await state(); ok('then lets go', s.input.throttle === 0);
  }
  await page.evaluate(() => { window.__game.services.get('phoneTouch').autoAccel = true; });

  await page.evaluate(() => window.__game.app.stop()); await sleep(300);
  s = await state();
  ok('hidden outside a race', !s.visible && !(await rect('drift')));
} catch (e) { ok('run', false, String(e)); await R.shot(`${out}/fail.jpg`).catch(() => {}); }
ok('no page errors', !R.errors.length, R.errors.slice(0, 5).join(' | '));
fs.writeFileSync(`${out}/check.json`, JSON.stringify(results, null, 1));
await R.close(); srv.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
