// Checks glide pitch and ramp tricks with real touches.
// usage: node tools/phone/touch/air.mjs <dist> [outDir] [track]
import fs from 'node:fs';
import { offsetFor, open, road, serve, sleep } from './rig.mjs';

const [dist = 'dist', out = 'out/touch', track = 'skyline-glide'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const srv = await serve(dist), R = await open();
const { page, touch: T, rect, state, until } = R;
let bad = 0;
const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${info}`); };
try {
  await page.goto(`${srv.url}?track=${track}&karts=1&countdown=0&loadGuard=1&touchHints=1`);
  await page.waitForFunction(() => window.__game?.isReady && window.__game.app.session, null, { timeout: 90000 });
  await R.watch(); await until((s) => s.visible);
  const spots = await page.evaluate(() => {
    const t = window.__game.app.session.track, o = { glide: [], air: [], ramp: [] }; let prev = '';
    for (let s = 0; s < t.length; s += 4) {
      const m = t.sampleAt(s); let kind = m.traversal || 'road';
      if (kind === 'road' || kind === 'water') { for (const l of [0, -0.5, 0.5]) { const p = t.pointAt(s, l * m.halfWidth); const g = t.groundAt({ x: p.x, y: p.y + 1, z: p.z }, 3); if (t.rampAt?.(p, m) || g?.ramp) { kind = 'ramp'; o.ramp.push({ s, l: l * m.halfWidth }); break; } } }
      if (kind !== prev && o[kind] && kind !== 'ramp') o[kind].push({ s, l: 0 });
      prev = kind;
    }
    o.ramp = o.ramp.filter((r, i, a) => !i || r.s - a[i - 1].s > 30);
    return { ...o, keys: Object.keys(t.def), ramps: (t.def.ramps || []).length };
  });
  console.log(JSON.stringify(spots));
  const st = await rect('steer'), dr = await rect('drift'), x0 = st.x + 110, y0 = st.y + st.h - 80;
  const go = (s) => page.evaluate((s) => window.__game.teleport(s, undefined, false), Math.max(0, s));
  const follow = async (ms, stop, dy = 0, bias = 1) => { const end = Date.now() + ms; let q; while (Date.now() < end) { q = await road(page); await T.move(1, x0 + offsetFor(q.steer * bias), y0 + dy); if (stop?.(q)) break; await sleep(25); } return q; };

  const g = spots.glide[0];
  if (g) {
    await go(g.s - 160); await sleep(200);
    await T.down(1, x0, y0);
    await follow(15000, (q) => q.mode === 'glide');
    let s = await state(); ok('reached glide', s.mode === 'glide', s.mode);
    if (s.mode === 'glide') {
      await follow(500);
      const vy = () => page.evaluate(() => { const r = window.__game.app.session, k = r.sim.karts[r.focus]; return { vy: k.vel.y, p: k.ext.handling.ext.tvGlidePitch || 0 }; });
      await follow(700, null, -60, 0.5); s = await state(); const a = await vy();
      await R.shot(`${out}/glide.jpg`);
      ok('drag up dives', s.input.pitch > 0.9 && a.p > 0.5, JSON.stringify(a));
      await follow(800, null, 60, 0.5); s = await state(); const b = await vy();
      ok('drag down climbs', s.input.pitch < -0.9 && b.p < -0.5 && b.vy > a.vy, JSON.stringify(b));
    }
    await T.up(1);
  }
  let tricked = false;
  for (const r of [...spots.ramp, ...spots.air].slice(0, 4)) {
    await page.evaluate(() => { const r = window.__game.app.session; r.sim.karts[r.focus].assist = false; window.__ev.length = 0; });
    await go(r.s - 120); await sleep(200);
    await T.down(1, x0, y0);
    let q;
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      q = await road(page);
      const mode = await page.evaluate(() => document.querySelector('[data-touch=drift]').dataset.mode);
      await T.move(1, x0 + offsetFor(q.steer), y0);
      if (mode === 'trick') break;
      await sleep(16);
    }
    await T.tap(dr.cx, dr.cy);
    const s = await until((s) => s.trick, 1500, 'trick').catch(() => state());
    if (s.trick) { await R.shot(`${out}/trick.jpg`); tricked = true; }
    await T.up(1);
    if (tricked) break;
  }
  ok('tap off a ramp does a trick', tricked, (await state()).events.join(','));
} catch (e) { ok('run', false, String(e)); }
ok('no page errors', !R.errors.length, R.errors.slice(0, 3).join(' | '));
await R.close(); srv.close(); process.exit(bad ? 1 : 0);
