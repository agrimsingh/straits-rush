/** Light shared by every kart, item and effect shader. Follows the scene's lights or the phone look. */
import * as THREE from 'three';
import type { EnvState, WorldContext } from '../../core/world-types';
import type { PhoneLook } from '../core/services';

export interface Rig {
  uSunDir: { value: THREE.Vector3 };
  uSun: { value: THREE.Color };
  uSky: { value: THREE.Color };
  uGround: { value: THREE.Color };
  uFog: { value: THREE.Color };
  /** near, far, density (exp2 when > 0), strength */
  uFogK: { value: THREE.Vector4 };
  /** x night, y time, z fill, w exposure */
  uRig: { value: THREE.Vector4 };
}

export const makeRig = (): Rig => ({
  uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3).normalize() },
  uSun: { value: new THREE.Color(3, 2.8, 2.5) },
  uSky: { value: new THREE.Color(1.1, 1.3, 1.6) },
  uGround: { value: new THREE.Color(0.4, 0.36, 0.32) },
  uFog: { value: new THREE.Color(0.5, 0.6, 0.7) },
  uFogK: { value: new THREE.Vector4(100, 2000, 0, 0) },
  uRig: { value: new THREE.Vector4(0, 0, 0, 1) },
});

export const RIG_GLSL = /* glsl */ `
uniform vec3 uSunDir; uniform vec3 uSun; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uFog; uniform vec4 uFogK; uniform vec4 uRig;
float fogAt(float d) {
  float f = uFogK.z > 0.0 ? 1.0 - exp(-uFogK.z * uFogK.z * d * d) : smoothstep(uFogK.x, uFogK.y, d);
  return f * uFogK.w;
}`;

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), cA = new THREE.Color();
const DAY_SUN = new THREE.Color(3.0, 2.75, 2.4), NIGHT_SUN = new THREE.Color(0.35, 0.42, 0.6);
const DAY_SKY = new THREE.Color(1.05, 1.25, 1.6), NIGHT_SKY = new THREE.Color(0.42, 0.46, 0.62);
const DAY_GND = new THREE.Color(0.42, 0.38, 0.34), NIGHT_GND = new THREE.Color(0.3, 0.24, 0.2);

/** Default light for a time of day. */
export function defaultLight(r: Rig, env: Pick<EnvState, 'night' | 'sunDir'> & { cloud?: number }) {
  const n = env.night, cloud = env.cloud ?? 0.2;
  r.uSunDir.value.set(env.sunDir.x, Math.max(0.3, env.sunDir.y), env.sunDir.z).normalize();
  r.uSun.value.copy(DAY_SUN).multiplyScalar(1 - cloud * 0.6).lerp(NIGHT_SUN, n);
  r.uSky.value.copy(DAY_SKY).lerp(NIGHT_SKY, n);
  r.uGround.value.copy(DAY_GND).lerp(NIGHT_GND, n);
  r.uRig.value.x = n;
}

/** Keep the overall level in a range where karts read, whatever units the source used. */
function settle(c: THREE.Color, lo: number, hi: number, fallback: THREE.Color) {
  const l = lum(c);
  if (!(l > 1e-5)) { c.copy(fallback); return; }
  const want = Math.min(hi, Math.max(lo, l));
  if (want !== l) c.multiplyScalar(want / l);
}

export class LightRig {
  readonly u = makeRig();
  private sun: THREE.DirectionalLight | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private amb: THREE.AmbientLight | null = null;
  private age = 0;

  private scan(scene: THREE.Scene) {
    this.sun = this.hemi = this.amb = null;
    const visit = (o: THREE.Object3D, depth: number) => {
      const l = o as THREE.Light;
      if (l.isLight && l.visible) {
        if ((l as THREE.DirectionalLight).isDirectionalLight) { if (!this.sun || l.intensity > this.sun.intensity) this.sun = l as THREE.DirectionalLight; }
        else if ((l as THREE.HemisphereLight).isHemisphereLight) this.hemi ??= l as THREE.HemisphereLight;
        else if ((l as THREE.AmbientLight).isAmbientLight) this.amb ??= l as THREE.AmbientLight;
      }
      if (depth < 2 && !(o as THREE.Mesh).isMesh) for (let i = 0; i < o.children.length; i++) visit(o.children[i], depth + 1);
    };
    visit(scene, 0);
  }
  rescan() { this.age = 0; }

  update(ctx: Pick<WorldContext, 'scene' | 'env' | 'services' | 'renderer'>, time: number) {
    const r = this.u, look: PhoneLook | undefined = ctx.services.get('phoneLook'), scene = ctx.scene;
    if (!look && this.age-- <= 0) { this.scan(scene); this.age = 120; }
    defaultLight(r, ctx.env);
    const n = look ? look.night ?? look.uniforms.uNight.value : ctx.env.night;
    if (look) {
      const L = look.uniforms;
      // The look's colours multiply albedo directly.
      r.uSunDir.value.copy(L.uSunDir.value);
      r.uSun.value.copy(L.uSunColor.value).multiplyScalar(Math.PI);
      r.uSky.value.copy(L.uSkyColor.value).multiplyScalar(Math.PI);
      r.uGround.value.copy(L.uGroundColor.value).multiplyScalar(Math.PI);
      r.uFog.value.copy(L.uFogColor.value);
      r.uFogK.value.set(L.uFogRange.value.x, Math.max(L.uFogRange.value.x + 1, L.uFogRange.value.y), 0, 1);
    } else if (this.sun || this.hemi || this.amb) {
      if (this.sun) {
        this.sun.getWorldPosition(tmp); this.sun.target.getWorldPosition(tmp2);
        r.uSunDir.value.subVectors(tmp, tmp2);
        r.uSun.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
      }
      if (this.hemi || this.amb) {
        r.uSky.value.setRGB(0, 0, 0); r.uGround.value.setRGB(0, 0, 0);
        if (this.hemi) { r.uSky.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity); r.uGround.value.copy(this.hemi.groundColor).multiplyScalar(this.hemi.intensity); }
        if (this.amb) { cA.copy(this.amb.color).multiplyScalar(this.amb.intensity); r.uSky.value.add(cA); r.uGround.value.add(cA); }
        if (scene.environment) { const e = 0.6 * (scene.environmentIntensity ?? 1) * (1 - 0.8 * n); r.uSky.value.add(cA.setRGB(e * 0.8, e * 0.9, e)); r.uGround.value.add(cA.setRGB(e * 0.3, e * 0.28, e * 0.26)); }
      }
    }
    if (!look || scene.fog) {
      const f = scene.fog as (THREE.Fog & THREE.FogExp2) | null;
      if (f) { r.uFog.value.copy(f.color); if (f.isFogExp2) r.uFogK.value.set(0, 1, f.density, 1); else r.uFogK.value.set(f.near, f.far, 0, 1); }
      else r.uFogK.value.w = 0;
    }
    const d = r.uSunDir.value;
    if (!(d.lengthSq() > 1e-6)) d.set(0.4, 0.8, 0.3);
    d.normalize();
    if (d.y < 0.15) { d.y = 0.15; d.normalize(); }
    // Undo the renderer's exposure so the limits below hold on screen.
    const ex = ctx.renderer?.toneMapping ? Math.max(0.05, ctx.renderer.toneMappingExposure || 1) : 1;
    { r.uSun.value.multiplyScalar(ex); r.uSky.value.multiplyScalar(ex); r.uGround.value.multiplyScalar(ex); }
    settle(r.uSun.value, 0.25, 4.5, cA.copy(DAY_SUN).lerp(NIGHT_SUN, n));
    settle(r.uSky.value, 0.6, 2.4, cA.copy(DAY_SKY).lerp(NIGHT_SKY, n));
    settle(r.uGround.value, 0.2, 1.0, cA.copy(DAY_GND).lerp(NIGHT_GND, n));
    r.uSun.value.multiplyScalar(1 / ex); r.uSky.value.multiplyScalar(1 / ex); r.uGround.value.multiplyScalar(1 / ex);
    r.uRig.value.set(n, time % 1000, 0.1 + 0.25 * n, 1 / ex);
  }
}
