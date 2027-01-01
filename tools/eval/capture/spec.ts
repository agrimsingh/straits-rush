// Pure parsing and planning for capture: flags, shot lists, sweeps, scripted inputs, timing, layout.
import fs from 'node:fs';
import type { CameraPose } from '../../../src/core/world-types';
import { emptyInput, SIM_HZ, type InputFrame } from '../../../src/sim/types';
import { num, parseArgs, readJson, type Args } from '../lib/args';

type V3 = { x: number; y: number; z: number } | [number, number, number];

/** Anything __game.setCamera accepts, plus {pos, target} with array vectors. */
export type CamSpec = string | number[] | CameraPose | { pos: V3; target: V3; fov?: number } | Record<string, unknown>;
export type TeleportSpec = number | { s: number } | { x: number; y?: number; z: number; heading?: number };
export type Query = string | Record<string, string | number | boolean | undefined>;

/** One still. Unknown keys (track, mode, seed, quality, ...) are game URL params. */
export interface Shot {
  name?: string;
  /** Text under the tile in a contact sheet. Defaults to the name. */
  label?: string;
  /** Pinned camera; null releases the camera. */
  cam?: CamSpec | null;
  fov?: number;
  view?: string;
  time?: string | number;
  weather?: string;
  /** Extra __game.setEnv fields. */
  env?: Record<string, unknown>;
  hud?: boolean | string | number;
  /** Seconds of sim advanced on the capture timeline before the frame. */
  at?: number;
  teleport?: TeleportSpec;
  follow?: number;
  warmup?: number;
  /** JS run in the page before the frame (awaited). */
  before?: string;
  query?: Query;
  [param: string]: unknown;
}

const SHOT_KEYS = new Set(['name', 'label', 'cam', 'fov', 'view', 'time', 'weather', 'env', 'hud', 'at', 'teleport', 'follow', 'warmup', 'before', 'query']);

export interface PlannedShot {
  name: string;
  label: string;
  cam?: CamSpec | null;
  fov?: number;
  view?: string;
  time?: string;
  weather?: string;
  env?: Record<string, unknown>;
  hud?: boolean;
  at: number;
  teleport?: TeleportSpec;
  follow?: number;
  warmup: number;
  before?: string;
  /** Params that require their own page. */
  load: Record<string, string>;
}

export function flag(v: unknown): boolean | undefined {
  if (v === undefined || v === null) return undefined;
  return !['0', 'false', 'off', 'no', ''].includes(String(v).toLowerCase());
}

export function queryObject(q: Query | URLSearchParams | undefined): Record<string, string> {
  if (q === undefined || q === null) return {};
  if (typeof q === 'string') return Object.fromEntries(new URLSearchParams(q.replace(/^\?/, '')));
  if (q instanceof URLSearchParams) return Object.fromEntries(q);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null) out[k] = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
  return out;
}

export const slug = (s: string) => s.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 100) || 'shot';

function nonNeg(v: unknown, name: string, def = 0): number {
  if (v === undefined || v === null) return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a number >= 0 (got '${v}')`);
  return n;
}

function kartIndex(v: unknown): number | undefined {
  if (v === undefined || v === null) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`follow must be a kart index (got '${v}')`);
  return n;
}

/** "400" -> 400; "x,z" | "x,y,z" | "x,y,z,heading" -> position. */
export function parseTeleport(v: unknown): TeleportSpec | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'object') return v as TeleportSpec;
  const n = String(v).split(',').map(Number);
  if (n.some((x) => !Number.isFinite(x)) || n.length > 4 || String(v).trim() === '') throw new Error(`bad teleport '${v}': use S, x,z or x,y,z[,heading]`);
  if (n.length === 1) return n[0];
  if (n.length === 2) return { x: n[0], z: n[1] };
  return { x: n[0], y: n[1], z: n[2], ...(n.length === 4 ? { heading: n[3] } : {}) };
}

const v3 = (v: V3) => (Array.isArray(v) ? { x: v[0], y: v[1], z: v[2] } : { x: v.x, y: v.y, z: v.z });
export function normCam(c: CamSpec | null | undefined): CamSpec | null | undefined {
  if (c && typeof c === 'object' && !Array.isArray(c) && 'pos' in c && 'target' in c) {
    const p = c as { pos: V3; target: V3; fov?: number; fovDeg?: number };
    return { pos: v3(p.pos), target: v3(p.target), fov: p.fov ?? p.fovDeg };
  }
  return c;
}

/** Inline JSON or a path to a JSON file. */
export function jsonArg<T = any>(v: string | T): T {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if (t.startsWith('[') || t.startsWith('{')) {
    try { return JSON.parse(t); } catch (e) { throw new Error(`invalid JSON: ${(e as Error).message}`); }
  }
  if (!fs.existsSync(t)) throw new Error(`file not found: ${t}`);
  try { return readJson<T>(t); } catch (e) { throw new Error(`invalid JSON in ${t}: ${(e as Error).message}`); }
}

export function parseShots(j: unknown): Shot[] {
  const o = (Array.isArray(j) ? { shots: j } : j) as { shots?: Shot[]; defaults?: Shot };
  if (!o || !Array.isArray(o.shots) || !o.shots.length) throw new Error('shot list must be a non-empty array or {"defaults":{...},"shots":[...]}');
  return o.shots.map((s, i) => {
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error(`shot ${i} is not an object`);
    return mergeShot(o.defaults ?? {}, s);
  });
}

export function mergeShot(a: Shot, b: Shot): Shot {
  const out: Shot = { ...a, ...b };
  if (a.query !== undefined || b.query !== undefined) out.query = { ...queryObject(a.query), ...queryObject(b.query) };
  if (a.env || b.env) out.env = { ...a.env, ...b.env };
  // A camera choice in `b` replaces a different kind of choice in `a`.
  if (b.view !== undefined && b.cam === undefined) delete out.cam;
  if (b.cam !== undefined && b.view === undefined) delete out.view;
  return out;
}

// ---------- sweeps ----------
export interface Axis { key: string; values: string[] }

/**
 * "time=dawn,noon;weather=clear,rain". Use | between values that contain commas ("cam=0,5,0,1,0,0|9,5,9,0,0,0").
 * "at=0:60:10" or "time=6:22:4" expands a numeric range (inclusive).
 */
export function parseMatrix(spec: string | string[]): Axis[] {
  const axes: Axis[] = [];
  for (const part of [spec].flat().flatMap((s) => String(s).split(';')).map((s) => s.trim()).filter(Boolean)) {
    const eq = part.indexOf('=');
    if (eq < 1) throw new Error(`bad --matrix '${part}', expected key=a,b,c`);
    const key = part.slice(0, eq).trim(), raw = part.slice(eq + 1).trim();
    const range = /^(-?[\d.]+):(-?[\d.]+):([\d.]+)$/.exec(raw);
    let values: string[];
    if (raw.includes('|')) values = raw.split('|').map((s) => s.trim());
    else if (key === 'cam') values = [raw];
    else if (range) {
      const [a, b, st] = range.slice(1).map(Number);
      if (!(st > 0) || b < a || (b - a) / st > 1000) throw new Error(`bad range in --matrix '${part}'`);
      values = [];
      for (let i = 0; a + i * st <= b + 1e-9; i++) values.push(String(+(a + i * st).toFixed(4)));
    } else values = raw.split(',').map((s) => s.trim());
    values = values.filter(Boolean);
    if (!values.length) throw new Error(`--matrix ${key} has no values`);
    axes.push({ key, values });
  }
  return axes;
}

export function expandMatrix(base: Shot[], axes: Axis[], limit = 500): Shot[] {
  const total = axes.reduce((n, a) => n * a.values.length, base.length);
  if (total > limit) throw new Error(`sweep would make ${total} shots (limit ${limit})`);
  let out: { shot: Shot; tags: string[] }[] = base.map((shot) => ({ shot, tags: [] }));
  for (const ax of axes) out = out.flatMap(({ shot, tags }) => ax.values.map((v) => ({ shot: mergeShot(shot, { [ax.key]: v }), tags: [...tags, `${ax.key}=${v}`] })));
  return out.map(({ shot, tags }) => {
    if (!tags.length) return shot;
    const t = tags.join(' ');
    return { ...shot, name: `${shot.name ? `${shot.name}_` : ''}${tags.join('_')}`, label: shot.label || shot.name ? `${shot.label ?? shot.name} ${t}` : t };
  });
}

/** Resolve shots against defaults into a plan with unique file names. */
export function planShots(shots: Shot[], defaults: Shot = {}, warmup = 10): PlannedShot[] {
  const used = new Set<string>();
  return shots.map((raw, i) => {
    const s = mergeShot(defaults, raw);
    const q = queryObject(s.query);
    const load: Record<string, string> = {};
    const live: Record<string, unknown> = {};
    for (const [k, v] of Object.entries({ ...q, ...s })) {
      if (v === undefined) continue;
      if (['time', 'weather', 'view', 'cam', 'fov', 'hud'].includes(k)) live[k] = v;
      else if (!SHOT_KEYS.has(k)) load[k] = typeof v === 'boolean' ? (v ? '1' : '0') : Array.isArray(v) ? v.join(',') : String(v);
    }
    let name = slug(s.name ?? `shot-${String(i + 1).padStart(3, '0')}`);
    for (let n = 2, b = name; used.has(name); n++) name = `${b}-${n}`;
    used.add(name);
    const str = (v: unknown) => (v === undefined || v === null ? undefined : String(v));
    return {
      name, label: s.label ?? s.name ?? name,
      cam: normCam(live.cam as CamSpec | null | undefined), view: str(live.view),
      fov: live.fov === undefined ? undefined : num(live.fov, 60),
      time: str(live.time), weather: str(live.weather), env: s.env, hud: flag(live.hud),
      at: nonNeg(s.at, 'at'), teleport: parseTeleport(s.teleport), follow: kartIndex(s.follow),
      warmup: Math.round(nonNeg(s.warmup, 'warmup', warmup)), before: s.before, load,
    };
  });
}

/** Load params of one shot in a batch. Mirrors the engine's rule that ?view alone spectates. */
export function batchLoad(s: PlannedShot, o: { moving: boolean; scripted?: boolean; spectate?: boolean }): Record<string, string> {
  const q = { ...s.load };
  const hasRace = ['track', 'sandbox', 'scene', 'mode'].some((k) => q[k] !== undefined) || flag(q.autoplay);
  if (s.view !== undefined && !hasRace) q.mode = 'spectate';
  const fixed = (s.cam !== undefined && s.cam !== null) || s.view !== undefined;
  if (s.fov !== undefined && !fixed) q.fov = String(s.fov);
  return fillDefaults(q, { moving: o.moving, fixed, scripted: o.scripted, spectate: o.spectate && s.follow === undefined && s.teleport === undefined });
}

export const loadKey = (load: Record<string, string>) => JSON.stringify(Object.entries(load).sort(([a], [b]) => a.localeCompare(b)));

/** Page-level params derived from a shot's load params plus its camera/timeline needs. */
export function fillDefaults(load: Record<string, string>, o: { moving: boolean; fixed: boolean; scripted?: boolean; spectate?: boolean }): Record<string, string> {
  const q = { ...load };
  const chosen = ['track', 'mode', 'autoplay', 'sandbox', 'scene', 'view'].some((k) => q[k] !== undefined);
  if (o.spectate && !chosen && !o.scripted) q.mode = 'spectate';
  else if (o.moving && !o.fixed && !o.scripted && q.autoplay === undefined && q.sandbox === undefined && q.scene === undefined && q.mode !== 'spectate') q.autoplay = '1';
  return q;
}

// ---------- timing ----------
export function frameCount(seconds: number, fps: number): number {
  if (!(fps > 0) || fps > SIM_HZ) throw new Error(`--fps must be in (0, ${SIM_HZ}] (got ${fps})`);
  if (!(seconds > 0)) throw new Error(`seconds must be > 0 (got ${seconds})`);
  const n = Math.round(seconds * fps);
  if (n < 1) throw new Error(`${seconds}s at ${fps} fps is less than one frame`);
  return n;
}

/** Sim ticks covered by frame i; cumulative rounding keeps the sim in step at any fps. */
export const ticksAt = (i: number, fps: number) => Math.round((i * SIM_HZ) / fps);

export const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

/** N sample times over [0, d]. With `loop`, the end (same as the start) is left out. */
export function sampleTimes(n: number, d: number, loop = false): number[] {
  if (!Number.isInteger(n) || n < 1) throw new Error(`samples must be a positive integer (got ${n})`);
  if (n === 1) return [0];
  return Array.from({ length: n }, (_, i) => (d * i) / (loop ? n : n - 1));
}

// ---------- scripted input ----------
/** Input held from `tick` (120 Hz capture timeline) until the next event. input null hands the kart back. */
export interface InputEvent { tick: number; kart?: number; input: InputFrame | null }
export interface InputScript { events: InputEvent[]; ticks: number }

const ALIAS: Record<string, keyof InputFrame> = { useItem: 'item', recover: 'respawn', respawn: 'respawn' };
const BOOL = new Set(['drift', 'item', 'lookBack', 'respawn']);

function cleanInput(o: Record<string, unknown>): Partial<InputFrame> {
  const known = emptyInput() as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k0, v] of Object.entries(o)) {
    const k = ALIAS[k0] ?? k0;
    if (!(k in known)) throw new Error(`unknown input '${k0}' (known: ${Object.keys(known).join(', ')})`);
    if (BOOL.has(k)) out[k] = !!flag(v);
    else if (!Number.isFinite(Number(v))) throw new Error(`input '${k0}' must be a number`);
    else out[k] = Number(v);
  }
  return out as Partial<InputFrame>;
}

/**
 * Accepted forms:
 *  [{t: 0, throttle: 1}, {t: 2, steer: 1, drift: true}, {t: 4, release: true}]   held and cumulative (changed fields only)
 *  [{hold: 2, throttle: 1}, {ticks: 60, throttle: 1, drift: true}, {ticks: 60, input: {...}}]   sequential segments, each complete
 *  {kart, steps: [...]} | {karts: [[...], [...]]} | {karts: {"3": [...]}}
 */
export function parseInput(j: any): InputScript {
  const events: InputEvent[] = [];
  let end = 0;
  const track = (steps: any[], kart: number | undefined) => {
    if (!Array.isArray(steps)) throw new Error('input script track must be an array');
    let cur = 0, state: Partial<InputFrame> = {};
    steps.forEach((st, i) => {
      if (!st || typeof st !== 'object') throw new Error(`input step ${i} is not an object`);
      const { t, tick, hold, for: f, ticks, duration, input, release, kart: k, ...rest } = st;
      const who = k === undefined ? kart : kartIndex(k);
      const len = ticks !== undefined ? Math.round(nonNeg(ticks, 'ticks')) : (hold ?? f ?? duration) !== undefined ? Math.round(nonNeg(hold ?? f ?? duration, 'hold') * SIM_HZ) : undefined;
      let at = tick !== undefined ? Math.round(nonNeg(tick, 'tick')) : t !== undefined ? Math.round(nonNeg(t, 't') * SIM_HZ) : len !== undefined ? cur : undefined;
      if (at === undefined) throw new Error(`input step ${i} needs t, tick, hold or ticks`);
      if (at < cur) throw new Error(`input step ${i} goes back in time`);
      cur = at;
      const fields = cleanInput({ ...rest, ...(input ?? {}) });
      if (release || input === null) { state = {}; events.push({ tick: at, kart: who, input: null }); }
      else { state = len !== undefined ? fields : { ...state, ...fields }; events.push({ tick: at, kart: who, input: { ...emptyInput(), ...state } }); }
      if (len !== undefined) {
        at = cur = at + len;
        const next = steps[i + 1];
        // After the final segment, or before a gap, fall back to neutral.
        const nt = next ? (next.tick ?? (next.t !== undefined ? Math.round(next.t * SIM_HZ) : cur)) : Infinity;
        if (nt > cur) { state = {}; events.push({ tick: cur, kart: who, input: emptyInput() }); }
      }
      end = Math.max(end, cur);
    });
  };
  if (Array.isArray(j)) track(j, undefined);
  else if (j && typeof j === 'object') {
    const list = j.steps ?? j.inputs ?? j.events;
    if (list) track(list, kartIndex(j.kart));
    if (j.karts) for (const [k, steps] of Object.entries(j.karts)) track(steps as any[], kartIndex(k));
  }
  if (!events.length) throw new Error('input script is empty: use [{"t":0,"throttle":1}, ...]');
  events.sort((a, b) => a.tick - b.tick);
  return { events, ticks: end };
}

export function inputAt(s: InputScript, tick: number, kart?: number): InputFrame | null {
  let r: InputFrame | null = null;
  for (const e of s.events) { if (e.tick > tick) break; if (e.kart === kart) r = e.input; }
  return r;
}

// ---------- layout ----------
export function gridLayout(n: number, cellW: number, cellH: number, o: { cols?: number; gap?: number; labelH?: number; titleH?: number } = {}) {
  const cols = Math.max(1, Math.min(n, Math.round(o.cols ?? Math.ceil(Math.sqrt((n * cellH * 16) / (cellW * 9))))));
  const rows = Math.ceil(n / cols), gap = o.gap ?? 8, labelH = o.labelH ?? 28, titleH = o.titleH ?? 0;
  const cells = Array.from({ length: n }, (_, i) => ({ x: gap + (i % cols) * (cellW + gap), y: titleH + gap + Math.floor(i / cols) * (cellH + labelH + gap) }));
  return { cols, rows, gap, labelH, cells, width: gap + cols * (cellW + gap), height: titleH + gap + rows * (cellH + labelH + gap) };
}

/** Sizes of two panels stacked so their shared edge matches. */
export function stackLayout(a: { width: number; height: number }, b: { width: number; height: number }, dir: 'h' | 'v', maxEdge = 2560, edge?: number) {
  const shared = dir === 'h' ? 'height' : 'width', other = dir === 'h' ? 'width' : 'height';
  let e = edge ?? Math.min(a[shared], b[shared]);
  const along = (s: typeof a) => (s[other] * e) / s[shared];
  if (edge === undefined && along(a) + along(b) > maxEdge) e = (e * maxEdge) / (along(a) + along(b));
  const fit = (s: typeof a) => ({ [shared]: even(e), [other]: even(Math.round(along(s) + 0.5)) }) as { width: number; height: number };
  const A = fit(a), B = fit(b);
  return { a: A, b: B, width: dir === 'h' ? A.width + B.width : A.width, height: dir === 'h' ? A.height : A.height + B.height };
}

// ---------- flags ----------
const REPEATABLE = new Set(['matrix', 'shots']);
const BARE = ['hud', 'autoplay'];

/** parseArgs plus: bare --hud/--autoplay, --no-<flag>, repeated --matrix, and repeated value flags collected as sweeps. */
export function parseCaptureArgs(argv: string[], o: { known: string[]; bools: string[]; sweep?: boolean }) {
  const norm: string[] = [];
  const seen = new Map<string, string[]>();
  const bools = new Set(o.bools);
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-zA-Z][\w-]*)(?:=([\s\S]*))?$/.exec(argv[i]);
    if (!m) { norm.push(argv[i]); continue; }
    const k = m[1] === 'o' ? 'out' : m[1];
    if (m[2] === undefined && k.startsWith('no-') && BARE.includes(k.slice(3))) { norm.push(`--${k.slice(3)}=0`); continue; }
    let v = m[2];
    if (!bools.has(k) && v === undefined) {
      const next = argv[i + 1];
      if (next !== undefined && !/^--[a-zA-Z]/.test(next) && !(BARE.includes(k) && !['0', '1', 'true', 'false', 'on', 'off'].includes(next))) { v = next; i++; }
      else if (BARE.includes(k)) v = '1';
      else { norm.push(argv[i]); continue; }
    }
    if (v === undefined) { norm.push(argv[i]); continue; }
    norm.push(`--${k}=${v}`);
    seen.set(k, [...(seen.get(k) ?? []), v]);
  }
  const args: Args = parseArgs(norm, { bools: o.bools, known: o.known });
  const axes: Axis[] = [];
  for (const [k, vs] of seen) {
    if (vs.length < 2 || REPEATABLE.has(k)) continue;
    if (!o.sweep) throw new Error(`--${k} given more than once`);
    delete args[k];
    axes.push({ key: k, values: vs });
  }
  return { args, axes: [...axes, ...parseMatrix(seen.get('matrix') ?? [])], multi: seen };
}
