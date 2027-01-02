// Pure rules for scripts/qa/memory.mjs: options, config, memory parsing, statistics and verdicts.
import { homedir, tmpdir } from 'node:os';
import { basename, isAbsolute, relative, resolve } from 'node:path';

export const MIB = 1048576;
export const TIERS = ['low', 'medium', 'high', 'ultra'];
export const EXIT = { pass: 0, fail: 1, error: 2 };

export class UsageError extends Error {}
const bad = (m) => { throw new UsageError(m); };

// ---------- config ----------

export const DEFAULTS = {
  provisional: false,
  budgetMiB: { default: 11000 },
  judge: 'median',
  quality: 'auto',
  runs: 1,
  compareRuns: 3,
  warmup: true,
  warmupSeconds: 5,
  menuSeconds: 12,
  raceSeconds: 20,
  window: [1280, 800],
  sampleMs: 500,
  cooldownSeconds: 3,
  timeouts: { boot: 180, menu: 120, load: 300, countdown: 90 },
  inGate: false,
};

const num = (v, what, min, max = Infinity, int = false) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) bad(`${what} must be ${int ? 'a whole number' : 'a number'} from ${min}${max < Infinity ? ` to ${max}` : ' up'}, got '${v}'`);
  return n;
};
const bool = (v, what) => (typeof v === 'boolean' ? v : bad(`${what} must be true or false`));
const tierName = (v, what) => (typeof v === 'string' && /^[a-z][a-z0-9-]*$/.test(v) ? v : bad(`${what} must be a quality tier such as ${TIERS.join(', ')} or auto, got '${v}'`));

/** Validate a parsed config and fill in defaults. */
export function parseConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('config must be a JSON object');
  for (const k of Object.keys(raw)) if (k !== 'comment' && !(k in DEFAULTS)) bad(`unknown config key '${k}'`);
  const c = { ...DEFAULTS, ...raw };
  let b = c.budgetMiB;
  if (typeof b === 'number') b = { default: b };
  if (!b || typeof b !== 'object' || !Object.keys(b).length) bad('budgetMiB must be a number or an object of tier budgets');
  const budgetMiB = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, num(v, `budgetMiB.${k}`, 1)]));
  if (!['median', 'max'].includes(c.judge)) bad(`judge must be 'median' or 'max'`);
  if (!Array.isArray(c.window) || c.window.length !== 2) bad('window must be [width, height]');
  const t = { ...DEFAULTS.timeouts, ...c.timeouts };
  return {
    provisional: bool(c.provisional, 'provisional'), budgetMiB, judge: c.judge, quality: tierName(c.quality, 'quality'),
    runs: num(c.runs, 'runs', 1, 100, true), compareRuns: num(c.compareRuns, 'compareRuns', 1, 100, true), warmup: bool(c.warmup, 'warmup'), warmupSeconds: num(c.warmupSeconds, 'warmupSeconds', 3, 600),
    menuSeconds: num(c.menuSeconds, 'menuSeconds', 0, 120), raceSeconds: num(c.raceSeconds, 'raceSeconds', 3, 600), window: c.window.map((v) => num(v, 'window', 320, 7680, true)),
    sampleMs: num(c.sampleMs, 'sampleMs', 250, 1000), cooldownSeconds: num(c.cooldownSeconds, 'cooldownSeconds', 0, 120),
    timeouts: Object.fromEntries(Object.keys(DEFAULTS.timeouts).map((k) => [k, num(t[k], `timeouts.${k}`, 1, 3600)])),
    inGate: bool(c.inGate, 'inGate'),
  };
}

/** Budget for a tier in MiB, or null when the config names none. */
export const budgetFor = (budgetMiB, tier) => budgetMiB[tier] ?? budgetMiB.default ?? null;

// ---------- command line ----------

const VALUED = ['dist', 'url', 'compare', 'baseline', 'runs', 'quality', 'query', 'compare-query', 'json', 'budget', 'config', 'seconds', 'size', 'chrome', 'chrome-args', 'skip', 'judge', 'labels'];
const FLAGS = ['warmup', 'warm-up', 'no-warmup', 'headless', 'headed', 'allow-software', 'gc', 'quiet', 'build', 'help'];

/** `--k=v`, `--k v` and `--flag`. Unknown options are errors. */
export function parseCli(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] === '-h' ? '--help' : argv[i];
    if (!a.startsWith('--')) bad(`unexpected argument '${a}' (use --dist ${a})`);
    const eq = a.indexOf('=');
    const k = a.slice(2, eq < 0 ? undefined : eq);
    if (FLAGS.includes(k)) {
      if (eq >= 0) bad(`--${k} takes no value`);
      o[k] = true;
    } else if (VALUED.includes(k)) {
      const v = eq >= 0 ? a.slice(eq + 1) : argv[++i];
      if (v === undefined || (eq < 0 && v.startsWith('--'))) bad(`--${k} needs a value`);
      o[k] = v;
    } else bad(`unknown option '--${k}'`);
  }
  return o;
}

const isUrl = (s) => /^https?:\/\//i.test(s);

/** Params that stop the race or take it away from the player. */
const BLOCKED = ['manual', 'capture', 'autoplay', 'screen', 'demo', 'sandbox', 'scene', 'standalone'];

const pairs = (q) => String(q ?? '').trim().replace(/^[?&]+/, '').split('&').filter(Boolean).map((p) => {
  const i = p.indexOf('=');
  let k = i < 0 ? p : p.slice(0, i);
  try { k = decodeURIComponent(k); } catch { bad(`malformed query '${p}'`); }
  return [k, p];
});

/**
 * Query for one side. Empty when nothing is asked for, so the game opens as a player sees it.
 * Any param brings `menu=1` (unknown params skip the menu) and `loadGuard=1` (keeps live-play loading).
 */
export function buildQuery({ quality = 'auto', extra = '', inherited = '' } = {}) {
  const m = new Map([...pairs(inherited), ...pairs(extra)]);
  if (quality && quality !== 'auto') m.set('quality', `quality=${quality}`);
  if (!m.size) return '';
  for (const k of BLOCKED) if (m.has(k)) bad(`'${k}' in the query bypasses the player path`);
  if (m.has('menu') && /^menu=(0|false|off|no)$/.test(m.get('menu'))) bad('menu=0 bypasses the player path');
  const rest = [...m].filter(([k]) => k !== 'menu' && k !== 'loadGuard').map(([, p]) => p);
  return ['menu=1', m.get('loadGuard') ?? 'loadGuard=1', ...rest].join('&');
}

export const pinnedTier = (query) => new URLSearchParams(query).get('quality') || null;

/** Merge command line and config into a run plan. */
export function resolveOptions(cli, config, defaultDist = 'dist') {
  if (cli.dist && cli.url) bad('use --dist or --url, not both');
  if (cli.url !== undefined && !isUrl(cli.url)) bad('--url must start with http:// or https://');
  if (cli.compare !== undefined && cli.baseline !== undefined) bad('use --compare or --baseline, not both');
  for (const k of ['dist', 'compare', 'baseline', 'json', 'config', 'chrome']) if (cli[k] === '') bad(`--${k} needs a value`);
  const quality = tierName(cli.quality ?? config.quality, '--quality');
  const main = cli.url ?? cli.dist ?? defaultDist;
  const other = cli.compare ?? cli.baseline ?? (cli['compare-query'] !== undefined ? main : undefined);
  const comparing = other !== undefined;
  const labels = cli.labels ? cli.labels.split(',').map((s) => s.trim()) : comparing ? ['baseline', 'candidate'] : ['build'];
  if (labels.length !== (comparing ? 2 : 1) || labels.some((l) => !/^[\w.-]{1,24}$/.test(l)) || new Set(labels).size !== labels.length) bad(comparing ? '--labels needs two different names, baseline first: --labels base,new' : '--labels needs one name');

  const side = (target, extra, role, label) => {
    let inherited = '', url = target;
    if (isUrl(target)) {
      let u; try { u = new URL(target); } catch { bad(`malformed URL '${target}'`); }
      inherited = u.search; u.search = ''; u.username = u.password = ''; url = u.href;
    }
    const query = buildQuery({ quality, extra, inherited });
    return { role, label, kind: isUrl(target) ? 'url' : 'dist', target: url, query, pinned: pinnedTier(query) };
  };
  const candidate = side(main, cli.query ?? '', 'candidate', labels.at(-1));
  const sides = comparing ? [side(other, [cli.query, cli['compare-query']].filter(Boolean).join('&'), 'baseline', labels[0]), candidate] : [candidate];

  let budget = null;
  if (cli.budget !== undefined) budget = cli.budget === 'off' ? 'off' : num(cli.budget, '--budget', 1);
  const judge = cli.judge ?? config.judge;
  if (!['median', 'max'].includes(judge)) bad(`--judge must be 'median' or 'max'`);
  let window = config.window;
  if (cli.size !== undefined) {
    const m = /^(\d+)[x,](\d+)$/.exec(cli.size) ?? bad('--size must look like 1280x800');
    window = [num(m[1], '--size', 320, 7680, true), num(m[2], '--size', 320, 7680, true)];
  }
  if (cli.headless && cli.headed) bad('use --headless or --headed, not both');
  if (cli.build && (cli.dist || cli.url)) bad('--build builds dist/; leave out --dist and --url');
  return {
    sides, comparing, quality, judge, window, budget,
    runs: cli.runs !== undefined ? num(cli.runs, '--runs', 1, 100, true) : comparing ? config.compareRuns : config.runs,
    warmup: cli['no-warmup'] ? false : !!(cli.warmup || cli['warm-up'] || config.warmup),
    raceSeconds: cli.seconds !== undefined ? num(cli.seconds, '--seconds', 3, 600) : config.raceSeconds,
    skip: cli.skip !== undefined ? num(cli.skip, '--skip', 0, 50, true) : 0,
    headless: cli.headless ? true : cli.headed ? false : null,
    allowSoftware: !!cli['allow-software'], gc: !!cli.gc, quiet: !!cli.quiet, build: !!cli.build,
    json: cli.json ?? null, chrome: cli.chrome ?? null, chromeArgs: (cli['chrome-args'] ?? '').split(/\s+/).filter(Boolean),
    warmupSeconds: Math.min(config.warmupSeconds, config.raceSeconds), menuSeconds: config.menuSeconds, sampleMs: config.sampleMs, cooldownSeconds: config.cooldownSeconds, timeouts: config.timeouts,
  };
}

/** Order of runs: one warm-up per distinct build, then A B A B. */
export function schedule(sides, runs, warmup) {
  const out = [];
  if (warmup) sides.forEach((s, i) => { if (s.target === undefined || sides.findIndex((x) => x.target === s.target) === i) out.push({ side: s.role, n: 0, warmup: true }); });
  for (let n = 1; n <= runs; n++) for (const s of sides) out.push({ side: s.role, n, warmup: false });
  return out;
}

// ---------- memory readings ----------

const UNIT = { B: 1, K: 1024, KB: 1024, KIB: 1024, M: MIB, MB: MIB, MIB, G: 1024 * MIB, GB: 1024 * MIB, GIB: 1024 * MIB, T: 1024 ** 4, TB: 1024 ** 4 };

/** Bytes per pid from the output of macOS `footprint`. */
export function parseFootprint(text) {
  const out = new Map();
  for (const m of String(text ?? '').matchAll(/\[(\d+)\]:[^\n]*?Footprint:\s*([\d.]+)\s*([KMGT]i?B|B)\b/gi)) {
    const n = Number(m[2]) * UNIT[m[3].toUpperCase()];
    if (Number.isFinite(n)) out.set(Number(m[1]), n);
  }
  return out;
}

/** Bytes of the "Summary Footprint" line, which counts memory shared between the processes once. Null when absent. */
export function parseSummaryFootprint(text) {
  const m = /^Summary Footprint:\s*([\d.]+)\s*([KMGT]i?B|B)\b/im.exec(String(text ?? ''));
  const n = m ? Number(m[1]) * UNIT[m[2].toUpperCase()] : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Bytes of one `Key:  123 kB` field of a /proc file, or null. */
export function procField(text, key) {
  const m = new RegExp(`^${key}:\\s+(\\d+)\\s*kB`, 'm').exec(String(text ?? ''));
  return m ? Number(m[1]) * 1024 : null;
}

/**
 * One reading from /proc/<pid>. `read(path)` returns text or throws.
 * Returns { bytes, method } or null when the process is gone.
 */
export function readProc(pid, read, method = 'pss') {
  const get = (f) => { try { return read(`/proc/${pid}/${f}`); } catch { return null; } };
  if (method === 'pss') {
    const pss = procField(get('smaps_rollup'), 'Pss');
    if (pss !== null) return { bytes: pss, method: 'pss' };
  }
  const rss = procField(get('status'), 'VmRSS');
  return rss === null ? null : { bytes: rss, method: 'rss' };
}

/** Read every pid the same way: if one live process has no PSS, all use RSS. */
export function readProcAll(pids, read, method = 'pss') {
  const take = (how) => pids.map((p) => [p, readProc(p, read, how)]).filter(([, r]) => r);
  let got = take(method);
  if (method === 'pss' && got.some(([, r]) => r.method === 'rss')) { method = 'rss'; got = take('rss'); }
  return { method, bytes: new Map(got.map(([p, r]) => [p, r.bytes])) };
}

/** Split Chrome's process list into the GPU process and the renderers. */
export function chromePids(processInfo) {
  const list = processInfo ?? [];
  return { gpu: list.find((p) => /^gpu/i.test(p.type))?.id ?? null, renderers: list.filter((p) => p.type === 'renderer').map((p) => p.id) };
}

/** The game's renderer is the largest one; the others are spare or extension processes. */
export function largest(pids, bytes) {
  let pid = null;
  for (const p of pids) if (bytes.has(p) && (pid === null || bytes.get(p) > bytes.get(pid))) pid = p;
  return pid;
}

/**
 * One reading in MiB. `shared` is the joint total with shared memory counted once; without it the two are summed.
 * Null when either process is missing.
 */
export function combine({ gpu, renderers }, bytes, shared = null) {
  if (!gpu || !bytes.has(gpu)) return null;
  const pid = largest(renderers, bytes);
  if (pid === null) return null;
  const r = bytes.get(pid), g = bytes.get(gpu);
  return { renderer: Math.round(r / MIB), gpu: Math.round(g / MIB), total: Math.round((shared ?? r + g) / MIB), rendererPid: pid, gpuPid: gpu };
}

// ---------- statistics ----------

export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

export function stats(xs) {
  const v = xs.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  const min = Math.min(...v), max = Math.max(...v);
  return { n: v.length, median: median(v), min, max, range: max - min };
}

const round1 = (n) => Math.round(n * 10) / 10;

/** Figures for one run from its samples. */
export function summarize(samples) {
  if (!samples.length) return { peak: null, samples: 0 };
  const top = samples.reduce((a, b) => (b.total > a.total ? b : a));
  const of = (ph) => samples.filter((s) => s.phase === ph);
  const race = of('race'), menu = of('menu');
  const phases = {};
  for (const s of samples) phases[s.phase] = Math.max(phases[s.phase] ?? 0, s.total);
  let gap = 0;
  for (let i = 1; i < samples.length; i++) gap = Math.max(gap, samples[i].t - samples[i - 1].t);
  const every = samples.length > 1 ? Math.round(((samples.at(-1).t - samples[0].t) / (samples.length - 1)) * 100) / 100 : null;
  return {
    peak: top.total, peakPhase: top.phase, peakAt: top.t, peakRenderer: top.renderer, peakGpu: top.gpu,
    maxRenderer: Math.max(...samples.map((s) => s.renderer)), maxGpu: Math.max(...samples.map((s) => s.gpu)),
    raceAvg: race.length ? Math.round(race.reduce((n, s) => n + s.total, 0) / race.length) : null,
    menu: menu.length ? menu.at(-1).total : null,
    phases, samples: samples.length, raceSamples: race.length, maxGap: round1(gap), sampleEvery: every,
  };
}

/** Too few readings make a peak meaningless. */
export function samplingProblem(sum, raceSeconds, sampleMs) {
  if (!sum.samples) return 'no memory readings were taken';
  const want = (raceSeconds * 1000) / sampleMs;
  if (sum.raceSamples < Math.max(1, Math.floor(want / 4))) return `only ${sum.raceSamples} memory readings during ${raceSeconds}s of racing`;
  return null;
}

export const METRICS = [
  ['peak', 'Peak total', 'MiB'],
  ['peakRenderer', 'Renderer at peak', 'MiB'],
  ['peakGpu', 'GPU at peak', 'MiB'],
  ['raceAvg', 'Race average', 'MiB'],
  ['menu', 'Menu', 'MiB'],
  ['afterGc', 'After GC', 'MiB'],
  ['loadS', 'Load time', 's'],
  ['fps', 'Frame rate', 'fps'],
];

const counted = (runs, role) => runs.filter((r) => r.side === role && !r.warmup);
const good = (runs, role) => counted(runs, role).filter((r) => !r.error && Number.isFinite(r.peak));

export function aggregate(runs, role) {
  const ok = good(runs, role), out = { runs: counted(runs, role).length, ok: ok.length, tiers: [...new Set(ok.map((r) => r.tier).filter(Boolean))], tracks: [...new Set(ok.map((r) => r.track).filter(Boolean))], metrics: {} };
  for (const [k] of METRICS) { const s = stats(ok.map((r) => r[k])); if (s) out.metrics[k] = s; }
  return out;
}

/** Candidate minus baseline, per metric. */
export function compare(base, cand) {
  const out = {};
  for (const [k] of METRICS) {
    const a = base.metrics[k], b = cand.metrics[k];
    if (!a || !b) continue;
    const diff = round1(b.median - a.median);
    out[k] = { diff, pct: a.median ? round1((diff / a.median) * 100) : null, withinNoise: a.n > 1 && b.n > 1 && Math.abs(diff) < Math.max(a.range, b.range) };
  }
  return out;
}

// ---------- verdict ----------

export const fmt = (n) => (n === null || n === undefined || !Number.isFinite(n) ? '-' : Math.round(n).toLocaleString('en-US'));

/**
 * Judge the candidate's runs against the budget. The baseline is measured only.
 * Returns { status, failures: [{ rule, message }], warnings, judged }.
 */
export function evaluate(runs, { sides, budgetMiB, budget = null, judge = 'median' }) {
  const failures = [], warnings = [];
  const name = (role) => sides.find((s) => s.role === role)?.label ?? role;
  for (const r of runs) {
    const who = `${sides.length > 1 ? `${name(r.side)} ` : ''}${r.warmup ? 'warm-up' : `run ${r.n}`}`;
    if (r.error) {
      if (r.warmup) warnings.push(`${who} failed: ${r.error}`);
      else failures.push({ rule: r.kind ?? 'run-failed', message: `${who}: ${r.error}` });
    }
    for (const w of r.warnings ?? []) if (!r.warmup) warnings.push(`${who}: ${w}`);
  }
  const ok = good(runs, 'candidate');
  const judged = [];
  if (!ok.length && !failures.length) {
    const w = runs.findLast((r) => r.error);
    failures.push(w ? { rule: w.kind ?? 'run-failed', message: w.error } : { rule: 'no-runs', message: 'no completed runs' });
  }
  if (budget !== 'off') {
    // Each tier is held to its own budget.
    const byTier = new Map();
    for (const r of ok) byTier.set(r.tier ?? 'unknown', [...(byTier.get(r.tier ?? 'unknown') ?? []), r.peak]);
    for (const [tier, peaks] of byTier) {
      const limit = budget ?? budgetFor(budgetMiB, tier);
      const s = stats(peaks), value = Math.round(judge === 'max' ? s.max : s.median);
      const what = peaks.length > 1 ? `${judge === 'max' ? 'highest' : 'median'} peak` : 'peak';
      if (limit === null) { failures.push({ rule: 'no-budget', message: `no memory budget for tier '${tier}'` }); continue; }
      judged.push({ tier, what, value, budget: limit, pass: value <= limit });
      if (value > limit) failures.push({ rule: 'over-budget', message: `${what} ${fmt(value)} MiB exceeds the ${fmt(limit)} MiB budget for ${tier} by ${fmt(value - limit)} MiB (${round1(((value - limit) / limit) * 100)}%)` });
    }
  }
  const tiers = new Set(ok.map((r) => r.tier));
  if (tiers.size > 1) warnings.push(`runs used different tiers (${[...tiers].join(', ')}); pin one with --quality`);
  if (sides.length > 1) {
    const a = aggregate(runs, 'baseline'), b = aggregate(runs, 'candidate');
    if (a.ok && b.ok) {
      if (a.tiers.join() !== b.tiers.join()) warnings.push(`tiers differ: ${name('baseline')} ${a.tiers.join('/')}, ${name('candidate')} ${b.tiers.join('/')}; pin one with --quality`);
      if (a.tracks.join() !== b.tracks.join()) warnings.push(`tracks differ: ${name('baseline')} ${a.tracks.join('/')}, ${name('candidate')} ${b.tracks.join('/')}`);
    }
  }
  for (const [k, what] of [['method', 'measured differently'], ['browser', 'used different browsers']]) {
    const seen = new Set(runs.filter((r) => !r.warmup && r[k]).map((r) => r[k]));
    if (seen.size > 1) warnings.push(`runs ${what} (${[...seen].join(', ')})`);
  }
  return { status: failures.length ? 'fail' : 'pass', failures, warnings, judged };
}

// ---------- steadiness ----------

/** Share of CPU time spent busy between two `os.cpus()` snapshots. */
export function cpuBusy(a, b) {
  let idle = 0, all = 0;
  b.forEach((c, i) => {
    const p = a[i]?.times; if (!p) return;
    for (const k of Object.keys(c.times)) all += c.times[k] - p[k];
    idle += c.times.idle - p.idle;
  });
  return all > 0 ? Math.round((1 - idle / all) * 100) / 100 : 0;
}

export const BUSY = 0.4;

/** Other browser processes holding real memory, from `ps -axo rss=,comm=` output. */
export function otherBrowsers(ps) {
  let kib = 0;
  for (const l of String(ps).split('\n')) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(l);
    if (m && /chrom|firefox|webkit|safari/i.test(m[2].split('/').pop())) kib += Number(m[1]);
  }
  return Math.round(kib / 1024);
}

/** Reasons the machine was not quiet before a run. */
export function noiseWarnings({ busy, browsersMiB }) {
  const w = [];
  if (busy > BUSY) w.push(`the machine was ${Math.round(busy * 100)}% busy before the run`);
  if (browsersMiB > 1500) w.push(`other browsers held ${fmt(browsersMiB)} MiB before the run`);
  return w;
}

// ---------- output ----------

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Remove home folders and other machine-specific paths from text. */
export function scrubber({ root = process.cwd(), home = homedir(), tmp = tmpdir(), extra = [] } = {}) {
  const subs = [];
  const add = (p, to) => { if (p && p.length > 1 && isAbsolute(p)) subs.push([p.replace(/\/+$/, ''), to]); };
  for (const [p, to] of extra) add(p, to);
  add(root, '.'); add(tmp, '<tmp>'); add(home, '~');
  subs.sort((a, b) => b[0].length - a[0].length);
  const res = subs.map(([p, to]) => [new RegExp(`(file://)?${esc(p)}(?=$|[/\\s'"):,;\\]])(/?)`, 'g'), to]);
  return (text) => {
    let s = String(text ?? '');
    for (const [re, to] of res) s = s.replace(re, (_, __, slash) => (to === '.' ? (slash ? '' : '.') : to + slash));
    return s
      .replace(/(?:file:\/\/|(?<![\w.~>-]))(?:\/System\/Volumes\/Data)?\/(?:Users|home)\/[^/\s'"):,;\\]+/g, '~')
      .replace(/(?<![\w.])\/root(?=\/)/g, '~')
      .replace(/[A-Za-z]:\\{1,2}Users\\{1,2}[^\\\s'"]+/g, '~');
  };
}

/** Short name for a path: relative inside `root`, otherwise its last parts. */
export function showPath(p, root = process.cwd()) {
  const abs = resolve(root, p), rel = relative(root, abs);
  if (!rel) return '.';
  if (!rel.startsWith('..') && !isAbsolute(rel)) return rel;
  const parts = abs.split(/[\\/]/).filter(Boolean);
  return parts.length > 1 && /^(dist|build|out)$/.test(basename(abs)) ? parts.slice(-2).join('/') : basename(abs);
}
