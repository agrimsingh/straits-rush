import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { parseParams } from '../../core/params';
import { OcclusionCuller, cullable } from './culler';
import { landmarkSources, occlusionBlock, occlusionWanted } from './index';
import { mayHide, newTrack, padding, POLICY, record, type Verdict } from './policy';

const verdict = (frame: number, o: Partial<Verdict> = {}): Verdict => ({ frame, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, zoom: 1, pad: 9, edge: false, ...o });
const hidden = (o: Partial<Verdict> = {}) => { const t = newTrack(); for (let i = 0; i < POLICY.hideAfter; i++) record(t, false, verdict(i, o)); return t; };

describe('occlusion policy', () => {
  it('hides only after several misses and shows on the first hit', () => {
    const t = newTrack();
    record(t, false, verdict(0));
    expect(t.hidden).toBe(false);
    const h = hidden();
    expect(mayHide(h, 3, 0, 0, 0, 0, 0, -1)).toBe(true);
    record(h, true, verdict(3));
    expect(mayHide(h, 4, 0, 0, 0, 0, 0, -1)).toBe(false);
  });
  it('drops stale verdicts and those taken too far away', () => {
    const h = hidden();
    expect(mayHide(h, 100, 0, 0, 0, 0, 0, -1)).toBe(false);
    expect(mayHide(h, 3, 50, 0, 0, 0, 0, -1)).toBe(false);
    h.inflight = 1;
    expect(mayHide(h, 30, 0, 0, 0, 0, 0, -1)).toBe(true);
    expect(mayHide(h, 30, 1, 0, 0, 0, 0, -1)).toBe(false);
  });
  it('ignores turning unless the box crossed the screen edge', () => {
    const fx = Math.sin(0.2), fz = -Math.cos(0.2);
    expect(mayHide(hidden(), 3, 0, 0, 0, fx, 0, fz)).toBe(true);
    expect(mayHide(hidden({ edge: true }), 3, 0, 0, 0, fx, 0, fz)).toBe(false);
    expect(mayHide(hidden({ edge: true }), 3, 0, 0, 0, 0, 0, -1, 0.8)).toBe(false);
  });
  it('pads more with distance and speed', () => {
    expect(padding(500, 0, 2)).toBeGreaterThan(padding(100, 0, 2));
    expect(padding(300, 0.5, 2)).toBeGreaterThan(padding(300, 0, 2));
  });
  it('honours the URL and stays off for captures', () => {
    expect(occlusionBlock(parseParams(''))).toBeNull();
    expect(occlusionBlock(parseParams(''), true)).toBe('webkit');
    expect(occlusionBlock(parseParams('occlusion=1'), true)).toBeNull();
    expect(occlusionBlock(parseParams('occlusion=0'))).toBe('occlusion=0');
    expect(occlusionBlock(parseParams('manual=1'))).toBe('capture');
    expect(occlusionBlock(parseParams('manual=1&occlusion=1'))).toBe('capture');
    expect(occlusionBlock(parseParams('capture=1'))).toBe('capture');
    expect(occlusionBlock(parseParams('view=x'))).toBe('view');
  });
});

function rig() {
  const state = { visible: false, swallow: false, broken: false, open: 0, q: { v: false } };
  const gl = {
    ANY_SAMPLES_PASSED_CONSERVATIVE: 1, QUERY_RESULT_AVAILABLE: 2, QUERY_RESULT: 3,
    createQuery: () => ({ v: false }), deleteQuery() {},
    beginQuery: (_: number, q: { v: boolean }) => { state.open++; state.q = q; },
    endQuery: () => { state.open--; },
    getQueryParameter: (q: { v: boolean }, p: number) => (p === 2 ? true : q.v),
  };
  const info = { render: { calls: 0, triangles: 0 } };
  const r = { getContext: () => gl, info, renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material) => { if (state.swallow) return; info.render.calls++; state.q.v = !state.broken && (state.visible || !m.depthTest); } } as unknown as THREE.WebGLRenderer;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1.5, 0.5, 5000);
  const root = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshStandardMaterial());
  mesh.position.set(0, 0, -400); root.add(mesh); scene.add(root);
  const culler = new OcclusionCuller({ renderer: r, scene, camera: () => cam });
  culler.sync([{ id: 'a', root }]);
  const frustum = (c: THREE.Camera) => new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
  const pass = (c: THREE.Camera = cam, shadow?: THREE.Frustum) => {
    c.updateMatrixWorld();
    (scene.onBeforeRender as any)(r, scene, c, null);
    const f = frustum(c), drawn = mesh.intersectsFrustum(f);
    const probe = scene.getObjectByName('occlusion-probe') as THREE.Mesh;
    const cast = shadow ? mesh.intersectsFrustum(shadow) : true;
    if (probe.intersectsFrustum(f)) { (probe.onBeforeRender as any)(r, scene, c); (probe.onAfterRender as any)(r, scene, c); }
    (scene.onAfterRender as any)(r, scene, c);
    return { drawn, cast };
  };
  const settle = () => { for (let i = 0; i < 10; i++) pass(); return pass().drawn; };
  return { state, info, scene, cam, mesh, culler, pass, settle };
}

describe('occlusion culler', () => {
  it('skips hidden meshes in the main view only', () => {
    const g = rig();
    expect(g.settle()).toBe(false);
    expect(g.culler.hiddenMeshes()).toEqual([g.mesh]);
    expect(g.info.render.calls).toBe(0);
    expect(g.state.open).toBe(0);
    const other = g.cam.clone();
    expect(g.pass(other).drawn).toBe(true);
    const sun = new THREE.OrthographicCamera(-1000, 1000, 1000, -1000, -1000, 1000); sun.updateMatrixWorld();
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse));
    expect(g.pass(g.cam, f)).toEqual({ drawn: false, cast: true });
    g.state.visible = true;
    g.pass();
    expect(g.pass().drawn).toBe(true);
  });
  it('draws everything on the frame after a teleport', () => {
    const g = rig();
    expect(g.settle()).toBe(false);
    g.cam.position.x = 40;
    expect(g.pass().drawn).toBe(true);
    expect(g.settle()).toBe(false);
  });
  it('never hides when the probe was not drawn', () => {
    const g = rig(); g.state.swallow = true;
    expect(g.settle()).toBe(true);
    const h = rig(); h.state.broken = true;
    expect(h.settle()).toBe(true);
  });
  it('lets go of meshes that move and restores hooks', () => {
    const g = rig();
    g.settle();
    g.mesh.position.x = 5; g.mesh.updateMatrixWorld();
    expect(g.pass().drawn).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(g.mesh, 'intersectsFrustum')).toBe(false);
    const h = rig(); h.culler.dispose();
    expect(Object.prototype.hasOwnProperty.call(h.mesh, 'intersectsFrustum')).toBe(false);
    expect(h.scene.onBeforeRender).toBe(THREE.Object3D.prototype.onBeforeRender);
  });
  it('leaves out meshes whose bounds cannot be trusted', () => {
    const geo = new THREE.BoxGeometry();
    expect(cullable(new THREE.Mesh(geo, new THREE.ShaderMaterial()))).toBe(false);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial()); m.frustumCulled = false;
    expect(cullable(m)).toBe(false);
    const root = new THREE.Group();
    const mk = (d: object) => { const mat = new THREE.MeshStandardMaterial(); Object.assign(mat.userData, d); return new THREE.Mesh(geo, mat); };
    const [s] = landmarkSources(new Map([['x', { current: 0, levels: [{ root }] }]]));
    expect(s!.accept!(mk({ landmarkKind: 'opaque' }))).toBe(true);
    expect(s!.accept!(mk({ landmarkKind: 'custom' }))).toBe(false);
    expect(s!.accept!(mk({ landmarkKind: 'opaque', deformed: true }))).toBe(false);
    expect(s!.accept!(mk({}))).toBe(false);
  });
});

describe('occlusionWanted', () => {
  it('defaults on only for paravirtual GPUs', () => {
    expect(occlusionWanted(new URLSearchParams(), 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device)')).toBe(true);
    expect(occlusionWanted(new URLSearchParams(), 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)')).toBe(false);
    expect(occlusionWanted(new URLSearchParams('occlusion=1'), 'Apple M2')).toBe(true);
  });
});
