import { asGoals, asTier } from './records';
import { Rng } from '../../core/rng';
import { beforeRaceLoad } from '../../phone/menus/shell';
import { isPhone } from '../../phone/mode';
import { beforeLaunch, launchFailed, launchStarted } from '../../safeguards/launch';
import { holdForSettle, wantsStartHold } from '../../safeguards/startHold';
import type { GameOptions, RaceSession } from '../../core/world-types';
import type { RacerSetup } from '../../sim/sim';
import { arriveInside, playArea } from '../map/edge';
import { hasHookSupport } from './content';
import { DEFAULTS, engineMode, type Catalog } from './catalog';
import type { CupBookLike } from './cupBook';
import { knockoutOf, knockoutOutcome } from './knockout';
import { buildResult, gameplayOf, type RaceReader } from './raceView';
import { Series } from './series';
import { load, save } from './storage';
import type { Destination, Flow, Outcome, Selection, Ui } from './types';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class GameFlow implements Flow {
  sel: Selection;
  hasLast: boolean;
  series: Series | null = null;
  outcome: Outcome | null = null;
  fromMenu = false;
  loading = 0;
  private roam: Destination | null = null;
  private busy = false;
  private sinceFinish = -1;
  private pending: Destination | null = null;
  private lastOpts: GameOptions | null = null;
  private roamOpts: Record<string, any> = {};
  /** Options for the next launch only, e.g. `{ errand }`. */
  once: Record<string, any> = {};

  constructor(private cat: Catalog, public getUi: () => Ui) {
    const d: Selection = { mode: 'race', racerId: DEFAULTS.racer, kartId: DEFAULTS.kart, speedClass: DEFAULTS.speedClass, trackId: cat.tracks[0]?.id ?? '', cupId: cat.cups[0]?.id ?? '', racers: 12, items: true, echo: 'mine' };
    const saved = load<Partial<Selection> | null>('last', null);
    const s = (this.sel = { ...d, ...(saved ?? {}) });
    this.hasLast = !!saved && s.mode !== 'gp' && (s.mode === 'freeroam' || !!cat.track(s.trackId)) && cat.mode(s.mode).available;
    s.mode = engineMode(s.mode);
    if (!cat.mode(s.mode).available) s.mode = 'race';
    if (!cat.hasRacer(s.racerId)) s.racerId = cat.selectableRacers[0]?.id ?? d.racerId;
    s.kartId = cat.kart(s.kartId)?.id ?? d.kartId;
    if (!cat.tracks.some((t) => t.id === s.trackId)) s.trackId = d.trackId;
    if (!cat.cup(s.cupId)) s.cupId = d.cupId;
  }
  private get U() { return this.getUi(); }
  get roaming() { return this.U.reader?.view.mode === 'freeroam'; }
  setSel(p: Partial<Selection>) { Object.assign(this.sel, p); }

  /** Player last on the grid. */
  field(size: number, seed: number): { racerId: string; kartId: string; isPlayer: boolean }[] {
    const rng = new Rng(seed), me = { racerId: this.sel.racerId, kartId: this.sel.kartId, isPlayer: true };
    const shuffle = <T,>(a: T[]) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const pool = [...shuffle(this.cat.selectableRacers), ...this.cat.racers.filter((r) => r.reserve)].filter((r) => r.id !== me.racerId);
    const out: typeof me[] = [];
    for (let i = 0; i < size - 1 && pool.length; i++) {
      const r = pool[i % pool.length], fav = (r.favoredKarts ?? []).filter((k) => this.cat.karts.some((x) => x.id === k));
      const list = fav.length ? fav : this.cat.karts.map((k) => k.id);
      out.push({ racerId: r.id, kartId: list[Math.floor(rng.next() * list.length)], isPlayer: false });
    }
    return [...out, me];
  }
  private setup(g: { racerId: string; kartId: string; isPlayer: boolean }): RacerSetup {
    const r: RacerSetup = { name: this.cat.racer(g.racerId).name, racerId: g.racerId, kartId: g.kartId, kind: g.isPlayer ? 'player' : 'ai', assist: g.isPlayer && this.U.settings.value.steerAssist };
    if (!this.cat.externalStats && !hasHookSupport) {
      const s = this.cat.stats(g.racerId, g.kartId), t = (v: number) => (v - 5.5) / 4.5;
      r.stats = { topSpeed: 1 + 0.025 * t(s.speed), accel: 1 + 0.15 * t(s.acceleration), weight: 1 + 0.3 * t(s.weight), handling: 1 + 0.06 * t(s.handling), drift: 1 + 0.08 * t(s.driftCharge) };
    }
    return r;
  }

  options(trackId?: string): GameOptions {
    const s = this.sel, st = this.U.settings.value, seed = (Date.now() % 1e6) | 0;
    const mode = engineMode(s.mode), solo = mode === 'timetrial' || mode === 'freeroam';
    const grid = this.series ? this.series.grid : this.field(solo ? 1 : mode === 'race' ? s.racers : 12, seed);
    const opts: GameOptions = {
      mode, seed, speedClass: mode === 'timetrial' ? (s.speedClass === 'expert' ? 'expert' : 'standard') : s.speedClass,
      racers: grid.map((g) => this.setup(g)),
      options: { cruiseThrottle: st.cruiseThrottle, autoItems: st.autoItems, wideStart: st.wideStart, assists: { steer: st.steerAssist, cruise: st.cruiseThrottle, autoItems: st.autoItems, wideStart: st.wideStart }, ...(mode === 'timetrial' ? { echo: s.echo } : {}), ...(s.aiLevel ? { tier: s.aiLevel } : {}), aiLevel: s.aiLevel, modeId: this.cat.mode(mode).id, round: this.series?.round },
    };
    const ext = this.series?.nextConfig({ options: opts.options });
    // Only races launched from the menus offer to watch on after elimination.
    if (mode === 'knockout' && this.U.has?.('knockedout')) opts.options!.knockout = { watch: true };
    if (ext) Object.assign(opts, ext, { racers: ext.racers.map((r: RacerSetup) => ({ ...r, assist: r.kind === 'player' && st.steerAssist })) });
    if (mode !== 'freeroam') { opts.track = trackId ?? this.series?.trackId ?? s.trackId; if (this.cat.track(opts.track!)?.def.params?.sample) opts.track = undefined; }
    if (mode === 'race') { opts.items = s.items; if (s.laps) opts.laps = s.laps; }
    if (mode === 'race' || mode === 'freeroam') { opts.timeOfDay = s.timeOfDay; opts.weather = s.weather; }
    return opts;
  }

  private async run(opts: GameOptions, quick = false) {
    if (this.busy) return;
    this.busy = true;
    const ui = this.U, g = ui.ctx.game;
    this.outcome = null; this.sinceFinish = -1; this.fromMenu = true; this.lastOpts = opts; this.loading = 0.05;
    const tr = opts.track ? this.cat.track(opts.track) : undefined;
    if (!quick || !ui.ctx.race) ui.reset('loading', { track: tr, mode: this.cat.mode(String(opts.mode)), opts, series: this.series, quick });
    else ui.reset();
    try {
      await wait(quick ? 0 : 120);
      if (!(await beforeLaunch(ui.ctx, opts, quick))) { this.fromMenu = false; g.stop(); ui.reset('home'); return; }
      if (isPhone()) beforeRaceLoad();
      this.loading = 0.1;
      const creep = setInterval(() => { this.loading = Math.max(this.loading, 0.1 + 0.5 * Math.min(1, g.startProgress ?? 0)); }, 100);
      try { await (quick ? g.start(opts) : (g as { start(o: GameOptions, settles: boolean): Promise<unknown> }).start(opts, true)); } finally { clearInterval(creep); }
      this.loading = 0.6;
      if (!quick) {
        g.setInput({}, ui.ctx.race?.focus);
        const app = g as any, t0 = performance.now();
        holdForSettle(g, ui.race, wantsStartHold(ui.ctx.params));
        const limit = 12000 + (app.rampMs ? app.rampMs + 2000 : 0);
        const tick = setInterval(() => {
          const p = g.settleProgress ?? 1 - Math.exp((t0 - performance.now()) / (limit / 3));
          // The bar fills only once the wait below is over.
          if (p < 1) this.loading = Math.max(this.loading, 0.6 + 0.4 * p);
        }, 100);
        try { await Promise.race([app.settle?.(12000, true), wait(limit)]); } finally { clearInterval(tick); }
        const spent = performance.now() - t0;
        this.loading = 1;
        if (spent < 900 && ui.has('loading')) await wait(900 - spent);
        g.setInput(null, ui.ctx.race?.focus);
        g.pause(false);
      }
      ui.reset();
      launchStarted(ui.ctx, opts);
    } catch (err) {
      console.error('[ui] launch failed', err);
      ui.toast({ text: 'That race could not start', sub: String((err as Error)?.message ?? err), tone: 'bad', duration: 5 });
      this.fromMenu = false; g.stop(); ui.reset('home');
      launchFailed(ui.ctx, opts, err);
    } finally { this.busy = false; }
  }

  private get book(): CupBookLike | undefined { return this.U.records?.cupBook?.(); }
  /** The unfinished cup kept from an earlier session. */
  savedCup(): Series | null {
    const b = this.book;
    if (!b || !this.cat.mode('gp').available) return null;
    try {
      const s = b.saved(this.cat.tracks.map((t) => t.id));
      if (!s?.player) return null;
      return Series.restore(s, this.cat.cup(s.state.cup.id), b, (m) => { const r = this.cat.racer(m.racerId); return { name: m.name || r.name, color: r.color }; });
    } catch (e) { console.warn('[ui] saved cup', e); return null; }
  }
  async resumeCup() {
    const s = this.savedCup(), me = s?.player;
    if (!s || !me || this.busy) return;
    if (!this.roaming) this.roam = null; else this.markRoam({});
    this.setSel({ mode: 'gp', cupId: s.cup.id, speedClass: s.speedClass, racerId: me.racerId, kartId: me.kartId });
    this.series = s;
    save('last', this.sel); this.hasLast = false;
    this.U.sfx('start');
    const o = this.options(); o.options!.settle = 1.2;
    await this.run(o);
  }
  /** Ask before a fresh cup replaces a saved one. */
  private async mayStartCup(p?: Partial<Selection>) {
    if (engineMode(p?.mode ?? this.sel.mode) !== 'gp') return true;
    const s = this.savedCup();
    if (!s) return true;
    const me = s.player!;
    const ok = await this.U.confirm({ title: 'Start another cup?', body: `Starting ${this.cat.cup(p?.cupId ?? this.sel.cupId)?.name ?? 'another cup'} (${this.cat.speedClass(p?.speedClass ?? this.sel.speedClass).name}) will discard your saved ${s.cup.name} (${this.cat.speedClass(s.speedClass).name}, after ${s.round} of ${s.rounds} races, ${me.points} points).`, confirm: 'Discard and start', cancel: 'Keep saved cup', danger: true });
    if (ok) try { this.book?.abandon(); } catch { /* replaced after the first race */ }
    return ok;
  }
  async launch(p?: Partial<Selection>) {
    if (!(await this.mayStartCup(p))) return;
    if (p) this.setSel(p);
    this.roam = null;
    return this.launchInner();
  }
  private async launchInner() {
    this.series = null;
    if (engineMode(this.sel.mode) === 'gp') {
      const cup = this.cat.cup(this.sel.cupId) ?? this.cat.cups[0];
      if (!cup) return;
      this.series = new Series(cup, this.sel.speedClass, this.field(12, (Date.now() % 1e6) | 0), (Date.now() % 1e6) | 0);
      if (this.series.external && !this.once.autoplay) this.series.book = this.book ?? null;
    }
    save('last', this.sel); this.hasLast = this.sel.mode !== 'gp';
    this.U.sfx('start');
    const o = this.options(); Object.assign(o.options!, this.once); this.once = {};
    if (o.mode !== 'freeroam' && o.mode !== 'timetrial') o.options!.settle = 1.2;
    await this.run(o);
  }
  async restart() {
    const ui = this.U;
    if (this.series && this.series.round > 0) { this.series.reset(); return this.run(this.options(), true); }
    if (this.fromMenu && this.lastOpts) return this.run(this.options(this.lastOpts.track), true);
    ui.reset(); this.outcome = null; this.sinceFinish = -1;
    ui.ctx.game.pause(false);
    await ui.ctx.game.restart();
  }
  async next() { if (this.series && !this.series.done) await this.run(this.options()); else this.quit(); }
  quit(screen = 'home', params?: Record<string, any>) {
    const ui = this.U;
    this.watching = -1; this.series = null; this.outcome = null; this.roam = null; this.fromMenu = false;
    ui.ctx.game.stop();
    ui.reset(ui.has(screen) ? screen : 'home', params);
  }
  pause() {
    const ui = this.U;
    if (!ui.race || this.busy || ui.top) return;
    ui.ctx.game.pause(true); ui.sfx('pause'); ui.open('pause');
  }
  resume() { const ui = this.U; ui.sfx('resume'); ui.reset(); ui.ctx.game.pause(false); }

  async travel(to: Destination) {
    const ui = this.U;
    to = arriveInside(playArea(ui), to);
    if (!this.roaming) {
      this.pending = to; this.roam = null; this.setSel({ mode: 'freeroam' });
      await this.launchInner();
      return;
    }
    ui.reset(); ui.ctx.game.pause(false);
    ui.emit('travel', to); ui.ctx.events.emit('ui:travel', { to: { x: to.x, y: to.y ?? 0, z: to.z }, marker: to.marker, phase: 'start' });
    await wait(280);
    const m = to.marker ? ui.feed.markers.get(to.marker) ?? ui.svc('uiRoam', 'freeroam')?.markers?.().find((x: any) => x.id === to.marker) : undefined;
    let handled = false, pos: { x: number; y: number; z: number } | null = null;
    const ext = ui.svc('uiRoam', 'freeroam'), ex = ui.svc('explore');
    try {
      if (to.via) { await to.via(); handled = true; }
      else if (ext?.fastTravel) handled = (await ext.fastTravel(m ?? { id: to.marker ?? 'spot', kind: 'custom', name: to.label ?? '', x: to.x, z: to.z, arrive: to })) !== false;
      else if (ex && ex.mode !== 'kart') { pos = { x: to.x, y: to.y ?? ui.ctx.world.groundHeight(to.x, to.z), z: to.z }; const at = { pos, heading: to.heading }; await (ex.mode === 'foot' ? ex.walk(at, { fade: false }) : ex.drive(at, { fade: false })); handled = true; }
    } catch (e) { console.warn('[ui] travel', e); }
    if (!handled) pos = this.place(to);
    try { await Promise.race([(ui.ctx.game as any).settle?.(2500), wait(2500)]); } catch { /* keep going */ }
    ui.emit('travelled', to);
    ui.ctx.events.emit('ui:travel', { to: pos ?? { x: to.x, y: to.y ?? 0, z: to.z }, marker: to.marker, phase: 'end' });
  }
  private place(to: Destination) {
    const ui = this.U, r = ui.race; if (!r) return null;
    to = arriveInside(playArea(ui), to);
    if (ui.ctx.game.traversal) ui.ctx.game.setTraversal(null);
    let y = to.y;
    if (y === undefined) {
      const gy = ui.ctx.world.groundHeight(to.x, to.z);
      const hit = r.track.groundAt({ x: to.x, y: gy + 3, z: to.z }, 2);
      y = (hit?.y ?? gy) + 0.1;
    }
    const pos = { x: to.x, y, z: to.z };
    ui.ctx.game.teleport(r.focus, { pos, heading: to.heading ?? r.sim.karts[r.focus].heading });
    return pos;
  }
  async launchFromRoam(p: Partial<Selection>) {
    if (!(await this.mayStartCup(p))) return;
    this.markRoam(p);
    this.setSel(p);
    await this.launchInner();
  }
  private markRoam(p: Partial<Selection>) {
    const r = this.U.race;
    if (r) {
      const k = r.sim.karts[r.focus]; this.roam = { x: k.pos.x, y: k.pos.y + 0.1, z: k.pos.z, heading: k.heading };
      this.roamOpts = {};
      try { const s = r.sim.services?.freeroam, e = s?.entry ?? (p.trackId && s?.entryFor?.(p.trackId)); if (e && s.entry) this.roamOpts = { fromTrack: e.trackId }; } catch { /* return in place */ }
    }
  }
  async returnToRoam(waypoint?: { x: number; z: number; label?: string }) {
    this.once = this.roamOpts; this.pending = this.roamOpts.fromTrack ? null : this.roam; this.roamOpts = {}; this.roam = null; this.setSel({ mode: 'freeroam' });
    await this.launchInner();
    if (waypoint) this.U.service.setWaypoint(waypoint);
  }

  /** Kart followed while spectating. */
  watching = -1;
  private asked = false;
  started(_r: RaceSession) {
    this.watching = -1; this.asked = false;
    this.outcome = null; this.sinceFinish = -1;
    if (this.pending) { const d = this.pending; this.pending = null; this.place(d); }
  }
  ended() { if (!this.busy) { this.fromMenu = false; } }

  /** Watch for the finish and open results. */
  tick(r: RaceReader, dt: number) {
    const ui = this.U, v = r.view;
    if (this.outcome || this.busy || v.mode === 'freeroam') return;
    const P = ui.ctx.params;
    if (!this.fromMenu && (P.autoplay || P.manual) && !P.raw.has('results')) return;
    if (!P.hud) return;
    const ko = v.mode === 'knockout' && this.fromMenu && r.sim.config.options?.knockout?.watch && !r.sim.config.options.autoplay ? knockoutOf(r.sim) : null;
    if (ko) {
      const own = v.karts.find((k) => k.isPlayer);
      if (this.watching >= 0) {
        if (v.karts[this.watching]?.out && !v.resultsReady) this.watch(0);
        if (!v.resultsReady && !v.me.finished) return;
      } else if (own?.out && !v.resultsReady && !v.karts.some((k) => k.state.kind === 'player' && !k.out)) {
        if (this.asked) return;
        if (this.sinceFinish < 0) { this.sinceFinish = 0; if (ui.top === 'pause') ui.reset(); }
        if ((this.sinceFinish += dt) < 2) return;
        this.asked = true; this.sinceFinish = -1;
        ui.ctx.game.pause(true);
        ui.reset('knockedout');
        return;
      }
    }
    if (!(v.finished || v.me.out || v.resultsReady)) return;
    if (this.sinceFinish < 0) { this.sinceFinish = 0; if (ui.top === 'pause') ui.reset(); }
    this.sinceFinish += dt;
    const limit = v.mode === 'timetrial' ? 2 : 3;
    if (this.sinceFinish < limit || (!v.resultsReady && this.sinceFinish < 9)) return;
    this.finish(r);
  }
  watch(step = 0) {
    const ui = this.U, race = ui.race, rd = ui.reader;
    if (!race || !rd || this.outcome) return;
    const alive = rd.update().order.filter((k) => !k.out && !k.isPlayer);
    if (!alive.length) { this.showResults(); return; }
    const at = alive.findIndex((k) => k.index === this.watching);
    const k = alive[at < 0 ? 0 : (at + step + alive.length) % alive.length];
    if (this.watching < 0) { ui.reset(); ui.ctx.game.pause(false); }
    this.watching = k.index; this.sinceFinish = -1;
    race.focus = k.index; rd.focus = k.index;
    if (ui.ctx.views?.[0]) ui.ctx.views[0].kart = k.index;
    const ko = knockoutOf(race.sim);
    if (ko) { ko.focus = k.index; try { ko.view?.(k.index, ko.hud); } catch { /* next step refreshes */ } }
    rd.update();
  }
  showResults() {
    const ui = this.U, rd = ui.reader;
    if (!rd || this.outcome) return;
    try { knockoutOf(rd.sim)?.setWatch?.(false); } catch { /* optional */ }
    ui.ctx.game.pause(false);
    this.finish(rd);
  }
  skip() { if (this.sinceFinish > 0.8) this.sinceFinish = Math.max(this.sinceFinish, 3); }
  get finishing() { return this.sinceFinish >= 0 && !this.outcome; }
  finish(r: RaceReader) {
    const ui = this.U, result = buildResult(r);
    const o: Outcome = { result, series: this.series, trial: null, fromRoam: !!this.roam };
    this.watching = -1;
    if (result.mode === 'knockout') o.knockout = knockoutOutcome(r.sim, result);
    if (result.mode === 'timetrial' && result.player && !result.player.estimated) {
      const p = result.player;
      const cr = r.sim.services?.clockRun, given = cr?.result?.outcome;
      if (given) o.trial = { rank: given.rank ?? 0, personalBest: !!given.personalBest, bestLap: !!given.bestLap, previous: given.previous ?? null, difference: given.difference, firstPacerWin: given.firstPacerWin, lapDeltas: cr.lapDeltas, tier: asTier(cr.result.tier), goals: asGoals(cr.goals) ?? ui.records.goals(result.trackId, result.speedClass) };
      else if (!cr) o.trial = ui.records.add(result.trackId, result.speedClass, { time: p.time, lapTimes: p.lapTimes.length ? p.lapTimes : [p.time], racerId: p.racerId, kartId: p.kartId, assisted: ui.settings.assisted });
    }
    if (this.series) {
      this.series.apply(result, r.sim.services?.cup, gameplayOf(r.sim)?.result);
      const s = this.series.player;
      if (this.series.done && s && !this.series.book) ui.records.addTrophy(this.series.cup.id, this.series.speedClass, { place: s.rank, points: s.points, crests: this.series.crests }, this.cat.speedClasses.map((c) => c.id));
    }
    this.outcome = o;
    if (ui.has('results')) ui.reset('results', { outcome: o });
  }
}
