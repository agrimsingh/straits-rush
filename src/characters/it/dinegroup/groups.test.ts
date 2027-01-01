import { describe, expect, it } from 'vitest';
import { ACTS, type Body, type Menu, type Prop, type V3 } from '../dinefit/data';
import { ACTS as PED } from '../pedfit/acts';
import { floorOf, walkAt } from './bustle';
import { cast, Casting, drive, leftover, LOOP, newDrive, newSeat, stage, TUNES, type Group } from './groups';
import { MOVES } from './moves';
import { hasProp } from './props';
import { terraceVenues, venueAt } from './venues';

const bodies: Body[] = [...ACTS, ...ACTS].map((act, i) => ({ id: 'b' + i, sex: 'm', senior: i > 14, act, h: 1.3, neck: [0, 1, 0], hip: [0, 0.5, 0], el: [[0, 0, 0], [0, 0, 0]], reach: 0.5, v: [0, 3], lods: [[0, 3]],
  ...(['bite', 'scoop', 'sip', 'reach', 'bowl'].includes(act) ? { len: [0.26, 0.25, 0.17] as V3, mouth: [0, 1.1, 0.15] as V3 } : {}) }));
const props: Prop[] = (['hawker', 'satay', 'dine', 'share', 'side', 'feast', 'drink', 'extra'] as Menu[]).flatMap((kind) => [0, 1].map(() => ({ kind, h: 0.06, v: [0, 3] as [number, number], lods: [[0, 3]] as [number, number][] })));

describe('table groups', () => {
  it('stages every known table and never drops a diner', () => {
    const seats = [0, 1, 2, 3].flatMap((i) => { const a = (i * Math.PI) / 2; return [100 + Math.sin(a) * 0.8, 0, 100 + Math.cos(a) * 0.8, a, 0.46, 0.22, 0.77, 0, 0.4, 100, 100, 0.42]; });
    const terrace = terraceVenues([{ id: 't', x: 100, z: 100, r: 5, seats }]);
    expect(terrace[0]!.tables[0]!.x).toBeCloseTo(100);
    const o = newDrive(), F = newSeat();
    let held = 0;
    for (const v of [venueAt(-921, 290)!, venueAt(-288, 266)!, venueAt(-1080, 125)!, venueAt(100, 100, terrace)!]) {
      const C = new Casting(bodies, new Map(), props);
      v.tables.forEach((t, i) => {
        const found = t.seats.map((s, k) => (s.own ? { x: s.x, z: s.z, h: s.h, uid: i * 8 + k, seed: i * 31 + k, k, senior: false, mx: s.mx, mz: s.mz, top: s.top, at: s.at } : null));
        const diners = cast(t, found, TUNES.c!);
        expect(diners.filter((d) => !d.extra).length).toBe(found.filter(Boolean).length);
        const g: Group = { key: i * 7919 + 1, x: t.x, y: 0, z: t.z, r: t.r, top: t.top, seat: t.seat, zone: 0, flags: 0, style: 0, scene: '', phase: 0, lively: 0, toast: false, diners, stands: [], items: [] };
        if (!diners.length || i % 9 === 0) { leftover(g, t, TUNES.c!, C, v.menu); for (const it of g.items) expect(props[it.f!]).toBeDefined(); g.items.length = 0; }
        if (!diners.length) return;
        stage(g, TUNES.c!, { venue: v.id, menu: v.menu, round: t.round, outdoor: v.outdoor, busy: t.busy, room: t.room, long: t.long, ax: t.ax }, C, v.clear);
        for (const s of g.stands) expect(MOVES[s.move]).toBeDefined();
        for (const it of g.items) if (it.f === undefined) expect(hasProp(it.k), it.k).toBe(true); else expect(props[it.f]).toBeDefined();
        for (const d of g.diners) for (let u = 0; u < 1; u += 0.07) {
          Object.assign(F, { x: d.x, z: d.z, face: d.h + Math.PI });
          drive(g, d, u * LOOP, 1, o, F);
          for (const x of Object.values(o)) expect(Number.isFinite(x)).toBe(true);
          if (o.hold > 0.5) held++;
        }
      });
    }
    expect(held).toBeGreaterThan(0);
  });

  it('keeps foot traffic off the tables', () => {
    for (const v of [venueAt(-921, 290)!, venueAt(-288, 266)!]) {
      const F = floorOf(v.id)!, at = { x: 0, z: 0, h: 0, travel: 0 };
      expect(F.knots.length).toBeGreaterThan(20);
      expect(F.lanes.length).toBeGreaterThan(3);
      const clear = (x: number, z: number) => v.tables.every((t) => Math.hypot(t.x - x, t.z - z) > t.r);
      for (const k of F.knots) for (const g of k.guests) {
        expect(clear(g.x, g.z)).toBe(true);
        if (g.move) expect(MOVES[g.move]).toBeDefined();
        if (g.act) expect(PED[g.act]).toBeDefined();
      }
      for (const w of F.walkers.filter((_, i) => i % 5 === 0)) for (let t = 0; t < 60; t += 3.1) {
        const f = walkAt(w, t, 0, at);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(clear(at.x, at.z)).toBe(true);
      }
    }
  });
});
