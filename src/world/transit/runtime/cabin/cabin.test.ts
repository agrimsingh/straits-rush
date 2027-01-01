import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { compressGlb } from '../../../../../scripts/assets/compress.mjs';
import { consist } from '../../kit/stock';
import { cabinLayout, cabinPoles } from './index';
import { readCabinGlb } from './glb';
import { programOk, watchShader } from './guard';
import type { Shared } from '../../kit/material';
import { CarEnv } from '../cabin';
import { artHeight } from './art';
import { CABIN_PARTS, cabinDir, cabinWanted, fetchCabin, loadCabin, usable } from './load';
import { BAKED_LOOK } from './look';
import { cabinGlass, cabinMaterial, cabinTuning, type CabinMeta } from './material';
import { Residency } from './residency';
import { C951_SPEC, cabinDetail, cabinSeats, specParts, type CabinSpec } from './spec';
import { hasCabin } from './stocks';

function sample() {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), info = new Uint8Array([3, 9, 0, 255, 3, 9, 0, 255, 3, 9, 0, 255]), idx = new Uint32Array([0, 1, 2]);
  const bin = Buffer.concat([pos, info, idx].map((a) => Buffer.from(a.buffer)));
  return writeGlb({
    asset: { version: '2.0' }, extras: { version: 1 }, buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 12 }, { buffer: 0, byteOffset: 48, byteLength: 12 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5121, count: 3, type: 'VEC4' }, { bufferView: 2, componentType: 5125, count: 3, type: 'SCALAR' }],
    meshes: [{ name: 'core', primitives: [{ attributes: { POSITION: 0, _INFO: 1 }, indices: 2 }] }],
  }, bin);
}
function writeGlb(j: object, bin: Buffer) {
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(20), c = Buffer.alloc(8);
  [0x46546c67, 2, 28 + js.length + bin.length, js.length, 0x4e4f534a].forEach((v, i) => h.writeUInt32LE(v, i * 4));
  c.writeUInt32LE(bin.length, 0); c.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, js, c, bin]);
}
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('baked cabin', () => {
  it('falls back when assets are absent, partial or broken', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadCabin()).toBeNull();
    expect(await fetchCabin({ tryRead: async () => null })).toBeNull();
    expect(await fetchCabin({ tryRead: async (p) => (p.endsWith('.glb') ? ab(sample()) : null) })).toBeNull();
    expect(await fetchCabin({ tryRead: async () => ab(sample()) })).toBeNull();
    expect(await fetchCabin({ tryRead: async () => new ArrayBuffer(100) })).toBeNull();
    warn.mockRestore();
  });

  it('gives up on a request that hangs', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await fetchCabin({ tryRead: () => new Promise(() => {}) }, 10)).toBeNull();
    warn.mockRestore();
  });

  it('notices a shader that failed to link', async () => {
    const mat = new THREE.MeshStandardMaterial(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    const renderer = (linked: boolean) => {
      const props = { currentProgram: { program: {} } };
      return { properties: { get: () => props }, getContext: () => ({ isContextLost: () => false, getProgramParameter: () => linked }) } as unknown as THREE.WebGLRenderer;
    };
    expect(programOk(renderer(true), mat)).toBe(true);
    const fail = vi.fn();
    watchShader(mesh, fail);
    (mesh.onAfterRender as (...a: unknown[]) => void)(renderer(false), null, null, null, mat);
    await Promise.resolve();
    expect(fail).toHaveBeenCalledOnce();
  });

  it('can be switched off', () => {
    expect(cabinWanted('?cabin=0')).toBe(false);
    expect(cabinWanted('?quality=high')).toBe(true);
  });

  it('reads compressed geometry', async () => {
    const { glb } = await compressGlb(sample());
    const { meshes, extras } = await readCabinGlb<{ version: number }>(ab(glb));
    expect(extras.version).toBe(1);
    const g = meshes.core;
    expect(g.index!.count).toBe(3);
    expect(g.boundingBox!.max.x).toBeCloseTo(1);
    expect(g.getAttribute('aInfo').getW(0)).toBe(255);
  });

  it('closes every car end and keeps two wheelchair bays in the middle car', () => {
    const L = cabinLayout(consist(3));
    expect(Object.keys(L).every((k) => CABIN_PARTS.includes(k))).toBe(true);
    expect(L.core).toHaveLength(3);
    expect(L.cab).toEqual([{ car: 0, turn: true }, { car: 2, turn: false }]);
    expect(L.end).toHaveLength(4);
    expect(L.chair.map((s) => s.car)).toEqual([1, 1]);
    expect(L.perch).toHaveLength(2);
  });

  it('keeps collision only for the two centre poles of each car', () => {
    expect(cabinPoles(consist(3)).map((z) => +z.toFixed(2))).toEqual([-25.65, -19.95, -2.85, 2.85, 19.95, 25.65]);
  });
});

describe('baked cabins per stock type', () => {
  const six: CabinSpec = {
    ...C951_SPEC, legacy: false, halves: true, scheme: 'inward', poles: [-5.7, 0, 5.7], codes: 24, lod: { near: 1, far: 3 },
    parts: [{ name: 'core', at: 'car' }, { name: 'glass', at: 'car' }, { name: 'perch', at: 'car', cars: 'outer' }, { name: 'chair', at: 'car', cars: 'inner' }, { name: 'end', at: 'end' }, { name: 'cab', at: 'cab' }],
    seats: { core: [[1.2, 5, Math.PI / 2, 1]] },
  };
  const meta = (spec?: CabinSpec, stock?: string) => ({
    version: 1, lmax: 6, pmax: 48, atlas: [1024, 2048], border: 4, rough: [], probes: [[0, 1.3, 0], [0, 1.3, 2.85], [0, 1.3, 9.9]],
    tiles: [[[0, 0, 512], [512, 0, 256], [768, 0, 128], [896, 0, 64], [960, 0, 32]]], art: {}, mats: [[1, 1, 1, 0.5, 0, 0, 0, 0]], names: ['wall'], spec, stock,
  }) as CabinMeta;

  it('knows which types have a cabin and where each lives', () => {
    expect(hasCabin('c951') && hasCabin('r151')).toBe(true);
    expect(hasCabin('c151b') || hasCabin('toString')).toBe(false);
    expect(cabinDir('r151')).toBe('transit/cabin-r151/');
  });

  it('asks for the assets of the requested type', async () => {
    const asked: string[] = [];
    await fetchCabin({ tryRead: async (p) => { asked.push(p); return null; } }, 100, 'r151');
    expect(asked).toEqual(['transit/cabin-r151/cabin.glb']);
  });

  it('accepts only a complete model of the right type', () => {
    const all = Object.fromEntries(specParts(six).map((k) => [k, 1]));
    expect(usable(meta(six, 'r151'), all, 'r151')).toBe(true);
    expect(usable(meta(six, 'r151'), all, 'c951')).toBe(false);
    expect(usable(meta(undefined, 'r151'), all, 'r151')).toBe(false);
    expect(usable(meta(six, 'r151'), { ...all, core_far: undefined }, 'r151')).toBe(false);
    expect(usable(meta(), Object.fromEntries(CABIN_PARTS.map((k) => [k, 1])), 'c951')).toBe(true);
  });

  it('mirrors the two halves of a six-car train', () => {
    const cars = consist(6), L = cabinLayout(cars, six);
    expect(L.chair.map((s) => s.car)).toEqual([2, 3]);
    expect(L.perch.map((s) => s.car)).toEqual([0, 1, 4, 5]);
    expect(L.core.map((s) => s.turn)).toEqual([true, true, true, false, false, false]);
    expect(cabinPoles(cars, six)).toHaveLength(18);
    const S = cabinSeats(cars, six)!;
    expect(S[0].x).toBe(-1.2); expect(S[0].z).toBeCloseTo(cars[0].z - 5);
    expect(S[5].x).toBe(1.2); expect(S[5].z).toBeCloseTo(cars[5].z + 5);
    expect(cabinSeats(cars, { ...six, seats: undefined, endStand: undefined })).toBeNull();
  });

  it('moves standing passengers clear of the C951 perches', () => {
    const cars = consist(3), z = cars[2].z;
    const S = cabinSeats(cars, C951_SPEC, [{ x: -1.1, z: z - 10.4, h: 1, seat: false }, { x: 1.2, z, h: 1, seat: true }, { x: 0.55, z: z + 3, h: 1, seat: false }])!;
    expect(S.map((q) => q.x)).toEqual([-0.75, 1.2, 0.55]);
  });

  it('keeps full detail to the car nearest the camera', () => {
    const zs = consist(6).map((c) => c.z), lod = six.lod!;
    const aboard = cabinDetail(zs, zs[2] + 3, 40, lod);
    expect(aboard.filter((l) => l === 2)).toHaveLength(1);
    expect(aboard[2]).toBe(2);
    expect(aboard.filter((l) => l === 1)).toHaveLength(3);
    expect(cabinDetail(zs, 0, 28, lod).filter(Boolean)).toHaveLength(2);
    expect(cabinDetail(zs, 0, 14, lod).filter(Boolean)).toHaveLength(1);
    expect(cabinDetail(zs, 400, 28, lod).some(Boolean)).toBe(false);
  });

  it('gives each type its own shader and tuning', () => {
    const t = new THREE.Texture(), tx = { light: t, probes: t, art: t }, sh = { uGain: { value: new THREE.Vector4() } } as unknown as Shared;
    const u = { inst: new THREE.Vector4(), env: new CarEnv(), live: t, slots: [[0, 0, 1, 1] as [number, number, number, number]], cars: 6 };
    const a = meta(), b = meta(six, 'r151');
    expect(cabinMaterial(a, tx, sh, u).customProgramCacheKey()).not.toBe(cabinMaterial(b, tx, sh, u).customProgramCacheKey());
    expect(cabinGlass(a, tx, sh, u).customProgramCacheKey()).not.toBe(cabinGlass(b, tx, sh, u).customProgramCacheKey());
    expect(cabinTuning('r151', six)).not.toBe(cabinTuning('c951', C951_SPEC));
  });

  it('counts shared memory once and frees a type with its last user', async () => {
    const freed: string[] = [];
    let loads = 0;
    const R = new Residency<string>(async (id) => { loads++; return id; }, () => ({ bytes: 10, tex: 6 }), (v) => freed.push(v));
    const a = R.acquire('x'), b = R.acquire('x');
    await a.ready;
    expect(loads).toBe(1);
    expect(R.usage()).toEqual({ bytes: 10, tex: 6 });
    a.release(); a.release();
    expect(freed).toEqual([]);
    b.release();
    expect(freed).toEqual(['x']);
    expect(R.usage()).toEqual({ bytes: 0, tex: 0 });
    // released while still loading
    const c = R.acquire('y'); c.release();
    expect(await c.ready).toBeNull();
    expect(freed).toEqual(['x', 'y']);
  });

  it('trims the artwork sheet to the rows in use', () => {
    expect(artHeight({ a: [0, 0, 100, 100], b: [0, 1184, 100, 64] })).toBe(1280);
    // per-car offsets are applied in the coordinates of the full sheet, before the remap
    const t = new THREE.Texture(), tx = { light: t, probes: t, art: t }, sh = { uGain: { value: new THREE.Vector4() } } as unknown as Shared;
    const u = { inst: new THREE.Vector4(), env: new CarEnv(), live: t, slots: [[0, 0, 1, 1] as [number, number, number, number]], cars: 3 };
    const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    cabinMaterial({ ...meta(), artH: 1280 }, tx, sh, u).onBeforeCompile(s, {} as THREE.WebGLRenderer);
    expect(s.vertexShader).toContain(`cUv.y -= vCar * ${(100 / 2048).toFixed(4)}`);
    expect(s.vertexShader).toContain(`-b * ${(64 / 2048).toFixed(4)}`);
  });

  it('pins its look independently of the shared cabin look', () => {
    expect(BAKED_LOOK.glow).toBe(1.0);
    expect(BAKED_LOOK.contact).toBeGreaterThan(0.35);
  });
});
