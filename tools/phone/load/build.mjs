/**
 * Builds a second, leaner copy of the engine for phones beside the normal production build.
 * The normal build is untouched apart from the few lines in its entry that choose between the two.
 *
 * In the phone copy the eager landmark table is empty (every real landmark's masks and colliders come
 * from its meta.ts, which stays) and world modules that races skip load on demand. Nothing else is
 * removed: any module phone code imports is bundled as usual.
 * `PHONE_BUILD=0` turns this off.
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, posix } from 'node:path';
import { build } from 'vite';

const norm = (p) => p.split('\\').join('/');
const read = (root, f) => readFileSync(join(root, f), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

function walk(root, dir, out = []) {
  if (!existsSync(join(root, dir))) return out;
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    const f = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(root, f, out);
    else if (f.endsWith('.ts') && !/\.(test|d)\.ts$/.test(f)) out.push(f);
  }
  return out;
}

/** Whether a default-exported function reads its second parameter. True when unsure. */
export function usesSecondArg(code) {
  const m = /export\s+default\s+(?:async\s+)?(?:function\s*\w*\s*)?\(/.exec(code);
  if (!m) return true;
  let depth = 0, i = m.index + m[0].length, args = [''];
  for (; i < code.length; i++) {
    const c = code[i];
    if (c === ')' && !depth) break;
    if ('(<[{'.includes(c)) depth++;
    else if (')>]}'.includes(c) && !(c === '>' && code[i - 1] === '=')) depth--;
    if (c === ',' && !depth) args.push(''); else args[args.length - 1] += c;
  }
  const name = /^\s*(\w+)/.exec(args[1] ?? '')?.[1];
  if (!name) return !!(args[1] ?? '').trim();
  return new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(code.slice(i));
}

/** What the phone copy may leave out, read from the sources. */
export function plan(root) {
  const files = walk(root, 'src/phone');
  const src = new Map(files.map((f) => [f, strip(read(root, f))]));
  const all = [...src.values()].join('\n');

  // Desktop modules named anywhere in phone code. If an area keeps one it did not name, boot reloads into the full build.
  const kept = new Set([...all.matchAll(/['"`](?:\.\.\/)*([\w@./-]+\.(?:system|module|layer|entity)\.ts)['"`]/g)].map((m) => m[1]));
  const view = src.get('src/phone/track/view.ts');
  const world = {};
  const table = src.get('src/phone/load/skip.ts') ?? '';
  for (const m of table.matchAll(/['"]([\w:-]+)['"]\s*:\s*['"]([^'"]+\.world\.ts)['"]/g)) {
    const f = `src/${m[2]}`;
    if (existsSync(join(root, f)) && new RegExp(`id:\\s*['"]${m[1]}['"]`).test(read(root, f))) world[m[1]] = m[2];
  }

  const views = !view || usesSecondArg(view);

  const landmarks = /import\s*\{[^}]*\blandmarks\b[^}]*\}\s*from\s*['"][^'"]*core\/registry['"]|import\s*\*\s*as\s+\w+\s+from\s*['"][^'"]*core\/registry['"]|import\(\s*['"][^'"]*core\/registry['"]/.test(all);
  return { kept: [...kept].filter((k) => existsSync(join(root, 'src', k))).sort(), named: [...kept].sort(), world, views, landmarks };
}

const glob = (name) => new RegExp(`(const ${name}\\s*=\\s*)import\\.meta\\.glob(<[\\s\\S]*?>)?\\(([^;]*?)\\);`);

/** Rewrites for the phone copy. Each returns null when the source no longer has the expected shape. */
export function rewrite(file, code, p) {
  if (file === 'src/core/registry.ts') {
    let out = code;
    const swap = (name, fn) => { out = out.replace(glob(name), (all, lhs, gen = '', args) => lhs + fn(gen, args, all.slice(lhs.length, -1)) + ';'); };
    if (!p.landmarks) swap('landmarkMods', () => '{}');
    if (p.kept) {
      const only = (re) => (gen) => { const l = p.kept.filter((k) => re.test(k)).map((k) => `../${k}`); return l.length ? `import.meta.glob${gen}(${JSON.stringify(l)})` : '{}'; };
      swap('systemMods', only(/\.(system|module)\.ts$/));
      swap('layerMods', only(/\.layer\.ts$/));
      swap('entityMods', only(/\.entity\.ts$/));
    }
    swap('sandboxMods', () => '{}');
    swap('standaloneMods', () => '{}');
    // hasTrackView() still reads the keys.
    if (!p.views) swap('viewMods', (gen, args) => `Object.fromEntries(Object.keys(import.meta.glob(${args}, { query: '?phone-stub', import: 'default', eager: true })).map((k) => [k, async () => ({})]))`);
    return out;
  }
  if (file === 'src/sim/world.ts') {
    const drop = Object.values(p.world).map((f) => `!../${f}`);
    return code.replace(glob('dataMods'), (all, lhs, gen = '', args) => {
      const m = /^(['"])([^'"]+)\1\s*,\s*(\{[^}]*\})$/.exec(args.trim());
      return m ? `${lhs}import.meta.glob${gen}(${JSON.stringify([m[2], ...drop])}, ${m[3]});` : all;
    });
  }
  if (file === 'src/phone/load/deferred.ts') {
    const imp = (f) => `() => import(${JSON.stringify(posix.relative('src/phone/load', `src/${f}`))})`;
    const world = Object.entries(p.world).map(([id, f]) => `${JSON.stringify(id)}: ${imp(f)}`);
    return `export const FULL_BUILD_KEY = 'straits-rush.fullBuild';\nexport const PHONE_BUILD = { on: true, world: { ${world.join(', ')} }, kept: ${JSON.stringify(p.kept && (p.named ?? p.kept))}, early: [${(p.kept ?? []).map(imp).join(', ')}] };`;
  }
  return null;
}

/** Whether the sources still look the way the rewrites expect. */
export function fits(root) {
  const need = ['src/app/entry.ts', 'src/app/main.ts', 'src/core/registry.ts', 'src/sim/world.ts', 'src/phone/load/deferred.ts', 'src/phone/load/choose.ts'];
  if (!need.every((f) => existsSync(join(root, f)))) return false;
  const reg = read(root, 'src/core/registry.ts');
  return ENTRY.test(read(root, 'src/app/entry.ts')) && glob('dataMods').test(read(root, 'src/sim/world.ts')) && ['landmarkMods', 'systemMods'].every((n) => glob(n).test(reg));
}

const ENTRY = /import\(\s*(['"])\.\/main(?:\.ts)?\1\s*\)/;

export function rewriteEntry(code, url, css = []) {
  return `import { chooseBuild as __choose } from '../phone/load/choose';\n` + code.replace(ENTRY, (m) => `__choose(() => ${m}, ${JSON.stringify(url)}, ${JSON.stringify(css)})`);
}

function phonePlugins(root, p) {
  const rel = (id) => norm(id).slice(root.length + 1);
  return [{
    name: 'phone-build-inner',
    enforce: 'pre',
    load(id) { if (id.endsWith('?phone-stub')) return 'export default 1;'; },
    transform(code, id) {
      const out = rewrite(rel(id), code, p);
      return out === null || out === code ? null : { code: out, map: null };
    },
  }];
}

/** Runs the phone build in memory. */
export async function buildPhone(root, o = {}) {
  root = norm(realpathSync(root));
  const p = plan(root);
  const res = await build({
    root, configFile: false, base: o.base ?? '/', mode: o.mode ?? 'production', logLevel: 'error', publicDir: false,
    plugins: phonePlugins(root, p), worker: { format: 'es' },
    build: {
      write: false, target: o.target ?? 'es2022', chunkSizeWarningLimit: 2500, sourcemap: false, reportCompressedSize: false,
      rolldownOptions: { input: { phone: join(root, 'src/app/main.ts') }, output: { entryFileNames: 'assets/phone-[hash].js', chunkFileNames: 'assets/[name]-[hash].js' } },
    },
  });
  const out = (Array.isArray(res) ? res[0] : res).output;
  const entry = out.find((c) => c.type === 'chunk' && c.isEntry);
  // Styles of the startup graph are not injected by the bundle itself.
  const by = new Map(out.map((c) => [c.fileName, c])), seen = new Set(), css = new Set();
  const visit = (c) => {
    if (!c || seen.has(c)) return;
    seen.add(c);
    for (const i of c.imports ?? []) visit(by.get(i));
    for (const f of c.viteMetadata?.importedCss ?? []) css.add(f);
  };
  visit(entry);
  return { out, entry: entry.fileName, css: [...css], plan: p };
}

export function phoneBuildPlugin() {
  let config, job = null;
  return {
    name: 'phone-build',
    apply: 'build',
    enforce: 'pre',
    configResolved(c) { config = c; },
    async transform(code, id) {
      if (!norm(id).endsWith('/src/app/entry.ts') || process.env.PHONE_BUILD === '0') return null;
      if (config.build.ssr || config.build.lib || config.build.write === false || !config.base.startsWith('/') || !ENTRY.test(code) || !fits(config.root)) return null;
      job ??= buildPhone(config.root, { base: config.base, mode: config.mode, target: config.build.target })
        .catch((err) => { console.warn('[phone-build] skipped:', err?.message ?? err); return null; });
      const b = await job;
      if (!b) return null;
      return { code: rewriteEntry(code, config.base + b.entry, b.css.map((f) => config.base + f)), map: null };
    },
    async generateBundle(_, bundle) {
      const b = job && (await job);
      if (!b) return;
      for (const c of b.out) if (!bundle[c.fileName]) this.emitFile({ type: 'asset', fileName: c.fileName, source: c.type === 'chunk' ? c.code : c.source });
    },
  };
}
