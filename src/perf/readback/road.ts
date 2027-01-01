// The road meter's medians, found on the GPU and returned through occlusion queries.
import * as THREE from 'three';
import { BitReader, glsl3, smallTarget } from './bits';

const N = 64;

const SAMPLES = `uniform sampler2D tRow; uniform vec4 uP; // x skip, y direct, z mode (0 none, 1 mask, 2 gi), w step
void main() {
  int x = int(gl_FragCoord.x) * int(uP.w);
  vec4 p = texelFetch(tRow, ivec2(x, 0), 0);
  o = vec4(-1.0);
  if (abs(float(x) - ${N * 5}.0) < uP.x) return;
  float l = dot(p.rgb, vec3(0.2126, 0.7152, 0.0722)), s = 1.0 - p.a;
  if (!(l > 1e-6) || l > 3.0e38) return;
  o.r = l;
  if (uP.z < 0.5) return;
  float share;
  if (uP.z > 1.5) { if (s < 0.28) return; share = (s - 0.3) / 0.7; }
  else { if (s < uP.y - 0.02) return; share = (s - uP.y) / max(0.05, 1.0 - uP.y); }
  share = clamp(share, 0.03, 1.0);
  o.g = l * share;
  if (share > 0.08 && share < 0.85) o.b = share;
}`;

// Keeps, per channel, only the sample at the middle rank.
const MEDIAN = `uniform sampler2D tS;
void main() {
  int me = int(gl_FragCoord.x);
  vec3 v = texelFetch(tS, ivec2(me, 0), 0).rgb, n = vec3(0.0), below = vec3(0.0);
  for (int i = 0; i < ${N}; i++) {
    vec3 w = texelFetch(tS, ivec2(i, 0), 0).rgb;
    vec3 ok = step(0.0, w);
    n += ok;
    below += ok * (vec3(lessThan(w, v)) + (i < me ? vec3(equal(w, v)) : vec3(0.0)));
  }
  vec3 hit = step(0.0, v) * step(vec3(6.0, 6.0, 8.0), n) * vec3(equal(below, floor(n * 0.5)));
  o = vec4(mix(vec3(-1.0), v, hit), 1.0);
}`;

const PICK = `uniform sampler2D tM;
float value(int c) {
  float m = -1.0;
  for (int i = 0; i < ${N}; i++) m = max(m, texelFetch(tM, ivec2(i, 0), 0)[c]);
  return m;
}`;

export class RoadQuery {
  private row: THREE.WebGLRenderTarget;
  private s = smallTarget('road-samples', N, THREE.FloatType);
  private m = smallTarget('road-median', N, THREE.FloatType);
  private uP = { value: new THREE.Vector4() };
  private a = glsl3('road-samples', SAMPLES, { tRow: { value: null }, uP: this.uP });
  private b = glsl3('road-median', MEDIAN, { tS: { value: this.s.texture } });
  private bits: BitReader;

  static supported(r: THREE.WebGLRenderer) { return !!r.extensions?.has('EXT_color_buffer_float'); }

  constructor(private r: THREE.WebGLRenderer, private width: number, private step: number) {
    this.row = smallTarget('road-row', width, THREE.HalfFloatType);
    this.a.uniforms.tRow!.value = this.row.texture;
    this.bits = new BitReader(r, 3, PICK, { tM: { value: this.m.texture } }, (draw) => draw(this.a, this.s) && draw(this.b, this.m), [this.a, this.b]);
  }

  private missed = 0;
  get broken() { return this.missed > 3 || this.bits.broken; }
  copied = false;
  /** The row copied by the last `read`. */
  get copy() { return this.row; }

  /**
   * Copies the row now, which is safe inside a render, and reduces it once the frame's script ends.
   * Resolves with road, fill and share, each -1 when too few samples qualified.
   */
  read(rt: THREE.WebGLRenderTarget, x: number, y: number, skip: number, mode: number, direct: number): Promise<number[] | null> {
    const r = this.r, gl = r.getContext() as WebGL2RenderingContext, st = r.state;
    this.copied = false;
    const fb = (r.properties.get(rt) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer;
    if (!fb || Array.isArray(fb) || rt.samples > 0) { this.missed++; return Promise.resolve(null); }
    r.initRenderTarget(this.row);
    const tex = (r.properties.get(this.row.texture) as { __webglTexture?: WebGLTexture }).__webglTexture;
    if (!tex) { this.missed++; return Promise.resolve(null); }
    const prev = st.getBoundFramebuffer(gl.READ_FRAMEBUFFER);
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
    st.activeTexture(gl.TEXTURE0 + r.capabilities.maxTextures - 1);
    st.bindTexture(gl.TEXTURE_2D, tex);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x, y, this.width, 1);
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, prev);
    this.copied = true;
    this.uP.value.set(skip, direct, mode, this.step);
    return Promise.resolve().then(() => this.bits.read());
  }

  dispose() { for (const d of [this.row, this.s, this.m, this.a, this.b, this.bits]) d.dispose(); }
}
