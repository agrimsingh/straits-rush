// Everything the memory check knows about the game's page. Update this file when menus change.

export const SCREENS = {
  /** The expected way from the title screen into a race. */
  path: ['title', 'home', 'driver', 'kart', 'event', 'assist'],
  /** Screens every complete run should pass; a missing one is reported. */
  expected: ['title', 'home', 'driver', 'kart', 'event', 'assist'],
  track: 'event',
  loading: 'loading',
  /** Screens that mean the race is over or was abandoned. */
  ended: ['results', 'standings', 'knockedout'],
  paused: 'pause',
};

export const SELECTORS = {
  /** Button to click on a screen. Other screens, known or not, get Enter. */
  click: { event: '.ev-go' },
  /** Steps inside one screen, reported as screens of their own. */
  steps: [{ screen: 'driver', selector: '[data-zone="k"]', as: 'kart' }],
  /** The UI's own screen wrappers. */
  screen: '.sr-screen',
  /** Notices drawn outside the UI's screen stack. */
  notice: 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [data-notice]',
  /** Fallback when Enter does not dismiss a screen or notice. */
  dismiss: '[data-nav-primary], [autofocus], button[type="submit"], button, [role="button"], [data-nav]',
  loadError: '[data-load-error]',
  boot: '#boot',
  bootError: '#boot.failed',
  bootWhy: '#boot-why',
};

export const TEXT = {
  /** A load error that may still clear. */
  passingError: 'Still trying',
  bootError: 'could not start',
  launchFailed: '[ui] launch failed',
  /** Preferred labels when a notice has to be clicked away. */
  dismiss: 'continue|ok|okay|got it|dismiss|close|play|start|accept|understood|proceed|next|confirm|yes',
  avoid: 'reload|retry|back|cancel|quit|exit|settings|lower',
};

export const KEYS = { confirm: 'Enter', next: 'ArrowRight', throttle: 'ArrowUp' };
export const PHASES = { waiting: ['intro', 'countdown'], racing: 'racing' };

export const CONFIG = { screens: SCREENS, sel: SELECTORS, text: TEXT };

/** Runs before page scripts. Hides automation and counts frames; touches no WebGL calls. */
export function probe() {
  if (navigator.webdriver) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
  const P = (window.__memcheck = { id: Math.random(), rec: false, frames: 0, ms: 0, worst: 0, lost: 0 });
  let last = performance.now();
  const tick = (now) => {
    if (P.rec) { const g = now - last; P.frames++; P.ms += g; if (g > P.worst) P.worst = g; }
    last = now; requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  addEventListener('webglcontextlost', (e) => { try { if (e.target === window.__game?.renderer?.domElement) { P.lost++; P.why = String(e.statusMessage || ''); } } catch {} }, true);
}

/** Shared page-side lookup of a notice outside the screen stack. */
function findNotice(C, preboot) {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const outside = (e) => !e.closest(C.sel.screen) && !e.closest(C.sel.boot) && !e.closest(C.sel.loadError);
  const found = [...document.querySelectorAll(C.sel.notice)].filter((e) => outside(e) && vis(e));
  if (found.length) return found.at(-1);
  const boxOf = (e) => {
    while (e.parentElement && e.parentElement !== document.body && !e.parentElement.querySelector(`${C.sel.boot}, ${C.sel.screen}, canvas`) && !['app', 'ui'].includes(e.parentElement.id)) e = e.parentElement;
    return e;
  };
  if (!preboot) {
    // Something unmarked that covers the middle of the page and has controls of its own.
    const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    if (!hit || hit === document.body || hit === document.documentElement || hit.tagName === 'CANVAS' || !outside(hit)) return null;
    const box = boxOf(hit), r = box.getBoundingClientRect();
    const covers = r.width * r.height > innerWidth * innerHeight * 0.5 && !box.querySelector(`${C.sel.screen}, canvas`);
    return covers && (box.matches(C.sel.dismiss) || box.querySelector(C.sel.dismiss)) ? box : null;
  }
  // Before the engine exists, any visible control belongs to a notice that holds it back.
  const b = [...document.querySelectorAll('button, [role="button"]')].find((e) => outside(e) && vis(e));
  return b ? boxOf(b) : null;
}

function readState(C, findNotice) {
  const g = window.__game, u = window.__ui, P = window.__memcheck;
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const o = { page: P?.id ?? null, ready: !!g?.isReady, engine: !!g, screen: null, track: null, phase: null, lost: P?.lost ?? 0 };
  if (o.lost && P.why) o.lostWhy = clean(P.why);
  try {
    o.screen = u?.top ?? null; o.menus = u ? u.menus !== false : null;
    const top = [...document.querySelectorAll(C.sel.screen)].at(-1);
    for (const st of C.sel.steps) if (o.screen === st.screen && top?.querySelector(st.selector)) o.screen = st.as;
  } catch {}
  const err = document.querySelector(C.sel.loadError);
  if (err) { o.loadError = clean(err.innerText || err.textContent) || 'load error'; o.passing = o.loadError.includes(C.text.passingError); }
  const boot = document.querySelector(C.sel.bootError);
  if (boot) o.bootError = clean(boot.querySelector(C.sel.bootWhy)?.textContent) || 'startup failed';
  try {
    const be = g?.app?.errors?.find((e) => e.source === 'boot');
    if (be) o.bootError = clean(be.message) || 'startup failed';
    const ui = document.getElementById('ui');
    if (!o.ready && !u && ui?.textContent?.includes(C.text.bootError)) o.bootError = clean(ui.textContent);
  } catch {}
  try { o.tier = g.ctx.quality.tier; } catch {}
  try {
    const s = g.app.session;
    if (s) {
      o.track = s.track.def.id; o.phase = s.sim.status.phase; o.simT = s.sim.time; o.mode = s.sim.config?.mode;
      o.paused = !!g.app.paused; o.held = !!g.app.holdSim;
      const k = s.sim.karts[s.focus ?? 0];
      o.dist = k?.progress?.distance ?? null;
    }
  } catch {}
  try {
    const n = findNotice(C, !g);
    if (n) o.notice = clean(n.getAttribute('aria-label') || n.innerText || n.textContent).slice(0, 60) || 'notice';
  } catch {}
  if (!o.screen && !o.track) o.text = clean(document.body?.innerText).slice(0, 120);
  return o;
}

/** Centre of the element to click, or null when it is missing or covered. */
function locate(C, findNotice, what, preboot) {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  let el = null;
  if (what.selector) el = [...document.querySelectorAll(what.selector)].filter(vis).at(-1) ?? null;
  else {
    const box = what.notice ? findNotice(C, preboot) : [...document.querySelectorAll(C.sel.screen)].at(-1);
    if (!box) return null;
    const label = (e) => e.innerText || e.getAttribute('aria-label') || '';
    const re = new RegExp(`\\b(${C.text.dismiss})\\b`, 'i'), avoid = new RegExp(`\\b(${C.text.avoid})\\b`, 'i');
    const all = [...(box.matches(C.sel.dismiss) ? [box] : []), ...box.querySelectorAll(C.sel.dismiss)].filter((e) => vis(e) && !e.disabled && !avoid.test(label(e)));
    el = all.find((e) => e.matches('[data-nav-primary], [autofocus]')) ?? all.find((e) => re.test(label(e))) ?? all[0] ?? null;
  }
  if (!el) return null;
  const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  return hit && (el.contains(hit) || hit.contains(el)) ? [x, y] : null;
}

function readEnv() {
  let gl = null;
  try {
    const c = window.__game.renderer.getContext(), x = c.getExtension('WEBGL_debug_renderer_info');
    gl = String(c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER));
  } catch {}
  return { webdriver: navigator.webdriver, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, cores: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory ?? null, gl };
}

function readEnd() {
  const P = window.__memcheck, g = window.__game;
  let errors = [], programs = null;
  try { errors = (g.app.errors ?? []).slice(0, 20).map((e) => `${e.source}: ${String(e.message).slice(0, 200)}`); } catch {}
  try { programs = g.renderer.info.programs?.length ?? null; } catch {}
  return { frames: P.frames, ms: P.ms, worst: P.worst, lost: P.lost, lostWhy: P.why ?? '', errors, programs };
}

const call = (fn, ...args) => `(${fn})(${args.join(', ')})`;
const C = JSON.stringify(CONFIG);
export const PROBE = call(probe);
export const STATE = call(readState, C, String(findNotice));
export const locateExpr = (what, preboot = false) => call(locate, C, String(findNotice), JSON.stringify(what), String(!!preboot));
export const ENV = call(readEnv);
export const END = call(readEnd);
export const record = (on) => `(window.__memcheck.rec = ${!!on})`;
