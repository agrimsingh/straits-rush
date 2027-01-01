import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlanarReflection } from '../../../render/water/reflection';
import { mirrorGeometry, mirrorProxy, trimIndices, unmirror } from './mirror';

describe('hero reflection proxy', () => {
  it('drops small triangles and keeps the shared vertices', () => {
    const g = new THREE.BufferGeometry(), pos = new THREE.Float32BufferAttribute([0, 0, 0, 2, 0, 0, 0, 2, 0, 0.1, 0, 0, 0, 0.1, 0], 3);
    g.setAttribute('position', pos); g.setIndex([0, 3, 4, 0, 1, 2]);
    expect([...trimIndices(pos.array, g.index!.array)]).toEqual([0, 1, 2]);
    const m = mirrorGeometry(g)!;
    expect(m.geo.attributes.position).toBe(pos);
    m.dispose();
    expect(m.geo.attributes.position).toBeUndefined();
    g.setIndex([0, 1, 2]);
    expect(mirrorGeometry(g)).toBeNull();
  });
  it('draws the stand-in only inside the water reflection', () => {
    const near = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), far = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    near.receiveShadow = true;
    let target: THREE.WebGLRenderTarget | null = null;
    const drawn: number[][] = [];
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
    const renderer = {
      shadowMap: {}, xr: {}, state: { buffers: { depth: { setMask() {} } } }, autoClear: true,
      getRenderTarget: () => target, setRenderTarget(t: THREE.WebGLRenderTarget | null) { target = t; },
      render(_s: THREE.Scene, c: THREE.Camera) {
        culled.push(!proxy.intersectsFrustum(all));
        drawn.push([near, proxy].map((m) => {
          const a = [renderer, scene, c, m.geometry, m.material, null] as unknown as Parameters<THREE.Object3D['onBeforeRender']>;
          m.onBeforeRender(...a); const n = m.geometry.drawRange.count; m.onAfterRender(...a); return n;
        }));
      },
    } as unknown as THREE.WebGLRenderer;
    const all = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(-9, 9, 9, -9, -9, 9)), culled: boolean[] = [];
    const proxy = mirrorProxy(near, far.geometry, new THREE.Vector3(), renderer);
    expect(proxy.receiveShadow).toBe(true);
    const refl = new PlanarReflection(); refl.ensureTarget(64, 64, 0);
    refl.render(renderer, scene, cam, 0, 0.01, [], [], () => false);
    renderer.render(scene, cam);
    unmirror(near); refl.render(renderer, scene, cam, 0, 0.01, [], [], () => false);
    expect(drawn).toEqual([[0, Infinity], [Infinity, 0], [Infinity, Infinity]]);
    expect(culled).toEqual([false, true, false]);
    expect(far.geometry.drawRange.count).toBe(Infinity);
  });
});
