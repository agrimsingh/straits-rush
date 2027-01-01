import { describe, expect, it } from 'vitest';
import { Color, Group, Mesh, MeshBasicMaterial, Vector4, PerspectiveCamera, PlaneGeometry, Scene, ShaderLib, Shape, Vector3 } from 'three';
import type { WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { addWake, addWaterBody, env, inject, installSharedShaders, splash } from '../lighting/shared';
import { Exclusions, makeMask } from '../../core/masks';
import { cityWaterFrom, params } from './city';
import { cutsFromMasks, cutsWater } from './cuts';
import { HullSet, MAX_HULLS } from './hulls';
import { surfaceFromTris, WaterField } from './field';
import { createWaterMesh, createWaterSystem, getWaterMaterial, waterKindFromGeo } from './index';
import { excluded } from './reflection';
import { patchWaterShader } from './shader';
import { buildWaveData } from './waves';
import { WakeField } from './wakes';

const quad = (x0: number, z0: number, x1: number, z1: number) => Float32Array.from([x0, z0, x1, z0, x1, z1, x0, z0, x1, z1, x0, z1]);

describe('water', () => {
  it('builds unit-variance wave slopes', () => {
    const d = buildWaveData(64);
    let s = 0;
    for (let i = 2; i < d.length; i += 4) s += d[i]!;
    expect(s / (d.length / 4)).toBeCloseTo(1, 3);
  });

  it('keeps the join between adjacent bodies deep water', () => {
    const f = new WaterField();
    f.build([surfaceFromTris(quad(-200, -200, 0, 200), params('bay')), surfaceFromTris(quad(0, -200, 200, 200), params('river', [0.3, 0]))], 0, 0);
    expect(f.shoreAt(0, 0)).toBeGreaterThan(50);
    expect(Math.abs(f.shoreAt(180, 0) - 20)).toBeLessThan(4);
    expect(f.shoreAt(210, 0)).toBeLessThan(0);
    expect(f.hasFlow).toBe(true);
  });

  it('maps geo water kinds', () => {
    expect(waterKindFromGeo('reservoir')).toBe('bay');
    expect(waterKindFromGeo('sea')).toBe('sea');
    const c = cityWaterFrom([{ kind: 'river', footprint: [[0, 0], [600, 0], [600, 100], [0, 100]], triangles: [0, 1, 2, 0, 2, 3] }], { minX: 0, minZ: 0, maxX: 640, maxZ: 320 }, 1)!;
    expect(c.cells.length).toBeGreaterThan(5);
    const fl = c.surfaces[0]!.flowAt!(300, 50);
    expect(Math.abs(fl[0])).toBeGreaterThan(Math.abs(fl[1]));
  });

  it('patches the standard shader without dropping includes', () => {
    installSharedShaders();
    const src = ShaderLib.physical!.fragmentShader;
    const out = patchWaterShader(src, inject);
    expect(out.match(/#include/g)!.length).toBe(src.match(/#include/g)!.length);
  });

  it('creates upward-facing meshes', () => {
    const m = createWaterMesh('river', [[0, 0], [10, 0], [10, 20], [0, 20]], 3);
    const g = m.geometry, p = g.attributes.position!, ix = g.index!;
    const [a, b, c] = [0, 1, 2].map((i) => new Vector3().fromBufferAttribute(p, ix.getX(i))) as [Vector3, Vector3, Vector3];
    expect(b.clone().sub(a).cross(c.clone().sub(a)).y).toBeGreaterThan(0);
    expect(g.boundingBox!.max.z).toBeCloseTo(20);
    expect(m.position.y).toBe(3);
    m.release();
    const s = new Shape(); s.moveTo(0, 0); s.lineTo(5, 0); s.lineTo(5, 5); s.closePath();
    createWaterMesh('pond', s).release();
  });

  it('records trails for moving emitters only on water', () => {
    const w = new WakeField();
    const e = w.add({ x: 0, y: 1, z: 0 }, 1.5);
    w.update(0, () => true);
    for (let i = 1; i <= 60; i++) { e.position.x = i * 0.25; w.update(1 / 60, () => true); }
    const trail = (e as unknown as { trail: unknown[] }).trail;
    expect(trail.length).toBeGreaterThan(5);
    const dry = w.add({ x: 0, y: 1, z: 0 }, 1.5);
    for (let i = 1; i <= 60; i++) { dry.position.x = i * 0.25; w.update(1 / 60, () => false); }
    expect((dry as unknown as { trail: unknown[] }).trail.length).toBe(0);
    w.dispose();
  });

  it('cuts water at ground openings and grows the cut only over land', () => {
    const ring: [number, number][] = [[0, 0], [6, 0], [6, 8], [0, 8]];
    const exit = makeMask('transit', { ring, appliesTo: ['ground', 'props'], flags: ['cut'] });
    expect(cutsWater(exit, 1)).toBe(true);
    expect(cutsWater(makeMask('track:a:surface', { ring, appliesTo: ['cutGround'] }), 1)).toBe(false);
    expect(cutsWater(makeMask('lm', { ring, appliesTo: ['buildings', 'water'], flags: ['landmark'] }), 1)).toBe(false);
    expect(cutsWater(makeMask('track:a', { ring, appliesTo: ['ground'], flags: ['cut'], minY: 2, maxY: 10 }), 1)).toBe(false);
    expect(cutsWater(makeMask('x', { ring, appliesTo: ['cut'], minY: 5 }), 1)).toBe(false);
    const [c] = cutsFromMasks([exit], 1, [surfaceFromTris(quad(20, -500, 500, 500), params('bay'))]);
    const inside = (x: number, z: number) => { const dx = x - c!.x, dz = z - c!.z; return Math.abs(dx * c!.ux + dz * c!.uz) < c!.hu && Math.abs(dz * c!.ux - dx * c!.uz) < c!.hv; };
    expect(inside(3, 4) && inside(-20, 4) && inside(3, 30)).toBe(true);
    expect(inside(19, 4)).toBe(false);
  });

  it('prefers traffic hulls over their wake emitters', () => {
    const v = () => Array.from({ length: MAX_HULLS }, () => new Vector4());
    const a = v(), b = v();
    const traffic = { near: () => [{ id: 1, kind: 'boat', pos: { x: 0, y: 1, z: 0 }, heading: 0, speed: 4, length: 14, width: 4 }] } as never;
    const e = { x: 0, y: 1, z: 6, fx: 0, fz: -1, halfL: 5, halfW: 1.7, speed: 4, strength: 1 };
    expect(new HullSet().update(0.016, 0, 20, 1, traffic, [e, { ...e, x: 30 }], a, b)).toBe(2);
    expect(a[0]!.w).toBeCloseTo(-1);
  });

  it('leaves costly layers out of the mirror pass', () => {
    const karts = new Group(), kart = new Mesh(), wall = new Mesh(), road = new Mesh();
    karts.userData.perfLayer = 'vehicles'; karts.add(kart);
    road.name = 'roads:ground:flat'; wall.name = 'roads:solid';
    expect(excluded(kart, true)).toBe(true);
    expect(excluded(kart, false)).toBe(false);
    expect(excluded(road, true)).toBe(true);
    expect(excluded(wall, true)).toBe(false);
    wall.userData.noReflection = true;
    expect(excluded(wall, false)).toBe(true);
  });

  it('skips reflections for hidden water and uploads cuts', () => {
    const scene = new Scene(), camera = new PerspectiveCamera(60, 1.7, 0.4, 6000);
    camera.position.set(0, 10, 0); camera.lookAt(0, 0, -50);
    let draws = 0;
    const renderer = {
      capabilities: { getMaxAnisotropy: () => 4 }, getDrawingBufferSize: (s: { set(x: number, y: number): unknown }) => s.set(800, 600),
      info: { render: { calls: 0 } }, shadowMap: {}, xr: {}, state: { buffers: { depth: { setMask() {} } } }, autoClear: true,
      getRenderTarget: () => null, setRenderTarget() {}, clear() {}, render() { draws++; }, getClearColor: () => new Color(), getClearAlpha: () => 1, setClearColor() {},
    } as unknown as WebGLRenderer;
    const masks = new Exclusions();
    masks.addMask('transit', { ring: [[0, 0], [5, 0], [5, 5], [0, 5]], appliesTo: ['ground'], flags: ['cut'] });
    const ctx = { renderer, scene, camera, env, game: { world: { masks } } } as never;
    const root = new Group(); scene.add(root);
    const mesh = new Mesh(new PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), new MeshBasicMaterial());
    root.add(mesh);
    const sys = createWaterSystem();
    sys.init(ctx); sys.setQuality!('medium', ctx);
    const off = sys.backend.addBody({ kind: 'bay', mesh, level: 0 });
    sys.preRender!(ctx);
    expect(sys.stats.reflectionActive).toBe(true);
    expect(sys.stats.cuts).toBe(1);
    expect(draws).toBeGreaterThan(0);
    draws = 0; mesh.visible = false;
    sys.preRender!(ctx);
    expect(sys.stats.reflectionActive).toBe(false);
    expect(draws).toBe(0);
    off(); sys.dispose!();
  });

  it('replaces and restores materials through the kernel hooks', () => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    const renderer = { capabilities: { getMaxAnisotropy: () => 4 } } as unknown as WebGLRenderer;
    const ctx = { renderer, scene, camera, env };
    const orig = new MeshBasicMaterial();
    const mesh = new Mesh(new PlaneGeometry(100, 100).rotateX(-Math.PI / 2), orig);
    scene.add(mesh);
    const off = addWaterBody({ kind: 'bay', mesh, level: 1 });
    const sys = createWaterSystem();
    sys.init(ctx);
    expect(mesh.material).not.toBe(orig);
    const w = addWake(new Vector3(0, 1, 0));
    splash(new Vector3(), 1);
    sys.update(0, ctx); sys.update(0.016, ctx);
    sys.setQuality!('low', ctx); sys.setQuality!('high', ctx);
    const mat = getWaterMaterial('sea', 2);
    expect(getWaterMaterial('sea', 2)).toBe(mat);
    const sh = { fragmentShader: ShaderLib.physical!.fragmentShader, vertexShader: '', uniforms: {} } as unknown as WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(sh, renderer);
    expect(sh.uniforms.srEnv).toBeDefined();
    off(); w.release();
    expect(mesh.material).toBe(orig);
    expect(sys.stats.bodies).toBe(0);
    sys.dispose!();
  });
});
