// Smoke test in WebKit with an iPhone profile.
// usage: node tools/phone/touch/webkit.mjs <dist> [outDir]
import fs from 'node:fs';
import { webkit } from 'playwright-core';
import { serve, sleep } from './rig.mjs';

const [dist = 'dist', out = 'out/touch'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const srv = await serve(dist);
const browser = await webkit.launch(process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {});
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
const page = await ctx.newPage();
const errors = []; let bad = 0;
page.on('pageerror', (e) => errors.push(String(e)));
const ok = (n, p, i = '') => { if (!p) bad++; console.log(`${p ? 'PASS' : 'FAIL'} ${n} ${i}`); };
const st = () => page.evaluate(() => { const g = window.__game, r = g.app.session, k = r.sim.karts[r.focus]; return { vis: g.services.get('phoneTouch')?.visible, speed: k.speed, input: { ...r.sim.inputs[r.focus] }, drift: k.ext.handling.driftDir, top: window.__ui.top }; });
const c = (k) => page.evaluate((k) => { const r = document.querySelector(`[data-touch="${k}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, k);
const ptr = (type, id, x, y, k) => page.evaluate(([type, id, x, y, k]) => { const t = k ? document.querySelector(`[data-touch="${k}"]`) : (window.__t[id]); (window.__t ??= {})[id] = t; t.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 })); }, [type, id, x, y, k]);
try {
  await page.goto(`${srv.url}?track=river-run&karts=1&countdown=0&loadGuard=1`);
  await page.waitForFunction(() => window.__game?.isReady && window.__game.services.get('phoneTouch')?.visible, null, { timeout: 90000 });
  await page.waitForFunction(() => { const r = window.__game.app.session; return r.sim.karts[r.focus].speed > 20; }, null, { timeout: 20000 });
  ok('drives', true);
  const [sx, sy] = await c('steer'), [dx, dy] = await c('drift'), [bx, by] = await c('brake'), [px, py] = await c('pause');
  await ptr('pointerdown', 1, sx, sy, 'steer'); await ptr('pointermove', 1, sx - 60, sy);
  await ptr('pointerdown', 2, dx, dy, 'drift'); await sleep(600);
  let s = await st();
  ok('steer and drift together', s.input.steer > 0.9 && s.drift === 1, JSON.stringify(s.input));
  await page.screenshot({ path: `${out}/webkit.jpg`, type: 'jpeg', quality: 80 });
  await ptr('pointerup', 1, sx - 60, sy); await ptr('pointercancel', 2, dx, dy); await sleep(300);
  s = await st(); ok('released', s.input.steer === 0 && !s.input.drift);
  await ptr('pointerdown', 3, bx, by, 'brake'); await sleep(200); s = await st(); await ptr('pointerup', 3, bx, by);
  ok('brake', s.input.brake === 1);
  await page.touchscreen.tap(px, py); await sleep(500);
  s = await st(); ok('real tap pauses', s.top === 'pause', s.top);
} catch (e) { ok('run', false, String(e)); await page.screenshot({ path: `${out}/webkit-fail.jpg`, type: 'jpeg' }).catch(() => {}); }
ok('no page errors', !errors.length, errors.slice(0, 3).join(' | '));
await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
