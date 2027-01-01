// Repository size and file hygiene.
import { readFileSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { createGzip } from 'node:zlib';
import { finding, ownerOf } from './common.mjs';
import { scanUsage } from './contract.mjs';

const MB = 1048576;
export const LIMITS = {
  gzipWarn: 30 * MB, gzipFail: 40 * MB,
  binWarn: 0.5 * MB, binFail: 2 * MB,
  textWarn: 2 * MB, textFail: 8 * MB,
};

const FORBIDDEN = {
  archive: ['.zip', '.tar', '.tgz', '.7z', '.rar', '.xz', '.bz2', '.bundle'],
  executable: ['.exe', '.dll', '.so', '.dylib', '.dmg', '.pkg', '.apk', '.msi', '.o', '.a', '.class', '.jar', '.pyc'],
  'authoring source': ['.blend', '.blend1', '.psd', '.psb', '.xcf', '.kra', '.fbx', '.max', '.ma', '.mb', '.c4d', '.spp', '.sbsar', '.aep', '.usdz', '.abc'],
  'raw capture': ['.mp4', '.mov', '.mkv', '.avi', '.webm', '.wav', '.aif', '.aiff', '.flac', '.tif', '.tiff', '.bmp', '.raw', '.cr2', '.nef', '.dng', '.exr'],
  'raw geodata': ['.pbf', '.osm', '.shp', '.gpkg', '.las', '.laz', '.sqlite', '.db', '.parquet'],
  secret: ['.pem', '.key', '.p12', '.pfx', '.keystore', '.jks'],
};
const FORBIDDEN_EXT = new Map(Object.entries(FORBIDDEN).flatMap(([k, v]) => v.map((e) => [e, k])));
const FORBIDDEN_NAME = /^(\.env(\..*)?|id_rsa|id_ed25519|\.DS_Store|credentials\.json|\.bash_history|\.zsh_history)$/;

export function sizeVerdict(bytes) {
  if (bytes > LIMITS.gzipFail) return 'fail';
  if (bytes > LIMITS.gzipWarn) return 'warn';
  return 'pass';
}

/** Gzipped size of the working tree's shippable files, with a tar-like per-file overhead. */
export async function gzipSize(files) {
  const gz = createGzip({ level: 6 });
  let n = 0;
  gz.on('data', (c) => { n += c.length; });
  const done = new Promise((r, j) => { gz.on('end', r); gz.on('error', j); });
  const pad = Buffer.alloc(512);
  for (const [, buf] of files) {
    gz.write(pad);
    if (!gz.write(buf)) await new Promise((r) => gz.once('drain', r));
  }
  gz.end();
  await done;
  return n;
}

export const isBinary = (buf) => buf.subarray(0, 8000).includes(0);
const fmt = (b) => `${(b / MB).toFixed(2)} MB`;

/** entries: Iterable<[path, Buffer]>. */
export function checkFiles(entries) {
  const out = [];
  const add = (sev, rule, file, msg) => out.push(finding('hygiene', sev, rule, msg, { file }));
  const seen = new Map();
  for (const [file, buf] of entries) {
    const name = basename(file), ext = extname(name).toLowerCase();
    const lower = file.toLowerCase();
    if (seen.has(lower)) add('fail', 'case-collision', file, `collides with ${seen.get(lower)} on case-insensitive filesystems`);
    seen.set(lower, file);
    if (file.startsWith('public/__cursor/assets/')) { continue; }
    if (FORBIDDEN_NAME.test(name) && !/\.(example|sample|template)$/.test(name)) add('fail', 'forbidden-file', file, 'forbidden file name');
    const kind = FORBIDDEN_EXT.get(ext);
    if (kind) add('fail', 'forbidden-ext', file, `${ext} files are not allowed in the repo (${kind}); keep them local`);
    const bin = isBinary(buf);
    if (/^(dist|node_modules)\//.test(file)) add('fail', 'build-output', file, 'build output committed');
    if (bin) {
      if (buf.length > LIMITS.binFail) add('fail', 'large-binary', file, `binary is ${fmt(buf.length)} (limit ${fmt(LIMITS.binFail)}); move to public/__cursor/assets`);
      else if (buf.length > LIMITS.binWarn) add('warn', 'large-binary', file, `binary is ${fmt(buf.length)}; consider public/__cursor/assets`);
    } else if (!/(^|\/)(package-lock\.json|uv\.lock)$/.test(file)) {
      if (buf.length > LIMITS.textFail) add('fail', 'large-file', file, `text file is ${fmt(buf.length)} (limit ${fmt(LIMITS.textFail)})`);
      else if (buf.length > LIMITS.textWarn) add('warn', 'large-file', file, `text file is ${fmt(buf.length)}`);
    }
  }
  return out;
}

/** Files that must stay pure: Node-safe and, in src/sim, deterministic. */
export function purityScope(file) {
  if (!file.endsWith('.ts') || /\.(test|d)\.ts$/.test(file)) return null;
  if (file.startsWith('src/sim/') || (file.startsWith('src/world/') && file.endsWith('.hook.ts'))) return { dom: true, random: true };
  if (/^src\/tracks\/[^/]+\/(track|[^/]+\.hook)\.ts$/.test(file)) return { dom: true, random: file.endsWith('.hook.ts'), three: true };
  if (file.endsWith('.world.ts') || /^src\/world\/landmarks\/[^_/][^/]*\/meta\.ts$/.test(file)) return { dom: true, random: false };
  if (file.startsWith('src/') && file.endsWith('.builder.ts')) return { dom: true, random: false };
  return null;
}

export function checkPurity(file, text, ts) {
  const scope = purityScope(file);
  if (!scope) return [];
  const u = scanUsage(file, text, ts);
  const out = [];
  const add = (rule, msg) => out.push(finding('hygiene', 'warn', rule, msg, { file }));
  const at = (xs) => [...new Set(xs.map((x) => x.name))].slice(0, 5).join(', ') + ` (line ${xs[0].line}${xs.length > 1 ? `, ${xs.length} uses` : ''})`;
  if (scope.dom && u.dom.length) add('dom-in-pure', `DOM use in a pure module: ${at(u.dom)}`);
  if (scope.random && u.random.length) add('random-in-sim', `nondeterministic call in simulation: ${at(u.random)}; use sim.rngFor()`);
  if (file.startsWith('src/sim/') || scope.three) {
    const bad = u.imports.filter((i) => i.spec.startsWith('three/') && !i.typeOnly);
    if (bad.length) add('three-in-sim', `imports ${bad[0].spec}`);
    if (u.scene.length) add('three-in-sim', `three.js scene class in a pure module: ${at(u.scene)}`);
  }
  return out;
}

export async function repoHealth(root, files, ts) {
  const entries = [...new Set(files)].map((f) => [f, readFileSync(join(root, f))]);
  const gz = await gzipSize(entries);
  const raw = entries.reduce((n, [, b]) => n + b.length, 0);
  const byOwner = {};
  for (const [f, b] of entries) { const o = ownerOf(f); byOwner[o] = (byOwner[o] ?? 0) + b.length; }
  const largest = [...entries].sort((a, b) => b[1].length - a[1].length).slice(0, 5).map(([file, b]) => ({ file, bytes: b.length }));
  const verdict = sizeVerdict(gz);
  const sizeFindings = verdict === 'pass' ? [] : [finding('size', verdict, 'repo-size', `repo is ${fmt(gz)} gzipped (warn 30 MB, fail 40 MB); largest file ${largest[0].file}`, { file: largest[0].file })];
  const hygiene = checkFiles(entries);
  for (const [f, b] of entries) if (purityScope(f)) hygiene.push(...checkPurity(f, b.toString('utf8'), ts));
  return { size: { gzipBytes: gz, rawBytes: raw, files: files.length, largest, byOwner }, sizeFindings, hygiene };
}
