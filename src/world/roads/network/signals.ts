// Fixed-time signal plans in the Singapore manner: 100-140 s cycles, 3 s amber, 2-3 s all-red,
// no red+amber, lagging protected right arrows, pedestrians concurrent with the parallel flow.
import { clamp, hashStr, wrapAngle } from '../kit/geom';
import type { Junction, RoadData, SignalController, SignalGroup } from '../kit/types';
import { armIn, RANK, turnSide, type Movement } from '../sim/movements';
import { r2 } from './common';

export const CITY_CYCLE = 120;
const AMBER = 3;

interface Plan { c: SignalController; phaseOf: Map<number, number>; heads: number[] }

/** Coordinated offset: a progression along the dominant axis of the corridor. */
function offsetFor(x: number, z: number, heading: number, cycle: number, name: string | null) {
  // progression at ~40 km/h in one canonical direction per corridor
  let h = heading;
  if (Math.cos(h) < -0.01 || (Math.abs(Math.cos(h)) <= 0.01 && Math.sin(h) < 0)) h += Math.PI;
  const s = -Math.sin(h) * x - Math.cos(h) * z;
  const jitter = name ? (hashStr(name) % 20) : 0;
  return Math.round((((jitter - s / 11) % cycle) + cycle) % cycle);
}

export function planJunction(d: Pick<RoadData, 'edges'>, j: Junction, moves: Movement[], id: number, wantArrow: (arm: number) => boolean): Plan | null {
  const E = (i: number) => d.edges[j.arms[i].edge];
  const ins = j.arms.map((_, i) => i).filter((i) => armIn(d, j, i).length && E(i).kind !== 'service' && !E(i).slip && moves.some((m) => m.from === i));
  if (!ins.length) return null;
  const weight = (i: number) => RANK[E(i).kind] * 2 + armIn(d, j, i).length + (E(i).flow ?? 0) / 800;
  ins.sort((p, q) => weight(q) - weight(p) || p - q);

  // Conflict test between concurrent approaches.
  const mv = (i: number) => moves.filter((m) => m.from === i && E(m.to).kind !== 'service');
  const compatible = (a: number, b: number) => {
    const diff = Math.abs(wrapAngle(j.arms[a].heading - j.arms[b].heading));
    if (diff < 0.6) return !mv(a).some((m) => turnSide(m.turn) !== 0 && mv(b).some((o) => turnSide(o.turn) !== -turnSide(m.turn) && o.to === m.to));
    if (diff < Math.PI - 0.6) return false;
    return !mv(a).some((m) => turnSide(m.turn) === 0 && mv(b).some((o) => o.to === m.to && turnSide(o.turn) === 0));
  };
  const phases: number[][] = [];
  for (const i of ins) {
    const p = phases.find((ph) => ph.every((o) => compatible(o, i)));
    if (p) p.push(i);
    else if (phases.length < 4) phases.push([i]);
    else phases.reduce((best, ph) => (Math.abs(wrapAngle(j.arms[ph[0]].heading - j.arms[i].heading)) < Math.abs(wrapAngle(j.arms[best[0]].heading - j.arms[i].heading)) ? ph : best)).push(i);
  }
  const top = RANK[E(ins[0]).kind];
  const cycle = phases.length >= 4 || (top >= 4 && phases.length === 3) ? 140 : CITY_CYCLE;
  const allRed = cycle > 120 || j.inner.length > 3 ? 3 : 2;
  const c: SignalController = { id, junction: j.id, x: j.x, y: j.y, z: j.z, cycle, offset: offsetFor(j.x, j.z, j.arms[ins[0]].heading, cycle, E(ins[0]).name), amber: AMBER, redAmber: 0, groups: [], allRed };
  if (E(ins[0]).name) c.corridor = E(ins[0]).name!;
  const add = (g: Omit<SignalGroup, 'id'>) => { const s: SignalGroup = { id: c.groups.length, ...g, start: r2(g.start), end: r2(g.end), conflicts: [] }; c.groups.push(s); return s.id; };

  // protected right turns where opposing traffic shares the phase
  const arrows = phases.map((ph) => (ph.length > 1 ? ph.filter((i) => moves.some((m) => m.from === i && m.turn === 'right' && E(m.to).kind !== 'service' && RANK[E(m.to).kind] >= 1) && (wantArrow(i) || armIn(d, j, i).some((l) => l.turns.length === 1 && l.turns[0] === 'right'))) : []));
  const nArrow = arrows.filter((a) => a.length).length;
  const arrowLen = nArrow > 1 ? 9 : 11;
  const lost = phases.length * (AMBER + allRed) + nArrow * (arrowLen + AMBER + allRed);
  const w = phases.map((ph) => Math.max(...ph.map(weight)));
  const wsum = w.reduce((s, v) => s + v, 0);
  const free = cycle - lost;

  const phaseOf = new Map<number, number>();
  const exclusive: number[][] = []; // sets of groups that run together
  let t = 0;
  const heads = phases.map((ph) => j.arms[ph[0]].heading);
  const main = phases.map((_, k) => add({ kind: 'vehicle', start: 0, end: 0, label: k === 0 ? 'main' : 'side' + (k > 1 ? k : '') }));
  const spans: [number, number][] = [];
  phases.forEach((ph, k) => {
    const g = c.groups[main[k]], len = Math.floor((free * w[k]) / wsum);
    g.start = t; g.end = t + len; spans.push([g.start, g.end]);
    for (const i of ph) { j.arms[i].group = g.id; phaseOf.set(i, k); }
    exclusive.push([g.id]);
    t = g.end + AMBER + allRed;
    if (arrows[k].length) {
      const a = add({ kind: 'arrow', start: t, end: t + arrowLen, label: 'right-' + g.label });
      for (const i of arrows[k]) j.arms[i].arrowGroup = a;
      exclusive.push([a]);
      t += arrowLen + AMBER + allRed;
    }
  });
  // Pedestrians crossing the legs perpendicular to phase k walk with phase k.
  phases.forEach((_, k) => {
    const [s, e] = spans[k];
    const cross = Math.max(...j.arms.map((a, i) => (Math.abs(Math.sin(a.heading - heads[k])) > 0.7 ? E(i).width : 6)));
    const clearance = clamp(cross / 1.2, 6, 18);
    const len = Math.max(8, Math.min(e - s - 3, Math.max(10 + clearance, (e - s) * 0.7)));
    const steady = clamp(len - clearance, 5, 20) ;
    const pg = add({ kind: 'pedestrian', start: s, end: s + len, label: 'walk-' + c.groups[main[k]].label, walkShare: r2(clamp(steady / len, 0.3, 0.8)) });
    exclusive[phases.slice(0, k).reduce((n, _p, q) => n + 1 + (arrows[q].length ? 1 : 0), 0)].push(pg);
  });
  for (const g of c.groups) g.conflicts = exclusive.filter((set) => !set.includes(g.id)).flat().sort((a, b) => a - b);
  j.signal = id;
  return { c, phaseOf, heads };
}

/** Pedestrian group for a crossing on arm i of a planned junction, or -1. */
export function walkGroup(p: Plan, j: Junction, arm: number, d: Pick<RoadData, 'edges'>, moves: Movement[]): number {
  const h = j.arms[arm].heading;
  let best = -1, score = -Infinity;
  p.heads.forEach((ph, k) => {
    const gid = p.c.groups.find((g) => g.kind === 'pedestrian' && g.label === 'walk-' + p.c.groups[k].label)!.id;
    const perp = Math.abs(Math.sin(ph - h));
    if (perp < 0.6) return;
    // penalise phases whose straight flow uses this arm
    const through = moves.some((m) => p.phaseOf.get(m.from) === k && (m.from === arm || (m.to === arm && turnSide(m.turn) === 0))) || j.arms[arm].group === k;
    const s = perp - (through ? 2 : 0);
    if (s > score) { score = s; best = gid; }
  });
  return score > -0.5 ? best : -1;
}

export function planMidblock(id: number, x: number, y: number, z: number, heading: number, width: number, name: string | null): SignalController {
  const cycle = CITY_CYCLE, clearance = clamp(width / 1.2, 6, 20), ped = Math.round(clamp(10 + clearance, 16, 32));
  const end = cycle - ped - AMBER - 2 - 3;
  return {
    id, junction: -1, x: r2(x), y: r2(y), z: r2(z), cycle, offset: offsetFor(x, z, heading, cycle, name), amber: AMBER, redAmber: 0, allRed: 2,
    ...(name ? { corridor: name } : {}),
    groups: [
      { id: 0, kind: 'vehicle', start: 0, end, label: 'main', conflicts: [1] },
      { id: 1, kind: 'pedestrian', start: end + AMBER + 3, end: end + AMBER + 3 + ped, label: 'walk', conflicts: [0], walkShare: r2(clamp((ped - clearance) / ped, 0.35, 0.7)) },
    ],
  };
}

/** Add (once) an all-way pedestrian stage at the end of the cycle, compressing the others to fit. */
export function addWalkStage(c: SignalController): number {
  const have = c.groups.find((g) => g.label === 'walk-all');
  if (have) return have.id;
  const stage = 22, veh = c.groups.filter((g) => g.kind !== 'pedestrian').sort((p, q) => p.start - q.start);
  const gap = c.amber + (c.allRed ?? 2), total = veh.reduce((t, g) => t + g.end - g.start, 0);
  const k = Math.min(1, (c.cycle - stage - 3 - veh.length * gap) / total);
  const map = new Map<number, number>();
  let t = 0;
  for (const g of veh) { map.set(g.start, t); const len = r2((g.end - g.start) * k); g.start = r2(t); g.end = r2(t + len); t = g.end + gap; }
  for (const g of c.groups) if (g.kind === 'pedestrian') { const m = map.get(g.start)!; const len = (g.end - g.start) * k; g.start = r2(m); g.end = r2(m + len); }
  const id = c.groups.length;
  const others = c.groups.map((g) => g.id);
  for (const g of c.groups) g.conflicts!.push(id);
  c.groups.push({ id, kind: 'pedestrian', start: r2(t), end: r2(t + stage), label: 'walk-all', conflicts: others, walkShare: 0.45 });
  return id;
}
