import { describe, expect, it } from 'vitest';
import type { ItemSystem, Threat } from '../../sim/items/types';
import { createKartState, type KartState } from '../../sim/types';
import { AWARE, Attention, Awareness, awareScale } from './awareness';
import { Drive } from './drive';

const DT = 1 / 60;

/** Kart facing -Z, so forward is -z and left is -x. */
function kart(id: number, fwd = 0, left = 0, speed = 25): KartState {
  return createKartState(id, { pos: { x: -left, y: 0, z: -fwd }, vel: { x: 0, y: 0, z: -speed }, speed });
}
const put = (k: KartState, me: KartState, fwd: number, left: number, rel = 0) => {
  k.pos.x = me.pos.x - left; k.pos.z = me.pos.z - fwd; k.speed = me.speed + rel; k.vel.z = -k.speed;
};

function world(n = 2) {
  const karts = Array.from({ length: n }, (_, i) => kart(i, i ? 200 : 0));
  const d = new Drive(0), a = new Attention(0);
  const items = { racers: karts.map((k) => ({ racer: k.id, effects: [], threats: [] as Threat[] })), entities: [] as any[] };
  let clock = 10;
  const run = (sec: number, each?: (t: number) => void) => {
    for (let i = 0; i < Math.round(sec / DT); i++) {
      each?.(i * DT);
      for (const k of karts) { k.pos.x += k.vel.x * DT; k.pos.z += k.vel.z * DT; }
      clock += DT;
      a.update(DT, karts, d.s, items as unknown as ItemSystem, true, clock);
    }
  };
  run(2);
  return { karts, me: karts[0], d, a, o: a.out, items, run };
}

const kite = (eta: number, bearing = 2.8, entity = 7): Threat => ({ entity, item: 'homing_kite', kind: 'seeker', from: 1, eta, distance: eta * 14, bearing });

describe('driver awareness', () => {
  it('reads the URL flag', () => {
    expect(awareScale(null)).toBe(1);
    expect(awareScale('0')).toBe(0);
    expect(awareScale('off')).toBe(0);
    expect(awareScale('1')).toBe(1);
  });

  for (const side of [1, -1]) it(`glances ${side > 0 ? 'left' : 'right'} at a rival pulling alongside, then back to the road`, () => {
    const w = world();
    put(w.karts[1], w.me, -8, 3 * side, 4);
    let peak = 0, twist = 0, on = 0;
    w.run(5, () => { if (Math.abs(w.o.look) > Math.abs(peak)) peak = w.o.look; if (Math.abs(w.o.twist) > Math.abs(twist)) twist = w.o.twist; if (w.o.focus > 0.5) on += DT; });
    expect(w.o.glances).toBe(1);
    expect(peak * side).toBeGreaterThan(1);
    expect(twist * side).toBeGreaterThan(0.2);
    expect(Math.abs(twist)).toBeLessThan(Math.abs(peak) * 0.6);
    expect(on).toBeGreaterThan(0.5);
    expect(on).toBeLessThan(1.3);
    expect(Math.abs(w.o.look)).toBe(0);
  });

  it('reacts after a beat and eases into the turn, shoulders behind the head', () => {
    const w = world();
    put(w.karts[1], w.me, 0.5, 3);
    w.run(0.05);
    expect(w.o.glances).toBe(0);
    for (let i = 0; i < 60 && w.a.looking === 'none'; i++) w.run(DT);
    w.run(0.05);
    expect(w.o.focus).toBeLessThan(0.3);
    w.run(0.2);
    expect(w.o.focus).toBeGreaterThan(0.95);
    const early = w.o.twist;
    w.run(0.3);
    expect(w.o.twist).toBeGreaterThan(early * 1.1);
  });

  it('follows a passing rival forward with the gaze', () => {
    const w = world();
    put(w.karts[1], w.me, -1.5, 2.5, 3);
    for (let i = 0; i < 90 && w.a.looking === 'none'; i++) w.run(DT);
    w.run(0.25);
    const first = w.o.aim;
    w.run(0.4);
    expect(w.o.aim).toBeLessThan(first - 0.2);
  });

  it('ignores rivals far off, dead ahead, on another level or flashing past', () => {
    for (const [f, l, rel, y] of [[0, 12, 0, 0], [6, 0.3, 0, 0], [0, 3, 0, 8], [-12, 3, 25, 0]]) {
      const w = world();
      put(w.karts[1], w.me, f, l, rel); w.karts[1].pos.y = y;
      w.run(3);
      expect(w.o.glances, `${f} ${l} ${rel} ${y}`).toBe(0);
    }
  });

  it('does not keep looking at the same rival, even when it hovers on the edge', () => {
    const w = world();
    w.run(30, (t) => put(w.karts[1], w.me, AWARE.ahead + Math.sin(t * 3) * 1.5 - 0.5, 3));
    expect(w.o.glances).toBe(1);
    // Leaving for a while and coming back earns another look.
    put(w.karts[1], w.me, 60, 3); w.run(3);
    put(w.karts[1], w.me, 0, 3); w.run(2);
    expect(w.o.glances).toBe(2);
  });

  it('spaces glances out in a pack', () => {
    const w = world(9);
    w.karts.slice(1).forEach((k, i) => put(k, w.me, (i % 4) - 1, (i < 4 ? 1 : -1) * (2.5 + (i % 2) * 2)));
    const starts: number[] = [];
    let seen = 0;
    w.run(40, (t) => { if (w.o.glances > seen) { seen = w.o.glances; starts.push(t); } });
    expect(starts.length).toBeGreaterThan(2);
    expect(starts.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThan(AWARE.cooldown);
  });

  it('gives way to gestures and hits', () => {
    const w = world();
    w.d.trigger('cheer', 3); w.d.step(DT);
    put(w.karts[1], w.me, 0, 3);
    w.run(1);
    expect(w.o.glances).toBe(0);
    w.d.trigger('none');
    w.run(0.5);
    expect(w.o.focus).toBeGreaterThan(0.9);
    w.me.effects.push({ kind: 'spinout', time: 1 });
    w.run(0.6);
    expect(w.o.focus).toBe(0);
  });

  it('checks over a shoulder, braces as a kite closes and releases when it passes', () => {
    const w = world();
    const th = w.items.racers[0].threats;
    th.push(kite(1.8, -2.9));
    const trace: number[] = [];
    let looked = 0, held = 0;
    w.run(0.12);
    expect(w.o.checks).toBe(0);
    w.run(1.7, (t) => {
      if (w.o.focus > 0.5) held += DT;
      // The bearing flickers across dead astern.
      th[0].eta = 1.8 - t; th[0].bearing = t < 0.2 ? -2.9 : Math.floor(t * 20) % 2 ? 3.1 : -3.1;
      looked = Math.min(looked, w.o.look);
      expect(w.o.look).toBeLessThanOrEqual(0.01);
      trace.push(w.o.brace);
    });
    expect(w.o.checks).toBe(1);
    expect(looked).toBeLessThan(-1.4);
    const at = (t: number) => trace[Math.round(t / DT)];
    expect(held).toBeGreaterThan(0.45);
    expect(held).toBeLessThan(0.85);
    expect(at(0.5)).toBeLessThan(0.3);
    // The brace is already well under way when the head comes back round.
    expect(at(1.0)).toBeGreaterThan(0.5);
    expect(at(1.3)).toBeGreaterThan(at(1.0));
    expect(at(1.3)).toBeLessThan(0.97);
    expect(w.o.flinch).toBeGreaterThan(0.9);
    expect(at(1.65)).toBeGreaterThan(0.9);
    expect(w.o.focus).toBeLessThan(0.2);
    th.length = 0;
    w.run(0.3);
    expect(w.o.brace).toBeGreaterThan(0.1);
    w.run(1);
    expect(w.o.brace).toBe(0);
    expect(w.o.flinch).toBe(0);
  });

  it('keeps eyes ahead for a threat dead ahead and skips one that will miss', () => {
    const w = world();
    const e = { id: 3, kind: 'shot', phase: 'fly', pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 20 }, radius: 0.6, landing: null };
    w.items.entities.push(e);
    const th: Threat = { entity: 3, item: 'takraw_ball', kind: 'shot', from: 1, eta: 1, distance: 40, bearing: 0 };
    w.items.racers[0].threats.push(th);
    const fly = (off: number) => (t: number) => { th.eta = 1 - t; e.pos.x = -off; e.pos.z = w.me.pos.z - th.eta * 45; };
    w.run(0.9, fly(3.5));
    expect(w.o.brace).toBe(0);
    w.run(0.9, fly(0));
    expect(w.o.brace).toBeGreaterThan(0.7);
    expect(w.o.checks).toBe(0);
  });

  it('drops the brace on a hit', () => {
    const w = world();
    w.items.racers[0].threats.push(kite(0.2));
    w.run(0.8);
    expect(w.o.brace).toBeGreaterThan(0.9);
    w.d.react('tumble', 1.4);
    w.run(0.8);
    expect(w.o.brace).toBe(0);
  });

  it('animates the player and nearby rivals only, and calms down for reduced motion', () => {
    const karts = [kart(0), kart(1, 0, 3), kart(2, 300), kart(3, 300, 3)];
    const views = karts.map((k) => ({ drive: new Drive(k.id), racer: {} }));
    const aw = new Awareness(views);
    const sim = { karts, status: { phase: 'racing', clock: 10 }, services: {} };
    for (let i = 0; i < 240; i++) aw.update(DT, sim, 0, { x: 0, y: 2, z: 5 }, true);
    expect(views[0].drive.s.aware!.glances).toBe(1);
    expect(views[1].drive.s.aware!.glances).toBe(1);
    expect(views[2].drive.s.aware!.glances).toBe(0);
    expect(views[0].drive.s.aware!.gain).toBeLessThan(1);
  });
});
