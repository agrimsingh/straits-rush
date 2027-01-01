import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import type { PopHit, Pose, VProbeApi } from '../../../src/debug/replay/visual/types';
import { list, log, num, outDir, parseArgs, readJson, ROOT, writeOut, type Args, type EvalCommand } from '../lib/args';
import { BROWSER_BOOLS, BROWSER_FLAGS, BROWSER_USAGE, browserOptsFromArgs, openRecovering, queryFromArgs, withHarness, type Session } from '../lib/browser';
import { makePath, PATH_USAGE, type CamPath } from '../lib/campath';
import { decodePng, encodePng, type Image } from '../lib/png';
import { checkQuery, contactSheet, gameErrors, sessionPath, type Tile } from '../capture/record';
import { annotate, cloneImg, COLORS, rect, toPx } from './draw';
import { debugImage, detectExposure, detectHoles, detectRoadGaps, detectZFight, frameStats, type Finding, type GFrame } from './heuristics';
import { approach, camLink, parseViews, pathSamples, selectViews, sweepPoses, uniqueNames, type ViewSpec } from './plan';
import { compareFrames, DEFAULT_LIMITS, regressions } from './regress';
import { exitCode, rankIssues, SEVERITIES, severityOf, toMarkdown, type Issue, type Report, type ViewResult } from './report';
import { selftest } from './selftest';

declare global { interface Window { __vprobe: VProbeApi } }

const CHECKS = ['exposure', 'holes', 'zfight', 'pop'];
const FLAGS = ['out', 'path', 'views', 'samples', 'checks', 'skip', 'sensitivity', 'at', 'warmup', 'probe', 'sweep-step', 'max-issues', 'baseline', 'max-error', 'max-changed', 'min-ssim', 'pixel-threshold', 'fail-on', 'cols', 'approach', 'expect-ground', 'link-base'];
const BOOLS = ['probes', 'sheet'];

const usage = `
Usage: node tools/eval/cli.mjs visual [options]
       node tools/eval/cli.mjs visual selftest [--url URL]    verify detectors on injected faults

Views
  --track ID            fly along the track centreline (default when nothing else is given)
  ${PATH_USAGE}
                        --path preset flies the path a scene publishes
  --samples N           frames sampled along the path (default 12)
  --views V             landmarks | landmarks:all | presets | <id[:view],...> | file.json
  --cam x,y,z,...       a single camera          --view <landmark[:view]>
  --at SEC              advance the sim clock once before sampling (default 0)
  --warmup N            renders per sample at a frozen clock (default 6, at most 400 steps)

Detectors
  --checks LIST         subset of ${CHECKS.join(',')}, or none      --skip LIST
  --sensitivity F       >1 finds more, <1 fewer (default 1)
  --probe W             probe buffer width (default 480)
  --expect-ground 0|1   whether missing ground is a fault anywhere below the horizon
  --sweep-step M        metres between pop checks along a path (default 6, at most 400 steps)
  --approach M          run the pop check on fixed views over an M metre push-in (default off)
  --probes              save the probe debug image of every view

Regression
  --baseline DIR        earlier output folder; its views, query and size are reused unless overridden
  --max-error E         mean channel error 0..255 (default ${DEFAULT_LIMITS.maxError})
  --max-changed F       changed-pixel fraction (default ${DEFAULT_LIMITS.maxChanged})
  --min-ssim S          (default ${DEFAULT_LIMITS.minSsim})
  --pixel-threshold T   channel delta that counts as changed (default 24)

Output
  --out DIR             default out/eval/visual
  --fail-on LEVEL       never|low|medium|high (default never). Exit 3 on issues, 4 on regression
  --max-issues N        crops written (default 30)    --cols N    --no-sheet
${BROWSER_USAGE}`;

const unpack = (s: string) => { const b = zlib.inflateSync(Buffer.from(s, 'base64')); return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
const r3 = (v: number) => Math.round(v * 1e4) / 1e4;
const round = <T extends Record<string, number>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r3(v)])) as T;
const commit = (root: string) => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

const fromUrl = (u: string) => decodePng(Buffer.from(u.slice(u.indexOf(',') + 1), 'base64'));

function popFinding(p: PopHit): Finding {
  const verb = { appear: 'appears', disappear: 'recedes or disappears', change: 'changes shape' }[p.kind];
  return { kind: 'pop', score: Math.round(Math.min(90, 22 + Math.sqrt(p.changed) * 240)), summary: `Pop-in: geometry ${verb} at ${p.distance.toFixed(0)} m (${(p.changed * 100).toFixed(2)}% of frame)${p.events[0] ? `; ${p.events[0]}` : ''}`,
    box: [p.rect[0] / p.width, p.rect[1] / p.height, p.rect[2] / p.width, p.rect[3] / p.height], world: [p.position.x, p.position.y, p.position.z], objects: p.objects, metrics: { area: p.changed, distance: p.distance, visible: p.shots?.visible ?? 1 } };
}

export async function runVisual(a: Args): Promise<Report> {
  const t0 = Date.now();
  const out = outDir('visual', a.out);
  const baseDir = a.baseline ? path.resolve(ROOT, a.baseline) : undefined;
  if (baseDir === out) throw new Error('--out must differ from --baseline');
  let base: Partial<Report> | null = null;
  if (baseDir) {
    if (!fs.existsSync(baseDir)) throw new Error(`baseline folder not found: ${a.baseline}`);
    if (fs.existsSync(path.join(baseDir, 'report.json'))) base = readJson<Report>(path.join(baseDir, 'report.json'));
  }
  const failOn = String(a['fail-on'] ?? 'never');
  if (failOn !== 'never' && !(SEVERITIES as readonly string[]).includes(failOn)) throw new Error(`--fail-on must be never|low|medium|high (got '${failOn}')`);
  let checks = a.checks === undefined ? CHECKS : a.checks === 'none' ? [] : list(a.checks);
  for (const c of [...checks, ...list(a.skip)]) if (!CHECKS.includes(c)) throw new Error(`unknown check '${c}' (${CHECKS.join(', ')})`);
  checks = checks.filter((c) => !list(a.skip).includes(c));
  const on = (c: string) => checks.includes(c);
  const sens = num(a.sensitivity, 1), samples = num(a.samples, 12), frames = num(a.warmup, 4), probeW = num(a.probe, 480);
  const at = num(a.at, base?.at ?? 0), maxIssues = num(a['max-issues'], 30), cols = a.cols ? num(a.cols, 4) : undefined;
  if (!(sens > 0)) throw new Error('--sensitivity must be > 0');
  if (!Number.isInteger(samples) || samples < 1) throw new Error('--samples must be a positive integer');
  const limits = { maxError: num(a['max-error'], DEFAULT_LIMITS.maxError), maxChanged: num(a['max-changed'], DEFAULT_LIMITS.maxChanged), minSsim: num(a['min-ssim'], DEFAULT_LIMITS.minSsim) };
  const expectGround = a['expect-ground'] === undefined ? undefined : !['0', 'false', 'no'].includes(String(a['expect-ground']));
  const approachM = num(a.approach, 0), step = num(a['sweep-step'], 6);
  const viewFile = a.views && /(\.json|^\[|^\{)/.test(String(a.views)) ? parseViews(/^[\[{]/.test(a.views) ? JSON.parse(a.views) : readJson(a.views)) : null;

  // Reuse the baseline's world unless the caller picks another one.
  const qd = queryFromArgs(a);
  const q = new URLSearchParams();
  const chosen = ['track', 'mode', 'sandbox', 'scene'].some((k) => qd.has(k));
  if (base?.query && !chosen) for (const [k, v] of Object.entries(base.query)) q.set(k, v);
  else if (base?.query) for (const [k, v] of Object.entries(base.query)) if (['time', 'weather', 'quality', 'seed'].includes(k)) q.set(k, v);
  for (const [k, v] of qd) q.set(k, v);
  const camArg = q.get('cam'), viewArg = q.get('view');
  q.delete('cam'); q.delete('view');
  let pathArg: string | undefined = a.path;
  const explicit = !!(pathArg || a.views || camArg || viewArg);
  const reuse = !!base?.views?.length && !explicit && a.samples === undefined;
  const sandbox = q.has('sandbox') || q.has('scene');
  if (!reuse && !sandbox && !q.has('track') && !q.has('mode') && !pathArg?.startsWith('track') && (pathArg || a.views || viewArg || camArg)) q.set('mode', 'spectate');
  q.set('seed', q.get('seed') ?? '1'); q.set('vprobe', '1'); q.set('hud', q.get('hud') ?? '0');
  if (q.has('only')) q.set('only', `${q.get('only')},vprobe`);
  const fovArg = q.has('fov') ? num(q.get('fov'), 60) : undefined;
  const query = Object.fromEntries(q);
  checkQuery(query);

  const own = ['views', 'issues', 'probes', 'diff', 'report.md', 'report.json'];
  let prev: string | undefined;
  try { prev = readJson<Report>(path.join(out, 'report.json')).tool; } catch { /* no earlier report */ }
  if (prev !== 'visual' && own.some((d) => fs.existsSync(path.join(out, d)))) throw new Error(`${out} holds files from something else; choose an empty --out folder`);
  for (const d of own) fs.rmSync(path.join(out, d), { recursive: true, force: true });
  if (prev === 'visual') for (const f of fs.readdirSync(out)) if (/^(sheet|issues|regression)(-\d+)?\.jpg$/.test(f)) fs.rmSync(path.join(out, f));
  writeOut(path.join(out, 'report.json'), { tool: 'visual', incomplete: true });
  const save = (rel: string, img: Image) => { writeOut(path.join(out, rel), encodePng(img)); return rel; };
  const opts = { ...browserOptsFromArgs(a, base?.size ?? '1280x720'), unthrottled: true };

  return withHarness(opts, async (h) => {
    let envKey = '';
    const s = await openRecovering(h, { query: q }, async (fresh) => {
      envKey = '';
      if (at) await fresh.eval((p) => window.__vprobe.place(p.pose, { advance: p.advance, frames: p.frames }), { pose: views[0].pose, advance: at, frames });
    });
    if (!(await s.eval(() => !!window.__vprobe))) throw new Error('window.__vprobe is missing: this checkout has no src/debug/replay/visual probe (or it failed to start)');
    const info = await s.eval(() => window.__vprobe.info());
    if (q.get('track') && info.track !== q.get('track')) throw new Error(`unknown track '${q.get('track')}'`);
    const report: Record<string, string> = { ...query };
    if (info.track && !sandbox && !report.track && !report.mode) report.track = info.track;

    let specs: ViewSpec[] = [];
    let camPath: CamPath | null = null;
    if (reuse) specs = base!.views!.map((v) => ({ name: v.name, pose: v.pose, time: v.time, weather: v.weather }));
    else {
      if (!explicit && !info.presets?.views?.length && info.track) pathArg = 'track';
      if (pathArg) {
        if (pathArg === 'preset') {
          if (!info.presets?.path) throw new Error('this scene publishes no preset path');
          camPath = makePath({ keys: info.presets.path.keys, duration: info.presets.path.duration ?? 10, interp: 'linear', fov: fovArg });
        } else camPath = await sessionPath(s, pathArg, { fov: fovArg });
        if (pathArg === 'preset' && a.samples === undefined && info.presets?.views?.length) specs.push(...info.presets.views);
        else specs.push(...pathSamples(camPath, samples, pathArg.startsWith('track') && info.loop && !/^track:[^:]*:/.test(pathArg)));
      }
      if (a.views) specs.push(...(viewFile ?? selectViews(String(a.views), info)));
      if (viewArg) specs.push({ name: viewArg, view: viewArg });
      if (camArg) specs.push({ name: 'cam', cam: camArg });
      if (!specs.length && !a.views) specs = info.presets?.views?.length ? info.presets.views : [{ name: 'default', pose: info.pose }];
      if (!specs.length) throw new Error(`no views matched --views ${a.views}`);
    }
    specs = uniqueNames(specs);
    const views: (ViewSpec & { pose: Pose })[] = [];
    for (const v of specs) {
      const pose = v.pose ?? (await s.eval((c) => window.__vprobe.resolve(c), { cam: v.cam, view: v.view }));
      views.push({ ...v, pose: fovArg ? { ...pose, fov: fovArg } : pose });
    }

    const place = (pose: Pose, advance = 0) => s.eval((p) => window.__vprobe.place(p.pose, { advance: p.advance, frames: p.frames }), { pose, advance, frames });
    const grab = async (x: Session) => { const buf = await x.shot('png'); return { buf, img: decodePng(buf) }; };
    await s.recover(() => place(views[0].pose, at));
    const env0 = await s.eval(() => ({ t: window.__game.ctx.env.timeOfDay, w: window.__game.ctx.env.weather as string }));

    const results: ViewResult[] = [];
    const found: Issue[] = [];
    const extra = new Map<Issue, { f: Finding; pair?: PopHit['shots'] }>();
    const boxes = new Map<string, Issue[]>();
    const reg: NonNullable<Report['regression']> = { baseline: String(a.baseline), limits, failed: 0, missing: [], results: [] };
    const add = (f: Finding, view: string, pose: Pose, link: string, pair?: PopHit['shots']) => {
      const { mask: _m, ...rest } = f;
      const i: Issue = { ...rest, box: rest.box.map(r3) as Finding['box'], world: rest.world?.map((v) => Math.round(v * 10) / 10) as Finding['world'], metrics: round(rest.metrics), rank: 0, severity: severityOf(f.score), view, pose, link, alsoIn: [] };
      found.push(i); extra.set(i, { f, pair });
      if (!pair) boxes.set(view, [...(boxes.get(view) ?? []), i]);
    };

    for (const [k, v] of views.entries()) {
      const key = v.time !== undefined || v.weather ? `${v.time}|${v.weather}` : '';
      const geo = on('holes') || on('zfight');
      const { pl, buf, img, r } = await s.recover(async () => {
        if (key !== envKey) { await s.eval((e) => window.__game.setEnv(e), { time: v.time ?? env0.t, weather: v.weather ?? env0.w }); envKey = key; }
        const pl = await place(v.pose);
        const { buf, img } = await grab(s);
        const r = checks.length ? await s.eval((o) => window.__vprobe.sample(o), { holes: on('holes'), zfight: on('zfight'), width: geo ? probeW : 64 }) : null;
        return { pl, buf, img, r };
      }, v.name);
      const file = `views/${v.name}.png`; writeOut(path.join(out, file), buf);
      const link = (a['link-base'] ?? '') + camLink(report, v.pose, v);
      const stats = frameStats(img);
      const fs_: Finding[] = []; let debug: string | undefined, trackS: number | undefined;
      if (r) {
        const g: GFrame = { cam: r.gbuf.cam, ids: new Uint32Array(unpack(r.gbuf.ids).buffer), depth: new Float32Array(unpack(r.gbuf.depth).buffer) };
        const zm = r.zfight ? unpack(r.zfight.mask) : undefined;
        if (on('exposure')) fs_.push(...detectExposure(img, stats, r.night, sens));
        if (on('holes')) {
          const holes = detectHoles(g, { groundY: r.groundY, groundRange: r.groundRange, expectGround: expectGround ?? r.expectGround, surfaces: r.surfaces, sens });
          fs_.push(...holes);
          if (r.track && !holes.some((f) => f.kind === 'hole')) fs_.push(...detectRoadGaps(g, r.track.road, r.track.cols, sens));
        }
        if (zm) fs_.push(...detectZFight(g, zm, new Uint16Array(unpack(r.zfight!.other).buffer), r.surfaces, sens));
        if (a.probes) debug = save(`probes/${v.name}.png`, debugImage(g, zm));
        trackS = r.track ? Math.round(r.track.s) : undefined;
      }
      for (const f of fs_) add(f, v.name, v.pose, link);
      results.push({ name: v.name, pose: v.pose, link, image: file, debug, time: v.time, weather: v.weather, trackS, stats: round(stats as any), issues: fs_.length, ...(pl.pending ? { notes: [`${pl.pending} loads still pending`] } : {}) });

      if (baseDir) {
        const bf = [path.join(baseDir, 'views', `${v.name}.png`), path.join(baseDir, `${v.name}.png`)].find((f) => fs.existsSync(f));
        if (!bf) reg.missing.push(v.name);
        else {
          const { diff, ...c } = compareFrames(decodePng(fs.readFileSync(bf)), img, num(a['pixel-threshold'], 24));
          const failures = regressions(c, limits);
          if (failures.length) reg.failed++;
          reg.results.push({ view: v.name, ...round(c), pass: !failures.length, failures, image: save(`diff/${v.name}.png`, diff) });
        }
      }
      log(`[${k + 1}/${views.length}] ${v.name}: ${fs_.length ? fs_.map((f) => f.kind).join(', ') : 'ok'}`);
    }
    if (envKey) await s.eval((e) => window.__game.setEnv(e), { time: env0.t, weather: env0.w });

    // --- pop-in sweep ---
    const sweep = camPath ? sweepPoses(camPath, step) : reuse ? base?.sweep : undefined;
    if (on('pop')) {
      const runs: { poses: Pose[]; name: (i: number) => string; v?: ViewSpec }[] = [];
      if (sweep) runs.push({ poses: sweep, name: (i) => `pop_${String(i).padStart(3, '0')}` });
      else if (approachM > 0) for (const v of views) runs.push({ poses: approach(v.pose, approachM), name: (i) => `${v.name}_pop${i}`, v });
      for (const run of runs) {
        log(`pop-in sweep over ${run.poses.length} steps`);
        const shots = run.v ? 2 : Math.max(1, Math.min(12, maxIssues));
        const hits = await s.recover(async () => {
          await place(run.poses[0]);
          return s.eval((o) => window.__vprobe.sweep(o.poses, { minChanged: o.min, shots: o.shots }), { poses: run.poses, min: 0.004 / sens, shots }, 30 * 60000);
        }, 'pop-in sweep');
        for (const hit of hits) {
          add(popFinding(hit), run.name(hit.index), hit.pose, (a['link-base'] ?? '') + camLink(report, hit.pose, run.v), hit.shots);
        }
      }
      if (!runs.length) log('pop-in check skipped: it needs a path (--path) or --approach <metres>');
    }

    const issues = rankIssues(found);
    const load = (rel: string) => decodePng(fs.readFileSync(path.join(out, rel)));
    for (const i of issues.slice(0, maxIssues)) {
      const { f, pair } = extra.get(i)!;
      let crop: Image;
      if (pair) crop = annotate(fromUrl(pair.before), f, fromUrl(pair.after), 'before');
      else { const img = load(`views/${i.view}.png`); crop = annotate(img, f, img); }
      i.image = save(`issues/${String(i.rank).padStart(2, '0')}-${i.kind}-${i.view}.png`, crop);
    }

    const sheets: string[] = [];
    if (a.sheet !== false) {
      const title = `Visual evaluation: ${report.track ?? report.sandbox ?? report.scene ?? report.mode ?? 'default'} · ${issues.length} issue${issues.length === 1 ? '' : 's'}`;
      const tiles: Tile[] = results.map((r) => {
        const img = load(r.image), mine = boxes.get(r.name) ?? [];
        let data: Uint8Array | string = path.join(out, r.image);
        const marked = mine.filter((i) => i.box[2] < 1);
        if (marked.length) { const c = cloneImg(img); for (const i of marked) rect(c, toPx(c, i.box), COLORS[i.kind], Math.max(2, Math.round(c.width / 320))); data = encodePng(c); }
        const p = r.pose.pos, kinds = [...new Set(mine.map((i) => i.kind))].join(',');
        return { data, label: `${r.name} | cam ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)} fov ${Math.round(r.pose.fov ?? 60)}${kinds ? ` | ${kinds}` : ''}` };
      });
      const per = 24;
      for (let i = 0; i < tiles.length; i += per) {
        const name = tiles.length > per ? `sheet-${i / per + 1}.jpg` : 'sheet.jpg';
        await contactSheet(tiles.slice(i, i + per), { out: path.join(out, name), harness: h, cols, title });
        sheets.push(name);
      }
      const crops = issues.filter((i) => i.image).slice(0, 12);
      if (crops.length) {
        await contactSheet(crops.map((i) => ({ data: path.join(out, i.image!), label: `#${i.rank} ${i.kind} (${i.score}) ${i.view} | cam ${i.pose.pos.x.toFixed(0)},${i.pose.pos.y.toFixed(0)},${i.pose.pos.z.toFixed(0)}` })), { out: path.join(out, 'issues.jpg'), harness: h, cols: 2, cell: 900, title: 'Top issues' });
        sheets.push('issues.jpg');
      }
      if (reg.results.length) {
        const worst = [...reg.results].sort((x, y) => x.ssim - y.ssim).slice(0, 6);
        const t: Tile[] = worst.flatMap((r) => {
          const bf = [path.join(baseDir!, 'views', `${r.view}.png`), path.join(baseDir!, `${r.view}.png`)].find((f) => fs.existsSync(f))!;
          return [{ data: bf, label: `${r.view} baseline` }, { data: path.join(out, `views/${r.view}.png`), label: 'current' }, { data: path.join(out, r.image), label: `${r.pass ? 'ok' : 'FAIL'} SSIM ${r.ssim.toFixed(3)} · ${(r.changed * 100).toFixed(1)}% changed` }];
        });
        await contactSheet(t, { out: path.join(out, 'regression.jpg'), harness: h, cols: 3, cell: 600, title: `Regression: ${reg.failed} of ${reg.results.length} views failed` });
        sheets.push('regression.jpg');
      }
    }

    const count = (k: 'kind' | 'severity') => issues.reduce<Record<string, number>>((m, i) => ((m[i[k]] = (m[i[k]] ?? 0) + 1), m), {});
    const code = exitCode(issues, failOn, reg.failed + (baseDir && !reg.results.length ? 1 : 0));
    const ran = checks.filter((c) => c !== 'pop' || sweep || approachM > 0);
    const rep: Report = {
      tool: 'visual', version: 1, createdAt: new Date().toISOString(), commit: commit(opts.root ?? ROOT), query: report,
      size: `${opts.width}x${opts.height}`, renderer: h.renderer, checks: ran, at, sweep,
      summary: { views: results.length, issues: issues.length, byKind: count('kind'), bySeverity: count('severity'), passed: code === 0, exitCode: code },
      issues, views: results, sheets, ...(baseDir ? { regression: reg } : {}), errors: await gameErrors(s), seconds: Math.round((Date.now() - t0) / 100) / 10,
    };
    if (baseDir && !reg.results.length) log('warning: no baseline images matched any view');
    writeOut(path.join(out, 'report.json'), rep);
    writeOut(path.join(out, 'report.md'), toMarkdown(rep));
    return rep;
  });
}

export default {
  summary: 'Find visual faults (holes, z-fighting, pop-in, bad exposure) and compare against a baseline',
  usage,
  async run(argv) {
    const a = parseArgs(argv, { bools: [...BOOLS, ...BROWSER_BOOLS], known: [...FLAGS, ...BROWSER_FLAGS] });
    if (a._[0] === 'selftest') return selftest(a, runVisual);
    if (a._.length) throw new Error(`unexpected argument '${a._[0]}' (see --help)`);
    const r = await runVisual(a);
    for (const i of r.issues.slice(0, 10)) log(`#${i.rank} [${i.severity} ${i.score}] ${i.view}: ${i.summary}`);
    log(`${r.summary.passed ? 'PASS' : 'FAIL'}: ${r.summary.issues} issues in ${r.summary.views} views${r.regression ? `, ${r.regression.failed}/${r.regression.results.length} regressions` : ''}`);
    console.log(path.join(outDir('visual', a.out), 'report.md'));
    return r.summary.exitCode;
  },
} satisfies EvalCommand;
