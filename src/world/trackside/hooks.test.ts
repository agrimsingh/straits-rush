import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileTrack } from '../../sim/track';
import { buildTrackside } from './build';
import { SURF } from './materials';
import { THEMES, parseStyle, withPalette } from './themes';
import type { DressingMeta, Trackside } from './types';

const track = compileTrack({
  id: 'k', name: 'k', defaults: { width: 16, walls: true }, main: [[0, 0], [0, -300], [300, -300], [300, 0]],
  branches: [{ id: 'b', kind: 'boost', from: 150, to: 450, points: [[80, -220]], funnel: 4, fromOffset: -8, toOffset: -8, defaults: { width: 8 }, ranges: [{ from: { frac: 0.4 }, to: { frac: 0.6 }, surface: 'sand' }] }],
});
const set = { metres: 2, rough: 0.8 };
const host = { loadJson: async <T>() => ({ mean: 0.2, sets: { tarmac: set, concrete: set, kerb: set, metal: set, gravel: set }, props: [] }) as T, loadTexture: async () => new THREE.DataTexture(new Uint8Array(4), 1, 1) };
const base = { theme: 'river' as const, drawCrowd: false, scanned: true, streamNow: true, host };
const all = (h: object): DressingMeta => ({ spans: [{ path: '*', from: 0, to: 5000, ...h }] });

function surfaces(kit: Trackside) {
  const ids = new Set<number>();
  for (const o of kit.layers.road ?? []) { const a = (o as THREE.Mesh).geometry.getAttribute('aMat'); for (let i = 0; i < a.count; i++) ids.add(a.getY(i)); }
  return ids;
}
const peak = (kit: Trackside, c: number) => { let m = 0; for (let i = c; i < kit.bake!.light.length; i += 4) m = Math.max(m, kit.bake!.light[i]!); return m; };

describe('trackside hooks', () => {
  it('lets a default surface yield to sand and builds hulls', () => {
    expect(parseStyle('lift:0.05 lightspacing:12')).toMatchObject({ lift: 0.05, lightSpacing: 12 });
    const kit = buildTrackside(track, { ...base, dressing: all({ ...parseStyle('barge-hull'), lightSpacing: 12, lights: 'bollard' }) });
    const ids = surfaces(kit);
    expect(ids.has(SURF.sand)).toBe(true);
    expect(ids.has(SURF.steel)).toBe(true);
    expect(kit.stats.placed['barrier:hull']).toBeGreaterThan(0);
    expect(kit.stats.placed.cutMarks).toBe(1);
    kit.update(0, track.pointAt(0, 60, 0, 2));
    expect(kit.group.children.some((o) => o.name.includes('hero-near') && o.visible)).toBe(true);
    kit.dispose();
  });
  it('reports footprints and suppresses one side of a style', () => {
    const kit = buildTrackside(track, { ...base, scanned: false });
    const lamp = kit.footprints!.find((f) => f.kind === 'lamp')!;
    expect(lamp).toBeDefined();
    expect(kit.isFree!(lamp.x, 4, lamp.z, 0.5)).toBe(false);
    kit.dispose();
    const off = ['barriers', 'markers', 'lights', 'signs'] as const;
    const bare = buildTrackside(track, { ...base, scanned: false, dressing: { ...all({ suppressLeft: [...off], suppressRight: [...off] }), auto: { cutMarks: false } } });
    expect(Object.keys(bare.stats.placed).filter((k) => k.startsWith('barrier:'))).toEqual([]);
    expect(bare.footprints!.filter((f) => f.kind === 'sign')).toEqual([]);
    bare.dispose();
  });
  it('bakes fixtures added while the bake is held and applies a palette', async () => {
    const p = track.pointAt(0, 80, 0, 0);
    const kit = buildTrackside(track, { ...base, holdBake: true, palette: { surfaces: { stone: '#ff0000' } }, dressing: all({ lights: 'none', suppress: ['gantries', 'stands'] }) });
    const col = (kit.layers.road![0] as THREE.Mesh).geometry.getAttribute('color');
    expect(col.getX(0)).toBeGreaterThan(col.getY(0) + 0.5);
    await new Promise((r) => setTimeout(r, 20));
    expect(kit.bake).toBeUndefined();
    expect(kit.addFixtures!([{ position: [p.x, p.y + 6, p.z], target: p, lux: 2, color: 0x00ff00 }])).toBe(true);
    kit.startBake!();
    await kit.ready;
    expect(peak(kit, 1)).toBeGreaterThan(1);
    expect(kit.addFixtures!([])).toBe(false);
    kit.dispose();
  });
  it('places low bollards on decks and accepts the older hook shapes', async () => {
    const deck = compileTrack({ id: 'd', name: 'd', defaults: { width: 16, walls: true, kind: 'deck' }, main: [[0, 0], [0, -300], [300, -300], [300, 0]] });
    const p = deck.pointAt(0, 80, 0, 0);
    const kit = buildTrackside(deck, { ...base, fixtures: [{ position: { x: p.x, y: p.y + 6, z: p.z }, to: p, lux: 3, range: 20, color: 0x00ff00 }], palette: { surfaces: { paving: 0xff0000 }, chevron: [0x333333, 0xdddddd] }, dressing: all({ theme: 'garden', surface: 'paving', lights: 'lowbollard', suppress: ['gantries', 'stands'] }) });
    expect(kit.stats.placed.lightPoles ?? 0).toBe(0);
    expect(kit.footprints!.some((f) => f.kind === 'lamp')).toBe(true);
    const col = (kit.layers.road![0] as THREE.Mesh).geometry.getAttribute('color');
    expect(col.getX(0)).toBeGreaterThan(col.getY(0) + 0.5);
    await kit.ready;
    expect(peak(kit, 1)).toBeGreaterThan(1);
    kit.dispose();
  });
  it('accepts the string palette that tracks author in dressing', () => {
    const t = withPalette(THEMES.skyline, { kerb: ['#a8483f', '#d2cfc8'], foam: ['#b39a5c', '#aa9257'], cloth: ['#56667f'] }, (c) => new THREE.Color(c).getHex());
    expect(t).toMatchObject({ kerb: [0xa8483f, 0xd2cfc8], foam: [0xb39a5c, 0xaa9257], cloth: [0x56667f] });
  });
  it('hands hedges to the host and clears only the fence line', () => {
    const g = buildTrackside(track, { ...base, theme: 'garden', hostPlanting: true });
    expect(g.planting!.length).toBeGreaterThan(0);
    g.dispose();
    const c = buildTrackside(track, { ...base, theme: 'night-circuit', inCity: true, dressing: all({ barrier: 'fence' }) });
    expect(c.clearings!.length).toBeGreaterThan(0);
    expect(Math.min(...c.clearings!.map((x) => x.halfWidth))).toBeLessThan(1);
    c.dispose();
  });
});
