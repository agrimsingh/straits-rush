/**
 * Review fixtures. `?demo=hud` (and variants) or `?screen=<id>` stage deterministic sample content.
 * Feature folders add their own with `*.fixture.ts`: Record<name, (ui, params) => void | params>.
 */
import { buildResult, type RaceResult } from './raceView';
import { Series } from './series';
import type { Ui } from './types';

export type Fixture = (ui: Ui, p: Record<string, any>) => Record<string, any> | void | Promise<Record<string, any> | void>;
const mods = import.meta.glob<{ default?: Record<string, Fixture> }>('../**/*.fixture.ts', { eager: true });

export function sampleResult(ui: Ui, place = 3, round = 0, mode = 'race'): RaceResult {
  const fl = ui.flow as any, sel = fl.sel;
  const grid: any[] = fl.field(12, 7).filter((g: any) => !g.isPlayer);
  const r = round % 3; const order = [...grid.slice(r), ...grid.slice(0, r)];
  order.splice(place - 1, 0, { racerId: sel.racerId, kartId: sel.kartId, isPlayer: true });
  const pts = [15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  let t = 142.318;
  const rows = order.map((g, i) => { if (i) t += 0.4 + ((i * 7) % 5) * 0.61; const c = ui.catalog.racer(g.racerId); const l = [t * 0.34, t * 0.331, t * 0.329]; return { index: i, place: i + 1, name: c.name, racerId: g.racerId, kartId: g.kartId, color: c.color, isPlayer: g.isPlayer, time: t, estimated: i > 8, gap: t - 142.318, lapTimes: l, bestLap: l[2], points: pts[i], out: false }; });
  return { trackId: sel.trackId, mode, speedClass: sel.speedClass, laps: 3, rows, player: rows[place - 1] };
}

export function sampleSeries(ui: Ui, races = 2, total = 4) {
  const fl = ui.flow as any, base = ui.catalog.cups[0], ids = ui.catalog.tracks.map((t) => t.id);
  const cup = { ...base, trackIds: Array.from({ length: total }, (_, i) => ids[i % ids.length]) };
  const s = new Series(cup, fl.sel.speedClass, fl.field(12, 7));
  const places = races >= total ? [1, 1, 2, 1] : [3, 1, 2, 1];
  for (let i = 0; i < races; i++) s.apply(sampleResult(ui, places[i % 4], i, 'gp'));
  fl.series = s; fl.sel.mode = 'gp';
  return s;
}

export function sampleRecords(ui: Ui) {
  ui.catalog.tracks.forEach((t, n) => { for (let i = 0; i < 5 - (n % 2) * 2; i++) { const time = 138.204 + i * 1.37 + n * 9; ui.records.add(t.id, 'standard', { time, lapTimes: [time * 0.345, time * 0.33, time * 0.325], racerId: ui.catalog.racers[i].id, kartId: ui.catalog.karts[i % 6]?.id ?? 'quayside', date: Date.UTC(2026, 11, 20 + i) }); } });
  const c = ui.catalog.cups[0]; if (c) ui.records.addTrophy(c.id, 'casual', { place: 1, points: 55, crests: 2 }, ui.catalog.speedClasses.map((x) => x.id));
}

/** Start a frozen, staged race. */
export async function stageRace(ui: Ui, p: Record<string, any> = {}, mode = 'race') {
  const fl = ui.flow as any, g = ui.ctx.game as any;
  if (!ui.race) {
    fl.setSel({ mode, ...(p.track && ui.catalog.track(p.track) ? { trackId: p.track } : {}) });
    const o = fl.options();
    await g.start({ ...o, seed: 5, skipCountdown: true, options: { ...o.options, autoplay: true } });
    g.advance?.(mode === 'freeroam' ? 0.1 : Number(p.t ?? 14));
  }
  if (g.loop) g.loop.timeScale = 0;
  return ui.race!;
}

export async function fixtureFor(ui: Ui, name: string, p: Record<string, any>): Promise<Record<string, any> | void> {
  const custom: Record<string, Fixture> = Object.assign({}, ...Object.values(mods).map((m) => m.default));
  if (name === 'demo') {
    const d = p.demo || 'hud';
    if (custom[d]) return custom[d](ui, p);
    await stageRace(ui, p, d === 'trial' ? 'timetrial' : d === 'roam' ? 'freeroam' : 'race');
    stageHud(ui, d);
    return;
  }
  if (name === 'pause' || name === 'map') { await stageRace(ui, p, p.mode ?? (name === 'map' ? 'freeroam' : 'race')); if (name === 'pause') ui.ctx.game.pause(true); }
  if (['records', 'home', 'event', 'results'].includes(name) && !p.empty) sampleRecords(ui);
  if (name === 'home' && p.last) ui.flow.hasLast = true;
  if (p.mode && name !== 'pause') ui.flow.setSel({ mode: p.mode });
  if (name === 'loading') return { track: ui.catalog.track(ui.flow.sel.trackId), mode: ui.catalog.mode(ui.flow.sel.mode), opts: {}, progress: 0.62 };
  if (name === 'confirm') return { title: 'Quit to home?', body: 'This race will not be saved.', confirm: 'Quit', danger: true };
  if (name === 'results' || name === 'standings') {
    const fl = ui.flow as any; let outcome: any;
    if (p.kind === 'trial') {
      await stageRace(ui, p, 'timetrial');
      const res = buildResult(ui.reader!); res.player = { ...res.rows[0], isPlayer: true, time: 137.412, estimated: false, lapTimes: [46.9, 45.5, 45.012], bestLap: 45.012 }; res.rows = [res.player]; res.speedClass = 'standard';
      outcome = { result: res, series: null, trial: ui.records.add(res.trackId, 'standard', { time: 137.412, lapTimes: res.player.lapTimes, racerId: res.player.racerId, kartId: res.player.kartId }), fromRoam: false };
    } else {
      await stageRace(ui, p);
      const cup = name === 'standings' || p.kind === 'cup' || p.kind === 'final';
      const s = cup ? sampleSeries(ui, p.kind === 'final' ? 4 : 2) : null;
      outcome = { result: s ? s.results[s.results.length - 1] : sampleResult(ui, Number(p.place ?? 3)), series: s, trial: null, fromRoam: false };
    }
    fl.outcome = outcome;
    return { outcome, ...(await custom[name]?.(ui, { ...p, outcome })) };
  }
  return custom[name]?.(ui, p);
}

/** Dress a staged HUD with representative items and warnings. */
export function stageHud(ui: Ui, kind: string) {
  const rd = ui.reader; if (!rd) return;
  const base = rd.update.bind(rd);
  const fl = ui.flow as any;
  fl.tick = () => {};
  rd.update = () => {
    const v = base(); v.clock = 47.482; v.coins = 7; v.resultsReady = false; v.finished = v.me.finished = false; v.wrongWay = false;
    if (v.mode === 'timetrial') { v.slots = [{ id: 'kopi_x3', count: 2, rolling: false, roll: 1 }, null]; v.delta = -0.84; v.kart.progress.lapTimes = [46.2]; v.me.lapTimes = [46.2]; v.lap = 2; }
    else if (v.mode !== 'freeroam') {
      v.lap = Math.min(2, v.laps); v.itemsOn = true;
      v.slots = [{ id: 'kite_x3', count: 3, rolling: false, roll: 1 }, { id: 'durian_trap', count: 1, rolling: kind === 'roll', roll: kind === 'roll' ? 0.4 : 1 }];
      if (kind === 'hud') v.threats = [{ key: '1', item: 'homing_kite', kind: 'seeker', eta: 1.6, bearing: 2.7, distance: 40, rank: 1 }];
      if (kind === 'warn') { v.wrongWay = true; v.wrongWayTurn = 1; v.threats = [{ key: '1', item: 'sky_toll', kind: 'hunter', eta: 2, bearing: 2.6, distance: 60, rank: 0 }, { key: '2', item: 'takraw_ball', kind: 'shot', eta: 0.9, bearing: -2.5, distance: 15, rank: 3 }]; }
      if (kind === 'countdown') { v.phase = 'countdown'; v.countdown = 1.6; v.clock = 0; }
      if (kind === 'finish') { v.finished = v.me.finished = true; v.me.time = 142.318; }
    }
    return v;
  };
}
