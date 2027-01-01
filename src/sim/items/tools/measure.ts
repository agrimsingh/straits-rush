// Re-measure catalog range, duration and value.
// Usage: npm run headless -- src/sim/items/tools/batch.ts 24 test_loop defend full a.json  (one file per course is better)
//        npm run headless -- src/sim/items/tools/measure.ts a.json [b.json ...] [write]
import { readFileSync, writeFileSync } from 'node:fs';
import { ITEMS } from '../catalog';
import { Lab } from '../testing/harness';
import { measureGain, measureHit } from '../testing/measure';
import { TIERS, defaultItemTuning } from '../tuning';
import type { ItemFamily } from '../types';

const T = defaultItemTuning();
type BatchRow = { used: number; dealt: number; hits: number; guardedValue: number; reasons: Record<string, number> };
type Agg = { used: number; dealt: number; hits: number; arrived: number; blockedDmg: number; reached: number };
export default function main(args: string[]) {
const agg: Record<string, Agg> = {};
for (const f of args.filter((a) => a !== 'write')) {
  const d = JSON.parse(readFileSync(f, 'utf8'));
  for (const [k, r] of Object.entries<BatchRow>(d.items)) {
    const a = (agg[k] ??= { used: 0, dealt: 0, hits: 0, arrived: 0, blockedDmg: 0, reached: 0 });
    a.used += r.used; a.dealt += r.dealt; a.hits += r.hits; a.arrived += r.reasons.arrived ?? 0; a.blockedDmg += r.guardedValue;
    a.reached += (r.reasons.arrived ?? 0) + (r.reasons.time ?? 0) + (r.reasons.wall ?? 0) + (r.reasons.broken ?? 0);
  }
}
const per = (f: ItemFamily) => (agg[f] ? agg[f].dealt / Math.max(1, agg[f].used) : 0);
const saved = (f: ItemFamily) => (agg[f] ? agg[f].blockedDmg / Math.max(1, agg[f].used) : 0);

/** Largest gap a seeker closes on a cruising target within its life. */
function seekerReach(): number {
  for (let g = 400; g > 0; g -= 10) {
    const L = new Lab(2);
    L.at(0, 200 + g).at(1, 200).run().use(1, 'homing_kite');
    if (L.until(() => L.ev('hit').length > 0 || !L.sys.entities.length, T.seeker.life + 0.1) && L.ev('hit').length) return g;
  }
  return 0;
}

const loss = Object.fromEntries(TIERS.map((t) => [t, measureHit(t)]));

function lobRange(id: 'durian_trap' | 'ice_kacang') {
  const L = new Lab(1);
  const z = L.k(0).pos.z;
  L.use(0, id, 1);
  return z - L.sys.entities[0].landing!.z;
}

/** Time a boost saves when fired as a stun ends. */
function recoveryGain(): number {
  const run = (use: boolean) => {
    const L = new Lab(2);
    L.at(0, 400).at(1, 380).run();
    L.use(0, 'takraw_ball', -1);
    L.until(() => !!L.sys.effect(1, 'protected'));
    if (use) L.use(1, 'kopi_boost'); else L.run(2 / 120);
    const d = L.race.racers[1].dist;
    L.run(6);
    return [L.race.racers[1].dist - d, L.race.topSpeed];
  };
  const [a, V] = run(true), [b] = run(false);
  return (a - b) / V;
}

const flat = measureGain('kopi_boost'), rec = recoveryGain();
// Mixed use: mostly on the flat, sometimes to recover after a hit.
const boostV = 0.75 * flat + 0.25 * rec;
const three = measureGain('kopi_x3', { presses: 3 }) / flat;
const rush = measureGain('showtime');
const coins = measureGain('guli_tin', { win: 40 });
const tow = (measureGain('tow_line', { gap: 15 }) + measureGain('tow_line', { gap: 25 }) + measureGain('tow_line', { gap: 40 })) / 3;
const towShare = agg.tow_line ? agg.tow_line.reached / agg.tow_line.used : 1;
const hunted = measureGain('sky_toll', { gap: 400 });
// Damage dealt counts half: it delays one rival.
const A = 0.5;
const attack = (f: ItemFamily) => A * per(f) + saved(f);

const cover = seekerReach();
const v: Record<ItemFamily, [number, number, number]> = {
  kopi_boost: [0, T.boost.duration, boostV],
  takraw_ball: [T.shot.range, T.shot.life, attack('takraw_ball')],
  homing_kite: [cover, T.seeker.life, attack('homing_kite')],
  durian_trap: [lobRange('durian_trap'), T.trap.life, attack('durian_trap')],
  sky_toll: [9999, T.hunter.windup, hunted + A * per('sky_toll')],
  showtime: [0, T.invincible.duration, rush + attack('showtime')],
  chope_lane: [T.guard.behind, T.guard.duration, saved('chope_lane')],
  guli_tin: [0, 0, coins],
  ice_kacang: [lobRange('ice_kacang'), T.blast.fuse, attack('ice_kacang')],
  tow_line: [T.tether.range, T.tether.duration, tow * towShare + A * per('tow_line')],
};
const r2 = (x: number) => Math.round(x * 100) / 100;
const stats = Object.fromEntries(ITEMS.map((d) => {
  const [range, duration, value] = v[d.family];
  // Attack trios lose some charges to overkill and being knocked off, so count them at 2.4 uses.
  const mult = d.charges === 1 ? 1 : d.role === 'boost' ? three : 2.4;
  return [d.id, { aim: d.aim, guards: d.guards, range: Math.round(range), duration, value: r2(Math.max(0.05, value * mult)) }];
}));
console.log(JSON.stringify({ loss, boostFlat: flat, boostRecovery: rec, showtimeFlat: rush, tetherFlat: tow, hunterBoost: hunted, stats }, null, 1));
if (args.includes('write'))
  writeFileSync('src/sim/items/tuning/catalog-stats.json', '{\n' + Object.entries(stats).map(([k, s]) => ` "${k}": ${JSON.stringify(s).replace(/,/g, ', ')}`).join(',\n') + '\n}\n');
}
