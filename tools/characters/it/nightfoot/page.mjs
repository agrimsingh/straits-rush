// A night page holding two copies of the promenade and nightwalk layers: `main` without measured footing and `base` with it.
import { statSync } from 'node:fs';
import { chromium } from 'playwright-core';

export const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };

export async function open(width, height) {
  const url = arg('url', 'http://127.0.0.1:5173'), attach = arg('attach'), time = arg('time', '21'), key = `${url}|${time}|nightfoot|${statSync(new URL('../../../../public/__cursor/assets/characters/nightfoot.pack.bin', import.meta.url), { throwIfNoEntry: false })?.mtimeMs}`;
  const browser = attach ? await chromium.connectOverCDP(attach)
    : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
  let p = null;
  if (attach) for (const q of browser.contexts()[0].pages()) { if (await q.evaluate(() => window.__key).catch(() => null) === key) p = q; else await q.close(); }
  if (p) { await p.setViewportSize({ width, height }); await p.evaluate(() => window.__game.render(1)); return { browser, p }; }
  p = await (attach ? browser.contexts()[0] : browser).newPage();
  await p.setViewportSize({ width, height });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (/nightfoot|characters-/.test(m.text())) console.error('[page]', m.text().slice(0, 500)); });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&time=${time}&weather=clear&quality=medium&promenade=0&nightwalk=0&cam=153,6,-438,190,8,-410`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer && window.__crowds.sim.city, null, { timeout: 240000 });
  await p.evaluate(async (key) => {
    const g = window.__game, c = window.__crowds, H = c.host, ctx = g.ctx, sv = ctx.services, inner = H.renderer;
    await g.ready; await g.settle();
    const { nightfoot, measured } = await import('/src/characters/it/nightfoot/index.ts');
    if (!await measured(ctx)) throw new Error('nightfoot pack missing');
    const { areaNear } = await import('/src/characters/it/nightwalk/areas.ts');
    const draw0 = inner.update, stats0 = inner.stats;
    const sides = {};
    for (const [name, on] of [['main', false], ['base', true]]) {
      nightfoot.on = on;
      const before = new Set(inner.object.children), L = { name, api: {}, live: [] };
      for (const k of ['promenade', 'nightwalk']) {
        const { loadLayer } = await import(`/src/characters/it/${k}/layer.ts`);
        L.live.push((await loadLayer(ctx))(inner)); L.api[k] = window['__' + k];
      }
      L.update = inner.update; L.stats = inner.stats; L.groups = inner.object.children.filter((o) => !before.has(o));
      inner.update = draw0; inner.stats = stats0;
      sides[name] = L;
    }
    const pipe = () => sv.get('render')?.pipeline;
    const quiet = (n, dt = 1 / 30) => {
      const q0 = sv.get('pipeline');
      if (q0) { const q = Object.create(q0); q.render = () => {}; sv.provide('pipeline', q); }
      try { for (let i = 0; i < n; i++) g.step(dt); } finally { if (q0) sv.provide('pipeline', q0); }
    };
    let both = true, cur = sides.base;
    // Both copies follow the crowd; only one is shown.
    inner.update = (b, f) => {
      if (both) for (const L of Object.values(sides)) if (L !== cur) L.update(b, f);
      cur.update(b, f);
    };
    const use = (name) => {
      cur = sides[name]; inner.stats = cur.stats;
      for (const L of Object.values(sides)) for (const o of L.groups) o.visible = L === cur;
      for (const l of cur.live) l.expose();
    };
    use('base');
    pipe()?.systems.push({ name: 'nightfoot-capture', init() {}, update() {}, preRender: () => { for (const l of cur.live) l.expose(); } });
    /** Everyone a copy draws: [x, y, z, id, walking]. */
    const people = (name) => {
      const out = [];
      for (const o of sides[name].groups) for (const m of o.children) {
        const a = m.geometry?.attributes?.aPos; if (!a) continue;
        const D = a.data.array, S = a.data.stride;
        for (let i = 0; i < m.geometry.instanceCount; i++) { const k = i * S; out.push([D[k], D[k + 1], D[k + 2], Math.floor(D[k + 5] * 1e6), D[k + 10] > 0 ? 1 : 0]); }
      }
      return out;
    };
    const arrive = async (cam, fov, seed = 11) => {
      const l = Math.hypot(cam[3] - cam[0], cam[5] - cam[2]) || 1, dx = ((cam[3] - cam[0]) / l) * 6, dz = ((cam[5] - cam[2]) / l) * 6;
      await H.stream.ensure(cam[0], cam[2], 160);
      await g.setCamera([cam[0] - dx, cam[1], cam[2] - dz, cam[3] - dx, cam[4], cam[5] - dz], true, fov); quiet(3); await g.settle();
      await H.warmAt(cam[0], cam[2]); quiet(3); await g.settle();
      for (const L of Object.values(sides)) for (const a of Object.values(L.api)) { a.set({ extra: 0.123 }); a.set({}); }
      c.sim.rng = new c.sim.rng.constructor(seed * 7919); H.syncEye();
      c.rewarm(); quiet(10);
      await g.setCamera(cam, true, fov); quiet(45); await g.settle();
    };
    const show = (name) => {
      use(name); H.draw(H.frame.time, 0);
      try { pipe()?.post?.resetHistory?.(); } catch { /* optional */ }
      g.render(10);
    };
    const shot = () => ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23);
    const stats = (name) => { const L = sides[name], e = ctx.camera.position, r = L.stats.call(inner); return { visible: r.visible, draws: r.draws, triangles: r.triangles, layer: (areaNear(e.x, e.z, 50) ? L.api.nightwalk : L.api.promenade).stats() }; };
    const cpu = (name, n = 90) => { const L = sides[name], t0 = performance.now(); for (let i = 0; i < n; i++) L.update(c.sim.buf, { ...H.frame, time: H.frame.time + i / 60, dt: 1 / 60 }); return (performance.now() - t0) / n; };
    window.N = { sides, quiet, use, people, arrive, show, shot, stats, cpu, both: (v) => { both = v; } };
    window.__key = key;
  }, key);
  return { browser, p };
}
