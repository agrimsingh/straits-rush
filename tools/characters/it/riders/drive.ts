// Keeps one game page open for comparing river boat passengers with and without the fitted bodies.
//   EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/characters/it/riders/drive.ts [port] [url]
// POST a JSON body to http://127.0.0.1:<port>/:
//   { open: 'mode=spectate&time=15' }   load a page and install window.R (stage.js)
//   { js: 'return ...' }                evaluate in the page
//   { shot: '/path.jpg', warmup }       render and save
//   { clip: '/dir', look, name, seconds, follow: [boat, eye, fov] }  step the game at 30 fps and record each frame without and with the fitted bodies
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch, type Session } from '../../../eval/lib/browser';

const STAGE = fs.readFileSync(path.resolve('tools/characters/it/riders/stage.js'), 'utf8');

export default async function (argv: string[]) {
  const port = Number(argv[0] ?? 5299);
  const h = await launch({ width: 1280, height: 720, unthrottled: true, timeoutMs: 400000, url: argv[1] });
  let s: Session | null = null;
  const run = (js: string) => s!.page.evaluate(`(async () => { ${js} })()`);

  async function handle(c: any): Promise<any> {
    if (c.open !== undefined) {
      await s?.close(); s = null;
      const q = new URLSearchParams('quality=medium&hud=0&seed=11&mode=spectate&weather=clear');
      for (const [k, v] of new URLSearchParams(c.open)) q.set(k, v);
      const init = `window.__log=[];for (const k of ['warn','error']) { const f = console[k]; console[k] = (...a) => { const m = a.map(String).join(' '); if (/characters|riders|Shader|ERROR: 0:/.test(m)) window.__log.push(m.slice(0, 3000)); f.apply(console, a); }; }`;
      s = await h.open({ query: q, init });
      await run(STAGE);
      return { renderer: h.renderer };
    }
    if (!s) throw new Error('no page');
    if (c.js) return run(c.js);
    if (c.shot) {
      fs.mkdirSync(path.dirname(c.shot), { recursive: true });
      await run(`const g = window.__game; g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); g.render(${c.warmup ?? 16});`);
      fs.writeFileSync(c.shot, await s.shot(/\.png$/.test(c.shot) ? 'png' : 'jpeg', 93));
      return c.shot;
    }
    if (c.clip) {
      fs.mkdirSync(c.clip, { recursive: true });
      const ff = ['main', c.name ?? 'fit'].map((n) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', path.join(c.clip, `${n}.mp4`)]));
      const done = ff.map((f) => new Promise((r) => f.on('close', r)));
      const n = Math.round((c.seconds ?? 5) * 30);
      for (let i = 0; i < n; i += 5) {
        const got = (await run(`const R = window.R, g = R.g, out = [];
          for (let k = 0; k < ${Math.min(5, n - i)}; k++) {
            ${c.follow ? `await R.follow(...${JSON.stringify(c.follow)});` : ''}
            R.quiet(1);
            for (const l of [null, ${JSON.stringify(c.look ?? {})}]) {
              R.side(l); g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); g.render(8);
              out.push(g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.93).slice(23));
            }
          }
          return out;`)) as string[];
        got.forEach((d, k) => ff[k % 2]!.stdin.write(Buffer.from(d, 'base64')));
      }
      for (const f of ff) f.stdin.end();
      await Promise.all(done);
      return c.clip;
    }
    if (c.quit) { setTimeout(() => process.exit(0), 50); return 1; }
    throw new Error('unknown command');
  }
  http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => (b += d));
    req.on('end', async () => {
      try { res.end(JSON.stringify((await handle(JSON.parse(b))) ?? null)); }
      catch (e) { res.statusCode = 500; res.end(String((e as Error).stack ?? e)); }
    });
  }).listen(port, '127.0.0.1', () => console.log('ready', port));
  await new Promise(() => {});
}
