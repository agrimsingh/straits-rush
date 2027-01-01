// Converts the SVG dashboard with whichever external tool is installed.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function ok(cmd: string, args: string[], out: string): boolean {
  const r = spawnSync(cmd, args, { stdio: 'ignore', timeout: 60000 });
  return r.status === 0 && existsSync(out) && statSync(out).size > 0;
}

const CHROMES = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome', 'chromium', 'chromium-browser'].filter(
  (c): c is string => !!c,
);

function findExec(cmd: string): string | null {
  if (cmd.includes('/')) return existsSync(cmd) ? cmd : null;
  for (const d of (process.env.PATH ?? '').split(':')) if (existsSync(join(d, cmd))) return join(d, cmd);
  return null;
}

/** Writes `<base>.png` and, when ffmpeg or ImageMagick is around, `<base>.jpg`. Returns the files written. */
export function rasterise(svgPath: string, base: string, w: number, h: number): string[] {
  const png = `${base}.png`;
  const jpg = `${base}.jpg`;
  rmSync(png, { force: true });
  rmSync(jpg, { force: true });
  const ff = ['-y', '-loglevel', 'error'];
  let done =
    ok('rsvg-convert', ['-w', `${w}`, '-o', png, svgPath], png) ||
    ok('resvg', [svgPath, png], png) ||
    ok('ffmpeg', [...ff, '-i', svgPath, '-frames:v', '1', png], png);
  if (!done) {
    const chrome = CHROMES.map(findExec).find(Boolean);
    if (chrome) {
      const dir = mkdtempSync(join(tmpdir(), 'handling-'));
      const html = join(dir, 'p.html');
      writeFileSync(html, `<body style="margin:0"><img src="${pathToFileURL(resolve(svgPath))}"></body>`);
      done = ok(chrome, ['--headless', '--no-sandbox', '--disable-gpu', `--user-data-dir=${join(dir, 'u')}`, '--hide-scrollbars',
        `--window-size=${w},${h}`, `--screenshot=${resolve(png)}`, pathToFileURL(html).href], png);
      rmSync(dir, { recursive: true, force: true });
    }
  }
  if (!done) done = ok('magick', [svgPath, png], png) || ok('convert', [svgPath, png], png) || ok('inkscape', [svgPath, '-o', png], png);
  if (!done) return [];
  const j = ok('ffmpeg', [...ff, '-i', png, '-q:v', '3', jpg], jpg) || ok('magick', [png, jpg], jpg) || ok('convert', [png, jpg], jpg) ||
    ok('sips', ['-s', 'format', 'jpeg', png, '--out', jpg], jpg);
  return j ? [png, jpg] : [png];
}
