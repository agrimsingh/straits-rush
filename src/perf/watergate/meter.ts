// Counts how much of the last frame shows the water plane, from the scene depth, without stalling.
import * as THREE from 'three';

const COLS = 32, ROWS = 18, TAPS = 8;

const FRAG = /* glsl */ `
uniform highp sampler2D tDepth;
uniform mat4 uInv;
uniform vec2 uSize;
uniform vec3 uEye;
uniform vec2 uPlane; // level, 1 for reversed depth
void main() {
  vec2 cell = uSize / vec2(${COLS}.0, ${ROWS}.0), base = floor(gl_FragCoord.xy) * cell, step_ = cell / ${TAPS}.0;
  float n = 0.0;
  for (int y = 0; y < ${TAPS}; y++) for (int x = 0; x < ${TAPS}; x++) {
    // staggered taps so thin horizontal strips are not missed between rows
    vec2 j = vec2(fract(float(y) * 0.618), fract(float(x) * 0.618 + float(y) * 0.382));
    ivec2 p = ivec2(min(base + (vec2(x, y) + j) * step_, uSize - 1.0));
    float d = texelFetch(tDepth, p, 0).r;
    if (uPlane.y > 0.5 ? d <= 0.0 : d >= 1.0) continue;
    vec4 w = uInv * vec4((vec2(p) + 0.5) / uSize * 2.0 - 1.0, uPlane.y > 0.5 ? d : d * 2.0 - 1.0, 1.0);
    w.xyz /= w.w;
    float dist = distance(w.xyz, uEye);
    if (abs(w.y - uPlane.x) < 0.05 + dist * 0.002) n += 1.0;
  }
  gl_FragColor = vec4(n / 255.0, 0.0, 0.0, 1.0);
}`;

/** Share of sampled pixels on the water plane, from the meter's RGBA bytes. */
export function shareOf(px: Uint8Array) {
  let n = 0;
  for (let i = 0; i < px.length; i += 4) n += px[i]!;
  return n / ((px.length / 4) * TAPS * TAPS);
}

export class WaterMeter {
  private rt = new THREE.WebGLRenderTarget(COLS, ROWS, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private mat = new THREE.ShaderMaterial({
    name: 'water-meter', depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    uniforms: { tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uSize: { value: new THREE.Vector2() }, uEye: { value: new THREE.Vector3() }, uPlane: { value: new THREE.Vector2() } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG,
  });
  private quad: THREE.Mesh;
  private cam = new THREE.Camera();
  private gl: WebGL2RenderingContext;
  private slots: { buf: WebGLBuffer | null; fence: WebGLSync | null }[] = [];
  private head = 0;
  private count = 0;
  private px = new Uint8Array(COLS * ROWS * 4);

  constructor(private r: THREE.WebGLRenderer) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 3, 0, -1, -1, 0, 3, -1, 0]), 3));
    this.quad = new THREE.Mesh(g, this.mat); this.quad.frustumCulled = false; this.quad.name = 'water-meter';
    this.rt.texture.name = 'water-meter';
    const gl = (this.gl = r.getContext() as WebGL2RenderingContext);
    // Several readings in flight, so one can start every frame despite the readback delay.
    for (let i = 0; i < 4; i++) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, this.px.length, gl.STREAM_READ);
      this.slots.push({ buf, fence: null });
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  }

  get busy() { return this.count >= this.slots.length; }

  /** Start a reading of `scene`, drawn with view-projection `vp` from `eye`. */
  start(scene: THREE.WebGLRenderTarget, vp: THREE.Matrix4, eye: THREE.Vector3, level: number, reversed: boolean) {
    if (this.busy || !scene.depthTexture) return false;
    const r = this.r, gl = this.gl, u = this.mat.uniforms, slot = this.slots[(this.head + this.count) % this.slots.length]!;
    u.tDepth!.value = scene.depthTexture; (u.uInv!.value as THREE.Matrix4).copy(vp).invert();
    (u.uSize!.value as THREE.Vector2).set(scene.width, scene.height); (u.uEye!.value as THREE.Vector3).copy(eye);
    (u.uPlane!.value as THREE.Vector2).set(level, reversed ? 1 : 0);
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), auto = r.autoClear, reset = r.info.autoReset, info = r.info.render, calls = info.calls, tris = info.triangles;
    try {
      r.autoClear = false; r.info.autoReset = false; r.setRenderTarget(this.rt); r.render(this.quad, this.cam);
      if (info.calls === calls) return false; // a loading pacer held the draw back
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buf);
      gl.readPixels(0, 0, COLS, ROWS, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      slot.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    } finally { r.setRenderTarget(prev, face, mip); r.autoClear = auto; r.info.autoReset = reset; info.calls = calls; info.triangles = tris; u.tDepth!.value = null; }
    if (!slot.fence) return false;
    this.count++;
    return true;
  }

  /** The oldest finished reading, or null while none is ready. */
  poll(): number | null {
    if (!this.count) return null;
    const gl = this.gl, slot = this.slots[this.head]!, s = gl.clientWaitSync(slot.fence!, 0, 0);
    if (s === gl.TIMEOUT_EXPIRED) return null;
    gl.deleteSync(slot.fence); slot.fence = null;
    this.head = (this.head + 1) % this.slots.length; this.count--;
    if (s === gl.WAIT_FAILED) return -1;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buf);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.px);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return shareOf(this.px);
  }

  dispose() {
    for (const s of this.slots) { if (s.fence) this.gl.deleteSync(s.fence); this.gl.deleteBuffer(s.buf); }
    this.slots = []; this.count = 0;
    this.rt.dispose(); this.mat.dispose(); this.quad.geometry.dispose();
  }
}
