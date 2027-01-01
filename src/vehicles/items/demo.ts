/** Scripted in-motion demo for the preview studio. Drives the same ItemWorld as races. */
import * as THREE from 'three';
import { BasicItemFeed, ITEM_KIND, type ItemEff, type ItemEnt, type ItemEffectKind, type ItemPhase } from '../core/items';
import { fxService } from '../../render/fx/core/types';
import type { ExhibitInstance, Studio } from '../preview/api';
import { ItemWorld } from './world';

export const DEMO_PERIOD = 10;
const EFF = (kind: ItemEffectKind, item: string, total: number, count = 0): ItemEff => ({ kind, item, time: total, total, tier: null, count, other: -1 });

export function buildDemo(s: Studio): ExhibitInstance {
  const feed = (s.fx?.world.items as BasicItemFeed | undefined) ?? new BasicItemFeed(12);
  const vs = s.vehicles;
  if (!vs.length) throw new Error('demo needs vehicles; open with show=items&mode=demo');
  const w = new ItemWorld({ env: s.env, feed, view: (i) => vs[i], ground: () => 0, burst: (n, p, o) => fxService.burst(n, p, o) });
  let loop = -1, nextId = 1, speed = 24;
  const lead = () => vs[0].basePos, rival = () => vs[1] ?? vs[0];
  const beats = new Map<string, ItemEnt>();
  const done = new Set<string>();

  const ent = (name: string, item: string, phase: ItemPhase, x: number, y: number, z: number): ItemEnt => {
    const e: ItemEnt = { id: nextId++, item, kind: ITEM_KIND[item], phase, owner: 0, target: 1, pos: { x, y, z }, vel: { x: 0, y: 0, z: -speed }, heading: 0, radius: 0.6, age: 0, life: 10, phaseT: 0, landing: null, anchor: null, bounces: 0 };
    feed.entities.push(e); beats.set(name, e); return e;
  };
  const end = (name: string, reason = 'arrived') => {
    const e = beats.get(name); if (!e) return;
    feed.emit({ type: 'expired', entity: e.id, item: e.item, pos: { ...e.pos }, reason });
    feed.entities.splice(feed.entities.indexOf(e), 1); beats.delete(name);
  };
  const phase = (e: ItemEnt, p: ItemPhase) => { e.phase = p; e.phaseT = 0; };
  const once = (k: string, at: number, t: number, fn: () => void) => { if (t >= at && !done.has(k)) { done.add(k); fn(); } };

  const reset = (z0: number) => {
    for (const k of [...beats.keys()]) end(k, 'time');
    for (const p of [...w.pickups]) w.removePickup(p.id);
    done.clear();
    feed.karts.forEach((k) => { k.held = null; k.heldCount = 0; k.effects.length = 0; });
    for (let i = 0; i < 6; i++) w.addPickup(nextId++, 'guli', { x: 0, y: i % 2, z: z0 - 8 - i * 4 });
    for (let i = 0; i < 5; i++) w.addPickup(nextId++, 'guli', { x: 3, y: 0, z: z0 - 120 - i * 5 });
    [-5, -2.5, 0, 2.5, 5].forEach((x) => w.addPickup(nextId++, 'tingkat', { x, y: 1, z: z0 - 44 }, true, x === 5 || x === -5));
    feed.karts[0].held = 'takraw_ball'; feed.karts[0].heldCount = 2;
    feed.karts[1].held = 'homing_kite'; feed.karts[1].heldCount = 3;
  };

  const update = (dt: number, time: number) => {
    speed = vs[0].state.speed || 24;
    const L = lead(), R = rival().basePos;
    if (vs[1]) {
      const u = time % DEMO_PERIOD;
      R.set(4 + Math.sin(u * 0.6) * 0.8, 0, L.z - 9 - 3 * Math.sin(u * 0.6));
      vs[1].step(1e-6);
    }
    const lp = Math.floor(time / DEMO_PERIOD), t = time - lp * DEMO_PERIOD;
    if (lp !== loop) { loop = lp; reset(L.z + speed * t); }
    for (const p of w.pickups) {
      if (p.active && Math.abs(p.pos.z - L.z) < 1 && Math.abs(p.pos.x - L.x) < 1.2) w.setPickup(p.id, false, 0);
      if (p.active && p.kind === 'tingkat' && Math.abs(p.pos.x + 2.5) < 0.1 && Math.abs(p.pos.z - L.z) < 6) w.setPickup(p.id, false, -1);
      if (!p.active && p.kind === 'tingkat' && p.pos.x < 0 && p.pos.z > L.z + 2) w.setPickup(p.id, true);
    }
    for (const e of feed.entities) e.age += dt;
    const k0 = feed.karts[0], k1 = feed.karts[1];
    for (const k of [k0, k1]) for (const f of k.effects) f.time -= dt;

    once('a', 0.8, t, () => { k0.heldCount = 1; ent('ball', 'takraw_ball', 'fly', L.x, 0.45, L.z - 1.8); });
    const ball = beats.get('ball');
    if (ball) {
      ball.vel.x = ball.bounces ? 9 : -9; ball.vel.z = -speed - 9;
      ball.pos.x += ball.vel.x * dt; ball.pos.z += ball.vel.z * dt;
      if (ball.pos.x < -6 && !ball.bounces) ball.bounces++;
    }
    once('b', 2.3, t, () => { end('ball'); k1.heldCount = 0; k1.held = null; ent('kite', 'homing_kite', 'track', L.x - 1, 1, L.z - 1.5); });
    once('c', 2.4, t, () => { k0.heldCount = 0; k0.held = null; ent('dur', 'durian_trap', 'rest', -2.5, 0.45, L.z - 24).vel.z = 0; ent('dur2', 'durian_trap', 'lob', L.x, 1, L.z - 1).landing = { x: 1.8, y: 0, z: L.z - 26 }; });
    const d2 = beats.get('dur2');
    if (d2 && d2.phase === 'lob') { d2.phaseT = Math.min(1, d2.age / 0.7); if (d2.phaseT >= 1) { Object.assign(d2.pos, { x: d2.landing!.x, y: 0.45, z: d2.landing!.z }); d2.landing = null; d2.vel.z = 0; phase(d2, 'rest'); } }
    once('d', 3.25, t, () => end('dur'));
    const kite = beats.get('kite');
    if (kite) {
      const u = Math.min(1, kite.age / 1.6);
      if (u > 0.55 && kite.phase === 'track') phase(kite, 'chase');
      const nx = L.x - 4 * Math.sin(u * Math.PI) + (R.x - L.x) * u, nz = L.z - 1.5 + (R.z - L.z + 1.5) * u;
      if (dt > 0) { kite.vel.x = (nx - kite.pos.x) / dt; kite.vel.z = (nz - kite.pos.z) / dt; kite.heading = Math.atan2(-kite.vel.x, -kite.vel.z); }
      kite.pos.x = nx; kite.pos.z = nz;
      if (u >= 1) end('kite');
    }
    once('e', 2.6, t, () => k0.effects.push(EFF('guard', 'chope_lane', 2.2, 3)));
    once('f', 3.6, t, () => { k0.effects[0].count = 2; feed.emit({ type: 'blocked', racer: 0, pos: { x: L.x, y: 0, z: L.z }, by: 'chope_lane' }); });
    once('g', 3.6, t, () => { k1.effects.push(EFF('invincible', 'showtime', 3.4)); });
    once('h', 4.0, t, () => { const e = ent('ice', 'ice_kacang', 'lob', L.x, 1, L.z); e.landing = { x: -3.5, y: 0, z: L.z - 30 }; });
    const ice = beats.get('ice');
    if (ice) {
      if (ice.phase === 'lob') { const u = (ice.phaseT = Math.min(1, ice.age / 0.8)); ice.pos.x = THREE.MathUtils.lerp(ice.pos.x, ice.landing!.x, u * 0.3); ice.pos.z = THREE.MathUtils.lerp(ice.pos.z, ice.landing!.z, Math.min(1, dt / Math.max(dt, 0.8 - ice.age))); ice.pos.y = 0.5 + 16 * u * (1 - u); if (u >= 1) phase(ice, 'windup'); }
      else { ice.pos.x = ice.landing!.x; ice.phaseT = Math.min(1, (ice.age - 0.8) / 0.6); }
    }
    once('i2', 5.4, t, () => end('ice'));
    once('i', 4.9, t, () => { const e = ent('tow', 'tow_line', 'fly', L.x, 0.8, L.z); e.anchor = { x: L.x, y: 0.8, z: L.z }; });
    const tow = beats.get('tow');
    if (tow) {
      const u = Math.min(1, tow.age / 0.35);
      tow.pos.x = L.x + (R.x - L.x) * u; tow.pos.z = L.z + (R.z - L.z) * u;
      Object.assign(tow.anchor!, { x: L.x, y: 0.8, z: L.z });
      if (u >= 1 && tow.phase === 'fly') phase(tow, 'chase');
      if (tow.age > 1.6) { if (tow.phase !== 'fade') phase(tow, 'fade'); tow.phaseT = Math.min(1, (tow.age - 1.6) / 0.35); if (tow.phaseT >= 1) end('tow'); }
    }
    once('j', 5.8, t, () => { ent('toll', 'sky_toll', 'track', 0, 5, L.z + 2); });
    const toll = beats.get('toll');
    if (toll) {
      const a = toll.age;
      if (a < 0.9) { toll.vel.z = -speed - 12; toll.pos.z += toll.vel.z * dt; toll.pos.x += (R.x - toll.pos.x) * dt * 2; }
      else {
        if (toll.phase === 'track') phase(toll, 'windup');
        const f = Math.min(1, dt * 8);
        if (toll.phase !== 'fade') { toll.pos.x += (R.x - toll.pos.x) * f; toll.pos.z += (R.z - 1 - toll.pos.z) * f; toll.pos.y += (4.5 - toll.pos.y) * f; toll.vel.z = -speed; }
        toll.landing = { x: R.x, y: 0, z: R.z };
        if (toll.phase === 'windup') { toll.phaseT = Math.min(1, (a - 0.9) / 2); if (a > 2.9) phase(toll, 'strike'); }
        else if (toll.phase === 'strike') { toll.phaseT = Math.min(1, (a - 2.9) / 0.4); if (a > 3.3) phase(toll, 'fade'); }
        else { toll.phaseT = Math.min(1, (a - 3.3) / 0.8); toll.pos.y += 6 * dt; toll.pos.z += toll.vel.z * dt * 1.2; if (toll.phaseT >= 1) end('toll'); }
      }
    }
    once('k', 7.2, t, () => { k0.held = 'homing_kite'; k0.heldCount = 1; });
    for (const k of [k0, k1]) if (k.effects.some((f) => f.time <= 0)) k.effects = k.effects.filter((f) => f.time > 0);
    w.update(dt, time, s.camera);
  };
  return Object.assign({ object: w.root, update }, { world: w });
}
