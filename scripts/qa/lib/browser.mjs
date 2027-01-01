// Browser launch and static serving shared by smoke.mjs and the gate.
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { dep, onExit } from './common.mjs';

export const isMac = process.platform === 'darwin';
export const isSoftware = (gl) => /swiftshader|llvmpipe|software/i.test(gl ?? '');
export const findChrome = () => process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'].find(existsSync);

export async function launchBrowser(root, { headed = false, args = [] } = {}) {
  const pw = await dep(root, 'playwright-core');
  const chromium = pw.chromium ?? pw.default.chromium;
  const gpu = isMac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  return chromium.launch({ executablePath: findChrome(), headless: !headed, args: [...gpu, '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio', ...args] });
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };

export async function serveStatic(dir) {
  dir = resolve(dir);
  const srv = createServer((req, res) => {
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    let f = resolve(dir, '.' + p);
    if (f !== dir && !f.startsWith(dir + sep)) { res.writeHead(403).end(); return; }
    const isFile = (x) => { try { return statSync(x).isFile(); } catch { return false; } };
    if (!isFile(f)) f = extname(p) ? null : join(dir, 'index.html');
    if (!f || !isFile(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': MIME[extname(f).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'max-age=3600' });
    createReadStream(f).on('error', () => res.destroy()).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, close: () => { srv.closeAllConnections?.(); srv.close(); } };
}

export async function serveDev(root) {
  const probe = await serveStatic(root);
  const port = new URL(probe.url).port; probe.close();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', port, '--strictPort'], { cwd: root, stdio: 'ignore' });
  const close = () => { child.kill(); off(); };
  const off = onExit(() => child.kill('SIGKILL'));
  for (let i = 0; i < 200; i++) { try { await fetch(url); return { url, close }; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  close();
  throw new Error('vite dev server did not start');
}
