// Screen-space relight of the night track: less flat fill, pools under floodlights, karts and markings kept clear.
import { HalfFloatType, LinearFilter, Matrix4, RGBAFormat, Vector3, Vector4 } from 'three';
import type { Camera, IUniform, Texture, WebGLRenderTarget } from 'three';
import type { RaceSession } from '../../../core/world-types';
import { pass, target } from '../../../render/post/gpu';
import type { Fullscreen } from '../../../render/post/gpu';
import type { PostOverlay } from '../../../render/post/index';
import { registeredLights } from '../../../render/lighting/shared/hooks';
import { TrackField } from './field';
import type { Shape } from './field';

export interface Look extends Shape {
  /** Linear gain between pools and at a pool's centre. */
  fill: number;
  peak: number;
  /** How much of the change reaches barriers and verges. */
  edge: number;
  /** 0..1 protection of bright paint and coloured pads. */
  keep: number;
  /** Local contrast added to the asphalt. */
  grit: number;
  /** Cool shadows and warm pools. */
  tint: number;
  /** Darkening of the road nearest the camera. */
  fore: number;
}

const KARTS = 12;
const FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc, tDepth, tField;
uniform vec4 uDepth; uniform vec3 uProj; uniform mat4 uInv;
uniform vec3 uBox; uniform vec4 uGain, uLook; uniform vec2 uPx;
uniform vec4 uKart[${KARTS}]; uniform int uKarts;
#define W709 vec3(0.2126, 0.7152, 0.0722)
float lin(float raw) {
  if (uProj.z > 0.5) return raw >= 0.999999 ? uDepth.w : min(exp2(raw * uDepth.x) - 1.0, uDepth.w);
  float den = raw + uDepth.y;
  return clamp(uDepth.x / (abs(den) < 1e-12 ? 1e-12 : den), 0.0, uDepth.w);
}
vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toS(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
void main() {
  vec4 src = texture2D(tSrc, vUv);
  gl_FragColor = src;
  float d = lin(texture2D(tDepth, vUv).r);
  if (d > 170.0) return;
  vec3 P = (uInv * vec4(vec3((vUv * 2.0 - 1.0) * uProj.xy, -1.0) * d, 1.0)).xyz;
  vec2 fuv = (P.xz - uBox.xy) / uBox.z;
  if (fuv.x < 0.0 || fuv.y < 0.0 || fuv.x > 1.0 || fuv.y > 1.0) return;
  vec4 F = texture2D(tField, fuv);
  if (F.a <= 0.0) return;
  float h = P.y - F.g, tol = 0.5 + d * 0.012;
  float road = (1.0 - smoothstep(0.3, 1.5, F.r)) * (1.0 - smoothstep(tol, tol + 0.6, abs(h)));
  float side = (1.0 - smoothstep(2.0, 9.0, F.r)) * (1.0 - smoothstep(1.2, 3.0, h)) * smoothstep(-2.5, -1.0, h) * uGain.z;
  float w = max(road, side) * F.a * uGain.w * (1.0 - smoothstep(110.0, 170.0, d));
  if (w <= 0.001) return;
  for (int i = 0; i < ${KARTS}; i++) {
    if (i >= uKarts) break;
    vec3 k = P - uKart[i].xyz;
    float r = length(k.xz);
    if (r < 1.9) w *= 1.0 - (1.0 - smoothstep(1.4, 1.9, r)) * smoothstep(0.07, 0.17, k.y) * (1.0 - smoothstep(2.0, 2.6, k.y));
  }
  vec3 c = toLin(src.rgb);
  float l = dot(c, W709);
  // Surroundings of the pixel, for local contrast and to spare stretches that are already dark.
  vec2 o = uPx * 14.0;
  float t0 = dot(toLin(texture2D(tSrc, vUv + vec2(o.x, 0.0)).rgb), W709), t1 = dot(toLin(texture2D(tSrc, vUv - vec2(o.x, 0.0)).rgb), W709);
  float t2 = dot(toLin(texture2D(tSrc, vUv + vec2(0.0, o.y * 0.5)).rgb), W709), t3 = dot(toLin(texture2D(tSrc, vUv - vec2(0.0, o.y * 0.5)).rgb), W709);
  float avg = (t0 + t1 + t2 + t3) * 0.25;
  float pool = F.b;
  float g = mix(uGain.x, uGain.y, pool) * (1.0 - uLook.w * (1.0 - smoothstep(3.0, 18.0, d)));
  float pk = max(c.r, max(c.g, c.b)), sat = (pk - min(c.r, min(c.g, c.b))) / max(pk, 1e-4);
  float mark = max(smoothstep(0.25, 0.55, l), smoothstep(0.35, 0.65, sat) * smoothstep(0.03, 0.1, pk)) * road;
  if (g < 1.0) {
    g = mix(1.0, g, 0.8 + 0.2 * smoothstep(0.01, 0.1, avg));
    g = mix(g, max(g, 0.85), mark * uLook.x);
  } else g = mix(g, 1.0, smoothstep(0.4, 0.9, l));
  float grit = clamp(pow((l + 0.01) / (avg + 0.01), uLook.y), 0.7, 1.4);
  vec3 tint = mix(vec3(0.93, 0.98, 1.08), vec3(1.05, 1.0, 0.94), pool);
  vec3 r = c * g * mix(1.0, grit, road * (1.0 - mark)) * mix(vec3(1.0), tint, uLook.z);
  gl_FragColor = vec4(clamp(toS(mix(c, r, w)), 0.0, 1.0), src.a);
}`;

export class TrackPass implements PostOverlay {
  inner: PostOverlay | null = null;
  weight = 0;
  private rt = target('bayTrack', 1, 1, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter });
  private field: TrackField;
  private innerRT: WebGLRenderTarget | null = null;
  private on = false;
  private s: number | undefined;
  private wait = 0;
  private cam: Camera | null = null;
  private u = {
    tSrc: { value: null as Texture | null }, tDepth: { value: null as Texture | null }, tField: { value: null as Texture | null },
    uDepth: { value: new Vector4() } as IUniform, uProj: { value: new Vector3() } as IUniform, uInv: { value: new Matrix4() },
    uBox: { value: new Vector3() }, uGain: { value: new Vector4() }, uLook: { value: new Vector4() }, uPx: { value: [1, 1] },
    uKart: { value: Array.from({ length: KARTS }, () => new Vector4()) }, uKarts: { value: 0 },
  };
  private m = pass('bayTrack', FRAG, this.u);

  constructor(private race: RaceSession, private main: Camera, public look: Look) {
    this.field = new TrackField(race.track, look);
    this.field.layout(look);
    this.u.tField.value = this.field.tex;
  }

  set(look: Look) {
    const a = this.look;
    this.look = look;
    if (a.spacing !== look.spacing || a.length !== look.length || a.across !== look.across) this.field.layout(look);
  }

  begin(w: number, h: number, camera: Camera) {
    this.innerRT = this.inner?.begin(w, h, camera) ?? null;
    this.on = this.weight > 0.001 && camera === this.main;
    if (!this.on) return this.innerRT;
    this.cam = camera;
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    return this.rt;
  }

  end(fs: Fullscreen, depth: Texture, uDepth: IUniform, uProj: IUniform, to: WebGLRenderTarget | null, face: number, mip: number) {
    if (this.on && this.cam) {
      const u = this.u, L = this.look, e = this.cam.matrixWorld.elements, x = e[12]!, y = e[13]!, z = e[14]!;
      if (--this.wait <= 0 && registeredLights().version !== this.field.version) { this.field.layout(L); this.wait = 240; }
      const q = this.race.track.project({ x, y, z }, this.s);
      this.s = q.s;
      this.field.follow(x, q.center.y, z, q.s);
      u.tSrc.value = this.rt.texture; u.tDepth.value = depth; u.uDepth.value = uDepth.value; u.uProj.value = uProj.value;
      u.uInv.value.copy(this.cam.matrixWorld);
      const b = this.field.origin;
      u.uBox.value.set(b.x, b.z, b.size);
      u.uGain.value.set(L.fill, L.peak, L.edge, this.weight);
      u.uLook.value.set(L.keep, L.grit, L.tint, L.fore);
      u.uPx.value[0] = 1 / this.rt.width; u.uPx.value[1] = 1 / this.rt.height;
      const near: [number, Vector3][] = [];
      for (let i = 0; i < this.race.sim.karts.length; i++) {
        const p = this.race.pose(i).pos, dd = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (dd < 170 * 170) near.push([dd, p]);
      }
      near.sort((a, b2) => a[0] - b2[0]);
      u.uKarts.value = Math.min(KARTS, near.length);
      for (let i = 0; i < u.uKarts.value; i++) { const p = near[i]![1]; u.uKart.value[i]!.set(p.x, p.y, p.z, 0); }
      if (this.innerRT) fs.draw(this.m, this.innerRT, 0, 0); else fs.draw(this.m, to, face, mip);
    }
    if (this.innerRT && this.inner) this.inner.end(fs, depth, uDepth, uProj, to, face, mip);
  }

  dispose() { this.rt.dispose(); this.m.dispose(); this.field.dispose(); }
}
