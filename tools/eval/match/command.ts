import fs from 'node:fs';
import path from 'node:path';
import { list, log, num, outDir, parseArgs, parseSize, readJson, writeOut, type Args, type EvalCommand } from '../lib/args';
import { BROWSER_BOOLS, BROWSER_FLAGS, BROWSER_USAGE, queryFromArgs, browserOptsFromArgs, withHarness, type Harness } from '../lib/browser';
import { Canvas } from './canvas';
import type { Hints } from './imaging';
import { fitSize, gameCamera, gameTime, gameWeather, hasPose, refXZ, resolvePose, vFov, viewportFor, type Pose, type PoseOverrides } from './pose';
import { looksHoldout, credit, filterRefs, isInternal, loadRefs, refPath, resolveRoot, shortCredit, spread, type RefFilter, type RefRecord } from './refs';
import { Renderer } from './render';
import { compose, contactSheet, panelSize, PANELS, type Caption, type ComposeOpts, type ContactItem, type Panel } from './sheets';

const FILTERS = ['id', 'subject', 'district', 'kind', 'confidence', 'tod', 'source', 'group', 'batch', 'tag', 'text', 'near', 'radius', 'looking-at', 'limit'];
const POSE_FLAGS: Record<string, keyof PoseOverrides> = {
  x: 'x', y: 'y', z: 'z', lat: 'lat', lon: 'lon', bearing: 'bearing', pitch: 'pitch', roll: 'roll', hfov: 'hfov', vfov: 'vfov',
  'shift-x': 'shiftX', 'shift-y': 'shiftY', dx: 'dx', dy: 'dy', dz: 'dz', forward: 'forward', right: 'right',
  dbearing: 'dbearing', dpitch: 'dpitch', droll: 'droll', dfov: 'dfov',
};
const FLAGS = [...BROWSER_FLAGS, 'refs', 'out', ...FILTERS, ...Object.keys(POSE_FLAGS), 'px', 'warmup', 'settle', 'panels', 'panel', 'mix', 'cut', 'format',
  'name', 'env', 'ref', 'render', 'renders', 'caption', 'credit', 'labels', 'cols', 'width', 'cell', 'sheet', 'per-page', 'sort'];
const BOOLS = [...BROWSER_BOOLS, 'posed', 'json', 'internal', 'hints', 'separate', 'index', 'dry-run', 'spread', 'copy-refs', 'all', 'merge', 'flip-roll', 'unblind-holdout'];

const usage = `Usage: node tools/eval/cli.mjs match <command> [options]

  list [filters]                    list reference photos
  show <id...>                      record and derived game camera as JSON (no browser)
  render <id...> | render [filters] render matched views and compose comparison sheets
  compose --ref A --render B        compose from existing images (A: file, ref id or dir; B: file or dir)
  compose --renders DIR [filters]   compose from DIR/<id>.jpg|png for matching refs
  sheet <outdir...>                 rebuild the contact sheet from earlier runs

Library:   --refs DIR (default $EVAL_REFS, else the shared library)  --internal (include internal-only refs)  --unblind-holdout (final evaluation only)
Filters:   --subject --district --kind --confidence --tod --source --group --batch --tag --id (comma lists, * wildcard)
           --posed / --no-posed  --text STR  --near x,z --radius M  --looking-at x,z  --limit N  --spread  --json
Pose:      --x --y (world Y) --z --lat --lon --bearing --pitch --roll --hfov --vfov --shift-x F --shift-y F
Nudge:     --dx --dy --dz --forward M --right M --dbearing --dpitch --droll --dfov (horizontal degrees)
Render:    --px 1280 (long side) or --size WxH (bounding box)  --time T  --weather W  --env JSON
           --warmup 20 (frames)  --settle 30 (seconds)  --name SUFFIX  --dry-run
           --panels side,blend,split,edges (or none)  --separate  --panel 800  --mix 0.5  --cut 0.5
           --no-hints  --no-index  --format jpg|png  --copy-refs  --merge (keep earlier entries)
Compose:   --caption TEXT  --credit TEXT  --labels Photo,Render
Sheet:     --cell side|blend|split|edges  --cols N  --width 1600  --per-page 12  --sheet FILE  --sort hint
${BROWSER_USAGE}
Default output: out/eval/match/. Details: tools/eval/match/README.md`;

export interface MatchEntry {
  name: string; id: string; subject?: string; confidence?: string;
  caption: Caption; width: number; height: number;
  ref: string; refUrl?: string; render: string; sheet?: string; parts?: Record<string, string>;
  pose?: Pose; camera?: unknown; time?: { hour: number; from: string }; weather?: string;
  projErrorPx?: number; warnings: string[]; hints?: Hints;
}
interface Report { tool: 'match'; generated: string; gpu?: string; systems?: string[]; entries: MatchEntry[] }

const opt = (v: unknown) => (v === undefined ? undefined : num(v, 0));
const pair = (v: unknown, name: string): [number, number] | undefined => {
  if (v === undefined) return undefined;
  const p = String(v).split(',').map(Number);
  if (p.length !== 2 || !p.every(Number.isFinite)) throw new Error(`--${name} expects x,z`);
  return [p[0], p[1]];
};
const safe = (s: string) => s.replace(/[^\w.-]+/g, '_');
const fmtHour = (h: number) => { const m = Math.round(h * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const IMG = /\.(jpe?g|png|webp|avif|gif|bmp)$/i;
const isDir = (p: string) => fs.existsSync(p) && fs.statSync(p).isDirectory();
const imagesIn = (d: string) => new Map(fs.readdirSync(d).filter((f) => IMG.test(f) && !f.startsWith('.')).sort().map((f) => [f.replace(IMG, ''), path.join(d, f)]));

export function filterFromArgs(a: Args): RefFilter {
  return { id: list(a.id), subject: list(a.subject), district: list(a.district), kind: list(a.kind), confidence: list(a.confidence), tod: list(a.tod),
    source: list(a.source), group: list(a.group), batch: list(a.batch), tag: list(a.tag), posed: a.posed, text: a.text,
    near: pair(a.near, 'near'), radius: opt(a.radius), lookingAt: pair(a['looking-at'], 'looking-at'), internal: !!a.internal };
}
const anyFilter = (a: Args) => [...FILTERS, 'posed', 'all'].some((k) => a[k] !== undefined);

function byIds(recs: RefRecord[], ids: string[]): RefRecord[] {
  return ids.flatMap((i) => i.split(',')).filter(Boolean).map((id) => {
    const r = recs.find((x) => x.id === id);
    if (r) return r;
    const near = recs.filter((x) => x.id.includes(id)).slice(0, 5).map((x) => x.id);
    throw new Error(`unknown ref id '${id}'${near.length ? `. Did you mean ${near.join(', ')}?` : ''}`);
  });
}

function limitTo(recs: RefRecord[], a: Args, def = Infinity): RefRecord[] {
  const n = num(a.limit, a.all ? Infinity : def);
  if (n < recs.length && a.limit === undefined) log(`${recs.length} refs match; taking the first ${n}. Use --limit N or --all for more.`);
  return a.spread ? spread(recs, n) : recs.slice(0, n);
}

function overridesFrom(a: Args): PoseOverrides {
  const o: PoseOverrides = {};
  if (a.fov !== undefined) throw new Error('use --hfov (horizontal, same as the ref fovDeg) or --vfov (vertical)');
  if (a.cam !== undefined || a.view !== undefined) throw new Error('the camera comes from the ref; override it with --x --y --z --bearing --pitch');
  for (const [k, f] of Object.entries(POSE_FLAGS)) if (a[k] !== undefined) o[f as Exclude<keyof PoseOverrides, 'flipRoll'>] = num(a[k], 0);
  if (a['flip-roll']) o.flipRoll = true;
  return o;
}

function composeOpts(a: Args): ComposeOpts {
  const panels = (a.panels === undefined ? [...PANELS] : a.panels === 'none' ? [] : list(a.panels)) as Panel[];
  for (const p of panels) if (!PANELS.includes(p)) throw new Error(`unknown panel '${p}' (${PANELS.join(', ')})`);
  const mix = num(a.mix, 0.5), cut = num(a.cut, 0.5);
  if (!(mix >= 0 && mix <= 1 && cut >= 0 && cut <= 1)) throw new Error('--mix and --cut must be within 0..1');
  return { panels: [...new Set(panels)], panelPx: num(a.panel, 800), blend: mix, split: cut, hints: a.hints !== false };
}

const extOf = (a: Args) => { const f = String(a.format ?? 'jpg'); if (!['jpg', 'jpeg', 'png'].includes(f)) throw new Error('--format must be jpg or png'); return f === 'png' ? 'png' : 'jpg'; };
const fmt = (ext: string) => (ext === 'png' ? 'png' : 'jpeg') as 'png' | 'jpeg';

function poseLine(p: Pose, aspect: number, extra = '') {
  const parts = [`x ${p.x.toFixed(1)}`, `y ${p.y.toFixed(1)}`, `z ${p.z.toFixed(1)}`, `bearing ${p.bearingDeg.toFixed(1)}°`, `pitch ${p.pitchDeg.toFixed(1)}°`];
  if (p.rollDeg) parts.push(`roll ${p.rollDeg.toFixed(1)}°`);
  parts.push(`fov ${p.hfovDeg.toFixed(1)}°h / ${vFov(p.hfovDeg, aspect).toFixed(1)}°v`);
  if (p.shiftX || p.shiftY) parts.push(`shift ${p.shiftX},${p.shiftY}`);
  return parts.join('  ') + (extra ? `  ·  ${extra}` : '');
}

const captionFor = (r: RefRecord, a: Args, detail?: string, warnings: string[] = []): Caption => ({
  id: r.id, subject: a.caption ?? r.subject, confidence: r.poseConfidence ?? 'none', detail,
  credit: a.credit ?? credit(r), shortCredit: a.credit ?? shortCredit(r), source: r.url ?? undefined, warning: warnings[0], labels: labelsFrom(a),
});
function labelsFrom(a: Args): [string, string] | undefined {
  if (a.labels === undefined) return undefined;
  const l = list(a.labels); if (l.length !== 2) throw new Error('--labels expects two comma-separated names');
  return [l[0], l[1]];
}

/** Writes sheets for one pair and fills in the entry. */
async function composeEntry(cv: Canvas, dir: string, e: MatchEntry, refBytes: Uint8Array, renderBytes: Uint8Array, o: ComposeOpts, a: Args) {
  if (!o.panels.length) return;
  const sz = await cv.size(refBytes), rs = await cv.size(renderBytes), ps = panelSize(sz.width, sz.height, o.panelPx);
  const off = Math.abs(rs.width / rs.height / (sz.width / sz.height) - 1) >= 0.01;
  if (off) { const w = `aspect differs (ref ${sz.width}x${sz.height}, render ${rs.width}x${rs.height}); render centre-cropped`; e.warnings.push(w); e.caption.warning ??= w; log(`${e.id}: ${w}`); }
  const [p, r] = [await cv.decode(refBytes, ps), await cv.decode(renderBytes, off ? { long: Math.max(ps.width, ps.height) * 2 } : ps)];
  const c = compose(p, r, e.caption, o, !!a.separate, e.pose?.hfovDeg), ext = extOf(a);
  e.hints = c.hints;
  e.sheet = `sheets/${e.name}.${ext}`;
  writeOut(path.join(dir, e.sheet), await cv.draw(c.sheet, fmt(ext)));
  for (const [k, d] of Object.entries(c.parts)) writeOut(path.join(dir, ((e.parts ??= {})[k] = `panels/${e.name}.${k}.${ext}`)), await cv.draw(d, fmt(ext)));
}

const reportFile = (dir: string) => path.join(dir, 'match.json');
function saveReport(dir: string, rep: Report, merge: boolean) {
  let entries = rep.entries;
  if (merge && fs.existsSync(reportFile(dir))) {
    const fresh = new Set(entries.map((e) => e.name));
    entries = [...readJson<Report>(reportFile(dir)).entries.filter((e) => !fresh.has(e.name)), ...entries];
  }
  writeOut(reportFile(dir), { ...rep, entries });
  const credits = entries.filter((e) => e.caption.credit).map((e) => `- ${e.id}: ${e.caption.credit}${e.refUrl ? ` — ${e.refUrl}` : ''}`);
  if (credits.length) writeOut(path.join(dir, 'CREDITS.md'), `# Photo credits\n\n${[...new Set(credits)].join('\n')}\n`);
}

async function writeIndex(cv: Canvas, items: { dir: string; e: MatchEntry }[], out: string, a: Args, title: string) {
  const cell = String(a.cell ?? 'side') as Panel;
  if (!PANELS.includes(cell)) throw new Error(`unknown --cell '${cell}'`);
  if (a.sort === 'hint') items = [...items].sort((p, q) => (p.e.hints?.edgeAlignment ?? 0) - (q.e.hints?.edgeAlignment ?? 0));
  const per = Math.max(1, num(a['per-page'], 12)), pages = Math.ceil(items.length / per), files: string[] = [];
  for (let pg = 0; pg < pages; pg++) {
    const chunk: ContactItem[] = [];
    for (const { dir, e } of items.slice(pg * per, (pg + 1) * per)) {
      const thumb = async (f: string) => {
        const bytes = fs.readFileSync(path.resolve(dir, f)), s = await cv.size(bytes), k = Math.min(1, 640 / Math.max(s.width, s.height));
        return cv.decode(bytes, { width: Math.max(1, Math.round(s.width * k)), height: Math.max(1, Math.round(s.height * k)) });
      };
      const [p, r] = [await thumb(e.ref), await thumb(e.render)];
      let imgs = [p, r];
      if (cell !== 'side') imgs = [compose(p, r, e.caption, { panels: [cell], panelPx: 640, blend: 0.5, split: 0.5, hints: false }).overlay[cell]()];
      const detail = e.pose ? `bearing ${e.pose.bearingDeg.toFixed(1)}°  fov ${e.pose.hfovDeg.toFixed(1)}°h  y ${e.pose.y.toFixed(1)}${e.time ? `  ·  ${fmtHour(e.time.hour)}` : ''}` : e.caption.detail;
      chunk.push({ caption: { ...e.caption, detail, id: e.name }, hints: a.hints === false ? undefined : e.hints, cells: imgs.map((img) => ({ src: { img }, width: img.width, height: img.height })) });
    }
    const f = pages > 1 ? out.replace(/(\.\w+)$/, `-${pg + 1}$1`) : out;
    const [L, R] = items[0].e.caption.labels ?? ['photo', 'render'];
    const t = `${title}  ·  ${cell === 'side' ? `left: ${L}, right: ${R}` : cell === 'edges' ? `${L} edges over ${R}` : cell}${pages > 1 ? `  ·  page ${pg + 1}/${pages}` : ''}`;
    files.push(writeOut(f, await cv.draw(contactSheet(chunk, { width: num(a.width, 1600), cols: opt(a.cols), title: t }), fmt(/\.png$/i.test(f) ? 'png' : 'jpg'))));
  }
  return files;
}

async function finish(cv: Canvas, dir: string, rep: Report, a: Args, merge: boolean) {
  saveReport(dir, rep, merge);
  for (const e of rep.entries) console.log(path.join(dir, e.sheet ?? e.render));
  if (rep.entries.length && (a.sheet || (a.index !== false && rep.entries.length > 1 && a.panels !== 'none') || a.index === true)) {
    for (const f of await writeIndex(cv, rep.entries.map((e) => ({ dir, e })), path.resolve(a.sheet ?? path.join(dir, `index.${extOf(a)}`)), a, a.caption ?? `${rep.entries.length} matched views`)) console.log(f);
  }
  log(`report: ${reportFile(dir)}`);
}

const withCanvas = <T>(a: Args, fn: (cv: Canvas, h: Harness) => Promise<T>) =>
  withHarness({ ...browserOptsFromArgs({ _: [], timeout: a.timeout }), noServer: true }, async (h) => fn(await Canvas.open(h), h));

function describe(r: RefRecord) {
  const p = refXZ(r), loc = p ? `x=${p[0].toFixed(0)} z=${p[1].toFixed(0)}` : 'unlocated';
  const pose = hasPose(r) ? `b=${r.bearingDeg!.toFixed(1)} y=${r.eyeHeightM ?? '?'} p=${r.pitchDeg ?? 0} fov=${r.fovDeg}` : '';
  return `${r.id.padEnd(28)} ${(r.poseConfidence ?? 'none').padEnd(6)} ${(r.kind ?? '-').padEnd(9)} ${String(r.timeOfDay ?? '-').padEnd(5)} ${r.subject.padEnd(24)} ${loc.padEnd(16)} ${pose}${isInternal(r) ? '  [internal-only]' : ''}`;
}

async function cmdList(a: Args, root: string, recs: RefRecord[]) {
  const f = filterFromArgs(a); if (a.internal === undefined) delete f.internal;
  if (a._.length > 1 && !a.text) f.text = a._.slice(1).join(' ');
  const all = filterRefs(recs, f), res = a.limit ? limitTo(all, a) : all;
  if (a.json) console.log(JSON.stringify(res.map((r) => ({ ...r, path: refPath(root, r) })), null, 2));
  else { for (const r of res) console.log(describe(r)); console.error(`${res.length} of ${all.length} matching (${recs.length} in library)`); }
  if (a.sheet) {
    const pick = res.filter((r) => a.internal || !isInternal(r)).slice(0, num(a.limit, 30));
    if (!pick.length) throw new Error('nothing to put on a sheet');
    await withCanvas(a, async (cv) => {
      const items: ContactItem[] = [];
      for (const r of pick) { const img = await cv.decode(fs.readFileSync(refPath(root, r)), { long: 480 }); items.push({ caption: captionFor(r, a, [r.kind, r.timeOfDay, r.date].filter(Boolean).join(' · ')), cells: [{ src: { img }, width: img.width, height: img.height }] }); }
      console.error(writeOut(path.resolve(a.sheet), await cv.draw(contactSheet(items, { width: num(a.width, 1600), cols: opt(a.cols), title: `${pick.length} references` }), fmt(/\.png$/i.test(a.sheet) ? 'png' : 'jpg'))));
    });
  }
}

async function cmdRender(a: Args, root: string, recs: RefRecord[]) {
  const ids = a._.slice(1), ov = overridesFrom(a), co = composeOpts(a), ext = extOf(a);
  if (!ids.length && !anyFilter(a)) throw new Error('give ref ids or a filter such as --subject NAME (or --all)');
  const f = filterFromArgs(a);
  if (f.posed === undefined && !f.confidence!.length) f.posed = true;
  const sel = ids.length ? byIds(recs, ids) : limitTo(filterRefs(recs, f), a, 12);
  if (!sel.length) throw new Error('no posed refs match those filters (try `match list` with the same filters)');
  for (const r of sel) if (isInternal(r) && !a.internal) throw new Error(`${r.id} is tagged internal-only; add --internal to use it for measurement`);
  const defaults: Record<string, string> = { hud: '0' };
  const userQ = queryFromArgs(a);
  if (!['track', 'autoplay', 'sandbox', 'scene'].some((k) => userQ.has(k))) defaults.mode = 'spectate';
  const timeFlag = userQ.get('time') ?? undefined, weatherFlag = userQ.get('weather') ?? undefined;
  const q = queryFromArgs(a, defaults);
  if (timeFlag !== undefined) q.set('time', String(gameTime({ id: '', file: '', subject: '' }, timeFlag).hour));
  const extraEnv = a.env ? JSON.parse(a.env) : undefined;

  const plan = sel.flatMap((r) => {
    const aspect = r.width && r.height ? r.width / r.height : 1.5;
    try {
      const rp = resolvePose(r, aspect, ov);
      return [{ r, rp, file: refPath(root, r), time: gameTime(r, timeFlag), weather: gameWeather(r, weatherFlag) }];
    } catch (e) { if (ids.length) throw e; log(`skipping ${(e as Error).message}`); return []; }
  });
  if (!plan.length) throw new Error('nothing renderable');
  if (a['dry-run']) {
    console.log(JSON.stringify(plan.map(({ r, rp, time, weather }) => ({ id: r.id, pose: rp.pose, camera: gameCamera(rp.pose, (r.width ?? 3) / (r.height ?? 2)), time, weather, warnings: rp.warnings })), null, 2));
    return;
  }

  const dir = outDir('match', a.out), limit = a.size ? parseSize(a.size) : num(a.px, 1280), rep: Report = { tool: 'match', generated: new Date().toISOString(), entries: [] };
  if (!ids.length) plan.sort((p, q2) => p.time.hour - q2.time.hour || p.rp.pose.x - q2.rp.pose.x || p.rp.pose.z - q2.rp.pose.z);
  await withHarness({ ...browserOptsFromArgs(a), unthrottled: true }, async (h) => {
    rep.gpu = h.renderer; log(`GPU: ${h.renderer}`);
    const cv = await Canvas.open(h);
    const ren = new Renderer(h, { query: q, warmup: num(a.warmup, 20), settleMs: num(a.settle, 30) * 1000, hideHud: ['0', 'false', 'off', 'no'].includes(q.get('hud') ?? '0'), env: extraEnv });
    let n = 0;
    for (const it of plan) {
      const t0 = Date.now(), name = safe(it.r.id + (a.name ? `-${a.name}` : ''));
      try {
        const bytes = fs.readFileSync(it.file), s = await cv.size(bytes), aspect = s.width / s.height;
        const rp = resolvePose(it.r, aspect, ov), want = fitSize(s.width, s.height, limit, !!(a.size || a.px)), size = viewportFor(want.width, want.height, num(a.dpr, 1));
        const out = await ren.render({ pose: rp.pose, aboveGround: rp.aboveGround, ...size, hour: it.time.hour, weather: it.weather });
        rep.systems = out.systems;
        const warnings = [...rp.warnings, ...out.warnings];
        for (const w of warnings) log(`${it.r.id}: ${w}`);
        const rel = `renders/${name}.${ext}`;
        writeOut(path.join(dir, rel), ext === 'png' ? out.image : await cv.encode(await cv.decode(out.image), 'jpeg', 0.93));
        let ref = it.file;
        if (a['copy-refs']) { ref = `refs/${safe(it.r.id)}${path.extname(it.file)}`; writeOut(path.join(dir, ref), bytes); }
        const cam = gameCamera(out.pose, size.width / size.height);
        const e: MatchEntry = { name, id: it.r.id, subject: it.r.subject, confidence: it.r.poseConfidence ?? 'none', ...size, ref, refUrl: it.r.url ?? undefined, render: rel,
          caption: captionFor(it.r, a, poseLine(out.pose, aspect, `${fmtHour(it.time.hour)} ${it.weather}`), warnings),
          pose: out.pose, camera: cam, time: it.time, weather: it.weather, projErrorPx: out.projErrorPx, warnings };
        await composeEntry(cv, dir, e, bytes, out.image, co, a);
        rep.entries.push(e);
        log(`[${++n}/${plan.length}] ${name} ${size.width}x${size.height}${e.hints ? ` edge hint ${e.hints.edgeAlignment}` : ''} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      } catch (err) {
        if (/crashed|closed|failed to start|WebGL context lost/.test(String(err)) || plan.length === 1) throw err;
        n++; log(`failed ${name}: ${(err as Error).message}`); process.exitCode = 1;
      }
    }
    await ren.close();
    if (!ids.length) { const order = new Map(sel.map((r, i) => [r.id, i])); rep.entries.sort((p, q2) => order.get(p.id)! - order.get(q2.id)!); }
    await finish(cv, dir, rep, a, !!a.merge);
  });
}

async function cmdCompose(a: Args) {
  const co = composeOpts(a);
  if (!co.panels.length) throw new Error('nothing to compose');
  let lib: { root: string; recs: RefRecord[] } | undefined;
  const library = () => { if (!lib) { const root = resolveRoot(a.refs); lib = { root, recs: loadRefs(root, log, 500) }; } return lib; };
  type Job = { name: string; ref: string; render: string; rec?: RefRecord };
  const jobs: Job[] = [];
  const lookup = (id: string) => { try { return library().recs.find((r) => r.id === id); } catch (e) { if (a.refs || process.env.EVAL_REFS) throw e; return undefined; } };
  if (a.renders) {
    const { root, recs } = library(), have = imagesIn(a.renders);
    const pool = a._.length > 1 ? byIds(recs, a._.slice(1)) : filterRefs(recs, filterFromArgs(a));
    for (const r of limitTo(pool.filter((r) => have.has(safe(r.id))), a)) jobs.push({ name: safe(r.id), ref: refPath(root, r), render: path.resolve(have.get(safe(r.id))!), rec: r });
  } else if (a.ref && a.render) {
    if (isDir(a.ref) && isDir(a.render)) {
      const rs = imagesIn(a.render);
      for (const [k, f] of imagesIn(a.ref)) {
        if (!rs.has(k)) { log(`no render for ${k}`); continue; }
        jobs.push({ name: k, ref: path.resolve(f), render: path.resolve(rs.get(k)!), rec: lookup(k) });
      }
      jobs.splice(num(a.limit, Infinity));
    } else {
      let ref = path.resolve(a.ref), rec: RefRecord | undefined;
      if (!fs.existsSync(ref)) { const { root, recs } = library(); rec = byIds(recs, [a.ref])[0]; ref = refPath(root, rec); }
      else rec = lookup(path.basename(ref).replace(IMG, ''));
      if (!fs.existsSync(a.render)) throw new Error(`${a.render} not found`);
      jobs.push({ name: safe(rec?.id ?? path.basename(a.render).replace(IMG, '')), ref, render: path.resolve(a.render), rec });
    }
  } else throw new Error('compose needs --ref and --render (files, dirs, or a ref id), or --renders DIR');
  if (!jobs.length) throw new Error('no matching image pairs found');
  for (const j of jobs) if (j.rec && isInternal(j.rec) && !a.internal) throw new Error(`${j.rec.id} is tagged internal-only; add --internal to use it`);
  const dir = outDir('match', a.out), rep: Report = { tool: 'match', generated: new Date().toISOString(), entries: [] };
  await withCanvas(a, async (cv) => {
    for (const j of jobs) {
      const rb = fs.readFileSync(j.ref), gb = fs.readFileSync(j.render), s = await cv.size(gb);
      const name = safe(j.name + (a.name ? `-${a.name}` : ''));
      const caption: Caption = j.rec ? captionFor(j.rec, a, `render: ${path.basename(j.render)}`) : { id: name, subject: a.caption, detail: `ref: ${path.basename(j.ref)}  ·  render: ${path.basename(j.render)}`, credit: a.credit, labels: labelsFrom(a) };
      const e: MatchEntry = { name, id: j.rec?.id ?? name, subject: j.rec?.subject, confidence: caption.confidence, caption, ...s, ref: j.ref, refUrl: j.rec?.url ?? undefined, render: j.render, warnings: [] };
      await composeEntry(cv, dir, e, rb, gb, co, a);
      rep.entries.push(e);
      if (e.hints && jobs.length === 1) log(`hints (rough): ${JSON.stringify(e.hints)}`);
    }
    await finish(cv, dir, rep, a, !!a.merge);
  });
}

async function cmdShow(a: Args, root: string, recs: RefRecord[]) {
  const ov = overridesFrom(a);
  const out = byIds(recs, a._.slice(1)).map((r) => {
    const aspect = (r.width ?? 3) / (r.height ?? 2);
    let derived = {};
    try { const rp = resolvePose(r, aspect, ov); derived = { pose: rp.pose, camera: gameCamera(rp.pose, aspect), warnings: rp.warnings }; } catch (e) { derived = { warnings: [(e as Error).message] }; }
    return { record: r, path: refPath(root, r), credit: credit(r), ...derived, time: gameTime(r, a.time), weather: gameWeather(r, a.weather) };
  });
  if (!out.length) throw new Error('show needs a ref id');
  console.log(JSON.stringify(out.length === 1 ? out[0] : out, null, 2));
}

async function cmdSheet(a: Args) {
  const dirs = a._.length > 1 ? a._.slice(1) : ['out/eval/match'];
  const items = dirs.flatMap((d) => {
    const file = isDir(d) ? reportFile(d) : d;
    if (!fs.existsSync(file)) throw new Error(`${file} not found`);
    const dir = path.resolve(path.dirname(file));
    return readJson<Report>(file).entries.map((e) => ({ dir, e }));
  }).slice(0, num(a.limit, Infinity));
  if (!items.length) throw new Error('no matches recorded');
  const out = path.resolve(a.sheet ?? path.join(outDir('match', a.out), `index${a.cell && a.cell !== 'side' ? `-${a.cell}` : ''}.${extOf(a)}`));
  await withCanvas(a, async (cv) => { for (const f of await writeIndex(cv, items, out, a, a.caption ?? `${items.length} matched views`)) console.log(f); });
}

const cmd: EvalCommand = {
  summary: 'Match reference photos: render from the same camera and compose comparison sheets',
  usage,
  async run(argv) {
    const a = parseArgs(argv, { bools: BOOLS, known: FLAGS, alias: { conf: 'confidence' } });
    const sub = a._[0];
    if (!sub) { console.log(usage); return 2; }
    if (!['list', 'show', 'render', 'compose', 'sheet'].includes(sub)) throw new Error(`unknown subcommand '${sub}' (list, show, render, compose, sheet)`);
    for (const g of [a.refs, a.ref]) {
      if (!g) continue;
      const abs = path.resolve(g), real = fs.existsSync(abs) ? fs.realpathSync(abs) : abs;
      if (looksHoldout(abs) || looksHoldout(real)) {
        if (!a['unblind-holdout']) throw new Error(`${g} looks like holdout data, reserved for final evaluation; add --unblind-holdout if that is intended`);
        a.out ??= 'out/eval/match-holdout';
      }
    }
    if (sub === 'compose') return cmdCompose(a);
    if (sub === 'sheet') return cmdSheet(a);
    const root = resolveRoot(a.refs), recs = loadRefs(root, log, 500);
    if (sub === 'list') return cmdList(a, root, recs);
    if (sub === 'show') return cmdShow(a, root, recs);
    return cmdRender(a, root, recs);
  },
};
export default cmd;
