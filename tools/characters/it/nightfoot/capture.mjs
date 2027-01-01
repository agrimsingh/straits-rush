// Night captures without (`main`) and with (`base`) measured footing, from the same frame.
//   node tools/characters/it/nightfoot/capture.mjs --out DIR [--views file] [--only a,b] [--clip view --secs 5] [--cost 1] [--url URL] [--attach URL]
// Views as in ../nightwalk/views.json: x, z, y or eye, bearing, pitch, hfov, seed?, wait?.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arg, open } from './page.mjs';

const out = arg('out', 'out/nightfoot'), sides = ['main', 'base'];
const V = JSON.parse(readFileSync(arg('views', new URL('./views.json', import.meta.url).pathname), 'utf8'));
const views = arg('only') ? arg('only').split(',').map((k) => V.find((v) => v.id === k)) : V;
for (const s of sides) mkdirSync(`${out}/${s}`, { recursive: true });
const { browser, p } = await open(1280, 720);
const save = (f, d) => writeFileSync(f, Buffer.from(d, 'base64'));

const arrive = async (v) => {
  const g = window.__game, c = window.__crowds, N = window.N, R = Math.PI / 180;
  let y = v.y;
  if (v.eye !== undefined) { await c.host.stream.ensure(v.x, v.z, 60); y = c.sim.city.floor(v.x, v.z) + v.eye; }
  const b = v.bearing * R, q = (v.pitch ?? 0) * R, fov = (2 * Math.atan(Math.tan((v.hfov * R) / 2) / (16 / 9))) / R;
  N.both(true);
  await N.arrive([v.x, y, v.z, v.x + Math.sin(b) * Math.cos(q) * 50, y + Math.sin(q) * 50, v.z - Math.cos(b) * Math.cos(q) * 50], fov, v.seed ?? 11);
  N.quiet((v.wait ?? 0) * 30);
  g.render(2);
};

let code = 0;
try {
  const M = {};
  for (const v of views) {
    await p.evaluate(arrive, v);
    M[v.id] = {};
    for (const s of sides) {
      save(`${out}/${s}/${v.id}.jpg`, await p.evaluate((s) => { window.N.show(s); return window.N.shot(); }, s));
      M[v.id][s] = await p.evaluate(([s, cost]) => {
        const N = window.N, H = window.__crowds.host, r = N.stats(s), med = (a) => +a.sort((x, y) => x - y)[1].toFixed(3);
        if (cost) { r.gpuMs = med([0, 1, 2].map(() => H.renderer.debug.gpuMs())); r.cpuMs = med([0, 1, 2].map(() => N.cpu(s))); }
        return r;
      }, [s, !!arg('cost')]);
    }
    console.log(v.id, JSON.stringify(M[v.id]));
    writeFileSync(`${out}/metrics.json`, JSON.stringify(M, null, 1));
    if (v.id !== arg('clip')) continue;
    mkdirSync(`${out}/motion`, { recursive: true });
    const ff = sides.map((s) => { const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '22', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/motion/${s}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }); return [f, new Promise((r) => f.on('close', r))]; });
    for (let i = 0; i < +arg('secs', '5') * 30; i += 5) {
      const rows = await p.evaluate((sides) => Array.from({ length: 5 }, () => { window.N.quiet(1); return sides.map((s) => { window.N.use(s); window.__game.render(2); return window.N.shot(); }); }), sides);
      for (const r of rows) r.forEach((d, k) => ff[k][0].stdin.write(Buffer.from(d, 'base64')));
    }
    for (const [f, done] of ff) { f.stdin.end(); await done; }
  }
  writeFileSync(`${out}/shots.json`, JSON.stringify({ shots: views.map((v) => ({ id: v.id, title: v.title, track: v.track ?? 'marina-night', time: 21 })) }));
} catch (e) { console.error(e); code = 1; } finally { await browser.close(); process.exit(code); }
