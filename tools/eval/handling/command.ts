import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createFallbackController } from '../../../src/sim/fallback/controller';
import { defaultStats, type KartStats } from '../../../src/sim/types';
import { ROOT, list, log, num, outDir, parseArgs, readJson, writeOut, type EvalCommand } from '../lib/args';
import { tsLoader } from '../lib/node.mjs';
import { fontName } from './canvas';
import type { Chart, Results } from './model';
import { OVERVIEW, sheet, summaryPills } from './plot';
import { fmt, report } from './report';
import { Rig, defaultHooks, type RigConfig } from './rig';
import { SCENARIOS, isResults, pick, runSuite } from './suite';
import { Targets, loadTargets } from './targets';

const GROUPS: [string, string, string[]][] = [
  ['driving', 'Driving', ['accel', 'brake', 'turn']],
  ['drift', 'Drifting', ['hop', 'drift', 'charge']],
  ['boosts', 'Boosts and surfaces', ['boost', 'coins', 'offroad', 'water', 'slipstream']],
  ['air', 'Jumps, starts and contact', ['jump', 'launch', 'hit', 'wall']],
];

export const TARGETS = path.join(ROOT, 'tools/eval/handling/targets.json');

function gitCommit() {
  try {
    const g = (...a: string[]) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return g('rev-parse', '--short', 'HEAD') + (g('status', '--porcelain', '--', 'src/sim') ? '+dirty' : '');
  } catch { return undefined; }
}

function readPrev(p: string): Results {
  const f = fs.existsSync(p) && fs.statSync(p).isDirectory() ? path.join(p, 'results.json') : p;
  if (!fs.existsSync(f)) throw new Error(`--compare: ${f} not found`);
  const r = readJson(f);
  if (!isResults(r)) throw new Error(`--compare: ${f} is not a results.json from this tool`);
  return r;
}

function parseStats(v?: string): Partial<KartStats> | undefined {
  if (!v) return undefined;
  const out: Record<string, number> = {};
  for (const kv of list(v)) {
    const [k, n] = kv.split('=');
    if (!(k in defaultStats()) || n === undefined) throw new Error(`--stats expects key=value with key in ${Object.keys(defaultStats()).join(', ')}`);
    out[k] = num(n, 1);
  }
  return out;
}

/** JSON with point lists kept on fewer lines by inlining each [x, y] pair. */
const compact = (r: Results) => JSON.stringify(r, null, 1).replace(/\[\s+(-?[\d.e+-]+),\s+(-?[\d.e+-]+)\s+\]/g, '[$1,$2]') + '\n';

function renderSheets(dir: string, r: Results, prev: Results | undefined, formats: string[], scale: number) {
  const plots = path.join(dir, 'plots');
  // Clear this tool's own plots from an earlier run in the same folder.
  for (const n of ['overview', ...GROUPS.map((g) => g[0])]) for (const f of ['svg', 'png']) fs.rmSync(path.join(plots, `${n}.${f}`), { force: true });
  if (!formats.length) return [];
  if (formats.includes('png') && fontName() === 'builtin' && process.env.EVAL_FONT !== 'builtin') log('no system TrueType font found; using built-in lettering (set EVAL_FONT to a .ttf)');
  const sub = `Class ${r.meta.speedClass}  ·  ${r.meta.racerId} / ${r.meta.kartId}  ·  ${r.meta.label}${r.meta.commit && !r.meta.label.includes(r.meta.commit) ? `  ·  ${r.meta.commit}` : ''}`;
  const before = new Map<string, Chart>(prev?.charts.map((c) => [c.id, c]));
  const scen = (c: Chart) => c.id.split('.')[0];
  // A scenario missing now still shows what the earlier run measured.
  const pair = (ch: Chart) => ({ ch, prev: before.get(ch.id) ?? (ch.empty ? prev?.charts.find((c) => scen(c) === scen(ch)) : undefined) });
  const compare = prev && { now: r.meta.label, prev: prev.meta.label === r.meta.label ? `${prev.meta.label} (previous)` : prev.meta.label };
  const shown = formats.includes('png') ? 'png' : 'svg';
  const images: { file: string; title: string }[] = [];
  const emit = (name: string, title: string, charts: Chart[], cols: number, pills = false) => {
    if (!charts.length) return;
    const c = sheet(title, sub, charts.map(pair), { cols, pills: pills ? summaryPills(r) : undefined, compare });
    for (const f of formats) writeOut(path.join(plots, `${name}.${f}`), f === 'svg' ? c.svg() : c.png(scale));
    images.push({ file: `plots/${name}.${shown}`, title });
  };
  const full = r.scenarios.length === SCENARIOS.length;
  const top = OVERVIEW.map((id) => r.charts.find((c) => c.id === id)).filter((c): c is Chart => !!c).slice(0, 9);
  if (full && top.length >= 3) emit('overview', 'Kart handling', top, 3, true);
  for (const [id, title, ids] of GROUPS) {
    const cs = ids.flatMap((i) => r.charts.filter((c) => scen(c) === i));
    emit(id, `Kart handling: ${title.toLowerCase()}`, cs, cs.length === 4 ? 2 : 3, !images.length);
  }
  return images;
}

const command: EvalCommand = {
  summary: 'Measure kart handling in scripted scenarios and plot it against targets',
  usage: `Usage: node tools/eval/cli.mjs handling [options]

  --out DIR            output folder (default out/eval/handling)
  --compare FILE       results.json (or its folder) of an earlier run to overlay
  --strict             exit 1 on a miss, an error, a core scenario (accel, turn, drift) unsupported, or a scenario lost since --compare
  --strict-all         also fail on unsupported scenarios
  --targets FILE       override targets (partial files are merged over the defaults)
  --tol-scale K        widen (>1) or narrow all tolerances
  --only a,b           run only these scenarios (see --list)
  --class ID           speed class (default standard)
  --racer ID  --kart ID   roster ids passed to the controller
  --stats k=v,...      KartStats multipliers, e.g. topSpeed=1.05,accel=0.9
  --assist             enable steering assist
  --label TEXT         name for this run in reports and legends
  --controller X       'placeholder' for the engine fallback, or a module path exporting a controller factory
  --hooks MODE         handling (default) | none | all
  --format svg,png     image formats, or 'none'
  --scale K            PNG pixel scale (default 1)
  --seed N             simulation seed (default 1)
  --list               list scenarios
  --quiet              print only the totals`,

  async run(argv) {
    const a = parseArgs(argv, {
      bools: ['strict', 'strict-all', 'assist', 'list', 'quiet'],
      known: ['out', 'compare', 'targets', 'tol-scale', 'only', 'class', 'racer', 'kart', 'stats', 'label', 'controller', 'hooks', 'format', 'scale', 'seed'],
    });
    if (a.list) { for (const s of SCENARIOS) console.log(`${s.id.padEnd(12)} ${s.title}`); return; }
    pick(list(a.only));
    const formats = a.format === 'none' ? [] : list(a.format ?? 'svg,png');
    for (const f of formats) if (f !== 'svg' && f !== 'png') throw new Error(`unknown format '${f}'`);
    const scale = num(a.scale, 1);
    if (!(scale >= 0.25 && scale <= 4)) throw new Error('--scale must be between 0.25 and 4');
    const prev = a.compare ? readPrev(a.compare) : undefined;

    const speedClass = a.class ?? 'standard', tolScale = num(a['tol-scale'], 1);
    const tg = loadTargets(TARGETS, a.targets);
    const T = new Targets(tg.file, speedClass, tolScale);
    if (!T.known) log(`warning: no targets for class '${speedClass}', using standard values`);

    const cfg: RigConfig = { speedClass, racerId: a.racer, kartId: a.kart, assist: !!a.assist, stats: parseStats(a.stats), seed: num(a.seed, 1), hooks: defaultHooks(a.hooks) };
    let controller = fs.existsSync(path.join(ROOT, 'src/sim/kart/controller.ts')) ? 'src/sim/kart/controller.ts' : 'placeholder';
    let loader: Awaited<ReturnType<typeof tsLoader>> | undefined;
    if (a.controller === 'placeholder') { cfg.controller = () => createFallbackController(); controller = 'placeholder'; }
    else if (a.controller) {
      if (!fs.existsSync(a.controller)) throw new Error(`--controller: ${a.controller} not found`);
      loader = await tsLoader();
      const mod = await loader.load(a.controller);
      if (typeof mod.default !== 'function') throw new Error(`--controller: ${a.controller} has no default-exported factory`);
      cfg.controller = mod.default; controller = path.relative(ROOT, path.resolve(a.controller));
    }

    try {
      let ids = { racerId: cfg.racerId ?? '', kartId: cfg.kartId ?? '' };
      try { const k = new Rig(cfg).k; ids = { racerId: k.racerId, kartId: k.kartId }; } catch { /* reported per scenario */ }
      const started = Date.now();
      const res = runSuite(cfg, T, list(a.only), (s, m) => {
        if (a.quiet) return;
        const miss = m.filter((x) => x.status === 'miss'), pass = m.filter((x) => x.status === 'pass').length;
        const tag = s.status === 'error' ? 'ERR ' : s.status === 'unsupported' ? 'n/a ' : miss.length ? 'MISS' : 'ok  ';
        console.log(`${tag} ${s.id.padEnd(11)} ${s.note ?? `${pass}/${pass + miss.length} within target`}`);
        for (const x of miss) console.log(`       ${x.id} = ${x.bound ?? ''}${fmt(x.value, x.unit)} ${x.unit}  (accepted ${fmt(x.lo, x.unit)} .. ${x.hi == null ? 'inf' : fmt(x.hi, x.unit)})`);
      });
      const commit = gitCommit();
      const r: Results = {
        tool: 'handling', schema: 1,
        meta: { label: a.label ?? `${controller === 'placeholder' ? 'placeholder' : commit ?? 'current'} ${speedClass}`, time: new Date().toISOString(), commit, controller, speedClass, ...ids, targets: tg.source, tolScale, seconds: (Date.now() - started) / 1000 },
        ...res,
      };
      const dir = outDir('handling', a.out);
      writeOut(path.join(dir, 'results.json'), compact(r));
      const images = renderSheets(dir, r, prev, formats, scale);
      writeOut(path.join(dir, 'report.md'), report(r, prev, images));
      const s = r.summary;
      console.log(`\n${s.pass} pass, ${s.miss} miss, ${s.unsupported} unsupported, ${s.error} errors in ${r.meta.seconds.toFixed(1)} s -> ${path.relative(ROOT, dir) || '.'}/report.md`);
      const failed = ((a.strict || a['strict-all']) && s.miss + s.error > 0) || (a['strict-all'] && s.unsupported > 0);
      const had = new Set(prev?.scenarios.filter((x) => x.status === 'ok').map((x) => x.id));
      const lost = r.scenarios.filter((x) => x.status === 'unsupported' && (['accel', 'turn', 'drift'].includes(x.id) || had.has(x.id))).map((x) => x.id);
      if (a.strict && lost.length) log(`--strict: unsupported scenarios that are required or were measured before: ${lost.join(', ')}`);
      return failed || (a.strict && lost.length) ? 1 : 0;
    } finally { await loader?.close(); }
  },
};
export default command;
