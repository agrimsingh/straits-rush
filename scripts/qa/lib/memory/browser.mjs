// One measured run: a fresh Chrome driven over the DevTools protocol, sampled from outside the page.
import { execFile, spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, homedir, tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { findChrome, isSoftware } from '../browser.mjs';
import { onExit } from '../common.mjs';
import { gpuError } from '../live.mjs';
import { drive, RunError } from './flow.mjs';
import { END, ENV, locateExpr, PROBE, record, STATE, TEXT } from './page.mjs';
import { BUSY, chromePids, combine, cpuBusy, fmt, largest, otherBrowsers, parseFootprint, parseSummaryFootprint, readProcAll, samplingProblem, summarize, UsageError } from './rules.mjs';

const sh = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r1 = (n) => Math.round(n * 10) / 10;

// ---------- serving ----------

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain' };

/** Static server that answers like the production host: 404 for missing files, no byte ranges. */
export async function serve(dir) {
  dir = resolve(dir);
  const stats = { bytes: 0, requests: 0, missing: [] };
  const srv = createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    const f = resolve(dir, '.' + (p.endsWith('/') ? p + 'index.html' : p));
    if (!f.startsWith(dir + sep)) { res.writeHead(403).end(); return; }
    let st;
    try { st = statSync(f); } catch {}
    if (!st?.isFile()) {
      if (p !== '/favicon.ico' && stats.missing.length < 1000) stats.missing.push(p);
      res.writeHead(404, { 'content-length': 0 }).end(); return;
    }
    stats.bytes += st.size; stats.requests++;
    res.writeHead(200, { 'content-type': MIME[extname(f).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', 'content-length': st.size });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(f).on('error', () => res.destroy()).pipe(res);
  });
  await new Promise((ok, no) => { srv.once('error', no); srv.listen(0, '127.0.0.1', ok); });
  return { url: `http://127.0.0.1:${srv.address().port}/`, stats, close: () => { srv.closeAllConnections?.(); srv.close(); } };
}

// ---------- finding Chrome ----------

function playwrightChrome() {
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/ms-playwright', join(homedir(), '.cache/ms-playwright'), join(homedir(), 'Library/Caches/ms-playwright')].filter(Boolean);
  const inner = ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium'];
  for (const r of roots) {
    let ds = []; try { ds = readdirSync(r).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse(); } catch {}
    for (const d of ds) for (const i of inner) if (existsSync(join(r, d, i))) return join(r, d, i);
  }
  return null;
}

export function locateChrome(given) {
  const c = given ?? findChrome() ?? [join(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync) ?? playwrightChrome();
  if (!c || !existsSync(c)) throw new UsageError('Chrome not found; pass --chrome <path> or set CHROME_PATH');
  return c;
}

// ---------- measuring ----------

/** Reader for this platform. `read(gpu, renderers)` resolves to { method, reading }. */
export async function makeMeter(platform = process.platform) {
  if (platform === 'darwin') {
    let flags = ['-f', 'bytes', '--noCategories'];
    const call = (pids) => sh('footprint', [...flags, ...pids.flatMap((p) => ['-p', String(p)])], { maxBuffer: 1 << 26, timeout: 30000 }).then((r) => r.stdout, (e) => e.stdout ?? '');
    if (!parseFootprint(await call([process.pid])).size) {
      flags = ['-f', 'bytes'];
      if (!parseFootprint(await call([process.pid])).size) throw new UsageError('`footprint` gave no readings on this Mac');
    }
    const meter = { method: 'footprint' };
    meter.read = async (gpu, renderers) => {
      let pid = renderers[0] ?? null;
      if (renderers.length > 1) pid = largest(renderers, parseFootprint(await call(renderers)));
      if (!gpu || pid === null) return { method: meter.method, reading: null };
      // Measured together, so memory the two share is counted once.
      const out = await call([gpu, pid]), bytes = parseFootprint(out), pair = { gpu, renderers: [pid] };
      if (!bytes.has(gpu) || !bytes.has(pid)) return { method: meter.method, reading: null };
      const joint = parseSummaryFootprint(out);
      if (joint === null) meter.method = 'footprint-sum';
      return { method: meter.method, reading: combine(pair, bytes, meter.method === 'footprint' ? joint : null) };
    };
    return meter;
  }
  if (platform === 'linux') {
    const read = (f) => readFileSync(f, 'utf8');
    const meter = { method: readProcAll([process.pid], read).method };
    if (!readProcAll([process.pid], read).bytes.size) throw new UsageError('cannot read process memory from /proc');
    // Once PSS is unavailable, stay on RSS so one run never mixes the two.
    meter.read = async (gpu, renderers) => {
      const r = readProcAll([gpu, ...renderers].filter(Boolean), read, meter.method); meter.method = r.method;
      return { method: r.method, reading: combine({ gpu, renderers }, r.bytes) };
    };
    return meter;
  }
  throw new UsageError(`memory measurement supports macOS and Linux, not ${platform}`);
}

/** Wait up to `limit` ms for the machine to go quiet. */
export async function settleMachine(limit = 30000) {
  const end = Date.now() + limit;
  let busy;
  for (;;) {
    const a = cpus(); await sleep(1000); busy = cpuBusy(a, cpus());
    if (busy <= BUSY || Date.now() > end) break;
    await sleep(2000);
  }
  const ps = await sh('ps', ['-axo', 'rss=,comm='], { maxBuffer: 1 << 22 }).then((r) => r.stdout, () => '');
  return { busy, browsersMiB: otherBrowsers(ps) };
}

// ---------- DevTools ----------

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = []; this.closed = false;
    ws.onmessage = (m) => {
      const e = JSON.parse(m.data);
      if (!e.id) { for (const h of this.handlers) h(e); return; }
      const p = this.pending.get(e.id);
      if (!p) return;
      this.pending.delete(e.id); clearTimeout(p.timer);
      if (e.error) p.no(new Error(`${p.method}: ${e.error.message}`)); else p.ok(e.result);
    };
    ws.onclose = ws.onerror = () => { this.closed = true; this.abort(new RunError('crashed', 'the browser closed unexpectedly')); for (const h of this.handlers) h({ method: 'closed', params: {} }); };
  }
  send(method, params = {}, sessionId, ms = 60000) {
    if (this.closed) return Promise.reject(new RunError('crashed', 'the browser closed unexpectedly'));
    return new Promise((ok, no) => {
      const id = ++this.id;
      const timer = setTimeout(() => { this.pending.delete(id); no(new Error(`${method} timed out after ${Math.round(ms / 1000)}s`)); }, ms);
      this.pending.set(id, { ok, no, timer, method, sessionId });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  abort(err, sessionId) {
    for (const [id, p] of this.pending) if (!sessionId || p.sessionId === sessionId) { clearTimeout(p.timer); this.pending.delete(id); p.no(err); }
  }
}

const KEYCODES = { Enter: [13, '\r'], ArrowRight: [39], ArrowLeft: [37], ArrowUp: [38], ArrowDown: [40], Escape: [27], ' ': [32, ' ', 'Space'] };

async function launch(chrome, o) {
  // Snap-packaged Chromium cannot see the shared /tmp.
  const profile = mkdtempSync(join(chrome.startsWith('/snap/') ? homedir() : tmpdir(), 'memcheck-'));
  const headless = o.headless ?? (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY);
  const args = [
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    `--window-size=${o.window.join(',')}`, '--window-position=0,0',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
    '--disable-blink-features=AutomationControlled', '--use-mock-keychain', '--password-store=basic',
    ...(headless ? ['--headless=new'] : []),
    ...(process.platform === 'linux' ? ['--ignore-gpu-blocklist', '--enable-gpu', '--disable-dev-shm-usage', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(o.allowSoftware ? ['--enable-unsafe-swiftshader'] : [])] : []),
    ...o.chromeArgs, 'about:blank',
  ];
  // Same process group, so whoever kills this script's group takes Chrome along.
  const child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  // Covers the case where only this script is killed outright.
  const guard = child.pid ? spawn('/bin/sh', ['-c', 'while kill -0 "$1" 2>/dev/null && kill -0 "$2" 2>/dev/null; do sleep 2; done; kill -9 "$2" 2>/dev/null; sleep 1; rm -rf "$3"', 'memcheck-guard', String(process.pid), String(child.pid), profile], { stdio: 'ignore', detached: true }) : null;
  guard?.on('error', () => {}); guard?.unref();
  let stderr = '', exited = false;
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-8000); });
  const gone = new Promise((r) => { child.on('exit', () => { exited = true; r(); }); child.on('error', (e) => { exited = true; stderr += e.message; r(); }); });
  const kill = () => {
    if (child.pid && !exited) { try { child.kill('SIGKILL'); } catch {} }
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
  };
  const off = onExit(kill);
  const close = async (cdp) => {
    if (cdp && !cdp.closed) { await cdp.send('Browser.close', {}, undefined, 5000).catch(() => {}); await Promise.race([gone, sleep(5000)]); }
    kill(); off();
    await Promise.race([gone, sleep(3000)]);
    try { guard?.kill('SIGKILL'); } catch {}
    child.stderr.destroy();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  };
  try {
    let port, path;
    for (const end = Date.now() + 60000; !path;) {
      if (exited) throw new RunError('browser', `Chrome exited at startup: ${stderr.trim().split('\n').slice(-3).join(' ')}`);
      if (Date.now() > end) throw new RunError('browser', 'Chrome did not start within 60s');
      try { [port, path] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').trim().split('\n'); } catch {}
      if (!path) await sleep(100);
    }
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new RunError('browser', 'cannot connect to Chrome')); });
    return { cdp: new Cdp(ws), close, headless, stderr: () => stderr };
  } catch (e) { await close(); throw e; }
}

// ---------- one run ----------

/** Measure one visit. Never throws for failures inside the run; they come back as `error` and `kind`. */
export async function runOnce({ chrome, meter, url, pinned, opts, raceSeconds = opts.raceSeconds, warmup = false, log = () => {} }) {
  const t0 = Date.now(), now = () => r1((Date.now() - t0) / 1000);
  const R = { warnings: [], marks: {} };
  const samples = [], errors = [], gpuErrors = [], workers = new Set();
  const walked = { path: [], extra: [], warnings: [] };
  const noteGpu = (text) => { const g = gpuError(text); if (g && gpuErrors.length < 10 && !gpuErrors.includes(g)) gpuErrors.push(g); };
  let b, phase = 'boot', fatal = null, sampling = true, loop = null, gpuPid = null, method = meter.method, mixed = false, launchError = null;

  const hard = (opts.timeouts.boot + opts.timeouts.menu + opts.timeouts.load + opts.timeouts.countdown + opts.raceSeconds + 180) * 1000;
  let timer;
  const body = async () => {
    b = await launch(chrome, opts);
    const { cdp } = b;
    const version = await cdp.send('Browser.getVersion');
    R.browser = version.product; R.headless = b.headless;
    // Chrome puts a warning bar about the automation flag on its first tab only, so use a new one.
    const { targetInfos } = await cdp.send('Target.getTargets');
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    for (const t of targetInfos) if (t.type === 'page') await cdp.send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p, ms) => cdp.send(m, p, sessionId, ms);
    const die = (kind, msg) => { if (!fatal) { fatal = new RunError(kind, `${msg} during ${phase}`); cdp.abort(fatal, sessionId); } };

    cdp.handlers.push(({ method: m, params: p, sessionId: from }) => {
      if (m === 'closed') die('crashed', 'the browser closed unexpectedly');
      else if (m === 'Inspector.targetCrashed' || (m === 'Target.targetCrashed' && p.targetId === targetId)) die('crashed', `the tab crashed${p.status ? ` (${p.status})` : ''}`);
      else if (m === 'Target.detachedFromTarget') { workers.delete(p.sessionId); if (p.sessionId === sessionId) die('crashed', 'the tab went away'); }
      else if (m === 'Target.attachedToTarget' && p.targetInfo.type !== 'page') workers.add(p.sessionId);
      else if (m === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      else if (m === 'Log.entryAdded') noteGpu(p.entry.text);
      else if (m === 'Runtime.consoleAPICalled' && from === sessionId && p.type === 'warning') noteGpu(p.args.map((a) => a.value ?? '').join(' '));
      else if (m === 'Runtime.consoleAPICalled' && from === sessionId && (p.type === 'error' || p.type === 'assert')) {
        const text = p.args.map((a) => a.value ?? a.description ?? '').join(' ').split('\n')[0].slice(0, 300);
        if (text.includes(TEXT.launchFailed)) launchError = text;
        noteGpu(text);
        if (errors.length < 50) errors.push(text);
      } else if (m === 'Runtime.exceptionThrown' && errors.length < 50) errors.push(`uncaught: ${(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).split('\n')[0].slice(0, 300)}`);
    });
    await cdp.send('Target.setDiscoverTargets', { discover: true });
    for (const d of ['Page', 'Runtime', 'Inspector', 'Log']) await send(`${d}.enable`);
    if (opts.gc && !warmup) await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    // The game treats a headless user agent as an automated session.
    if (/HeadlessChrome/.test(version.userAgent)) await send('Network.setUserAgentOverride', { userAgent: version.userAgent.replace('HeadlessChrome', 'Chrome') });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
    await send('Page.bringToFront').catch(() => {});

    const ev = async (expression, ms = 60000) => {
      if (fatal) throw fatal;
      const r = await send('Runtime.evaluate', { expression, returnByValue: true }, ms).catch((e) => { throw fatal ?? e; });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const key = async (k, type) => {
      if (fatal) throw fatal;
      const [code, text, name = k] = KEYCODES[k] ?? [0];
      const base = { key: k, code: name, windowsVirtualKeyCode: code };
      if (type !== 'up') await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...base });
      if (type !== 'down') await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    };
    const click = async (what, preboot) => {
      const pt = await ev(locateExpr(what, preboot));
      if (!pt) return false;
      const [x, y] = pt;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      return true;
    };

    let pids = { gpu: null, renderers: [] }, listing = null, listed = 0, main = null, swept = 0, seen = '';
    const refresh = () => (listing ??= cdp.send('SystemInfo.getProcessInfo', {}, undefined, 20000).then(({ processInfo }) => {
      pids = chromePids(processInfo); listed = Date.now();
      if (gpuPid && pids.gpu && pids.gpu !== gpuPid) die('crashed', 'the GPU process restarted');
      if (pids.gpu) gpuPid = pids.gpu;
    }).finally(() => { listing = null; }));
    const sample = async () => {
      // Known pids keep readings on time when the browser is slow to list them.
      if (!pids.gpu || !pids.renderers.length) await refresh();
      else if (Date.now() - listed > 2000) refresh().catch(() => {});
      // Look at the spare renderers again only when the set changes, or now and then.
      const set = pids.renderers.join();
      const full = !main || set !== seen || Date.now() - swept > 15000;
      if (full) { swept = Date.now(); seen = set; }
      const got = await meter.read(pids.gpu, full ? pids.renderers : [main]);
      if (got.method !== method) { if (samples.length) mixed = true; method = got.method; }
      const m = got.reading;
      main = m && m.renderer > 300 ? m.rendererPid : null;
      if (!m) { listed = 0; seen = ''; }
      return m;
    };

    const nav = await send('Page.navigate', { url });
    if (nav.errorText) throw new RunError('unreachable', `could not open the page: ${nav.errorText}`);

    loop = (async () => {
      let next = Date.now(), said = Date.now();
      const flying = new Set();
      const take = async () => {
        const at = phase;
        try {
          const m = await sample();
          if (m && sampling) {
            samples.push({ t: now(), phase: at, renderer: m.renderer, gpu: m.gpu, total: m.total });
            if (Date.now() - said > 15000) { said = Date.now(); log(`${at}: ${fmt(m.total)} MiB (renderer ${fmt(m.renderer)}, GPU ${fmt(m.gpu)})`); }
          }
        } catch {}
      };
      while (sampling) {
        // A slow reading may overlap the next one, so the cadence holds under load.
        if (flying.size < 2) { const p = take().finally(() => flying.delete(p)); flying.add(p); }
        next += opts.sampleMs;
        if (next < Date.now()) next = Date.now() + opts.sampleMs / 2;
        await sleep(next - Date.now());
      }
      await Promise.all(flying);
    })();

    let checked = false;
    const io = {
      now: Date.now, sleep, key, click, log,
      record: (on) => ev(record(on)),
      phase: (p) => { phase = p; R.marks[p] = now(); log(p); },
      state: async () => {
        if (fatal) throw fatal;
        if (launchError) throw new RunError('no-race', launchError);
        let s;
        // A busy page is normal while loading; the phase timeouts bound the wait.
        try { s = await ev(STATE, 30000); } catch (e) { if (fatal) throw fatal; return null; }
        if (s.ready && !checked) {
          checked = true;
          const env = (R.env = await ev(ENV));
          if (env.webdriver) throw new RunError('setup', 'navigator.webdriver is still true');
          if (isSoftware(env.gl) && !opts.allowSoftware) throw new RunError('setup', `software rendering (${env.gl}); pass --allow-software to measure anyway`);
          if (pinned && s.tier && s.tier !== pinned) throw new RunError('wrong-tier', `asked for quality ${pinned} but the game runs ${s.tier}`);
        }
        return s;
      },
    };
    const res = await drive(io, { ...opts, raceSeconds }, walked);
    sampling = false;
    await loop;
    if (fatal) throw fatal;
    if (pinned && res.tier !== pinned) throw new RunError('wrong-tier', `asked for quality ${pinned} but the race ran on ${res.tier}`);
    const end = await ev(END);
    if (end.lost) { walked.contextLost = end.lostWhy ?? ''; throw new RunError('context-lost', `WebGL context lost${end.lostWhy ? `: ${end.lostWhy}` : ''}`); }
    if (!end.frames) throw new RunError('no-frames', 'no frames were drawn during the race; the window may be hidden');
    Object.assign(R, res, { bootS: r1(res.bootS), menuS: r1(res.menuS), loadS: r1(res.loadS), simS: r1(res.simS) });
    R.fps = end.ms ? r1((1000 * end.frames) / end.ms) : null;
    R.worstFrameMs = Math.round(end.worst);
    R.programs = end.programs;
    for (const e of end.errors) if (!errors.some((x) => x.includes(e.split(': ').slice(1).join(': ')))) errors.push(e);

    if (opts.gc && !warmup) {
      phase = 'gc';
      await send('HeapProfiler.collectGarbage', {}, 60000);
      await Promise.all([...workers].map((w) => cdp.send('HeapProfiler.collectGarbage', {}, w, 8000).catch(() => {})));
      await sleep(2500);
      R.afterGc = (await sample())?.total ?? null;
    }
  };

  try {
    await Promise.race([body(), new Promise((_, no) => { timer = setTimeout(() => no(new RunError('timeout', `run took longer than ${Math.round(hard / 1000)}s`)), hard); })]);
  } catch (e) {
    const err = fatal ?? e;
    R.error = String(err?.message ?? err).split('\n')[0].slice(0, 400);
    R.kind = err instanceof RunError ? err.kind : 'run-failed';
    R.failedIn = phase;
    if (walked.path.length) R.path = walked.path;
    if (walked.tier) R.tier = walked.tier;
    if (walked.track) R.track = walked.track;
    if (R.kind === 'context-lost') R.contextLost = walked.contextLost ?? '';
    if (['crashed', 'context-lost', 'load-error'].includes(R.kind)) {
      // The browser's own explanation tends to arrive just after the event.
      await sleep(1500);
      const log = (b?.stderr() ?? '').split('\n').filter((l) => /gpu|metal|angle|context|command buffer|crash|memory/i.test(l)).map((l) => l.trim().slice(0, 300));
      if (log.length) R.browserLog = log.slice(-15);
      const why = gpuErrors.find((g) => !/Context Lost\.?$|^WebGL context lost$/i.test(g)) ?? log.find((l) => /command buffer|lost|crash|exit|hang|timeout/i.test(l));
      if (why && !R.error.includes(why)) R.error += ` [${why.slice(0, 200)}]`;
    } else if (errors.length && !R.error.includes(errors[0])) R.error += ` [console: ${errors[0].slice(0, 160)}]`;
  } finally {
    clearTimeout(timer);
    sampling = false;
    await b?.close(b.cdp);
    await loop;
  }
  Object.assign(R, summarize(samples), { method, seconds: now(), errors, ...(gpuErrors.length ? { gpuErrors } : {}), timeline: samples });
  if (!R.error) {
    const p = mixed ? `memory measurement switched to ${method} mid-run` : samplingProblem(R, raceSeconds, opts.sampleMs);
    if (p) { R.error = p; R.kind = 'no-samples'; }
    else if (R.maxGap > 5) R.warnings.push(`gap of ${R.maxGap}s between memory readings; a short spike may be missed`);
    else if (R.sampleEvery > 1.2) R.warnings.push(`memory was read only every ${R.sampleEvery}s`);
  }
  return R;
}
