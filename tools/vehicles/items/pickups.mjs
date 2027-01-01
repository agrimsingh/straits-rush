// Chase-camera captures of the pickups a track really places.
//   node tools/vehicles/items/pickups.mjs --url=http://127.0.0.1:5400 --track=chinatown-sprint --query='quality=ultra&time=15' \
//     --shots='tingkat:0:9,guli:0:8,tingkat:1:30' --out=out/chase-
// A shot is kind:index:metres[:name[:close]]. `index` counts rows of that kind along the track; the kart stops `metres` short of the row.
// With `close` (azimuth in degrees, 0 = from behind) a fixed camera frames the row's first pickup instead.
// `close` may also be `hit<frames>`: the kart drives into that pickup and is captured that many frames after contact.
// With `--clip=out.mp4` each shot `kind:index:metres:name:clip<seconds>` records the kart waiting half a second, then driving through the row.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/pickups-')) + (arg('out', '').endsWith('/') ? '/' : '');
const track = arg('track', 'chinatown-sprint'), shots = arg('shots', 'tingkat:0:9,guli:0:8').split(',');
const [W, H] = arg('size', '1280x720').split('x').map(Number);
mkdirSync(dirname(out + 'x'), { recursive: true });
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let code = 0;
const clip = arg('clip'), tmp = clip ? mkdtempSync(join(tmpdir(), 'pickups-')) : '';
let frames = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2500)); code = 1; } });
  await page.goto(`${arg('url', 'http://127.0.0.1:5400')}/?manual=1&hud=0&mode=race&track=${track}&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 180000 });
  const rows = await page.evaluate(async (track) => {
    const g = window.__game;
    await g.start({ track, mode: 'race', seed: 3, skipCountdown: true, items: true, racers: [{ racerId: 'nadia', kartId: 'quayside', kind: 'player' }] });
    g.step(1 / 30);
    const tr = g.sim.track, iv = g.services.get('itemViews'), list = iv.allPickups ?? iv.pickups;
    const all = list.map((p) => { const m = tr.project(p.pos); return { kind: p.kind, s: m.s, l: m.lateral, dbl: p.double, off: Math.abs(tr.pointAt(m.s, m.lateral).y - p.groundY) }; })
      .filter((p) => Math.abs(p.l) < 9 && p.off < 1 && p.s > 60).sort((a, b) => a.s - b.s);
    const rows = { tingkat: [], guli: [] };
    for (const p of all) {
      const r = rows[p.kind], last = r[r.length - 1];
      if (last && p.s - last.end < 12) { last.end = p.s; last.ls.push(p.l); last.dbl ||= p.dbl; } else r.push({ s: p.s, end: p.s, l: p.l, ls: [p.l], dbl: p.dbl });
      if (p.dbl) { const q = r[r.length - 1]; q.ds ??= p.s; q.dl ??= p.l; }
    }
    window.ROWS = rows;
    return Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.map((x) => `${Math.round(x.s)}x${x.ls.length}${x.dbl ? 'd' : ''}`).join(' ')]));
  }, track);
  console.log(track, JSON.stringify(rows));
  for (const shot of shots) {
    const [kind, idx, dist, name, close] = shot.split(':');
    const r = await page.evaluate(async ([kind, idx, dist, close]) => {
      const g = window.__game, tr = g.sim.track, row = window.ROWS[kind][idx];
      if (!row) return null;
      const s = row.s - dist;
      // Sit between two boxes, or beside the line of marbles, so the kart hides neither.
      const ls = [...row.ls].sort((a, b) => a - b);
      const hit = typeof close !== 'string' ? -1 : close.startsWith('clip') ? -2 : Number(close.slice(3));
      const lane = hit !== -1 ? row.l : kind === 'guli' ? row.l + (row.l > 0 ? -2.2 : 2.2) : ls.length > 1 ? (ls[(ls.length >> 1) - 1] + ls[ls.length >> 1]) / 2 : row.l + 2;
      g.setCamera(null);
      const p = tr.pointAt(s, lane);
      await g.teleport({ x: p.x, y: p.y, z: p.z, heading: tr.sampleAt(s).heading }, 0, false);
      g.setInput({ throttle: 0, brake: 0, steer: 0 }, 0);
      if (close !== null && hit === -1) {
        const cs = row.ds ?? row.s, cl = row.dl ?? row.l, c = tr.pointAt(cs, cl), D = kind === 'guli' ? 2.6 : 4.2, a = (close * Math.PI) / 180;
        const e = tr.pointAt(cs - Math.cos(a) * D, cl + Math.sin(a) * D);
        g.setCamera({ pos: { x: e.x, y: c.y + D * 0.42, z: e.z }, target: { x: c.x, y: c.y + D * 0.17, z: c.z }, fov: 40 }, false);
      }
      for (let i = 0; i < 10; i++) g.step(1 / 30);
      await g.settle();
      for (let i = 0; i < 40; i++) g.step(1 / 30);
            if (hit >= 0) {
        const iv = g.services.get('itemViews'), list = iv.allPickups ?? iv.pickups, c = tr.pointAt(row.s, row.l);
        const q = list.find((o) => Math.hypot(o.pos.x - c.x, o.pos.z - c.z) < 0.5);
        g.setInput({ throttle: 0.6, brake: 0, steer: 0 }, 0);
        for (let i = 0; i < 150 && q.active; i++) g.step(1 / 30);
        for (let i = 0; i < hit; i++) g.step(1 / 30);
      }
      return { img: g.screenshot("image/jpeg"), s: Math.round(s), at: Math.round(g.sim.karts[0].s), lane: +lane.toFixed(1), stats: g.services.get('itemViews').stats(), errors: g.getState().errors };
    }, [kind, Number(idx), Number(dist), close === undefined ? null : /^(hit|clip)/.test(close) ? close : Number(close)]);
    if (!r) { console.error('no row for', shot); code = 1; continue; }
    if (close?.startsWith('clip')) {
      for (let i = 0; i < Number(close.slice(4)) * 30; i++) {
        // Hold still for a moment, then pull away.
        const img = await page.evaluate(([go, lane]) => {
          const g = window.__game, k = g.sim.karts[0];
          if (go) {
            const p = g.sim.track.pointAt(k.s + 12, lane), a = Math.atan2(-(p.x - k.pos.x), -(p.z - k.pos.z)) - k.heading;
            g.setInput({ throttle: 0.7, brake: 0, steer: Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a)) * 2.5)) }, 0);
          }
          g.step(1 / 30); return g.screenshot('image/jpeg');
        }, [i >= 15, r.lane]);
        writeFileSync(join(tmp, `v${String(frames++).padStart(4, '0')}.jpg`), Buffer.from(img.split(',')[1], 'base64'));
      }
    } else writeFileSync(`${out}${name ?? `${kind}-${idx}-${dist}`}.jpg`, Buffer.from(r.img.split(',')[1], 'base64'));
    delete r.img; console.log(shot, JSON.stringify(r));
    if (r.errors.length) code = 1;
  }
} finally { await browser.close(); }
if (clip) {
  if (spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(tmp, 'v%04d.jpg'), '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', resolve(clip)], { stdio: 'inherit' }).status) code = 1;
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
