import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../catalog';
import { getMaterial } from '../index';
import { attachPbr, createDecalBatch, DECAL_NAMES, LANDMARK_SCANS, PBR_REGION, PBR_STRETCH, SCAN_NAMES, setPbrRegion, LIBRARY_SCANS, listScans, loadPbr, pbrCoverAt, pbrGlsl, pbrStats, pbrUniforms, scanIndex } from './index';
import { decoratePbr } from './hosts';
import { libraryPbr } from './library';
import { extendMaterial } from '../../lighting/shared/shader';

const HERO = 'concrete concrete-board granite granite-polished limestone marble plaster tile aluminium steel-brushed steel-dark bronze paint louvre perforated timber roof paving foliage soil fabric spandrel emissive glass-clear'.split(' ');

function compile(m: THREE.Material) {
  const lib = THREE.ShaderLib.physical;
  const sh = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} } as any;
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  return sh;
}

describe('shared pbr', () => {
  it('covers hero, landmark and library names', () => {
    for (const n of [...HERO, 'concrete-white', 'grc-panel', 'painted-concrete', 'asphalt-race', 'concrete-barrier', 'bark']) expect(scanIndex(n), n).toBeGreaterThanOrEqual(0);
    expect(scanIndex('nope')).toBe(-1);
    for (const [id, s] of Object.entries(LIBRARY_SCANS)) { expect(CATALOG.some((c) => c.id === id), id).toBe(true); expect(scanIndex(s)).toBeGreaterThanOrEqual(0); }
    for (const s of listScans()) expect(pbrGlsl).toContain(`#define ${s.glsl} ${s.index}\n`);
    expect(DECAL_NAMES.length).toBe(16);
  });
  it('keeps released indices and appends the landmark scans', () => {
    expect(scanIndex('perforated')).toBe(33);
    expect(scanIndex('glass-clear')).toBe(41);
    for (const n of ['shanghai-plaster', 'clay-tile', 'timber-grain']) expect(SCAN_NAMES.indexOf(n as never)).toBeGreaterThan(41);
    for (const n of Object.values(LANDMARK_SCANS)) expect(scanIndex(n), n).toBeGreaterThanOrEqual(0);
  });
  it('stays neutral without assets', async () => {
    expect(await loadPbr()).toBe(false);
    expect(pbrStats.state).toBe('idle');
    expect(pbrUniforms.pbrState.value.x).toBe(0);
    expect(pbrCoverAt(600, -700)).toBe(1);
    setPbrRegion(PBR_STRETCH);
    expect(pbrCoverAt(84, -320)).toBe(1);
    expect(pbrCoverAt(600, -700)).toBe(0);
    setPbrRegion(PBR_REGION);
  });
  it('shares one program across attached materials', () => {
    const a = attachPbr(new THREE.MeshStandardMaterial(), { scan: 'granite' }), b = attachPbr(new THREE.MeshStandardMaterial(), { scan: 'marble', keep: false });
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    expect(compile(a).fragmentShader).toContain('pbrSample(pbrId');
  });
  it('leaves unfamiliar host shaders alone', () => {
    for (const r of ['trackside:solid', 'roads', 'buildings', 'landmarks']) {
      const m = new THREE.MeshStandardMaterial(); decoratePbr(m, r);
      expect(compile(m).fragmentShader).toBe(THREE.ShaderLib.physical.fragmentShader);
    }
  });
  it('routes library ids through the scans', () => {
    const m = extendMaterial(getMaterial('granite', { unique: true }), libraryPbr('granite', 2.4)!);
    const f = compile(m).fragmentShader;
    expect(f).toContain('srmPbrK = pbrCover(srmP);');
    expect(f).toContain('srmSampleOld(vec2');
  });
  it('batches decals into one mesh', () => {
    const b = createDecalBatch([{ kind: 'moss', pos: [0, 0, 0] }, { kind: 'leak', pos: [0, 2, 0], normal: [0, 0, 1] }]);
    b.strip('base-grime', [[0, 0, 0], [9, 0, 0]]);
    expect(b.count).toBeGreaterThan(3);
    expect(b.mesh.geometry.attributes.position!.count).toBe(b.count * 4);
    expect(compile(b.mesh.material as THREE.Material).vertexShader).toContain('attribute vec4 pbrD');
    b.dispose();
  });
});
