// Capture and cost tool for dense foliage. node src/world/vegetation/dense/tools/dense.mjs --help
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { list, log, num, outDir, parseArgs, parseSize, readJson, ROOT, writeOut } from '../../../../../tools/eval/lib/args';
import { withHarness, type Session } from '../../../../../tools/eval/lib/browser';
import { compare, gameErrors, setupCapture, type Setup } from '../../../../../tools/eval/capture/record';
import { readPack, writePack } from '../../../../../scripts/assets/pack.mjs';
import fixed from './views.json';

type V3 = [number, number, number];
interface View { name: string; camera: { chase?: boolean; track: string; teleport: number | { x: number; y?: number; z: number; heading?: number }; at?: number; pos: V3; target: V3; vfov: number }; time?: number; weather?: string; quality?: string; size?: number[]; [k: string]: unknown }

const USAGE = `node src/world/vegetation/dense/tools/dense.mjs <command> [options]

  capture     Render stock and dense frames: <out>/prev, shots, pairs, views.json, stats.json.
  cost        Measure whole-frame GPU ms with and without the kit: <out>/cost.json.
  pull        Only copy shared assets.
  bundle      Pack each asset folder into one file to ship: <out>/vegetation/dense/<folder>.pack.bin.
  list        Show the views.

  --views 1,2 | 1-5 | river-run   Views by number, range or name. Default: the first five.
  --all                 Every view.
  --views-file F.json   Your own views.
  --kit main|alt        Shared assets to pull. Default: alt.
  --alt trees,hedges    Pull only these parts from the alternative kit. Palms come from the main kit unless it has its own.
  --assets DIR          Folder holding layout/, trees/, hedges/. Overrides --kit for parts.
  --pull                Overwrite newer local assets with shared ones.
  --no-pull             Use local assets only.
  --parts trees         Load only these parts (trees, hedges, palms).
  --zones all|none|grove,-heritage   Switch layout zones.
  --layout F.json       Copy this layout into the local assets.
  --out DIR             Default out/dense (bundle: out/dense-bundle).
  --from DIR            bundle: folder holding layout/, trees/, ... Default: the local assets.
  --bundled             capture, cost: bundle the local assets and load from the bundles.
  --offsets             Also capture two parallax offsets per view.
  --no-prev             Skip stock frames.
  --prev-root DIR       Render prev frames in another checkout, e.g. a worktree of main.
  --rounds N            cost: paired rounds per view (8).
  --cost                capture: also measure cost in the same session.
  --url URL             Reuse a running dev server.
  --quality TIER        Default medium.
  --own-env             Use each view's own time and weather. Default: the track's.
  --size WxH            Default 1600x900.
  --query 'k=v'         Extra game URL parameters.
  --timeout SEC         Default 600.`;

const SHARED = process.env.VEGDENSE_SHARED ?? '.cache/studio/internal/vegetation/dense';
const LOCAL = path.join(ROOT, 'public/__cursor/assets/vegetation/dense');
const STAMP = path.join(ROOT, 'out/.dense-source.json');
const git = (...a: string[]) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

function pull(src: string, dst: string, force: boolean): number {
  let n = 0;
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const a = path.join(src, e.name), b = path.join(dst, e.name);
    if (e.isDirectory()) { n += pull(a, b, force); continue; }
    const sa = fs.statSync(a), sb = fs.existsSync(b) ? fs.statSync(b) : null;
    const same = !!sb && Math.abs(sa.mtimeMs - sb.mtimeMs) < 1000;
    if (sb && (same ? sa.size === sb.size : !force && sa.mtimeMs < sb.mtimeMs)) continue;
    const data = fs.readFileSync(a);
    if (a.endsWith('.json')) try { JSON.parse(data.toString('utf8')); } catch { log(`WARNING ${a} is not valid JSON yet; keeping the local copy`); continue; }
    fs.writeFileSync(b, data);
    // Shared storage can briefly serve old content under a new time; leave such copies due again.
    if (data.length === sa.size) fs.utimesSync(b, sa.atime, sa.mtime); else fs.utimesSync(b, 0, 0);
    n++;
  }
  return n;
}
const walk = (d: string, pre = ''): string[] => (fs.existsSync(path.join(d, pre)) ? fs.readdirSync(path.join(d, pre), { withFileTypes: true }) : [])
  .filter((e) => !e.name.startsWith('.')).flatMap((e) => (e.isDirectory() ? walk(d, `${pre}${e.name}/`) : [`${pre}${e.name}`])).sort();

/** One `<folder>.pack.bin` per folder of `src`. The loose files stay as they are. */
function bundle(src: string, dst: string, only?: string[]) {
  const folders = (fs.existsSync(src) ? fs.readdirSync(src, { withFileTypes: true }) : [])
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && (!only || e.name === 'layout' || only.includes(e.name)))
    .map((e) => ({ name: e.name, files: walk(path.join(src, e.name)).map((name) => ({ name, data: fs.readFileSync(path.join(src, e.name, name)) })) }))
    .filter((f) => f.files.length);
  if (!folders.length) throw new Error(`no asset folders in ${src}`);
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(dst)) if (f.endsWith('.pack.bin')) fs.rmSync(path.join(dst, f));
  const mb = (n: number) => `${(n / 1048576).toFixed(2)} MB`, names = folders.map((f) => f.name);
  let count = 0, raw = 0, out = 0;
  for (const f of folders) {
    for (const x of f.files) if (x.name.endsWith('.json')) try { JSON.parse(x.data.toString('utf8')); } catch { throw new Error(`${f.name}/${x.name} is not valid JSON`); }
    const buf = writePack(f.files, { mount: f.name, mode: f.name === 'layout' ? 'range' : 'whole', meta: { bundles: names } });
    const back = readPack(buf);
    for (const x of f.files) if (!back.get(x.name).equals(x.data)) throw new Error(`${f.name}/${x.name} did not survive packing`);
    fs.writeFileSync(path.join(dst, `${f.name}.pack.bin`), buf);
    const n = f.files.reduce((s, x) => s + x.data.length, 0);
    count += f.files.length; raw += n; out += buf.length;
    log(`${f.name}.pack.bin: ${f.files.length} files, ${mb(n)} -> ${mb(buf.length)}`);
  }
  log(`${count} loose files (${mb(raw)}) -> ${folders.length} bundles (${mb(out)}) in ${dst}`);
}

const bytes = (d: string): number => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? bytes(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0) : 0);

function pick(spec: string | undefined, all: View[]): View[] {
  if (!spec) return all.slice(0, 5);
  const out = new Set<View>();
  for (const k of list(spec)) {
    const r = /^(\d+)(?:-(\d+))?$/.exec(k);
    const hits = r ? all.slice(+r[1] - 1, +(r[2] ?? r[1])) : all.filter((v) => v.name === k);
    const got = hits.length || r ? hits : all.filter((v) => v.name.includes(k) || v.camera.track === k);
    if (!got.length) throw new Error(`unknown view '${k}'`);
    got.forEach((v) => out.add(v));
  }
  return [...out];
}

function offsets(v: View): View[] {
  const c = v.camera, dx = c.target[0] - c.pos[0], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz) || 1;
  const mk = (name: string, r: number, u: number, f: number, keep: boolean): View => {
    const add = (p: V3): V3 => [p[0] + (-dz * r + dx * f) / l, p[1] + u, p[2] + (dx * r + dz * f) / l];
    return { ...v, name: `${v.name}-${name}`, base: v.name, camera: { ...c, chase: false, pos: add(c.pos), target: keep ? add(c.target) : c.target } };
  };
  return [mk('ahead', 2, 0, 6, true), mk('side', -3, 1, -2, false)];
}

const WAIT = `(async () => { await window.__vegDense?.ready(); window.__game.render(2); })()`;
let ownEnv = false;
const envOf = (v: View) => (ownEnv ? { time: v.time, weather: v.weather ?? 'clear' } : {});
const stage = async (s: Session, v: View, first = false) => {
  const c = v.camera, env = first ? envOf(v) : {};
  const o: Setup = { cam: [...c.pos, ...c.target, c.vfov], teleport: c.teleport, at: c.at ?? 1, hud: false, warmup: 16, focusCamera: true, before: WAIT, ...env };
  return setupCapture(s, o);
};
const show = (s: Session, on: boolean) => s.eval((on) => { (window as any).__vegDense.setActive(on); (window as any).__game.render(12); }, on);

function snapshot() {
  const w = window as any, d = w.__veg, st = d.stats(), dense = w.__vegDense.stats();
  const grass = st.grass?.triangles ?? 0;
  return { dense, stock: { tris: st.triangles, draws: st.drawCalls, grass, shadowTris: st.shadowTriangles ?? 0 }, total: { tris: st.triangles + grass + dense.tris, draws: st.drawCalls + dense.draws } };
}

/** Whole-frame GPU cost with the kit on and off, in alternating blocks. */
async function measure(rounds: number) {
  const w = window as any, g = w.__game, R = g.renderer, gl = R.getContext(), px = new Uint8Array(4);
  const rs = g.services.get('render'), env = rs.env, pipe = g.services.get('pipeline'), D = w.__vegDense;
  const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const draw = () => pipe.render(1 / 60, g.ctx.views, g.app.frame.time);
  const sync = () => { const p = R.getRenderTarget(); if (p) R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (p) R.setRenderTarget(p); };
  const cost = async (n = 8) => {
    if (!tq) { sync(); const t = performance.now(); for (let i = 0; i < n; i++) draw(); sync(); return (performance.now() - t) / n; }
    const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
    for (let i = 0; i < n; i++) draw();
    gl.endQuery(tq.TIME_ELAPSED_EXT); sync();
    const t0 = performance.now();
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (performance.now() - t0 > 1000) { gl.deleteQuery(q); return NaN; } await new Promise((r) => setTimeout(r, 1)); }
    const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / n; gl.deleteQuery(q); return ms;
  };
  const med = (a: number[]) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y), n = s.length; return n ? +((s[(n - 1) >> 1] + s[n >> 1]) / 2).toFixed(3) : NaN; };
  const cap = env.capture; env.capture = false;
  const paused = (rs.pipeline?.systems ?? []).filter((s: any) => s.name === 'probes' && s.preRender).map((s: any) => { const f = s.preRender; s.preRender = undefined; return () => { s.preRender = f; }; });
  const at = async (on: boolean) => { D.setActive(on); for (let i = 0; i < 6; i++) draw(); sync(); return cost(12); };
  const off: number[] = [], on: number[] = [], diff: number[] = [];
  await at(false); await at(true);
  // Alternate which side is measured first so drift cancels.
  for (let k = 0; k < rounds; k++) {
    const flip = k % 2 === 1;
    const a = await at(flip), b = await at(!flip), c = await at(flip);
    (flip ? on : off).push(a, c); (flip ? off : on).push(b);
    diff.push((flip ? -1 : 1) * (b - (a + c) / 2));
  }
  D.setActive(true); paused.forEach((f: () => void) => f()); env.capture = cap; g.render(1);
  return { stockMs: med(off), denseMs: med(on), deltaMs: med(diff), timer: tq ? 'gpu' : 'wall' };
}

export default async function (argv: string[]) {
  const a = parseArgs(argv, { bools: ['offsets', 'prev', 'pull', 'all', 'cost', 'bundled', 'own-env'], known: ['from', 'url', 'zones', 'views', 'views-file', 'kit', 'alt', 'assets', 'parts', 'layout', 'out', 'prev-root', 'rounds', 'quality', 'size', 'query', 'timeout'] });
  const cmd = a._[0];
  if (a.help || !cmd) { console.log(USAGE); return 0; }
  ownEnv = !!a['own-env'];
  const shared = ['views5.json', 'views4.json', 'views3.json', 'views2.json', 'views.json'].map((f) => path.join(SHARED, f)).find((f) => fs.existsSync(f)) ?? '';
  const all: View[] = (a['views-file'] ? readJson(a['views-file']) : fs.existsSync(shared) ? readJson(shared) : fixed).map((v: any) => (v.camera ? v : { ...v, camera: { chase: true, track: v.track, teleport: v.s ?? v.teleport, at: v.at ?? 1, pos: v.pos, target: v.target, vfov: v.vfov ?? 57 } }));
  if (cmd === 'list') { all.forEach((v, i) => console.log(`${String(i + 1).padStart(2)}  ${v.name}  ${v.camera.track} @ ${typeof v.camera.teleport === 'number' ? `${v.camera.teleport} m` : `${v.camera.teleport.x}, ${v.camera.teleport.z}`}, ${v.time ?? 'default'}`)); return 0; }
  const pack = (src: string) => {
    const dst = path.resolve(ROOT, a.out ?? 'out/dense-bundle', 'vegetation/dense');
    if (dst === path.resolve(src)) throw new Error('write bundles outside the folder of loose files');
    bundle(src, dst, a.parts ? list(a.parts) : undefined);
    return 0;
  };
  if (cmd === 'bundle' && a.from) return pack(path.resolve(a.from));
  if (!['capture', 'cost', 'pull', 'bundle'].includes(cmd)) throw new Error(`unknown command '${cmd}'\n${USAGE}`);
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const kit = a.kit ?? 'alt';
  const alt = new Set<string>(a.alt ? list(a.alt) : kit === 'alt' ? ['trees', 'hedges'] : []);
  if (a.pull !== false) {
    const stamp: Record<string, string> = fs.existsSync(STAMP) ? readJson(STAMP) : {};
    for (const d of ['layout', 'trees', 'hedges', 'palms']) {
      const altPalms = d === 'palms' && kit === 'alt' && fs.existsSync(path.join(SHARED, 'alt-assets/vegetation/dense/palms'));
      const src = d !== 'layout' && a.assets ? path.resolve(a.assets, d) : path.join(SHARED, alt.has(d) || altPalms ? 'alt-assets' : 'assets', 'vegetation/dense', d);
      if (!fs.existsSync(src)) {
        // A shared mount can list a folder it fails to open; say so when the part needs it.
        const listed = (() => { try { return fs.readdirSync(path.dirname(src)).includes(d); } catch { return false; } })();
        if (listed || (d !== 'layout' && fs.existsSync(path.join(ROOT, 'src/world/vegetation/dense', d, 'index.ts')) && !fs.existsSync(path.join(LOCAL, d)))) log(`WARNING cannot read ${src}`);
        continue;
      }
      const dst = path.join(LOCAL, d), moved = !!stamp[d] && stamp[d] !== src;
      if (moved) fs.rmSync(dst, { recursive: true, force: true });
      const n = pull(src, dst, !!a.pull);
      stamp[d] = src;
      if (n) log(`pulled ${n} file(s) from ${src}`);
    }
    writeOut(STAMP, stamp);
  }
  const layout = a.layout ? readJson(a.layout) : null;
  if (layout) writeOut(path.join(LOCAL, 'layout', `${layout.track}.json`), layout);
  if (cmd === 'pull') return 0;
  if (cmd === 'bundle') return pack(LOCAL);

  const views = a.all ? all : pick(a.views, all);
  const out = outDir('', a.out ?? 'out/dense');
  const timeoutMs = num(a.timeout, 600) * 1000;
  const opts = { ...parseSize(a.size), unthrottled: true, timeoutMs };
  const costing = cmd === 'cost' || (cmd === 'capture' && !!a.cost);
  const queryOf = (v: View, dense: boolean) => {
    const q = new URLSearchParams({ track: v.camera.track, quality: a.quality ?? 'medium', hud: '0' }), e = envOf(v);
    if (e.weather) q.set('weather', e.weather);
    if (e.time !== undefined) q.set('time', String(e.time));
    if (dense) { q.set('vegdebug', '1'); q.set('vegdense', '1'); if (a.bundled) q.set('vegdensebundle', '1'); if (a.parts) q.set('vegdenseparts', a.parts); if (a.zones) q.set('vegdensezones', a.zones); }
    if (costing) { q.set('gputimer', '0'); q.set('dynres', '0'); }
    for (const [k, val] of new URLSearchParams(a.query ?? '')) q.set(k, val);
    return q;
  };
  const groups = new Map<string, View[]>();
  for (const v of views) { const k = queryOf(v, true).toString(); groups.set(k, [...(groups.get(k) ?? []), v]); }
  const setOf = (v: View) => (a.offsets ? [v, ...offsets(v)] : [v]);
  const file = (d: string, v: View) => path.join(out, d, `${v.name}.jpg`);

  const wantPrev = cmd === 'capture' && a.prev !== false;
  if (wantPrev && a['prev-root']) await withHarness({ ...opts, root: path.resolve(a['prev-root']) }, async (h) => {
    for (const vs of groups.values()) {
      const s = await h.open({ query: queryOf(vs[0], false) });
      try { for (const [i, v] of vs.entries()) for (const [j, w] of setOf(v).entries()) { await stage(s, w, !i && !j); await s.save(file('prev', w), 92); } } finally { await s.close(); }
    }
  });

  const shots: View[] = [], res: Record<string, any> = {}, costs: Record<string, any> = {};
  let failed = 0;
  const dropBundles = () => { for (const f of fs.readdirSync(LOCAL)) if (f.endsWith('.pack.bin')) fs.rmSync(path.join(LOCAL, f)); };
  if (a.bundled) bundle(LOCAL, LOCAL);
  try { await withHarness({ ...opts, url: a.url }, async (h) => {
    for (const vs of groups.values()) {
      log(`loading ${vs[0].camera.track} at ${vs[0].time ?? 'default'}`);
      const s = await h.open({ query: queryOf(vs[0], true) });
      try {
        for (const [i, v] of vs.entries()) {
          await stage(s, v, i === 0);
          const seen = await s.eval(() => { const e = (window as any).__game.ctx.env; return { time: e.timeOfDay as number, weather: e.weather as string }; });
          if (!(await s.eval(() => !!(window as any).__vegDense))) throw new Error(`dense host did not start: ${(await gameErrors(s)).join('; ')}`);
          const now = await s.eval(snapshot);
          if (now.dense.errors.length || !Object.keys(now.dense.parts).length) { log(`${v.name}: WARNING no dense foliage or errors: ${JSON.stringify({ errors: now.dense.errors, skipped: now.dense.skipped })}`); failed = 1; }
          if (cmd === 'capture') {
            res[v.name] = now;
            log(`${v.name}: ${JSON.stringify(now)}`);
            for (const [j, w] of setOf(v).entries()) {
              if (j) await stage(s, w);
              if (wantPrev && !a['prev-root']) { await show(s, false); await s.save(file('prev', w), 92); await show(s, true); }
              const f = await s.save(file('shots', w), 92);
              if (wantPrev) await compare(file('prev', w), f, { out: file('pairs', w), labels: ['Stock', 'Dense'], edge: 720, harness: h });
              shots.push({ ...w, ...seen, quality: a.quality ?? 'medium' });
            }
            if (costing && a.offsets) await stage(s, v);
          }
          if (costing) {
            await show(s, false);
            const before = (await s.eval(snapshot)).stock;
            await show(s, true);
            const m = await s.eval(measure, num(a.rounds, 8), timeoutMs);
            costs[v.name] = { ...m, stock: before, dense: now.dense, stockWithDense: now.stock, total: now.total };
            log(`${v.name}: ${m.stockMs} -> ${m.denseMs} ms (${m.deltaMs >= 0 ? '+' : ''}${m.deltaMs}), tris ${before.tris + before.grass} -> ${now.total.tris}`);
          }
        }
        const errs = await gameErrors(s);
        if (errs.length) { log(`game errors\n  ${errs.slice(0, 8).join('\n  ')}`); for (const v of vs) res[v.name].errors = errs.slice(0, 20); if (errs.some((e) => /vegdense|WebGLProgram/i.test(e))) failed = 1; }
      } finally { await s.close(); }
    }
  }); } finally { if (a.bundled) dropBundles(); }
  const mb = (d: string) => +(bytes(path.join(LOCAL, d)) / 1048576).toFixed(2);
  const head = { commit: git('rev-parse', 'HEAD'), branch, dirty: !!git('status', '--porcelain', '--untracked-files=no'), kit, assetMB: { layout: mb('layout'), trees: mb('trees'), hedges: mb('hedges'), palms: mb('palms') }, ...(a.bundled ? { bundled: true } : {}) };
  const prior = (f: string) => (fs.existsSync(f) ? readJson(f).views : {});
  if (costing) {
    const sf = path.join(out, 'cost.json'), merged = { ...prior(sf), ...costs };
    const r = Object.values<any>(merged), mean = (f: (x: any) => number) => +(r.reduce((n, x) => n + f(x), 0) / r.length).toFixed(3);
    const summary = { views: r.length, stockMs: mean((x) => x.stockMs), denseMs: mean((x) => x.denseMs), deltaMs: mean((x) => x.deltaMs), maxTris: Math.max(...r.map((x) => x.total.tris)), maxKitDraws: Math.max(...r.map((x) => x.dense.draws)) };
    writeOut(sf, { ...head, size: `${opts.width}x${opts.height}`, method: 'Whole-frame GPU ms including shadows, kit toggled in one session, median of paired rounds.', summary, views: merged });
    log(JSON.stringify(summary));
  }
  if (cmd === 'capture') {
    const sf = path.join(out, 'stats.json'), vf = path.join(out, 'views.json'), names = new Set(shots.map((x) => x.name));
    writeOut(vf, [...(fs.existsSync(vf) ? readJson<View[]>(vf).filter((x) => !names.has(x.name)) : []), ...shots]);
    writeOut(sf, { ...head, views: { ...prior(sf), ...res } });
  }
  log(`wrote ${out}`);
  return failed;
}
