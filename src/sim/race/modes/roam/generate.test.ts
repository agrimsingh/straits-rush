import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../../fallback/controller';
import { createFallbackTrack } from '../../../fallback/track';
import { createRace } from '../../../registry';
import type { TrackDef } from '../../../trackTypes';
import { world } from '../../../world';
import { memoryStore } from '../storage';
import { claimer } from '../tools/drive';
import { clearZones } from './clearance';
import { contentOutside } from './content';
import { districtSigs, duelFrom, generateCity, welcomeErrand, type DistrictFile } from './generate';
import { gridRoads } from './gridnet';
import { inArea, Network } from './network';
import { validErrand, type FreeRoam } from './runtime';
import { planClaim } from './targets';
import type { ErrandDef, RoamContent, Spot } from './types';

const roads = gridRoads();
const entries = [{ trackId: 'one', name: 'One', x: -400, z: -300 }, { trackId: 'two', name: 'Two', x: 500, z: 400 }];
const made = generateCity(new Network(roads), { entries });

describe('city generator', () => {
  it('fills every district with valid content', () => {
    const c = made.content;
    expect(Object.keys(c.districts).sort()).toEqual(['east-side', 'west-side']);
    expect(c.districts['west-side']).toBe('West Side');
    expect(c.errands.every(validErrand)).toBe(true);
    for (const d of Object.keys(c.districts)) {
      expect(c.errands.filter((e) => e.district === d).length).toBeGreaterThanOrEqual(2);
      expect(c.collectibles.filter((e) => e.district === d).length).toBe(5);
    }
    expect(new Set(c.errands.map((e) => e.objective.type)).size).toBeGreaterThanOrEqual(5);
    expect(c.entries.map((e) => e.trackId)).toEqual(['one', 'two']);
    expect(c.rivals!.length).toBeGreaterThan(0);
    expect(contentOutside(c)).toEqual([]);
    for (const e of c.errands) expect(clearZones(e).length).toBeGreaterThan(0);
  });

  it('is deterministic and routes around obstacles', () => {
    expect(generateCity(new Network(roads), { entries }).content).toEqual(made.content);
    const wall = (x: number) => Math.abs(x) < 60;
    const c = generateCity(new Network(roads, wall), { entries }).content;
    for (const e of c.errands) for (const p of [e.start, ...(e.route ?? [])]) expect(wall(p.x)).toBe(false);
  });

  it('keeps unchanged districts and follows a growing world', () => {
    const keep: DistrictFile[] = [{ id: 'west-side', name: 'West Side', network: made.sigs['west-side'], errands: made.content.errands.filter((e) => e.district === 'west-side').slice(0, 1), entries: [], collectibles: [] }];
    const c = generateCity(new Network(roads), { entries, keep }).content;
    expect(c.errands.filter((e) => e.district === 'west-side')).toEqual(keep[0].errands);
    expect(c.errands.some((e) => e.district === 'east-side')).toBe(true);

    const far = gridRoads(8, 8, 150, ['far-north'], -600, -3200), was = world.bounds;
    expect(new Network(far).live.length).toBe(0);
    try {
      world.extendBounds({ minX: -2200, minZ: -3600, maxX: 2000, maxZ: 2200 });
      expect(inArea({ x: 0, z: -3000 })).toBe(true);
      expect(Object.keys(districtSigs(new Network(far)))).toEqual(['far-north']);
      expect(generateCity(new Network(far)).content.errands.length).toBeGreaterThan(0);
    } finally { world.bounds = was; }
  });
});

const arena: TrackDef = { id: 'gen_arena', name: 'Arena', layout: 'open', laps: 1, stub: true, killY: -100, main: { id: 'main', points: [{ x: 0, y: 0, z: 1000, width: 4000 }, { x: 0, y: 0, z: -3000, width: 4000 }] }, spawn: [{ pos: { x: 0, y: 0, z: 0 }, heading: 0 }] };
const at = (x: number, z: number): Spot => ({ x, y: 0, z });
function open(content: RoamContent, errand?: string) {
  const sim = createRace({ track: createFallbackTrack(arena), controller: createFallbackController(), config: { mode: 'freeroam', skipCountdown: true, recordEvents: true, options: { roam: content, roamStore: memoryStore(), errandCountdown: 0, errand } } });
  return { sim, r: sim.services.freeroam as FreeRoam };
}

describe('rivals and rewards', () => {
  it('adds an errand near the spawn and starts duels where rivals are met', () => {
    const N = new Network(roads), c = made.content;
    const far = { ...c, errands: c.errands.filter((e) => e.start.x < -300) };
    const w = welcomeErrand(N, { x: 600, y: 0, z: 0, heading: 0 }, far)!;
    expect(Math.hypot(w.start.x - 600, w.start.z)).toBeLessThan(350);
    expect(welcomeErrand(N, w.start, { errands: [w] })).toBeNull();
    const v = c.rivals![0], p = v.patrol[Math.floor(v.patrol.length / 3)];
    const d = duelFrom(N, v.duel, p)!;
    expect(d.id).toBe(v.duel.id);
    expect(Math.hypot(d.start.x - p.x, d.start.z - p.z)).toBeLessThan(40);
    expect(v.rematch!.difficulty).toBeGreaterThan(v.duel.difficulty!);
    expect(new Set(c.collectibles.map((k) => k.name)).size).toBe(c.collectibles.length);
  });

  it('marks a stunt line with guide gates', () => {
    const e: ErrandDef = { id: 's', name: 'S', district: 'd', start: at(0, 0), time: 30, objective: { type: 'stunts', target: 500, line: [at(0, 0), at(0, -400)] } };
    const { sim, r } = open({ errands: [e] }, 's');
    const gates = () => sim.entities.filter((q) => q.type === 'errandGate' && q.alive);
    const n = gates().length;
    expect(n).toBeGreaterThan(2);
    sim.teleport(0, { pos: { ...gates()[0].pos }, heading: 0 }); sim.stepSeconds(0.1);
    expect(gates().length).toBe(n - 1);
    expect(gates()[0].data.next).toBe(true);
    expect(r.active!.progress).toBe(0);
  });

  it('shows a claim rival that drives between zones', () => {
    const zones = [at(0, -60), at(60, -120), at(-60, -160), at(0, -220), at(80, -260), at(-80, -300)];
    const plan = planClaim(at(0, 0), zones, { from: at(0, -330) }, 1);
    const e: ErrandDef = { id: 'c', name: 'C', district: 'd', start: at(0, 0), ...plan };
    const { sim, r } = open({ errands: [e] }, 'c');
    const rival = sim.entities.find((q) => q.type === 'errandTarget')!;
    expect(rival.data.rival).toBe(true);
    sim.stepSeconds(2);
    expect(rival.pos.z).toBeGreaterThan(-330);
    for (let i = 0; i < 100 && !r.active!.rival!.fill; i++) sim.stepSeconds(0.1);
    expect(r.objective()!.detail).toContain('Rival claiming');
    sim.stepSeconds(15);
    expect(r.active!.rival!.claimed).toBeGreaterThan(0);
    expect(sim.eventLog.some((q) => q.type === 'errand:lost')).toBe(true);
    r.retry();
    expect(claimer(sim, 28, 0).done).toBe(true);
  });

  it('offers a duel beside a roaming rival', () => {
    const duel: ErrandDef = { id: 'duel', name: 'Duel', district: 'd', start: at(0, 0), time: 20, objective: { type: 'reach', goal: at(0, -100) } };
    const { sim, r } = open({ rivals: [{ id: 'v', name: 'V', district: 'd', patrol: [at(5, 0), at(5, -30), at(10, -30), at(10, 0)], duel }] });
    for (let i = 0; i < 100 && !r.offer; i++) sim.stepSeconds(0.2);
    expect(r.offer).toBe('duel');
    expect(r.start()).toBe(true);
    sim.stepSeconds(0.1);
    expect(sim.entities.some((q) => q.data.roaming)).toBe(false);
    sim.teleport(0, { pos: { x: 0, y: 0, z: -100 }, heading: 0 }); sim.stepSeconds(0.1);
    expect(r.last!.status).toBe('passed');
    expect(r.status('duel')!.grade).toBe('gold');
    expect(r.duelOf({ ...r.rivals[0], rematch: { ...duel, id: 'again' } }).id).toBe('again');
  });

  it('unlocks cosmetic rewards', () => {
    const e: ErrandDef = { id: 'a', name: 'A', district: 'd', start: at(0, 0), time: 20, objective: { type: 'reach', goal: at(0, -100) } };
    const { sim, r } = open({ errands: [e] }, 'a');
    expect(r.rewards().some((w) => w.unlocked)).toBe(false);
    expect(r.equip(r.rewards()[0].id)).toBe(false);
    sim.teleport(0, { pos: { x: 0, y: 0, z: -100 }, heading: 0 }); sim.stepSeconds(0.1);
    const got = r.rewards().filter((w) => w.unlocked);
    expect(got.map((w) => w.kind)).toEqual(['paint', 'trim']);
    expect(sim.eventLog.filter((q) => q.type === 'roam:unlock').length).toBe(2);
    for (const w of got) expect(r.equip(w.id)).toBe(true);
    expect(r.loadout().livery).toEqual({ ...got[0].livery, ...got[1].livery });
  });
});
