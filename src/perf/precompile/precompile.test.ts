import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { parseParams } from '../../core/params';
import { PrewarmHub, prewarm, prewarmBlock } from './index';
import { WarmQueue, withTimeout } from './queue';
import { collectVariants, type Drawable, objectFlags, propsFlags, SceneScanner, shadowKinds } from './variants';
import { GlBackend } from './glBackend';
import { isEmpty, lendStandIn } from './standIn';
import { findOwners } from './blame';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const box = () => new THREE.BoxGeometry();

describe('registry', () => {
  it('queues requests made before start without blocking', async () => {
    const hub = new PrewarmHub(true), o = new THREE.Group(), got: unknown[] = [];
    expect((await hub.prewarm(o)).status).toBe('queued');
    const off = hub.register('a', () => o);
    hub.attach({ prewarm: async (x) => { got.push(x); return { status: 'done', variants: 1, programs: 1, ms: 0 }; }, added: (id) => got.push(id) });
    hub.register('b', () => null);
    expect(got).toEqual([o, 'b']);
    off();
    expect([...hub.factories.keys()]).toEqual(['b']);
    hub.detach();
    expect((await hub.prewarm(o)).status).toBe('skipped');
    expect((await prewarm(o)).status).toBe('skipped'); // no DOM in Node
  });

  it('is off in capture and with prewarm=0', () => {
    const b = (q: string) => prewarmBlock({ params: parseParams(q) });
    expect([b(''), b('prewarm=0'), b('capture=1'), b('manual=1')]).toEqual([null, 'prewarm=0', 'capture', 'capture']);
  });
});

describe('variants', () => {
  it('separates instanced, skinned, hidden and shadow variants', () => {
    const m = new THREE.MeshStandardMaterial(), g = box(), root = new THREE.Group();
    const a = new THREE.Mesh(g, m), dup = new THREE.Mesh(g, m), inst = new THREE.InstancedMesh(g, m, 2), col = new THREE.InstancedMesh(g, m, 2), sk = new THREE.SkinnedMesh(g, m);
    col.setColorAt(0, new THREE.Color());
    const hidden = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); hidden.visible = false;
    const skip = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); skip.userData.noPrewarm = true;
    a.castShadow = dup.castShadow = inst.castShadow = sk.castShadow = true;
    root.add(a, dup, inst, col, sk, hidden, skip);
    const all = collectVariants(root, { hidden: true, shadows: ['depth'] });
    expect(all.filter((v) => !v.shadow)).toHaveLength(5);
    expect(all.filter((v) => v.shadow)).toHaveLength(3);
    expect(collectVariants(root, { hidden: false, shadows: [] })).toHaveLength(4);
  });

  it('round-trips flags and classifies casters', () => {
    const m = new THREE.MeshStandardMaterial(), i = new THREE.InstancedMesh(box(), m, 1);
    i.setColorAt(0, new THREE.Color());
    expect(propsFlags({ instancing: true, instancingColor: true })).toBe(objectFlags(i as any, m));
    const d = new THREE.DirectionalLight(), p = new THREE.PointLight(), s = new THREE.SpotLight();
    d.castShadow = p.castShadow = s.castShadow = true;
    expect(shadowKinds([d, p, s])).toEqual(['depth', 'distance']);
  });

  it('finds new subtrees incrementally', () => {
    const root = new THREE.Scene(), grp = new THREE.Group();
    root.add(grp);
    for (let i = 0; i < 20; i++) grp.add(new THREE.Object3D());
    const sc = new SceneScanner(root), seen: THREE.Object3D[] = [];
    sc.mark(root);
    const n = new THREE.Group(); n.add(new THREE.Object3D()); grp.add(n);
    for (let i = 0; i < 10; i++) sc.step(5, (o) => seen.push(o));
    expect(seen).toEqual([n]);
    const mesh = new THREE.Mesh(box(), new THREE.MeshBasicMaterial());
    grp.add(mesh); sc.mark(mesh); seen.length = 0;
    mesh.material = new THREE.MeshStandardMaterial() as any;
    for (let i = 0; i < 10; i++) sc.step(5, (o) => seen.push(o));
    expect(seen).toEqual([mesh]);
  });
});

describe('queue', () => {
  it('slices work, limits concurrency and prioritises urgent jobs', async () => {
    let clock = 0, live = 0, peak = 0;
    const order: number[] = [];
    const q = new WarmQueue<number>({ issue: async (b) => { clock += 3 * b.length; live++; peak = Math.max(peak, live); order.push(...b); await tick(1); live--; } }, { sliceMs: 2, maxInflight: 2, batchTimeoutMs: 1000, now: () => clock });
    const a = q.add([1, 2, 3, 4]);
    const b = q.add([9], true);
    await Promise.all([a, b]);
    expect(order).toEqual([9, 1, 2, 3, 4]);
    expect(peak).toBeLessThanOrEqual(2);
    expect(q.maxSliceMs).toBe(3);
    expect(await q.idle(10)).toBe(true);
  });

  it('survives throwing and hanging batches', async () => {
    const q = new WarmQueue<number>({ issue: (b) => { if (b[0] === 1) throw new Error('x'); return new Promise(() => {}); } }, { sliceMs: 1, maxInflight: 1, batchTimeoutMs: 20 });
    await q.add([1]);
    void q.add([2]);
    expect(await withTimeout<unknown>(q.idle(1000), 5, () => 'late')).toBe('late');
    expect(await q.idle(500)).toBe(true);
    expect(q.errors).toBe(1);
  });
});

describe('GlBackend', () => {
  it('compiles with the pipeline state, restores everything and pins programs', async () => {
    const calls: any[] = [], props = new Map<any, any>();
    let target: unknown = null;
    const r: any = {
      toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.SRGBColorSpace, shadowMap: { enabled: true, type: THREE.PCFShadowMap },
      extensions: { has: () => false }, info: { programs: [] as any[] },
      properties: { get: (m: any) => props.get(m) ?? (props.set(m, {}), props.get(m)) },
      getRenderTarget: () => target, setRenderTarget: (t: unknown) => { target = t; }, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
      compileAsync: async (root: THREE.Object3D, _c: unknown, scene: THREE.Scene) => {
        const lights: unknown[] = []; scene.traverseVisible((o: any) => o.isLight && lights.push(o));
        root.traverse((o: any) => {
          const p = { id: r.info.programs.length, usedTimes: 1 }; r.info.programs.push(p);
          r.properties.get(o.material).currentProgram = p;
          calls.push({ target: !!target, tm: r.toneMapping, type: o.material.type, inst: !!o.isInstancedMesh, lights: lights.length, fog: !!scene.fog, side: o.material.side });
        });
      },
    };
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), mat = new THREE.MeshStandardMaterial();
    scene.fog = new THREE.Fog(0, 1, 10); sun.castShadow = true; scene.add(sun);
    const mesh = new THREE.InstancedMesh(box(), mat, 1); mesh.castShadow = true;
    const gl = new GlBackend(r, scene, () => new THREE.PerspectiveCamera());
    gl.warmDraw = false;
    gl.output = { offscreen: true, toneMapping: THREE.NoToneMapping };
    gl.scanLights();
    await gl.issue(collectVariants(mesh, { hidden: true, shadows: ['depth'] }));
    expect(calls).toEqual([
      { target: true, tm: THREE.NoToneMapping, type: 'MeshStandardMaterial', inst: true, lights: 1, fog: true, side: THREE.FrontSide },
      { target: true, tm: THREE.NoToneMapping, type: 'MeshDepthMaterial', inst: true, lights: 1, fog: false, side: THREE.BackSide },
    ]);
    expect([target, r.toneMapping, mesh.material, Object.hasOwn(scene, 'traverseVisible')]).toEqual([null, THREE.ACESFilmicToneMapping, mat, false]);
    expect(r.info.programs.map((p: any) => p.usedTimes)).toEqual([2, 2]);

    const drawn: unknown[] = [];
    gl.warmDraw = true; gl.held = [];
    (gl as any).drawOnce = (items: { o: unknown }[]) => { drawn.push(...items.map((i) => i.o)); return false; };
    const gone = new THREE.Mesh(box(), new THREE.MeshBasicMaterial());
    await gl.issue(collectVariants(new THREE.Group().add(mesh, gone), { hidden: true, shadows: [] }));
    expect(drawn).toEqual([]);
    await gl.releaseDraws((o) => o === mesh);
    expect(drawn).toEqual([mesh]);
    expect(gl.held).toBeNull();

    const groups: number[] = [];
    let open = 0, most = 0;
    gl.drawGroup = 4;
    (gl as any).drawOnce = (items: unknown[]) => { groups.push(items.length); return true; };
    (gl as any).fence = async () => { most = Math.max(most, ++open); await new Promise((ok) => setTimeout(ok, 1)); open--; };
    const many = () => Array.from({ length: 6 }, () => ({ o: mesh, m: mat }));
    gl.held = many();
    await Promise.all([gl.releaseDraws(), (gl as any).warm(many())]);
    expect(groups).toEqual([4, 4, 4]);
    expect(most).toBe(1);
  });
});


describe('empty geometry and diagnostics', () => {
  const attr = (n: number, k: number) => new THREE.Float32BufferAttribute(new Float32Array(n * k), k);
  it('lends a one-primitive stand-in and restores the original', () => {
    const g = new THREE.BufferGeometry().setAttribute('position', attr(10, 3)).setAttribute('aCol', attr(10, 4));
    g.setDrawRange(0, 0);
    const p = new THREE.Points(g, new THREE.PointsMaterial()) as unknown as Drawable;
    expect(isEmpty(p)).toBe(true);
    const undo = lendStandIn(p, new THREE.PerspectiveCamera());
    expect(p.geometry.attributes.aCol.itemSize).toBe(4);
    expect(p.geometry.drawRange.count).toBeGreaterThan(0);
    undo();
    expect([p.geometry, g.drawRange.count]).toEqual([g, 0]);
    const none = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', attr(0, 3)));
    expect([isEmpty(none as any), isEmpty(new THREE.Mesh(box()) as any), isEmpty(new THREE.Mesh(new THREE.BufferGeometry()) as any)]).toEqual([true, false, false]);
    const im = new THREE.InstancedMesh(box(), new THREE.MeshBasicMaterial(), 4); im.count = 0;
    expect(isEmpty(im as any)).toBe(true);
    const back = lendStandIn(im as any, new THREE.PerspectiveCamera());
    expect(im.count).toBe(1); back(); expect(im.count).toBe(0);
  });

  it('includes declared alternate materials', () => {
    const m = new THREE.Mesh(box(), new THREE.MeshBasicMaterial());
    m.userData.prewarmMaterials = [new THREE.MeshStandardMaterial()];
    expect(collectVariants(m, { hidden: true, shadows: [] })).toHaveLength(2);
  });

  it('names the owner of a late program', () => {
    const root = new THREE.Scene(), g = new THREE.Group(), mat = new THREE.ShaderMaterial({ uniforms: { uRect: { value: 0 } } });
    const o = new THREE.Mesh(box(), mat); g.name = 'pool'; o.name = 'sparks'; g.add(o); root.add(g);
    const found = new Map();
    findOwners(root, new Set([7]), () => ({ programs: new Map([['k', { id: 7 }]]) }), found);
    expect(found.get(7)).toEqual({ object: 'pool/sparks', material: 'ShaderMaterial(uRect)' });
  });
});
