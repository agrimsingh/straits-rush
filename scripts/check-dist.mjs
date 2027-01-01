// Checks that a production build is complete and fits the Cloudflare Workers static asset limits.
//   node scripts/check-dist.mjs [dist]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_FILES = 20000, MAX_BYTES = 25 * 1024 * 1024;
const dist = process.argv[2] ?? 'dist', src = 'public/__cursor/assets', out = join(dist, '__cursor/assets');

function walk(dir, pre = '', list = []) {
  if (!existsSync(join(dir, pre))) return list;
  for (const e of readdirSync(join(dir, pre), { withFileTypes: true })) {
    const rel = pre ? `${pre}/${e.name}` : e.name;
    if (e.isDirectory()) walk(dir, rel, list);
    else list.push({ rel, size: statSync(join(dir, rel)).size });
  }
  return list;
}

const errors = [];
const files = walk(dist), built = new Map(files.map((f) => [f.rel, f.size]));
const wanted = walk(src).filter((f) => f.rel !== 'asset-index.json');
if (!built.has('index.html')) errors.push(`${dist}/index.html is missing`);
if (!wanted.length) errors.push(`no game assets in ${src}`);
const missing = wanted.filter((f) => built.get(`__cursor/assets/${f.rel}`) !== f.size);
if (missing.length) errors.push(`${missing.length} game asset(s) missing from ${out}, e.g. ${missing[0].rel}`);
const index = join(out, 'asset-index.json');
if (!existsSync(index)) errors.push(`${index} is missing`);
else if (!JSON.parse(readFileSync(index, 'utf8')).total?.files) errors.push(`${index} lists no assets`);
// The shared menu styles must precede the screen styles that refine them (see src/ui/core/styles.ts).
for (const f of files) if (/^assets\/[^/]+\.css$/.test(f.rel)) {
  const css = readFileSync(join(dist, f.rel), 'utf8');
  const shared = css.search(/--im-snap\s*:/), screen = css.search(/\.im-garage b\s*\{\s*font\s*:/);
  if (shared >= 0 && screen >= 0 && shared > screen) errors.push(`${f.rel} has impact.css after home.css; check src/ui/core/styles.ts`);
}
if (files.length > MAX_FILES) errors.push(`${files.length} files exceed the limit of ${MAX_FILES}`);
for (const f of files) if (f.size > MAX_BYTES) errors.push(`${f.rel} is ${f.size} bytes, over the 25 MiB limit`);

if (errors.length) { for (const e of errors.slice(0, 20)) console.error(`error: ${e}`); process.exit(1); }
const largest = Math.max(...files.map((f) => f.size));
console.log(`${dist}: ${files.length} files, ${wanted.length} game assets, largest ${(largest / 1048576).toFixed(1)} MiB`);
