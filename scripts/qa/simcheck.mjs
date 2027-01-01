// Headless race checks for every registered track. Run as a child of gate.mjs:
//   node scripts/qa/simcheck.mjs <root> <out.json> <options-json>
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { withReleasePacks } from '../assets/index.mjs';
import { dep, finding, ownerOf, fileIn, round, median } from './lib/common.mjs';

const [rootArg, outFile, optJson] = process.argv.slice(2);
const root = resolve(rootArg);
const opt = { races: 3, seconds: 40, overlap: true, countdown: true, budgetMs: 240000, ...JSON.parse(optJson ?? '{}') };
const findings = [], results = [];
const add = (sev, rule, msg, extra) => findings.push(finding('sim', sev, rule, msg, extra));
const save = (extra = {}) => writeFile(outFile, JSON.stringify({ results, findings, ...extra }));

/** First path holding NaN (or ±Infinity outside free-form bags). Infinity sentinels in ext/data are tolerated. */
function findNonFinite(v, path = '', lax = false, depth = 0) {
  if (typeof v === 'number') return Number.isNaN(v) || (!lax && !Number.isFinite(v)) ? `${path}=${v}` : null;
  if (!v || typeof v !== 'object' || depth > 8 || ArrayBuffer.isView(v)) return null;
  if (Array.isArray(v) && lax && v.length > 5000) return null;
  for (const k of Object.keys(v)) {
    const c = v[k];
    if (typeof c === 'number' ? Number.isFinite(c) : !c || typeof c !== 'object') continue;
    const r = findNonFinite(c, path ? `${path}.${k}` : k, lax || k === 'ext' || k === 'data' || k === 'effects' || k === 'items' || k === 'heldItem', depth + 1);
    if (r) return r;
  }
  return null;
}
function firstDiff(a, b, path = '') {
  if (a === b) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = firstDiff(a[k], b[k], path ? `${path}.${k}` : k); if (d) return d; }
  return null;
}
const err = (e) => String(e?.stack ?? e).split('\n').slice(0, 6).join('\n');

const vite = await dep(root, 'vite');
const server = await vite.createServer({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const load = (f) => server.ssrLoadModule('/' + f);
const trackFile = (id) => opt.trackFiles?.[id] ?? (existsSync(join(root, `src/tracks/${id}/track.ts`)) ? `src/tracks/${id}/track.ts` : `src/sim/fallback/greybox.ts`);
const fromErr = (e, fallback) => { const f = fileIn(String(e?.stack ?? e)); return { file: f ?? fallback, ...(f && /^src\/sim\/(sim|registry)\.ts$/.test(f) ? { owner: ownerOf(fallback) } : {}) }; };

let inventory = {};
try {
  const io = await load('src/core/assets-io.ts');
  const base = resolve(root, 'public/__cursor/assets');
  io.setAssetReader(withReleasePacks(base, async (p) => {
    const f = resolve(base, io.cleanAssetPath(p));
    if (!f.startsWith(base + sep)) throw new Error('bad asset path');
    const b = await readFile(f);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }));
  const { loadWorld, world } = await load('src/sim/world.ts');
  await loadWorld((id, e) => add('fail', 'world-load', `world data '${id}' failed: ${err(e)}`, fromErr(e)));
  const reg = await load('src/sim/registry.ts');
  const { MAX_KARTS = 12 } = await load('src/sim/types.ts');
  const ctrlFile = existsSync(join(root, 'src/sim/kart/controller.ts')) ? 'src/sim/kart/controller.ts' : 'src/sim/fallback/controller.ts';
  const defs = [...reg.tracks.values()];
  const hooks = reg.discoverHooks?.() ?? [];
  inventory = { tracks: defs.map((d) => ({ id: d.id, layout: d.layout, stub: !!d.stub, inCity: !!d.inCity })), defaultTrack: reg.defaultTrackId?.(), hooks: hooks.map((h) => `${h.id}${h.stub ? ' (stub)' : ''}`), controller: ctrlFile };

  // Modules static analysis could not read.
  const resolved = (inventory.resolved = {});
  const resolveMods = async (filter) => {
    for (const f of opt.opaque ?? []) {
      if (!filter(f)) continue;
      try {
        let d = (await load(f)).default;
        if (!d) continue;
        resolved[f] = [d].flat().map((x) => {
          if (typeof x === 'function') x = x();
          return JSON.parse(JSON.stringify({ id: x.id, slot: x.slot, stub: !!x.stub, layout: x.layout, priority: x.priority, replaces: x.replaces, types: x.types, views: x.views && Object.keys(x.views), builder: x.worker?.builder, fallbackDefault: x.fallbackDefault }));
        });
      } catch {}
    }
  };
  const pure = (f) => /\.(hook|world)\.ts$|\/track\.ts$|\/meta\.ts$/.test(f);
  await resolveMods(pure);

  // The shared runtime ignores stub tracks, so give it a plain circuit until a real track exists.
  const runs = [...defs];
  if (existsSync(join(root, 'src/sim/track/runtime.ts')) && !defs.some((d) => !d.stub && !d.createRuntime)) {
    const { greybox } = await load('src/sim/fallback/greybox.ts');
    runs.push({ ...greybox, id: 'qa-probe', stub: false, qaProbe: true });
    opt.trackFiles = { ...opt.trackFiles, 'qa-probe': 'src/sim/track/runtime.ts' };
  }
  const t0 = Date.now();
  for (const def of runs) {
    const left = opt.budgetMs - (Date.now() - t0);
    const where = { file: trackFile(def.id), case: `sim:${def.id}` };
    const res = { track: def.id, layout: def.layout, stub: !!def.stub, races: 0, events: {} };
    results.push(res);
    if (left <= 0) { res.skipped = true; add('warn', 'budget', 'skipped: sim time budget exhausted', where); continue; }
    const open = def.layout === 'open';
    const make = (seed, extra = {}) => {
      world.clock = 0;
      const racers = Array.from({ length: open ? 1 : MAX_KARTS }, () => ({ kind: open ? 'player' : 'ai' }));
      const sim = reg.createRace({ track: def.qaProbe ? def : def.id, config: { ...(open ? { mode: 'freeroam' } : {}), seed, racers, skipCountdown: true, ...extra } });
      if (open) drive(sim, seed);
      return sim;
    };
    const drive = (sim, seed) => sim.forced.set(0, { throttle: 0.8, steer: 0.15 * Math.sin(sim.time * 0.7 + seed) });
    const state = (sim) => { try { return sim.snapshot(); } catch (e) { throw Object.assign(new Error(`snapshot failed: ${e.message}`), { rule: 'snapshot' }); } };
    const scan = (sim) => {
      for (const k of sim.karts) { const b = findNonFinite(k, `karts.${k.id}`); if (b) return b; }
      for (const e of sim.entities) { const b = findNonFinite(e, `entities[${e.type}]`); if (b) return b; }
      return findNonFinite(sim.status, 'status') ?? findNonFinite(sim.data, 'data', true);
    };
    const advance = (sim, sec, seed) => {
      for (let t = 0; t < sec; t += 0.5) {
        if (open) drive(sim, seed);
        sim.stepSeconds(0.5); sim.drainEvents();
        const b = scan(sim);
        if (b) throw Object.assign(new Error(`non-finite value at t=${round(sim.time)}s: ${b}`), { rule: 'nan' });
      }
    };
    const hookOwner = (sim, field) => {
      if (/data\.|\.ext\./.test(field)) { const key = field.match(/(?:data|ext)\.([^.[:]+)/)?.[1]; if (key) return { owner: ownerOf(key), file: where.file }; }
      if (/progress|status/.test(field)) return { owner: 'gameplay', file: 'src/sim/race/' };
      if (/entities|items|coins|effects/.test(field)) return { owner: 'gameplay', file: 'src/sim/items/' };
      return { owner: ownerOf(ctrlFile), file: ctrlFile };
    };
    try {
      const seconds = def.stub && defs.length > 1 ? Math.min(opt.seconds, 15) : opt.seconds;
      const races = Math.max(1, opt.races);
      const leads = [], meds = [];
      let first, stalled = 0, total = 0;
      const tt = Date.now();
      const detSec = Math.min(seconds, 10);
      let events = 0;
      for (let seed = 1; seed <= races; seed++) {
        const sim = make(seed);
        res.length = round(sim.track.length, 0);
        res.hooks = sim.hooks.map((h) => h.id);
        let n = 0;
        sim.on((e) => { n++; res.events[e.type] = (res.events[e.type] ?? 0) + 1; });
        const start = sim.karts.map((k) => ({ d: k.progress.distance, x: k.pos.x, z: k.pos.z, path: 0 }));
        if (!sim.karts.length) { add('fail', 'no-karts', 'race created no karts', where); break; }
        for (let t = 0; t < seconds; t++) {
          advance(sim, 1, seed);
          sim.karts.forEach((k, i) => { const s = start[i]; s.path += Math.hypot(k.pos.x - s.x, k.pos.z - s.z); s.x = k.pos.x; s.z = k.pos.z; });
          if (seed === 1 && t + 1 === detSec) { first = state(sim); events = n; }
        }
        const prog = sim.karts.map((k, i) => (open ? start[i].path : k.progress.distance - start[i].d));
        leads.push(Math.max(...prog)); meds.push(median(prog));
        total += prog.length; stalled += sim.karts.filter((k, i) => !k.progress.finished && prog[i] < seconds * 2).length;
        res.races++; res.phase = sim.status.phase;
        if (!open && sim.status.phase !== 'racing' && sim.status.phase !== 'finished') add('fail', 'never-started', `phase is still '${sim.status.phase}' after ${seconds}s with skipCountdown`, { ...where, ...hookOwner(sim, 'status') });
        const order = sim.status.order;
        if (!open && (order.length !== sim.karts.length || new Set(order).size !== order.length)) add('fail', 'bad-order', `status.order is [${order}]`, { ...where, ...hookOwner(sim, 'status') });
        if (Date.now() - tt > opt.budgetMs / defs.length / 2) break;
      }
      res.msPerSimSec = round((Date.now() - tt) / Math.max(1, res.races * seconds));
      res.leadM = round(Math.max(...leads), 0); res.medianM = round(median(meds), 0); res.stalled = `${stalled}/${total}`;
      const min = seconds * 5;
      if (!open && res.medianM < min) add('fail', 'no-progress', `median kart covered ${res.medianM} m in ${seconds}s (need ${min} m)`, where);
      else if (open && res.leadM < seconds) add('warn', 'no-progress', `forced throttle moved ${res.leadM} m in ${seconds}s`, where);
      else if (stalled) add(stalled > total / 4 ? 'fail' : 'warn', 'stalled', `${stalled}/${total} karts barely moved`, where);
      const resp = res.events.respawn || (res.events.fall ?? 0) || (res.events.stuck ?? 0);
      if (resp > total / 2) add('warn', 'respawns', `${resp} respawn/fall/stuck events over ${total} kart runs`, where);
      if (res.msPerSimSec > 250) add('warn', 'slow-sim', `${res.msPerSimSec} ms of CPU per simulated second`, { ...where, owner: 'gameplay' });

      // Determinism: a fresh rerun after other races (catches module-level and hook-singleton state).
      if (first) {
        const again = make(1); let n = 0; again.on(() => n++);
        advance(again, detSec, 1);
        const s2 = state(again);
        res.hash = createHash('sha1').update(JSON.stringify(first)).digest('hex').slice(0, 10);
        const d = firstDiff(first, s2) ?? (n !== events ? `event count ${events} vs ${n}` : null);
        res.deterministic = !d;
        if (d) add('fail', 'nondeterministic', `same seed diverged: ${d}`, { ...where, ...hookOwner(again, d) });
        if (opt.overlap && !d) {
          // Interleaved sims: per-sim state must not leak between them.
          const a = make(1), b = make(77);
          advance(b, 1, 77); advance(a, detSec, 1);
          const d2 = firstDiff(first, state(a));
          if (d2) add('warn', 'shared-state', `running two sims side by side changes the outcome (shared hook state?): ${d2}`, { ...where, ...hookOwner(a, d2) });
        }
      }
      if (opt.countdown && !open) {
        const sim = make(1, { skipCountdown: false });
        let t = 0;
        while (t < 20 && (sim.status.phase === 'countdown' || sim.status.phase === 'intro')) { advance(sim, 1, 1); t++; }
        if (sim.status.phase === 'countdown' || sim.status.phase === 'intro') add('fail', 'countdown-stuck', `still in '${sim.status.phase}' after 20s`, { ...where, ...hookOwner(sim, 'status') });
      }
    } catch (e) {
      res.error = String(e.message ?? e);
      add('fail', e.rule ?? 'sim-threw', err(e), { ...where, ...(e.rule === 'nan' ? hookOwner(null, res.error) : fromErr(e, where.file)) });
    }
    await save({ inventory, partial: true });
  }

  // Sign convention on the flat arena with the registered controller.
  if (reg.createArena) {
    const where = { file: ctrlFile, case: 'sim:arena' };
    try {
      const s = reg.createArena(); s.forced.set(0, { throttle: 1, steer: 0 }); s.stepSeconds(3);
      const k = s.karts[0];
      inventory.arenaSpeed = round(k.speed);
      if (k.pos.z > -10) add('fail', 'arena-forward', `controller moved ${round(-k.pos.z)} m in 3s at full throttle`, where);
      const h = k.heading; s.forced.set(0, { throttle: 1, steer: 0.8 }); s.stepSeconds(0.6);
      const dh = Math.atan2(Math.sin(k.heading - h), Math.cos(k.heading - h));
      if (dh < 0.01) add('fail', 'steer-sign', `positive steer changed heading by ${round(dh, 3)} rad; contract says positive = left`, where);
    } catch (e) { add('fail', 'arena-threw', err(e), fromErr(e, ctrlFile)); }
  }
  await save({ inventory, partial: true });
  const guard = setTimeout(() => process.exit(0), 15000);
  const quiet = console.error; console.error = () => {};
  process.on('uncaughtException', () => {}); process.on('unhandledRejection', () => {});
  await resolveMods((f) => !pure(f));
  console.error = quiet; clearTimeout(guard);
} catch (e) {
  add('fail', 'sim-load', `could not load simulation: ${err(e)}`, fromErr(e, 'src/sim/registry.ts'));
}
await save({ inventory });
await server.close();
process.exit(0);
