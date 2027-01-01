import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './args';

let cached: string | null | undefined;

/** Path of a working ffmpeg, or null. Checks FFMPEG_PATH, PATH and an optional ffmpeg-static install. */
export function findFfmpeg(): string | null {
  if (cached !== undefined) return cached;
  const ok = (f?: string) => !!f && spawnSync(f, ['-version'], { stdio: 'ignore' }).status === 0;
  cached = [process.env.FFMPEG_PATH, 'ffmpeg', path.join(ROOT, 'node_modules/ffmpeg-static/ffmpeg'), path.join(ROOT, '.cache/ffmpeg/node_modules/ffmpeg-static/ffmpeg')]
    .find(ok) ?? null;
  return cached;
}

export function ffmpegPath(autoInstall = true): string {
  const f = findFfmpeg();
  if (f) return f;
  if (autoInstall) {
    console.error('[eval] ffmpeg not found; installing ffmpeg-static into .cache/ffmpeg');
    const d = path.join(ROOT, '.cache/ffmpeg'); fs.mkdirSync(d, { recursive: true });
    spawnSync('npm', ['install', '--prefix', d, '--no-save', '--no-audit', '--silent', 'ffmpeg-static'], { stdio: 'inherit' });
    cached = undefined;
    const g = findFfmpeg(); if (g) return g;
  }
  throw new Error('ffmpeg is required (brew install ffmpeg | apt-get install ffmpeg | set FFMPEG_PATH)');
}

export function ffmpeg(args: string[], input?: Uint8Array): Buffer {
  const r = spawnSync(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { input, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ').slice(0, 300)} failed: ${r.stderr?.toString() || r.error?.message}`);
  return r.stdout;
}
