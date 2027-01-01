#!/usr/bin/env node
// Render landmark views inside the real game.
// node src/world/landmarks/_kit/preview/ingame.mjs --id <id> --views v.json --out dir [--time 19.4] [--track 6] [--quality medium] [--query a=b]
// --track N adds N chase-height views from marina-night looking toward the landmark.
// --chase N loads the course (--circuit) and adds N driver-view frames on the approach to the landmark.
// --shots 03,10 also captures those lookdev hero shots into <out>/shots/.
// --time forces one hour for all views; otherwise view.hour, the view's tod, then the track's hour decides.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, serveDev } from '../../../../../scripts/qa/lib/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
process.chdir(ROOT);
const args = {};
const av = process.argv.slice(2);
for (let i = 0; i < av.length; i += 2) args[av[i].replace(/^--/, '')] = av[i + 1];
const circuit = `src/tracks/${args.circuit || 'marina-night'}/track.json`;
const HOUR0 = JSON.parse(fs.readFileSync(circuit, 'utf8')).timeOfDay ?? 19.4;
const HOURS = { day: 15.5, dawn: 7.3, dusk: 18.9, night: 21 };
let cfg = {}; try { cfg = JSON.parse(fs.readFileSync('.cache/lm-preview.json', 'utf8')); } catch {}
const out = path.resolve(args.out || 'out/ingame');
fs.mkdirSync(out, { recursive: true });

function readIndex(p) {
  for (let i = 0; i < 3; i++) {
    try { return fs.readFileSync(p, 'utf8'); } catch { spawnSync('sleep', ['1']); }
  }
  console.warn('unreadable ref index', p); return '';
}
const refs = new Map();
const refDir = args.refs || cfg.refs;
if (args.views && refDir) for (const f of fs.readdirSync(path.join(refDir, 'index'))) if (f.endsWith('.jsonl'))
  for (const l of readIndex(path.join(refDir, 'index', f)).split('\n')) { let r; try { r = JSON.parse(l); } catch { continue; } refs.set(r.id, { ...r, abs: path.join(refDir, r.file) }); }
let views = (args.views ? JSON.parse(fs.readFileSync(args.views, 'utf8')) : []).filter((v) => !['mask', 'debug', 'none'].includes(v.mode)).map((v) => {
  const r = v.refId && refs.get(v.refId);
  if (!r) return v;
  return { tod: r.timeOfDay || (r.kind === 'night' ? 'night' : 'day'), ...v, ref: r.abs,
    camera: { position: [r.x, r.eyeHeightM ?? 6, r.z], bearingDeg: r.bearingDeg, pitchDeg: r.pitchDeg ?? 0, fovDeg: r.fovDeg, width: r.width, height: r.height, ...(v.camera || {}) } };
});

spawnSync(process.execPath, ['scripts/sync-assets.mjs'], { stdio: 'inherit' });
if (args.assets) fs.cpSync(args.assets, 'public/__cursor/assets/landmarks', { recursive: true });
if (args.shots) {
  const set = JSON.parse(fs.readFileSync('tools/lookdev/shots.json', 'utf8'));
  const want = args.shots.split(',');
  set.shots = set.shots.filter((s) => args.shots === 'all' || want.some((w) => s.id.startsWith(w)));
  const file = path.join(out, 'shots.json');
  fs.writeFileSync(file, JSON.stringify(set));
  const extra = [...(args.time ? ['--time', args.time] : []), ...(args.quality ? ['--quality', args.quality] : []), ...(args.query ? ['--query', args.query] : [])];
  const r = spawnSync(process.execPath, ['tools/eval/lib/node.mjs', 'tools/lookdev/run.ts', '--shots', file, '--out', path.join(out, 'shots'), ...extra], { stdio: 'inherit' });
  if (r.status) process.exit(r.status);
  if (!args.views && !args.track && !args.chase) process.exit(0);
}
const server = await serveDev(ROOT);
const browser = await launchBrowser(ROOT);
let code = 0;
const id = (args.id || '').split(',')[0];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (/landmark bake for .* (failed|is stale)/.test(m.text())) console.warn('WARNING', m.text()); if (m.type() === 'error' && !/404|favicon/.test(m.text())) errs.push(m.text()); });
  const c0 = views[0]?.camera.position;
  if (args.chase && !/(^|&)track=/.test(args.query || '')) args.query = `track=${args.circuit || 'marina-night'}&mode=race&karts=1` + (args.query ? '&' + args.query : '');
  // During a race only a `view` start keeps streaming focused on the camera.
  const start = id ? `view=${id}` : /(^|&)track=/.test(args.query || '') ? 'view=merlion' : `mode=spectate&cam=${c0.join(',')},${c0[0] + 1},${c0[1]},${c0[2]}`;
  await page.goto(`${server.url}/?${start}&manual=1&hud=0&quality=${args.quality || 'medium'}&time=${args.time || HOUR0}${args.query ? '&' + args.query : ''}`, { timeout: 120000 });
  await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
  await Promise.race([page.evaluate(() => window.__game.ready), new Promise((_, j) => setTimeout(j, 150000, new Error('ready timeout')))]);
  if (args.track && id) {
    const t = JSON.parse(fs.readFileSync(circuit, 'utf8'));
    const b = await page.evaluate((id) => window.__game.ctx.world.services.get('landmarks').get(id).bounds, id);
    // Spread the views evenly along the route.
    const raw = t.main.points ?? t.main, seg = raw.map((p, i) => { const q = raw[(i + 1) % raw.length]; return Math.hypot(q.x - p.x, q.z - p.z); });
    const total = seg.reduce((m, l) => m + l, 0), n = Number(args.track), pts = [];
    for (let k = 0, i = 0, acc = 0; k < n; k++) {
      const s = (k / n) * total;
      while (i < raw.length - 1 && acc + seg[i] <= s) acc += seg[i++];
      const p = raw[i], q = raw[(i + 1) % raw.length], f = seg[i] ? (s - acc) / seg[i] : 0;
      pts.push({ s, x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f, y: p.y !== undefined && q.y !== undefined ? p.y + (q.y - p.y) * f : null });
    }
    const ys = await page.evaluate((pts) => pts.map((p) => p.y ?? window.__game.ctx.world.groundHeight(p.x, p.z)), pts);
    pts.forEach(({ s, x, z }, i) => {
      const y = ys[i] + 2.5;
      const dx = b.center[0] - x, dz = b.center[2] - z, dy = b.center[1] - y, d = Math.hypot(dx, dz);
      const fov = Math.min(75, Math.max(30, (Math.atan2(b.radius * 1.3, d) * 360) / Math.PI));
      views.push({ name: `track-${String(Math.round(s)).padStart(4, '0')}`, camera: { position: [x, y, z], bearingDeg: (Math.atan2(dx, -dz) * 180) / Math.PI, pitchDeg: (Math.atan2(dy, d) * 180) / Math.PI, fovDeg: fov, width: 1280, height: 720 } });
    });
  }
  if (args.chase && id) {
    const b = await page.evaluate((id) => window.__game.ctx.world.services.get('landmarks').get(id).bounds, id);
    const S = await page.evaluate(() => window.__game.sim?.services.track?.data.paths[0].samples.map((m) => [m.s, m.pos.x, m.pos.y, m.pos.z]));
    if (!S) throw new Error('--chase: the course did not load');
    const closed = JSON.parse(fs.readFileSync(circuit, 'utf8')).closed !== false, L = S.length, step = S[1][0] - S[0][0];
    const at = (i) => S[closed ? ((i % L) + L) % L : Math.max(0, Math.min(L - 1, i))];
    const dist = (p) => Math.hypot(b.center[0] - p[1], b.center[2] - p[3]);
    const near = S.reduce((k, p, i) => (dist(p) < dist(S[k]) ? i : k), 0);
    const n = Number(args.chase), reach = Math.max(120, Math.min(400, b.radius * 1.5 + dist(S[near]) * 0.5));
    for (let k = 0; k < n; k++) {
      const i = near - Math.round((reach * (1 - k / n)) / step), p = at(i), q = at(i + Math.round(20 / step));
      const head = Math.atan2(q[1] - p[1], -(q[3] - p[3])), to = Math.atan2(b.center[0] - p[1], -(b.center[2] - p[3]));
      const off = Math.atan2(Math.sin(to - head), Math.cos(to - head));
      // Lean a little toward the landmark while keeping the road in frame.
      const yaw = head + Math.max(-0.3, Math.min(0.3, off * 0.5));
      views.push({ name: `chase-${String(Math.round(p[0])).padStart(4, '0')}`, camera: { position: [p[1], p[2] + 2.6, p[3]], bearingDeg: (yaw * 180) / Math.PI, pitchDeg: 6, fovDeg: 85, width: 1280, height: 720 } });
    }
  }
  const done = [];
  const order = views.map((v) => ({ ...v, hour: Number(args.time ?? v.hour ?? HOURS[v.tod] ?? HOUR0) })).sort((a, b) => a.hour - b.hour);
  let lost = null;
  for (const v of order) {
    const W = v.camera.width || 1280, H = v.camera.height || 720, k = Math.min(1, 1600 / Math.max(W, H));
    const w = Math.round(W * k), h = Math.round(H * k);
    await page.setViewportSize({ width: w, height: h });
    const url = await page.evaluate(async ({ v, w, h, ids }) => {
      const g = window.__game, c = v.camera;
      g.setHud(false);
      if (g.ctx.env.timeOfDay !== v.hour) await g.setEnv({ timeOfDay: v.hour, timeScale: 0 });
      const lm = g.services.get('landmarks');
      for (const id of ids) { const i = lm?.instances.get(id); if (i) i.forced = v.lod ?? (new URLSearchParams(location.search).has('lmlod') ? Number(new URLSearchParams(location.search).get('lmlod')) : null); }
      const fov = (2 * Math.atan((Math.tan((c.fovDeg * Math.PI) / 360) * h) / w) * 180) / Math.PI;
      await g.setCamera({ position: c.position, bearingDeg: c.bearingDeg, pitchDeg: c.pitchDeg ?? 0, fov });
      for (let i = 0; i < 20; i++) g.step(1 / 60);
      await new Promise((r) => setTimeout(r, 300));
      for (let i = 0; i < 10; i++) g.step(1 / 60);
      const shot = g.screenshot('image/jpeg');
      return g.ctx.renderer?.getContext().isContextLost() ? null : shot;
    }, { v, w, h, ids: (args.id || '').split(',') });
    if (!url) { lost = order.slice(order.indexOf(v)); break; }
    fs.writeFileSync(path.join(out, v.name + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));
    done.push(v);
    console.log('wrote', v.name, v.hour);
  }
  const prior = args.resume ? JSON.parse(fs.readFileSync(path.join(out, 'views.out.json'), 'utf8')) : [];
  fs.writeFileSync(path.join(out, 'views.out.json'), JSON.stringify([...prior, ...done], null, 1));
  if (lost) {
    // Resume the remaining views in a fresh session.
    const n = Number(args.resume || 0) + 1;
    if (n > 3) throw new Error(`WebGL context lost again at ${lost[0].name}`);
    console.warn(`WebGL context lost at ${lost[0].name}; resuming in a new session`);
    const file = path.join(out, 'resume.json');
    fs.writeFileSync(file, JSON.stringify(lost));
    const next = { ...args, views: file, out, resume: String(n) };
    delete next.track; delete next.chase; delete next.shots;
    await browser.close(); server.close();
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...Object.entries(next).flatMap(([k, v]) => ['--' + k, v])], { stdio: 'inherit', env: { ...process.env, ASSET_SRC: '' } });
    fs.rmSync(file, { force: true });
    process.exit(r.status ?? 1);
  }
  const st = await page.evaluate(() => ({ stats: window.__game.services.get('landmarks')?.stats(), errors: window.__game.getState().errors }));
  fs.writeFileSync(path.join(out, 'stats.json'), JSON.stringify(st, null, 1));
  const all = [...errs, ...st.errors.map((e) => JSON.stringify(e))];
  if (all.length) { console.error([...new Set(all)].join('\n').slice(0, 4000)); if (all.some((e) => e.includes('landmark') || (id && e.includes(id)) || e.includes('Shader'))) code = 1; }
} catch (e) { console.error(e); code = 1; }
finally { await browser.close(); server.close(); }
process.exit(code);
