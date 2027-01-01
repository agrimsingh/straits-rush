// Records the two review drives and the orbit for this build and for main, then lays them side by side.
//   node tools/characters/trial/review.mjs --url http://127.0.0.1:5173 --out out/review [--base <dir with main's clips>] [--query k=v] [--only drives|orbit]
// Main is `?trial=0`. Clips already in --base are reused, so only the new side is recorded.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = dirname(fileURLToPath(import.meta.url));
const url = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out/review')), extra = arg('query', '');
const before = join(out, 'before'), after = join(out, 'after'), compare = join(out, 'compare');
const base = resolve(arg('base', before));
for (const d of [before, after, compare, base]) mkdirSync(d, { recursive: true });
const ff = process.env.FFMPEG_PATH ?? 'ffmpeg';

const JOBS = [
  { id: 'drives', tool: 'capture.mjs', args: ['--kind', 'clips'], clips: ['drive-southbridge-day', 'drive-chinatown-night'] },
  { id: 'orbit', tool: 'orbit.mjs', args: [], clips: ['orbit-marina-bend-day'] },
].filter((j) => !arg('only') || arg('only').split(',').includes(j.id));

const run = (cmd, args) => { const r = spawnSync(cmd, args, { stdio: 'inherit' }); if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`); };
const record = (j, dir, query) => {
  const t = Date.now();
  run(process.execPath, [join(here, j.tool), '--url', url, '--out', dir, ...j.args, ...(query ? ['--query', query] : [])]);
  for (const c of j.clips) if (!existsSync(join(dir, c + '.mp4'))) throw new Error(`missing ${c}.mp4 in ${dir}`);
  console.log(`${j.id} -> ${dir} in ${Math.round((Date.now() - t) / 1000)} s`);
};

for (const j of JOBS) {
  if (!j.clips.every((c) => existsSync(join(base, c + '.mp4')))) record(j, base, 'trial=0');
  if (base !== before) for (const c of j.clips) copyFileSync(join(base, c + '.mp4'), join(before, c + '.mp4'));
  if (!arg('base-only')) record(j, after, extra);
}
if (!arg('base-only')) for (const c of JOBS.flatMap((j) => j.clips)) {
  const ins = ['-y', '-loglevel', 'error', '-i', join(before, c + '.mp4'), '-i', join(after, c + '.mp4')];
  // Main on the left.
  run(ff, [...ins, '-filter_complex', '[0:v][1:v]hstack=shortest=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'veryfast', '-movflags', '+faststart', join(compare, c + '.mp4')]);
  // Six moments, main above the new build in each pair.
  run(ff, [...ins, '-filter_complex', '[0:v]fps=6/7,scale=480:270[a];[1:v]fps=6/7,scale=480:270[b];[a][b]vstack=shortest=1,tile=3x2', '-frames:v', '1', '-q:v', '3', join(compare, c + '.jpg')]);
}
console.log('done', out);
