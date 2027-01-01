// Shared game server + GPU browser harness. Flags match the documented capture recipe.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import type { installDebugApi } from '../../../src/app/debugApi';
import { chromium, type Browser, type Page, type CDPSession } from 'playwright-core';
import { ROOT, log, num, parseSize, writeOut, type Args } from './args';
import { decodePng, type Image } from './png';
import { ContextLostError, forcedLoss, retryOnLoss, watchScript } from './context';

export { ContextLostError, isContextLost, retryOnLoss } from './context';

export type GameApi = ReturnType<typeof installDebugApi>;
declare global { interface Window { __game: GameApi } }

const MAC = process.platform === 'darwin';

export function findChrome(): string {
  const c = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const exe = c.find((p) => p && fs.existsSync(p)) ?? (fs.existsSync(chromium.executablePath()) ? chromium.executablePath() : undefined);
  if (!exe) throw new Error('Chrome not found. Set CHROME_PATH or run `npx playwright-core install chromium`.');
  return exe;
}

// ---------- server ----------
export interface GameServer { url: string; close(): Promise<void> }
const children = new Set<ChildProcess>();
process.on('exit', () => { for (const c of children) c.kill(); });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => process.exit(130));

const freePort = () => new Promise<number>((res, rej) => {
  const s = http.createServer(); s.on('error', rej);
  s.listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => res(p)); });
});

/** Start vite for `root` on a free port. `prod` builds first and serves the production bundle. */
export async function startServer(root = ROOT, prod = false): Promise<GameServer> {
  const vite = path.join(root, 'node_modules/vite/bin/vite.js');
  if (!fs.existsSync(vite)) throw new Error(`no node_modules in ${root}; run npm install there`);
  const outdir = path.join(root, '.cache/eval-dist');
  if (prod) {
    await new Promise<void>((res, rej) => {
      const b = spawn(process.execPath, [vite, 'build', '--outDir', outdir, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, stdio: 'inherit' });
      b.on('exit', (c) => (c ? rej(new Error('vite build failed')) : res()));
    });
  }
  const port = await freePort();
  const child = spawn(process.execPath, [vite, ...(prod ? ['preview', '--outDir', outdir] : []), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, BROWSER: 'none' } });
  children.add(child);
  let err = ''; child.stderr!.on('data', (d) => { err = (err + d).slice(-2000); });
  const url = `http://127.0.0.1:${port}`;
  const close = async () => { children.delete(child); if (child.exitCode === null) { child.kill(); await new Promise((r) => { child.once('exit', r); setTimeout(r, 2000); }); } };
  const end = Date.now() + 60000;
  for (;;) {
    if (child.exitCode !== null || Date.now() > end) { await close(); throw new Error(`vite failed to start: ${err}`); }
    // Not fetch: undici can throw an uncatchable setTypeOfService EINVAL on macOS.
    try { await new Promise((res, rej) => http.get(url, (r) => { r.resume(); res(0); }).on('error', rej)); return { url, close }; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
}

// ---------- browser ----------
export interface BrowserOpts {
  width?: number; height?: number; dpr?: number;
  /** Reuse a running server instead of starting one. */
  url?: string; root?: string; prod?: boolean;
  /** Don't start a game server (pure compositing). */
  noServer?: boolean;
  /** Remove vsync limits. Good for fixed-step capture; never for real-time measurement. */
  unthrottled?: boolean;
  headed?: boolean; allowSoftware?: boolean; timeoutMs?: number;
}
export interface OpenOpts {
  query?: string | Record<string, string | number | boolean | undefined> | URLSearchParams;
  width?: number; height?: number;
  /** Fixed-step clock (default true): adds manual=1. */
  manual?: boolean;
  init?: string;
}

const PASS_THROUGH = ['track', 'mode', 'autoplay', 'karts', 'seed', 'class', 'countdown', 'time', 'weather', 'quality', 'cam', 'fov', 'view', 'sandbox', 'scene', 'only', 'without', 'hud', 'debug', 'with', 'lod'];
export const BROWSER_FLAGS = ['url', 'root', 'size', 'dpr', 'query', 'q', 'timeout', ...PASS_THROUGH];
export const BROWSER_BOOLS = ['prod', 'headed', 'allow-software'];
export const BROWSER_USAGE = `  --query 'k=v&k2=v2'  game URL params (common ones also work as flags: --track --mode --time --weather --quality --seed --cam --view ...)
  --size WxH  --url http://127.0.0.1:5173 (reuse a server)  --root DIR (other checkout)  --prod (production build)
  --timeout SEC  --allow-software (accept CPU rendering)`;

/** Build the game query from --query plus pass-through flags; `defaults` fill gaps. */
export function queryFromArgs(a: Args, defaults: Record<string, string | number> = {}): URLSearchParams {
  const q = new URLSearchParams(Object.entries(defaults).map(([k, v]) => [k, String(v)]));
  const given = new URLSearchParams(String(a.query ?? a.q ?? '').replace(/^\?/, ''));
  for (const [k, v] of given) q.set(k, v);
  for (const k of PASS_THROUGH) if (a[k] !== undefined) q.set(k, typeof a[k] === 'boolean' ? (a[k] ? '1' : '0') : String(a[k]));
  return q;
}

export function browserOptsFromArgs(a: Args, defSize = '1600x900'): BrowserOpts {
  return { ...parseSize(a.size, defSize), dpr: num(a.dpr, 1), url: a.url, root: a.root && path.resolve(a.root), prod: !!a.prod, headed: !!a.headed, allowSoftware: a['allow-software'], timeoutMs: num(a.timeout, MAC ? 180 : 400) * 1000 };
}

export interface Session {
  page: Page; cdp: CDPSession; width: number; height: number; errors: string[];
  /** page.evaluate with a timeout. The function must be self-contained (no closures). */
  eval<R, A = undefined>(fn: (arg: A) => R | Promise<R>, arg?: A, timeoutMs?: number): Promise<R>;
  /** Encoded image of the page (canvas + DOM). */
  shot(format?: 'png' | 'jpeg', quality?: number): Promise<Buffer>;
  /** Saves by extension (.png or .jpg). */
  save(file: string, quality?: number): Promise<string>;
  /** Decoded RGBA pixels of the page. */
  image(): Promise<Image>;
  /** Throws a ContextLostError once the main canvas has lost its WebGL context, even if it came back. `shot` checks this itself. */
  checkContext?(): Promise<void>;
  /** Set by openRecovering: runs `fn`, and after a context loss reloads the page and runs it once more. */
  recover?<T>(fn: () => Promise<T>, what?: string): Promise<T>;
  close(): Promise<void>;
}

export interface Harness {
  browser: Browser; url: string; renderer: string; software: boolean; opts: Required<Pick<BrowserOpts, 'width' | 'height'>>;
  open(o?: OpenOpts): Promise<Session>;
  /** Blank page for offscreen 2D compositing. */
  blank(width?: number, height?: number): Promise<Page>;
  close(): Promise<void>;
}

function timed<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, r) => { t = setTimeout(() => r(new Error(`timeout after ${ms / 1000}s: ${what}`)), ms); })]).finally(() => clearTimeout(t));
}

export async function launch(o: BrowserOpts = {}): Promise<Harness> {
  const width = o.width ?? 1600, height = o.height ?? 900, dpr = o.dpr ?? 1, timeout = o.timeoutMs ?? 180000;
  const args = [
    ...(MAC ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']),
    '--force-color-profile=srgb', '--hide-scrollbars', '--mute-audio', '--disable-gpu-watchdog', '--enable-precise-memory-info',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights',
    ...(o.unthrottled ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []),
  ];
  const executablePath = findChrome();
  const server: GameServer = o.url || o.noServer ? { url: (o.url ?? '').replace(/\/+$/, ''), close: async () => {} } : await startServer(o.root, o.prod);
  let browser: Browser;
  try { browser = await chromium.launch({ executablePath, headless: !o.headed, args }); } catch (e) { await server.close(); throw e; }
  let closed = false;
  const close = async () => { if (closed) return; closed = true; await browser.close().catch(() => {}); await server.close(); };
  const newPage = (w: number, h: number) => browser.newPage({ viewport: { width: Math.round(w / dpr), height: Math.round(h / dpr) }, deviceScaleFactor: dpr });
  let renderer = '';
  try {
    const p = await newPage(64, 64);
    renderer = await p.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return '';
      const e = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
    await p.close();
  } catch (e) { await close(); throw e; }
  const software = !renderer || /swiftshader|llvmpipe|softpipe|software/i.test(renderer);
  if (software && !o.noServer) {
    if (MAC && !o.allowSoftware) { await close(); throw new Error(`hardware WebGL unavailable (${renderer || 'none'})`); }
    log(`warning: software rendering (${renderer || 'no WebGL2'}); expect slow, approximate output`);
  }

  let force = forcedLoss();
  return {
    browser, url: server.url, renderer, software, opts: { width, height }, close,
    blank: (w = width, h = height) => newPage(w, h),
    async open(op = {}) {
      const w = op.width ?? width, h = op.height ?? height;
      const q = new URLSearchParams();
      if (op.manual !== false) q.set('manual', '1');
      q.set('seed', '1');
      const src = op.query instanceof URLSearchParams || typeof op.query === 'string' ? new URLSearchParams(op.query as string)
        : new URLSearchParams(Object.entries(op.query ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v)]));
      for (const [k, v] of src) q.set(k, v);
      const page = await newPage(w, h);
      page.setDefaultTimeout(timeout);
      const errors: string[] = [];
      page.on('pageerror', (e) => { errors.push(e.message); log('page error:', e.message); });
      page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errors.push(m.text()); if (errors.length < 10) log('console error:', m.text().slice(0, 300)); } });
      await page.addInitScript({ content: watchScript() });
      if (op.init) await page.addInitScript({ content: op.init });
      const cdp = await page.context().newCDPSession(page);
      let crash: (e: Error) => void = () => {};
      const crashed = new Promise<never>((_, r) => { crash = r; }); crashed.catch(() => {});
      page.on('crash', () => crash(new Error('browser page crashed (out of memory?)')));
      let lost = false, grabs = 0;
      const isLost = async () => lost ||= await timed(page.evaluate(() => !!(window as any).__evalGl?.lost()), 10000, 'context check').catch(() => false);
      const checkContext = async () => { if (await isLost()) throw new ContextLostError(); };
      // Whatever else went wrong after a loss is most likely its consequence.
      const explain = async (e: unknown): Promise<never> => { if (await isLost()) throw new ContextLostError((e as Error)?.message?.split('\n')[0].slice(0, 160)); throw e; };
      try {
        await page.goto(`${server.url}/?${q}`, { timeout, waitUntil: 'load' });
        await Promise.race([crashed, (async () => {
          await page.waitForFunction(() => !!window.__game, null, { timeout, polling: 100 });
          await timed(page.evaluate(() => window.__game.ready.then(() => 0)), timeout, '__game.ready');
        })()]);
        await checkContext();
      } catch (e) {
        const gone = await isLost();
        await page.close().catch(() => {});
        if (gone) throw new ContextLostError(`while loading ?${q}`);
        throw new Error(`game failed to start for ?${q}: ${(e as Error).message}${errors.length ? `\n${errors.slice(-3).join('\n')}` : ''}`); }
      const shot = async (format: 'png' | 'jpeg' = 'png', quality = 92) => {
        if (force && ++grabs === force.at) {
          if (!force.always) force = null;
          await page.evaluate(() => (window as any).__evalGl.force());
        }
        await checkContext();
        const data = await grab(format, quality).catch(explain);
        await checkContext();
        return data;
      };
      const grab = async (format: 'png' | 'jpeg', quality: number) =>
        Buffer.from((await timed(Promise.race([crashed, cdp.send('Page.captureScreenshot', { format, ...(dpr !== 1 ? { clip: { x: 0, y: 0, ...(page.viewportSize() ?? { width: Math.round(w / dpr), height: Math.round(h / dpr) }), scale: dpr } } : {}), ...(format === 'jpeg' ? { quality } : { optimizeForSpeed: true }) })]), timeout, 'screenshot')).data, 'base64');
      return {
        page, cdp, width: w, height: h, errors, shot, checkContext,
        eval: (fn, arg, ms = timeout) => timed(Promise.race([crashed, page.evaluate(fn as any, arg as any)]), ms, 'page evaluate').catch(explain) as any,
        async save(file, quality = 90) {
          if (!/\.(png|jpe?g)$/i.test(file)) throw new Error(`output must end in .png or .jpg: ${file}`);
          return writeOut(file, await shot(/\.png$/i.test(file) ? 'png' : 'jpeg', quality));
        },
        image: async () => decodePng(await shot('png')),
        close: () => page.close().catch(() => {}),
      };
    },
  };
}

/** Open a session, retrying once if the context is lost while loading. */
export const openOnce = (h: Harness, o: OpenOpts = {}) => retryOnLoss(() => h.open(o), async () => {}, 'loading the game');

/**
 * A session for a series of independent captures. `captureStill` and `recover` reload the page after a context loss
 * and retry once. Page state set outside the retried call is gone after a reload; `onReload` can restore it.
 */
export async function openRecovering(h: Harness, o: OpenOpts = {}, onReload?: (s: Session) => Promise<unknown>): Promise<Session & Required<Pick<Session, 'recover'>>> {
  let cur = await openOnce(h, o);
  let busy = false;
  const s: Session & Required<Pick<Session, 'recover'>> = {
    get page() { return cur.page; }, get cdp() { return cur.cdp; }, get width() { return cur.width; }, get height() { return cur.height; }, get errors() { return cur.errors; },
    eval: (fn, arg, ms) => cur.eval(fn, arg, ms),
    shot: (f, q) => cur.shot(f, q), save: (f, q) => cur.save(f, q), image: () => cur.image(),
    checkContext: async () => { await cur.checkContext?.(); },
    async recover(fn, what) {
      if (busy) return fn();
      busy = true;
      try {
        return await retryOnLoss(async () => { const r = await fn(); await cur.checkContext?.(); return r; },
          async () => { await cur.close(); cur = await h.open(o); await onReload?.(s); }, what);
      } finally { busy = false; }
    },
    close: () => cur.close(),
  };
  return s;
}

export async function withHarness<T>(o: BrowserOpts, fn: (h: Harness) => Promise<T>): Promise<T> {
  const h = await launch(o);
  try { return await fn(h); } finally { await h.close(); }
}
