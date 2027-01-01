// Sample one racer's gestures through a headless race: npm run headless -- tools/vehicles/rig/race.ts [racer] [seconds] [track]
// Runs the animator for every kart as if driven by that racer, mirroring the events in src/vehicles/core/system.ts.
import * as THREE from 'three';
import { createEnv } from '../../../src/core/env';
import { QUALITY_PRESETS } from '../../../src/core/quality';
import { createRace } from '../../../src/sim/registry';
import { loadWorld } from '../../../src/sim/world';
import { itemFamily, racerInfo } from '../../../src/vehicles/core/catalog';
import { Drive, HIT_KINDS, inputFromKart } from '../../../src/vehicles/core/drive';
import { createRig } from '../../../src/vehicles/core/rig';
import { createVehicle } from '../../../src/vehicles/core/vehicle';
import { createAnimator, motionSignals } from '../../../src/vehicles/rig';
import { Assets } from '../../../src/world/engine/assets';

const HIT_TIME: Record<string, number> = { light: 0.8, medium: 1.3, heavy: 1.8, severe: 2.2 };
const THROWN = new Set(['takraw_ball', 'homing_kite', 'durian_trap', 'ice_kacang', 'sky_toll', 'tow_line']);

export default async function ([id = 'nadia', sec = '180', track]: string[]) {
  await loadWorld();
  const sim = createRace({ track, config: { seed: 3, racers: Array.from({ length: 12 }, () => ({ kind: 'ai' as const })), skipCountdown: true } });
  const env = { renderer: null, assets: new Assets(), quality: QUALITY_PRESETS.medium, env: createEnv(), studio: false };
  const info = racerInfo(id)!;
  const style = (await createVehicle(env, { racerId: id, kartId: 'proxy' })).racer?.style;
  const seen: Record<string, { plays: number; fullReach: number }> = {};
  const list = sim.karts.map((k, i) => {
    const rig = createRig(), d = new Drive(i);
    d.s.kart = k;
    return { k, rig, d, anim: createAnimator({ object: new THREE.Group(), rig, style, setLod() {} }, info), sig: motionSignals(rig)!, prev: '', done: false };
  });
  sim.on((e: any) => {
    const r = list[e.kart];
    if (!r) return;
    const d = r.d;
    switch (e.type) {
      case 'land': d.land(e.impact); break;
      case 'boost': d.kick(); if (e.source !== 'drift' && e.source !== 'slipstream' && e.source !== 'coins') d.trigger('boost'); break;
      case 'trick': d.trick(1); break;
      case 'hit': if (!e.blocked) d.react(e.kind, r.k.effects.find((x) => HIT_KINDS.has(x.kind))?.time ?? HIT_TIME[e.kind] ?? 1.1); break;
      case 'itemUse': if (THROWN.has(itemFamily(e.item))) d.trigger(e.backward ? 'throwBack' : 'throw'); break;
      case 'overtake': if (sim.status.clock > 5 && e.place <= 6) d.trigger('cheer'); break;
      case 'finish': d.trigger(e.place <= 5 ? 'win' : 'lose'); break;
    }
  });
  // Selection comes from the menus.
  list[0].d.trigger('select');
  const top = sim.controller.topSpeed?.(sim.karts[0], sim) || 28;
  for (let i = 0; i < Number(sec) * 60; i++) {
    sim.stepSeconds(1 / 60);
    for (const r of list) {
      inputFromKart(r.k, r.d.input, top);
      r.d.step(1 / 60); r.anim.update(1 / 60, r.d.s);
      const s = r.sig, key = s.weight > 0.5 ? `${s.emote}:${s.gesture}` : '';
      if (key) {
        const o = (seen[key] ??= { plays: 0, fullReach: 0 });
        if (key !== r.prev) { o.plays++; r.done = false; }
        if (!r.done && Math.max(s.handL, s.handR, s.beat, s.effort, s.sad) > 0.8) { o.fullReach++; r.done = true; }
      }
      r.prev = key;
    }
  }
  console.table(seen);
}
