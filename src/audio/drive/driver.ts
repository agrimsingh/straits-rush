/** Pure, deterministic game audio driver: normalised frames in, mixer commands out. */
import { Rng } from '../../core/rng';
import type { StingerId } from '../bank';
import type { AmbienceMap } from '../ambience/types';
import { resolveEngine, type Cmd, type FullBank, type Placement, type V3 } from '../mix/commands';
import { AmbienceDirector } from './ambience';
import { courseMap } from './course';
import { engineState, stepEngine, type EngineState } from './engine';
import { hitTier, itemFamily, type AEvent, type AFrame, type AScene, type KFrame } from './frame';
import { MusicDirector, isRoam } from './music';

type LoopO = Omit<Extract<Cmd, { c: 'loop' }>, 'c' | 'id' | 'cue'>;
type Held = { cmd: Extract<Cmd, { c: 'loop' | 'engine' }>; seen: number; t: number };

interface KS {
  eng: EngineState; heard: boolean; prev: KFrame | null; scrape: number; draft: boolean; rescue: number;
  warn: number; wrong: number; place: number; placeT: number; rev: number; revT: number; count: number; calm: number;
}

const RIVAL = 0.5; // rivals sit 6 dB under the local player
const MAX_RIVALS = 4, RIVAL_RANGE = 70, MAX_ENTS = 4;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const SURF: Record<string, string> = { kerb: 'drive.kerb', curb: 'drive.kerb', rumble: 'drive.kerb', grass: 'drive.grass', dirt: 'drive.dirt', mud: 'drive.dirt', gravel: 'drive.dirt', sand: 'drive.sand' };
const COIN_STEPS = [0, 2, 4, 5, 7, 9];
export const surfCue = (k: KFrame) => SURF[k.surf] ?? (k.off > 0.5 ? 'drive.grass' : 'drive.tyre');

/** Substitutes when a bank lacks a particular boost. */
function boosts(c: string) {
  const big = c === 'boost.item' || c === 'boost.pad' || c === 'boost.drift.3';
  const alt = big ? ['boost.pad', 'boost.item', 'boost.drift.3', 'boost.drift.2', 'boost.drift.1']
    : c === 'boost.launch' ? ['boost.drift.2', 'boost.pad', 'boost.drift.1'] : ['boost.small', 'boost.drift.1', 'boost.drift.2', 'boost.pad'];
  return [c, ...alt, 'boost.small'];
}

function boostCue(s = '', l = 0, dur = 1) {
  switch (s) {
    case 'drift': return `boost.drift.${clamp(l || (dur > 1.5 ? 3 : dur > 0.9 ? 2 : 1), 1, 3)}`;
    case 'pad': return 'boost.pad';
    case 'item': return 'boost.item';
    case 'start': case 'launch': return 'boost.launch';
    case 'trick': return 'boost.trick';
    case 'slipstream': case 'draft': return 'boost.draft';
    case 'coin': case 'coins': return '';
    default: return 'boost.small';
  }
}

export interface DriverOpts { bank: FullBank; scene: AScene; ambience?: AmbienceMap }

export class Driver {
  readonly bank: FullBank;
  readonly scene: AScene;
  readonly music: MusicDirector;
  readonly amb: AmbienceDirector;
  private rng: Rng;
  private ks = new Map<number, KS>();
  private held = new Map<string, Held>();
  private cool = new Map<string, number>();
  private ents = new Map<number, string>();
  private n = 0;
  t = 0;
  private out: Cmd[] = [];
  private f!: AFrame;
  private byId = new Map<number, KFrame>();
  private local = new Map<number, number>();
  private sawPass = false;
  private done = new Set<number>();
  private raceT = 0;
  maxRivals = MAX_RIVALS;
  private records = new Set<number>();
  private field = 0;
  private closest = -1;
  private crowd = 1;
  private perCue = new Map<string, number>();
  private pendingGrant = new Map<number, number>();

  constructor(o: DriverOpts) {
    this.bank = o.bank; this.scene = o.scene;
    this.rng = new Rng(`${o.scene.seed ?? 1}:audio`);
    this.music = new MusicDirector(o.bank, o.scene);
    this.amb = new AmbienceDirector(o.scene.track === 'menu' ? undefined : isRoam(o.scene) ? o.ambience : courseMap(o.ambience, o.scene.track, o.scene.course), o.bank, isRoam(o.scene) ? 'roam' : o.scene.track, this.rng.fork('amb'), !isRoam(o.scene) && o.scene.mode !== 'free');
  }

  engineOf(id: number) { return this.ks.get(id)?.eng; }
  has(cue: string) { return !!this.bank.cues[cue]?.samples?.length; }
  /** First existing cue among candidates. */
  first(...c: string[]) { return c.find((x) => x && this.has(x)) ?? ''; }

  /** Commands that stop everything this driver started. */
  end(): Cmd[] { this.held.clear(); return [{ c: 'reset', fade: 0.4 }]; }

  /** Rate limit for repeated triggers. */
  private once(key: string, gap: number) {
    const at = this.cool.get(key);
    if (at !== undefined && this.t - at < gap) return false;
    this.cool.set(key, this.t);
    return true;
  }

  // ---------------------------------------------------------------- output helpers

  private place(k: KFrame | undefined, extra: Placement = {}): Placement {
    if (!k) return extra;
    const li = this.local.get(k.id);
    return li !== undefined ? { ...extra, ...(this.f.L.length > 1 ? { at: li } : {}) } : { pos: k.p, vel: k.v, ...extra };
  }

  private near(p: V3) { let d = Infinity; for (const l of this.f.L) d = Math.min(d, dist(p, l.pos)); return d; }

  /** Swaps back and forth within a pack cancel out. */
  private passed = new Map<number, { up: boolean; t: number }>();
  private worthPassing(id: number, up: boolean) {
    if (!this.local.has(id)) return false;
    const p = this.passed.get(id);
    this.passed.set(id, { up, t: this.t });
    return !p || p.up === up || this.t - p.t > 2;
  }

  /**
   * Play a cue for kart `id`. `who`: 'me' local only, 'near' also the closest rival, 'all' any nearby.
   */
  private shot(cues: string | string[], id: number | undefined, who: 'me' | 'near' | 'all' = 'all', x: Partial<Extract<Cmd, { c: 'play' }>> = {}, gap = 0.08) {
    const cue = typeof cues === 'string' ? (this.has(cues) ? cues : '') : this.first(...cues);
    if (!cue) return false;
    if (id === undefined) { if (this.once(`g:${cue}`, gap)) this.out.push({ c: 'play', cue, ...x }); return true; }
    const k = this.byId.get(id);
    if (!k) return false;
    const me = this.local.has(id);
    if (!me && (who === 'me' || this.near(k.p) > (this.bank.cues[cue].range ?? 70))) return false;
    const bg = !me && this.local.size > 0;
    if (bg && who === 'near' && (id !== this.closest || this.near(k.p) > 18)) return false;
    if (!this.once(`${id}:${cue}`, gap) || (bg && (!this.once(`r:${cue}`, who === 'near' ? 3 : 1) || (who === 'near' && !this.once('r:near', 0.6))))) return false;
    const pl: Placement & { pri?: number } = this.place(k);
    if (!me) pl.pri = (this.bank.cues[cue].pri ?? 50) - 20;
    this.out.push({ c: 'play', cue, ...pl, ...x, ...(bg ? { level: (x.level ?? 1) * RIVAL } : {}) });
    return true;
  }

  private vox = { loop: (id: string, cue: string, o: LoopO) => this.loop(id, cue, o) };

  private hold(cmd: Held['cmd']) {
    const h = this.held.get(cmd.id);
    if (!h) { this.held.set(cmd.id, { cmd, seen: this.n, t: this.t }); this.out.push(cmd); return; }
    h.seen = this.n;
    const a = h.cmd as any, b = cmd as any;
    const change = a.cue !== b.cue || a.eng !== b.eng || !a.pos !== !b.pos || a.lod !== b.lod;
    if (!change) {
      if (this.t - h.t < 0.03) return;
      const moved = Math.abs((a.level ?? 1) - (b.level ?? 1)) > 0.015 || Math.abs((a.rate ?? 1) - (b.rate ?? 1)) > 0.004 ||
        Math.abs((a.rpm ?? 0) - (b.rpm ?? 0)) > 0.006 || Math.abs((a.load ?? 0) - (b.load ?? 0)) > 0.03 || Math.abs((a.lift ?? 1) - (b.lift ?? 1)) > 0.003 ||
        Math.abs((a.pan ?? 0) - (b.pan ?? 0)) > 0.03 || (a.lp ?? 0) !== (b.lp ?? 0) || (a.pos && b.pos && (dist(a.pos, b.pos) > 0.3 || (a.vel && b.vel && dist(a.vel, b.vel) > 1)));
      if (!moved) return;
    }
    if (cmd.c === 'loop' && !change && cmd.lp === undefined && a.lp !== undefined) cmd.lp = 20000;
    h.cmd = cmd; h.t = this.t;
    this.out.push(cmd);
  }
  private loop(id: string, cue: string, o: LoopO) {
    if (!cue || !this.has(cue)) return;
    if ((o.level ?? 1) < (this.held.has(id) ? 0.02 : 0.05)) return;
    this.hold({ c: 'loop', id, cue, ...o, level: Math.round((o.level ?? 1) * 100) / 100 });
  }

  // ---------------------------------------------------------------- frame

  step(f: AFrame): Cmd[] {
    const out: Cmd[] = (this.out = []);
    const dt = clamp(f.dt || 0, 0, 0.25);
    this.f = f; this.t += dt; this.n++;
    if (f.ph === 'racing') this.raceT += dt;
    this.byId.clear(); this.local.clear();
    this.field = Math.max(this.field, f.n ?? f.K.length);
    for (const k of f.K) this.byId.set(k.id, k);
    f.L.forEach((l, i) => { if (l.k >= 0 && this.byId.has(l.k)) this.local.set(l.k, i); });
    if (f.L.length) out.push({ c: 'listen', l: f.L.map(({ k: _k, ...l }) => l) });

    for (const k of f.K) if (!this.ks.has(k.id)) this.ks.set(k.id, { eng: engineState(), heard: false, prev: null, scrape: 0, draft: false, rescue: 0, warn: 0, wrong: 0, place: k.place, placeT: 0, rev: 0, revT: 0, count: 0, calm: 0 });

    this.music.update(dt, f.ph, f.ev.map((e) => e.e), out);
    this.selectRivals();
    // A final-lap event in the same frame supersedes a plain lap event.
    for (const e of f.ev) if (e.e === 'record' && e.k !== undefined) this.records.add(e.k);
    for (const e of f.ev) if (!(e.e === 'lap' && f.ev.some((o) => o.e === 'final' && o.k === e.k))) this.event(e);
    let invincible = false;
    this.perCue.clear();
    // Local karts claim their loops before rivals do.
    for (const k of f.K) if (this.local.has(k.id) && k.fin !== 2) this.kart(k, this.ks.get(k.id)!, dt);
    for (const k of f.K) {
      const s = this.ks.get(k.id)!;
      if (!this.local.has(k.id) && s.heard && k.fin !== 2) this.kart(k, s, dt);
      if (this.local.has(k.id) && k.fx.includes('showtime')) invincible = true;
      s.prev = k;
    }
    this.music.setOverlay(invincible, out);
    this.entities();
    this.amb.update(f, this.vox, out);

    for (const [id, h] of this.held) if (h.seen !== this.n) {
      this.held.delete(id);
      out.push({ c: 'stop', id, fade: h.cmd.c === 'loop' ? Math.min(1.5, h.cmd.fade ?? 0.15) : 0.25 });
    }
    return out;
  }

  private selectRivals() {
    const cand: [number, KS][] = [];
    for (const k of this.f.K) {
      const s = this.ks.get(k.id)!;
      if (this.local.has(k.id) || k.fin === 2) { s.heard = false; continue; }
      const d = this.near(k.p) - (s.heard ? 6 : 0);
      s.heard = false;
      if (d < RIVAL_RANGE) cand.push([d, s]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const n = Math.min(this.maxRivals, cand.length);
    let close = 0;
    for (let i = 0; i < n; i++) { cand[i][1].heard = true; if (cand[i][0] < 15) close++; }
    this.closest = -1;
    if (n) for (const [id, s] of this.ks) if (s === cand[0][1]) this.closest = id;
    // Several engines bunched together are turned down as a group.
    this.crowd = Math.round(10 / Math.sqrt(Math.max(1, close))) / 10;
  }

  private kart(k: KFrame, s: KS, dt: number) {
    const me = this.local.has(k.id), pl = this.place(k), prev = s.prev;
    const frac = Math.abs(k.s) / Math.max(5, k.top), id = (n: string) => `k${k.id}:${n}`;
    const free = !me && !this.local.size;
    const split = this.f.L.length > 1 ? 0.7 : 1;
    const L = (n: string, cue: string, level: number, x: LoopO = {}) => {
      const cap = this.bank.cues[cue]?.maxVoices;
      if (cap && level > 0.05) {
        const used = this.perCue.get(cue) ?? 0;
        if (!me && used >= cap) return;
        this.perCue.set(cue, used + 1);
      }
      this.loop(id(n), cue, { ...pl, level: level * (me ? split : free ? 1 : RIVAL), ...x });
    };

    // Grid revs for rivals and AI.
    let bias = 0;
    if (k.grid && this.f.ph === 'countdown' && (!me || k.ai)) {
      s.revT -= dt;
      if (s.revT <= 0) { s.rev = s.rev ? 0 : s.count <= 1 && s.count > 0 ? 1 : this.rng.chance(0.55) ? this.rng.range(0.4, 1) : 0; s.revT = this.rng.range(0.15, 0.6); }
      bias = s.rev;
    }
    const ev = stepEngine(s.eng, k, dt, bias);
    if (ev === 'shift') this.shot('drive.shift', k.id, 'me', { level: 0.8 }, 1);
    if (ev === 'overrun') this.shot('drive.overrun', k.id, 'me', {}, 2.5);

    const eng = resolveEngine(this.bank, k.kart);
    if (eng) {
      const g = s.eng;
      this.hold({ c: 'engine', id: id('e'), eng, rpm: Math.round(g.rpm * 500) / 500, load: Math.round(g.load * 100) / 100, lift: Math.round(g.lift * 500) / 500,
        level: (k.m === 'recover' ? 0.3 : k.m === 'glide' ? 0.6 : 1 + 0.04 * Math.round(g.boost * 5)) * (me ? split : (free ? 1 : RIVAL) * this.crowd), ...pl, ...(me ? {} : { lod: 1, range: RIVAL_RANGE + 10 }) });
    }

    if (prev?.hop && !k.hop && (k.m === 'ground' || k.m === 'water')) this.shot(k.m === 'water' ? ['water.hop', 'drive.hopland'] : 'drive.hopland', k.id, 'me', {}, 0.2);

    const ground = k.m === 'ground', water = k.m === 'water';
    const sp = clamp(frac, 0, 1.3);
    if (k.m === 'recover') s.rescue = Math.max(s.rescue, 0.3);
    s.rescue -= dt;
    if (s.rescue > 0) L('rot', 'rescue.rotor', 1, { fade: 0.4 });

    // Shared by everyone nearby.
    if (water) L('wake', 'water.wake', clamp(sp * 1.3, 0, 1), { rate: 0.85 + sp * 0.3 });
    if (k.m === 'rail') L('rail', 'rail.loop', 0.5 + 0.5 * Math.min(1, sp), { rate: 0.8 + sp * 0.3 });
    if (k.m === 'wall') L('wr', 'wallride.loop', 1, { rate: 0.85 + sp * 0.3 });
    if (k.m === 'glide') L('gl', 'glide.loop', 0.6 + 0.4 * Math.min(1, sp), { rate: 0.85 + sp * 0.3, fade: 0.3 });
    if (ground && k.dr >= 0 && (me || free)) L('dr', this.first('drift.loop', 'drive.skid'), clamp(0.4 + sp * 0.7, 0, 1), { rate: 0.92 + sp * 0.15 });
    for (const fx of k.fx) {
      if (fx === 'showtime' && me && this.music.hasOverlay) continue;
      if (fx === 'tow_line' && this.f.E.some((e) => e.item === fx && e.own === k.id)) continue;
      if (fx === 'kopi_boost' && !me) continue;
      L('fx:' + fx, `${fx}.loop`, 1, { fade: 0.15 });
    }
    if (!me && !free) return;
    if (k.spin) L('spin', 'hit.spin', 1, { fade: 0.08 });
    if (!me) return;

    s.calm = k.dr >= 0 || k.hop ? 1 : Math.max(0, s.calm - dt);
    if (ground) {
      const sc = surfCue(k), cue = this.first(sc, 'drive.tyre');
      L('surf', cue, clamp(sp * (cue === 'drive.tyre' ? 1 : 1.8), 0, 1), { rate: 0.8 + sp * 0.35, fade: 0.12 });
      if (k.dr < 0 && cue === 'drive.tyre') {
        const brake = k.br > 0.5 && k.s > 6 ? 0.8 : 0;
        // Slip that lingers after a drift ends is not a slide.
        const lat = s.calm > 0 ? 0 : clamp((k.slide - 0.12) * 4, 0, 1);
        L('skid', 'drive.skid', Math.max(brake, lat) * clamp(sp * 2, 0, 1), { rate: 0.95 + sp * 0.1 });
      }
    }
    if (k.dr > 0 && (ground || k.hop)) {
      // Keyed loops stay in tune: charge builds through level and brightness.
      const c = k.dr < 3 ? Math.round(clamp(k.cf ?? 0.5, 0, 1) * 8) / 8 : 1;
      L('chg', `drift.charge.${k.dr}`, 0.7 + 0.4 * c, { fade: 0.05, lp: Math.round(1800 * Math.pow(10, c)) });
    }
    if (water) {
      L('widle', 'water.idle', clamp(1 - sp * 3, 0, 1), { fade: 0.5 });
      if (k.dr >= 0) L('wskid', 'water.skid', clamp(sp * 1.3, 0, 1));
    }
    if (k.m !== 'recover') {
      L('wind', 'drive.wind', clamp((sp - 0.3) * 1.2, 0, 1), { rate: 0.85 + sp * 0.25, fade: 0.3 });
      if (k.bo > 0) { L('bo', 'boost.loop', 1, { fade: 0.1 }); L('bw', 'drive.boostwind', 1, { fade: 0.2 }); }
      if (s.draft || k.draft > 0.15) L('draft', 'draft.loop', clamp(0.3 + k.draft, 0, 1) * (k.m === 'ground' ? 1 : 0), { fade: 0.25 });
    }
    s.scrape = k.wall ? 0.2 : s.scrape - dt;
    if (s.scrape > 0 && sp > 0.15 && ground) L('scr', 'hit.scrape', clamp(sp * 1.5, 0, 1), { fade: 0.06 });

    // Items and race feedback.
    if (k.roll) { L('roll', 'pickup.roll', 1, { fade: 0.04 }); this.pendingGrant.delete(k.id); }
    else if (this.t >= (this.pendingGrant.get(k.id) ?? Infinity)) { this.pendingGrant.delete(k.id); this.shot('pickup.granted', k.id, 'me', {}, 0.5); } // granted without a roll
    s.warn -= dt;
    if (k.thr && !k.fin && s.warn <= 0) {
      const [it, eta, br] = k.thr;
      const urgency = clamp(1 - eta / 5, 0, 1);
      // Bearing + = left; mixer pan + = right.
      const pan = Math.round(-Math.sin(br) * 7) / 10;
      if (this.once(`warn:${k.id}:${it}`, 6)) this.shot([`${it}.warn`, 'threat.warn'], k.id, 'me', { pan, pri: 98 }, 0.15);
      else this.shot('threat.warn', k.id, 'me', { pan, pitch: Math.round(urgency * 3), pri: 98, level: 0.7 + urgency * 0.3 }, 0.15);
      if (this.once(`thr:${k.id}`, 1.5)) this.out.push({ c: 'duck', db: 4, dur: 1.6, engine: true });
      s.warn = 1.2 - urgency * 0.6;
    }
    s.wrong -= dt;
    if (k.wrong && !k.fin && s.wrong <= 0) { this.shot('race.wrongway', k.id, 'me', {}, 1); s.wrong = 2; }

    // Fallback for sims that emit no overtake events.
    if (!this.sawPass && this.f.ph === 'racing' && !k.fin && k.place !== s.place) {
      s.placeT += dt;
      if (s.placeT > 0.5) {
        if (this.raceT > 4) this.shot(k.place < s.place ? 'race.overtake' : 'race.overtaken', k.id, 'me', {}, 1.5);
        s.place = k.place; s.placeT = 0;
      }
    } else { s.placeT = 0; if (this.sawPass) s.place = k.place; }
  }

  /** `<item>.loop.<phase>`, else the travel loop except where a one-shot covers the phase. */
  private entLoop(item: string, ph: string) {
    const own = `${item}.loop.${ph}`;
    if (this.has(own)) return own;
    if (ph === 'fade' || ph === 'strike' || (ph === 'windup' && this.has(`${item}.windup`))) return '';
    return this.has(`${item}.loop`) ? `${item}.loop` : '';
  }

  private entities() {
    const cand: [number, (typeof this.f.E)[number]][] = [];
    const seen = new Map<number, string>();
    for (const e of this.f.E) {
      seen.set(e.id, e.ph);
      const was = this.ents.get(e.id);
      if (was && was !== e.ph) this.phase(e.item, e.ph, e.p, e.id, e.tgt);
      else if (!was && this.n > 1 && e.t < 0.5 && (e.ph === 'strike' || e.ph === 'windup')) this.phase(e.item, e.ph, e.p, e.id, e.tgt);
      const cue = this.entLoop(e.item, e.ph);
      if (!cue) continue;
      const d = this.near(e.p);
      const mine = e.tgt >= 0 && this.local.has(e.tgt);
      if (d < (mine ? 150 : this.bank.cues[cue].range ?? 80)) cand.push([d - (mine ? 100 : 0), e]);
    }
    this.ents = seen;
    cand.sort((a, b) => a[0] - b[0]);
    for (const [d0, e] of cand.slice(0, MAX_ENTS)) {
      const mine = e.tgt >= 0 && this.local.has(e.tgt);
      const d = mine ? d0 + 100 : d0;
      const cue = this.entLoop(e.item, e.ph);
      const rise = this.bank.cues[cue].keyRoot !== undefined ? 0 : mine ? clamp(1 - d / 60, 0, 1) * 0.3 : e.ph === 'windup' || e.ph === 'lob' ? e.t * 0.2 : 0;
      this.loop(`e${e.id}`, cue, { pos: e.p, vel: e.v, level: 1, rate: 1 + rise, fade: 0.06, ...(mine ? { range: 150 } : {}) });
    }
  }

  private world(cues: string[], p: V3 | undefined, key: string, gap = 0.3, x: Placement = {}) {
    const cue = this.first(...cues);
    if (!cue || !p || this.near(p) > (x.range ?? this.bank.cues[cue].range ?? 70) || !this.once(key, gap)) return;
    this.out.push({ c: 'play', cue, pos: p, ...x });
  }
  private phase(item: string, ph: string, p: V3 | undefined, id: number | undefined, tgt = -1) {
    if (ph === 'windup') {
      const s = this.ks.get(tgt);
      if (this.local.has(tgt) && this.has(`${item}.windup`)) { if (this.once(`ph${id}:w`, 3)) { this.shot(`${item}.windup`, tgt, 'me', { pri: 99 }); if (s) s.warn = 2.5; } }
      else this.world([`${item}.windup`], p, `ph${id}:w`, 1);
    }
    if (ph === 'fade' && item === 'sky_toll') this.world(['sky_toll.end'], p, `x${id}`, 4);
    // A hunter's strike and the blast it spawns are one event.
    if (ph === 'strike') this.world([`${item}.burst`, `${item}.hit`], p, item === 'sky_toll' ? 'toll:s' : `ph${id}:s`, 1, { range: 120 });
  }

  /** Karts whose only boost was a coin pickup; those end silently. */
  private quietBoost = new Set<number>();

  // ---------------------------------------------------------------- events

  private event(e: AEvent) {
    const k = e.k !== undefined ? this.byId.get(e.k) : undefined;
    const s = e.k !== undefined ? this.ks.get(e.k) : undefined;
    const id = e.k;
    const me = id !== undefined && this.local.has(id);
    const water = k?.m === 'water';
    switch (e.e) {
      case 'count':
        this.shot('race.count', undefined, 'all', {}, 0.3);
        for (const o of this.ks.values()) o.count = e.v ?? 0;
        break;
      case 'go': this.shot('race.go', undefined, 'all', {}, 1); break;
      case 'launch': this.shot(boosts('boost.launch'), id, 'me', {}, 1); break;
      case 'stall': this.shot('launch.stall', id, 'all', {}, 1); break;
      case 'hop': if (this.once(`hop:${id}`, 0.15)) this.shot(water ? ['water.hop', 'drive.hop'] : 'drive.hop', id, 'me'); break;
      case 'drift': this.shot('drift.start', id, 'near', {}, 0.6); break;
      case 'tier': if (e.l) this.shot(`drift.tier.${clamp(e.l, 1, 3)}`, id, 'me', {}, 0.1); break;
      case 'driftEnd': break;
      case 'boost': {
        const c = boostCue(e.s, e.l, e.v);
        if (!c) { if (id !== undefined && !(s?.prev?.bo)) this.quietBoost.add(id); break; }
        this.quietBoost.delete(id!);
        if (s) s.eng.kick = c === 'boost.drift.1' || c === 'boost.small' ? 0.6 : 1;
        const own = this.has(c) ? {} : { level: 0.8 };
        if (c === 'boost.launch') this.shot(boosts(c), id, 'me', own, 1);
        else this.shot(boosts(c), id, c.startsWith('boost.drift') || c === 'boost.small' ? 'me' : 'near', own, 0.6);
        break;
      }
      case 'boostEnd': if (this.quietBoost.delete(id!)) break; this.shot('boost.end', id, 'me', {}, 0.3); break;
      case 'trick': this.shot('drive.trick', id, 'near', {}, 0.6); break;
      case 'takeoff': if (!(id !== undefined && !this.once(`hop:${id}`, 0.15))) this.shot('drive.takeoff', id, 'me', {}, 0.4); break;
      case 'land': {
        const imp = e.v ?? 8, air = e.o ?? s?.prev?.air ?? 1;
        if (e.t === 'water' || water) { if (this.once(`wet:${id}`, 0.5)) this.shot(['water.land', 'water.enter'], id); }
        else if (s?.prev?.hop || air < 0.35) this.shot('drive.hopland', id, 'me', {}, 0.2);
        else this.shot(imp >= 18 ? ['drive.land.hard', 'drive.land'] : 'drive.land', id, this.near(k?.p ?? [0, 0, 0]) < 30 ? 'all' : 'me', { level: clamp(0.4 + imp / 24, 0.5, 1) }, 0.2);
        break;
      }
      case 'draft': if (s && e.s !== 'state') s.draft = true; this.shot('draft.start', id, 'me', {}, 1.5); break;
      case 'draftEnd': if (s) s.draft = false; break;
      case 'surface': {
        const now = e.s ?? (water ? 'water' : k?.surf), was = e.t ?? (s?.prev?.m === 'water' ? 'water' : s?.prev?.surf);
        if (now === 'water' && was !== 'water') { if (this.once(`wet:${id}`, 0.5)) this.shot('water.enter', id); }
        else if (was === 'water' && now !== 'water') this.shot('water.exit', id, 'all', {}, 0.5);
        break;
      }
      case 'splash': if (this.once(`wet:${id}`, 0.5)) this.shot(water ? ['water.land', 'water.enter'] : ['water.enter', 'water.land'], id, 'all', { level: clamp(0.5 + (e.v ?? 10) / 20, 0.5, 1) }); break;
      case 'glide.on': this.shot('glide.open', id, 'all', {}, 0.5); break;
      case 'glide.off': this.shot('glide.close', id, 'me', {}, 0.5); break;
      case 'rail.on': case 'wallride.on': this.shot(e.e, id, 'all', {}, 0.5); break;
      case 'rail.off': case 'wallride.off': this.shot(e.e, id, 'me', {}, 0.5); break;
      case 'wall': {
        const imp = e.v ?? 8;
        if (s && imp < 12) s.scrape = 0.3;
        if (imp > 2) this.shot(imp >= 12 ? 'hit.wall.heavy' : 'hit.wall.light', id, 'all', { level: clamp(0.5 + imp / 15, 0.5, 1) }, 0.35);
        break;
      }
      case 'bump': {
        const other = e.o !== undefined && this.local.has(e.o);
        // Both participants may report the same bump.
        if (this.once(`bump:${Math.min(id ?? 0, e.o ?? 99)}:${Math.max(id ?? 0, e.o ?? 99)}`, 0.3)) {
          const imp = e.v ?? 5;
          if (imp < 2.5) break;
          this.shot(imp > 8 ? 'hit.bump.heavy' : 'hit.bump.light', !me && other ? e.o : id, imp > 8 ? 'all' : 'near', { level: clamp(0.6 + imp / 12, 0.6, 1) }, 0.25);
        }
        break;
      }
      case 'knock':
        if (this.f.ev.some((o) => o.e === 'i.hit' && o.k === id)) break;
        if (e.s) this.shot(`${e.s}.hit`, id, 'all', {}, 0.3);
        this.shot('hit.knock', id, 'all', {}, 0.5);
        break;
      case 'rescue':
        if (this.once(`resc:${id}`, 2.5)) {
          if (s) s.rescue = 0.6;
          this.shot('rescue.horn', id, 'all', {}, 2);
          this.shot('rescue.attach', id, 'me', { delay: 0.7 }, 2);
        }
        break;
      case 'respawn':
        if (s) s.rescue = 0.8;
        if (this.once(`resc:${id}`, 4)) { this.shot('rescue.horn', id, 'me', {}, 2); this.shot('rescue.release', id, 'me', { delay: 0.6 }, 1); }
        else this.shot('rescue.release', id, 'me', {}, 1);
        break;
      case 'coin': {
        const total = e.v ?? 1, cap = this.scene.coinCap ?? 10;
        if ((e.l ?? 1) < 0) this.shot('guli.lost', id, 'me', {}, 0.3);
        else if (total >= cap && total - (e.l ?? 1) < cap) this.shot(['guli.full', 'guli.get'], id, 'me');
        else this.shot('guli.get', id, 'me', { pitch: COIN_STEPS[clamp(Math.round(((total - 1) / Math.max(1, cap - 1)) * 5), 0, 5)] }, 0.03);
        break;
      }
      case 'lap': if (!this.done.has(id!)) this.shot('race.lap', id, 'me', {}, 1); break;
      case 'gate': this.shot(['race.lap', 'ui.points'], id, 'me', {}, 2); break;
      case 'cue': this.shot([e.s ?? '', e.t ?? ''], undefined, 'all', {}, 0.2); break;
      case 'award': {
        const st = (e.s ?? '').split('|').find((q) => this.music.has(q as StingerId)) as StingerId | undefined;
        if (st) this.out.push({ c: 'stinger', id: st }); else this.shot(e.t ?? '', undefined);
        break;
      }
      case 'final':
        if (me && !this.done.has(id!) && this.music.finalLap(this.out)) this.shot('race.final', id, 'me', {}, 1);
        else if (me && this.local.size > 1 && !isRoam(this.scene)) this.shot('race.final', id, 'me', {}, 30);
        break;
      case 'pass':
        this.sawPass = true;
        if (this.raceT < 3) break;
        if (me) { if (this.worthPassing(id!, true)) this.shot('race.overtake', id, 'me', {}, 2.5); }
        else if (e.o !== undefined && this.worthPassing(e.o, false)) this.shot('race.overtaken', e.o, 'me', {}, 3);
        break;
      case 'wrong': if (this.shot('race.wrongway', id, 'me', {}, 1) && s) s.wrong = 2; break;
      case 'finish': {
        if (!me || this.done.has(id!)) break;
        this.done.add(id!);
        const last = [...this.local.keys()].every((x) => this.done.has(x));
        const place = e.s === 'out' ? 99 : (e.s === 'gp' ? k?.place : e.v) || k?.place || 1;
        const solo = this.scene.mode === 'timetrial' || this.scene.mode === 'clock_run';
        this.music.finish(place, this.field, last, this.out, this.records.has(id!) ? 'record' : solo ? 'finishMid' : undefined);
        break;
      }
      default: if (e.e.startsWith('i.')) this.item(e, me);
    }
  }

  private item(e: AEvent, me: boolean) {
    const it = itemFamily(e.s), id = e.k;
    switch (e.e) {
      case 'i.pickup':
        if (me) {
          this.shot((e.v ?? 1) > 1 ? ['pickup.double', 'pickup.get'] : 'pickup.get', id, 'me', {}, 0.1);
          if (e.u !== 'sim') this.pendingGrant.set(id!, this.t + 0.35);
        }
        else if (this.once('rivalbox', 2)) this.shot('pickup.get', id, 'near', { range: 25, level: 0.8 }, 0.1);
        break;
      case 'i.granted': if (id !== undefined) this.pendingGrant.delete(id); this.shot('pickup.granted', id, 'me', {}, 0.5); break;
      case 'i.slotMoved': this.shot('pickup.shift', id, 'me'); break;
      case 'i.used': this.shot([e.u && e.u !== 'sim' ? `${e.u}.use` : '', `${it}.use`], id, it === 'kopi_boost' || it === 'showtime' || it === 'guli_tin' ? 'near' : 'all', {}, 0.05); break;
      case 'i.phase': this.phase(it, e.u ?? '', e.p, e.id, e.o !== undefined && e.o >= 0 ? e.o : this.f.E.find((q) => q.id === e.id)?.tgt ?? -1); break;
      case 'i.bounced': if (e.p) this.world([`${it}.bounce`], e.p, `b${e.id}`, 0.1); else this.shot(`${it}.bounce`, id); break;
      case 'i.hit': {
        if (e.u === 'sim' && !this.has(`${it}.hit`) && !this.has(`${it}.use`)) { this.shot(['hit.knock', `hit.${hitTier(e.t)}`], id, 'all', {}, 0.4); break; }
        this.shot(`${it}.hit`, id, 'all', {}, 0.2);
        this.shot(me ? [`hit.${hitTier(e.t, it)}`, 'hit.knock'] : ['hit.knock', `hit.${hitTier(e.t, it)}`], id, me || !this.has(`${it}.hit`) ? 'all' : 'near', {}, 0.3);
        break;
      }
      case 'i.blocked': {
        const by = e.u && e.u !== 'sim' ? itemFamily(e.u) : 'chope_lane';
        this.shot(by === 'protected' ? [`${it}.bounce`, 'item.poof'] : [`${by}.block`, `${by}.hit`, `${it}.bounce`], id, 'all', {}, 0.2);
        break;
      }
      case 'i.destroyed':
        if (e.u !== 'arrived' && e.u !== 'absorbed') this.world([`${it}.end`, 'item.poof'], e.p, `x${e.id}`, 1);
        break;
      case 'i.expired':
        if (e.u === 'arrived' || e.u === 'absorbed' || e.u === 'broken' || it === 'ice_kacang') break;
        if (it === 'sky_toll' && this.t - (this.cool.get('toll:s') ?? -99) < 5) break; // the blast entity expiring
        if (this.has(`${it}.loop`) || this.has(`${it}.end`)) this.world([`${it}.end`, 'item.poof'], e.p, `x${e.id}`, 1);
        break;
      case 'i.lost': this.shot('item.lost', id, 'me', {}, 0.3); break;
      case 'i.effectEnding': this.shot(`${it}.end`, id, 'me', {}, 1); break;
      case 'i.effectEnd': if (e.u !== 'stunned' && e.u !== 'protected' && !(e.u === 'boost' && it !== 'kopi_boost')) this.shot(`${it}.end`, id, 'me', {}, 4); break;
      case 'i.threat': {
        const s = id !== undefined ? this.ks.get(id) : undefined;
        if (me && s && s.warn <= 0 && this.once(`warn:${id}:${it}`, 6)) { this.shot([`${it}.warn`, 'threat.warn'], id, 'me', { pri: 98 }, 0.3); s.warn = 1; this.out.push({ c: 'duck', db: 4, dur: 1.2, engine: true }); }
        break;
      }
    }
  }
}
