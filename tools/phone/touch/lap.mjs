// Drives each track for a while with a thumb on the stick and reports trouble.
// usage: node tools/phone/touch/lap.mjs <dist> [seconds] [track,...]
import { offsetFor, open, road, serve, sleep } from './rig.mjs';

const [dist = 'dist', secs = '40', list = 'marina-night,river-run,skyline-glide,supertree-loop,chinatown-sprint'] = process.argv.slice(2);
const srv = await serve(dist), R = await open({ scale: 1 });
const { page, touch: T, rect, state, until } = R;
for (const track of list.split(',')) {
  await page.goto(`${srv.url}?track=${track}&countdown=0&loadGuard=1&touchHints=0`);
  await page.waitForFunction(() => window.__game?.isReady && window.__game.app.session, null, { timeout: 90000 });
  await R.watch(); await until((s) => s.visible);
  await page.evaluate(() => { const r = window.__game.app.session; window.__rec = []; r.on((e) => { if (e.kart === r.focus && /respawn|stuck|fall/.test(e.type)) window.__rec.push(`${e.type}@${Math.round(r.sim.karts[r.focus].s)}`); }); });
  const st = await rect('steer'), dr = await rect('drift'), it = await rect('item');
  const x0 = st.x + 120, y0 = st.y + st.h - 62;
  await T.down(1, x0, y0);
  const t0 = Date.now(); let drifting = 0, cool = 0, offered = 0, last = 0, offers = [];
  while (Date.now() - t0 < +secs * 1000) {
    const t = (Date.now() - t0) / 1000, q = await road(page);
    if (!drifting && t > cool && Math.abs(q.bend) > 0.8 && q.speed > 18 && q.mode === 'ground') {
      await T.move(1, x0 - Math.sign(q.bend) * 50, y0); await T.down(2, dr.cx, dr.cy); drifting = t; await sleep(200); continue;
    }
    if (drifting && ((t - drifting > 0.6 && !q.drift) || (q.level >= 1 && Math.abs(q.bend) < 0.35) || t - drifting > 3.5)) { await T.up(2); drifting = 0; cool = t + 1; }
    await T.move(1, x0 + offsetFor(q.steer), y0);
    if (t - last > 1) {
      last = t;
      const s = await state();
      if (!s.visible) break;
      if (s.item) await T.tap(it.cx, it.cy);
      const rc = await rect('recover');
      if (rc && !offered) offers.push(Math.round(q.s));
      offered = rc ? 1 : 0;
    }
    await sleep(25);
  }
  await T.cancel();
  const s = await state();
  const n = (k) => s.events.filter((e) => e.startsWith(k)).length;
  console.log(track, JSON.stringify({ s: Math.round(s.s), place: await page.evaluate(() => { const r = window.__game.app.session; return r.sim.karts[r.focus].progress.place; }), drifts: n('driftStart'), boosts: n('boost'), tricks: n('trick'), items: n('itemUse'), walls: n('wallHit'), offers, rec: await page.evaluate(() => window.__rec) }));
}
console.log('errors', R.errors);
await R.close(); srv.close();
