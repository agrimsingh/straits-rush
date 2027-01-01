/**
 * Review fixtures for HUD states: ?demo=hud-<state>[&track=id][&t=seconds].
 * &call=a,b shows any callouts; &place=n sets the position; &speed=1 shows speed.
 */
import type { RaceSession } from '../../core/world-types';
import { stageHud, stageRace, type Fixture } from '../core/fixtures';
import type { KnockoutView, RaceView, SlotView } from '../core/raceView';
import type { HudApi, HudStage } from './hud.feature';

interface Staged { v: RaceView; r: RaceSession; hud: HudApi }
type Dress = (s: Staged) => void;
interface Case { stage?: HudStage; base?: string; once?: Dress; each: Dress; t?: number }

const held = (id: string, count = 1): SlotView => ({ id, count, rolling: false, roll: 1 });
const calm = (v: RaceView) => { v.threats = []; };
function grid(v: RaceView) { v.phase = 'countdown'; v.countdown = 3.5; v.clock = 0; v.lap = 1; v.finalLap = false; v.coins = 0; v.slots = [null, null]; v.threats = []; }
const along = (r: RaceSession, d: number) => { const c = r.track.sampleAt(r.track.loop ? r.sim.karts[r.focus].s + d : Math.max(0, Math.min(r.track.length, r.sim.karts[r.focus].s + d))).center; return { x: c.x, z: c.z }; };
const clockRun = (r: RaceSession, patch: object) => { (r.sim.services as any).clockRun = Object.assign(Object.create(r.sim.services.clockRun ?? null), patch); };
const LAP = 69.412;
function ko(s: Staged, place: number, o: Partial<KnockoutView> = {}) {
  const { v, r } = s, m = r.track.sampleAt(Math.min(r.track.length, (r.sim.karts[r.focus].s + 330) % r.track.length));
  calm(v); v.place = place;
  v.knockout = { cutoff: 6, leg: 2, legs: 4, status: 'safe', margin: 2.4, alive: 9, final: false, through: [], gate: { index: 1, pos: m.center, heading: m.heading }, ...o };
}
const rivals = (v: RaceView, n: number) => v.order.filter((k) => k !== v.me).slice(0, n).map((k) => k.index);

const CASES: Record<string, Case> = {
  intro: { stage: { intro: true, controls: true }, t: 0.1, each: ({ v }) => grid(v) },
  countdown: { t: 0.1, each: ({ v }) => { grid(v); v.countdown = 1.5; } },
  go: { stage: { go: true, call: 'jump' }, t: 0.6, each: ({ v }) => { grid(v); v.phase = 'racing'; v.countdown = 0; v.clock = 0.412; } },
  stall: { stage: { go: true, call: 'stall' }, t: 0.6, each: ({ v }) => { grid(v); v.phase = 'racing'; v.countdown = 0; v.clock = 0.412; } },
  race: { t: 6, stage: { overtake: true, coins: 1, call: 'trick', speed: true }, once: ({ r, hud }) => { hud.map.extra = [{ ...along(r, r.track.length * 0.4), kind: 'hunter' }]; },
    each: ({ v }) => { v.place = 3; v.effects = [{ kind: 'guard', item: 'chope_lane', time: 2.6, total: 4 }]; v.threats = [{ key: '1', item: 'homing_kite', kind: 'seeker', eta: 1.4, bearing: 2.6, distance: 34, rank: 1 }]; } },
  roll: { stage: { coins: -3, call: 'hit' }, each: ({ v }) => { calm(v); v.coins = 4; v.place = 6; v.slots = [{ id: 'takraw_ball', count: 1, rolling: true, roll: 0.5 }, { id: 'kopi_boost', count: 1, rolling: true, roll: 0.3 }]; } },
  lap: { stage: { banner: true, call: 'choped' }, each: ({ v }) => { calm(v); v.laps = Math.max(3, v.laps); v.lap = 2; v.finalLap = false; v.me.lapTimes = [LAP]; v.clock = LAP + 0.6; v.assist = true; v.place = 2; v.slots = [held('chope_lane'), held('durian_x3', 3)]; v.effects = [{ kind: 'guard', item: 'chope_lane', time: 3.1, total: 4 }]; } },
  section: { stage: { banner: true, call: 'shortcut' }, each: ({ v }) => { calm(v); v.sprint = true; v.laps = 3; v.lap = 2; v.finalLap = false; v.me.lapTimes = [41.207]; v.clock = 41.8; } },
  final: { stage: { banner: true }, each: ({ v }) => { calm(v); v.laps = Math.max(2, v.laps); v.lap = v.laps; v.finalLap = true; v.coins = v.coinCap; v.place = 1; v.me.lapTimes = Array(v.laps - 1).fill(LAP); v.clock = LAP * (v.laps - 1) + 0.6; v.slots = [held('kopi_boost'), held('takraw_x3', 3)]; } },
  warn: { base: 'warn', stage: { call: 'missed' }, each: ({ v }) => { v.wrongWayTurn = -1; v.place = 9; } },
  wrongway: { stage: { call: 'recover' }, each: ({ v }) => { calm(v); v.wrongWay = true; v.wrongWayTurn = 1; v.place = 11; } },
  threat: { stage: { call: 'blocked' }, once: ({ r, hud }) => { hud.map.extra = [{ ...along(r, -420), kind: 'hunter' }, { ...along(r, -200), kind: 'seeker' }]; },
    each: ({ v }) => { v.place = 1; v.effects = [{ kind: 'invincible', item: 'showtime', time: 5, total: 7 }, { kind: 'boost', item: 'kopi_boost', time: 0.6, total: 1.5 }]; v.threats = [{ key: '1', item: 'sky_toll', kind: 'hunter', eta: 2.2, bearing: 3.1, distance: 90, rank: 0 }, { key: '2', item: 'homing_kite', kind: 'seeker', eta: 1.2, bearing: -2.2, distance: 40, rank: 1 }]; } },
  finish: { base: 'finish', each: ({ v }) => { v.place = 1; } },
  trial: { base: 'trial', stage: { split: true }, once: ({ r, hud }) => { clockRun(r, { source: 'pacer', pacerState: 'ready' }); hud.map.extra = [{ ...along(r, -400), kind: 'echo' }]; }, each: ({ v }) => { v.clock = LAP + 24.31; v.delta = -0.71; } },
  pacer: { base: 'trial', t: 0.1, once: ({ r }) => clockRun(r, { source: null, pacerState: 'building' }), each: ({ v }) => { v.delta = null; v.lap = 1; v.finalLap = false; v.clock = 0.104; v.slots = [held('kopi_x3', 3), null]; } },
  knockout: { stage: { call: 'gateRisk' }, each: (s) => ko(s, 8, { seatsLeft: 3, timeToGate: 6.2, status: 'risk', margin: -1.3, closing: true, through: rivals(s.v, 3) }) },
  'ko-edge': { each: (s) => ko(s, 6, { seatsLeft: 4, timeToGate: 4.4, status: 'edge', margin: 0.4, closing: true, through: rivals(s.v, 2) }) },
  'ko-pass': { stage: { ko: 'pass' }, each: (s) => ko(s, 4) },
  'ko-cut': { stage: { ko: 'cut' }, each: (s) => ko(s, 3, { cutoff: 3, leg: 3, alive: 6 }) },
  'ko-watch': { stage: { ko: 'watch' }, once: ({ v, r }) => { const k = v.order.find((x) => !x.isPlayer); if (k) { r.focus = k.index; } }, each: (s) => ko(s, 1, { cutoff: 3, leg: 3, alive: 6, margin: 3.1, seatsLeft: 3, timeToGate: 8 }) },
};

const fixtures: Record<string, Fixture> = {};
for (const [name, c] of Object.entries(CASES)) fixtures['hud-' + name] = async (ui, p) => {
  const trial = c.base === 'trial';
  const r = await stageRace(ui, { t: c.t ?? 12, ...p }, trial ? 'timetrial' : 'race');
  stageHud(ui, c.base ?? 'hud');
  const rd = ui.reader, hud = ui.ext<HudApi>('raceHud');
  if (!rd || !hud) return;
  hud.stage({ ...c.stage, ...(p.call ? { call: p.call } : {}), ...(p.speed ? { speed: true } : {}) });
  const base = rd.update, s: Staged = { v: rd.view, r, hud };
  c.once?.(s);
  rd.update = () => {
    const v = (s.v = base());
    v.effects = []; v.assist = false;
    if (!trial) { v.lap = 1; v.finalLap = false; }
    c.each(s);
    if (p.place) v.place = Number(p.place);
    return v;
  };
  const v = rd.update();
  // Spread the field along the course so the staged position reads on the map.
  if (!trial && v.clock > 1) v.order.filter((k) => k !== v.me).forEach((k, i) => {
    const rel = i + 1 - v.place + (i + 1 >= v.place ? 1 : 0);
    hud.map.staged.set(k.index, along(r, -rel * 90 - Math.sign(rel) * 60));
  });
};
export default fixtures;
