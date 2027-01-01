import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SignAtlas, waterFlowMaterial } from '../extras';
import { deferHostLoads, hostLoad } from '../hostload';
import { extendUber, getShaderTier, surfaceAt } from '../material';
import { defineMeta, ringRect } from '../meta';
import { setRangeSwitch } from '../rangeswitch';
import { buildLod, LandmarkInstance, measure, type LandmarkDef } from '../runtime';
import { Offload, type WorkerPort } from './client';
import { pack, recordSigns, unpack, Unsupported } from './pack';

const meta = defineMeta({ id: 'off-test', name: 'T', district: 'cbd', tier: 'standard', origin: [0, 0, 0], bounds: { center: [0, 5, 0], radius: 20 }, height: 10, replaces: [], sources: [{ title: 'none' }], exclusion: [{ ring: ringRect(0, 0, 10, 10) }], colliders: [] });
const slots = [new THREE.Vector4(1, 2, 3, 4)];
const uber = extendUber({ id: 'off-test-x', code: '', uniforms: { u: { value: slots } } });
const flow = waterFlowMaterial({ speed: 2, stretch: 9 });
const def: LandmarkDef = {
  ...meta,
  build: (b) => {
    b.block({ color: 0x888888 }, 0, 0, 0, 4, 4, 4);
    b.block({ color: 0x123456, uber }, 6, 0, 0, 2, 2, 2);
    b.block({ material: flow }, 9, 0, 0, 1, 1, 1);
    b.group('contents:x', [1, 2, 3], () => b.block({ opacity: 0.3 }, 1, 2, 3, 1, 1, 1));
    b.instances([new THREE.Matrix4(), new THREE.Matrix4().makeTranslation(5, 0, 0)], (i) => i.block({ color: 0x445566 }, 0, 0, 0, 1, 1, 1));
  },
};
const trip = (root: THREE.Object3D) => { const { packed, transfer } = pack(root, 0); return structuredClone(packed, { transfer }); };

describe('offloaded builds', () => {
  it('round-trips geometry, materials and surfaces', async () => {
    const { root } = await buildLod(def, 0);
    const before = measure(root), names = root.children.map((c) => c.name);
    const out = unpack(trip(root));
    expect(measure(out)).toEqual(before);
    expect(out.children.map((c) => c.name)).toEqual(names);
    const x = out.getObjectByName('lm-off-test-x') as THREE.Mesh;
    expect(x.material).toBe(uber);
    expect(surfaceAt(x.geometry.attributes.lmInfo.getX(0)).spec.color).toBe(0x123456);
    expect(out.getObjectByName('contents:x')!.position.toArray()).toEqual([1, 2, 3]);
  });

  it('creates extensions the main thread has not seen and keeps their uniforms current', async () => {
    const p = trip((await buildLod(def, 0)).root);
    const rename = (q: typeof p, v: number) => {
      for (const m of q.mats) if (m.k === 'uber') { m.ext.id = 'off-test-new'; m.uniforms = { u: { k: 'a', v: [{ k: 'm', t: 'Vector4', v: [v, 0, 0, 0] }] } }; }
      return (unpack(q).getObjectByName('lm-off-test-x') as THREE.Mesh).material as THREE.Material;
    };
    const m = rename(p, 7);
    const sh = { uniforms: {} as any, vertexShader: '', fragmentShader: '' };
    m.onBeforeCompile(sh as any, null!);
    expect(sh.uniforms.u.value[0].x).toBe(7);
    expect(rename(trip((await buildLod(def, 0)).root), 8)).toBe(m);
    expect(sh.uniforms.u.value[0].x).toBe(8);
  });

  it('binds uniforms owned by the main thread and runs their loader there', async () => {
    const own = { uOn: { value: 0 } };
    let runs = 0;
    const load = hostLoad('off-host', own, async () => { runs++; own.uOn.value = 1; });
    const m = extendUber({ id: 'off-host-x', code: '', uniforms: { ...own } });
    const make = async () => trip((await buildLod({ ...meta, build: async (b) => { await load(); b.block({ color: 0x222222, uber: m }, 0, 0, 0, 1, 1, 1); } }, 0)).root);
    const p = await make();
    expect(runs).toBe(1);
    own.uOn.value = 0;
    expect((unpack(p).getObjectByName('lm-off-host-x') as THREE.Mesh).material).toBe(m);
    const q = await make();
    for (const x of q.mats) if (x.k === 'uber') x.ext.id = 'off-host-new';
    q.loads = ['off-host'];
    const port: WorkerPort = { onmessage: null, onerror: null, terminate() {}, postMessage(j) { queueMicrotask(() => port.onmessage!({ data: { n: j.n, packed: q, stats: { tris: 1, drawCalls: 1, buildMs: 1 } } })); } };
    const built = await new Offload(1, () => port).build(def, 0, 'high', 'medium');
    expect(runs).toBe(3);
    const sh = { uniforms: {} as any, vertexShader: '', fragmentShader: '' };
    ((built!.root.getObjectByName('lm-off-host-x') as THREE.Mesh).material as THREE.Material).onBeforeCompile(sh as any, null!);
    expect(sh.uniforms.uOn).toBe(own.uOn);
    deferHostLoads();
    await load();
    expect(runs).toBe(3);
    expect((await make()).loads).toEqual(['off-host']);
  });

  it('carries fitted signs, sign lines and edited sign settings', async () => {
    const signDef: LandmarkDef = { ...meta, build: (b) => {
      const a = SignAtlas.create([{ text: 'AB', heightM: 1 }, { text: 'ABCD', heightM: 1 }])!;
      a.material.roughness = 0.9; a.material.metalness = 1; a.material.alphaTest = 0.3;
      a.place(0, 5, 2, 0, Math.PI, 100, { squeeze: 0.5, lift: 0.5 });
      a.line({ signs: [0, 1], at: [0, 10, 0], along: [1, 0], face: [0, 1], max: 4, gap: 0.5 });
      b.add(a.mesh());
    } };
    const create = SignAtlas.create;
    recordSigns();
    const p = trip((await buildLod(signDef, 0)).root);
    SignAtlas.create = create;
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 50 }) : () => {}), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    try {
      const here = (await buildLod(signDef, 0)).root.getObjectByName('signs') as THREE.Mesh;
      const there = unpack(p).getObjectByName('signs') as THREE.Mesh;
      const pos = there.geometry.attributes.position;
      expect(Array.from(pos.array)).toEqual(Array.from(here.geometry.attributes.position.array));
      expect((there.material as THREE.MeshStandardMaterial).metalness).toBe(1);
      expect((there.material as THREE.MeshStandardMaterial).roughness).toBe(0.9);
      expect((there.material as THREE.MeshStandardMaterial).alphaTest).toBe(0.3);
      // Cell 116 x 128: 1.27 m wide at 1.4 m, halved, and raised by a quarter of its height.
      const h = pos.getY(2) - pos.getY(0);
      expect(pos.getX(1) - pos.getX(0)).toBeCloseTo((h * 116) / 128 / 2, 4);
      expect((pos.getY(0) + pos.getY(2)) / 2).toBeCloseTo(2 + h / 4, 4);
      expect(pos.getX(6)).toBeCloseTo(-2, 4);
      expect(pos.getX(13)).toBeCloseTo(2, 4);
    } finally { vi.unstubAllGlobals(); }
  });

  it('carries range switches', async () => {
    const { root } = await buildLod({ ...meta, build: (b) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); m.name = 'sw';
      setRangeSwitch(m, { origin: [0, 0, 0], points: [[0, 0]], reach: 10, near: [6, 30], far: [0, 6] }); b.add(m);
    } }, 0);
    const m = unpack(trip(root)).getObjectByName('sw') as THREE.Mesh, cam = new THREE.PerspectiveCamera();
    const at = (x: number) => { cam.position.x = x; cam.updateMatrixWorld(); (m.onBeforeRender as any)(null, null, cam); return m.geometry.drawRange.start; };
    expect(at(50)).toBe(0);
    expect(at(5)).toBe(6);
    (m.onBeforeShadow as any)();
    expect(m.geometry.drawRange.count).toBe(6);
  });

  it('refuses what cannot cross threads', async () => {
    const { root } = await buildLod({ ...meta, build: (b) => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); m.onBeforeRender = () => {}; b.add(m); } }, 0);
    expect(() => pack(root, 0)).toThrow(Unsupported);
    const p = trip((await buildLod(def, 0)).root);
    slots[0].x = 99;
    expect(() => unpack(p)).toThrow(Unsupported);
    slots[0].x = 1;
  });

  it('adopts a build prepared ahead', async () => {
    const packed = trip((await buildLod(def, 0)).root), sent: number[] = [], seen: string[] = [];
    const port: WorkerPort = { onmessage: null, onerror: null, terminate() {}, postMessage(j) {
      sent.push(j.n);
      queueMicrotask(() => port.onmessage!({ data: j.id === def.id ? { n: j.n, packed, stats: { tris: 1, drawCalls: 1, buildMs: 1 }, bakes: ['b'] } : { n: j.n, error: 'loads a glb', glb: 'g.glb' } }));
    } };
    const off = new Offload(1, () => port), hooks = { bakes: (_i: string, _l: number, p: string[]) => seen.push(...p), glb: (_i: string, f: string) => seen.push(f) };
    off.prepare(def.id, 0, 'high', 'medium', getShaderTier(), hooks);
    off.prepare('other', 0, 'high', 'medium', getShaderTier(), hooks);
    expect(await off.build(def, 0, 'high', 'medium')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 0));
    expect(sent.length).toBe(2);
    expect(seen).toEqual(['b', 'g.glb']);
    expect(off.handles({ ...def, id: 'other' })).toBe(false);
  });

  it('falls back to the main thread and remembers it', async () => {
    let sent = 0;
    const port: WorkerPort = { onmessage: null, onerror: null, terminate() {}, postMessage(j) { sent++; queueMicrotask(() => port.onmessage!({ data: { n: j.n, error: 'nope' } })); } };
    const off = new Offload(1, () => port), i = new LandmarkInstance(def);
    i.offload = (d, l, q, t) => off.build(d, l, q, t);
    await i.ensure(0); await i.ensure(1);
    expect(i.levels[1]).toBeTruthy();
    expect(sent).toBe(1);
    expect(off.stats.fallback['off-test']).toBe('nope');
  });
});
