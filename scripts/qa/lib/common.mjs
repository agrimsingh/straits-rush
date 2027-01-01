// Shared helpers for the integration gate.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const QA_DIR = fileURLToPath(new URL('..', import.meta.url));
export const HOME_ROOT = join(QA_DIR, '..', '..');

/** `--k=v`, `--k v` (only for keys listed in `valued`) and `--flag`. */
export function parseArgs(argv, valued = []) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) o[a.slice(2, eq)] = a.slice(eq + 1);
    else if (valued.includes(a.slice(2)) && argv[i + 1] !== undefined) o[a.slice(2)] = argv[++i];
    else o[a.slice(2)] = true;
  }
  return o;
}
export const list = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

const OWNERS = [
  [/^src\/(core|app|world\/engine)\//, 'engine'],
  [/^src\/sim\/kart\//, 'handling'], [/^src\/input\//, 'handling'],
  [/^src\/sim\/track\//, 'tracks'], [/^src\/tracks\/greybox\//, 'handling'], [/^src\/(tracks|world\/trackside)\//, 'tracks'],
  [/^src\/sim\/(ai|items|race)\//, 'gameplay'], [/^src\/camera\//, 'handling'], [/^src\/sim\//, 'engine'],
  [/^src\/(generated|world\/data)\//, 'geo'],
  [/^src\/render\/fx\//, 'vehicles'], [/^src\/(render)\//, 'render'], [/^src\/vehicles\//, 'vehicles'],
  [/^src\/(audio|ui)\//, null], [/^src\/debug\//, 'eval'], [/^src\/(perf|perf-tools)\//, 'perf'],
  [/^src\/(explore|world\/interiors)\//, 'interiors'],
  [/^src\/world\/(landmarks|buildings|roads|vegetation|transit|traffic|crowds|props)\//, null],
  [/^src\/world\//, 'engine'],
  [/^tools\/([^/]+)\//, null], [/^attribution\/([^/.]+)\./, null], [/^public\/(?:__cursor\/assets\/)?([^/]+)\//, null],
  [/^tests\/qa\//, 'engine'], [/^tests\/([^/]+)\//, null],
];
const SLOT_OWNER = { materials: 'render', weather: 'render', sky: 'render', lighting: 'render', water: 'render', post: 'render', pipeline: 'render', ground: 'roads', fx: 'vehicles', vehicles: 'vehicles', audio: 'audio', ui: 'ui', camera: 'handling', ai: 'gameplay', items: 'gameplay', race: 'gameplay', kart: 'handling', traffic: 'traffic', crowds: 'crowds', transit: 'transit', vegetation: 'vegetation', buildings: 'buildings', roads: 'roads', landmarks: 'landmarks' };

export function ownerOf(file) {
  const f = String(file ?? '').replace(/\\/g, '/').replace(/^\.?\//, '');
  if (SLOT_OWNER[f]) return SLOT_OWNER[f];
  for (const [re, team] of OWNERS) { const m = f.match(re); if (m) return team ?? m[1]; }
  return 'engine';
}
export const ownerOfBranch = (b) => String(b).replace(/^(refs\/remotes\/)?origin\//, '').match(/^wip\/([a-z0-9]+)/)?.[1] ?? 'engine';
/** First repo path mentioned in a log. */
export const fileIn = (text) => String(text ?? '').match(/(?:^|[^\w.-])((?:src|tests|tools|scripts)\/[\w./@-]+\.(?:ts|tsx|mts|mjs|js|json|css))/)?.[1];

export function finding(stage, severity, rule, message, extra = {}) {
  const file = extra.file ? posix.normalize(String(extra.file).replace(/\\/g, '/')) : undefined;
  return { stage, severity, rule, owner: extra.owner ?? ownerOf(extra.slot && !file ? extra.slot : file), file, message: String(message).slice(0, 1500), ...(extra.case ? { case: extra.case } : {}) };
}

export function git(root, args, opts = {}) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20, ...opts });
  return { ok: r.status === 0, code: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

/** Source files of the repository: tracked plus untracked, minus ignored, the game assets and showcase media. */
export function repoFiles(root) {
  if (existsSync(join(root, '.git'))) {
    const r = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
    if (r.ok) return [...new Set(r.out.split('\0').filter((f) => f && !f.startsWith('public/__cursor/assets/') && !f.startsWith('docs/media/')))].filter((f) => { try { return statSync(join(root, f)).isFile(); } catch { return false; } }).sort();
  }
  const out = [], skip = new Set(['.git', 'node_modules', 'dist', 'out', '.cache']);
  const walk = (d) => { for (const e of readdirSync(join(root, d), { withFileTypes: true })) { const p = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { if (!skip.has(e.name) && p !== 'public/__cursor/assets' && p !== 'docs/media') walk(p); } else if (e.isFile()) out.push(p); } };
  walk('');
  return out.sort();
}

export const stripAnsi = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');

/** Run a command in its own process group; kill the group on timeout. */
export function run(cmd, args, { cwd, timeout = 300000, env } = {}) {
  return new Promise((done) => {
    const t0 = Date.now();
    const child = spawn(cmd, args, { cwd, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', CI: '1', ...env }, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', timedOut = false;
    const add = (d) => { out += d; if (out.length > 4e6) out = out.slice(-2e6); };
    child.stdout.on('data', add); child.stderr.on('data', add);
    const kill = (sig) => { try { process.kill(-child.pid, sig); } catch { child.kill(sig); } };
    const timer = setTimeout(() => { timedOut = true; kill('SIGTERM'); setTimeout(() => kill('SIGKILL'), 3000).unref(); }, timeout);
    live.add(kill);
    const end = (code) => { clearTimeout(timer); live.delete(kill); kill('SIGKILL'); done({ ok: code === 0 && !timedOut, code, timedOut, out: stripAnsi(out), ms: Date.now() - t0 }); };
    child.on('error', (e) => { out += String(e); end(127); });
    child.on('close', (c) => end(c ?? 1));
  });
}
const live = new Set();
export const onExit = (fn) => { live.add(fn); return () => live.delete(fn); };
export const cleanupAll = () => { for (const f of [...live]) { try { f('SIGKILL'); } catch {} } live.clear(); };
export function installSignals() {
  process.on('exit', cleanupAll);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { cleanupAll(); process.exit(130); });
}

/** Import a dependency from the tree under test, falling back to the tree holding these scripts. */
export async function dep(root, name) {
  for (const base of [root, HOME_ROOT]) {
    try { return await import(pathToFileURL(createRequire(join(base, 'package.json')).resolve(name)).href); } catch {}
  }
  return import(name);
}
export function median(a) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
export function pct(a, p) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }
export const round = (n, d = 1) => (Number.isFinite(n) ? Number(n.toFixed(d)) : n);
export const withTimeout = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${what} timed out after ${Math.round(ms / 1000)}s`)), ms); })]).finally(() => clearTimeout(t)); };
