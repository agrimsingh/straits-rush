// Checks that every menu and the HUD fit short landscape viewports with safe-area insets, as in iOS Safari.
// usage: node tools/phone/hud/fit.mjs <dist> [outDir] [WxH,WxH,...] [left,right,bottom]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const [dist = 'dist', out = 'out/fit', views = '874x338,750x340,667x320', ins = '62,62,20'] = process.argv.slice(2);
const sizes = views.split(',').map((v) => v.split('x').map(Number));
const [L, R, B] = ins.split(',').map(Number);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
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
const base = `http://127.0.0.1:${srv.address().port}/`;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-blink-features=AutomationControlled', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: L, right: R, bottom: B } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

const MENUS = ['title', 'home', 'home&last=1', 'home&saved=1', 'driver', 'kart', 'event', 'event&setup=1', 'event&mode=gp', 'event&mode=gp&saved=1', 'event&mode=timetrial', 'event&mode=timetrial&setup=1', 'event&mode=knockout',
  'assist', 'loading', 'loading&mode=knockout', 'pause', 'pause&mode=timetrial', 'settings', 'settings&tab=audio', 'settings&tab=controls', 'confirm', 'credits', 'records', 'records&empty=1',
  'results&place=11', 'results&kind=cup', 'results&kind=trial', 'results&kind=knockout&place=1', 'standings', 'standings&kind=final', 'knockedout'];

/** Runs in the page. Lists controls that are covered, off screen or in the insets, and text blocks that collide. */
function auditMenu([L, R, B]) {
  const o = new Set(), W = innerWidth, H = innerHeight;
  const wrap = [...document.querySelectorAll('.sr-screen')].at(-1);
  if (!wrap) return ['no screen'];
  const top = wrap.querySelector('.ev.is-setup .ev-board') ?? wrap;
  const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden'; };
  const name = (e) => `${String(e.className?.baseVal ?? e.className).split(' ')[0] || e.tagName} "${(e.textContent || '').trim().slice(0, 18)}"`;
  const scroller = (e) => { for (let p = e.parentElement; p && p !== top; p = p.parentElement) { const s = getComputedStyle(p); if ((/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 2) || (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 2)) return p; } return null; };
  const ctl = [...top.querySelectorAll('button,[data-nav],[data-ev]')].filter(vis);
  for (const e of ctl) {
    const b = e.getBoundingClientRect(), sc = scroller(e);
    if (sc) { const c = sc.getBoundingClientRect(); if (b.top < c.top - 1 || b.bottom > c.bottom + 1 || b.left < c.left - 1 || b.right > c.right + 1) continue; }
    if (sc && (b.left < L - 4 || b.right > W - R + 8)) continue;
    if (b.left < L - 4 || b.right > W - R + 8 || b.top < -1 || b.bottom > H - B + 6) o.add(`outside ${name(e)} ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`);
    for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.3], [0.8, 0.7]]) {
      const hit = document.elementFromPoint(b.left + b.width * fx, b.top + b.height * fy);
      if (!hit || !(e.contains(hit) || hit.contains(e))) { o.add(`covered ${name(e)} by ${hit ? name(hit) : 'nothing'}`); break; }
    }
  }
  // Blocks of content that must stay apart.
  const blocks = [...top.querySelectorAll('.im-mast > *, .im-side, .im-body > .im-kick, .im-hl, .im-body > .im-lede, .im-body > .im-copy, .im-row, .im-stats > *, .im-figs, .im-tags, .im-index, .im-strip, .ev-mast > *, .ev-info > *, .ev-launch, .ev-saved, .ev-road, .sx-lead > *, .sx-road, .sx-tiles, .sy-head, .im-cover > *')].filter((e) => vis(e) && !scroller(e));
  const box = (e) => { if (e.matches('.im-hl')) { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(), c = e.getBoundingClientRect(); return { left: c.left, right: Math.min(b.right, c.right + 20), top: c.top, bottom: c.bottom }; } return e.getBoundingClientRect(); };
  for (let i = 0; i < blocks.length; i++) {
    const a = box(blocks[i]);
    if (a.top < -2 || a.bottom > H + 2) o.add(`clipped ${name(blocks[i])}`);
    for (let j = i + 1; j < blocks.length; j++) {
      if (blocks[i].contains(blocks[j]) || blocks[j].contains(blocks[i])) continue;
      const b = box(blocks[j]);
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 4 && y > 4) o.add(`overlap ${name(blocks[i])} / ${name(blocks[j])}`);
    }
  }
  return [...o];
}

function auditHud([L, R]) {
  const o = [], W = innerWidth;
  const q = (s) => [...document.querySelectorAll(s)].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden'; }).map((e) => [s, e.getBoundingClientRect()]);
  const hud = ['.ph-left', '.fh-speed', '.hd-map', '.fh-items', '.fh-call', '.hd-ko', '.hd-delta', '.hd-fxs'].flatMap(q);
  const mid = ['.hd-banner', '.hd-call', '.hd-wrong'].flatMap(q);
  const zones = ['[data-touch=steer]', '[data-touch=pause]', '.pt-actions'].flatMap(q);
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
  hud.forEach(([n, a], i) => {
    if (a.left < L - 1 || a.right > W - R + 1) o.push(`outside ${n}`);
    for (const [m, b] of [...hud.slice(i + 1), ...zones, ...mid]) if (hit(a, b)) o.push(`overlap ${n} / ${m}`);
  });
  // Passing messages may cross the empty top of a zone on very cramped screens, but never a drawn control.
  const drawn = ['[data-touch]:not([data-touch=steer])', '[data-touch=steer] > :first-child'].flatMap(q);
  for (const [n, a] of mid) for (const [m, b] of drawn) if (hit(a, b)) o.push(`overlap ${n} / ${m}`);
  return o;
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

let bad = 0;
async function each(name, fn) {
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h }); await sleep(250);
    const r = await page.evaluate(fn, [L, R, B]);
    if (r.length) { bad++; console.log(`FAIL ${name} ${w}x${h}\n  ${r.join('\n  ')}`); }
    if (r.length || process.env.ALL) await page.screenshot({ path: `${out}/${name.replace(/[&=]/g, '_')}_${w}x${h}.jpg`, type: 'jpeg', quality: 70 });
  }
  await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
}
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
for (const m of MENUS) {
  if (only && !only.test(m)) continue;
  await page.goto(`${base}?screen=${m}&reducedMotion=1&calm=1`);
  await page.waitForFunction(() => window.__game?.isReady && document.querySelector('.sr-screen > *'), null, { timeout: 90000 });
  await sleep(m.startsWith('standings') ? 2600 : 900);
  await each(m, auditMenu);
}
// Dialogs opened over the screens that open them.
const OVER = [['event', 'assist'], ['event&mode=gp', 'assist'], ['event&mode=gp', 'confirm'], ['standings', 'confirm'], ['pause', 'confirm'], ['pause', 'settings'], ['settings', 'confirm'], ['home', 'settings'], ['driver', 'confirm'], ['records', 'confirm']];
for (const [m, d] of OVER) {
  if (only && !only.test('over')) continue;
  await page.goto(`${base}?screen=${m}&reducedMotion=1&calm=1`);
  await page.waitForFunction(() => window.__game?.isReady && document.querySelector('.sr-screen > *'), null, { timeout: 90000 });
  await sleep(700);
  await page.evaluate((d) => { if (d === 'confirm') void window.__ui.confirm({ title: 'Sure?', body: 'Check.', confirm: 'Yes' }); else window.__ui.open(d); }, d);
  await sleep(700);
  await each(`over-${d}-on-${m}`, bleed);
}
if (!only || only.test('hud')) {
  await page.goto(`${base}?menu=1&touchHints=0`);
  await page.waitForFunction(() => window.__game?.isReady && window.__ui?.top, null, { timeout: 90000 });
  for (const [mode, track] of [['race', 'river-run'], ['race', 'skyline-glide'], ['knockout', 'river-run'], ['timetrial', 'river-run']]) {
    await page.evaluate(([mode, track]) => { window.__ui.flow.quit(); void window.__ui.flow.launch({ mode, trackId: track }); }, [mode, track]);
    await sleep(600);
    await page.waitForFunction(() => window.__game.app.session?.sim.status.phase === 'racing' && !window.__ui.top, null, { timeout: 60000 });
    await page.evaluate(() => {
      const u = window.__ui, rd = u.reader, f = rd.update.bind(rd);
      rd.update = () => { const v = f(); if (v.mode !== 'timetrial') { v.effects = [{ kind: 'guard', item: 'chope_lane', time: 3, total: 4 }]; v.slots = [{ id: 'kite_x3', count: 3, rolling: false, roll: 1 }, { id: 'durian_trap', count: 1, rolling: false, roll: 1 }]; v.threats = [{ key: '1', item: 'homing_kite', kind: 'seeker', eta: 1.6, bearing: 2.7, distance: 40, rank: 1 }, { key: '2', item: 'takraw_ball', kind: 'shot', eta: 0.9, bearing: -2.5, distance: 15, rank: 1 }]; v.place = 11; } return v; };
      u.ext('raceHud').stage({ banner: true });
    });
    await sleep(700);
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h }); await sleep(600);
      await page.evaluate(() => window.__ui.ext('feelHud').fire({ kind: 'drift', value: 3 })); await sleep(400);
      const r = await page.evaluate(auditHud, [L, R, B]);
      if (r.length) { bad++; console.log(`FAIL hud ${mode} ${track} ${w}x${h}\n  ${r.join('\n  ')}`); }
      await page.screenshot({ path: `${out}/hud_${mode}_${track}_${w}x${h}.jpg`, type: 'jpeg', quality: 70 });
    }
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
  }
}
console.log(`${bad ? 'FAIL' : 'PASS'} ${bad} failing views; ${errors.length} page errors ${errors.slice(0, 2).join(' | ')}`);
await browser.close(); srv.close();
process.exit(bad || errors.length ? 1 : 0);
