import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileTrack } from '../../sim/track';
import { buildTrackside } from './build';

const track = compileTrack({ id: 'h', name: 'h', closed: false, start: 60, defaults: { width: 18 }, main: [[0, 0], [0, -700]] });
const opts = { theme: 'night-circuit' as const, drawCrowd: false };

describe('hero stretch', () => {
  it('follows the route between two points and falls back without scans', async () => {
    const kit = buildTrackside(track, { ...opts, scanned: { from: [5, -200], to: [-5, -450] }, host: { loadJson: async () => null, loadTexture: async () => null } });
    const b = kit.bake!;
    expect(b.s0).toBeCloseTo(180, -1);
    expect(b.len).toBeCloseTo(290, -1);
    expect(b.decals.length).toBeGreaterThan(5);
    expect((kit.stats.placed['hero:hoarding'] ?? 0) + (kit.stats.placed['hero:tyre'] ?? 0)).toBeGreaterThan(0);
    let lit = 0;
    for (let i = 1; i < b.light.length; i += 4) { expect(Number.isFinite(b.light[i]!)).toBe(true); lit = Math.max(lit, b.light[i]!); }
    expect(lit).toBeGreaterThan(0.3);
    await kit.ready;
    expect(kit.stats.scan!.state).toBe('missing');
    const far = kit.group.children.find((o) => o.name.includes('hero-far')) as THREE.Mesh;
    const count = () => { const g = far.geometry, args = [] as unknown as Parameters<THREE.Object3D['onBeforeRender']>; far.onBeforeRender(...args); const n = g.drawRange.count; far.onAfterRender(...args); return n; };
    const shown = count();
    kit.update(0, { x: 0, y: 2, z: -300 });
    const near = kit.group.children.find((o) => o.name.includes('hero-near') && o.visible) as THREE.Mesh;
    expect((near.material as THREE.Material).name).toBe('trackside-solid');
    expect(count()).toBeLessThan(shown);
    expect(far.geometry.drawRange.count).toBe(Infinity);
    kit.update(0, { x: 500, y: 2, z: -300 });
    expect(near.visible).toBe(false);
    expect(count()).toBe(shown);
    kit.dispose();
  });
  it('covers a whole loop and streams near detail', async () => {
    const loop = compileTrack({ id: 'l', name: 'l', closed: true, defaults: { width: 18 }, main: [[0, 0], [0, -500], [400, -500], [400, 0]] });
    const set = { metres: 2, rough: 0.8 };
    const host = { loadJson: async <T>() => ({ mean: 0.2, sets: { tarmac: set, concrete: set, kerb: set, metal: set }, props: [] }) as T, loadTexture: async () => new THREE.DataTexture(new Uint8Array(4), 1, 1) };
    const kit = buildTrackside(loop, { ...opts, scanned: true, host });
    await kit.ready;
    expect(kit.stats.scan!.state).toBe('on');
    expect(kit.bake!.len).toBeCloseTo(loop.data.length);
    expect(Math.max(...kit.bake!.decals.map((d) => d.y))).toBeGreaterThan(loop.data.length * 0.8);
    expect(kit.layers.road!.every((m) => ((m as THREE.Mesh).material as THREE.Material).name === 'trackside-scan-road')).toBe(true);
    const p = loop.pointAt(0, loop.data.length * 0.6, 0, 2);
    kit.update(0, p);
    const near = kit.group.children.filter((o) => o.name.includes('hero-near') && o.visible) as THREE.Mesh[];
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThan(10);
    expect((near[0]!.material as THREE.Material).name).toBe('trackside-scan-solid');
    kit.dispose();
  });
  it.each(['garden', 'river', 'heritage', 'skyline'] as const)('details the %s theme', async (theme) => {
    const set = { metres: 2, rough: 0.8 };
    const host = { loadJson: async <T>() => ({ mean: 0.2, sets: { tarmac: set, concrete: set, kerb: set, metal: set, gravel: set }, props: [] }) as T, loadTexture: async () => new THREE.DataTexture(new Uint8Array(4), 1, 1) };
    const kit = buildTrackside(track, { theme, drawCrowd: false, scanned: true, streamNow: true, host });
    await kit.ready;
    expect(kit.stats.scan!.state).toBe('on');
    expect(kit.layers.road!.some((m) => ((m as THREE.Mesh).material as THREE.Material).name === 'trackside-scan-road')).toBe(true);
    let lit = 0;
    for (let i = 1; i < kit.bake!.light.length; i += 4) lit = Math.max(lit, kit.bake!.light[i]!);
    expect(lit).toBeGreaterThan(0.3);
    kit.update(0, { x: 0, y: 2, z: -300 });
    expect(kit.group.children.some((o) => o.name.includes('hero-near') && o.visible)).toBe(true);
    kit.dispose();
    const street = buildTrackside(track, { theme, drawCrowd: false, scanned: true, streamNow: true, host, roadOverlay: 'markings', quality: 'ultra' });
    await street.ready;
    const wear = street.group.children.find((o) => o.name.includes('wear')) as THREE.Mesh | undefined;
    if (wear) expect((wear.material as THREE.Material).name).toBe('trackside-scan-wear');
    street.dispose();
  });
  it('skips a stretch the route does not pass', () => {
    const kit = buildTrackside(track, { ...opts, scanned: { from: [900, 0], to: [900, -300] } });
    expect(kit.bake).toBeUndefined();
    kit.dispose();
  });
});
