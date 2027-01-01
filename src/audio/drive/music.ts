import type { StingerId } from '../bank';
import { resolveMusic, stingerRef, trackAlias, type Cmd, type FullBank } from '../mix/commands';
import { courseMusic } from './course';
import type { AScene } from './frame';

/** Free-roam music sits under race music (-2.5 dB) so the city stays audible. */
export const ROAM_MUSIC = 0.42; // -7.5 dB

export const isRoam = (s: AScene) => s.mode === 'freeroam' || s.mode === 'lepak_cruise' || trackAlias(s.track) === 'roam';

/** Decides music and stingers for one scene. Pure; owns its own clock. */
export class MusicDirector {
  readonly id: string | null;
  state: 'idle' | 'waiting' | 'playing' | 'toFinal' | 'final' | 'done' = 'idle';
  private t = 0;
  private switchAt = 0;
  private resultsAt = -1;
  private resultsWanted = false;
  private overlay = false;
  private finalDone = false;
  private manual = false;
  private first = true;
  readonly enabled: boolean;

  constructor(readonly bank: FullBank, readonly scene: AScene) {
    this.enabled = scene.music !== false;
    const roam = isRoam(scene);
    this.id = roam && bank.music.roam ? resolveMusic(bank, 'roam') : courseMusic(bank, scene.track, scene.course);
  }

  dur(id: StingerId, dflt = 0) { const r = stingerRef(this.bank, this.id, id); return r ? r.dur || dflt : dflt; }
  has(id: StingerId) { return !!stingerRef(this.bank, this.id, id); }
  get hasOverlay() { return !!(this.id && this.bank.music[this.id]?.overlay) && this.state !== 'done' && this.state !== 'idle'; }

  private mus(seg: 'main' | 'final', fade: number, level?: number): Cmd {
    const race = this.scene.track !== 'menu' && !isRoam(this.scene) && this.scene.mode !== 'free';
    if (isRoam(this.scene)) level = (level ?? 1) * ROAM_MUSIC;
    return { c: 'music', id: this.id, seg, fade, ...(race ? { trim: true } : {}), ...(level !== undefined ? { level } : {}) };
  }

  private go(out: Cmd[], fade: number) {
    this.state = 'playing';
    if (this.id) out.push(this.mus('main', fade));
  }

  update(dt: number, ph: string, events: string[], out: Cmd[]) {
    if (!this.enabled) return;
    this.t += dt;
    if (this.first) {
      this.first = false;
      if (ph === 'menu' || ph === 'free' || isRoam(this.scene)) this.go(out, 1.2);
      else if (ph === 'countdown') {
        this.state = 'waiting';
        out.push(this.id ? { c: 'music', id: null, key: this.id, fade: 0.6 } : { c: 'music', id: null, fade: 0.6 });
        if (this.has('intro')) out.push({ c: 'stinger', id: 'intro' });
      } else if (ph !== 'finished') this.go(out, 0.8);
    }
    // Results without a local finish (time limit). Checked a frame late, since finish may arrive in the same frame.
    if (this.resultsWanted && (this.state === 'playing' || this.state === 'final' || this.state === 'toFinal')) { this.state = 'done'; out.push({ c: 'music', id: null, fade: 1 }); this.resultsAt = this.t + 1; }
    for (const e of events) {
      if (e === 'go' && this.state === 'waiting') this.go(out, 0);
      if (e === 'results') this.resultsWanted = true;
    }
    if (this.state === 'waiting' && ph === 'racing') this.go(out, 0);
    if (this.state === 'toFinal' && this.t >= this.switchAt) {
      this.state = 'final';
      if (this.id) out.push(this.mus('final', 0.05));
    }
    if (this.resultsWanted && this.state === 'done' && this.resultsAt >= 0 && this.t >= this.resultsAt) {
      this.resultsAt = -1;
      if (this.bank.music.results && !this.manual) out.push({ c: 'music', id: 'results', seg: 'main', fade: 1.5 });
    }
  }

  /** Returns true the single time per race the final-lap transition starts. */
  finalLap(out: Cmd[]): boolean {
    if (this.finalDone || this.state === 'done') return false;
    this.finalDone = true;
    if (!this.enabled || this.manual) return true;
    if (!this.has('finalLap')) {
      // Nothing to fill a gap: crossfade straight into the faster mix.
      this.state = 'final';
      if (this.id) out.push(this.mus('final', 1.2));
      return true;
    }
    const lead = 0.35;
    const len = Math.min(4.5, Math.max(1.2, this.dur('finalLap', 1.6) * 0.8));
    if (this.id) {
      out.push({ c: 'duck', db: 9, dur: lead + len });
      out.push(this.mus('main', 0, 0.25));
      // Silence the old mix under the stinger.
      out.push({ c: 'music', id: null, fade: 0.5, delay: lead });
    }
    out.push({ c: 'stinger', id: 'finalLap', delay: lead, duck: 9 });
    this.switchAt = this.t + lead + len;
    this.state = 'toFinal';
    return true;
  }

  /** `last`: every local player has finished. */
  finish(place: number, field: number, last: boolean, out: Cmd[], pick?: StingerId) {
    if (!this.enabled || this.state === 'done') return;
    const dflt: StingerId = place <= 1 ? 'finishWin' : place <= Math.max(3, Math.ceil(field / 2)) ? 'finishMid' : 'finishLow';
    const id: StingerId = pick && this.has(pick) ? pick : pick === 'record' ? 'finishWin' : dflt;
    const has = this.has(id);
    if (has) out.push({ c: 'stinger', id });
    if (!last) return;
    if (has || !this.id) out.push({ c: 'music', id: null, fade: 0.4 });
    else if (this.state === 'playing' || this.state === 'final') out.push(this.mus(this.state === 'final' ? 'final' : 'main', 0, 0.4));
    else if (this.state === 'toFinal') out.push(this.mus('final', 1, 0.4));
    if (this.overlay) { out.push({ c: 'overlay', on: false }); this.overlay = false; }
    this.state = 'done';
    this.resultsAt = this.t + Math.max(2, this.dur(id, 3)) + 0.3;
  }

  setOverlay(on: boolean, out: Cmd[]) {
    const want = on && this.enabled && (this.state === 'playing' || this.state === 'final' || this.state === 'toFinal');
    if (want !== this.overlay) { this.overlay = want; out.push({ c: 'overlay', on: want }); }
  }

  /** A caller took over with setMusic(). */
  override() { this.manual = true; this.first = false; this.state = 'idle'; }
}
