// Checks the phone driving defaults through the real menus.
// usage: node tools/phone/touch/flow.mjs <dist> [outDir]
import fs from 'node:fs';
import { open, serve, sleep } from './rig.mjs';

const [dist = 'dist', out = 'out/touch'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const srv = await serve(dist), R = await open();
const { page, touch: T, state, until } = R;
let bad = 0;
const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${info}`); };
const tapSel = async (sel) => { const p = await page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).at(-1); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel); if (p) await T.tap(p[0], p[1]); return !!p; };
try {
  await page.goto(`${srv.url}?menu=1&loadGuard=1&assistPrompt=1`);
  await page.waitForFunction(() => window.__game?.isReady && window.__ui?.top, null, { timeout: 90000 });
  await sleep(1500);
  ok('hidden in menus', !(await state()).visible);
  await page.evaluate(() => { window.__ui.flow.setSel({ mode: 'race' }); window.__ui.reset('home'); window.__ui.open('event'); });
  await sleep(1500);
  await tapSel('.ev-go'); await sleep(1000);
  let s = await state();
  ok('assist prompt opens', s.top === 'assist', s.top);
  await R.shot(`${out}/prompt.jpg`);
  const focus = await page.evaluate(() => document.querySelector('.ea-opt.is-focus')?.dataset.nav);
  ok('prompt preselects assist', focus === 'true', focus);
  await tapSel('.ea-opt[data-nav="true"]');
  const seen = new Set();
  for (let i = 0; i < 600; i++) { s = await state(); if (s.phase) seen.add(`${s.phase}:${s.visible}`); if (s.visible) break; await sleep(50); }
  ok('hidden during intro, shown for countdown', !seen.has('intro:true') && s.visible, [...seen].join(' '));
  ok('menu race has assist and auto-accelerate', s.assist && s.auto);

  await page.evaluate(() => { window.__ui.flow.quit(); window.__ui.flow.setSel({ mode: 'timetrial' }); window.__ui.open('event'); });
  await sleep(1500);
  ok('time trial setup defaults assist off', await page.evaluate(() => !window.__ui.settings.value.steerAssist && !window.__ui.settings.assisted));
  await tapSel('.ev-go');
  s = await until((s) => s.visible, 40000, 'trial');
  const key = await page.evaluate(() => window.__game.sim.services.clockRun?.key);
  ok('time trial runs unassisted with auto-accelerate', !s.assist && s.auto && key && !key.assisted, JSON.stringify(key));

  await page.evaluate(() => window.__ui.flow.quit());
  await sleep(500);
  ok('back home restores the race default', await page.evaluate(() => window.__ui.settings.value.steerAssist));
  ok('hidden after quitting', !(await state()).visible);

  await page.evaluate(() => { window.__ui.flow.launch({ mode: 'race', laps: 1, racers: 2 }); });
  s = await until((s) => s.phase === 'racing' && s.visible, 40000, 'race');
  await page.evaluate(() => { const r = window.__game.app.session, g = r.sim.services.race, me = g.racers[r.focus]; me.finished = true; r.sim.karts[r.focus].progress.finished = true; });
  s = await until((s) => !s.visible, 3000, 'finish').catch(() => state());
  ok('hidden after finishing', !s.visible);
} catch (e) { ok('run', false, String(e)); await R.shot(`${out}/flow-fail.jpg`).catch(() => {}); }
ok('no page errors', !R.errors.length, R.errors.slice(0, 3).join(' | '));
await R.close(); srv.close(); process.exit(bad ? 1 : 0);
