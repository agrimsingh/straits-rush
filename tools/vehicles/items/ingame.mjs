// Boots the default track, injects pickups and item entities ahead of a fixed camera and captures.
//   node tools/vehicles/items/ingame.mjs [--url=...] [--query=time=21] [--out=out/ingame.jpg]
import { chromium } from 'playwright-core';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2000)); code = 1; } });
  await page.goto(`${arg('url', 'http://127.0.0.1:5400')}/?manual=1&countdown=0&hud=0&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 120000 });
  const res = await page.evaluate(async () => {
    const g = window.__game, sim = g.sim, tr = sim.track, s0 = 130;
    const at = (s, l, h = 0) => { const p = tr.pointAt(s0 + s, l); return { x: p.x, y: p.y + h, z: p.z }; };
    const hd = tr.sampleAt(s0 + 10).heading;
    await g.teleport({ s: s0 + 2 });
    await g.teleport({ s: s0 + 14 }, 1);
    for (let i = 0; i < 6; i++) sim.spawnEntity({ type: 'coin', pos: at(8 + i * 3, 5.5), radius: 1, data: {} });
    const spawn = (item, kind, phase, pos, d = {}) => sim.spawnEntity({ type: item, pos, heading: hd, radius: 0.6, owner: 0, data: { item, kind, phase, ...d } });
    spawn('durian_trap', 'trap', 'rest', at(9, -4, 0.45));
    spawn('takraw_ball', 'shot', 'fly', at(8, 2.5, 0.45));
    spawn('homing_kite', 'seeker', 'track', at(10, -1.5, 1.2));
    spawn('ice_kacang', 'blast', 'windup', at(12, 3.5, 0.5), { phaseT: 0.4 });
    const k1 = sim.karts[1];
    spawn('tow_line', 'tether', 'chase', { ...k1.pos, y: k1.pos.y + 0.8 }, { target: 1, anchor: at(2, 0, 0.8) });
    spawn('sky_toll', 'hunter', 'windup', { ...k1.pos, y: k1.pos.y + 5 }, { target: 1, phaseT: 0.5, landing: { ...k1.pos } });
    sim.karts[0].heldItem = 'takraw_ball';
    k1.effects.push({ kind: 'invincible', time: 50, source: 'showtime' });
    sim.karts[0].effects.push({ kind: 'guard', time: 50, source: 'chope_lane', strength: 3 });
    g.setCamera({ pos: at(-5, 0, 2.6), target: at(15, 0, 1.2), fov: 60 }, false);
    for (let i = 0; i < 60; i++) g.step(1 / 30);
    const views = g.services.get('itemViews');
    const root = g.ctx.race.root.getObjectByName('items');
    if (!root) return { stats: views?.stats(), errors: g.getState().errors, systems: g.getState().systems };
    const gl = g.renderer.getContext(), px = new Uint8Array(4);
    const time = (on) => { root.visible = on; g.step(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(); for (let i = 0; i < 60; i++) g.renderer.render(g.scene, g.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / 60; };
    time(true);
    const delta = [0, 1, 2].map(() => { const a = time(false); return time(true) - a; }).sort()[1];
    g.step(1 / 30);
    return { stats: views.stats(), pickups: views.pickups.length, deltaMs: +delta.toFixed(3), errors: g.getState().errors, layer: root.userData.perfLayer };
  });
  console.log(JSON.stringify(res));
  if (res.errors.length) code = 1;
  await page.screenshot({ path: arg('out', 'out/ingame.jpg'), type: 'jpeg', quality: 90 });
} finally { await browser.close(); }
process.exit(code);
