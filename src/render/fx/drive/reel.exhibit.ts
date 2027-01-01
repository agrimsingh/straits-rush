import * as THREE from 'three';
import type { SimEventMap, SimEventType } from '../../../sim/events';
import type { BoostSource, DriftLevel } from '../../../sim/types';
import type { Exhibit } from '../../../vehicles/preview/api';
import { makeEvent } from '../../../vehicles/preview/scenarios';

/**
 * ?standalone=garage&show=drivefx&view=chase
 * `&reel=short` is a 10 s cut, `&beat=<name>` holds one beat; `&src=<BoostSource>&lvl=1..3` picks the boost.
 */
const BEATS: [string, number][] = [['start', 2.2], ['stall', 2.2], ['drift', 5], ['slip', 3.4], ['trick', 2.4], ['coin', 1.4], ['boost', 2.6]];
const SHORT: [string, number, number][] = [['drift', 4.2, 0.7], ['slip', 2.0, 1.0], ['trick', 2.0, 0.1], ['stall', 1.6, 0.2]];
const Y = new THREE.Vector3(0, 1, 0);

const exhibit: Exhibit = {
  id: 'drivefx', vehicles: 1, scenario: 'drive', fx: true,
  build(s) {
    const v = s.vehicles[0], k = v.state.kart!, d = v.drive, i = d.input, host = s.fx!;
    const only = s.args.get('beat'), src = (s.args.get('src') ?? 'item') as BoostSource, lvl = Number(s.args.get('lvl') ?? 2) as DriftLevel;
    const beats: [string, number, number?][] = s.args.get('reel') === 'short' ? SHORT : only ? BEATS.filter((b) => b[0] === only) : BEATS;
    const total = beats.reduce((a, b) => a + b[1], 0);
    const pos = v.basePos.clone();
    let speed = beats[0][0] === 'start' || beats[0][0] === 'stall' ? 0 : 26, heading = 0, prevKey = '', prevT = -1, now = 0;
    const emit = <T extends SimEventType>(type: T, p: SimEventMap[T]) => host.emit(makeEvent(type, p, now));
    const kart = v.id;
    return {
      object: new THREE.Group(),
      update(dt, t) {
        // The stock driver already moved the kart this step; rewind and replay on our own clock.
        now = t; d.s.time = Math.max(0, d.s.time - dt);
        let local = t % total, bi = 0;
        while (bi < beats.length - 1 && local >= beats[bi][1]) local -= beats[bi++][1];
        const [name, , skip = 0] = beats[bi], key = `${Math.floor(t / total)}${name}`;
        local += skip;
        if (key !== prevKey) { prevKey = key; prevT = skip ? skip - 1e-3 : -1; }
        if (name !== 'stall' && skip && speed < 5) speed = 26;
        const was = prevT, hit = (at: number) => was < at && local >= at;
        prevT = local;
        let target = 26, y = 0, yaw = 0;
        i.drifting = i.boosting = i.airborne = false; i.driftLevel = 0; i.driftDir = 0; i.slip = 0; i.steer = 0; i.throttle = 1;
        k.slipstream = 0; k.mode = 'ground';
        const boost = (a: number, dur: number, source: BoostSource, level?: DriftLevel) => {
          if (hit(a)) { d.kick(); emit('boost', { kart, source, duration: dur, power: 1, level }); }
          if (local >= a && local < a + dur) { i.boosting = true; target = 32; k.boost.source = source; k.boost.level = level; }
        };
        switch (name) {
          case 'start':
            target = local < 0.5 ? 0 : 26; if (local < 0.5) speed = 0;
            if (hit(0.5)) emit('rocketStart', { kart, quality: 'perfect' });
            boost(0.5, 1.4, 'start'); break;
          case 'stall':
            target = 0; speed = 0; i.throttle = 0;
            if (hit(0.3)) emit('rocketStart', { kart, quality: 'burnout' }); break;
          case 'drift': {
            if (local > 0.2 && local < 4) { i.drifting = true; i.driftDir = 1; i.slip = 0.4; i.steer = 0.7; yaw = 0.8; i.driftLevel = local > 2.8 ? 3 : local > 1.9 ? 2 : local > 1 ? 1 : 0; }
            ([1, 1.9, 2.8] as const).forEach((at, n) => { if (hit(at)) emit('driftLevel', { kart, level: (n + 1) as DriftLevel }); });
            if (hit(4)) emit('driftEnd', { kart, level: 3 });
            boost(4, 0.95, 'drift', 3); break;
          }
          case 'slip':
            if (hit(0.2)) emit('slipstream', { kart, active: true });
            if (hit(2.2)) emit('slipstream', { kart, active: false });
            if (local > 0.2 && local < 2.2) k.slipstream = (local - 0.2) / 2;
            boost(2.2, 1.1, 'slipstream'); break;
          case 'trick':
            if (local > 0.2 && local < 1.5) { i.airborne = true; k.mode = 'air'; y = Math.sin(((local - 0.2) / 1.3) * Math.PI) * 2.5; }
            if (hit(0.4)) { d.trick(1); emit('trick', { kart }); }
            if (hit(1.5)) d.land(10);
            boost(1.5, 0.85, 'trick'); break;
          case 'coin':
            if (hit(0.3) || hit(0.8)) emit('boost', { kart, source: 'coins', duration: 0.1, power: 1 }); break;
          case 'boost': boost(0.3, 1.8, src, src === 'drift' ? lvl : undefined); if (src === 'coins') i.boosting = false; break;
        }
        speed += (target - speed) * (1 - Math.exp(-3 * dt));
        heading += yaw * dt;
        k.vel = { x: -Math.sin(heading) * speed, y: 0, z: -Math.cos(heading) * speed };
        pos.x += k.vel.x * dt; pos.z += k.vel.z * dt; pos.y = y;
        v.basePos.copy(pos); v.baseQuat.setFromAxisAngle(Y, heading);
        Object.assign(i, { speed, yawRate: yaw, mode: k.mode });
        Object.assign(k, { heading, speed, yawRate: yaw, airborne: i.airborne });
        k.pos = { x: pos.x, y, z: pos.z };
        Object.assign(k.drift, { active: i.drifting, dir: i.driftDir, level: i.driftLevel, angle: i.slip });
        k.boost.time = i.boosting ? 1 : 0;
        v.step(dt);
      },
    };
  },
};
export default exhibit;
