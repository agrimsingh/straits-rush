import * as THREE from 'three';
import { setSecondaryPass } from '../../../../render/lighting/shared';
import { LEAN_FPARS, LEAN_VERT, LEAN_VPARS } from '../../../crowds/people/lean.glsl';
import { vertPars } from '../../../crowds/people/shaders';
import type { Uniforms } from './material';

type Inst = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>;
/** Unlit copies of the crowd's body batches, all drawn with its coarse mesh and vertex-lit shader. */
class CrowdProxy {
  private list: { src: Inst; mesh: Inst }[] = [];
  private mat: THREE.ShaderMaterial | null = null;
  readonly group = new THREE.Group();
  constructor(src: THREE.Object3D, r: THREE.WebGLRenderer) {
    this.group.matrixAutoUpdate = false;
    const body = [0, 1, 2, 3].map((l) => src.children.find((c) => c.name === `people-lod${l}`) as Inst | undefined);
    const coarse = body[2];
    if (!coarse || body.some((b) => !b?.geometry.attributes.iPos)) return;
    // Borrow the crowd's uniforms from its own material.
    const probe = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    coarse.material.onBeforeCompile(probe as THREE.WebGLProgramParametersWithUniforms, r);
    if (!probe.uniforms.uLook) return;
    const m = (this.mat = new THREE.ShaderMaterial({
      uniforms: probe.uniforms,
      vertexShader: vertPars(false) + LEAN_VPARS + `void main() {
  if (distance(iPos.xyz, cameraPosition) > 45.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  crowdSkin(); ${LEAN_VERT}
  gl_Position = projectionMatrix * modelViewMatrix * vec4(gP, 1.0);
}`,
      fragmentShader: LEAN_FPARS + `void main() { if (vK.y < 0.5) discard; gl_FragColor = vec4(mix(vB.rgb, vA.rgb, step(0.0, vA.w)) * vL.rgb * 0.318, 1.0); }`,
    }));
    for (const b of body.slice(0, 3) as Inst[]) {
      const g = new THREE.InstancedBufferGeometry(), base = coarse.geometry;
      for (const [n, a] of Object.entries(base.attributes)) g.setAttribute(n, n[0] === 'i' ? b.geometry.attributes[n] : a);
      g.setIndex(base.index);
      const mesh = new THREE.Mesh(g, m) as Inst; mesh.frustumCulled = false;
      this.group.add(mesh); this.list.push({ src: b, mesh });
    }
  }
  sync() { for (const { src, mesh } of this.list) { mesh.visible = src.visible; mesh.geometry.instanceCount = src.geometry.instanceCount; } }
  dispose() {
    // The buffers belong to the crowd renderer.
    for (const { mesh } of this.list) { for (const n of Object.keys(mesh.geometry.attributes)) mesh.geometry.deleteAttribute(n); mesh.geometry.setIndex(null); mesh.geometry.dispose(); }
    this.mat?.dispose();
  }
}

/**
 * Local reflections: a planar mirror pass for the floor nearest the camera and a cube probe for
 * everything else. Both render this venue's content with a cheaper material; the mirror also takes the crowd.
 */
export class Reflections {
  private cube: THREE.WebGLCubeRenderTarget;
  private cubeCam: THREE.CubeCamera;
  private target: THREE.WebGLRenderTarget | null = null;
  private cam = new THREE.PerspectiveCamera();
  private pos = new THREE.Vector3(); private fwd = new THREE.Vector3(); private up = new THREE.Vector3();
  private plane = new THREE.Plane(); private c = new THREE.Vector4(); private q = new THREE.Vector4();
  private blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  private blankCube = new THREE.WebGLCubeRenderTarget(4, { type: THREE.HalfFloatType });
  private size = new THREE.Vector2(); private Y = new THREE.Vector3(0, 1, 0);
  private face = 6; private localZ = 0;
  probeReady = false;
  /** Crowd meshes drawn into the mirror pass. */
  people: THREE.Object3D | null = null;
  private proxy: CrowdProxy | null = null;

  constructor(private r: THREE.WebGLRenderer, private root: THREE.Object3D, private u: Uniforms, private meshes: THREE.Mesh[], private cheap: THREE.Material, private main: THREE.Material, private hide: THREE.Object3D[], private infill: THREE.Object3D, private scale: number) {
    this.blank.needsUpdate = true;
    this.cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(0.3, 200, this.cube);
    u.tRefl.value = this.blank;
    u.tProbe.value = this.blankCube.texture;
    u.uRefl.value.w = 6;
  }

  private hidden: THREE.Object3D[] = [];
  private pass(cam: THREE.Camera, target: THREE.WebGLRenderTarget, face = 0) {
    const r = this.r, u = this.u, prev = r.getRenderTarget(), prevFace = r.getActiveCubeFace(), prevMip = r.getActiveMipmapLevel(), auto = r.autoClear, gain = u.uGain.value.y, fold = u.uFold.value;
    const refl = u.tRefl.value, probe = u.tProbe.value, on = u.uRefl.value.y, pon = u.uRefl.value.z;
    for (const m of this.meshes) m.material = this.cheap;
    this.hidden.length = 0;
    for (const o of this.hide) if (o.visible) { o.visible = false; this.hidden.push(o); }
    if (target === this.target) for (const m of this.meshes) {
      const s = m.geometry.boundingSphere!;
      if (m.visible && s.radius < 40 && Math.abs(s.center.z - this.localZ) > 40) { m.visible = false; this.hidden.push(m); }
    }
    this.infill.visible = true;
    // Samplers must not point at the target being drawn.
    u.tRefl.value = this.blank; u.tProbe.value = this.blankCube.texture; u.uRefl.value.y = 0; u.uRefl.value.z = 0; u.uGain.value.y = 1; u.uFold.value = -1;
    setSecondaryPass(true);
    r.autoClear = true;
    try {
      r.setRenderTarget(target, face);
      if (this.people?.visible && target === this.target) {
        (this.proxy ??= new CrowdProxy(this.people, r)).sync();
        // Same pass as the venue; the crowd's positions are in world space.
        this.proxy.group.matrix.copy(u.uToLocal.value);
        this.root.add(this.proxy.group);
      }
      r.render(this.root, cam);
    } finally {
      this.proxy?.group.removeFromParent(); u.uFold.value = fold;
      r.setRenderTarget(prev, prevFace, prevMip); r.autoClear = auto;
      setSecondaryPass(false);
      u.uGain.value.y = gain; u.tRefl.value = refl; u.tProbe.value = probe; u.uRefl.value.y = on; u.uRefl.value.z = pon;
      this.infill.visible = false;
      for (const m of this.meshes) m.material = this.main;
      for (const o of this.hidden) o.visible = true;
    }
  }

  /** Queue a new probe capture at a local point. */
  request(p: THREE.Vector3) { this.u.uProbe.value.copy(p); this.cubeCam.position.copy(this.root.localToWorld(p.clone())); this.cubeCam.updateMatrixWorld(true); this.face = 0; }
  get busy() { return this.face < 6; }
  stepProbe(n: number) {
    for (let i = 0; i < n && this.face < 6; i++, this.face++) {
      this.cube.texture.generateMipmaps = this.face === 5;
      this.pass(this.cubeCam.children[this.face] as THREE.Camera, this.cube, this.face);
    }
    if (this.face === 6 && !this.probeReady) { this.probeReady = true; this.u.tProbe.value = this.cube.texture; this.u.uRefl.value.z = 1; }
  }

  planar(cam: THREE.PerspectiveCamera, level: number, base: number) {
    const r = this.r;
    r.getDrawingBufferSize(this.size);
    const w = Math.max(128, Math.round((this.size.x * this.scale) / 8) * 8), h = Math.max(72, Math.round((this.size.y * this.scale) / 8) * 8);
    if (!this.target) this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    else if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    cam.updateMatrixWorld();
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    this.localZ = this.fwd.copy(this.pos).applyMatrix4(this.u.uToLocal.value).z;
    const y = base + level;
    if (this.pos.y < y + 0.1) { this.u.uRefl.value.y = 0; return; }
    this.fwd.set(0, 0, -1).transformDirection(cam.matrixWorld);
    this.up.set(0, 1, 0).transformDirection(cam.matrixWorld);
    const c = this.cam;
    c.position.set(this.pos.x, 2 * y - this.pos.y, this.pos.z);
    c.up.set(this.up.x, -this.up.y, this.up.z);
    c.lookAt(c.position.x + this.fwd.x, c.position.y - this.fwd.y, c.position.z + this.fwd.z);
    c.near = 0.1; c.far = 220; c.updateMatrixWorld();
    const e = c.projectionMatrix.copy(cam.projectionMatrix).elements;
    e[0] *= 0.92; e[5] *= 0.92; e[8] *= -0.92; e[9] *= 0.92;
    this.u.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // oblique clip just above the floor
    this.plane.set(this.Y, -(y + 0.03)).applyMatrix4(c.matrixWorldInverse);
    const k = this.c.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    this.q.set((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    k.multiplyScalar(2 / k.dot(this.q));
    e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.u.tRefl.value = this.blank;
    this.pass(c, this.target);
    this.u.tRefl.value = this.target.texture;
    this.u.uRefl.value.x = level; this.u.uRefl.value.y = 1;
  }

  dispose() { this.proxy?.dispose(); this.cube.dispose(); this.target?.dispose(); this.blank.dispose(); this.blankCube.dispose(); }
}
