// Brings a few GPU values to the CPU without blocking the main thread.
import * as THREE from 'three';

const VERT = 'precision highp float; in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\nlayout(location = 0) out vec4 o;\n';

/** Passes one sample when bit `uBit` of the half floats in `tWords` is set. The last bit passes only if the words were written. */
const bits = (n: number) => `uniform sampler2D tWords; uniform int uBit;
void main() {
  vec4 w = texelFetch(tWords, ivec2(min(uBit, ${n - 1}) >> 4, 0), 0) * 255.0 + 0.5;
  int v = int(w.r) | (int(w.g) << 8);
  if (uBit < ${n} ? ((v >> (uBit & 15)) & 1) == 0 : int(w.b) != 165) discard;
  o = vec4(1.0);
}`;

/** GLSL that stores `v` as the bits of a half float. */
const STORE_HALF = `vec4 storeHalf(float v) { uint h = packHalf2x16(vec2(clamp(v, -65000.0, 65000.0), 0.0)) & 65535u; return vec4(float(h & 255u), float(h >> 8), 165.0, 255.0) / 255.0; }\n`;

export const glsl3 = (name: string, body: string, uniforms: Record<string, THREE.IUniform>) => new THREE.RawShaderMaterial({
  name, glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: HEAD + body, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
});
export const smallTarget = (name: string, w: number, type: THREE.TextureDataType = THREE.UnsignedByteType) => {
  const t = new THREE.WebGLRenderTarget(w, 1, { type, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  t.texture.name = name;
  return t;
};

/** Runs `draw` outside the caller's render state and leaves the frame's counters alone. */
function aside<T>(r: THREE.WebGLRenderer, draw: () => T): T {
  const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), auto = r.autoClear, reset = r.info.autoReset;
  const info = r.info.render, calls = info.calls, tris = info.triangles, frame = info.frame, xr = r.xr.enabled;
  try { r.autoClear = false; r.info.autoReset = false; r.xr.enabled = false; return draw(); }
  finally { r.setRenderTarget(prev, face, mip); r.autoClear = auto; r.info.autoReset = reset; r.xr.enabled = xr; info.calls = calls; info.triangles = tris; info.frame = frame; }
}

/** Failed readings in a row before resting the reader; milliseconds before a caller stops waiting and before an answer is given up; length of the rest. */
export const GIVE_UP = { fails: 4, late: 600, ms: 2500, rest: 20000 };

/**
 * `getBufferSubData` waits for everything queued to the GPU process, even when the pixels themselves are ready.
 * Occlusion query results arrive on their own, so each value travels as sixteen half-float bits, one query per bit.
 */
export class BitReader {
  private gl: WebGL2RenderingContext;
  private words: THREE.WebGLRenderTarget;
  private out = smallTarget('readback-out', 1);
  private enc: THREE.RawShaderMaterial;
  private bit: THREE.RawShaderMaterial;
  private quad: THREE.Mesh;
  private group = new THREE.Group();
  private cam = new THREE.Camera();
  private q: WebGLQuery[] = [];
  private n: number;
  private issued = 0;
  private open = false;
  private dead = false;
  busy = false;
  private warm: Promise<unknown> | null;
  private fails = 0;
  private until = 0;
  private strikes = 0;
  /** True while readings keep failing, so the caller reads pixels instead. Tries again after a growing rest. */
  get broken() {
    if (!this.until) return false;
    if (performance.now() < this.until) return true;
    this.until = 0; this.fails = GIVE_UP.fails - 1;
    return false;
  }

  /** `body` defines `float value(int i)` for i < count. `before` may draw inputs inside the same guarded pass. */
  constructor(private r: THREE.WebGLRenderer, private count: number, body: string, readonly uniforms: Record<string, THREE.IUniform>, private before?: (draw: (m: THREE.Material, to: THREE.WebGLRenderTarget) => boolean) => boolean, inputs: THREE.Material[] = []) {
    this.gl = r.getContext() as WebGL2RenderingContext;
    this.n = count * 16;
    this.words = smallTarget('readback-words', count);
    this.enc = glsl3('readback-encode', `${body}\n${STORE_HALF}void main() { o = storeHalf(value(int(gl_FragCoord.x))); }`, uniforms);
    this.bit = glsl3('readback-bit', bits(this.n), { tWords: { value: this.words.texture }, uBit: { value: 0 } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 3, 0, -1, -1, 0, 3, -1, 0]), 3));
    const mesh = (m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.matrixAutoUpdate = false; x.name = 'readback'; return x; };
    this.quad = mesh(this.enc);
    this.group.matrixAutoUpdate = false;
    const gl = this.gl;
    for (let i = 0; i <= this.n; i++) {
      const q = gl.createQuery();
      if (!q) throw new Error('no occlusion queries');
      this.q.push(q);
      const m = mesh(this.bit); m.renderOrder = i;
      m.onBeforeRender = () => { this.bit.uniforms.uBit!.value = i; this.bit.uniformsNeedUpdate = true; gl.beginQuery(gl.ANY_SAMPLES_PASSED, this.q[i]!); this.open = true; };
      m.onAfterRender = () => { gl.endQuery(gl.ANY_SAMPLES_PASSED); this.open = false; this.issued++; };
      this.group.add(m);
    }
    const all = new THREE.Group();
    for (const m of [this.enc, this.bit, ...inputs]) all.add(mesh(m));
    this.warm = aside(r, () => { r.setRenderTarget(this.out); return r.compileAsync(all, this.cam); }).catch(() => {}).then(() => { this.warm = null; });
  }

  private draw = (m: THREE.Material, to: THREE.WebGLRenderTarget) => {
    const c = this.r.info.render.calls;
    this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.quad, this.cam);
    return this.r.info.render.calls > c;
  };

  /** Resolves with the values, or null when the reading was dropped or is overdue. Call outside any render. */
  read(): Promise<number[] | null> {
    if (this.busy || this.dead) return Promise.resolve(null);
    this.busy = true;
    const got = (this.warm ? this.warmed(this.warm).then((ok) => (ok ? this.issue() : null)) : this.issue()).catch(() => null).then((v) => {
      this.busy = false;
      if (v) this.fails = this.strikes = 0;
      else if (++this.fails >= GIVE_UP.fails) this.until = performance.now() + GIVE_UP.rest * 2 ** Math.min(this.strikes++, 5);
      return v;
    });
    // An overdue answer still counts toward the reader's health, but the caller stops waiting for it.
    return new Promise((done) => {
      const t = setTimeout(() => done(null), GIVE_UP.late);
      void got.then((v) => { clearTimeout(t); done(v); });
    });
  }

  private warmed(p: Promise<unknown>) {
    return new Promise<boolean>((done) => {
      const t = setTimeout(() => { this.fails = GIVE_UP.fails; done(false); }, GIVE_UP.ms * 2);
      void p.then(() => { clearTimeout(t); done(true); });
    });
  }

  private issue(): Promise<number[] | null> {
    const gl = this.gl, r = this.r;
    if (this.dead || gl.isContextLost()) return Promise.resolve(null);
    this.issued = 0;
    try {
      aside(r, () => {
        if (this.before && !this.before(this.draw)) return;
        if (!this.draw(this.enc, this.words)) return;
        r.setRenderTarget(this.out); r.render(this.group, this.cam);
      });
    } catch { return Promise.resolve(null); }
    finally { if (this.open) { gl.endQuery(gl.ANY_SAMPLES_PASSED); this.open = false; } }
    // A loading pacer may hold draws back.
    if (this.issued <= this.n) return Promise.resolve(null);
    return new Promise((done) => {
      const t0 = performance.now();
      let tries = 0;
      const poll = () => {
        try {
          if (this.dead || gl.isContextLost()) { done(null); return; }
          if (!gl.getQueryParameter(this.q[this.n]!, gl.QUERY_RESULT_AVAILABLE)) {
            // A long stall or a hidden tab delays every timer, so count polls as well.
            if (++tries > 100 && performance.now() - t0 > GIVE_UP.ms) { this.fails = GIVE_UP.fails; done(null); return; }
            setTimeout(poll, 8); return;
          }
          if (!gl.getQueryParameter(this.q[this.n]!, gl.QUERY_RESULT)) { done(null); return; }
          const v: number[] = [];
          for (let k = 0; k < this.count; k++) {
            let h = 0;
            for (let b = 0; b < 16; b++) {
              const on = gl.getQueryParameter(this.q[k * 16 + b]!, gl.QUERY_RESULT);
              if (on === null || on === undefined) { done(null); return; }
              if (on) h |= 1 << b;
            }
            v.push(THREE.DataUtils.fromHalfFloat(h));
          }
          done(v);
        } catch { done(null); }
      };
      setTimeout(poll, 8);
    });
  }

  dispose() {
    this.dead = true;
    for (const q of this.q) this.gl.deleteQuery(q);
    this.q = [];
    for (const x of [this.words, this.out, this.enc, this.bit, this.quad.geometry]) x.dispose();
  }
}
