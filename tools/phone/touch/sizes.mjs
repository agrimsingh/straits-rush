// Checks placement at several phone sizes, with and without safe-area insets, and gamepad hand-over.
// usage: node tools/phone/touch/sizes.mjs <dist> [outDir]
import fs from 'node:fs';
import { open, serve, sleep } from './rig.mjs';

const [dist = 'dist', out = 'out/touch'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const srv = await serve(dist), R = await open();
const { page, touch: T, rect, state, until } = R;
let bad = 0;
const ok = (n, p, i = '') => { if (!p) bad++; console.log(`${p ? 'PASS' : 'FAIL'} ${n} ${i}`); };
await page.addInitScript(() => {
  const pad = { id: 'Xbox 360 Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), timestamp: 0 };
  window.__pad = pad; window.__padOn = false;
  navigator.getGamepads = () => [window.__padOn ? pad : null, null, null, null];
});
try {
  await page.goto(`${srv.url}?track=marina-night&karts=6&countdown=0&loadGuard=1&touchHints=0`);
  await page.waitForFunction(() => window.__game?.isReady && window.__game.app.session, null, { timeout: 90000 });
  await until((s) => s.visible);
  await page.evaluate(() => window.__game.setInput({ throttle: 0.3 }));
  for (const [w, h, l, b] of [[667, 375, 0, 0], [844, 390, 47, 21], [932, 430, 59, 21], [874, 338, 62, 20], [844, 390, 0, 0]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(([l, b]) => { const s = document.documentElement.style; s.setProperty('--phone-safe-l', `${l}px`); s.setProperty('--phone-safe-r', `${l}px`); s.setProperty('--phone-safe-b', `${b}px`); dispatchEvent(new Event('resize')); }, [l, b]);
    await R.give('takraw_x3'); await page.evaluate(() => { const r = window.__game.app.session; r.sim.services.items.give(r.focus, 'kopi_boost'); });
    await sleep(900);
    const rs = {}; for (const k of ['steer', 'drift', 'item', 'brake', 'pause']) rs[k] = await rect(k);
    const inside = Object.values(rs).every((r) => r && r.w >= 48 && r.h >= 48 && r.x >= l && r.x + r.w <= w - l && r.y >= 0 && r.y + r.h <= h - b);
    ok(`${w}x${h} insets ${l}/${b}`, inside && rs.steer.x + rs.steer.w < rs.brake.x, JSON.stringify(Object.values(rs).map((r) => [r.x, r.y].map(Math.round))));
    await R.shot(`${out}/size-${w}-${l}.jpg`);
    // gutter touch
    await T.down(1, w - 3, h - 3); await sleep(100);
    ok(`${w}x${h} corner gutter reaches drift`, (await state()).down.includes('drift'));
    await T.up(1);
  }
  await page.evaluate(() => { window.__game.setInput(null); window.__padOn = true; window.__pad.buttons[0] = { pressed: true, touched: true, value: 1 }; });
  await sleep(400);
  let s = await state();
  ok('gamepad drives and puts touch controls away', !s.visible && s.input.throttle === 1, JSON.stringify({ v: s.visible, on: await page.evaluate(() => document.documentElement.classList.contains('pt-on')) }));
  await page.evaluate(() => { window.__pad.buttons[0] = { pressed: false, touched: false, value: 0 }; });
  await sleep(500); await R.shot(`${out}/gamepad.jpg`);
  await T.tap(420, 200); await sleep(300);
  s = await state();
  ok('a touch brings them back', s.visible);
} catch (e) { ok('run', false, String(e)); }
ok('no page errors', !R.errors.length, R.errors.slice(0, 3).join(' | '));
await R.close(); srv.close(); process.exit(bad ? 1 : 0);
