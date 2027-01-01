/** Solves the pose of every person in a crowd once per frame on the GPU. */
import * as THREE from 'three';
import { PER_ROW, PM_APPLY_GLSL, PM_SOLVE_GLSL, SOLVED } from './glsl';
import type { MotionBank } from './index';

export class CrowdPoses {
  readonly uniforms: { pmSolved: { value: THREE.Texture } };
  private who: THREE.DataTexture;
  private data: Float32Array;
  private target: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  count = 0;

  constructor(private bank: MotionBank, readonly capacity = 2048) {
    const rows = Math.ceil(capacity / PER_ROW);
    this.data = new Float32Array(rows * PER_ROW * 12);
    this.who = new THREE.DataTexture(this.data, PER_ROW * 3, rows, THREE.RGBAFormat, THREE.FloatType);
    this.who.needsUpdate = true;
    this.target = new THREE.WebGLRenderTarget(PER_ROW * SOLVED, rows, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    this.uniforms = { pmSolved: { value: this.target.texture } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...bank.uniforms, pmWho: { value: this.who } }, depthTest: false, depthWrite: false,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: PM_SOLVE_GLSL,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Sets person `slot` to play loop `id`. `face` turns the body about Y, 0 facing +Z. `excite` < 0 lets motion decide. `lift` raises arms resting on a barrier; `sx`, `sz`, `turn` move that body off its spot, in body space. */
  set(slot: number, id: number, seed: number, x: number, y: number, z: number, face: number, keen = 0.5, excite = -1, lift = 0, sx = 0, sz = 0, turn = 0) {
    const D = this.data, o = slot * 12;
    D[o] = id; D[o + 1] = seed; D[o + 2] = excite; D[o + 3] = keen; D[o + 4] = x; D[o + 5] = y; D[o + 6] = z; D[o + 7] = face; D[o + 8] = lift; D[o + 9] = sx; D[o + 10] = sz; D[o + 11] = turn;
    if (slot >= this.count) this.count = slot + 1;
    this.who.needsUpdate = true;
  }

  /** Forgets everyone, to list this frame's people afresh. */
  clear() { this.count = 0; }

  /** Call once per frame after `bank.update`, outside rendering. */
  solve(r: THREE.WebGLRenderer) {
    if (!this.count || !this.bank.uniforms.pmTex.value) return;
    const prev = r.getRenderTarget(), auto = r.autoClear, xr = r.xr.enabled, sh = r.shadowMap.autoUpdate;
    this.target.scissorTest = true;
    this.target.scissor.set(0, 0, this.target.width, Math.ceil(this.count / PER_ROW));
    r.autoClear = false; r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.target);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    r.autoClear = auto; r.xr.enabled = xr; r.shadowMap.autoUpdate = sh;
  }

  dispose() { this.who.dispose(); this.target.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}

/** lookdev `yaw` (0 faces -Z) to this module's `face` (0 faces +Z), and back. */
export const faceOf = (yaw: number) => yaw + Math.PI;
