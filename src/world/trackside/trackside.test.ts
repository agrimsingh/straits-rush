import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldContext } from '../../core/world-types';
import { compileTrack, defineTrack, trackOf } from '../../sim/track';
import { provingSpec } from '../../sim/track/fixtures/proving';
import minimal from '../../sim/track/fixtures/minimal.json';
import { buildTrackside, crowdHandover, engineOptions, parseStyle, themeFor, type ThemeId } from './index';

const track = compileTrack(provingSpec);

describe('trackside', () => {
  it('builds every feature of the proving track within budget', () => {
    const kit = buildTrackside(track);
    const p = kit.stats.placed;
    for (const k of ['kerbs', 'structures', 'gridBoxes', 'gantries', 'chevrons', 'distanceBoards', 'lightTowers', 'stands', 'ramps', 'boostPads', 'boostStrips', 'rails', 'wallRides', 'glideRings', 'updrafts', 'launchers', 'hazards', 'waterLanes', 'flags', 'cushions']) expect(p[k], k).toBeGreaterThan(0);
    expect(kit.stats.visibleMeshes).toBeLessThanOrEqual(30);
    expect(kit.stats.visibleTriangles).toBeLessThan(130_000);
    expect(kit.spectators.length).toBeGreaterThan(0);
    kit.group.traverse((o) => {
      expect((o as THREE.Light).isLight).toBeFalsy();
      const a = (o as THREE.Mesh).geometry?.getAttribute('position')?.array as Float32Array | undefined;
      if (a) expect(a.every(Number.isFinite), o.name).toBe(true);
    });
    kit.update(0.1, { x: 0, y: 6, z: 0 }); kit.setStartLights('go'); kit.setEnvironment({ night: 1 });
    kit.dispose(); kit.dispose();
  });
  it.each<ThemeId>(['garden', 'river', 'heritage', 'skyline'])('builds theme %s', (theme) => {
    const kit = buildTrackside(trackOf(defineTrack(minimal))!, { theme, quality: 'low' });
    expect(kit.theme).toBe(theme);
    kit.dispose();
  });
  it('honours overrides and host hooks', () => {
    let released = 0;
    const kit = buildTrackside(track, {
      drawCrowd: false,
      dressing: { auto: { gantries: false }, stands: [{ at: 300, side: 'right' }], suppress: [{ path: '*', from: 0, to: 2700, layers: ['signs'] }], props: [{ kind: 'crate', at: 50, side: 'left' }] },
      host: { addLights: () => () => released++ },
    });
    expect(kit.stats.placed.gantries).toBe(1);
    expect(kit.stats.placed.chevrons).toBeUndefined();
    expect(kit.stats.placed.stands).toBe(1);
    expect(kit.stats.crowd).toBe(0);
    kit.dispose();
    expect(released).toBe(1);
  });
  it('fits the surroundings', () => {
    const kit = buildTrackside(track, { inCity: true, roadOverlay: 'markings', groundHeight: () => 4, site: { blocked: () => true, waterAt: () => 1 } });
    expect(kit.stats.placed.stands).toBeUndefined();
    expect(kit.stats.placed.closures).toBeUndefined();
    expect(kit.layers.overlay?.length).toBeGreaterThan(0);
    expect(kit.group.userData.noReflection).toBe(true);
    // Supports reach below the water line.
    const lowest = Math.min(...kit.layers.solid!.map((m) => (m as THREE.Mesh).geometry.boundingBox!.min.y));
    expect(lowest).toBeLessThan(1);
    kit.setOwnCrowd(false); expect(kit.layers.crowd).toBeUndefined();
    kit.dispose();
  });
  it('seats authored spectators on terraces', () => {
    const kit = buildTrackside(compileTrack({ ...provingSpec, spectators: [{ id: 'main-stand', from: 300, to: 350, side: 'right', rows: 5, gap: 4, pose: 'sit' }] }));
    expect(kit.stats.placed.stands).toBe(1);
    expect(kit.spectators.filter((a) => a.kind === 'stand')).toHaveLength(1);
    kit.dispose();
  });
  it('clips authored stands clear of buildings', () => {
    const t = compileTrack({ ...provingSpec, spectators: [{ id: 'main-stand', from: 300, to: 350, side: 'right', rows: 5, gap: 4, pose: 'sit' }] });
    const c = t.pointAt(0, 300, -20);
    const inBuilding = (x: number, z: number) => Math.hypot(x - c.x, z - c.z) < 15;
    const opts = { drawCrowd: false, quality: 'low' as const, site: { inBuilding, blocked: inBuilding } };
    for (const kit of [buildTrackside(t, opts), buildTrackside(track, { ...opts, dressing: { stands: [{ at: 320, side: 'right', length: 60 }] } })]) {
      const a = kit.spectators.find((x) => x.kind === 'stand')!;
      expect(a).toBeDefined();
      expect(a.s1 - a.s0).toBeLessThan(60);
      for (const r of a.rows) for (const p of r.points) expect(inBuilding(p.x, p.z)).toBe(false);
      kit.dispose();
    }
  });
  it('fences only where needed and records ground cuts', () => {
    const kit = buildTrackside(track, { theme: 'night-circuit', drawCrowd: false, quality: 'low', cutGround: true });
    expect(kit.stats.placed['barrier:wall']).toBeGreaterThan(0);
    expect(kit.stats.placed['barrier:fence']).toBeGreaterThan(0);
    expect(kit.groundCuts.length).toBeGreaterThan(0);
    const aimed = kit.lights.filter((l) => l.direction);
    expect(aimed.length).toBeGreaterThan(kit.stats.placed.lightTowers! - 1);
    for (const l of aimed) expect(l.intensity > 0 && Number.isFinite(l.intensity)).toBe(true);
    kit.dispose();
  });
  it('keeps city bridge structures under resurfaced decks', () => {
    const q = track.data.paths[0]!.samples.find((x) => x.kind === 'road' && x.s > 200)!;
    const deckAt = (x: number, z: number) => (Math.hypot(x - q.pos.x, z - q.pos.z) < 40 ? q.pos.y - 0.5 : null);
    const kit = buildTrackside(track, { theme: 'night-circuit', drawCrowd: false, quality: 'low', cutGround: true, groundHeight: () => q.pos.y, site: { deckAt } });
    const kept = kit.groundCuts.filter((c) => c.keepStructure);
    expect(kept.length).toBeGreaterThan(0);
    expect(kit.deckCover!.length).toBeGreaterThan(0);
    expect(kit.groundCuts.length).toBeGreaterThan(kept.length);
    for (const c of kit.groundCuts) if (!c.keepStructure) for (const [x, z] of c.ring) expect(Math.hypot(x - q.pos.x, z - q.pos.z)).toBeGreaterThan(30);
    kit.dispose();
  });
  it.each(['solid', 'concrete', 'steel', 'pontoon', 'trestle'] as const)('keeps %s structure under a banked deck', (structure) => {
    const t = compileTrack({ id: 'b', name: 'b', closed: false, start: 60, defaults: { width: 20, kind: 'deck', bank: 18, style: 'x' }, main: [[0, 0], [0, -300]] });
    const kit = buildTrackside(t, { theme: 'garden', drawCrowd: false, quality: 'low', groundHeight: () => -8, dressing: { styles: { x: { structure, surface: 'asphalt' } }, suppress: [{ from: 0, to: 300, layers: ['barriers', 'kerbs', 'props', 'lights', 'signs', 'stands', 'gantries', 'flags', 'markers'] }] } });
    expect(kit.stats.placed.structures).toBeGreaterThan(0);
    const q = t.data.paths[0]!.samples[40]!;
    expect(Math.abs(q.crossSlope)).toBeGreaterThan(0.1);
    let worst = -Infinity;
    for (const m of kit.layers.solid ?? []) {
      const P = (m as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < P.count; i++) {
        const d = -Math.cos(q.heading) * (P.getX(i) - q.pos.x);
        if (Math.abs(d) < 9.5 && P.getZ(i) < -20 && P.getZ(i) > -280) worst = Math.max(worst, P.getY(i) - (q.pos.y + q.crossSlope * d));
      }
    }
    expect(worst).toBeLessThan(0.05);
    kit.dispose();
  });
  it('emits overlay strips only under the edge lines', () => {
    const t = compileTrack({ id: 'o', name: 'o', closed: false, start: 60, defaults: { width: 20 }, main: [[0, 0], [0, -600]] });
    const kit = buildTrackside(t, { inCity: true, roadOverlay: 'markings', drawCrowd: false, quality: 'low' });
    const g = (kit.layers.overlay![0] as THREE.Mesh).geometry, uv = g.getAttribute('aUv'), m = g.getAttribute('aMat');
    let inner = 0;
    for (let i = 0; i < uv.count; i++) inner = Math.max(inner, m.getX(i) - Math.abs(uv.getX(i)));
    expect(inner).toBeLessThan(2);
    kit.dispose();
  });
  it('draws eased ramp skirts', () => {
    const build = (bevel: number) => {
      const t = compileTrack({ id: 'r', name: 'r', closed: false, start: 60, defaults: { width: 20 }, main: [[0, 0], [0, -600]], ramps: [{ at: 300, width: 6, height: 1, length: 9, bevel }] });
      const kit = buildTrackside(t, { drawCrowd: false, quality: 'low' });
      const tris = kit.stats.triangles; kit.dispose(); return tris;
    };
    expect(build(2.5)).not.toBe(build(0));
  });
  it('rolls back a refused crowd hand-off', () => {
    const areas = [{ id: 'a', kind: 'line' as const, path: 'main', s0: 0, s1: 5, side: 1 as const, covered: false, footprint: [], rows: [{ points: [{ x: 0, y: 0, z: 0 }], heading: 0, count: 3, pose: 'stand' as const }] }];
    let live = 0, n = 0;
    const ctx = { services: { get: () => ({ place: () => { if (n++) return undefined; live++; return { release: () => live-- }; } }) } } as unknown as WorldContext;
    expect(crowdHandover(ctx, [...areas, { ...areas[0]!, id: 'b' }])).toBeNull();
    expect(live).toBe(0);
  });
  it('paints markings only over rendered city roads', () => {
    const overlay = (layers: string[]) => engineOptions({
      services: { get: () => undefined }, world: { services: { get: () => ({}) }, meta: new Map() }, exclusions: { all: () => [] },
      streamer: { stats: () => ({ layers }) }, quality: { level: 1, density: {} }, env: {}, params: { without: new Set() },
    } as unknown as WorldContext, true, 4).roadOverlay;
    expect(overlay(['ground', 'vegetation'])).toBeUndefined();
    expect(overlay([])).toBeUndefined();
    expect(overlay(['roads'])).toBe('markings');
  });
  it('suppresses only the covered part of a rail', () => {
    const r = track.data.rails[0]!;
    const rails = (to: number) => buildTrackside(track, { drawCrowd: false, quality: 'low', dressing: { suppress: [{ path: '*', from: r.s0 - 5, to, layers: ['features'] }] } });
    const part = rails(r.s0 + 10), full = rails(r.s1 + 5);
    expect(part.stats.placed.rails).toBe(track.data.rails.length);
    expect(full.stats.placed.rails).toBeUndefined();
    part.dispose(); full.dispose();
  });
  it('parses styles and themes', () => {
    expect(parseStyle('timber glass nosigns').barrier).toBe('glass');
    expect(parseStyle('barrier:tyre').barrier).toBe('tyre');
    expect(themeFor({ id: 'river-run', identityId: '' })).toBe('river');
  });
});
