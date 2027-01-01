/** Scripted driving for the preview studio. */
import * as THREE from 'three';
import type { SimEventMap, SimEventType, TimedSimEvent } from '../../sim/events';
import { createKartState, type KartState, type MoveMode } from '../../sim/types';
import type { Vehicle } from '../core/vehicle';

export type Emit = <T extends SimEventType>(type: T, payload: SimEventMap[T], time: number) => void;
export const makeEvent = <T extends SimEventType>(type: T, payload: SimEventMap[T], time: number) => ({ type, tick: Math.round(time * 120), time, ...payload }) as unknown as TimedSimEvent;

export const SCENARIOS = ['still', 'idle', 'drive', 'steer', 'drift', 'drift1', 'drift2', 'drift3', 'boost', 'boostitem', 'air', 'glide', 'water', 'rail', 'offroad', 'hit', 'tumble', 'cheer', 'win', 'lose', 'select', 'throw', 'countdown'];

/** Kinematic driver that moves a vehicle and fires the matching events. */
export class ScriptedDriver {
  readonly k: KartState;
  heading = 0;
  t = 0;
  private fired = new Set<string>();
  private loop = -1;
  constructor(readonly v: Vehicle, public name: string, private emit: Emit, readonly period = 6) {
    this.k = createKartState(v.id, { racerId: v.racerId, kartId: v.kartId });
    v.state.kart = this.k;
  }
  private once(key: string, at: number, fn: () => void) {
    if (this.t < at || this.fired.has(key)) return;
    this.fired.add(key); fn();
  }
  step(dt: number, now: number, night: number) {
    const { v, k } = this, d = v.drive, i = d.input, kart = v.id;
    const loop = Math.floor(now / this.period);
    if (loop !== this.loop) { this.loop = loop; this.fired.clear(); }
    const t = (this.t = now - loop * this.period);
    const emit = <T extends SimEventType>(type: T, p: SimEventMap[T]) => this.emit(type, p, now);
    let mode: MoveMode = 'ground', speed = 24, steer = 0, y = 0, yawRate = 0;
    i.drifting = false; i.driftLevel = 0; i.driftDir = 0; i.slip = 0; i.boosting = false; i.hit = false; i.waiting = false; i.look = 0; i.airborne = false;
    k.surface = 'asphalt'; k.offroad = 0; k.effects.length = 0; k.trick = false; k.slipstream = 0;
    k.boost.source = 'drift'; k.boost.level = 2;
    const n = this.name;
    const hit = (kind: string) => { this.once('h', 0.5, () => { d.react(kind, 1.4); emit('hit', { kart, kind, source: 'takraw_ball', by: 1 }); }); if (t > 0.5 && t < 1.9) { i.hit = true; speed = 12; k.effects.push({ kind, time: 1.9 - t, source: 'takraw_ball' }); } };
    if (n === 'still' || n === 'idle') speed = 0;
    else if (n === 'countdown') { speed = 0; i.waiting = true; }
    else if (n === 'steer') steer = Math.sin((t / this.period) * Math.PI * 4);
    else if (n.startsWith('drift')) {
      const fixed = Number(n.slice(5)) || 0;
      const on = fixed > 0 || (t > 0.6 && t < 4.4);
      if (!fixed) {
        this.once('hop', 0.3, () => { d.hop(); emit('hop', { kart }); });
        if (t > 0.3 && t < 0.6) { y = Math.sin(((t - 0.3) / 0.3) * Math.PI) * 0.3; i.airborne = true; }
        this.once('ds', 0.6, () => emit('driftStart', { kart, dir: 1 }));
        ([1, 1.5, 2.6, 3.6] as const).forEach((at, l) => { if (l) this.once('l' + l, at, () => emit('driftLevel', { kart, level: l as 1 | 2 | 3 })); });
        this.once('de', 4.4, () => { emit('driftEnd', { kart, level: 3 }); emit('boost', { kart, source: 'drift', duration: 1.4, power: 1.15, level: 3 }); d.kick(); });
      }
      if (on) { i.drifting = true; i.driftDir = 1; i.slip = 0.4; steer = 0.8; i.driftLevel = fixed || (t > 3.6 ? 3 : t > 2.6 ? 2 : t > 1.5 ? 1 : 0); }
      if (!fixed && t >= 4.4 && t < 5.8) { i.boosting = true; speed = 32; k.boost.level = 3; }
      yawRate = on ? 0.9 : 0;
    } else if (n === 'boost' || n === 'boostitem') {
      const src = n === 'boost' ? 'drift' : 'item';
      k.boost.source = src; k.boost.level = n === 'boost' ? 3 : 0;
      this.once('b', 0.5, () => { d.kick(); d.trigger('boost'); emit('boost', { kart, source: src, duration: 3, power: 1.28, level: n === 'boost' ? 3 : 0 }); });
      this.once('be', 3.5, () => emit('boostEnd', { kart }));
      if (t > 0.5 && t < 3.5) { i.boosting = true; speed = n === 'boost' ? 32 : 36; }
    } else if (n === 'air') {
      this.once('t', 0.4, () => emit('takeoff', { kart }));
      this.once('tr', 0.6, () => { d.trick(1); emit('trick', { kart }); });
      if (t > 0.4 && t < 1.8) { mode = 'air'; i.airborne = true; y = Math.sin(((t - 0.4) / 1.4) * Math.PI) * 3; k.trick = t > 0.6; }
      this.once('land', 1.8, () => { d.land(12); emit('land', { kart, impact: 12, surface: 'asphalt', airTime: 1.4 }); });
    } else if (n === 'glide') {
      this.once('g', 0.5, () => emit('glideStart', { kart }));
      this.once('ge', 5, () => { emit('glideEnd', { kart }); d.land(6); emit('land', { kart, impact: 6, surface: 'asphalt', airTime: 4.5 }); });
      if (t > 0.5 && t < 5) { mode = 'glide'; i.airborne = true; y = Math.min(6, (t - 0.5) * 8, (5 - t) * 8); steer = Math.sin(t * 1.5) * 0.6; }
    } else if (n === 'water') {
      mode = 'water'; k.surface = 'water'; steer = Math.sin(t * 1.2) * 0.5;
      this.once('s', 0.2, () => emit('splash', { kart, impact: 1 }));
      y = Math.sin(now * 3) * 0.03;
    } else if (n === 'rail') { mode = 'rail'; speed = 30; y = 0.65; k.surface = 'metal'; this.once('r', 0.05, () => emit('railStart', { kart, rail: 'r' })); }
    else if (n === 'offroad') { speed = 14; k.surface = 'dirt'; k.offroad = 1; }
    else if (n === 'hit') hit('spinout');
    else if (n === 'tumble') hit('tumble');
    else if (n === 'cheer' || n === 'throw') this.once('e', 0.4, () => d.trigger(n, 2.5));
    else if (n === 'win' || n === 'lose' || n === 'select') { speed = n === 'select' ? 0 : 12; if (d.s.emote !== n) d.trigger(n, 1e9); }
    k.drift.hopping = n === 'drift' && t > 0.3 && t < 0.6;
    if (k.drift.hopping) { mode = 'air'; }
    if (!yawRate) yawRate = steer * 0.6;
    this.heading += yawRate * dt;
    const cur = d.s.time === 0 ? speed : i.speed + (speed - i.speed) * (1 - Math.exp(-5 * dt));
    v.basePos.x -= Math.sin(this.heading) * cur * dt;
    v.basePos.z -= Math.cos(this.heading) * cur * dt;
    v.basePos.y = y;
    v.baseQuat.setFromAxisAngle(UP, this.heading);
    Object.assign(i, { speed: cur, steer, yawRate, mode, throttle: speed > 0 || i.waiting ? 1 : 0, night, topSpeed: 28 });
    k.pos = { x: v.basePos.x, y, z: v.basePos.z };
    k.vel = { x: -Math.sin(this.heading) * cur, y: 0, z: -Math.cos(this.heading) * cur };
    Object.assign(k, { heading: this.heading, speed: cur, steer, yawRate, mode, airborne: i.airborne, groundY: 0 });
    Object.assign(k.drift, { active: i.drifting, dir: i.driftDir, level: i.driftLevel, angle: i.slip, charge: i.driftLevel + 0.5 });
    Object.assign(k.boost, { time: i.boosting ? 1 : 0, duration: i.boosting ? 3 : 0, power: 1.2 });
    k.prevInput.throttle = i.throttle; k.prevInput.steer = steer; k.mods.canDrive = !i.waiting;
    v.step(dt);
  }
}
const UP = new THREE.Vector3(0, 1, 0);
