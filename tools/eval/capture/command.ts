import fs from 'node:fs';
import path from 'node:path';
import { outDir, log, num, type Args, type EvalCommand } from '../lib/args';
import { BROWSER_BOOLS, BROWSER_FLAGS, BROWSER_USAGE, browserOptsFromArgs, queryFromArgs, withHarness } from '../lib/browser';
import { PATH_USAGE } from '../lib/campath';
import { ffmpegPath } from '../lib/ffmpeg';
import { isImage } from './compose';
import { captureShots, captureStill, checkQuery, compare, contactSheet, diffImages, recordVideo, type Still } from './record';
import { even, flag, frameCount, parseCaptureArgs, parseInput, parseShots, expandMatrix, jsonArg, fillDefaults, queryObject, parseTeleport, type Axis, type Shot } from './spec';

const COMMON = [...BROWSER_FLAGS, 'out', 'warmup', 'teleport', 'follow', 'before', 'input'];
const COMMON_B = [...BROWSER_BOOLS, 'meta', 'allow-errors', 'focus-camera'];
const STILL = [...COMMON, 'at', 'shots', 'matrix', 'outdir', 'format', 'jpeg'];
const FLAGS: Record<string, { known: string[]; bools: string[] }> = {
  still: { known: STILL, bools: [...COMMON_B, 'fresh'] },
  video: { known: [...COMMON, 'fps', 'seconds', 'start', 'at', 'path', 'speed', 'crf', 'max-mb', 'preset', 'settle-every', 'frames', 'readback', 'step'], bools: [...COMMON_B, 'lossless', 'hash'] },
  sheet: { known: [...STILL, 'path', 'speed', 'samples', 'seconds', 'cols', 'cell', 'title', 'keep'], bools: [...COMMON_B, 'fresh', 'no-labels'] },
  diff: { known: ['out'], bools: [] },
  compare: { known: ['out', 'stack', 'labels', 'label-a', 'label-b', 'height', 'width', 'crf', 'max-mb', 'fps', 'jpeg'], bools: ['shortest'] },
};

const usage = `
node tools/eval/cli.mjs capture <still|video|sheet|compare|diff> [options]

still   one frame, or a batch
  --out F.png|F.jpg        (default out/eval/capture/still.jpg)
  --at SEC                 advance the sim first      --warmup N   extra renders before the grab (10)
  --teleport S|x,z|x,y,z[,heading]    --follow KART   --before 'JS'
  --shots F.json           batch: [{"name":"a","cam":"x,y,z,tx,ty,tz","time":"dusk", ...}]
  --matrix K=a,b;K2=c,d    sweep (or repeat a flag: --time dawn --time night; ranges at=0:60:15; | for cameras)
  --outdir DIR --format jpg|png --jpeg 92 --meta (JSON sidecar) --fresh (reload per shot)

video   fixed-step H.264 mp4. With no --path/--cam/--view/--input: chase camera + autoplay
  --fps 30|60 (30)  --seconds N (path or input length, else 6)  --start SEC
  ${PATH_USAGE}
  --speed M/S (track paths)   --settle-every N (frames; default once a second on paths, 0 = off)
  --crf 20  --max-mb N  --preset medium   --frames DIR (also save PNG frames)
  --input F.json           [{"t":0,"throttle":1},{"t":2,"steer":1,"drift":true}] or [{"hold":2,"throttle":1}, ...]
  --readback auto|raw|screenshot  --lossless  --hash  --step 'JS' (per frame: t, i, dt)

sheet   contact sheet from --shots, --matrix, --path P --samples N, --samples N --seconds T, or image files
  --cols N --cell PX --title TEXT --no-labels --keep DIR --out F.jpg|F.png

compare A B  labelled side-by-side of two stills or clips
  --labels 'before,after' | --label-a X --label-b Y   --stack h|v   --height PX (--width for v)
  --crf --max-mb --fps --shortest --out F

diff A B   pixel difference of two images; --out F.png writes an 8x amplified map

All: --allow-errors (exit 0 despite game errors)  --focus-camera  --no-hud  --autoplay
${BROWSER_USAGE}`;

const opt = (v: unknown) => (v === undefined ? undefined : num(v, 0));
const stem = (f: string) => path.parse(f).name;

function reportErrors(a: Args, errs: string[]) {
  const u = [...new Set(errs)];
  if (!u.length) return 0;
  log(`${u.length} game error(s) during capture:`);
  for (const e of u.slice(0, 20)) console.error(`  - ${e}`);
  if (u.length > 20) console.error(`  ... and ${u.length - 20} more`);
  if (a['allow-errors']) return 0;
  log('output was written; pass --allow-errors to ignore these');
  return 1;
}

function fmt(a: Args): 'png' | 'jpeg' {
  if (a.format === undefined) return a.out && /\.png$/i.test(a.out) && a._[0] === 'still' ? 'png' : 'jpeg';
  if (!['png', 'jpg', 'jpeg'].includes(a.format)) throw new Error('--format must be jpg or png');
  return a.format === 'png' ? 'png' : 'jpeg';
}
const inputOf = (a: Args) => (a.input ? parseInput(jsonArg<any>(a.input)) : undefined);
const setupOf = (a: Args) => ({ at: opt(a.at), teleport: parseTeleport(a.teleport), follow: opt(a.follow), warmup: opt(a.warmup), before: a.before as string | undefined });

function shotList(a: Args, multi: Map<string, string[]>, axes: Axis[]): Shot[] {
  const files = multi.get('shots') ?? [];
  return expandMatrix(files.length ? files.flatMap((f) => parseShots(jsonArg(f))) : [{}], axes);
}

async function batch(a: Args, shots: Shot[], dir: string | undefined, extra: { path?: string; samples?: number; format?: 'png' | 'jpeg' } = {}): Promise<Still[]> {
  const { at, teleport, follow, warmup, before } = setupOf(a);
  const defaults: Shot = {};
  for (const [k, v] of Object.entries({ at, teleport, follow, before })) if (v !== undefined) defaults[k] = v;
  const bo = browserOptsFromArgs(a, a._[0] === 'sheet' ? '1280x720' : '1600x900');
  return withHarness(bo, (h) => captureShots(h, shots.map((s) => ({ ...defaults, ...s })), {
    query: queryObject(queryFromArgs(a)), dir, format: fmt(a), quality: opt(a.jpeg), meta: !!a.meta, warmup, fresh: !!a.fresh, input: inputOf(a), root: bo.root,
    focusCamera: a['focus-camera'], ...(extra.path ? { duration: opt(a.seconds), speed: opt(a.speed), fov: opt(a.fov) } : {}), ...extra,
    onShot: (_s, i, n) => { if (n > 10 && (i + 1) % 10 === 0) log(`${i + 1}/${n} shots`); },
  }));
}

async function still(a: Args, axes: Axis[], multi: Map<string, string[]>) {
  const format = fmt(a);
  if (a.shots || axes.length || a.outdir) {
    if (a.out) throw new Error('use --outdir for batches');
    const r = await batch(a, shotList(a, multi, axes), a.outdir ?? outDir('capture/stills'));
    for (const s of r) console.log(s.file);
    return reportErrors(a, r.flatMap((s) => s.errors));
  }
  const out = a.out ?? path.join(outDir('capture'), `still.${format === 'png' ? 'png' : 'jpg'}`);
  if (!/\.(png|jpe?g)$/i.test(out)) throw new Error('--out must end in .png or .jpg');
  const st = setupOf(a), input = inputOf(a), q0 = queryObject(queryFromArgs(a));
  if (st.at !== undefined && st.at < 0) throw new Error('--at must be >= 0');
  checkQuery(q0);
  const q = fillDefaults(q0, { moving: (st.at ?? 0) > 0, fixed: !!(q0.cam || q0.view), scripted: !!input });
  const bo = browserOptsFromArgs(a);
  const r = await withHarness(bo, async (h) => captureStill(await h.open({ query: q }), { ...st, hud: flag(q.hud), input, out, meta: !!a.meta, quality: opt(a.jpeg), harness: h, root: bo.root, focusCamera: a['focus-camera'] }));
  console.log(out);
  return reportErrors(a, r.errors);
}

async function video(a: Args) {
  const out = a.out ?? path.join(outDir('capture'), 'clip.mp4');
  if (!/\.mp4$/i.test(out)) throw new Error('--out must end in .mp4');
  const fps = num(a.fps, 30), seconds = opt(a.seconds);
  frameCount(seconds ?? 1, fps);
  const readback = a.readback ?? 'auto';
  if (!['auto', 'raw', 'screenshot'].includes(readback)) throw new Error('--readback must be auto, raw or screenshot');
  ffmpegPath();
  const input = inputOf(a), q0 = queryObject(queryFromArgs(a));
  checkQuery(q0);
  const start = num(a.start ?? a.at, 0);
  if (start < 0) throw new Error('--start must be >= 0');
  const q = fillDefaults(q0, { moving: true, fixed: !!(q0.cam || q0.view || a.path) && a.follow === undefined, scripted: !!input, spectate: !!a.path && !/^track(:|$)/.test(a.path) });
  const bo = { ...browserOptsFromArgs(a, '1280x720'), unthrottled: true };
  bo.width = even(bo.width!); bo.height = even(bo.height!);
  const maxMb = opt(a['max-mb']), crf = opt(a.crf);
  const { teleport, follow, warmup, before } = setupOf(a);
  const r = await withHarness(bo, async (h) => recordVideo(await h.open({ query: q }), {
    out, fps, seconds, start, path: a.path, speed: opt(a.speed), fov: a.path ? opt(a.fov) : undefined, input, crf, maxMb, preset: a.preset,
    settleEvery: opt(a['settle-every']), framesDir: a.frames, readback, lossless: !!a.lossless, hash: !!a.hash, step: a.step, meta: !!a.meta,
    teleport, follow, warmup, before, hud: flag(q.hud), focusCamera: a['focus-camera'], harness: h, root: bo.root,
  }));
  log(`${r.frames} frames @ ${r.fps} fps, ${r.width}x${r.height}, ${(r.bytes / 1e6).toFixed(2)} MB, ${r.readback} readback, ${r.msPerFrame} ms/frame`);
  if (r.hash) log(`hash ${r.hash}`);
  console.log(out);
  return reportErrors(a, r.errors);
}

async function sheet(a: Args, axes: Axis[], multi: Map<string, string[]>) {
  const out = a.out ?? path.join(outDir('capture'), 'sheet.jpg');
  if (!/\.(png|jpe?g)$/i.test(out)) throw new Error('--out must end in .png or .jpg');
  const so = { out, cols: opt(a.cols), cell: opt(a.cell), title: a.title, labels: !a['no-labels'], quality: opt(a.jpeg) };
  const files = a._.slice(1).flatMap((f) => {
    if (!fs.existsSync(f)) throw new Error(`file not found: ${f}`);
    return fs.statSync(f).isDirectory() ? fs.readdirSync(f).filter(isImage).sort().map((x) => path.join(f, x)) : [f];
  });
  if (files.some((f) => path.resolve(f) === path.resolve(out))) throw new Error(`--out ${out} is also an input`);
  if (files.length) { await contactSheet(files.map((f) => ({ data: f, label: stem(f) })), so); console.log(out); return 0; }
  const n = opt(a.samples);
  const keep = a.keep ? { format: fmt(a) } : { format: 'png' as const };
  let r: Still[];
  if (a.path) {
    if (a.shots || axes.length) throw new Error('use either --path or --shots/--matrix');
    r = await batch(a, [], a.keep, { path: a.path, samples: n ?? 12, ...keep });
  } else {
    let shots = shotList(a, multi, axes);
    if (!a.shots && !axes.length) {
      const k = n ?? 12, span = num(a.seconds, 30), t0 = num(a.at, 0);
      if (!(k >= 1) || !(span > 0)) throw new Error('--samples and --seconds must be positive');
      shots = Array.from({ length: k }, (_, i) => { const t = +(t0 + (k > 1 ? (span * i) / (k - 1) : 0)).toFixed(3); return { name: `t${t}`, label: `t=${t.toFixed(1)}s`, at: t }; });
    }
    r = await batch(a, shots, a.keep, keep);
  }
  await contactSheet(r, so);
  console.log(out);
  return reportErrors(a, r.flatMap((s) => s.errors));
}

function pair(a: Args): [string, string] {
  if (a._.length !== 3) throw new Error(`capture ${a._[0]} needs two input files`);
  if (a.out && a._.slice(1).some((f) => path.resolve(f) === path.resolve(a.out))) throw new Error(`--out ${a.out} is also an input`);
  return [a._[1], a._[2]];
}

async function cmp(a: Args) {
  const [x, y] = pair(a);
  const stack = ({ h: 'h', hstack: 'h', v: 'v', vstack: 'v' } as Record<string, 'h' | 'v'>)[a.stack ?? 'h'];
  if (!stack) throw new Error('--stack must be h or v');
  const ls: string[] = a.labels !== undefined ? String(a.labels).split(String(a.labels).includes('|') ? '|' : ',') : [];
  const def = (f: string, d: string) => (stem(x) !== stem(y) ? stem(f) : d);
  const out = a.out ?? path.join(outDir('capture'), isImage(x) ? 'compare.jpg' : 'compare.mp4');
  await compare(x, y, { out, stack, labels: [a['label-a'] ?? ls[0] ?? def(x, 'A'), a['label-b'] ?? ls[1] ?? def(y, 'B')], edge: opt(stack === 'h' ? a.height : a.width),
    crf: opt(a.crf), maxMb: opt(a['max-mb']), fps: opt(a.fps), shortest: !!a.shortest, quality: opt(a.jpeg) });
  console.log(out);
}

function diff(a: Args) {
  const d = diffImages(...pair(a), a.out);
  console.log(JSON.stringify(d));
}

export default {
  summary: 'Capture stills, fixed-step video, contact sheets and side-by-side comparisons',
  usage,
  async run(argv) {
    const cmd = argv[0], f = FLAGS[cmd];
    if (!f || !Object.hasOwn(FLAGS, cmd)) throw new Error(`expected one of ${Object.keys(FLAGS).join(', ')} (see capture --help)`);
    const { args, axes, multi } = parseCaptureArgs(argv, { ...f, sweep: cmd === 'still' || cmd === 'sheet' });
    if (['still', 'video'].includes(cmd) && args._.length > 1) throw new Error(`unexpected argument '${args._[1]}'`);
    switch (cmd) {
      case 'still': return still(args, axes, multi);
      case 'video': return video(args);
      case 'sheet': return sheet(args, axes, multi);
      case 'compare': return cmp(args);
      default: return diff(args);
    }
  },
} satisfies EvalCommand;
