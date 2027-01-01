// Records a short drive with visible touch points.
// usage: node tools/phone/touch/record.mjs <dist> <out.mp4> [track] [seconds]
import { DOTS, encode, findBend, offsetFor, open, road, serve, sleep } from './rig.mjs';

const [dist = 'dist', out = 'touch.mp4', track = 'river-run', secs = '16'] = process.argv.slice(2);
const srv = await serve(dist), R = await open({ scale: 1.5 });
const { page, cdp, touch: T, rect, state, until } = R;
await page.addInitScript(DOTS);
await page.goto(`${srv.url}?track=${track}&karts=6&countdown=0&loadGuard=1&touchHints=0`);
await page.waitForFunction(() => window.__game?.isReady && window.__game.app.session, null, { timeout: 90000 });
await R.watch(); await until((s) => s.visible);
const bend = (await findBend(page, 150, 0.8)) ?? { s: 200, dir: 1 };
await page.evaluate((s) => window.__game.teleport(s, undefined, false), Math.max(0, bend.s - 150));
const st = await rect('steer'), dr = await rect('drift'), it = await rect('item'), br = await rect('brake');
const x0 = st.x + 120, y0 = st.y + st.h - 62;
await T.down(1, x0, y0);
let off = 0;
const steer = async (v) => { off += (offsetFor(v) - off) * 0.35; await T.move(1, x0 + off, y0 + Math.abs(off) * 0.08); };
for (let i = 0; i < 200; i++) { const q = await road(page); await steer(q.steer); if (q.s > bend.s - 45 && q.speed > 18) break; await sleep(20); }

const frames = [];
cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, data: Buffer.from(f.data, 'base64') }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 1266, maxHeight: 586 });
await R.give('kopi_x3');

const t0 = Date.now(); let drifting = 0, cool = 0, used = 0, braked = false, gave = false;
while (Date.now() - t0 < +secs * 1000) {
  const t = (Date.now() - t0) / 1000, q = await road(page);
  if (!drifting && t > cool && Math.abs(q.bend) > 0.75 && q.speed > 18 && q.mode === 'ground') {
    const dir = Math.sign(q.bend);
    for (let i = 0; i < 5; i++) { await steer(dir); await sleep(20); }
    await T.down(2, dr.cx, dr.cy); drifting = t; await sleep(250);
  } else if (drifting && ((t - drifting > 0.6 && !q.drift) || (q.level >= 1 && Math.abs(q.bend) < 0.35) || q.level >= 2 || t - drifting > 3.2)) {
    await T.up(2); drifting = 0; cool = t + 1.2;
  }
  await steer(drifting ? Math.max(-1, Math.min(1, q.steer * 1.3 + q.drift * 0.35)) : q.steer);
  if (!drifting && used < 2 && t > 4 + used * 5) { used++; await T.tap(it.cx, it.cy, 140); }
  if (!gave && t > 10.5) { gave = true; await R.give('takraw_ball'); }
  if (gave && used === 2 && t > 12 && !drifting) { used++; await T.down(3, it.cx, it.cy - 12); await T.glide(3, it.cx - 4, it.cy + 34, 120); await sleep(150); await T.up(3); }
  if (!braked && !drifting && t > +secs - 1.6) { braked = true; await T.down(4, br.cx, br.cy); await sleep(600); await T.up(4); }
  await sleep(16);
}
await cdp.send('Page.stopScreencast');
console.log((await state()).events.filter((e) => !e.startsWith('race:')).join(','));
console.log(frames.length, 'frames', R.errors);
await R.close(); srv.close();
await encode(frames, out);
