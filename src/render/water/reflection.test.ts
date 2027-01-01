import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Scene } from 'three';
import type { WebGLRenderer } from 'three';
import { PlanarReflection } from './reflection';

describe('PlanarReflection', () => {
  it('lets go of scanned objects and scans again after forget()', () => {
    const scene = new Scene(), cam = new PerspectiveCamera(), refl = new PlanarReflection();
    const seen: boolean[][] = [];
    const renderer = {
      shadowMap: {}, xr: {}, state: { buffers: { depth: { setMask() {} } } }, autoClear: true,
      getRenderTarget: () => null, setRenderTarget() {},
      render: () => { seen.push(scene.children.map((o) => o.visible)); },
    } as unknown as WebGLRenderer;
    const race = () => { const g = new Group(); g.userData.noReflection = true; scene.add(g); return g; };
    const draw = () => refl.render(renderer, scene, cam, 0, 0.01, [], [], () => false);
    refl.ensureTarget(64, 64, 0);
    const a = race(); draw();
    expect((refl as any).hidden).toHaveLength(0);
    scene.remove(a); refl.forget();
    expect((refl as any).candidates).toHaveLength(0);
    const b = race(); draw();
    expect(seen).toEqual([[false], [false]]);
    expect(b.visible).toBe(true);
  });
});
