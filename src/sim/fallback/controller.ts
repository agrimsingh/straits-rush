/** Placeholder kart controller. The real one lives in src/sim/kart. */
import { clamp, copyV, forwardX, forwardZ } from '../../core/math';
import type { KartController, SimApi } from '../sim';
import { hasEffect, type DriftLevel, type KartState } from '../types';

const G = 26;
function place(k: KartState, pose: { pos: { x: number; y: number; z: number }; heading: number }) {
  copyV(k.pos, pose.pos); k.heading = pose.heading; k.speed = 0;
  k.vel.x = k.vel.y = k.vel.z = 0; k.airborne = false; k.airTime = 0; k.mode = 'ground'; k.drift.active = false; k.drift.level = 0; k.boost.time = 0;
}
const top = (k: KartState) => 32 * k.stats.topSpeed * k.mods.topSpeed * (1 + k.coins * 0.004);

export function createFallbackController(): KartController {
  const ctl: KartController = {
    topSpeed: top,
    applyBoost(k, o, sim) {
      k.boost = { time: Math.max(k.boost.time, o.duration), duration: o.duration, power: o.power ?? 1, source: o.source, level: o.level };
      sim.emit('boost', { kart: k.id, source: o.source, duration: o.duration, power: o.power ?? 1, level: o.level });
    },
    applyHit(k, o, sim) {
      const blocked = hasEffect(k, 'invincible') || hasEffect(k, 'spinout') || hasEffect(k, 'tumble');
      sim.emit('hit', { kart: k.id, kind: o.kind, source: o.source, by: o.by, blocked });
      if (blocked) return false;
      k.effects.push({ kind: o.kind === 'spinout' ? 'spinout' : 'tumble', time: o.duration ?? 1.1, source: o.source, byKart: o.by });
      k.drift.active = false; k.drift.level = 0; k.boost.time = 0;
      sim.addCoins(k, -3);
      return true;
    },
    respawn(k, sim, pose) {
      place(k, pose ?? sim.track.respawnPose(k.s));
      sim.emit('respawn', { kart: k.id, pos: { ...k.pos } });
    },
    teleport: (k, pose) => place(k, pose),
    step(k, inp, dt, sim: SimApi) {
      const tr = sim.track;
      if (inp.respawn && !k.prevInput.respawn) return ctl.respawn(k, sim);
      const stunned = hasEffect(k, 'spinout') || hasEffect(k, 'tumble');
      const canDrive = k.mods.canDrive && !stunned;
      const thr = canDrive ? inp.throttle : 0, brk = canDrive ? inp.brake : 0, st = canDrive ? clamp(inp.steer, -1, 1) : 0;
      k.steer += (st - k.steer) * Math.min(1, dt * 12);

      const boosting = k.boost.time > 0;
      if (boosting) { k.boost.time = Math.max(0, k.boost.time - dt); if (k.boost.time === 0) sim.emit('boostEnd', { kart: k.id }); }
      const vmax = top(k) * (boosting ? 1 + 0.3 * k.boost.power : 1 - 0.5 * k.offroad * k.mods.offroad);
      if (stunned) k.speed *= Math.exp(-3 * dt);
      else if (boosting) k.speed += clamp(vmax - k.speed, -20, 60) * dt;
      else if (brk > 0) k.speed = Math.max(-10, k.speed - 35 * brk * dt);
      else if (thr > 0 && k.speed < vmax) k.speed = Math.min(vmax, k.speed + (6 + 18 * (1 - k.speed / vmax)) * k.stats.accel * k.mods.accel * thr * dt);
      else k.speed -= Math.sign(k.speed) * Math.min(Math.abs(k.speed), (k.speed > vmax ? 14 : 7) * dt);

      const d = k.drift;
      if (inp.drift && !k.prevInput.drift && !k.airborne && canDrive) {
        k.vel.y = 4.5; k.airborne = true; k.mode = 'air'; d.hopping = true; sim.emit('hop', { kart: k.id });
      }
      if (d.hopping && inp.drift && Math.abs(st) > 0.3) d.dir = st > 0 ? 1 : -1;
      if (d.active) {
        if (!inp.drift || k.speed < 10 || stunned) {
          const lv = d.level; d.active = false; d.level = 0; d.charge = 0;
          sim.emit('driftEnd', { kart: k.id, level: lv });
          if (lv) ctl.applyBoost(k, { duration: [0, 0.6, 1.3, 2.2][lv], source: 'drift', level: lv }, sim);
        } else {
          d.charge += dt * (0.6 + 0.6 * Math.max(0, st * d.dir));
          const lv = (d.charge > 3.6 ? 3 : d.charge > 2.1 ? 2 : d.charge > 0.9 ? 1 : 0) as DriftLevel;
          if (lv !== d.level) { d.level = lv; sim.emit('driftLevel', { kart: k.id, level: lv }); }
        }
      }
      const turn = d.active ? d.dir * (1.15 + 0.6 * st * d.dir) : st * 1.5;
      k.yawRate = turn * clamp(k.speed / 8, -1, 1) * k.mods.handling * (k.mode === 'glide' ? 0.6 : 1);
      k.heading += k.yawRate * dt;
      d.angle += ((d.active ? d.dir * 0.35 : 0) - d.angle) * Math.min(1, dt * 8);

      const fx = forwardX(k.heading), fz = forwardZ(k.heading);
      k.vel.x = fx * k.speed; k.vel.z = fz * k.speed;
      k.pos.x += k.vel.x * dt; k.pos.z += k.vel.z * dt;
      const w = tr.wallAt(k.pos, k.radius);
      if (w) {
        k.pos.x += w.normal.x * w.depth; k.pos.z += w.normal.z * w.depth;
        const into = -(k.vel.x * w.normal.x + k.vel.z * w.normal.z);
        if (into > 0) {
          if (into > 8) sim.emit('wallHit', { kart: k.id, impact: into, normal: w.normal });
          k.speed -= into * 0.25;
          const side = Math.sign(fz * w.normal.x - fx * w.normal.z) || 1;
          k.heading += side * 2.5 * dt;
        }
      }
      k.vel.y -= (k.mode === 'glide' ? 3 : G) * k.mods.gravity * dt;
      k.pos.y += k.vel.y * dt;
      const g = tr.groundAt(k.pos, 1.2);
      if (g) {
        k.groundY = g.y;
        if (k.pos.y <= g.y + (k.airborne ? 0 : 0.4) && k.vel.y <= 0.01) {
          if (k.airborne) {
            sim.emit('land', { kart: k.id, impact: -k.vel.y, surface: g.surface, airTime: k.airTime });
            if (k.mode === 'glide') sim.emit('glideEnd', { kart: k.id });
            if (k.trick) { k.trick = false; ctl.applyBoost(k, { duration: 0.8, source: 'trick' }, sim); }
            if (d.hopping && inp.drift && d.dir !== 0 && k.speed > 12) { d.active = true; d.charge = 0; d.level = 0; sim.emit('driftStart', { kart: k.id, dir: d.dir }); }
          }
          d.hopping = false; if (!d.active) d.dir = 0;
          k.pos.y = g.y; k.vel.y = 0; k.airborne = false; k.airTime = 0;
          k.mode = g.surface === 'water' ? 'water' : 'ground';
          if (g.surface !== k.surface) { sim.emit('surfaceChange', { kart: k.id, surface: g.surface, prev: k.surface }); k.surface = g.surface; }
          k.offroad = g.offroad;
        } else if (!k.airborne) { k.airborne = true; k.mode = 'air'; sim.emit('takeoff', { kart: k.id }); }
      } else if (!k.airborne) { k.airborne = true; k.mode = 'air'; sim.emit('takeoff', { kart: k.id }); }

      if (k.airborne) {
        k.airTime += dt;
        if (!d.hopping && inp.drift && !k.prevInput.drift && !k.trick) { k.trick = true; sim.emit('trick', { kart: k.id }); }
      } else {
        const pad = tr.boostPadAt?.(k.pos);
        if (pad && k.boost.time < 0.5) ctl.applyBoost(k, { duration: pad.duration ?? 1.2, power: pad.power, source: 'pad' }, sim);
        const ramp = tr.rampAt?.(k.pos);
        if (ramp) {
          k.vel.y = ramp.launch; k.airborne = true; k.mode = ramp.glide ? 'glide' : 'air';
          sim.emit(ramp.glide ? 'glideStart' : 'takeoff', { kart: k.id });
        }
      }
      if (k.pos.y < (tr.def.killY ?? k.groundY - 30)) { sim.emit('fall', { kart: k.id }); ctl.respawn(k, sim); }
    },
    postStepAll(_dt, sim) {
      const ks = sim.karts;
      for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
        const a = ks[i], b = ks[j];
        if (a.kind === 'ghost' || b.kind === 'ghost' || Math.abs(a.pos.y - b.pos.y) > 1.5) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, min = a.radius + b.radius, d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (min - d) / 2 / d;
        a.pos.x -= dx * push; a.pos.z -= dz * push; b.pos.x += dx * push; b.pos.z += dz * push;
        const impact = Math.hypot(a.vel.x - b.vel.x, a.vel.z - b.vel.z);
        if (impact > 4 && sim.tick % 20 === 0) sim.emit('bump', { kart: a.id, other: b.id, impact });
      }
    },
  };
  return ctl;
}
