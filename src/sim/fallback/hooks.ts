/** Placeholder AI, items and race hooks. */
import { clamp, headingFrom, wrapAngle, dist2D } from '../../core/math';
import type { StepHooks } from '../sim';

export const fallbackRace: StepHooks = {
  id: 'race', slot: 'race', stub: true, order: 0,
  init(sim) {
    const skip = sim.config.skipCountdown || sim.config.mode === 'freeroam';
    sim.status.phase = skip ? 'racing' : 'countdown';
    sim.status.countdown = skip ? 0 : 3;
    sim.data.race = { last: sim.karts.map((k) => k.s), lapStart: sim.karts.map(() => 0), shown: 4 };
    for (const k of sim.karts) k.progress.distance = sim.track.deltaS(0, k.s);
  },
  preStep(sim, dt) {
    const st = sim.status, d = sim.data.race;
    if (st.phase !== 'countdown') return;
    const n = Math.ceil(st.countdown);
    if (n < d.shown && n > 0) { d.shown = n; sim.emit('countdown', { count: n }); }
    st.countdown -= dt;
    for (const k of sim.karts) k.mods.canDrive = false;
    if (st.countdown <= 0) { st.countdown = 0; st.phase = 'racing'; sim.emit('raceStart', {}); }
  },
  postStep(sim) {
    if (sim.config.mode === 'freeroam') return;
    const d = sim.data.race, L = sim.track.length;
    for (const k of sim.karts) {
      const ds = sim.track.deltaS(d.last[k.id], k.s);
      if (Math.abs(ds) < 40) k.progress.distance += ds;
      d.last[k.id] = k.s;
      const p = k.progress, lap = Math.floor((p.distance + (sim.track.loop ? 0 : 5)) / L);
      if (!p.finished && lap > p.lap) {
        const t = sim.status.clock - d.lapStart[k.id];
        d.lapStart[k.id] = sim.status.clock; p.lapTimes.push(t); p.lap = lap;
        if (lap >= sim.status.laps) { p.finished = true; p.finishTime = sim.status.clock; sim.emit('finish', { kart: k.id, place: p.place, time: p.finishTime }); }
        else sim.emit('lap', { kart: k.id, lap, time: t, final: lap === sim.status.laps - 1 });
      }
    }
    const order = [...sim.karts].sort((a, b) => (a.progress.finishTime ?? Infinity) - (b.progress.finishTime ?? Infinity) || b.progress.distance - a.progress.distance);
    order.forEach((k, i) => { k.progress.place = i + 1; sim.status.order[i] = k.id; });
    const player = sim.karts.find((k) => k.kind === 'player') ?? sim.karts[0];
    if (sim.status.phase === 'racing' && player?.progress.finished) { sim.status.phase = 'finished'; sim.emit('raceEnd', { order: [...sim.status.order] }); }
  },
};

export const fallbackAi: StepHooks = {
  id: 'ai', slot: 'ai', stub: true, order: 10,
  init(sim) { for (const k of sim.karts) k.ext.ai = { lane: sim.rngFor('ai').range(-0.5, 0.5), skill: sim.rngFor('ai').range(0.9, 0.99), cool: 0 }; },
  input(sim, dt) {
    for (const k of sim.karts) {
      if (!(k.kind === 'ai' || (k.kind === 'player' && (k.progress.finished || sim.config.options.autoplay)))) continue;
      const a = k.ext.ai, m = sim.track.sampleAt(k.s + 8 + k.speed * 0.4);
      const t = sim.track.pointAt(m.s, a.lane * m.halfWidth);
      const err = wrapAngle(headingFrom(t.x - k.pos.x, t.z - k.pos.z) - k.heading);
      a.cool -= dt;
      const useItem = !!k.items[0] && a.cool <= 0 && !sim.inputs[k.id].item;
      if (useItem) a.cool = 2 + sim.rngFor('ai').next() * 4;
      Object.assign(sim.inputs[k.id], { throttle: 1, brake: Math.abs(err) > 1 && k.speed > 15 ? 1 : 0, steer: clamp(err * 3, -1, 1), item: useItem });
    }
  },
  preStep(sim) { for (const k of sim.karts) if (k.kind === 'ai') k.mods.topSpeed *= k.ext.ai.skill; },
};

export const fallbackItems: StepHooks = {
  id: 'items', slot: 'items', stub: true, order: 20,
  enabled: (c) => c.items,
  init(sim) {
    for (const p of sim.track.def.pickups ?? []) sim.spawnEntity({ type: p.kind, pos: p.pos, radius: 2, data: { wait: 0 } });
  },
  postStep(sim, dt) {
    for (const e of sim.entities) {
      if (!e.active) { e.data.wait -= dt; if (e.data.wait <= 0) e.active = true; continue; }
      for (const k of sim.kartsNear(e.pos, e.radius + 1)) {
        if (e.type === 'coin') sim.addCoins(k, 2);
        else { sim.emit('itemBox', { kart: k.id, box: e.id }); if (!k.items[0]) { k.items[0] = { id: 'boost', count: 1, rolling: 0 }; sim.emit('itemGet', { kart: k.id, item: 'boost', slot: 0 }); } }
        e.active = false; e.data.wait = e.type === 'coin' ? 6 : 2; break;
      }
    }
    for (const k of sim.karts) {
      if (sim.inputs[k.id].item && !k.prevInput.item && k.items[0]) {
        sim.emit('itemUse', { kart: k.id, item: k.items[0].id });
        k.items[0] = k.items[1]; k.items[1] = null;
        sim.controller.applyBoost(k, { duration: 1.3, source: 'item' }, sim);
      }
      for (const h of sim.track.hazardsAt?.(k.pos, k.radius, sim.time) ?? []) {
        if (dist2D(h.pos, k.pos) < 50) sim.controller.applyHit(k, { kind: 'spinout', source: h.hazard.id }, sim);
      }
    }
  },
};
