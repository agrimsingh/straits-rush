import { describe, expect, it } from 'vitest';
import { courseShape, roamShape, type EdgeSite } from '../../sim/race/edge/shape';
import type { EdgeShape } from '../../sim/race/edge/types';
import { createRace } from '../../sim/registry';
import { compileTrack, defineTrack, trackOf } from '../../sim/track';
import minimal from '../../sim/track/fixtures/minimal.json';
import { provingSpec } from '../../sim/track/fixtures/proving';
import type { Track } from '../../sim/track/track';
import { buildTrackside } from '../trackside/build';
import { raceShots, roamShots } from './cameras';
import { Footprints } from './footprint';
import { CourseGuard, Volumes } from './guard';
import { FOOT, LEN, layoutEdge } from './layout';
import { MODELS } from './models';
import { flatSite, type Floor, type Site, type Way } from './site';
import { edgeSource } from './source';
import { EdgeView, modelKit } from './view';

const B = { minX: -200, minZ: -200, maxX: 200, maxZ: 200 };
const road = { id: 0, width: 14, pts: [0, 4, -400, 0, 4, 400], kind: 'primary', grade: 'ground' };
const es: EdgeSite = { ground: () => 4, water: (x) => x > 120, waterY: () => 1, roads: () => [road] };
const site: Site = { ...flatSite(4), water: (x) => (x > 120 ? 1 : null), surface: (x) => (x > 120 ? 'water' : Math.abs(x) < 7 ? 'road' : x < -100 ? 'grass' : 'paved') };

const bare = (s: EdgeShape): EdgeShape => ({ ...s, spans: s.spans.map((p) => ({ ...p, dressed: false })) });
/** A site whose ground follows the course. */
const follow = (): Site => ({ ...flatSite(0), ground: (_x, _z, y) => y });

describe('edge visuals', () => {
  it('lines the whole free-roam boundary', () => {
    const L = layoutEdge(roamShape(B, es), site);
    const kinds = new Set(L.spots.map((s) => s.kind));
    for (const k of ['closure', 'water']) expect(kinds.has(k as never), k).toBe(true);
    expect(kinds.has('hoarding') || kinds.has('fence')).toBe(true);
    expect(L.items.some((i) => i.model === 'closed')).toBe(true);
    // Units cover nearly the full perimeter and sit on the line.
    let len = 0;
    for (const i of L.items) {
      expect(MODELS[i.model], i.model).toBeDefined();
      const u = LEN[i.model] ?? (i.model === 'boomB' ? LEN.boom : i.model.startsWith('mural') || i.model.startsWith('hoard') && i.model !== 'hoardLamp' ? LEN.hoard : 0);
      if (!u) continue;
      len += u * i.sx;
      expect(Math.min(Math.abs(Math.abs(i.x) - 200), Math.abs(Math.abs(i.z) - 200))).toBeLessThan(2.5);
      if (!i.model.startsWith('boom')) expect((i.fx * -i.x + i.fz * -i.z)).toBeGreaterThan(0);
    }
    expect(len).toBeGreaterThan(1500);
    expect(roamShots(L).length).toBeGreaterThan(3);
  });

  it('keeps signs apart and lights each closure from a fitting', () => {
    const L = layoutEdge(roamShape(B, es), site);
    const signs = L.items.filter((i) => /^(closed|diversion|chev|arrow|divert|slow)/.test(i.model));
    expect(signs.length).toBeGreaterThan(4);
    for (const a of signs) for (const b of signs) if (a !== b && Math.abs(a.z - b.z) < 10) expect(Math.abs(a.x - b.x), `${a.model} ${b.model}`).toBeGreaterThan(FOOT[a.model][0] + FOOT[b.model][0]);
    const work = L.lamps.filter((l) => l.kind === 'work');
    expect(work.length).toBe(2);
    for (const l of work) expect(L.items.some((i) => i.model === 'workLamp' && Math.hypot(i.x - l.x, i.z - l.z) < 0.5)).toBe(true);
    expect(L.items.some((i) => i.model === 'gate')).toBe(true);
  });

  it('breaks units at steps and leaves tunnel mouths open', () => {
    const h = (x: number) => (x > -60.7 ? 5 : 4);
    const hole = (x: number) => x > 60 && x < 68;
    const s: Site = { ...flatSite(4), surface: () => 'paved', floor: (x) => (hole(x) ? null : { y: h(x), raised: false, room: Infinity }) };
    const shape: EdgeShape = { ...roamShape(B, es), spans: [{ id: 'n', points: [{ x: -150, y: 4, z: -200 }, { x: 150, y: 4, z: -200 }], inward: [{ x: 0, z: 1 }, { x: 0, z: 1 }], kind: 'ground', crossing: false, dressed: false }] };
    let len = 0;
    for (const i of layoutEdge(shape, s).items) {
      const u = LEN[i.model] ?? (i.model === 'hoardLamp' ? 0 : LEN.hoard);
      if (!u) continue;
      len += u * i.sx;
      for (const f of [-0.4, 0, 0.4]) { const x = i.x + f * u * i.sx; expect(hole(x)).toBe(false); expect(Math.abs(i.y - h(x))).toBeLessThan(0.2); }
    }
    expect(len).toBeGreaterThan(288);
  });

  it('follows a change of bounds and is deterministic', () => {
    const a = layoutEdge(roamShape(B, es), site), b = layoutEdge(roamShape({ ...B, minX: -300 }, es), site);
    expect(Math.min(...b.items.map((i) => i.x))).toBeLessThan(-299);
    expect(layoutEdge(roamShape(B, es), site)).toEqual(a);
  });

  it('grounds every prop and keeps each stacked deck to its own closure', () => {
    // A road at grade under two decks, the upper one offset and narrower, all sloping gently.
    const land = (_x: number, z: number) => 4 + (z + 200) * 0.01;
    const decks = [{ x: 2, half: 5, up: 8 }, { x: 4, half: 3.2, up: 15 }, { x: 60, half: 3.5, up: 7 }];
    const top = (d: (typeof decks)[0], z: number) => land(0, z) + d.up + (z + 200) * 0.04;
    const levels = (x: number, z: number) => [...decks.filter((d) => Math.abs(x - d.x) <= d.half).map((d) => top(d, z)), land(x, z)].sort((a, b) => b - a);
    const floor = (x: number, z: number, hint: number): Floor => {
      const L = levels(x, z), i = L.reduce((b, y, k) => (Math.abs(y - hint) < Math.abs(L[b] - hint) ? k : b), 0);
      return { y: L[i], raised: i < L.length - 1, room: i > 0 ? L[i - 1] - 1.2 - L[i] : Infinity };
    };
    const roads = [{ id: 0, width: 12, pts: [0, land(0, -400), -400, 0, land(0, 400), 400], kind: 'primary', grade: 'ground' },
      ...decks.map((d, i) => ({ id: i + 1, width: d.half * 2 + 3, pts: [d.x, top(d, -400), -400, d.x, top(d, 400), 400], kind: 'motorway', grade: 'elevated' }))];
    const stacked: Site = { ...flatSite(4), floor, ground: (x, z, h) => floor(x, z, h).y, surface: (x) => (Math.abs(x) < 6 ? 'road' : 'paved'), roads: () => roads };
    const shape = roamShape(B, { ground: land, water: () => false, waterY: () => 0, roads: () => roads });
    const L = layoutEdge(shape, stacked);

    const north = L.spots.filter((s) => s.kind === 'closure' && s.z < 0);
    expect(north.filter((s) => !s.deck).length).toBe(1);
    for (const d of decks) {
      const mine = north.filter((s) => s.deck && Math.abs(s.y - top(d, -200)) < 0.1 && Math.abs(s.x - d.x) < d.half);
      expect(mine.length, `deck at ${d.x}`).toBe(1);
      expect(mine[0].x - mine[0].width / 2).toBeGreaterThan(d.x - d.half);
      expect(mine[0].x + mine[0].width / 2).toBeLessThan(d.x + d.half);
      expect(L.items.some((i) => i.model === 'closed' && Math.abs(i.x - d.x) < d.half && Math.abs(i.y - top(d, i.z)) < 0.3 && i.z < 0)).toBe(true);
    }
    let onDeck = 0;
    for (const i of L.items) {
      if (i.model === 'beacon') {
        expect(L.items.some((u) => u.x === i.x && u.z === i.z && Math.abs(i.y - u.y - 1) < 0.15)).toBe(true);
        continue;
      }
      const f = floor(i.x, i.z, i.y);
      expect(Math.abs(i.y - f.y), i.model).toBeLessThan(0.3);
      if (!f.raised) continue;
      onDeck++;
      const [hw, back, fore] = FOOT[i.model] ?? [(LEN[i.model] * i.sx) / 2, 0.3, 0.3];
      for (const a of [-hw, hw]) for (const b of [-back, fore]) {
        const x = i.x + i.fz * a + i.fx * b, z = i.z - i.fx * a + i.fz * b;
        expect(Math.abs(floor(x, z, i.y).y - i.y), `${i.model} corner`).toBeLessThan(0.4);
      }
    }
    expect(onDeck).toBeGreaterThan(20);

    // A crossing reported in mid-air gets nothing.
    const ghost: EdgeShape = { ...shape, spans: [{ id: 'g', points: [{ x: -100, y: 20, z: -200 }, { x: -90, y: 20, z: -200 }], inward: [{ x: 0, z: 1 }, { x: 0, z: 1 }], kind: 'road', crossing: true, dressed: false, width: 10 }] };
    expect(layoutEdge(ghost, stacked).items.length).toBe(0);
  });

  it('splits decks the producer merged into one crossing', () => {
    const decks = [{ x: 0, y: 12 }, { x: 9, y: 14.5 }];
    const at = (x: number) => decks.find((d) => Math.abs(x - d.x) <= 3.5);
    const floor = (x: number, _z: number, h: number): Floor => { const d = at(x); return d && Math.abs(h - d.y) < Math.abs(h - 4) ? { y: d.y, raised: true, room: Infinity } : { y: 4, raised: false, room: d ? d.y - 5.2 : Infinity }; };
    const roads = decks.map((d, id) => ({ id, width: 7, pts: [d.x, d.y, -400, d.x, d.y, 400], kind: 'primary', grade: 'elevated' }));
    const shape = roamShape(B, { ground: () => 4, water: () => false, waterY: () => 0, roads: () => roads });
    expect(shape.spans.filter((s) => s.crossing).length).toBe(2);
    const L = layoutEdge(shape, { ...flatSite(4), floor, ground: (x, z, h) => floor(x, z, h).y, roads: () => roads });
    expect(L.spots.filter((s) => s.deck && s.z < 0).map((s) => s.y).sort()).toEqual([12, 14.5]);
  });

  it('leaves no holes in the guard on the outside of bends', () => {
    const v = new Volumes(false), A = { x: 0, y: 0, z: 0 }, J = { x: 20, y: 0, z: 0 }, C = { x: 30, y: 0, z: 10 };
    v.add(A, J, 8, 6, -1, 4, false, true); v.add(J, C, 8, 6, -1, 4, true, false);
    // Left of travel along +x is -z, the outside of this right-hand bend.
    for (let k = 0; k <= 20; k++) {
      const a = (k / 20) * (Math.PI / 4);
      expect(v.hits(J.x + Math.sin(a) * 7.9, -Math.cos(a) * 7.9, 0, 2)).toBe(true);
      expect(v.hits(J.x + Math.sin(a) * 8.2, -Math.cos(a) * 8.2, 0, 2)).toBe(false);
    }
    expect(v.hits(-1, 0, 0, 2)).toBe(false);
  });

  it('fades vehicles only near a closure on its own level', () => {
    const fp = new Footprints([{ kind: 'closure', x: 0, y: 4, z: 0, fx: 0, fz: 1, width: 12 }]);
    expect(fp.vehicle(0, 4, 0, 4.5)).toBe(0);
    expect(fp.vehicle(3, 4, 6, 4.5)).toBe(0);
    const mid = fp.vehicle(0, 4, 12, 4.5);
    expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(1);
    expect(fp.vehicle(0, 4, 30, 4.5)).toBe(1);
    expect(fp.vehicle(0, 12, 0, 4.5)).toBe(1);
    expect(fp.vehicle(40, 4, 0, 4.5)).toBe(1);
    expect(fp.has(0, 4, -1)).toBe(true);
    expect(fp.has(0, 4, -20)).toBe(false);
  });

  it('keeps race closures clear of kit boards and street furniture', () => {
    const t = compileTrack(provingSpec), ways: Way[] = [];
    for (let k = -2000; k <= 2000; k += 60) for (const y of [0, 4, 8, 12]) ways.push({ pts: [k, y, -2000, k, y, 2000], width: 12, kind: 'minor', grade: 'ground' });
    const shape = bare(courseShape(t, false, null)), base = { ...follow(), roads: () => ways };
    const spots = layoutEdge(shape, base, { track: t }).spots.filter((s) => s.kind === 'closure');
    expect(spots.length).toBeGreaterThan(1);
    const posts = spots.filter((_, i) => i % 2 === 0).map((s) => ({ x: s.x - s.fx * 1.3, y: s.y, z: s.z - s.fz * 1.3, r: 1 }));
    const lamps = spots.filter((_, i) => i % 2 === 1).map((s) => ({ x: s.x + s.fz * 2, z: s.z - s.fx * 2 }));
    const L = layoutEdge(shape, { ...base, cluttered: (x, _y, z, r) => lamps.some((l) => Math.hypot(l.x - x, l.z - z) < r + 0.3) }, { track: t, cover: { barriers: [], closures: [], taken: [], posts } });
    for (const i of L.items) {
      for (const p of posts) if (Math.abs(p.y - i.y) < 2) expect(Math.hypot(p.x - i.x, p.z - i.z)).toBeGreaterThan(1);
      for (const l of lamps) expect(Math.hypot(l.x - i.x, l.z - i.z)).toBeGreaterThan(0.3);
    }
    // A chevron board in front of a street keeps the closure away altogether.
    const boards = spots.map((s) => ({ x: s.x, y: s.y, z: s.z, r: 0.6, sign: true }));
    const N = layoutEdge(shape, base, { track: t, cover: { barriers: [], closures: [], taken: [], posts: boards } });
    for (const s of N.spots) if (s.kind === 'closure') for (const b of boards) if (Math.abs(b.y - s.y) < 3) expect(Math.hypot(b.x - s.x, b.z - s.z)).toBeGreaterThan(4);
  });

  it('fills undressed walls and leaves dressed ones alone', () => {
    const t = trackOf(defineTrack(minimal))!, s = courseShape(t, false, null);
    const dressed = { ...s, spans: s.spans.map((p) => ({ ...p, dressed: true })) };
    expect(layoutEdge(dressed, follow(), { track: t }).items.length).toBe(0);
    const L = layoutEdge(bare(s), follow(), { track: t });
    expect(L.items.length).toBeGreaterThan(100);
    for (const i of L.items) expect(t.locate(i.x, i.y, i.z).outside).toBeGreaterThan(0);
  });

  it('does not double barriers the trackside kit drew', () => {
    const t = trackOf(defineTrack(minimal))!, kit = buildTrackside(t, { quality: 'low' });
    expect(kit.edgeCover!.barriers.length).toBeGreaterThan(0);
    const L = layoutEdge(bare(courseShape(t, false, null)), follow(), { track: t, cover: kit.edgeCover });
    const all = layoutEdge(bare(courseShape(t, false, null)), follow(), { track: t });
    expect(L.items.length).toBeLessThan(all.items.length * 0.05);
    kit.dispose();
  });

  it('keeps props out of glide corridors, racing lines and shortcuts', () => {
    const t = compileTrack(provingSpec), g = new CourseGuard(t);
    for (const gl of t.data.glides) { const p = t.pointAt(gl.path, (gl.s0 + gl.s1) / 2); expect(g.clear(p.x, gl.flightY + gl.flightSlope * (gl.s1 - gl.s0) / 2 - 2, p.z)).toBe(false); }
    for (const l of t.data.lines) for (let i = 0; i < l.points.length; i += 50) { const p = l.points[i]; expect(g.clear(p.x, p.y, p.z)).toBe(false); }
    // Cross every stretch with a grid of streets.
    const ways: Way[] = [];
    for (let k = -2000; k <= 2000; k += 60) for (const y of [0, 4, 8, 12]) ways.push({ pts: [k, y, -2000, k, y, 2000], width: 10, kind: 'minor', grade: 'ground' });
    const L = layoutEdge(bare(courseShape(t, false, null)), { ...follow(), roads: () => ways }, { track: t });
    expect(L.items.length).toBeGreaterThan(0);
    for (const i of L.items) {
      expect(g.air.hits(i.x, i.z, i.y, i.y + 3)).toBe(false);
      expect(g.lines.hits(i.x, i.z, i.y, i.y + 3)).toBe(false);
    }
    for (const s of raceShots(L, t, 12)) expect(s.cam.every(Number.isFinite)).toBe(true);
  });

  it('reads the edge service and falls back without it', () => {
    const def = defineTrack(minimal);
    const sim = createRace({ track: def, config: { karts: 1 } as never });
    const src = edgeSource(sim);
    expect(src.live).toBe(true);
    expect(src.read()).toBe(sim.services.edge.shape);
    const own = edgeSource({ services: {}, track: sim.track, config: sim.config });
    expect(own.read().spans.length).toBe(src.read().spans.length);
  });

  it('stays within prop budgets and culls by distance', () => {
    const K = modelKit();
    for (const [k, v] of Object.entries(LEN)) expect(MODELS[k].len).toBe(v);
    for (const [name, l] of K.lods) {
      expect(l[0].tris, name).toBeLessThanOrEqual(2500);
      expect(l[1].tris, name).toBeLessThanOrEqual(600);
      if (l[2]) expect(l[2].tris, name).toBeLessThanOrEqual(100);
    }
    for (const g of K.geos) expect((g.attributes.position.array as Float32Array).every(Number.isFinite)).toBe(true);
    const v = new EdgeView(layoutEdge(roamShape(B, es), site), { shadows: true });
    v.update({ x: 0, y: 6, z: -190 }, 1);
    expect(v.stats.byLod[0]).toBeGreaterThan(0);
    expect(v.stats.draws).toBeLessThanOrEqual(3);
    v.update({ x: 5000, y: 6, z: 0 }, 2);
    expect(v.stats.drawn).toBe(0);
    v.dispose();
  });
});
