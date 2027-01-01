// Reusable capture API for eval tools. See README.md in this folder.
//
//   const shots = await withHarness({ width: 1280, height: 720, unthrottled: true }, (h) => captureShots(h, [{ cam: [0, 50, 0, 0, 0, -100] }]));
//   await recordVideo(session, { out: 'clip.mp4', seconds: 5, path });
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { execFileSync } from 'node:child_process';
import type { Vec3 } from '../../../src/core/math';
import type { CameraPose } from '../../../src/core/world-types';
import { parseCam, parseTime, parseWeather } from '../../../src/core/params';
import { QUALITY_TIERS } from '../../../src/core/quality';
import { SIM_HZ } from '../../../src/sim/types';
import { ROOT, log, writeOut } from '../lib/args';
import { isContextLost, openOnce, retryOnLoss, type Harness, type Session } from '../lib/browser';
import { resolvePath, type CamPath } from '../lib/campath';
import { ffmpegPath } from '../lib/ffmpeg';
import { startEncoder } from './encode';
import { installDriver, type FramePlan, type SetupPlan } from './page';
import { batchLoad, even, flag, frameCount, loadKey, normCam, parseInput, parseTeleport, planShots, queryObject, sampleTimes, ticksAt, type CamSpec, type InputScript, type PlannedShot, type Query, type Shot, type TeleportSpec } from './spec';

export { contactSheet, compare, diffImages, type Tile, type SheetOpts, type CompareOpts } from './compose';
export { startEncoder, probe, countFrames, type EncodeOpts } from './encode';
export { parseInput, parseShots, parseMatrix, expandMatrix, planShots, type Shot, type InputScript } from './spec';

export interface DriverState {
  time: number; renderTime?: number; frame?: number; quality?: string; hud: boolean;
  camera: { pos: number[]; dir: number[]; fov: number; lat: number; lon: number; bearingDeg: number; pose: CameraPose | null; pinned: boolean; aspect?: number };
  env: Record<string, any>; perf: Record<string, any>; errors: string[];
  race: null | { track: string; mode: string; focus: number; tick: number; time: number; status: any; kart: any; trackLength?: number };
}

export const captureState = (s: Session): Promise<DriverState> => s.eval(() => (window as any).__evalCapture.state());

/** How a shot or clip is staged. */
export interface Setup {
  cam?: CamSpec | null; fov?: number; view?: string;
  time?: string | number; weather?: string; env?: Record<string, unknown>;
  hud?: boolean;
  /** Absolute seconds on this session's capture timeline. */
  at?: number;
  teleport?: TeleportSpec; follow?: number;
  warmup?: number; before?: string;
  /** Move the streaming and shadow focus with a pinned camera while a race is loaded. */
  focusCamera?: boolean;
}

const toScript = (i: InputScript | object | undefined): InputScript | undefined => (!i ? undefined : (i as InputScript).events && typeof (i as InputScript).ticks === 'number' ? (i as InputScript) : parseInput(i));

async function install(s: Session, input?: InputScript, step?: string): Promise<number> {
  return s.eval(installDriver, { hz: SIM_HZ, inputs: input ? input.events : null, step });
}

async function stage(s: Session, o: Setup, extra: Partial<SetupPlan> = {}): Promise<number> {
  const plan: SetupPlan = { cam: normCam(o.cam), fov: o.fov, view: o.view, time: o.time === undefined ? undefined : String(o.time), weather: o.weather,
    env: o.env, hud: o.hud, tick: Math.round((o.at ?? 0) * SIM_HZ), teleport: parseTeleport(o.teleport), follow: o.follow, warmup: o.warmup ?? 10, before: o.before, focusCamera: !!o.focusCamera, ...extra };
  return s.eval((p) => (window as any).__evalCapture.setup(p) as Promise<number>, JSON.parse(JSON.stringify(plan)));
}

/** Stage a session. The first call may install scripted input. */
export async function setupCapture(s: Session, o: Setup & { input?: InputScript | object } = {}) { await install(s, toScript(o.input)); await stage(s, o); await s.checkContext?.(); return captureState(s); }

/** Deduplicated game, page and console errors of a session. */
export async function gameErrors(s: Session, known?: string[]): Promise<string[]> {
  const own = known ?? await s.eval(() => ((window as any).__game.app?.errors ?? window.__game.getState?.().errors ?? []).map((e: any) => (typeof e === 'string' ? e : `[${e.source}] ${e.message}`))).catch(() => [] as string[]);
  const out = [...new Set<string>(own)];
  const msgs = out.map((e) => e.replace(/^\[[^\]]*\] /, '')).filter((m) => m.length > 3);
  for (const e of s.errors) {
    const line = e.split('\n')[0];
    if (!out.includes(line) && !msgs.some((m) => e.includes(m))) out.push(line);
  }
  return out;
}

const gits = new Map<string, { commit: string | null; branch: string | null; dirty: boolean | null }>();
function gitInfo(root = ROOT) {
  const hit = gits.get(root); if (hit) return hit;
  const git = (...a: string[]) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
  const st = git('status', '--porcelain', '--untracked-files=no');
  const g = { commit: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty: st === null ? null : st.length > 0 };
  gits.set(root, g);
  return g;
}
const isSidecar = (f: string) => { if (!fs.existsSync(f)) return true; try { return typeof JSON.parse(fs.readFileSync(f, 'utf8'))?.capturedAt === 'string'; } catch { return false; } };
/** Sidecar next to the output. Never takes the place of an unrelated JSON, such as the camera path used. */
export function metaPath(file: string) {
  const f = file.replace(/\.[^./\\]+$/, '.json');
  return isSidecar(f) ? f : file + '.meta.json';
}

function baseMeta(s: Session, st: DriverState, o: { harness?: Harness; root?: string } = {}) {
  const url = new URL(s.page.url());
  return { git: gitInfo(o.root), capturedAt: new Date().toISOString(), query: queryObject(url.search), width: s.width, height: s.height, renderer: o.harness?.renderer ?? null, ...st };
}

/** Warn about values the engine would silently ignore. */
export function checkQuery(q: Record<string, string | undefined>) {
  if (q.standalone) throw new Error('standalone modules have no window.__game; capture needs the main game (drop --query standalone=...)');
  if (q.time && parseTime(q.time) === undefined) log(`warning: unrecognised time '${q.time}'`);
  if (q.weather && !parseWeather(q.weather)) log(`warning: unrecognised weather '${q.weather}'`);
  if (q.quality && !(QUALITY_TIERS as string[]).includes(q.quality)) log(`warning: unrecognised quality '${q.quality}'`);
  if (q.cam && !parseCam(q.cam)) log(`warning: unrecognised cam '${q.cam}'`);
}

// ---------- stills ----------
export interface StillOpts extends Setup { out?: string; meta?: boolean; quality?: number; format?: 'png' | 'jpeg'; harness?: Harness; root?: string; input?: InputScript | object }
export interface Still { name: string; label: string; file?: string; data: Buffer; meta: ReturnType<typeof baseMeta> & { ms: number; name: string }; errors: string[] }

const fmtOf = (f?: string, d: 'png' | 'jpeg' = 'jpeg') => {
  if (!f) return d;
  if (!/\.(png|jpe?g)$/i.test(f)) throw new Error(`output must end in .png or .jpg: ${f}`);
  return /\.png$/i.test(f) ? 'png' : 'jpeg';
};

async function grabStill(s: Session, name: string, label: string, o: StillOpts, t0: number, more: object = {}): Promise<Still> {
  const data = await s.shot(fmtOf(o.out, o.format), o.quality ?? 92);
  const st = await captureState(s);
  const errors = await gameErrors(s, st.errors);
  const meta = { name, ...baseMeta(s, st, o), ...more, errors, ms: Date.now() - t0 };
  if (o.out) { writeOut(o.out, data); if (o.meta) writeOut(metaPath(o.out), meta); }
  return { name, label, file: o.out, data, meta, errors };
}

/** Capture one still from an open session. */
export async function captureStill(s: Session, o: StillOpts = {}): Promise<Still> {
  return s.recover ? s.recover(() => stillOnce(s, o)) : stillOnce(s, o);
}

async function stillOnce(s: Session, o: StillOpts): Promise<Still> {
  fmtOf(o.out);
  const t0 = Date.now();
  await install(s, toScript(o.input));
  await stage(s, o);
  return grabStill(s, o.out ? path.parse(o.out).name : 'still', '', o, t0);
}

/** Absolute path or spec -> CamPath, using the session's track for `track` paths. */
export const sessionPath = (s: Session, spec: string, o: { duration?: number; speed?: number; fov?: number } = {}) =>
  resolvePath(spec, { ...o, outline: () => s.eval(() => (window.__game.outline?.(5)?.[0]?.center ?? null) as Vec3[] | null) });

export interface BatchOpts {
  /** Base game URL params. */
  query?: Query;
  /** Write <dir>/<name>.<ext>; omit to keep images in memory. */
  dir?: string; format?: 'png' | 'jpeg'; quality?: number; meta?: boolean;
  warmup?: number; input?: InputScript | object;
  /** Reload the page for every shot. */
  fresh?: boolean;
  /** Sample N poses along this path (replaces `shots`). */
  path?: string | CamPath; samples?: number; duration?: number; speed?: number; fov?: number;
  focusCamera?: boolean;
  root?: string;
  onShot?: (s: Still, i: number, n: number) => void;
}

/** Capture many stills, reusing one page for consecutive shots that share load params. */
export async function captureShots(h: Harness, shots: Shot[], o: BatchOpts = {}): Promise<Still[]> {
  const input = toScript(o.input), baseQ = queryObject(o.query);
  const n = o.path ? sampleTimes(o.samples ?? 12, 1).length : shots.length;
  const list: Shot[] = o.path ? Array.from({ length: n }, () => ({})) : shots;
  const planned = planShots(list, { query: baseQ }, o.warmup ?? 10);
  const trackPath = typeof o.path === 'string' && /^track(:|$)/.test(o.path);
  const moving = planned.some((p) => p.at > 0);
  const groups = planned.map((p) => batchLoad(p, { moving, scripted: !!input, spectate: !!o.path && !trackPath }));
  // Plain camera shots next to landmark views belong in the same spectated city.
  const spectated = new Set(planned.flatMap((p, i) => (p.view !== undefined && groups[i].mode === 'spectate' ? [loadKey(p.load)] : [])));
  if (spectated.size && !moving && !input) planned.forEach((p, i) => {
    if (p.cam && p.follow === undefined && p.teleport === undefined && spectated.has(loadKey(groups[i]))) groups[i].mode = 'spectate';
  });
  const ext = o.format === 'png' ? 'png' : 'jpg';
  const res: Still[] = [];
  let s: Session | null = null, key = '', last = 0, tele: string | undefined, times: number[] = [];
  try {
    for (let i = 0; i < planned.length; i++) {
      const t0 = Date.now();
      const p: PlannedShot = planned[i];
      checkQuery({ ...p.load, time: p.time, weather: p.weather });
      const tp = p.teleport === undefined ? undefined : JSON.stringify([p.teleport, p.follow, p.at]);
      const dirty = tele !== undefined && tp !== tele && (p.at !== last || !tp);
      if (!s || o.fresh || loadKey(groups[i]) !== key || p.at < last || dirty) {
        await s?.close(); s = null;
        key = loadKey(groups[i]); last = 0; tele = undefined;
        s = await openOnce(h, { query: groups[i] });
        await install(s, input);
        if (o.path) {
          const cp = typeof o.path === 'string' ? await sessionPath(s, o.path, { duration: o.duration, speed: o.speed, fov: o.fov }) : o.path;
          const a = cp.at(0).pos, b = cp.at(cp.duration).pos;
          times = sampleTimes(n, cp.duration, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1);
          for (const [j, t] of times.entries()) Object.assign(planned[j], { cam: cp.at(t), label: `t=${t.toFixed(1)}s  (${Math.round(cp.at(t).pos.x)}, ${Math.round(cp.at(t).pos.z)})`, name: `path-${String(j + 1).padStart(2, '0')}` });
        }
      }
      let reuseTele = tp !== undefined && tp === tele;
      const r = await retryOnLoss(async () => {
        await stage(s!, { ...p, focusCamera: o.focusCamera ?? !!o.path, teleport: reuseTele ? undefined : p.teleport }, { reset: true });
        last = p.at; tele = tp;
        return grabStill(s!, p.name, p.label, { out: o.dir && path.join(o.dir, `${p.name}.${ext}`), format: o.format, quality: o.quality, meta: o.meta, harness: h, root: o.root }, t0, { shot: { ...p, load: groups[i] } });
      }, async () => {
        await s?.close(); s = null; reuseTele = false;
        s = await h.open({ query: groups[i] });
        await install(s, input);
      }, p.name);
      res.push(r); o.onShot?.(r, i, planned.length);
    }
  } finally { await s?.close(); }
  return res;
}

// ---------- video ----------
export interface VideoOpts extends Omit<Setup, 'at'> {
  out: string;
  /** Seconds advanced before recording. */
  start?: number;
  fps?: number;
  /** Defaults to the path or input length, else 6 s. */
  seconds?: number;
  /** Camera path or --path spec. */
  path?: CamPath | string;
  speed?: number;
  /** Per-frame camera callback (t in clip seconds). null keeps the current camera. */
  camera?: (t: number, i: number) => CameraPose | null | undefined;
  input?: InputScript | object;
  crf?: number; maxMb?: number; preset?: string;
  /** Settle streaming every N frames (default one second when a camera path is used, else off). */
  settleEvery?: number;
  framesDir?: string;
  readback?: 'auto' | 'raw' | 'screenshot';
  /** Use PNG screenshots. */
  lossless?: boolean;
  hash?: boolean; meta?: boolean; harness?: Harness; root?: string;
  /** JS expression run in the page before each frame; t, i, dt in scope. */
  step?: string;
  /** Node-side hook before each frame (i, t). Disables batching. */
  beforeFrame?: (i: number, t: number) => unknown;
  /** Called with each frame's bytes (raw bottom-up RGBA or encoded image). */
  onFrame?: (data: Buffer, i: number) => unknown;
}

export interface VideoResult {
  file: string; frames: number; fps: number; seconds: number; width: number; height: number; bytes: number;
  readback: 'raw' | 'png' | 'jpeg'; msPerFrame: number; refit: boolean; hash?: string; errors: string[];
}

async function rawSink(onData: (b: Buffer) => Promise<void>) {
  let failure: unknown;
  const srv = http.createServer((q, r) => {
    const parts: Buffer[] = [];
    q.on('data', (d) => parts.push(d));
    q.on('end', async () => {
      if (q.method === 'POST' && !failure) try { await onData(Buffer.concat(parts)); } catch (e) { failure = e; }
      r.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-private-network': 'true' }); r.end();
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/frame`, check() { if (failure) throw failure; }, close() { srv.closeAllConnections(); srv.close(); } };
}

/** Record a fixed-timestep clip from an open session. Frame i shows the state after the i-th step of 1/fps. */
export async function recordVideo(s: Session, o: VideoOpts): Promise<VideoResult> {
  ffmpegPath();
  const fps = o.fps ?? 30, input = toScript(o.input);
  const t00 = await install(s, input, o.step);
  const start = t00 + Math.round((o.start ?? 0) * SIM_HZ);
  const cp = typeof o.path === 'string' ? await sessionPath(s, o.path, { duration: o.seconds, speed: o.speed, fov: o.fov }) : o.path;
  const seconds = o.seconds ?? cp?.duration ?? (input && input.ticks > start ? (input.ticks - start) / SIM_HZ : 6);
  const n = frameCount(seconds, fps);
  const camAt = o.camera ?? (cp ? (t: number) => cp.at(t) : undefined);
  const every = o.settleEvery ?? (camAt ? Math.max(1, Math.round(fps)) : 0);
  const first = camAt?.(0, 0);
  await stage(s, { ...o, cam: first ?? o.cam, hud: o.hud ?? (camAt ? flag(new URL(s.page.url()).searchParams.get('hud')) ?? false : undefined), focusCamera: o.focusCamera ?? !!camAt }, { tick: start });

  const mode = o.readback ?? 'auto';
  const width = even(s.width), height = even(s.height);
  const hash = o.hash ? crypto.createHash('sha256') : undefined;
  let got = 0;
  let enc: ReturnType<typeof startEncoder> | undefined, sink: Awaited<ReturnType<typeof rawSink>> | undefined;
  const feed = async (b: Buffer) => { hash?.update(b); if (o.onFrame) await o.onFrame(b, got); got++; await enc!.write(b); };
  try {
    let src: { width: number; height: number } | null = null;
    if (mode === 'raw' || (mode === 'auto' && !(await s.eval(() => (window as any).__evalCapture.hud())))) {
      sink = await rawSink(async (b) => { if (b.length !== src!.width * src!.height * 4) throw new Error(`bad frame data at frame ${got}`); await feed(b); });
      src = await s.eval((u) => (window as any).__evalCapture.sink(u), sink.url);
      if (!src) { sink.close(); sink = undefined; if (mode === 'raw') throw new Error('raw readback needs a WebGL2 canvas'); }
    }
    const png = !!o.lossless || !!o.framesDir || !!o.hash;
    const readback = src ? 'raw' : png ? 'png' : 'jpeg';
    enc = startEncoder({ out: o.out, width, height, fps, crf: o.crf, maxMb: o.maxMb, preset: o.preset, framesDir: o.framesDir, input: readback === 'raw' ? 'rgba' : png ? 'png' : 'mjpeg', src: src ?? undefined, flip: !!src });
    const plan = (i: number): FramePlan => {
      const f: FramePlan = { k: ticksAt(i + 1, fps) - ticksAt(i, fps) };
      const c = camAt?.(i / fps, i);
      if (c) { f.c = [c.pos.x, c.pos.y, c.pos.z, c.target.x, c.target.y, c.target.z]; const fv = o.fov ?? c.fov; if (fv) f.c.push(fv); }
      if (every > 0 && i > 0 && i % every === 0) f.s = 1;
      return f;
    };
    const batch = sink && !o.beforeFrame ? 8 : 1;
    const t0 = Date.now(); let lastLog = t0, pending: Promise<void> = Promise.resolve();
    for (let i = 0; i < n; i += batch) {
      if (o.beforeFrame) await o.beforeFrame(i, i / fps);
      const f = Array.from({ length: Math.min(batch, n - i) }, (_, j) => plan(i + j));
      try { await s.eval((a) => (window as any).__evalCapture.frames(a), { f, i, fps }); }
      catch (e) { if (isContextLost(e)) throw e; throw new Error(`capture failed near frame ${i}/${n}: ${(e as Error).message}\n${(await gameErrors(s).catch(() => [])).join('\n')}`.trim()); }
      if (sink) { await s.checkContext?.(); sink.check(); if (got !== i + f.length) throw new Error(`lost frames near ${i}`); }
      else {
        const b = await s.shot(png ? 'png' : 'jpeg', 95);
        await pending; pending = feed(b); pending.catch(() => {});
      }
      if (Date.now() - lastLog > 5000) { lastLog = Date.now(); log(`frame ${i + f.length}/${n} (${((lastLog - t0) / (i + f.length)).toFixed(1)} ms/frame)`); }
    }
    await pending;
    await s.checkContext?.();
    const msPerFrame = +((Date.now() - t0) / n).toFixed(1);
    const e = await enc.end();
    const st = await captureState(s);
    const r: VideoResult = { file: o.out, frames: e.frames, fps, seconds: n / fps, width, height, bytes: e.bytes, readback, msPerFrame, refit: e.refit, ...(hash ? { hash: hash.digest('hex') } : {}), errors: await gameErrors(s, st.errors) };
    if (o.meta) writeOut(metaPath(o.out), { ...baseMeta(s, st, o), errors: r.errors, video: { ...r, start: o.start ?? 0, path: typeof o.path === 'string' ? o.path : o.path ? 'custom' : undefined, firstCamera: first ?? undefined, crf: o.crf ?? 20 } });
    return r;
  } catch (e) { enc?.abort(); throw e; }
  finally { if (sink) { sink.close(); await s.eval(() => (window as any).__evalCapture.sink(''), undefined, 3000).catch(() => {}); } }
}
