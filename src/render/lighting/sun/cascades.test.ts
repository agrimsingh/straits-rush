import { nightShadowWeight } from './index';
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { CascadedSunShadow } from './cascades';

describe('shadow cascades', () => {
  it('snaps to whole texels as the camera moves', () => {
    const light = new SunLight();
    light.position.set(0.5, 0.8, 0.3).normalize();
    light.updateMatrixWorld();
    const cam = new PerspectiveCamera(60, 16 / 9, 0.4, 8000);
    const sh = new CascadedSunShadow();
    sh.mapSize.setScalar(1536);
    const probe = (x: number) => {
      cam.position.set(x, 6, 0); cam.lookAt(x, 6, -10);
      sh.updateMatrices(light, cam);
      return new Vector3(0, 4, -5).applyMatrix4(sh.getMatrix(0));
    };
    const a = probe(0), b = probe(0.37);
    const px = (b.x - a.x) * sh.mapSize.x * 2, py = (b.y - a.y) * sh.mapSize.y * 2;
    expect(Math.abs(px - Math.round(px))).toBeLessThan(0.01);
    expect(Math.abs(py - Math.round(py))).toBeLessThan(0.01);
  });
});

describe('staggered shadows', () => {
  it('redraws at most two cascades in steady state and all after a cut', () => {
    const light = new SunLight();
    light.position.set(0.5, 0.8, 0.3).normalize();
    light.updateMatrixWorld();
    const cam = new PerspectiveCamera(60, 16 / 9, 0.4, 8000);
    const sh = new CascadedSunShadow();
    sh.mapSize.setScalar(1024);
    const pass = () => { sh.beginPass(light, cam); const n = sh.getViewportCount(); sh.endPass(); return n; };
    expect(pass()).toBe(4);
    for (let i = 0; i < 64; i++) expect(pass()).toBeLessThanOrEqual(2);
    expect(sh.stats.refreshes[0]).toBe(65);
    expect(sh.stats.refreshes[3]).toBeGreaterThan(4);
    expect(sh.stats.refreshes[3]).toBeLessThan(sh.stats.refreshes[1]!);
    expect(sh.getViewportCount()).toBe(4);
    cam.position.set(500, 0, 0);
    expect(pass()).toBe(4);
  });

  it('drops small casters from far cascades', () => {
    const light = new SunLight();
    light.position.set(0.3, 0.9, 0.2).normalize();
    light.updateMatrixWorld();
    const cam = new PerspectiveCamera(60, 1, 0.4, 8000);
    cam.position.set(0, 5, 0); cam.lookAt(0, 5, -10);
    const sh = new CascadedSunShadow();
    sh.updateMatrices(light, cam);
    const at = (size: number) => { const m = new Mesh(new BoxGeometry(size, size, size)); m.position.set(0, 0, -200); m.updateMatrixWorld(); return m; };
    const f = sh.getFrustum(3);
    expect(at(1).intersectsFrustum(f)).toBe(false);
    expect(at(30).intersectsFrustum(f)).toBe(true);
    const keep = at(1); keep.userData.shadowAlways = true;
    expect(keep.intersectsFrustum(f)).toBe(true);
  });

  it('hides stale maps until the waking pass has redrawn them', () => {
    const light = new SunLight();
    light.position.set(0.3, 0.9, 0.2).normalize();
    light.updateMatrixWorld();
    const cam = new PerspectiveCamera(60, 16 / 9, 0.4, 8000);
    const sh = new CascadedSunShadow();
    sh.mapSize.setScalar(1024);
    sh.beginPass(light, cam); sh.endPass();
    sh.wake(); sh.setStrength(0.8);
    expect(sh.intensity).toBe(0);
    sh.beginPass(light, cam);
    expect(sh.getViewportCount()).toBe(4);
    sh.endPass();
    expect(sh.intensity).toBe(0.8);
  });

  it('rests shadows only under the faint night key on medium', () => {
    expect(nightShadowWeight('medium', -0.2, 0.015)).toBe(0);
    expect(nightShadowWeight('medium', -0.2, 0.06)).toBe(1);
    expect(nightShadowWeight('medium', 0.5, 0.015)).toBe(1);
    expect(nightShadowWeight('high', -0.2, 0.015)).toBe(1);
  });
});
