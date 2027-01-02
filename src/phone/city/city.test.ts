import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { RaceSession, WorldContext } from '../../core/world-types';
import citySystem, { hasCity } from './city.phone';
import { STRIDE, TREE_STRIDE, TREE_TRIS, chunkBytes, decodeMesh, decodeTrees, encodeChunk, inflateCity, packCity, parseCity, streamCity, type ChunkInfo, type CityHeader } from './format';
import { cityMaterials, fallbackLook, type CityTextures } from './materials';
import { CityScene } from './scene';

function fixture() {
  const solid: ChunkInfo = { kind: 'solid', o: [100, 0, 200], q: 0.5, s: [105, 5, 200, 8], n: 3, i: 3, at: 0 };
  const data = new ArrayBuffer(3 * STRIDE), u16 = new Uint16Array(data), i8 = new Int8Array(data), u8 = new Uint8Array(data);
  [[0, 0, 0], [20, 0, 0], [0, 65000, 4]].forEach((p, k) => {
    u16.set([...p, 7], k * 10); i8.set([0, 0, -127, 100], k * 20 + 8); u16.set([k * 300, 512], k * 10 + 6); u8.set([200, 100, 50, 0x93], k * 20 + 16);
  });
  const trees: ChunkInfo = { kind: 'trees', o: [0, 0, 0], q: 1, s: [0, 0, 0, 10], n: 1, i: 0, at: chunkBytes(solid), far: 100 };
  const td = new ArrayBuffer(TREE_STRIDE); new Uint16Array(td).set([1, 2, 3, 900]); new Uint8Array(td).set([4, 128, 80, 255], 8);
  const body = new Uint8Array(trees.at + chunkBytes(trees));
  encodeChunk(body, solid, data, Uint16Array.of(0, 2, 1)); encodeChunk(body, trees, td, null);
  const header: CityHeader = { v: 1, track: 'river-run', ground: [0, 0, 100, 100], far: [0, 0, 1000, 1000], waterY: 1, clear: [], chunks: [solid, trees], stats: { bytes: body.length } };
  const z = gzipSync(packCity(header, body));
  return z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer;
}
const textures = () => Object.fromEntries(['facade', 'mask', 'trees', 'detail', 'near', 'far', 'light'].map((k) => [k, new THREE.Texture()])) as unknown as CityTextures;

describe('phone city', () => {
  it('round-trips quantised vertices and instances', async () => {
    const d = parseCity(await inflateCity(fixture()));
    const m = decodeMesh(d.body, d.header.chunks[0]);
    expect([...m.pos.slice(8)]).toEqual([0, 65000, 4, 7]);
    expect([...m.nrm.slice(0, 4)]).toEqual([0, 0, -127, 100]);
    expect([...m.uv.slice(4)]).toEqual([600, 512]);
    expect([...m.col.slice(0, 4)]).toEqual([200, 100, 50, 0x93]);
    expect([...m.index]).toEqual([0, 2, 1]);
    const t = decodeTrees(d.body, d.header.chunks[1]);
    expect([...t.pos]).toEqual([1, 2, 3, 900]); expect([...t.info]).toEqual([4, 128, 80, 255]);
  });

  it('streams chunks one at a time', async () => {
    const whole = parseCity(await inflateCity(fixture())), seen: number[] = [];
    let track = '';
    await streamCity(fixture(), (h) => { track = h.track; }, (c, body) => {
      const o = whole.header.chunks[seen.length];
      expect([...body.subarray(0, chunkBytes(c))]).toEqual([...whole.body.subarray(o.at, o.at + chunkBytes(o))]);
      seen.push(c.at);
    });
    expect(track).toBe('river-run'); expect(seen).toEqual([0, 0]);
  });

  it('places chunks in the world, culls them and frees uploaded arrays', async () => {
    const s = new CityScene(parseCity(await inflateCity(fixture())), fallbackLook(), textures());
    const [solid, trees] = s.root.children as THREE.Mesh[];
    s.root.updateMatrixWorld(true);
    const c = solid.geometry.boundingSphere!.clone().applyMatrix4(solid.matrixWorld);
    expect(c.center.toArray()).toEqual([105, 5, 200]); expect(c.radius).toBeCloseTo(8);
    s.update(new THREE.Vector3(500, 0, 0)); expect(trees.visible).toBe(false);
    s.update(new THREE.Vector3(50, 0, 0)); expect(trees.visible).toBe(true);
    const cam = new THREE.PerspectiveCamera(60, 1, 1, 1000); cam.position.set(105, 5, 300); cam.lookAt(105, 5, 200); cam.updateMatrixWorld();
    expect(s.measure(cam).draws).toBeGreaterThanOrEqual(1);
    cam.lookAt(105, 5, 400); cam.updateMatrixWorld();
    expect(s.measure(cam).draws).toBe(0);
    const a = solid.geometry.getAttribute('aPos') as THREE.BufferAttribute;
    a.onUploadCallback();
    expect(a.array.length).toBe(0); expect(a.count).toBe(3);
    s.dispose(); expect(s.root.children.length).toBe(0);
  });

  it('swaps the farthest detail for its stand-ins when a view is over budget', async () => {
    const d = parseCity(await inflateCity(fixture()));
    const s = new CityScene({ header: d.header, body: new Uint8Array(0) }, fallbackLook(), textures());
    const base = d.header.chunks[0];
    for (const z of [250, 100]) {
      const at = { ...base, s: [105, 5, z, 8] as ChunkInfo['s'] };
      s.push({ ...at, far: 500 }, d.body); s.push({ ...at, far: 500 }, d.body); s.push({ ...at, from: 500 }, d.body);
    }
    const cam = new THREE.PerspectiveCamera(60, 1, 1, 1000); cam.position.set(105, 5, 300); cam.lookAt(105, 5, 0);
    const shown = () => s.root.children.map((c) => c.visible);
    s.update(cam.position, cam, 4); expect(shown()).toEqual([true, true, false, true, true, false]);
    s.update(cam.position, cam, 3); expect(shown()).toEqual([true, true, false, false, false, true]);
    s.push({ ...d.header.chunks[1], lod: 'near' }, d.body); s.push({ ...d.header.chunks[1], lod: 'bush' }, d.body); s.push(d.header.chunks[1], d.body);
    expect(s.root.children.slice(6).map((c) => (c as THREE.Mesh).geometry.index!.count / 3)).toEqual([TREE_TRIS.near, TREE_TRIS.bush, TREE_TRIS.far]);
    s.dispose();
  });

  it('keeps the shader lines the look system hooks into', () => {
    const f = cityMaterials(fallbackLook(), textures(), [0, 0, 1, 1], [0, 0, 1, 1]).solid.fragmentShader;
    for (const a of ['vec3 col = alb * (amb * ao + sunLight() * ndl * vis * mix(0.6, 1.0, ao));', 'col += alb * fill * uGain.w * uNight * mix(0.5, 1.0, ao);', 'vec2 atlasUv(vec2 f)', 'flat varying vec4 vTile; flat varying vec4 vInfo;']) expect(f).toContain(a);
  });

  it('loads per race and releases everything afterwards', async () => {
    const live = new Map<string, number>();
    const hold = (p: string) => live.set(p, (live.get(p) ?? 0) + 1);
    const ctx = {
      params: { raw: new URLSearchParams() }, services: { provide() {}, get() {} },
      env: { night: 0, sunDir: { x: 0.3, y: 0.9, z: 0.1 } }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), cityRoot: new THREE.Group(),
      assets: { binary: async (p: string) => { hold(p); return fixture(); }, texture: async (p: string) => { hold(p); return new THREE.Texture(); }, release: (p: string) => live.set(p, (live.get(p) ?? 0) - 1) },
    } as unknown as WorldContext;
    const race = (id: string) => ({ track: { def: { id } } }) as unknown as RaceSession;
    const sys = citySystem();
    expect(hasCity('greybox')).toBe(false);
    await sys.onRaceStart!(race('greybox'), ctx);
    expect(ctx.cityRoot.children.length).toBe(0);
    for (let i = 0; i < 2; i++) {
      await sys.onRaceStart!(race('river-run'), ctx);
      expect(ctx.cityRoot.children.length).toBe(1);
      sys.onRaceEnd!(race('river-run'), ctx);
      expect(ctx.cityRoot.children.length).toBe(0);
      expect([...live.values()].every((v) => v === 0)).toBe(true);
    }
    // a race that ends while loading leaves nothing behind
    const p = sys.onRaceStart!(race('river-run'), ctx);
    sys.onRaceEnd!(race('river-run'), ctx);
    await p;
    expect(ctx.cityRoot.children.length).toBe(0);
    expect([...live.values()].every((v) => v === 0)).toBe(true);
  });
});
