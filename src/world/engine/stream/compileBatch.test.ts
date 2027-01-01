import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CompileBatch } from './compileBatch';

function fake() {
  const props = new Map<THREE.Material, any>(), list = { opaque: [] as any[], transparent: [] as any[] };
  const log: string[] = [], compiled: { lights: number; fog: boolean; offscreen: boolean; mats: string[] }[] = [];
  const target: unknown = null;
  const r: any = {
    info: { programs: [] as any[] }, clippingPlanes: [], localClippingEnabled: false, toneMapping: THREE.NoToneMapping,
    properties: { get: (m: THREE.Material) => props.get(m) ?? (props.set(m, {}), props.get(m)) },
    renderLists: { get: () => list },
    shadowMap: { render: () => log.push('shadow') },
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material) => { log.push('draw ' + m.name); const p = r.properties.get(m); p.currentProgram ??= {}; p.__version = m.version; },
    render: (s: THREE.Scene, c: THREE.Camera) => { r.shadowMap.render([], s, c); for (const i of list.opaque) r.renderBufferDirect(c, s, i.geometry, i.material, i.object, null); },
    compile: (root: THREE.Object3D, _c: unknown, s: THREE.Scene) => {
      const rec = { lights: 0, fog: !!s.fog, offscreen: !!target, mats: [] as string[] };
      s.traverseVisible(() => rec.lights++);
      root.traverse((o: any) => {
        const q = {}; r.info.programs.push(q);
        Object.assign(r.properties.get(o.material), { currentProgram: q, programs: new Map([['k', q]]), lightsStateVersion: 3 });
        rec.mats.push(o.material.name);
      });
      compiled.push(rec); log.push('compile');
    },
  };
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  scene.fog = new THREE.Fog(0, 1, 10); scene.add(new THREE.DirectionalLight());
  const add = (name: string) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name }));
    list.opaque.push({ object: o, geometry: o.geometry, material: o.material, group: null });
    return o;
  };
  return { r, scene, cam, add, log, compiled };
}

describe('CompileBatch', () => {
  it('starts all new programs of a pass before drawing', () => {
    const f = fake(), b = new CompileBatch(f.r, f.scene);
    const a = f.add('a'); f.add('b');
    f.r.render(f.scene, f.cam);
    expect(f.log).toEqual(['compile', 'shadow', 'draw a', 'draw b']);
    expect(f.compiled).toEqual([{ lights: 1, fog: true, offscreen: false, mats: ['a', 'b'] }]);
    expect(f.r.properties.get(a.material).lightsStateVersion).toBe(-1);
    f.add('c'); f.r.render(f.scene, f.cam);
    expect(b.batches).toBe(1);
  });

  it('leaves out draws that a pass filters', () => {
    const f = fake(); new CompileBatch(f.r, f.scene);
    f.add('a'); f.add('b'); f.add('skip');
    const inner = f.r.renderBufferDirect;
    f.r.renderBufferDirect = (...x: any[]) => { if (x[3].name !== 'skip') inner(...x); };
    f.r.render(f.scene, f.cam);
    expect(f.compiled[0].mats).toEqual(['a', 'b']);
  });
});
