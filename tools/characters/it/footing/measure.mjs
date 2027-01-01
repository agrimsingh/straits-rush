// Records where the crowd's people are drawn at every place pedfit covers, by an earlier layer and by this one.
//   node tools/characters/it/footing/measure.mjs --probe DIR --out DIR [--base /src/.../layer.ts] [--url URL] [--attach URL]
//        [--only a,b] [--cams 4] [--secs 8]
// Writes DIR/<area>.bin: float32 rows of [t, uid, clip, x, y, z of the crowd, x, y, z before, x, y, z after, cam].
// score.py counts the faults in them.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { AREAS } from '../pedfit3/areas.mjs';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/measure'), attach = arg('attach'), base = arg('base');
mkdirSync(out, { recursive: true });
const areas = AREAS.filter((a) => !arg('only') || arg('only').split(',').includes(a.id));
const browser = attach ? await chromium.connectOverCDP(attach) : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
const key = `${url}|${base}|measure`;
let p = null;
if (attach) for (const q of browser.contexts()[0].pages()) { if (await q.evaluate(() => window.__key).catch(() => null) === key) p = q; else await q.close(); }
if (!p) {
  p = await (attach ? browser.contexts()[0] : browser).newPage();
  await p.setViewportSize({ width: 640, height: 360 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=promenade&pedfitSwap=1&time=14&weather=clear&quality=medium`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer && window.__crowds.sim.city && window.__pedfit, null, { timeout: 240000 });
  await p.evaluate(async ([key, base]) => {
    const g = window.__game, c = window.__crowds, H = c.host, sv = g.ctx.services;
    await g.ready; await g.settle();
    g.ctx.game.setTraversal(null);
    const F = window.__pedfit, W = window.__pedfitSwap;
    const old = base ? await (await import(base)).createPedfit(W.host, async () => null) : null, O = old && window.__pedfit;
    window.__pedfit = F;
    // Notes where each figure ends up.
    const tap = (L, api) => {
      const seen = new Map();
      return { seen, api, layer: {
        get maxLod() { return L.maxLod; }, get ownShadow() { return L.ownShadow; },
        assign: (l) => L.assign?.(l) ?? null, begin: (f) => { seen.clear(); L.begin(f); }, adjust: (f) => L.adjust?.(f),
        dress: (u, l, d, f) => L.dress?.(u, l, d, f) ?? null,
        offer: (f) => {
          const I = f.inst, a = f.at, r = [I[a], I[a + 1], I[a + 2], f.slot, f.seated ? 1 : 0];
          const n = L.offer(f); seen.set(f.uid, r); return n;
        },
        end: () => { const n = L.end(); for (const e of api.list()) { const r = seen.get(e.uid); if (r) { r[0] = e.x; r[1] = e.y; r[2] = e.z; } } return n; },
        setQuality: (s) => L.setQuality(s), dispose: () => L.dispose(),
      } };
    };
    const now = tap(W.own, F), was = old ? tap(old, O) : null;
    const quiet = (n) => {
      const pipe = sv.get('pipeline');
      if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
      try { for (let i = 0; i < n; i++) g.step(1 / 15); } finally { if (pipe) sv.provide('pipeline', pipe); }
    };
    W.use(now.layer); quiet(2); g.render(4); quiet(2);
    if (was) { W.use(was.layer); quiet(2); g.render(4); quiet(2); W.use(now.layer); }
    const riders = (await import('/src/characters/it/commuters/parts.ts')).parts;
    window.M = { now, was, quiet, W, riders };
    window.__key = key;
  }, [key, base]);
}

/** Camera spots spread over where most people go. */
function spots(J, n) {
  const [x0, z0, x1, z1] = J.box, C = 10, grid = new Map();
  const add = (x, y, z, w) => {
    if (x < x0 + 5 || x > x1 - 5 || z < z0 + 5 || z > z1 - 5) return;
    const k = Math.floor(x / C) + ',' + Math.floor(z / C), e = grid.get(k) ?? grid.set(k, { w: 0, x, y, z, best: 0 }).get(k);
    e.w += w; if (w > e.best) Object.assign(e, { x, y, z, best: w });
  };
  for (const e of J.paths) if (!e.cross && !e.kind) for (const q of e.pts) add(q[0], q[1], q[2], e.density * 2);
  for (const s of J.slots) add(s[0], s[1], s[2], 0.3);
  const all = [...grid.values()], pick = [];
  for (const e of all) e.sum = all.reduce((s, o) => s + (Math.hypot(o.x - e.x, o.z - e.z) < 35 ? o.w : 0), 0);
  all.sort((a, b) => b.sum - a.sum);
  for (const e of all) { if (pick.length < n && pick.every((o) => Math.hypot(o.x - e.x, o.z - e.z) > 50)) pick.push(e); }
  return pick.map((e) => [e.x, e.y, e.z]);
}

async function record({ cams, secs }) {
  const g = window.__game, c = window.__crowds, H = c.host, B = c.sim.buf, { now, was, quiet, W, riders } = window.M, rows = [];
  for (let k = 0; k < cams.length; k++) {
    const [x, y, z] = cams[k], a = k * 1.7, cam = [x, y + 1.7, z, x + Math.cos(a) * 10, y + 1.2, z + Math.sin(a) * 10];
    await H.stream.ensure(x, z, 150);
    await g.setCamera(cam, true, 110); quiet(2); await g.settle();
    await H.warmAt(x, z); quiet(2);
    c.sim.rng = new c.sim.rng.constructor(11 * 7919 + k); H.syncEye(); c.rewarm();
    now.api.reset(); quiet(4);
    if (was) { W.use(was.layer); was.api.reset(); for (let i = 0; i < 4; i++) H.draw(H.frame.time, 0); W.use(now.layer); }
    for (let s = 0; s < secs * 15; s++) {
      quiet(1);
      if (was) { W.use(was.layer); H.draw(H.frame.time, 1 / 15); W.use(now.layer); }
      if (s % 3) continue;
      for (const [uid, r] of now.seen) {
        const i = r[3];
        // Commuters stand where their own layer put them.
        if (B.uid[i] !== uid || B.zone[i] || r[4] || B.fade[i] < 0.5 || riders.get(g.ctx)?.by.has(uid)) continue;
        const o = was ? was.seen.get(uid) : [B.x[i], B.y[i], B.z[i]];
        if (!o) continue;
        rows.push(s / 15, uid, B.clip[i], B.x[i], B.y[i], B.z[i], o[0], o[1], o[2], r[0], r[1], r[2], k);
      }
    }
  }
  const f = Float32Array.from(rows), u8 = new Uint8Array(f.buffer);
  let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
  return btoa(s);
}

for (const a of areas) {
  const J = JSON.parse(readFileSync(`${arg('probe')}/${a.id}.json`, 'utf8')), cams = spots(J, +arg('cams', '4'));
  const b = Buffer.from(await p.evaluate(record, { cams, secs: +arg('secs', '8') }), 'base64');
  writeFileSync(`${out}/${a.id}.bin`, b);
  console.log(a.id, cams.length, 'cameras', b.length / 52, 'samples');
}
await browser.close(); process.exit(0);
