import type { Rng } from '../../core/rng';
import type { AmbienceEmitter, AmbienceMap, AmbienceZone, ZoneAcoustics } from '../ambience/types';
import { trackAlias, type Cmd, type FullBank } from '../mix/commands';
import { CityDirector, cityZone, replacedBy, type Cover } from './city';
import type { AFrame } from './frame';

export const COVERED: ReadonlySet<AmbienceZone> = new Set(['tunnel', 'underpass', 'station', 'hawker', 'hall', 'fivefoot']);
const MAX_EMITTERS = 6, MAX_SHOTS = 4;

/** 1 inside the hour window, with a soft 30-minute edge inside each end. */
export function hourWeight(hours: [number, number] | undefined, h: number): number {
  if (!hours) return 1;
  const [a, b] = hours;
  const span = ((b - a) % 24 + 24) % 24 || 24;
  if (span === 24) return 1;
  const x = ((h - a) % 24 + 24) % 24;
  if (x >= span) return 0;
  const edge = Math.min(0.5, span / 4);
  return Math.min(1, x / edge, (span - x) / edge);
}
const lin = (db = 0) => Math.pow(10, db / 20);
const rainMul = (duck = 0, rain: number) => 1 - Math.min(1, Math.max(0, duck)) * Math.min(1, rain);

export interface Vox { loop(id: string, cue: string, o: Omit<Extract<Cmd, { c: 'loop' }>, 'c' | 'id' | 'cue'>): void }

export class AmbienceDirector {
  zone: AmbienceZone;
  private readonly defZone: AmbienceZone;
  private readonly defHour: number;
  private beds: AmbienceMap['beds'];
  private emitters: AmbienceEmitter[];
  private next = new Map<string, number>();
  private active = new Set<string>();
  private t = 0;
  private sentZone = '';
  private thunderAt = -1;
  private wait = 0;
  private city: CityDirector;
  private taken = new Set<string>();
  private cover: Cover = { crowd: 0, room: 0, flow: 0, esc: 0 };
  private lastShot = new Map<string, number>();
  private anyShot = -9;
  private left = new Map<string, number>();
  private fired = new Set<string>();
  /** Cues about to be needed, for prefetching. */
  soon = new Set<string>();
  private maxLoops: number;
  private cached: [string, string, Parameters<Vox['loop']>[2]][] = [];

  constructor(private map: AmbienceMap | undefined, private bank: FullBank, track: string, private rng: Rng, race = false) {
    this.city = new CityDirector(bank, rng.fork('city'), race, (cue, gap) => this.claim(cue, gap));
    this.maxLoops = race ? 3 : MAX_EMITTERS;
    const keys = [track, trackAlias(track)];
    const ok = (tr?: string[]) => !tr || tr.some((x) => keys.includes(x) || keys.includes(trackAlias(x)));
    const d = map?.defaults?.[track] ?? map?.defaults?.[keys[1]];
    this.defZone = this.zone = d?.zone ?? 'open';
    this.defHour = d?.hour ?? 16.5;
    this.beds = (map?.beds ?? []).filter((b) => ok(b.tracks) && bank.cues[b.cue]);
    this.emitters = (map?.emitters ?? []).filter((e) => ok(e.tracks));
  }

  /** One cooldown per cue across static and live sources. */
  private claim(cue: string, gap: number) {
    if (this.clock - (this.lastShot.get(cue) ?? -99) < gap) return false;
    this.lastShot.set(cue, this.clock);
    return true;
  }
  private clock = 0;

  /** Beds this scene may need. */
  cues(): string[] { return [...new Set(this.beds.map((b) => b.cue))]; }

  update(f: AFrame, vox: Vox, out: Cmd[]) {
    if (!f.L.length) return;
    this.clock += f.dt;
    if (this.map) {
      this.t += f.dt;
      this.wait -= f.dt;
      if (this.wait <= 0) { this.wait = 0.1; this.think(f, out); }
    }
    // A bed shared with a static emitter plays once: the live loop takes it over.
    this.taken.clear();
    if (f.city || f.ev.length) this.city.update(f, this.cover, f.hour ?? this.defHour, vox.loop, out, this.taken);
    for (const [id, cue, o] of this.cached) if (!this.taken.has(cue)) vox.loop(id, cue, o);
  }

  private think(f: AFrame, out: Cmd[]) {
    const map = this.map!, hour = f.hour ?? this.defHour, rain = f.rain ?? 0;
    this.cached = [];
    this.soon = new Set();
    const cover = (this.cover = { crowd: 0, room: 0, flow: 0, esc: 0 });
    const l0 = f.L[0], speed = Math.hypot(l0.vel[0], l0.vel[2]);
    const near: { e: AmbienceEmitter; d: number; lvl: number }[] = [];
    let zone: AmbienceZone | undefined, zd = Infinity;
    const under = !!f.city?.mrt;
    for (const e of this.emitters) {
      // Inside the MRT only sources on the same level of the station are heard.
      if (under && (f.city!.mrt === 'train' || !e.cue.startsWith('amb.mrt.') || Math.abs(e.y - l0.pos[1]) > 6)) continue;
      let d = Infinity;
      for (const l of f.L) d = Math.min(d, Math.hypot(e.x - l.pos[0], e.y - l.pos[1], e.z - l.pos[2]));
      if (d >= e.radius + e.fade && d > e.radius) {
        if ((e.every || e.onEnter) && d < e.radius + e.fade + 60 && this.bank.cues[e.cue] && hourWeight(e.hours, hour) > 0 && !replacedBy(e.cue, f.city)) this.soon.add(e.cue);
        continue;
      }
      // Enclosed and smaller zones win over the open ground around them.
      if (e.zone && d <= e.radius) { const rank = e.radius + (COVERED.has(e.zone) ? 0 : 1e5); if (rank < zd) { zd = rank; zone = e.zone; } }
      if (!this.bank.cues[e.cue] || d >= e.radius + e.fade || replacedBy(e.cue, f.city)) continue;
      if (e.every || e.onEnter) this.soon.add(e.cue);
      const lvl = hourWeight(e.hours, hour) * rainMul(e.rainDuck, rain);
      if (lvl > 0.02) near.push({ e, d: d - e.radius - (this.active.has(e.id) ? 8 : 0), lvl });
    }
    zone = f.zone ?? (f.city?.mrt || f.city?.venue ? cityZone(f.city) : undefined) ?? zone ?? cityZone(f.city) ?? ((f.indoor ?? 0) > 0.6 && !COVERED.has(this.defZone) ? 'hall' : this.defZone);
    this.zone = zone;
    const ac: ZoneAcoustics | undefined = map.zones?.[zone] ?? map.zones?.open;
    if (ac && zone !== this.sentZone) { this.sentZone = zone; out.push({ c: 'zone', decay: ac.decay, wet: ac.wet, pre: ac.preDelay, damp: ac.damp }); }
    const indoor = Math.max(f.indoor ?? 0, COVERED.has(zone) ? 1 : 0);
    const cut = ac && ac.exteriorCut < 19000 ? Math.max(200, ac.exteriorCut) : undefined;
    const ext = under ? 0 : cut ? 0.6 : 1;

    this.beds.forEach((b, i) => {
      const lvl = hourWeight(b.hours, hour) * rainMul(b.rainDuck, rain) * lin(b.gain) * ext;
      if (lvl > 0.08) this.cached.push([`amb:b${i}`, b.cue, { level: lvl, lp: cut, fade: 2 }]);
    });

    near.sort((a, b) => a.d - b.d || (a.e.id < b.e.id ? -1 : 1));
    for (const id of this.active) this.left.set(id, this.t);
    const was = new Set(this.active);
    this.active.clear();
    const per = new Map<string, number>();
    let nl = 0, ns = 0;
    for (const { e, d, lvl } of near) {
      const def = this.bank.cues[e.cue], o = { pos: [e.x, e.y, e.z] as [number, number, number], radius: e.radius, range: Math.max(0.5, e.fade), level: lvl * lin(e.gain) };
      const into = 1 - Math.min(1, Math.max(0, (d + (was.has(e.id) ? 8 : 0)) / Math.max(0.5, e.fade)));
      if (!e.every && !e.onEnter) {
        // One copy of each loop: stacked copies of the same recording only phase.
        const n = per.get(e.cue) ?? 0;
        if (nl >= this.maxLoops || n >= 1) continue;
        nl++; per.set(e.cue, n + 1);
        this.active.add(e.id);
        const w = into * lvl;
        if (/^amb\.(crowd|hawker)/.test(e.cue)) cover.crowd = Math.max(cover.crowd, w);
        if (/^amb\.(mrt\.platform|mrt\.concourse|city\.hall|hawker\.chatter|room\.)/.test(e.cue) || (f.city?.venue === 'conservatory' && e.cue === 'amb.bird.park')) cover.room = Math.max(cover.room, w);
        if (e.cue === 'amb.traffic.flow') cover.flow = Math.max(cover.flow, w);
        if (e.cue === 'amb.mrt.escalator') cover.esc = Math.max(cover.esc, w);
        this.cached.push([`amb:e${e.id}`, e.cue, { ...o, fade: speed > 12 ? 0.6 : 1.2 }]);
      } else {
        // At speed, hold one-shots until shortly before the closest approach.
        const rx = e.x - l0.pos[0], rz = e.z - l0.pos[2];
        const eta = speed > 8 ? (rx * l0.vel[0] + rz * l0.vel[2]) / (speed * speed) : 0;
        const early = eta > 1.3 && Math.hypot(rx, rz) > 25;
        if (early && !was.has(e.id)) continue;
        if (ns++ >= MAX_SHOTS) continue;
        this.active.add(e.id);
        const [lo, hi] = e.every ?? [10, 10];
        // Short intervals on cheers were a stand-in for triggering on entry.
        const entry = e.onEnter || (e.cue === 'amb.crowd.cheer' && hi <= 4);
        let at = this.next.get(e.id);
        if (entry) {
          if (this.fired.has(e.id) && this.t - (this.left.get(e.id) ?? this.t) > 2) this.fired.delete(e.id);
          if (this.fired.has(e.id) || this.t - (at ?? -99) < Math.max(lo, 10) || into < 0.4 || early) continue;
          if (eta < -0.5 && into < 1) continue;
          if (!this.claim(e.cue, Math.max(def.cooldown ?? 0, e.cue === 'amb.crowd.cheer' ? 6 : 0))) continue;
          out.push({ c: 'play', cue: e.cue, ...o });
          this.fired.add(e.id); this.next.set(e.id, this.t); this.anyShot = this.t;
          continue;
        }
        const fresh = !was.has(e.id) && this.t - (this.left.get(e.id) ?? -99) > Math.max(8, lo);
        // Passing at speed leaves only a few seconds, so sound promptly on arrival.
        if (at === undefined || fresh) {
          const quick = speed > 8 || hi <= 4;
          at = this.t + (quick ? (speed > 8 ? 0 : this.rng.range(0.1, 0.6)) : this.rng.range(Math.min(lo * 0.3, 4), Math.min(hi, Math.max(lo, 6))));
          this.next.set(e.id, at);
        }
        if (this.t < at) continue;
        const gap = Math.max(def.cooldown ?? 0, def.maxVoices === 1 ? Math.min(def.samples[0]?.dur ?? 0, 4) : 0);
        if (into < 0.35 || early || this.t - this.anyShot < 0.7 || !this.claim(e.cue, gap)) continue;
        out.push({ c: 'play', cue: e.cue, ...o });
        this.anyShot = this.t;
        this.next.set(e.id, this.t + Math.max(0.5, this.rng.range(lo, hi)));
      }
    }
    for (const id of this.active) this.left.delete(id);

    if (rain > 0.02 && !under) (map.rain ?? []).forEach((r, i) => {
      if (!this.bank.cues[r.cue]) return;
      const w = Math.max(0.01, r.width || 0.5);
      let lvl = Math.max(0, 1 - Math.abs(rain - r.peakAt) / w);
      if (rain > r.peakAt && !map.rain.some((o) => o.peakAt > r.peakAt && o.zone === r.zone)) lvl = 1;
      if (r.zone === 'covered') lvl *= indoor; else lvl *= r.zone === 'outdoor' ? 1 - indoor * 0.8 : 1;
      if (lvl > 0.02) this.cached.push([`amb:r${i}`, r.cue, { level: lvl * lin(r.gain), lp: r.zone === 'covered' ? undefined : cut, fade: 2 }]);
    });
    const th = map.thunder;
    if (th && !under && rain >= th.minRain && this.bank.cues[th.cue]) {
      this.soon.add(th.cue);
      if (this.thunderAt < 0) this.thunderAt = this.t + this.rng.range(th.every[0] * 0.5, th.every[1]);
      else if (this.t >= this.thunderAt) { out.push({ c: 'play', cue: th.cue, pan: this.rng.range(-0.6, 0.6), lp: cut }); this.thunderAt = this.t + this.rng.range(th.every[0], th.every[1]); }
    }
  }
}
