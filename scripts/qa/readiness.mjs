// Slice readiness and cost tracking on a production build.
// node scripts/qa/readiness.mjs [--track=id] [--tiers=low,medium,high] [--points=8] [--out=out/readiness] [--memory]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { launchBrowser, serveStatic } from './lib/browser.mjs';
import { memoryByTier } from './lib/memory/integrate.mjs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const track = arg('track', 'marina-night'), tiers = arg('tiers', 'low,medium,high').split(','), N = Number(arg('points', 8)), out = arg('out', 'out/readiness');
const budgets = existsSync('src/perf/budgets.json') ? JSON.parse(readFileSync('src/perf/budgets.json', 'utf8')).tiers : {};
mkdirSync(out, { recursive: true });

const srv = await serveStatic('dist'), browser = await launchBrowser(process.cwd());
const report = { commit: execSync('git rev-parse --short HEAD').toString().trim(), track, tiers: {} };
const open = async (q) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const t0 = Date.now();
  await page.goto(`${srv.url}/${q}`);
  await page.waitForFunction(() => window.__game?.isReady || window.__game?.app?.errors?.some((e) => e.source === 'boot'), null, { timeout: 180000 });
  return { page, errors, bootS: (Date.now() - t0) / 1000 };
};
try {
  const root = await open('');
  await root.page.waitForTimeout(1500);
  await root.page.screenshot({ path: join(out, 'root.jpg'), quality: 85 });
  report.root = { bootS: root.bootS, ...(await root.page.evaluate(() => {
    const g = window.__game, all = g.app.systems.filter((s) => !s.stub);
    const ids = [...all.map((s) => s.slot ?? s.id), ...all.map((s) => s.id), ...(g.ctx.streamer.stats().layers ?? [])].join(' ');
    // Only rendered content counts as present.
    const has = (re) => all.some((s) => re.test(s.id) || re.test(s.slot ?? ''));
    return { ready: { ui: all.some((s) => s.slot === 'ui'), karts: all.some((s) => s.slot === 'vehicles'), roads: has(/road/), buildings: has(/building/), traffic: has(/traffic/), crowds: has(/crowd/), vegetation: has(/vegetation|tree/) },
      systems: [...new Set(ids.split(' '))], landmarks: g.getState().landmarks, errors: g.app.errors, menu: !g.sim };
  })) };
  report.root.errors.push(...root.errors);
  await root.page.close();

  for (const tier of tiers) {
    const { page } = await open(`?track=${track}&autoplay=1&countdown=0&seed=1&manual=1&quality=${tier}`);
    const r = await page.evaluate(async (N) => {
      const g = window.__game, R = g.renderer, L = g.sim.track.length;
      const kit = g.services.get('trackside');
      const owner = (o) => {
        const chain = []; for (let n = o; n && n !== g.scene; n = n.parent) chain.unshift(n);
        if (chain[0] === kit?.group || (kit && chain[1] === kit.group)) return 'trackside';
        const named = chain.filter((n) => !['city', 'race', 'landmarks', 'tiles'].includes(n.name) || n === chain.at(-1));
        const top = named[0] ?? o;
        if (chain[0]?.name === 'race' && !top.name) return top.children.length > 4 ? 'karts' : 'entities/other';
        return (top.name || top.type).replace(/[:_-]?-?\d.*$/, '') || 'unnamed';
      };
      const counts = {}; const orig = R.renderBufferDirect;
      const samples = [];
      for (let i = 0; i < N; i++) {
        await g.teleport({ s: 20 + (L * i) / N });
        g.step(1 / 30); g.render(2);
        const p = g.perf();
        R.renderBufferDirect = function (...a) { const k = owner(a[4]); counts[k] = (counts[k] ?? 0) + 1 / N; return orig.apply(this, a); };
        g.render(1); R.renderBufferDirect = orig;
        let crowd = 0;
        g.scene.traverseVisible((o) => { if (o.isInstancedMesh && /^crowd-(near|far)$/.test(o.name)) crowd += o.count; });
        crowd += g.services.get('crowds')?.stats?.().visible ?? 0;
        samples.push({ s: Math.round((L * i) / N), draws: p.drawCalls, ktris: Math.round(p.triangles / 1000), crowd });
      }
      await g.start({ track: g.sim.track.def.id, skipCountdown: true, seed: 1, options: { autoplay: true } });
      for (let i = 0; i < 24; i++) g.step(1 / 8);
      g.render(2);
      const pack = g.perf();
      samples.push({ s: 'pack', draws: pack.drawCalls, ktris: Math.round(pack.triangles / 1000), crowd: 0 });
      let stands = null;
      if (kit?.spectators) {
        const st = kit.spectators.filter((a) => a.kind === 'stand');
        let seats = 0, len = 0;
        for (const a of st) for (const row of a.rows) { seats += row.count; for (let i = 1; i < row.points.length; i++) len += Math.hypot(row.points[i].x - row.points[i - 1].x, row.points[i].z - row.points[i - 1].z); }
        stands = { stands: st.length, seated: seats, total: kit.stats?.crowd, perRowMetre: len ? +(seats / len).toFixed(2) : 0 };
        // People drawn when standing beside each grandstand.
        const svc = g.services.get('crowds');
        let atStands = 0;
        for (const a of st) {
          await g.teleport({ s: (a.s0 + a.s1) / 2 });
          for (let i = 0; i < 10; i++) g.step(0.1);
          let n = svc?.stats?.().visible ?? 0;
          g.scene.traverseVisible((o) => { if (o.isInstancedMesh && /^crowd-(near|far)$/.test(o.name)) n += o.count; });
          atStands += n;
        }
        stands.drawnAtStand = st.length ? Math.round(atStands / st.length) : 0;
      }
      return { samples, stands, byGroup: Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, Math.round(v)])), errors: g.app.errors.slice(0, 5) };
    }, N);
    const d = r.samples.map((s) => s.draws);
    const b = budgets[tier];
    report.tiers[tier] = { avgDraws: Math.round(d.reduce((a, c) => a + c, 0) / d.length), maxDraws: Math.max(...d), maxKtris: Math.max(...r.samples.map((s) => s.ktris)), avgCrowd: Math.round(r.samples.reduce((a, s) => a + s.crowd, 0) / N), budgetDraws: b?.allPassDraws, budgetKtris: b?.allPassTrisK, ...r };
    await page.screenshot({ path: join(out, `${tier}.jpg`), quality: 80 });
    await page.close();
  }
} finally { await browser.close(); srv.close(); }
// Process memory of the first race per tier, measured after the browser above has closed.
if (process.argv.includes('--memory')) report.memory = await memoryByTier(process.cwd(), out, tiers);
writeFileSync(join(out, 'readiness.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, tiers: Object.fromEntries(Object.entries(report.tiers).map(([k, { samples, ...v }]) => [k, v])) }, null, 1));
