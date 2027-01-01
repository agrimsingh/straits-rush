import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DAY_RATIO, DayShadows, dayShadowsOn, splitSun } from './dayShadow';
import { defaultAnchors } from './proxies';
import { renderKernel, setRenderLive } from './renderBridge';
import { FOOT_N, bakeFootprint } from './shadowFootprint';
import { dimFor, readRoad, readRow, shown, toneShape } from './shadowMeter';

const caster = () => {
  const root = new THREE.Group(), mesh = new THREE.Mesh();
  mesh.castShadow = true; root.add(mesh);
  return { mesh, v: { root, casters: [mesh], anchors: defaultAnchors(), racer: null, state: { steer: 0, speed01: 0 } } };
};
const texel = (d: Uint8Array, i: number, j: number, c: number) => d[(j * FOOT_N + i) * 4 + c];

describe('contact shadows', () => {
  afterEach(() => setRenderLive(false));

  it('separates the sun from other lights', () => {
    const src = splitSun(THREE.ShaderChunk.lights_fragment_begin);
    expect(src.match(/csSun \+=/g)).toHaveLength(2);
  });

  it('hides karts that are off or high in the air', () => {
    const s = new DayShadows(1), m = new THREE.Matrix4(), out = new THREE.Matrix4();
    s.frame();
    s.set(0, m, 0, true); s.mesh.getMatrixAt(0, out); expect(out.equals(m)).toBe(true);
    s.set(0, m, 3, true); s.mesh.getMatrixAt(0, out); expect(out.elements[0]).toBe(0);
    s.set(0, m, 0, false); s.mesh.getMatrixAt(0, out); expect(out.elements[0]).toBe(0);
    s.dispose();
  });

  it('applies only in daylight', () => {
    expect(dayShadowsOn({ night: 0, sunDir: { y: 0.6 } })).toBe(true);
    expect(dayShadowsOn({ night: 0, sunDir: { y: 0.1 } })).toBe(false);
    expect(dayShadowsOn({ night: 0.6, sunDir: { y: -0.03 } })).toBe(false);
  });

  it.runIf(!!renderKernel)('places the footprint of a kart in the scene', () => {
    setRenderLive(true);
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight();
    sun.name = 'sr-sun'; scene.add(sun);
    const s = new DayShadows(1, { scene }), a = caster();
    s.frame(); s.set(0, new THREE.Matrix4(), 0, true, a.v, 5); s.flush();
    expect(s.mesh.geometry.attributes.aCsA.getX(0)).toBe(1);
    s.dispose();
  });

  it('dims scene light to a displayed ratio', () => {
    const L = toneShape(-0.3, 1, 1), k = dimFor(0.15, DAY_RATIO, 1, L);
    expect(shown(0.15, 1, L) / shown(0.15 * k, 1, L)).toBeCloseTo(DAY_RATIO, 1);
    expect(readRoad(new Float32Array(640 * 4).fill(0.5))).toBeCloseTo(0.5, 3);
  });

  it('bakes occlusion and an outline from kart geometry', () => {
    const kart = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 1.8, 8, 2, 16));
    body.position.y = 0.3; kart.add(body);
    const { data } = bakeFootprint(kart, defaultAnchors());
    expect(texel(data, 32, 32, 0)).toBeGreaterThan(texel(data, 32, 54, 0));
    expect(texel(data, 32, 54, 1)).toBeGreaterThan(texel(data, 32, 62, 1));
    expect(texel(data, 32, 32, 2)).toBeLessThan(64);
    expect(texel(data, 50, 32, 2)).toBeGreaterThan(64);
  });

  it('reads fill light from the receiver mask', () => {
    const px = new Float32Array(640 * 4);
    for (let i = 0; i < px.length; i += 4) px.set([1, 1, 1, 1 - (0.25 + 0.3 * 0.75)], i);
    const r = readRow(px, false, 0.3)!;
    expect(r.fill).toBeCloseTo(0.25, 3);
    expect(r.share).toBeCloseTo(0.25, 3);
    expect(readRow(new Float32Array(640 * 4), false, 0.3)).toBeNull();
  });
});
