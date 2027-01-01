// Cost of a full grid at medium with every kart replaced by one model.
//   node tools/vehicles/hero/heroa/cost.mjs --url=http://127.0.0.1:5173 [--kart=quayside] [--quality=medium] [--kit] [--query=...]
import { chromium } from 'playwright-core';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', (e) => console.error(String(e)));
  // Put every kart on the grid onto the chosen model.
  await p.route(/\/src\/vehicles\/core\/system\.ts/, async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, body: (await r.text()).replace('standInKart(ids.kartId, i)', JSON.stringify(arg('kart', 'quayside'))) });
  });
  if (process.argv.includes('--kit')) await p.route(/\/hero\/heroa\/format\.ts/, async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, body: (await r.text()).replace('!!env.assets &&', 'false &&') });
  });
  await p.goto(`${arg('url', 'http://127.0.0.1:5173')}/?manual=1&hud=0&autoplay=1&quality=${arg('quality', 'medium')}&track=marina-night&time=15&karts=12&${arg('query', '')}`);
  await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
  const r = await p.evaluate(async () => {
    const g = window.__game; await g.ready;
    await g.settle();
    g.advance(0.5); g.render(10);
    const roots = []; g.scene.traverse((o) => { if (o.userData.perfLayer === 'vehicles') roots.push(o); });
    let tris = 0, draws = 0, casters = 0; const tex = new Set();
    for (const root of roots) root.traverseVisible((o) => {
      if (!o.isMesh) return;
      const n = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      tris += n; draws++; if (o.castShadow) casters++;
      const prog = g.renderer.properties.get(o.material);
      for (const u of Object.values(prog.uniforms ?? {})) if (u.value?.isTexture && u.value.userData.shared) tex.add(u.value);
      for (const v of Object.values(o.material)) if (v?.isTexture) tex.add(v);
    });
    let bytes = 0; const sizes = [];
    for (const t of tex) { const i = t.image; if (i?.width) { bytes += i.width * i.height * 4 * 1.33; sizes.push(i.width); } }
    return { karts: g.sim.karts.length, tris: Math.round(tris), draws, casters, texMB: +(bytes / 1048576).toFixed(1), sizes, errors: g.getState().errors };
  }, null);
  console.log(JSON.stringify(r));
} finally { await b.close(); }
