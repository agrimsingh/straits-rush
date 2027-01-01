// Plays the phone version by touch alone: menus, race, rotate, pause, resume, finish, results, next race, quit.
// usage: [WEBKIT=1] node tools/phone/hud/flow.mjs <dist> [outDir] [WxH]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium, webkit } from 'playwright-core';

const [dist = 'dist', out = 'out/hud', view = '844x390'] = process.argv.slice(2);
const [W, H] = view.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const D = path.resolve(dist);
const srv = http.createServer((q, s) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(D, p === '/' ? 'index.html' : p);
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': st.size });
    fs.createReadStream(f).pipe(s);
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));

const ios = !!process.env.WEBKIT;
const browser = ios ? await webkit.launch() : await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-blink-features=AutomationControlled', '--ignore-gpu-blocklist'] });
const userAgent = ios ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });

let bad = 0;
const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${info}`); };
const shot = (n) => page.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 80 });
const state = () => page.evaluate(() => {
  const u = window.__ui, g = window.__game, r = g?.app?.session;
  return { top: u?.top ?? null, paused: !!g?.app?.paused, phase: r?.sim.status.phase ?? null, t: r?.sim.time ?? 0, track: r?.track.def.id ?? null, rot: !!document.querySelector('.ph-rot.on'), touch: !!g?.ctx?.services.get('phoneTouch')?.visible, hasTouch: !!g?.ctx?.services.get('phoneTouch') };
});
async function until(what, f, ms = 40000) {
  const end = Date.now() + ms; let s;
  while (Date.now() < end) { s = await state(); if (f(s)) return s; await sleep(150); }
  throw new Error(`timeout: ${what} ${JSON.stringify(s)}`);
}
const at = async (id, ms) => { const s = await until(id, (s) => s.top === id, ms); await sleep(700); return s; };

/** Tap the visible control matching a selector and, optionally, its text. Fails when something covers it. */
async function tap(sel, text) {
  const p = await page.evaluate(([sel, text]) => {
    const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && !e.closest('.is-under') && (!text || new RegExp(text, 'i').test(e.textContent + ' ' + (e.getAttribute('aria-label') ?? ''))));
    const e = all[0]; if (!e) return null;
    const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = document.elementFromPoint(x, y);
    return { x, y, w: r.width, h: r.height, hit: !!hit && (e.contains(hit) || hit.contains(e)), by: hit ? String(hit.className?.baseVal ?? hit.className) : 'nothing' };
  }, [sel, text]);
  if (!p) throw new Error(`no control ${sel} ${text ?? ''}`);
  if (!p.hit) throw new Error(`${sel} ${text ?? ''} is covered by ${p.by}`);
  await page.touchscreen.tap(p.x, p.y);
  await sleep(450);
}

/** Controls that leave the screen or are too small to hit, and any key caps on show. */
async function audit(name) {
  const r = await page.evaluate(() => {
    const vis = (e) => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && !e.closest('.is-under'); };
    const scrolls = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX + s.overflowY) && (p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2)) return true; } return false; };
    const o = [];
    for (const e of document.querySelectorAll('.sr-screen :is(button,[data-nav],[data-ev]), .sr-footer button')) {
      if (!vis(e)) continue;
      const b = e.getBoundingClientRect(), n = (e.textContent || e.getAttribute('aria-label') || e.className).trim().slice(0, 24);
      if (!scrolls(e) && (b.left < -2 || b.top < -2 || b.right > innerWidth + 2 || b.bottom > innerHeight + 2)) o.push(`offscreen ${n}`);
      if (Math.min(b.width, b.height) < 34) o.push(`small ${n} ${Math.round(b.width)}x${Math.round(b.height)}`);
      const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      if (!scrolls(e) && !(e.closest('.ev.is-setup') && !e.closest('.ev-board')) && hit && !e.contains(hit) && !hit.contains(e)) o.push(`covered ${n}`);
    }
    for (const e of document.querySelectorAll('.sr-root kbd')) if (vis(e)) o.push(`key ${e.textContent}`);
    return o;
  });
  if (await page.evaluate(() => document.querySelector('.sr-screen.is-under:not([style*="none"])'))) r.push(...await page.evaluate(bleed));
  ok(`${name} fits`, !r.length, r.join('; '));
  await shot(name);
}

/** Runs in the page. Lists parts of covered screens that paint over the top one. */
function bleed() {
  const all = [...document.querySelectorAll('.sr-screen')], top = all.at(-1), under = all.slice(0, -1).filter((e) => e.getClientRects().length);
  if (!top || !under.length) return ['no screen underneath'];
  const st = document.createElement('style');
  st.textContent = '.sr-screen.is-under, .sr-screen.is-under * { pointer-events: auto !important; }';
  document.head.appendChild(st);
  const o = new Set();
  for (let x = 4; x < innerWidth; x += 12) for (let y = 4; y < innerHeight; y += 12) {
    const hit = document.elementFromPoint(x, y);
    if (hit && under.some((u) => u.contains(hit))) o.add(`${String(hit.className?.baseVal ?? hit.className) || hit.tagName} paints over ${top.dataset.screen}`);
  }
  st.remove();
  return [...o];
}

async function pause() {
  const s = await state();
  if (s.hasTouch) { await until('controls', (s) => s.touch); await tap('[data-touch="pause"]'); }
  else await page.evaluate(() => window.__ui.flow.pause());
  await at('pause');
}

/** Run the clock forward with the autopilot driving, then let the game open results itself. */
async function finish() {
  await page.evaluate(() => {
    const g = window.__game, r = g.app.session, gp = r.sim.services.gameplay;
    if (gp?.auto) gp.auto[r.focus] = true;
    r.sim.karts[r.focus].assist = true;
    const ki = g.ctx.services.get('kartInput'); if (ki) ki.autoAccel = true;
  });
  for (let i = 0; i < 80; i++) {
    const done = await page.evaluate(() => { const u = window.__ui; if (u.flow.finishing || u.top) return true; window.__game.advance(5); return false; });
    if (done) break;
    await sleep(50);
  }
  await sleep(1200);
  await shot('finish');
  await page.touchscreen.tap(W / 2, H / 2);
  await at('results', 30000);
  await sleep(800);
}

try {
  await page.goto(`http://127.0.0.1:${srv.address().port}/?menu=1&loadGuard=1&assistPrompt=1`);
  await page.waitForFunction(() => window.__game?.isReady && window.__ui?.top, null, { timeout: 90000 });
  ok('viewport covers the screen', await page.evaluate(() => document.querySelector('meta[name=viewport]').content.includes('viewport-fit=cover')));
  await at('title'); await audit('title');
  await page.touchscreen.tap(W / 2, H / 2);
  await at('home'); await audit('home');
  const modes = await page.evaluate(() => window.__ui.catalog.modes.map((m) => m.mode));
  ok('no free roam', !modes.includes('freeroam') && !(await page.evaluate(() => window.__ui.has('map'))), modes.join(','));

  await tap('.im-link', 'settings'); await at('settings'); await audit('settings');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.sy-tab')].map((t) => t.dataset.tab));
  ok('no desktop quality choice', !(await page.$('[data-nav=quality]')), tabs.join(','));
  if (!ios && tabs.includes('audio')) {
    await tap('.sy-tab[data-tab=audio]');
    const cdp = await ctx.newCDPSession(page), b = await page.locator('[data-nav="volume.master"] .sy-hit').boundingBox();
    const vol = () => page.evaluate(() => window.__ui.settings.value.volume.master), v0 = await vol();
    const swipe = async (x, y, dx, dy) => {
      const t = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * k, y: y + dy * k }] });
      await t('touchStart', 0);
      for (let i = 1; i <= 10; i++) { await t('touchMove', i / 10); await sleep(16); }
      await t('touchEnd'); await sleep(500);
    };
    await swipe(b.x + b.width * 0.3, b.y + b.height / 2, 4, -90);
    ok('a swipe over a slider scrolls', (await vol()) === v0 && (await page.evaluate(() => document.querySelector('.sy-list').scrollTop > 20)));
    await page.evaluate(() => { document.querySelector('.sy-list').scrollTop = 0; }); await sleep(300);
    await swipe(b.x + b.width * 0.7, b.y + b.height / 2, -b.width * 0.4, 0);
    ok('a sideways drag moves the slider', (await vol()) < v0 - 0.2, String(await vol()));
    await page.touchscreen.tap(b.x + b.width * 0.8, b.y + b.height / 2); await sleep(300);
    ok('a tap sets the slider', Math.abs((await vol()) - 0.8) < 0.15, String(await vol()));
  }
  await tap('.sy-tab[data-tab=controls]'); await audit('controls');
  ok('no key bindings', !(await page.$('.sy-cap')));
  await tap('.sy-tab[data-tab=interface]');
  await tap('[data-nav=showTimer]');
  ok('toggle works', await page.evaluate(() => !window.__ui.settings.value.showTimer));
  await tap('[data-nav=showTimer]');
  if (!ios) {
    const cdp = await ctx.newCDPSession(page), b = await page.locator('.sy-list').boundingBox();
    const x = b.x + 40, y = b.y + b.height - 20, t = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
    await t('touchStart', y);
    for (let i = 1; i <= 10; i++) { await t('touchMove', y - i * 14); await sleep(16); }
    await t('touchEnd'); await sleep(400);
    ok('lists scroll by touch', await page.evaluate(() => document.querySelector('.sy-list').scrollTop > 40));
  }
  await tap('.sy-backbtn'); await at('home');
  await tap('.im-link', 'records'); await at('records'); await audit('records');
  const other = await page.evaluate(() => document.querySelector('.rs-filter:not(.is-on)').dataset.tab);
  await tap(`.rs-filter[data-tab=${other}]`);
  ok('records filter switches', await page.evaluate((t) => document.querySelector(`.rs-filter[data-tab=${t}]`).classList.contains('is-on'), other));
  await tap('.rs-backbtn'); await at('home');

  // A single race.
  await tap('.im-go'); await at('driver'); await audit('driver');
  await tap('.im-pick:not(.is-on)');
  await tap('.im-go'); await sleep(500); await audit('kart');
  await tap('.ph-back');
  ok('back returns to drivers', await page.evaluate(() => document.querySelector('.im-driver').dataset.zone === 'r'));
  await tap('.im-act', 'skip'); await at('event'); await audit('event');
  await tap('.ev-cls:not(.is-on)');
  await tap('.ev-setup'); await audit('setup');
  await tap('.ev-opt[aria-label=Racers] [data-d="-1"]');
  ok('setup stepper works', await page.evaluate(() => window.__ui.flow.sel.racers < 12));
  await tap('.ev-done');
  await tap('.ev-go');
  if ((await state()).top === 'assist') { await sleep(500); await audit('assist'); await tap('.ea-opt'); }

  await until('racing', (s) => !s.top && s.phase === 'racing', 60000);
  await sleep(1500); await shot('race');
  ok('HUD pause hidden', await page.evaluate(() => !document.querySelector('.hd-pause')?.getClientRects().length));

  await page.setViewportSize({ width: H, height: W });
  const held = await until('rotate prompt', (s) => s.rot && s.paused, 3000);
  await sleep(600); await shot('rotate');
  ok('portrait holds the race', (await state()).t === held.t);
  await page.setViewportSize({ width: W, height: H });
  await until('resume after rotating', (s) => !s.rot && !s.paused && s.t > held.t + 0.3, 5000);
  ok('landscape resumes', true);

  await pause(); await audit('pause');
  await tap('[data-nav=settings]'); await at('settings'); await tap('.sy-backbtn'); await at('pause');
  await tap('[data-nav=resume]');
  await until('resumed', (s) => !s.top && !s.paused, 5000); ok('resume works', true);

  await finish(); await audit('results');
  await tap('.rs-act', 'race again');
  await until('second race', (s) => !s.top && s.phase, 40000); ok('race again works', true);
  await pause();
  await tap('[data-nav=quit]'); await at('confirm'); await audit('confirm');
  await tap('.sy-actions [data-nav]', '^\\s*quit');
  await at('home'); ok('quit works', !(await state()).track);

  // A cup, for the next race.
  await tap('.im-tab', 'championship|cup'); await tap('.im-go'); await at('driver');
  await tap('.im-act', 'skip'); await at('event'); await audit('cup');
  await page.setViewportSize({ width: H, height: W }); await sleep(300);
  await page.evaluate(() => document.querySelector('.ev-go').click());
  await until('launch waits for landscape', (s) => s.rot && !s.track, 5000); ok('launch waits for landscape', true);
  await page.setViewportSize({ width: W, height: H });
  const first = await until('cup race', (s) => !s.top && s.phase === 'racing', 60000);
  await finish();
  await tap('.rs-act.is-main'); await at('standings'); await sleep(2500); await audit('standings');
  await tap('.rs-act', 'next race');
  const next = await until('next race', (s) => !s.top && s.phase && s.track !== first.track, 60000);
  ok('next race works', true, next.track);
  await finish();
  await tap('.rs-act.is-main'); await at('standings'); await sleep(1500);
  await tap('.rs-act', 'quit');
  if ((await state()).top === 'confirm') { await sleep(400); await tap('.sy-actions [data-nav]:last-child'); }
  await at('home'); ok('quit from standings works', true);
} catch (e) { ok('run', false, String(e)); await shot('fail').catch(() => {}); }
ok('no page errors', !errors.length, errors.slice(0, 3).join(' | '));
await browser.close(); srv.close();
process.exit(bad ? 1 : 0);
