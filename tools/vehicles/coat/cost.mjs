// Race cost of the coats at medium: alternates both looks on frozen race frames, then records a few moving frames.
// node tools/vehicles/coat/cost.mjs --url=URL [--query=track=...] [--out=dir]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = arg('out', '/tmp/cost'); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.error(String(e)));
p.on('console', (m) => { if (m.type() === 'error' || /creature|coat/.test(m.text())) console.error(m.text().slice(0, 800)); });
await p.goto(`${arg('url')}/?manual=1&hud=0&quality=medium&autoplay=1&countdown=0&coatswap=1&${arg('query', 'track=river-run&racer=boro')}`);
await p.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
await p.evaluate(() => window.__game.settle(20000));
const res = [];
for (const at of arg('at', '0.5,4,10').split(',').map(Number)) {
  res.push(await p.evaluate(async (at) => {
    const g = window.__game, gl = g.renderer.getContext(), px = new Uint8Array(4);
    const drain = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    while (g.getState().race.time < at) g.step(1 / 30);
    await g.settle(5000);
    const ms = { 0: [], 1: [] }, info = {};
    const n = await window.__coat('0');
    for (let r = 0; r < 9; r++) for (const v of r % 2 ? ['1', '0'] : ['0', '1']) {
      await window.__coat(v);
      // Some passes run on alternate frames, so every sample spans an even number of them.
      g.render(4); drain();
      const t = performance.now();
      for (let i = 0; i < 16; i++) { g.render(1); drain(); }
      if (r) ms[v].push((performance.now() - t) / 16);
      const f = g.perf(); g.render(1); const f2 = g.perf(); g.render(1);
      info[v] = { calls: (f.drawCalls + f2.drawCalls) / 2, tris: (f.triangles + f2.triangles) / 2, programs: f.programs };
    }
    const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    return { at, creatures: n, before: med(ms[0]), after: med(ms[1]), diff: med(ms[1].map((x, i) => x - ms[0][i])), info };
  }, at));
  console.log(JSON.stringify(res.at(-1)));
}
await p.evaluate(() => window.__coat('1'));
for (let i = 0; i < 6; i++) {
  const d = await p.evaluate(() => { const g = window.__game; for (let k = 0; k < 8; k++) g.step(1 / 30); return g.screenshot('image/jpeg'); });
  writeFileSync(`${out}/m${i}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
}
writeFileSync(`${out}/cost.json`, JSON.stringify(res, null, 1));
await b.close();
