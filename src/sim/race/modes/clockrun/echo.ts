// Echo v1: pose-sampled recording of one run, its compact encoding and playback.
import type { MoveMode } from '../../../types';
import { wrapAngle, type Vec3 } from '../../kart';
import { isNum, isObj, isTime } from '../storage';
import { MODES_TUNING } from '../tuning';

const C = MODES_TUNING.clock;
export const ECHO_FORMAT = 1;

export const F = { driftL: 1, driftR: 2, level: 4 /* 2 bits */, boost: 16, air: 32, glide: 64, rail: 128, wall: 256, water: 512, respawn: 1024, cut: 2048, trick: 4096 } as const;

export type EchoEventKind = 'trick' | 'boost' | 'respawn';
const KINDS: EchoEventKind[] = ['trick', 'boost', 'respawn'];
export interface EchoEvent { t: number; kind: EchoEventKind }

export interface EchoHeader {
  format: number;
  trackId: string;
  trackVersion: string;
  classId: string;
  handlingVersion: string;
  racerId: string;
  kartId: string;
  name: string;
  /** Finish time in seconds. */
  time: number;
  lapTimes: number[];
  splits: number[];
  assisted: boolean;
  pacer: boolean;
  hz: number;
  /** World playback runs this many times slower than the recorded samples. */
  stretch: number;
  totalDist: number;
}

/** Sample channels in engineering units. */
export interface Echo {
  header: EchoHeader;
  n: number;
  x: Float64Array; y: Float64Array; z: Float64Array;
  /** Race distance. */
  d: Float32Array;
  yaw: Float32Array; pitch: Float32Array; roll: Float32Array;
  steer: Float32Array; speed: Float32Array;
  flags: Uint16Array;
  events: EchoEvent[];
}

export interface EchoPose {
  pos: Vec3; up: Vec3; heading: number; pitch: number; roll: number;
  steer: number; speed: number; dist: number; mode: MoveMode;
  drift: -1 | 0 | 1; driftLevel: number; boost: boolean; air: boolean; trick: boolean;
  /** True when this pose follows a teleport; renderers should not blend into it. */
  cut: boolean; hidden: boolean; done: boolean;
}

export const emptyPose = (): EchoPose => ({ pos: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, heading: 0, pitch: 0, roll: 0, steer: 0, speed: 0, dist: 0, mode: 'ground', drift: 0, driftLevel: 0, boost: false, air: false, trick: false, cut: false, hidden: false, done: false });

const CH = ['x', 'y', 'z', 'd', 'yaw', 'pitch', 'roll', 'steer', 'speed', 'flags'] as const;
type Ch = (typeof CH)[number];
const YAW = 2048 / (2 * Math.PI);
const SCALE: Record<Ch, number> = { x: 1 / C.quantum, y: 1 / C.quantum, z: 1 / C.quantum, d: 10, yaw: YAW, pitch: 40, roll: 40, steer: 4, speed: 2, flags: 1 };

const q = (c: Ch, v: number) => {
  const i = Math.round(v * SCALE[c]);
  return c === 'yaw' ? ((i % 2048) + 2048) % 2048 : i;
};
const deq = (c: Ch, i: number) => (i === 0 ? 0 : c === 'yaw' ? wrapAngle(i / YAW) : i / SCALE[c]);

function alloc(n: number) {
  return { x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n), d: new Float32Array(n), yaw: new Float32Array(n), pitch: new Float32Array(n), roll: new Float32Array(n), steer: new Float32Array(n), speed: new Float32Array(n), flags: new Uint16Array(n) };
}

/** Collects samples. Values are quantised on `finish`, so live and decoded echoes match. */
export class EchoBuilder {
  private cols: Record<Ch, number[]> = { x: [], y: [], z: [], d: [], yaw: [], pitch: [], roll: [], steer: [], speed: [], flags: [] };
  events: EchoEvent[] = [];
  get n() { return this.cols.x.length; }
  push(s: Record<Ch, number>) { for (const c of CH) this.cols[c].push(deq(c, q(c, Number.isFinite(s[c]) ? s[c] : 0))); }
  finish(header: EchoHeader): Echo {
    const e: Echo = { header, n: this.n, ...alloc(this.n), events: this.events.map((v) => ({ kind: v.kind, t: Math.round(v.t * 1000) / 1000 })) };
    for (const c of CH) (e[c] as Float64Array).set(this.cols[c]);
    return e;
  }
}

/** Real duration of playback. */
export const echoTime = (e: Echo) => e.header.time * e.header.stretch;

// ------------------------------------------------------------------ encoding

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const UNB64 = new Map([...B64].map((c, i) => [c, i]));

class Writer {
  private buf = new Uint8Array(4096);
  private n = 0;
  byte(b: number) {
    if (this.n === this.buf.length) { const nb = new Uint8Array(this.n * 2); nb.set(this.buf); this.buf = nb; }
    this.buf[this.n++] = b;
  }
  int(v: number) {
    let z = v < 0 ? -2 * v - 1 : 2 * v;
    while (z >= 128) { this.byte((z % 128) + 128); z = Math.floor(z / 128); }
    this.byte(z);
  }
  out() { return this.buf.subarray(0, this.n); }
}
class Reader {
  i = 0;
  constructor(readonly b: Uint8Array) {}
  byte() { if (this.i >= this.b.length) throw new Error('echo truncated'); return this.b[this.i++]; }
  int() {
    let z = 0, m = 1;
    for (let k = 0; k < 8; k++) { const b = this.byte(); z += (b & 127) * m; if (b < 128) return z % 2 ? -(z + 1) / 2 : z / 2; m *= 128; }
    throw new Error('echo corrupt');
  }
}

function toB64(b: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < b.length; i += 3) {
    const v = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out.push(B64[v >> 18] + B64[(v >> 12) & 63] + (i + 1 < b.length ? B64[(v >> 6) & 63] : '') + (i + 2 < b.length ? B64[v & 63] : ''));
  }
  return out.join('');
}
function fromB64(s: string): Uint8Array {
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let acc = 0, bits = 0, o = 0;
  for (const ch of s) {
    const v = UNB64.get(ch);
    if (v === undefined) throw new Error('echo corrupt');
    acc = ((acc << 6) | v) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; }
  }
  if (s.length % 4 === 1 || acc & ((1 << bits) - 1)) throw new Error('echo corrupt');
  return out;
}

const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const MAX_EVENTS = 20000, MAX_DIST = 100000;
const timesOk = (v: unknown) => Array.isArray(v) && v.length <= 500 && v.every((x) => isNum(x) && x >= 0);
function checkHeader(h: unknown): asserts h is EchoHeader & { n: number } {
  if (!isObj(h)) throw new Error('echo corrupt');
  for (const k of ['trackId', 'trackVersion', 'classId']) if (typeof h[k] !== 'string') throw new Error(`echo header ${k}`);
  for (const k of ['handlingVersion', 'racerId', 'kartId', 'name']) if (typeof h[k] !== 'string') h[k] = '';
  if (h.format !== ECHO_FORMAT || h.hz !== C.sampleHz) throw new Error('echo unsupported');
  if (!Number.isInteger(h.n) || h.n < 1 || h.n > (C.maxSeconds + 10) * C.sampleHz) throw new Error('echo size');
  if (!isTime(h.time) || h.time > C.maxSeconds + 10 || !isNum(h.stretch) || h.stretch < 0.5 || h.stretch > 2) throw new Error('echo time');
  if (!isTime(h.totalDist) || h.totalDist > MAX_DIST || !timesOk(h.lapTimes) || !timesOk(h.splits)) throw new Error('echo header');
}

const TE = () => new TextEncoder();
const MAGIC = 'E1.';
const SECOND: ReadonlySet<Ch> = new Set<Ch>(['x', 'y', 'z', 'd', 'yaw']);
const yawStep = (v: number) => ((((v + 1024) % 2048) + 2048) % 2048) - 1024;

/** Encode to a URL-safe string. */
export function encodeEcho(e: Echo): string {
  const w = new Writer();
  const head = TE().encode(JSON.stringify({ ...e.header, n: e.n }));
  w.int(head.length);
  for (const b of head) w.byte(b);
  w.int(e.events.length);
  let last = 0;
  for (const v of e.events) { const ms = Math.round(v.t * 1000); w.int(ms - last); w.int(KINDS.indexOf(v.kind)); last = ms; }
  for (const c of CH) {
    const col = e[c];
    if (c === 'flags') {
      for (let i = 0; i < e.n;) { let j = i + 1; while (j < e.n && col[j] === col[i]) j++; w.int(col[i]); w.int(j - i); i = j; }
      continue;
    }
    let p = 0, pd = 0;
    for (let i = 0; i < e.n; i++) {
      const v = q(c, col[i]);
      const d = c === 'yaw' ? yawStep(v - p) : v - p;
      w.int(SECOND.has(c) ? d - pd : d);
      p = v; pd = d;
    }
  }
  const sum = crc32(w.out());
  for (let i = 0; i < 4; i++) w.byte((sum >>> (i * 8)) & 255);
  return MAGIC + toB64(w.out());
}

/** Decode; throws on malformed input. */
export function decodeEcho(s: string): Echo {
  if (!s.startsWith(MAGIC)) throw new Error('not an echo');
  if (s.length > 4e6) throw new Error('echo too large');
  const all = fromB64(s.slice(MAGIC.length)), end = all.length - 4;
  if (end < 1 || new DataView(all.buffer).getUint32(end, true) !== crc32(all.subarray(0, end))) throw new Error('echo checksum');
  const r = new Reader(all.subarray(0, end));
  const hl = r.int();
  if (hl < 0 || r.i + hl > r.b.length) throw new Error('echo corrupt');
  const raw: unknown = JSON.parse(new TextDecoder().decode(r.b.subarray(r.i, r.i + hl)));
  r.i += hl;
  checkHeader(raw);
  const { n, ...header } = raw;
  // Nine plain channels take at least a byte per sample each.
  if (n * (CH.length - 1) > end - r.i) throw new Error('echo truncated');
  header.assisted = header.assisted === true; header.pacer = header.pacer === true;
  const e: Echo = { header, n, ...alloc(n), events: [] };
  let ms = 0;
  const ne = r.int();
  if (ne < 0 || ne > MAX_EVENTS) throw new Error('echo corrupt');
  for (let k = 0; k < ne; k++) {
    ms += r.int();
    const kind = KINDS[r.int()];
    if (!kind) throw new Error('echo corrupt');
    e.events.push({ t: ms / 1000, kind });
  }
  for (const c of CH) {
    const col = e[c];
    if (c === 'flags') {
      for (let i = 0; i < n;) { const v = r.int(), len = r.int(); if (len < 1 || i + len > n) throw new Error('echo corrupt'); col.fill(v, i, i + len); i += len; }
      continue;
    }
    let p = 0, pd = 0;
    for (let i = 0; i < n; i++) {
      const d = r.int() + (SECOND.has(c) ? pd : 0);
      p = c === 'yaw' ? (((p + d) % 2048) + 2048) % 2048 : p + d;
      pd = d;
      col[i] = deq(c, p);
      if (c === 'd' && (col[i] < -2000 || col[i] > MAX_DIST + 2000)) throw new Error('echo corrupt');
    }
  }
  if (r.i !== end) throw new Error('echo corrupt');
  return e;
}

export function tryDecodeEcho(s: string | null | undefined): Echo | null {
  if (!s) return null;
  try { return decodeEcho(s); } catch { return null; }
}

// ------------------------------------------------------------------ playback

const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const spline = (v: Float64Array, a0: number, a: number, b: number, b1: number, u: number) =>
  cr(a0 === a ? 2 * v[a] - v[b] : v[a0], v[a], v[b], b1 === b ? 2 * v[b] - v[a] : v[b1], u);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Pitch (nose up +) and roll (left side up +) from a body up vector. */
export function tilt(up: Vec3, h: number): [number, number] {
  const fx = -Math.sin(h), fz = -Math.cos(h), lx = -Math.cos(h), lz = Math.sin(h);
  return [Math.asin(Math.max(-1, Math.min(1, -(up.x * fx + up.z * fz)))), Math.asin(Math.max(-1, Math.min(1, -(up.x * lx + up.z * lz))))];
}

/** Pose at `time` seconds after GO. */
export function sampleEcho(e: Echo, time: number, o: EchoPose = emptyPose()): EchoPose {
  const st = e.header.stretch;
  const f = Math.max(0, (time / st) * e.header.hz);
  const a = Math.min(e.n - 1, Math.floor(f)), b = Math.min(e.n - 1, a + 1);
  const cutHere = (e.flags[b] & F.cut) !== 0 && b !== a;
  const u = a === b || cutHere ? 0 : Math.min(1, f - a);
  const a0 = a > 0 && !(e.flags[a] & F.cut) ? a - 1 : a;
  const b1 = b < e.n - 1 && !(e.flags[b + 1] & F.cut) ? b + 1 : b;
  const bb = cutHere ? a : b;
  o.pos.x = spline(e.x, a0, a, bb, b1, u);
  o.pos.y = spline(e.y, a0, a, bb, b1, u);
  o.pos.z = spline(e.z, a0, a, bb, b1, u);
  o.heading = wrapAngle(e.yaw[a] + wrapAngle(e.yaw[bb] - e.yaw[a]) * u);
  o.pitch = lerp(e.pitch[a], e.pitch[bb], u);
  o.roll = lerp(e.roll[a], e.roll[bb], u);
  o.steer = lerp(e.steer[a], e.steer[bb], u);
  o.speed = lerp(e.speed[a], e.speed[bb], u) / st;
  o.dist = lerp(e.d[a], e.d[bb], u);
  const h = o.heading, sp = -Math.sin(o.pitch), sr = -Math.sin(o.roll);
  o.up.x = -Math.sin(h) * sp - Math.cos(h) * sr;
  o.up.z = -Math.cos(h) * sp + Math.sin(h) * sr;
  o.up.y = Math.sqrt(Math.max(0, 1 - sp * sp - sr * sr));
  const fl = e.flags[a];
  o.drift = fl & F.driftL ? 1 : fl & F.driftR ? -1 : 0;
  o.driftLevel = (fl >> 2) & 3;
  o.boost = !!(fl & F.boost); o.air = !!(fl & F.air); o.trick = !!(fl & F.trick);
  o.mode = fl & F.respawn ? 'respawn' : fl & F.glide ? 'glide' : fl & F.rail ? 'rail' : fl & F.wall ? 'wall' : fl & F.air ? 'air' : fl & F.water ? 'water' : 'ground';
  o.hidden = !!(fl & F.respawn);
  o.cut = !!(fl & F.cut);
  o.done = f >= e.n - 1;
  return o;
}

/** Precomputed time at each distance. */
export class DeltaTable {
  private t: Float64Array;
  private from: number;
  constructor(e: Echo, private step = C.deltaStep) {
    this.from = Math.floor(e.d[0] / step) * step;
    const end = Math.max(e.header.totalDist, this.from + step);
    const n = Math.ceil((end - this.from) / step) + 1;
    this.t = new Float64Array(n).fill(NaN);
    this.t[0] = 0;
    const { hz, stretch, time, totalDist } = e.header;
    let k = 1;
    const reach = (d0: number, t0: number, d1: number, t1: number) => {
      while (k < n && this.from + k * step <= d1) {
        const g = this.from + k * step;
        this.t[k++] = (t0 + (d1 > d0 ? ((g - d0) / (d1 - d0)) * (t1 - t0) : 0)) * stretch;
      }
    };
    let best = e.d[0], bt = 0;
    for (let i = 1; i < e.n; i++) if (e.d[i] > best) { const ti = i / hz; reach(best, bt, Math.min(e.d[i], totalDist), Math.min(ti, time)); best = e.d[i]; bt = ti; }
    if (best < totalDist) reach(best, bt, totalDist, time);
    for (; k < n; k++) this.t[k] = time * stretch;
    this.end = totalDist; this.endT = time * stretch;
    this.start = e.d[0];
  }
  private end: number; private endT: number; private start: number;
  /** Seconds the recorded run needed to reach `dist`. */
  timeAt(dist: number): number {
    if (dist >= this.end) return this.endT;
    if (dist <= this.start) return 0;
    const f = (dist - this.from) / this.step, i = Math.floor(f), u = f - i;
    const g1 = this.from + (i + 1) * this.step;
    if (g1 > this.end) { const g0 = this.from + i * this.step; return lerp(this.t[i], this.endT, (dist - g0) / (this.end - g0)); }
    return lerp(this.t[i], this.t[i + 1], u);
  }
}
