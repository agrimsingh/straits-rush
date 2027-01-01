/**
 * Tyre marks for every kart in one draw. Segments live in a shared ring buffer, are written
 * once, and fade in the vertex shader. Each edge of a segment is probed onto the ground.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { fxMaterial, noiseTexture, type FxKit } from '../lib';

// pos 3 | across, metres, born, life 4 | rgb, alpha 4 | style, normal x, normal z 3
const STRIDE = 14;
const LIFT = 0.018;

const VERT = /* glsl */ `
attribute vec4 sDat;
attribute vec4 sCol;
attribute vec3 sNrm;
uniform float uNow;
varying vec4 vCol;
varying vec3 vDat;
varying vec3 vWorld;
varying vec3 vN;
void main() {
  float t = (uNow - sDat.z) / max(sDat.w, 0.01);
  vDat = vec3(sDat.x, sDat.y, sNrm.x);
  vWorld = position;
  vN = vec3(sNrm.y, sqrt(max(0.0, 1.0 - dot(sNrm.yz, sNrm.yz))), sNrm.z);
  vec3 toCam = cameraPosition - position;
  float d = max(length(toCam), 0.01);
  vCol = vec4(sCol.rgb, sCol.a * (1.0 - smoothstep(0.45, 1.0, t)) * (1.0 - smoothstep(110.0, 150.0, d)));
  // A little view-ward bias keeps marks above the road at grazing angles.
  vec3 P = position + toCam / d * (0.02 + d * 0.002);
  gl_Position = t >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uNoise;
varying vec4 vCol;
varying vec3 vDat;
varying vec3 vWorld;
varying vec3 vN;
void main() {
  float u = clamp(vDat.x, -1.0, 1.0), x = abs(u), m = vDat.y, loose = clamp(vDat.z, 0.0, 1.0);
  vec4 streak = texture2D(uNoise, vec2(u * 0.35 + 0.3, m * 0.025));
  vec4 grain = texture2D(uNoise, vWorld.xz * 0.9);
  // Rubber: firm edges, lengthwise streaks, broken up by the road grain.
  float edge = 1.0 - smoothstep(0.72, 1.0, x + (grain.r - 0.5) * 0.25);
  float ribs = 0.7 + 0.3 * smoothstep(0.15, 0.7, abs(sin(u * 7.8 + streak.g * 0.6)));
  float tread = texture2D(uNoise, vec2(u * 1.6 + 0.7, m * 0.06)).g;
  // Pressure comes and goes along the mark.
  float load = texture2D(uNoise, vec2(m * 0.03, 0.41) + vWorld.xz * 0.012).r;
  float rubber = edge * ribs * (0.55 + 0.8 * tread) * (0.75 + 0.4 * grain.a) * (0.3 + 1.3 * smoothstep(0.3, 0.7, load));
  // Ruts in soil: soft, churned, darker rim.
  float bowl = 1.0 - smoothstep(0.35, 1.0, x + (grain.g - 0.5) * 0.4);
  float rim = exp(-(x - 0.6) * (x - 0.6) * 30.0);
  float rut = bowl * (0.55 + 0.5 * grain.a + 0.3 * rim);
  float a = clamp(mix(rubber, rut, loose) * vCol.a, 0.0, 1.0);
  if (!(a > 0.003)) discard;
  vec3 col = fxLight(vCol.rgb, normalize(vN), normalize(cameraPosition - vWorld), 0.0, 0.0);
  fxOut(col * a, a, vWorld);
  //FX_END
}
`;

export interface MarkLook { color: THREE.Color; alpha: number; life: number; /** 0 rubber .. 1 rut in loose ground. */ loose: number }

/** One continuous strip, e.g. for a single wheel. */
export class MarkStrip {
  /** @internal */ live = false;
  /** @internal */ slot = -1;
  /** @internal */ serial = -1;
  /** @internal */ look: MarkLook | null = null;
  /** @internal Previous and current cross-sections: left xyz, right xyz, metres, alpha. */
  readonly a = new Float32Array(8);
  readonly b = new Float32Array(8);
  /** @internal */ x = 0; y = 0; z = 0;
  /** @internal */ sx = 0; sz = 0;
  /** @internal */ run = 0;
}

export type GroundProbe = (x: number, y: number, z: number) => number | null;

export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private data: Float32Array;
  private buf: THREE.InterleavedBuffer;
  private mat: THREE.ShaderMaterial;
  private serial = 0;
  private used = 0;
  private now = { value: 0 };
  private lastAt = -1e9;
  private maxLife = 0;
  private lo = Infinity; private hi = -1;

  constructor(fx: FxKit, readonly cap: number, private probe: GroundProbe) {
    this.data = new Float32Array(cap * 4 * STRIDE);
    this.buf = new THREE.InterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buf, 3, 0));
    this.geo.setAttribute('sDat', new THREE.InterleavedBufferAttribute(this.buf, 4, 3));
    this.geo.setAttribute('sCol', new THREE.InterleavedBufferAttribute(this.buf, 4, 7));
    this.geo.setAttribute('sNrm', new THREE.InterleavedBufferAttribute(this.buf, 3, 11));
    const idx = new Uint16Array(cap * 6);
    for (let i = 0, v = 0, k = 0; i < cap; i++, v += 4, k += 6) { idx[k] = v; idx[k + 1] = v + 2; idx[k + 2] = v + 1; idx[k + 3] = v + 1; idx[k + 4] = v + 2; idx[k + 5] = v + 3; }
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);
    this.mat = fxMaterial('fx-skids', fx.uniforms, VERT, FRAG, { uNoise: { value: noiseTexture() }, uNow: this.now });
    this.mat.polygonOffset = true; this.mat.polygonOffsetFactor = -2; this.mat.polygonOffsetUnits = -4;
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'fx-skids';
    this.mesh.renderOrder = 0;
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
    Object.assign(this.mesh.userData, { noMerge: true, reflection: false });
  }

  get drawn() { return this.mesh.visible ? this.used : 0; }

  /**
   * Extend a strip to `p` on the plane through `p` with normal `n`.
   * `strength` 0..1 scales opacity; `spacing` is the length of committed segments.
   */
  extend(s: MarkStrip, p: Vec3, n: Vec3, width: number, strength: number, look: MarkLook, spacing = 0.9) {
    if (s.live && (Math.abs(p.x - s.x) + Math.abs(p.z - s.z) > 6 || Math.abs(p.y - s.y) > 1.5 || s.look !== look || (s.slot >= 0 && this.serial - s.serial > this.cap))) this.end(s);
    if (!s.live) {
      s.live = true; s.look = look; s.slot = -1; s.run = 0;
      s.x = p.x; s.y = p.y; s.z = p.z;
      return;
    }
    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz);
    if (d < 0.12) return;
    let sx = -dz / d, sz = dx / d;
    if (s.slot < 0 && s.run === 0) {
      s.sx = sx; s.sz = sz;
      if (!this.section(s.a, s.x, s.y, s.z, n, sx, sz, width, this.now.value % 64, 0)) { s.live = false; return; }
    } else {
      // Blend headings so joins stay seamless.
      const bx = s.sx + sx, bz = s.sz + sz, l = Math.hypot(bx, bz);
      if (l < 0.8) { this.end(s); return; }
      sx = bx / l; sz = bz / l;
    }
    const ramp = Math.min(1, (s.run + d) / 1.2);
    if (!this.section(s.b, p.x, p.y, p.z, n, sx, sz, width, s.a[6] + d, strength * ramp)) { this.end(s); return; }
    if (s.slot < 0) {
      s.serial = this.serial++; s.slot = s.serial % this.cap;
      this.used = Math.min(this.cap, this.used + 1);
      this.write(s.slot, 0, s.a, n, look);
    }
    this.write(s.slot, 2, s.b, n, look);
    this.lastAt = this.now.value;
    this.maxLife = Math.max(this.maxLife, look.life);
    if (d >= spacing) {
      s.a.set(s.b);
      s.x = p.x; s.y = p.y; s.z = p.z; s.sx = sx; s.sz = sz; s.run += d;
      s.slot = -1;
    }
  }

  end(s: MarkStrip) {
    if (s.live && s.slot >= 0 && this.serial - s.serial <= this.cap) {
      // Taper the free end.
      const o = (s.slot * 4 + 2) * STRIDE;
      this.data[o + 10] *= 0.3; this.data[o + STRIDE + 10] *= 0.3;
      this.dirty(s.slot);
    }
    s.live = false; s.slot = -1;
  }

  private section(o: Float32Array, x: number, y: number, z: number, n: Vec3, sx: number, sz: number, w: number, m: number, a: number) {
    const hw = w / 2, ex = sx * hw, ez = sz * hw;
    const ey = -(n.x * ex + n.z * ez) / Math.max(0.3, n.y);
    const yl = this.probe(x - ex, y - ey, z - ez), yr = this.probe(x + ex, y + ey, z + ez);
    if (yl === null || yr === null || Math.abs(yl - (y - ey)) > 0.5 || Math.abs(yr - (y + ey)) > 0.5) return false;
    o[0] = x - ex; o[1] = yl + LIFT; o[2] = z - ez;
    o[3] = x + ex; o[4] = yr + LIFT; o[5] = z + ez;
    o[6] = m; o[7] = a;
    return true;
  }

  private write(slot: number, v: number, c: Float32Array, n: Vec3, L: MarkLook) {
    const D = this.data;
    for (let i = 0; i < 2; i++) {
      const o = (slot * 4 + v + i) * STRIDE;
      D[o] = c[i * 3]; D[o + 1] = c[i * 3 + 1]; D[o + 2] = c[i * 3 + 2];
      D[o + 3] = i ? 1 : -1; D[o + 4] = c[6]; D[o + 5] = this.now.value; D[o + 6] = L.life;
      D[o + 7] = L.color.r; D[o + 8] = L.color.g; D[o + 9] = L.color.b; D[o + 10] = L.alpha * c[7];
      D[o + 11] = L.loose; D[o + 12] = n.x; D[o + 13] = n.z;
    }
    this.dirty(slot);
  }
  private dirty(slot: number) { if (slot < this.lo) this.lo = slot; if (slot > this.hi) this.hi = slot; }

  update(dt: number) {
    this.now.value += dt;
    if (this.hi >= this.lo) {
      this.buf.addUpdateRange(this.lo * 4 * STRIDE, (this.hi - this.lo + 1) * 4 * STRIDE);
      this.buf.needsUpdate = true;
      this.lo = Infinity; this.hi = -1;
      this.geo.setDrawRange(0, this.used * 6);
    }
    this.mesh.visible = this.used > 0 && this.now.value - this.lastAt < this.maxLife;
  }

  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
