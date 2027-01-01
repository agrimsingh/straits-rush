/** Recorded audio timelines and hand-authored cue sheets, plus the shared timeline player. */
import type { AmbienceMap, AmbienceZone } from '../ambience/types';
import type { StingerId } from '../bank';
import { resolveMusic, type Bus, type Cmd, type FullBank, type Placement, type V3 } from '../mix/commands';
import { v3 } from './adapt';
import { Decoder, Encoder, near, type Packed2 } from './codec';
import { Driver } from './driver';
import type { AEvent, AFrame, AListener, AScene, EFrame, KFrame } from './frame';

const KF: (keyof KFrame)[] = ['id', 'kart', 'p', 'v', 'h', 's', 'top', 'th', 'br', 'st', 'm', 'surf', 'off', 'air', 'dr', 'hop', 'bo', 'draft', 'grid', 'wall', 'spin', 'slide', 'coins', 'place', 'wrong', 'fin', 'roll', 'fx', 'thr', 'ai'];

/** v1 frame on disk: each kart is [id, fieldIndex, value, fieldIndex, value...] for changed fields. */
interface PackedFrame { t: number; dt: number; ph: string; L: AListener[]; K: any[][]; E?: EFrame[]; ev?: AEvent[]; hour?: number; rain?: number; indoor?: number; zone?: AmbienceZone }
export type TLItem = ({ c?: undefined; d?: undefined } & PackedFrame) | ({ c?: undefined; t?: undefined } & Packed2) | { t: number; c: 'scene'; scene: AScene } | { t: number; c: 'cmd'; cmd: Cmd };

export interface Timeline { format: 'audio-timeline'; version: 1 | 2; duration: number; items: TLItem[] }

/** Events kept regardless of distance. */
const KEEP = new Set(['finish', 'pass', 'i.phase', 'results', 'go', 'count']);
/** Events only the local player hears. */
const MINE_ONLY = new Set(['hop', 'tier', 'boostEnd', 'driftEnd', 'coin', 'takeoff', 'lap', 'wrong', 'final', 'gate', 'record', 'draft', 'launch', 'i.granted', 'i.slotMoved', 'i.lost', 'i.effectEnding', 'i.effectEnd', 'i.threat']);

export class Recorder {
  private items: TLItem[] = [];
  private t = 0;
  private enc: Encoder | null = null;
  scene: AScene | null = null;
  private acc = 0;
  private pending: AEvent[] = [];
  constructor(private rate = 20) {}
  get duration() { return this.t; }
  private now() { return Math.round(this.t * 10000) / 10000; }

  begin(scene: AScene) { this.scene = scene; this.enc = null; this.pending = []; this.acc = 0; this.items.push({ t: this.now(), c: 'scene', scene: { ...scene } }); }
  cmd(cmd: Cmd) { this.items.push({ t: this.now(), c: 'cmd', cmd: JSON.parse(JSON.stringify(cmd)) }); }
  /** Drop everything so far but keep the current scene. */
  clear() { const s = this.scene; this.items = []; this.t = 0; if (s) this.begin(s); }

  frame(f: AFrame) {
    this.acc += f.dt;
    for (const e of f.ev) {
      if (e.k !== undefined && e.k >= 0 && !KEEP.has(e.e) && !f.L.some((l) => l.k === e.k || l.k === e.o)) {
        if (MINE_ONLY.has(e.e)) continue;
        const p = e.p ?? f.K.find((k) => k.id === e.k)?.p;
        if (p && !near(p, f.L, 200)) continue;
      }
      this.pending.push(e);
    }
    // Frames carrying events are written at once to keep timing tight.
    if (this.enc && !this.pending.length && this.acc < 1 / this.rate - 1e-3) return;
    if (this.enc && this.acc === 0) return;
    this.enc ??= new Encoder();
    const it = this.enc.encode(f, this.acc, this.pending);
    this.pending = []; this.acc = 0;
    this.items.push(it);
    this.t += it.d / 1e4;
  }
  timeline(): Timeline { return { format: 'audio-timeline', version: 2, duration: this.now(), items: this.items }; }
}

// ---------------------------------------------------------------- cue sheet

type Vec = V3 | { x: number; y: number; z: number };
export interface SheetPlace { pos?: Vec; vel?: Vec; pan?: number; level?: number; /** dB */ gain?: number; range?: number; radius?: number; lp?: number }
export interface SheetPathKey { t: number; pos: Vec; look?: Vec; heading?: number }

export interface CueSheet {
  format?: 'audio-cuesheet';
  duration: number;
  seed?: number;
  fadeIn?: number;
  fadeOut?: number;
  volumes?: Partial<Record<Bus, number>>;
  /** Scene for ambience placement along the listener path. */
  track?: string;
  hour?: number;
  rain?: number;
  cues?: (SheetPlace & { t: number; cue: string; pitch?: number })[];
  loops?: (SheetPlace & { t: number; end?: number; cue: string; rate?: number; fade?: number; path?: { t: number; pos: Vec }[] })[];
  engines?: (SheetPlace & { t: number; end?: number; kart?: string; keys?: { t: number; rpm: number; load?: number }[]; rpm?: number; load?: number; path?: { t: number; pos: Vec }[] })[];
  music?: { t: number; id: string | null; seg?: 'main' | 'final'; fade?: number; offset?: number; level?: number }[];
  overlay?: { t: number; on: boolean }[];
  stingers?: { t: number; id: StingerId }[];
  ducks?: { t: number; db: number; dur: number }[];
  zones?: { t: number; zone: AmbienceZone }[];
  listener?: SheetPathKey[];
  /** Raw mixer commands. */
  commands?: { t: number; cmd: Cmd }[];
}

function place(o: SheetPlace): Placement {
  const p: Placement = {};
  if (o.pos) p.pos = v3(o.pos);
  if (o.vel) p.vel = v3(o.vel);
  for (const k of ['pan', 'range', 'radius', 'lp'] as const) if (o[k] !== undefined) p[k] = o[k];
  const lvl = (o.level ?? 1) * Math.pow(10, (o.gain ?? 0) / 20);
  if (lvl !== 1) p.level = lvl;
  return p;
}

function seg<T extends { t: number }>(keys: T[], t: number): [T, T, number] {
  if (t <= keys[0].t || keys.length === 1) return [keys[0], keys[0], 0];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i].t) return [keys[i - 1], keys[i], (t - keys[i - 1].t) / Math.max(1e-6, keys[i].t - keys[i - 1].t)];
  const z = keys[keys.length - 1];
  return [z, z, 0];
}
const mix = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
function along(keys: { t: number; pos: Vec }[], t: number) {
  const [a, b, u] = seg(keys, t), A = v3(a.pos), B = v3(b.pos), d = b.t - a.t;
  return { pos: mix(A, B, u), vel: (d > 0 ? [(B[0] - A[0]) / d, (B[1] - A[1]) / d, (B[2] - A[2]) / d] : [0, 0, 0]) as V3 };
}
const fwdOf = (k: SheetPathKey): V3 => {
  if (k.look) { const p = v3(k.pos), q = v3(k.look), d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1; return [(q[0] - p[0]) / d, (q[1] - p[1]) / d, (q[2] - p[2]) / d]; }
  const h = k.heading ?? 0;
  return [-Math.sin(h), 0, -Math.cos(h)];
};

/** One time-ordered stream of commands, produced lazily. */
export interface Source { duration: number; /** Commands due up to time t. */ until(t: number): Cmd[] }

/** Merges a base timeline with an overlaid cue sheet. */
export function makeSource(bank: FullBank, ambience: AmbienceMap | undefined, tl?: Timeline | null, sheet?: CueSheet | null, offset = 0): Source {
  const parts: Source[] = [];
  if (tl) parts.push(timelineSource(bank, ambience, tl));
  if (sheet) parts.push(sheetSource(bank, ambience, sheet, !!tl, offset));
  return { duration: sheet?.duration || tl?.duration || 0, until: (t) => parts.flatMap((p) => p.until(t)) };
}

function timelineSource(bank: FullBank, ambience: AmbienceMap | undefined, tl: Timeline): Source {
  let i = 0, drv: Driver | null = null, clock = 0;
  const karts = new Map<number, KFrame>();
  let dec = new Decoder();
  return {
    duration: tl.duration,
    until(t) {
      const out: Cmd[] = [];
      for (; i < tl.items.length; i++) {
        const it = tl.items[i];
        const at = it.t ?? clock;
        if (at > t + 1e-6) break;
        if (it.c === 'cmd') { if (it.cmd.c === 'music') drv?.music.override(); out.push(it.cmd); continue; }
        if (it.c === 'scene') { if (drv) out.push(...drv.end()); karts.clear(); dec = new Decoder(); clock = it.t; drv = new Driver({ bank, ambience, scene: it.scene }); continue; }
        if (it.d !== undefined) { const f = dec.decode(it); clock += f.dt; if (drv) out.push(...drv.step(f)); continue; }
        if (!drv) continue;
        const K = it.K.map((row) => {
          const k: any = { ...(karts.get(row[0]) ?? { id: row[0] }) };
          for (let j = 1; j < row.length; j += 2) { if (row[j + 1] === null) delete k[KF[row[j]]]; else k[KF[row[j]]] = row[j + 1]; }
          karts.set(row[0], k);
          return k as KFrame;
        });
        out.push(...drv.step({ dt: it.dt, ph: it.ph, L: it.L, K, E: it.E ?? [], ev: it.ev ?? [], hour: it.hour, rain: it.rain, indoor: it.indoor, zone: it.zone }));
      }
      return out;
    },
  };
}

function sheetSource(bank: FullBank, ambience: AmbienceMap | undefined, s: CueSheet, overlay: boolean, offset: number): Source {
  const ev: { t: number; cmd: Cmd }[] = [];
  const add = (t: number, cmd: Cmd) => ev.push({ t, cmd });
  for (const [bus, v] of Object.entries(s.volumes ?? {})) add(0, { c: 'vol', bus: bus as Bus, v: v! });
  for (const m of s.music ?? []) add(m.t, { c: 'music', id: m.id ? resolveMusic(bank, m.id) : null, seg: m.seg, fade: m.fade, offset: m.offset, level: m.level });
  for (const o of s.overlay ?? []) add(o.t, { c: 'overlay', on: o.on });
  for (const o of s.stingers ?? []) add(o.t, { c: 'stinger', id: o.id });
  for (const o of s.ducks ?? []) add(o.t, { c: 'duck', db: o.db, dur: o.dur });
  for (const o of s.cues ?? []) add(o.t, { c: 'play', cue: o.cue, pitch: o.pitch, ...place(o) });
  for (const o of s.commands ?? []) add(o.t, o.cmd);
  const useAmb = !!s.track && !overlay;
  const zoneCmd = (z: AmbienceZone): Cmd | null => { const a = ambience?.zones?.[z]; return a ? { c: 'zone', decay: a.decay, wet: a.wet, pre: a.preDelay, damp: a.damp } : null; };
  const zones = [...(s.zones ?? [])].sort((a, b) => a.t - b.t);
  if (!useAmb) for (const z of zones) { const c = zoneCmd(z.zone); if (c) add(z.t, c); }
  const drv = useAmb ? new Driver({ bank, ambience, scene: { track: s.track!, seed: s.seed ?? 1, music: false } }) : null;
  (s.loops ?? []).forEach((l, i) => { if (l.end !== undefined) add(l.end, { c: 'stop', id: `s${i}`, fade: l.fade }); add(l.t, { c: 'loop', id: `s${i}`, cue: l.cue, rate: l.rate, fade: l.fade, ...place(l), ...(l.path?.length ? along(l.path, l.t) : {}) }); });
  (s.engines ?? []).forEach((e, i) => { if (e.end !== undefined) add(e.end, { c: 'stop', id: `se${i}`, fade: 0.2 }); });
  ev.sort((a, b) => a.t - b.t);
  const path = s.listener?.length ? [...s.listener].sort((a, b) => a.t - b.t) : null;
  let i = 0, next = 0;
  const STEP = 1 / 30;
  return {
    duration: s.duration,
    until(abs) {
      const t = abs - offset, out: Cmd[] = [];
      if (t < 0) return out;
      while (next <= t) {
        const now = next; next += STEP;
        let L: AListener = { k: -1, pos: [0, 0, 0], fwd: [0, 0, -1], vel: [0, 0, 0] };
        if (path && !overlay) {
          const [a, b, u] = seg(path, now), m = along(path, now);
          L = { k: -1, ...m, fwd: mix(fwdOf(a), fwdOf(b), u) };
          if (!drv) { const { k: _k, ...l } = L; out.push({ c: 'listen', l: [l] }); }
        }
        if (drv) out.push(...drv.step({ dt: STEP, ph: 'free', L: [L], K: [], E: [], ev: [], hour: s.hour, rain: s.rain, zone: zones.filter((z) => z.t <= now).pop()?.zone }));
        (s.loops ?? []).forEach((l, n) => { if (l.path?.length && now >= l.t && now < (l.end ?? Infinity)) out.push({ c: 'loop', id: `s${n}`, cue: l.cue, rate: l.rate, fade: l.fade, ...place(l), ...along(l.path, now) }); });
        (s.engines ?? []).forEach((e, n) => {
          if (now < e.t || now >= (e.end ?? Infinity)) return;
          let rpm = e.rpm ?? 0.5, load = e.load ?? 1;
          if (e.keys?.length) { const [a, b, u] = seg(e.keys, now); rpm = a.rpm + (b.rpm - a.rpm) * u; load = (a.load ?? 1) + ((b.load ?? 1) - (a.load ?? 1)) * u; }
          out.push({ c: 'engine', id: `se${n}`, eng: e.kart ?? 'quayside', rpm, load, ...place(e), ...(e.path?.length ? along(e.path, now) : {}) });
        });
      }
      while (i < ev.length && ev[i].t <= t) out.push(ev[i++].cmd);
      return out;
    },
  };
}
