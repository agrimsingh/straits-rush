import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileTrack } from '../../sim/track';
import { buildTrackside } from './build';
import { buildMaterials } from './materials';
import { RoadTex } from './roadtex';
import { sharedWith } from './share';
import { buildAtlas, getNoise } from './textures';
import { SPONSORS, THEMES } from './themes';
import type { Trackside } from './types';

const R = {} as THREE.WebGLRenderer;
const compile = (m: THREE.Material) => {
  const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, R);
  return s;
};
const mats = (share: boolean) => {
  const t = THEMES.river;
  return buildMaterials(t, getNoise(64), buildAtlas('k', 'k', SPONSORS, t.accent, true), undefined, undefined, share);
};

const track = compileTrack({ id: 'k', name: 'k', defaults: { width: 16, walls: true }, main: [[0, 0], [0, -300], [300, -300], [300, 0]] });
const set = { metres: 2, rough: 0.8 };
const host = { loadJson: async <T>() => ({ mean: 0.2, sets: { tarmac: set, concrete: set, kerb: set, metal: set, gravel: set }, props: [] }) as T, loadTexture: async () => new THREE.DataTexture(new Uint8Array(4), 1, 1) };
const base = { theme: 'river' as const, drawCrowd: false, scanned: true, streamNow: true, holdFallback: true, host };
const road = (kit: Trackside) => (kit.layers.road![0] as THREE.Mesh).material as THREE.Material;

describe('shared trackside programs', () => {
  it('gives decals and fences one source and keeps their render state', () => {
    const m = mats(true), a = compile(m.decal), b = compile(m.fence);
    expect(m.decal.customProgramCacheKey()).toBe(m.fence.customProgramCacheKey());
    expect(a.fragmentShader).toBe(b.fragmentShader);
    expect(a.vertexShader).toBe(b.vertexShader);
    expect(a.uniforms.uTsKind!.value).not.toBe(b.uniforms.uTsKind!.value);
    expect([m.decal.name, m.fence.name]).toEqual(['trackside-decal', 'trackside-fence']);
    expect([m.decal.side, m.fence.side]).toEqual([THREE.FrontSide, THREE.DoubleSide]);
    expect(m.decal.polygonOffset).toBe(true);
    expect(m.fence.polygonOffset).toBe(false);
  });

  it('applies the road texture to both members alike', () => {
    const m = mats(true), g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BufferGeometry(), m.decal), new THREE.Mesh(new THREE.BufferGeometry(), m.fence));
    const rt = new RoadTex(new THREE.DataTexture());
    rt.scan(g);
    expect(m.decal.customProgramCacheKey()).toBe(m.fence.customProgramCacheKey());
    const a = compile(m.decal), b = compile(m.fence);
    expect(rt.stats['trackside-decal']).toBe(2);
    expect(a.fragmentShader).toBe(b.fragmentShader);
    expect(b.uniforms.rtTex).toBeDefined();
    rt.dispose();
  });

  it('keeps separate programs when turned off', () => {
    const m = mats(false);
    expect(sharedWith(m.decal)).toBeNull();
    expect(m.decal.customProgramCacheKey()).not.toBe(m.fence.customProgramCacheKey());
  });

  it('hides the fallback until the scans arrive', async () => {
    const kit = buildTrackside(track, base), m = road(kit);
    expect(m.name).toBe('trackside-road');
    expect(m.visible).toBe(false);
    await kit.ready;
    expect(road(kit).name).toBe('trackside-scan-road');
    expect(road(kit).visible).toBe(true);
    kit.dispose();
  });

  it('shows the fallback when scans are missing or play starts first', async () => {
    const gone = buildTrackside(track, { ...base, host: { ...host, loadJson: async () => null } });
    await gone.ready;
    expect(gone.stats.scan!.state).toBe('missing');
    expect(road(gone).visible).toBe(true);
    gone.dispose();
    const late = buildTrackside(track, { ...base, holdBake: true });
    late.showFallback!();
    expect(road(late).visible).toBe(true);
    late.dispose();
    const bare = buildTrackside(track, { ...base, host: {} });
    expect(road(bare).visible).toBe(true);
    bare.dispose();
  });
});
