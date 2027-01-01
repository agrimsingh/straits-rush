import { describe, expect, it } from 'vitest';
import { greybox } from '../fallback/greybox';
import { createFallbackController } from '../fallback/controller';
import { createRace } from '../registry';
import { driverHook } from './driver';
import minimal from './fixtures/minimal.json';
import { provingSpec } from './fixtures/proving';
import { clearanceMask, compileTrack, createRuntime, defineTrack, exportMinimap, makeSurfaceHit, ProgressTracker, trackOf, type XZ } from './index';

const t = compileTrack(provingSpec);
const d = t.data;
const A = d.paths[0].anchors;
const gh = makeSurfaceHit();

describe('compile', () => {
  it('builds every feature', () => {
    for (const k of ['grid', 'checkpoints', 'respawns', 'ramps', 'gaps', 'pads', 'boostStrips', 'coins', 'itemRows', 'rails', 'wallRides', 'glides', 'water', 'transfers', 'hazards', 'walls', 'sections', 'corners', 'shots'] as const)
      expect(d[k].length, k).toBeGreaterThan(0);
    expect(d.grid).toHaveLength(12);
    expect(d.paths).toHaveLength(3);
    expect(d.lines.filter((l) => l.path === 0).length).toBeGreaterThanOrEqual(4);
    expect(d.issues).toEqual([]);
  });
  it('is deterministic and accepts JSON', () => {
    const a = compileTrack(JSON.parse(JSON.stringify(minimal)));
    const b = compileTrack(JSON.parse(JSON.stringify(minimal)));
    expect(JSON.stringify(a.data)).toBe(JSON.stringify(b.data));
  });
  it('keeps normals up and frames consistent', () => {
    for (const m of d.paths[0].samples) {
      expect(m.normal.y).toBeGreaterThan(0.5);
      expect(-Math.cos(m.heading) * m.left.x + Math.sin(m.heading) * m.left.z).toBeGreaterThan(0.9);
    }
  });
  it('follows terrain for lift', () => {
    const r = compileTrack({ id: 'r', name: 'r', closed: false, main: [{ x: 0, z: 0, lift: 2 }, { x: 0, z: -400, lift: 2 }] }, { groundHeight: () => 10 });
    expect(r.pointAt(0, 200).y).toBeCloseTo(12, 1);
  });
  it('compiles 3 km quickly', () => {
    const pts: XZ[] = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, r = i % 2 ? 430 : 520; return [r * Math.cos(a), r * Math.sin(a)]; });
    const spec = { id: 'perf', name: 'perf', main: pts };
    compileTrack(spec);
    const t0 = performance.now();
    const big = compileTrack(spec);
    const ms = performance.now() - t0;
    expect(big.data.length).toBeGreaterThan(2700);
    expect(ms).toBeLessThan(600);
  });
});

describe('surface', () => {
  it('is continuous along the main line', () => {
    let prev = NaN;
    for (let s = 0; s < d.length; s += 0.5) {
      const near = d.ramps.some((r) => Math.abs(t.deltaS(r.s, s)) < 11) || !t.sampleAt(0, s).solid || !t.sampleAt(0, s + 4).solid || !t.sampleAt(0, s - 4).solid;
      const p = t.pointAt(0, s, 2);
      const g = t.ground(p.x, p.y, p.z, 1, gh);
      if (near) { prev = NaN; continue; }
      expect(g, `hole at ${s}`).not.toBeNull();
      const py = g!.y;
      if (!Number.isNaN(prev)) expect(Math.abs(py - prev), `seam at ${s}`).toBeLessThan(0.25);
      prev = py;
    }
  });
  it('separates over and under', () => {
    const lo = t.pointAt(0, A.under), hi = t.pointAt(0, A.over);
    expect(t.ground(0, lo.y, 0, 1, gh)!.y).toBeCloseTo(lo.y, 0);
    expect(t.ground(0, hi.y, 0, 1, gh)!.y).toBeCloseTo(hi.y, 0);
    expect(Math.abs(t.locate(0, hi.y, 0, { path: 0, s: A.over - 5 }).s - A.over)).toBeLessThan(6);
  });
  it('keeps branch mouths open and maps progress', () => {
    const buf = Array.from({ length: 4 }, () => ({ nx: 0, nz: 0, depth: 0, rideable: false }));
    for (const p of d.paths.slice(1)) {
      let last = -1;
      for (const m of p.samples) {
        expect(m.mainS).toBeGreaterThanOrEqual(last);
        last = m.mainS;
        expect(t.walls(m.pos.x, m.pos.y, m.pos.z, 0.9, buf), `${p.id} blocked at ${m.s}`).toBe(0);
      }
      expect(t.toMain(p.index, t.toPath(p.index, p.samples[20].mainS))).toBeCloseTo(p.samples[20].mainS, 3);
    }
  });
  it('respawns on safe ground', () => {
    for (const r of d.respawns) {
      const g = t.ground(r.x, r.y, r.z, 1, gh);
      expect(g && !g.ramp && !t.info.floor).toBe(true);
      expect(t.find(d.gaps, r.path, r.s, 20, 5)).toBeNull();
    }
  });
  it('gives a safety floor under glides', () => {
    const g = d.glides[0], p = t.pointAt(0, (g.s0 + g.s1) / 2);
    expect(t.ground(p.x, p.y, p.z, 1, gh)).not.toBeNull();
    expect(p.y - gh.y).toBeLessThan(900);
    expect(t.ground(p.x, p.y - 30, p.z, 1, gh)).toBeNull();
  });
});

describe('progress, minimap, clearance', () => {
  it('counts laps in order', () => {
    const tr = new ProgressTracker(t, d.grid[0], 2);
    expect(tr.distance).toBeLessThan(0);
    for (let s = -6; s <= d.length * 2 + 10; s += 5) { const p = t.poseAt(0, s); tr.update(p.x, p.y, p.z, p.heading, 30, 0.16); }
    expect(tr.finished).toBe(true);
  });
  it('detects wrong way', () => {
    const tr = new ProgressTracker(t);
    const p = t.poseAt(0, 10);
    for (let i = 0; i < 20; i++) tr.update(p.x, p.y, p.z, p.heading + Math.PI, 20, 0.1);
    expect(tr.wrongWay).toBe(true);
  });
  it('exports a minimap', () => expect(exportMinimap(d).lines.length).toBeGreaterThan(3));
  it('answers clearance queries', () => {
    const m = clearanceMask(t);
    expect(m.contains(0, 150)).toBe(true);
    expect(m.contains(-150, 200)).toBe(false);
    expect(m.query(0, 150)!.zone).toBe('drive');
    expect(m.intersectsCircle(-160, 150, 5)).toBe(false);
    expect(m.intersectsPolygon([[-20, 140], [20, 140], [20, 160], [-20, 160]])).toBe(true);
    const hall = t.pointAt(0, A.nw1 + 110);
    expect(m.query(hall.x, hall.z)!.zone).toBe('interior');
    expect(m.shouldSuppress({ x: hall.x, z: hall.z }, { layer: 'buildings' })).toBe(false);
    expect(m.shouldSuppress({ x: 0, z: 150 }, { layer: 'buildings' })).toBe(false);
    const optIn = clearanceMask(compileTrack({ ...provingSpec, clearance: { ...provingSpec.clearance, intents: { road: { suppressBuildings: true } } } }, { geometryOnly: true }));
    expect(optIn.shouldSuppress({ x: 0, z: 150 }, { layer: 'buildings' })).toBe(true);
    expect(optIn.shouldSuppress({ x: 0, z: 150 }, { layer: 'buildings', id: 'w123' })).toBe(false);
    expect(m.tiles().length).toBeGreaterThan(2);
    expect(m.zones(['drive']).length).toBeGreaterThan(5);
  });
});

describe('core integration', () => {
  const def = defineTrack(provingSpec);
  it('populates the core def', () => {
    expect(def.main.points.length).toBeGreaterThan(50);
    expect(def.shortcuts).toHaveLength(2);
    expect(def.spawn).toHaveLength(12);
    expect(def.pickups!.length).toBeGreaterThan(10);
    for (const k of ['boostPads', 'ramps', 'rails', 'wallRides', 'glideZones', 'water', 'masks', 'hazards'] as const) expect(def[k]!.length, k).toBeGreaterThan(0);
  });
  it('delegates foreign defs and honours in-race colliders', () => {
    expect(createRuntime({ ...greybox }).length).toBeGreaterThan(100);
    const rt = createRuntime(def, [{ id: 'x', inRaces: true, groundAt: () => ({ y: -100, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', offroad: 0, route: 'main' }) }]);
    expect(rt.groundAt({ x: 5000, y: 0, z: 5000 })!.y).toBe(-100);
  });
  const run = (take: string[]) => {
    const sim = createRace({ track: def, controller: createFallbackController(), config: { kartCount: 1, laps: 1, items: false, skipCountdown: true, recordEvents: true }, extraHooks: [driverHook(() => ({ take: (id) => take.includes(id) }))] });
    for (let i = 0; i < 150 && !sim.karts[0].progress.finished; i++) sim.stepSeconds(1);
    return sim;
  };
  it('drives a full lap without respawns', () => {
    const sim = run([]);
    expect(trackOf(sim.track)).toBeDefined();
    expect(sim.karts[0].progress.finished).toBe(true);
    const types = sim.eventLog.map((e) => e.type as string);
    expect(types).not.toContain('respawn');
    expect(types).toContain('track:transferEnd');
    expect(types).toContain('track:boostStrip');
    expect(types).toContain('boost');
  });
  it('drives both branches', () => {
    const sim = run(['cut', 'ledge']);
    const took = sim.eventLog.filter((e) => e.type === 'shortcut').map((e) => (e as { shortcut: string }).shortcut);
    expect(took).toContain('cut');
    expect(took).toContain('ledge');
    expect(sim.karts[0].progress.finished).toBe(true);
  });
  it('flies glides for controllers without glide support and rides rail-only spans', () => {
    const sp = defineTrack({
      id: 'air', name: 'air', closed: false, inCity: false,
      main: [{ x: 0, z: 0, y: 40 }, { id: 'a', x: 0, z: -150, y: 40 }, { id: 'b', x: 0, z: -230, y: 38 }, { id: 'c', x: 0, z: -350, y: 38 }, { id: 'd', x: 0, z: -650, y: 10 }, [0, 10, -850]],
      ranges: [{ from: 'a', to: 'b', kind: 'rail' }, { from: 'c', to: 'd', kind: 'glide' }],
    });
    const sim = createRace({ track: sp, controller: createFallbackController(), config: { kartCount: 1, skipCountdown: true, recordEvents: true, options: { nativeGlide: false } }, extraHooks: [driverHook(() => ({}))] });
    for (let i = 0; i < 60 && !sim.karts[0].progress.finished; i++) sim.stepSeconds(1);
    expect(sim.karts[0].progress.finished).toBe(true);
    expect(sim.eventLog.some((e) => e.type === 'respawn')).toBe(false);
  });
  it('gives every mask targets and a ceiling', () => {
    const m = def.masks!;
    for (const k of m) { expect(k.appliesTo!.length).toBeGreaterThan(0); expect(k.maxY).toBeDefined(); }
    expect(m.some((k) => k.appliesTo!.includes('traffic-water'))).toBe(true);
    expect(d.spectators.length).toBeGreaterThan(0);
  });
  it('finishes a sprint', () => {
    const sp = defineTrack({ id: 'sp', name: 'sp', closed: false, inCity: false, main: [[0, 0], [0, -300], [200, -500]] });
    const sim = createRace({ track: sp, controller: createFallbackController(), config: { kartCount: 1, skipCountdown: true }, extraHooks: [driverHook(() => ({}))] });
    for (let i = 0; i < 40 && !sim.karts[0].progress.finished; i++) sim.stepSeconds(1);
    expect(sim.karts[0].progress.finished).toBe(true);
  });
});
