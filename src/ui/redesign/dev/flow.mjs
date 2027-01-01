// Drive the real game from a cold start: title, home, driver, kart, event, loading, race, pause, settings,
// results, then from results back to driver and event and out to home.
// node src/ui/redesign/dev/flow.mjs [--input=keyboard,mouse,gamepad] [--url=http://127.0.0.1:5173] [--size=1280x720]
//   [--query=quality=low&assistPrompt=1] [--shots=out/flow] [--timeout=180]
// Controls are found by role, accessible name, focus, a shared action class and window.__ui state.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const inputs = arg('input', 'keyboard,mouse,gamepad').split(',');
const [width, height] = arg('size', '1280x720').split('x').map(Number);
const query = arg('query', 'quality=low&assistPrompt=1'), shots = arg('shots'), slow = Number(arg('timeout', '180')) * 1000;
mkdirSync(shots ?? 'out/flow', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, msg) => { if (!ok) throw new Error(msg); };

const KEYS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', confirm: 'Enter', back: 'Escape', pause: 'Escape', next: 'KeyE', skip: 'KeyC', drive: 'ArrowUp' };
const PAD = { up: 12, down: 13, left: 14, right: 15, confirm: 0, back: 1, pause: 9, next: 5, skip: 3, drive: 0 };
// Labels change between rounds, so match them loosely and prefer the shared main-action class.
const GO = /\b(go|start|race|play|select|choose|pick|confirm|continue|next|done|drive|ready|launch|keep|enter|join|ok)\b/i;
const START = /\b(start|go|race|drive|launch|play|begin|enter)\b/i;
const DRIVER = /\b(driver|racer|character|garage|rider|loadout)\b/i;
const MAIN = '.im-go, .rs-act.is-main, [data-nav-primary]';

/** Runs in the page before the game loads. */
function install([usePad, MAIN]) {
  if (usePad) {
    const pad = { id: 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    navigator.getGamepads = () => [pad, null, null, null];
    window.__flowPad = (i, on) => { pad.buttons[i] = { pressed: on, touched: on, value: on ? 1 : 0 }; pad.timestamp = performance.now(); };
  }
  const ids = new WeakMap(), els = new Map();
  let n = 0;
  const idOf = (el) => { if (!el) return 0; if (!ids.has(el)) { ids.set(el, ++n); els.set(n, el); } return ids.get(el); };
  const entry = () => window.__ui?.stack?.at(-1);
  const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby');
    const named = el.getAttribute('aria-label') || (by && by.split(' ').map((i) => document.getElementById(i)?.textContent).join(' ')) || el.getAttribute('title');
    if (named) return clean(named);
    const c = el.cloneNode(true);
    c.querySelectorAll('[aria-hidden="true"], kbd').forEach((x) => x.remove());
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), parts = [];
    while (w.nextNode()) parts.push(w.currentNode.data);
    return clean(parts.join(' ')) || clean(el.textContent);
  };
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const CONTROLS = 'button, a[href], [data-nav], [role=button], [role=tab], [role=switch], [role=option], [role=radio], [role=checkbox], [role=menuitem], [role=link]';
  const describe = (el) => {
    const r = el.getBoundingClientRect();
    return { id: idOf(el), name: nameOf(el), role: el.getAttribute('role') || el.tagName.toLowerCase(), nav: el.hasAttribute('data-nav'),
      marked: el.matches(MAIN), main: el.matches(MAIN) || [...el.querySelectorAll('kbd')].some((k) => Object.values(k.dataset).includes('confirm')),
      off: el.disabled || el.getAttribute('aria-disabled') === 'true', checked: el.getAttribute('aria-checked'), selected: el.getAttribute('aria-selected'),
      x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const focused = () => { const e = entry(); if (!e) return null; const a = document.activeElement; return e.handle.focus.current ?? (a && e.wrap.contains(a) ? a : null); };
  window.__flow = {
    state() {
      const ui = window.__ui, e = entry(), v = ui?.view;
      return { top: ui?.top ?? null, mounted: !!e?.screen, device: ui?.input.device, focus: idOf(focused()), sel: { ...ui?.flow.sel },
        race: !!ui?.race, paused: !!ui?.ctx.game.paused, phase: v?.phase, clock: v?.clock ?? 0, speed: v?.speed ?? 0, outcome: !!ui?.flow.outcome };
    },
    controls() { const e = entry(); return e ? [...e.wrap.querySelectorAll(CONTROLS)].filter(shown).map(describe) : []; },
    hints() { return [...(window.__ui.footer?.querySelectorAll('button') ?? [])].filter(shown).map(describe); },
    point(id) { const el = els.get(id); if (!el?.isConnected) return null; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
    watch() { const seen = window.__flowSeen = []; window.__ui.on('screen', (e) => seen.push(e.screen)); },
    frames: (k = 2) => new Promise((r) => { const f = () => (--k <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }),
  };
}

async function run(browser, url, input) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage(), errors = [], t0 = Date.now();
  let step = 'boot', count = 0;
  const log = (m) => console.log(`[${input} ${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s] ${m}`);
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && /\[ui/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(install, [input === 'gamepad', MAIN]);

  const F = (fn, a) => page.evaluate(([fn, a]) => window.__flow[fn](a), [fn, a]);
  const state = () => F('state');
  const until = async (what, ok, ms = 15000) => {
    const end = Date.now() + ms;
    for (;;) {
      const s = await state();
      if (ok(s)) return s;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what} (screen: ${s.top}, phase: ${s.phase})`);
      await sleep(100);
    }
  };
  const shot = (name) => shots && page.screenshot({ path: `${shots}/${input}-${String(++count).padStart(2, '0')}-${name}.jpg`, quality: 80 });
  const at = async (id, ms) => {
    step = id;
    await until(id, (s) => s.top === id && s.mounted, ms);
    await sleep(500);
    log(id);
    await shot(id);
  };

  const hold = async (a, on) => {
    if (input === 'gamepad') { await page.evaluate(([i, on]) => window.__flowPad(i, on), [PAD[a], on]); await F('frames', 2); }
    else await page.keyboard[on ? 'down' : 'up'](KEYS[a]);
  };
  const press = async (a) => { await hold(a, true); await hold(a, false); await sleep(80); };
  const click = async (c) => {
    const p = await F('point', c.id);
    check(p, `"${c.name}" disappeared before it could be clicked`);
    await page.mouse.move(p.x, p.y, { steps: 3 });
    await sleep(80);
    const q = (await F('point', c.id)) ?? p;
    await page.mouse.click(q.x, q.y);
    await sleep(150);
  };

  /** Walk focus to a control with directions only, trying the likeliest way first and exploring dead ends. */
  const reach = async (id, max = 60) => {
    const tried = new Map(), top = (await state()).top;
    for (let i = 0; i < max; i++) {
      const s = await state();
      check(s.top === top, `left ${top} for ${s.top} while moving focus`);
      if (s.focus === id) return;
      const all = await F('controls'), to = all.find((c) => c.id === id), from = all.find((c) => c.id === s.focus);
      check(to, 'the control being reached disappeared');
      const dx = from ? to.x - from.x : 0, dy = from ? to.y - from.y : 1;
      const h = dx > 0 ? 'right' : 'left', v = dy > 0 ? 'down' : 'up', oh = h === 'right' ? 'left' : 'right', ov = v === 'down' ? 'up' : 'down';
      const order = Math.abs(dx) > Math.abs(dy) ? [h, v, ov, oh] : [v, h, oh, ov];
      const done = tried.get(s.focus) ?? new Set();
      tried.set(s.focus, done);
      const d = order.find((x) => !done.has(x)) ?? order[i % 4];
      done.add(d);
      await press(d);
    }
    throw new Error(`could not move focus to "${(await F('controls')).find((c) => c.id === id)?.name}" on ${top}`);
  };
  const find = async (re, list) => (list ?? await F('controls')).filter((c) => !c.off).find((c) => re.test(c.name));
  const named = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const activate = async (c) => {
    check(c, `no matching control on ${step}: ${(await F('controls')).map((x) => x.name).join(', ')}`);
    if (input === 'mouse') return click(c);
    await reach(c.id);
    await press('confirm');
  };
  const focusedControl = async () => { const s = await state(); return (await F('controls')).find((c) => c.id === s.focus); };
  /** Take the screen's main action. */
  const proceed = async (re = GO, seek = false) => {
    const all = (await F('controls')).filter((c) => !c.off && !['tab', 'option', 'radio', 'switch'].includes(c.role)), cur = await focusedControl();
    // The main action is marked as such or shows the confirm key, else it is worded like one.
    const marked = all.filter((c) => c.marked), mains = marked.length ? marked : all.filter((c) => c.main);
    const go = (await find(re, mains)) ?? mains[0] ?? (await find(re, all));
    if (input === 'mouse') return click(go ?? cur ?? check(false, `no main action on ${step}: ${all.map((c) => c.name).join(', ')}`));
    if (seek === 1 && cur && go) await reach(go.id, 20).catch(() => {});
    await press(seek > 1 ? 'skip' : 'confirm');
  };
  const back = async () => {
    if (input !== 'mouse') return press('back');
    await click((await find(/^back\b/i)) ?? (await find(/back/i, await F('hints'))) ?? check(false, `no back button on ${step}`));
  };
  /** Catalog entries that have a control on screen. */
  const options = async (list) => {
    const all = (await F('controls')).filter((c) => !c.off);
    const exact = (x) => all.find((c) => c.name.toLowerCase() === x.name.toLowerCase() || c.name.toLowerCase().startsWith(`${x.name.toLowerCase()},`));
    const strict = list.some(exact);
    return list.map((x) => ({ ...x, c: strict ? exact(x) : all.find((c) => named(x.name).test(c.name)) })).filter((x) => x.c);
  };
  /** Pick an entry other than the current one. Returns its id, undefined when unknown, or null when there was no way to. */
  const browse = async (list, current, dir) => {
    const opts = await options(list);
    const i = opts.findIndex((x) => x.id === current), pick = opts.length > 1 ? opts[(i + 1) % opts.length] : null;
    if (input === 'mouse') { if (pick) await click(pick.c); return pick?.id ?? null; }
    const cur = await focusedControl();
    if (pick?.c.nav && cur && opts.some((x) => x.c.id === cur.id)) { await reach(pick.c.id); return pick.id; }
    await press(dir);
    return undefined;
  };
  /** Press on until the game leaves this screen, answering the one-time assist offer. */
  const leave = async (from, re) => {
    for (let i = 0, tries = 0; tries < 8; tries++) {
      const was = (await state()).focus;
      await proceed(re, i);
      const now = await state();
      // Confirming a choice can just hand focus on to the main action.
      if (input !== 'mouse' && now.top === from && now.focus !== was && !i) continue;
      const s = await until(`to leave ${from}`, (s) => s.top !== from, 2500).catch(() => null);
      if (!s) { i++; continue; }
      if (s.top === 'assist') {
        await at('assist');
        if (input === 'mouse') await click((await focusedControl()) ?? (await F('controls'))[0]); else await press('confirm');
        await until('the assist offer to close', (s) => s.top !== 'assist');
      }
      return;
    }
    throw new Error(`stuck on ${from}`);
  };

  const garage = async () => {
    await at('driver');
    const before = (await state()).sel;
    check(before.mode === 'race', `expected a race, got mode ${before.mode}`);
    const racer = await browse(cat.racers, before.racerId, 'right');
    const karts = await options(cat.karts);
    let kart;
    if (karts.length > 1 && !karts[0].c.nav) {
      // One combined picker: choose the kart here and confirm once.
      step = 'kart'; log('kart (on the driver screen)');
      kart = await browse(cat.karts, before.kartId, 'next');
      await proceed();
    } else {
      // Two stages: confirming the driver leads to the karts, on this screen or on `kart`.
      if (input !== 'mouse') await press('confirm');
      else if (!(await options(cat.racers))[0]?.c.nav) await proceed();
      await until('the kart step', (s) => s.top !== 'driver' || s.sel.racerId !== before.racerId, 4000).catch(() => {});
      await sleep(900);
      const s = await state();
      check(s.top === 'kart' || s.top === 'driver', `skipped kart selection and went to ${s.top}`);
      if (s.top === 'kart') await at('kart'); else log('kart');
      step = 'kart';
      kart = await browse(cat.karts, s.sel.kartId, 'right');
      await leave(s.top);
    }
    await at('event');
    const after = (await state()).sel;
    for (const [k, want, list] of [['racerId', racer, cat.racers], ['kartId', kart, cat.karts]]) {
      if (list.length < 2 || want === null) continue;
      if (want) check(after[k] === want, `${k} is ${after[k]}, expected ${want}`);
      else check(after[k] !== before[k], `${k} stayed ${after[k]} after browsing`);
    }
    log(`chose ${after.racerId} in ${after.kartId}`);

  };

  let cat;
  try {
    // Unknown query keys skip the menus unless menu=1 is given.
    await page.goto(`${url}/?menu=1&${query}`);
    await page.waitForFunction(() => window.ready && window.__ui, null, { timeout: slow });
    await F('watch');
    cat = await page.evaluate(() => {
      const c = window.__ui.catalog, pick = (l) => l.map((x) => ({ id: x.id, name: x.name }));
      return { mode: c.mode('race').name, racers: pick(c.selectableRacers), karts: pick(c.karts) };
    });

    await at('title');
    if (input === 'mouse') await page.mouse.click(width / 2, height / 2); else await press('confirm');

    await at('home');
    check((await state()).device === input, `the game thinks the device is ${(await state()).device}`);
    const mode = await find(named(cat.mode));
    if (input === 'mouse') {
      // Some layouts select on the first click and enter on the second.
      for (let i = 0; i < 2 && mode && (await state()).top === 'home'; i++) await click(mode);
      if ((await state()).top === 'home') await proceed();
    } else {
      if (mode?.nav) await reach(mode.id);
      else for (let i = 0; i < 8 && (await find(named(cat.mode)))?.selected === 'false'; i++) await press('right');
      await press('confirm');
    }

    await garage();
    await leave('event', START);
    step = 'loading';
    await until('the loading screen', (s) => s.top === 'loading' || (s.race && !s.top));
    check((await page.evaluate(() => window.__flowSeen)).includes('loading'), 'the race launched without the loading screen');
    log('loading');
    await sleep(400);
    await shot('loading');
    step = 'race';
    await until('the race to load', (s) => s.race && !s.top, slow);
    log('race');
    await until('the green light', (s) => s.phase === 'racing' || s.clock > 0, 60000);
    if (input === 'mouse') { const c0 = (await state()).clock; await until('the clock to run', (s) => s.clock > c0 + 1); }
    else { await hold('drive', true); await until('the kart to move', (s) => s.speed > 3, 20000); await hold('drive', false); }
    await shot('race');

    if (input === 'mouse') await page.getByRole('button', { name: /pause/i }).first().click({ timeout: 10000 }); else await press('pause');
    await at('pause');
    check((await state()).paused, 'the game kept running behind the pause menu');
    await activate(await find(/settings|options/i));

    await at('settings');
    const tab = (await F('controls')).find((c) => c.role === 'tab' && /assist/i.test(c.name));
    check(tab, 'no assists tab in settings');
    if (input === 'mouse') await click(tab);
    else for (let i = 0; i < 6 && (await find(/assist/i, (await F('controls')).filter((c) => c.role === 'tab')))?.selected !== 'true'; i++) await press('next');
    await sleep(300);
    const sw = (await F('controls')).find((c) => c.role === 'switch' && !c.off);
    check(sw, 'no switch in settings');
    await activate(sw);
    await sleep(200);
    const now = (await F('controls')).find((c) => c.role === 'switch' && c.name === sw.name);
    check(now && now.checked !== sw.checked, `"${sw.name}" did not toggle`);
    log(`toggled ${sw.name}`);
    await back();

    await at('pause');
    await activate(await find(/resume|continue|back to (the )?race|keep racing/i));
    const c1 = (await until('the race to resume', (s) => !s.top && !s.paused)).clock;
    await until('the clock to run again', (s) => s.clock > c1 + 0.5);

    // A full race takes minutes, so end it through the race rules and let the game open results itself.
    step = 'finish';
    await page.evaluate(async () => {
      const ui = window.__ui;
      try {
        const m = await import('/src/sim/race/race.ts'), r = m.raceOf(ui.race.sim);
        for (const x of r.racers) m.finishRacer(r, x.id);
      } catch { ui.flow.finish(ui.reader); }
    });
    await at('results', 40000);
    check((await state()).outcome, 'results opened without an outcome');
    await sleep(1200);
    // Results may reveal their actions in stages.
    for (let i = 0; i < 5 && !(await find(DRIVER)); i++) { if ((await F('controls')).length < 2) await proceed(); await sleep(800); }
    await activate(await find(DRIVER));
    await garage();
    check(!(await state()).race, 'the finished race is still running behind the menus');
    for (let i = 0; i < 5 && (await state()).top !== 'home'; i++) { await back(); await sleep(500); }
    await at('home');
    check(!(await state()).race, 'the race is still running behind home');
    check(!errors.length, `page errors:\n${errors.join('\n')}`);
    log('PASS');
    return true;
  } catch (e) {
    log(`FAIL at ${step}: ${e.message}`);
    if (errors.length) log(errors.slice(0, 5).join('\n'));
    await page.screenshot({ path: `${shots ?? 'out/flow'}/${input}-fail.jpg`, quality: 80 }).catch(() => {});
    return false;
  } finally { await ctx.close(); }
}

let url = arg('url'), server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await sleep(150); } }
}
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const failed = [];
try { for (const i of inputs) if (!(await run(browser, url, i))) failed.push(i); }
finally { await browser.close(); server?.kill(); }
console.log(failed.length ? `Failed: ${failed.join(', ')}` : `All passed: ${inputs.join(', ')}`);
process.exit(failed.length ? 1 : 0);
