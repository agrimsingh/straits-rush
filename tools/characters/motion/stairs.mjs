// Checks the stair gaits on the built steps of a real station: sole clearance against the treads and close-ups.
// node tools/characters/motion/stairs.mjs --url http://127.0.0.1:5173 --out out/stairs [--at bayfront] [--secs 6]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/stairs'), at = arg('at', 'bayfront'), secs = Number(arg('secs', '6'));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.goto(`${base}/?hud=0&seed=11&manual=1&weather=clear&mode=freeroam&walk=${at}&bob=0&time=13`);
  await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
  await p.evaluate(async (at) => {
    const g = window.__game, ex = g.ctx.services.get("explore");
    await g.ready; await g.settle();
    ex?.debug?.hints?.(false);
    await g.ctx.services.get("interiors")?.preload?.(at); const tr = window.__transit; await tr.load(at);
    const { pos, target } = await tr.view('stairs', 64, at);
    const dx = target.x - pos.x, dz = target.z - pos.z, l = Math.hypot(dx, dz) || 1;
    await ex?.walk?.({ pos: { x: pos.x - (dx / l) * 0.6, y: pos.y - 1.6, z: pos.z - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
    await g.setCamera([pos.x, pos.y, pos.z, target.x, target.y, target.z], true, 70);
    for (let i = 0; i < 90; i++) g.step(1 / 30);
    await g.settle();
    window.__home = { x: pos.x, y: pos.y, z: pos.z };
  }, at);

  const res = await p.evaluate(async (secs) => {
    const g = window.__game, c = window.__crowds, b = c.sim.buf, dbg = c.host.renderer.debug, home = window.__home;
    const { GAITS } = await import('/src/world/crowds/people/gait.ts');
    const onStairs = () => {
      const r = [];
      for (let i = 0; i < b.count; i++) if ((b.clip[i] === 3 || b.clip[i] === 4) && Math.abs(b.slope[i]) > 0.3 && b.blend[i] >= 1 && b.speed[i] > 0.2 && Math.hypot(b.x[i] - home.x, b.z[i] - home.z) < 30) r.push(i);
      return r;
    };
    for (let k = 0; k < 900 && onStairs().length < 2; k++) c.sim.update(1 / 30);
    const acc = { up: { gap: [], sink: [], slip: [], bob: [], L: [], slope: [], v: [], who: new Set() }, down: { gap: [], sink: [], slip: [], bob: [], L: [], slope: [], v: [], who: new Set() } };
    const last = new Map();
    const sim = c.sim;
    // Put a few extra walkers on the nearest flight so both directions are sampled.
    let best = null, bd = 1e9;
    for (const G of sim.groups) if (G && !G.parented) for (const e of G.edges) {
      const d = Math.hypot(e.x[0] - home.x, e.z[0] - home.z);
      if (e.kind === 1 && Math.abs(e.climb) > 2 && d < bd) { bd = d; best = e; }
    }
    if (best) {
      const pts = Array.from(best.x, (x, j) => ({ x, y: best.y[j], z: best.z[j] }));
      c.service.place({ id: 'motion:stairs', owner: 'motion', count: 6, indoor: true, fixedCount: true, seed: 5, paths: [pts, [...pts].reverse()].map((points) => ({ points, width: 1.8, kind: 'stairs', speed: 0.7, recycle: true })) });
      for (let k = 0; k < 30; k++) g.step(1 / 30);
    }
    for (let f = 0; f < secs * 30; f++) {
      g.step(1 / 30);
      for (const i of onStairs()) {
        const uid = b.uid[i], tr = dbg.trackOf(uid);
        if (!tr) continue;
        const up = b.clip[i] === 3, G = GAITS[up ? 'stairsUp' : 'stairsDown'], A = acc[up ? 'up' : 'down'], sl = b.slope[i];
        // Transit stairs (src/world/transit/kit/build.ts): about 0.16 m risers, each tread at the height of its upper end.
        const e = sim.edge[sim.out[i]];
        if (!e) continue;
        const lo = Math.min(...e.y), hi = Math.max(...e.y), n = Math.round((hi - lo) / 0.16), rise = (hi - lo) / n, run = rise / Math.abs(sl);
        let a = 0; while (a < e.n - 2 && Math.abs(e.y[a + 1] - e.y[a]) < 1e-3) a++;
        const tread = (q) => {
          const ramp = e.y[a] + (((q[0] - e.x[a]) * e.tx[a] + (q[2] - e.z[a]) * e.tz[a]) * (e.y[a + 1] - e.y[a])) / (e.s[a + 1] - e.s[a]);
          return { y: lo + Math.max(0, Math.min(n, Math.floor((ramp - lo) / rise) + 1)) * rise };
        };
        A.who.add(uid); A.L.push(tr.L / (2 * run)); A.slope.push(sl); A.v.push(b.speed[i]);
        for (let k = 0; k < 2; k++) {
          const bone = k ? 17 : 13, x = k ? 0.09 : -0.09, ph = (tr.phase + k * 0.5) % 1, st = ph / G.duty;
          const ball = dbg.probe(uid, bone, [x, 0, -0.13]), heel = dbg.probe(uid, bone, [x, 0, 0.055]);
          if (!ball) continue;
          const key = uid * 2 + k, q = last.get(key);
          if (st > G.flat0 + 0.03 && st < G.flat1) {
            A.gap.push(ball[1] - tread(ball).y);
            if (q && q.f === f - 1) { A.slip.push(Math.hypot(ball[0] - q.p[0], ball[2] - q.p[2])); A.bob.push(Math.abs(ball[1] - q.p[1])); }
            last.set(key, { f, p: ball });
          } else if (ph > G.duty) A.sink.push(Math.min(ball[1] - tread(ball).y, heel[1] - tread(heel).y));
        }
      }
    }
    const cm = (x) => +(x * 100).toFixed(1), mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
    const pct = (a, u) => { const s = [...a].sort((m, n) => m - n); return s[Math.floor(u * (s.length - 1))] ?? 0; };
    return Object.fromEntries(Object.entries(acc).map(([k, A]) => [k, { people: A.who.size, samples: A.gap.length, slope: +mean(A.slope).toFixed(2), speed: +mean(A.v).toFixed(2),
      cycleInTreadPairs: +mean(A.L).toFixed(2), soleGapCm: { mean: cm(mean(A.gap)), p10: cm(pct(A.gap, 0.1)), p90: cm(pct(A.gap, 0.9)) },
      stanceSlipMmPerFrame: +(mean(A.slip) * 1000).toFixed(2), stanceBobMmPerFrame: +(mean(A.bob) * 1000).toFixed(1), swingBelowTreadPct: Math.round((100 * A.sink.filter((x) => x < -0.02).length) / Math.max(1, A.sink.length)) }]));
  }, secs);
  console.log(JSON.stringify(res));
  writeFileSync(join(out, 'stairs.json'), JSON.stringify(res, null, 1));

  for (const [n, clip] of [['up', 3], ['down', 4]]) {
    const ok = await p.evaluate(async (clip) => {
      const g = window.__game, c = window.__crowds, b = c.sim.buf, home = window.__home;
      for (let k = 0; k < 1800; k++) {
        for (let i = 0; i < b.count; i++) {
          if (b.clip[i] !== clip || Math.abs(b.slope[i]) < 0.3 || b.blend[i] < 1 || b.speed[i] < 0.2) continue;
          const h = b.y[i] - (home.y - 1.6);
          if (h < 1.2 || h > 3.2 || Math.hypot(b.x[i] - home.x, b.z[i] - home.z) > 30) continue;
          // Look up the flight from below and to one side.
          const d = clip === 3 ? -1 : 1, fx = -Math.sin(b.heading[i]) * d, fz = -Math.cos(b.heading[i]) * d, back = 2.4;
          await g.setCamera([b.x[i] + fx * back + fz * 0.9, b.y[i] - back * 0.6 + 1.5, b.z[i] + fz * back - fx * 0.9, b.x[i], b.y[i] + 0.8, b.z[i]], false, 55);
          g.step(1 / 30); g.render(6);
          return true;
        }
        c.sim.update(1 / 30);
      }
      return false;
    }, clip);
    if (ok) await p.screenshot({ path: join(out, `stairs-${n}.jpg`), quality: 90 });
    console.log(n, ok);
  }
} finally { await browser.close(); }
