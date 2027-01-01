/** The richer effects tier used in races on high and ultra. */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { liveEnv, type LightInfo } from '../../../vehicles/core/renderBridge';
import type { VehicleView } from '../../../vehicles/core/types';
import type { FxWorld } from '../core/types';
import { BEAM_PEAK, BEAM_RANGE, BEAM_TINT, beamExposure, beamOutput, beamUnderLamps, kartLamps, StreetLight } from '../lib/lamps';
import { emissiveGain, fxMaterial, type FxUniforms } from '../lib/light';
import { Frames, ParticleBatch, type ParticleInit } from '../lib/particles';
import { Shape } from '../lib/shaders';
import { AIR_FRAG, AIR_VERT, COMPOSE_FRAG, COMPOSE_VERT, MEDIA_GLSL, VOLUME_FRAG, VOLUME_VERT } from './glsl';
import { LightKind, MAX_RICH_LIGHTS, RICH_LIGHT_GLSL, RichLights, richLightsInstalled, richLightUniform } from './lights';
import { noise3d } from './noise3d';
import { richParticleFrag, richParticleVert, richRibbonFrag, richRibbonVert } from './patch';
import { hasSunCascades, SCENE_GLSL, SceneGrab } from './scene';

export const richShaders = () => ({ pv: richParticleVert(), pf: richParticleFrag(), rv: richRibbonVert(), rf: richRibbonFrag() });

/** 0 off, 1 high, 2 ultra. */
export function richTier(w: Partial<FxWorld>): number {
  const level = w.quality?.level ?? 0;
  if (level < 2 || !w.race) return 0;
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('fxrich') === '0') return 0;
  return level >= 3 ? 2 : 1;
}

const p = new THREE.Vector3(), d = new THREE.Vector3(), f = new THREE.Vector3();
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export class RichFx {
  readonly volume: ParticleBatch;
  readonly lights: RichLights;
  /** The dedicated lights reach scene materials. */
  readonly lit: boolean;
  readonly grab: SceneGrab;
  private mats: THREE.ShaderMaterial[] = [];
  private air: THREE.Mesh;
  private media = { value: new THREE.Vector4() };
  private airU = { uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() } };
  private tmp: ParticleInit = { x: 0, y: 0, z: 0 };
  private brakes = new Map<number, number>();
  private street = new StreetLight();
  private underLamps = -1;
  readonly camVel = new THREE.Vector3();

  constructor(private w: FxWorld, readonly tier: number, u: FxUniforms, private light: LightInfo, frames: Frames, rand: () => number, shared: THREE.ShaderMaterial[]) {
    const ultra = tier > 1;
    this.lit = richLightsInstalled() && !!liveEnv();
    this.lights = new RichLights(ultra ? MAX_RICH_LIGHTS : 8);
    this.grab = new SceneGrab(w.root, w.camera, hasSunCascades(w.renderer, w.root));
    const extra = { uVol: { value: noise3d() }, uFxRich: richLightUniform, uMedia: this.media };
    const adopt = (m: THREE.ShaderMaterial) => { Object.assign(m.uniforms, extra); this.grab.use(m); return m; };
    shared.forEach(adopt);
    const head = SCENE_GLSL + RICH_LIGHT_GLSL + MEDIA_GLSL;
    const vm = adopt(fxMaterial('fx-volume', u, SCENE_GLSL + VOLUME_VERT, head + VOLUME_FRAG));
    vm.defines.STEPS = ultra ? 14 : 10; vm.depthTest = false;
    const am = adopt(fxMaterial('fx-air', u, AIR_VERT, head + AIR_FRAG, this.airU));
    am.defines.AIR_STEPS = ultra ? 12 : 8; am.depthTest = false;
    const cm = adopt(fxMaterial('fx-media', u, COMPOSE_VERT, SCENE_GLSL + COMPOSE_FRAG, this.lowU));
    cm.depthTest = false;
    // Media render into a reduced buffer with its own texel scale.
    vm.uniforms.uScene = am.uniforms.uScene = this.lowScene;
    this.mats.push(vm, am, cm);

    this.volume = new ParticleBatch(true, ultra ? 700 : 400, vm, frames, rand);
    this.volume.mesh.name = 'fx-volume'; this.volume.mesh.renderOrder = 10;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.air = new THREE.Mesh(g, am);
    this.air.name = 'fx-air'; this.air.frustumCulled = false; this.air.renderOrder = 8; this.air.visible = false;
    this.air.userData.noMerge = true; this.air.userData.reflection = false;
    this.air.onBeforeRender = (_r, _s, cam) => { this.airU.uInvProj.value.copy(cam.projectionMatrixInverse); this.airU.uCamWorld.value.copy(cam.matrixWorld); am.uniformsNeedUpdate = true; };
    this.low.add(this.air, this.volume.mesh);
    this.compose = new THREE.Mesh(g, cm);
    this.compose.name = 'fx-media'; this.compose.frustumCulled = false; this.compose.renderOrder = 9.5; this.compose.visible = false;
    this.compose.userData.noMerge = true; this.compose.userData.reflection = false;
    this.grab.after = (r, cam) => this.drawLow(r, cam);
    w.root.add(this.compose);
  }

  private low = new THREE.Scene();
  private lowRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private lowScene = { value: new THREE.Vector4() };
  private lowU = { uLow: { value: null as THREE.Texture | null }, uFull: { value: new THREE.Vector2() } };
  private compose: THREE.Mesh;
  private clear = new THREE.Color();

  private drawLow(r: THREE.WebGLRenderer, cam: THREE.Camera) {
    const src = r.getRenderTarget();
    if (!src || !this.compose.visible) return;
    const s = this.grab.uniforms.uScene.value, W = Math.round(1 / s.x), H = Math.round(1 / s.y);
    // Keep the buffer near 540 lines on ultra and 400 on high.
    const k = Math.min(1, (this.tier > 1 ? 540 : 400) / H), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
    if (this.lowRT.width !== w || this.lowRT.height !== h) this.lowRT.setSize(w, h);
    this.lowScene.value.set(1 / w, 1 / h, s.z, s.w);
    this.lowU.uLow.value = this.lowRT.texture; this.lowU.uFull.value.set(s.x, s.y);
    const auto = r.autoClear, alpha = r.getClearAlpha();
    r.getClearColor(this.clear);
    r.autoClear = false;
    r.setRenderTarget(this.lowRT); r.setClearColor(0x000000, 0); r.clear(true, false, false);
    r.render(this.low, cam);
    r.setClearColor(this.clear, alpha); r.autoClear = auto;
    r.setRenderTarget(src);
  }

  /** Where a particle belongs on this tier, or null to keep the shared batch. May rewrite `out`. */
  route(q: ParticleInit, lit: boolean): ParticleBatch | null {
    const s = q.shape ?? 0;
    if (s === Shape.Volume) return this.volume;
    if (lit && (s === Shape.Smoke || s === Shape.Wisp || s === Shape.Billow || s === Shape.Haze) && q.ny === undefined && q.ax === undefined) return this.volume;
    return null;
  }
  /** Translate a shared vapour sprite into a volume. */
  convert(q: ParticleInit): ParticleInit {
    const s = q.shape;
    if (s === Shape.Volume) return q;
    const o = Object.assign(this.tmp, CLEAR, q);
    o.shape = Shape.Volume;
    const a = q.alpha ?? 0.35;
    if (s === Shape.Haze) { o.param = 2; o.alpha = a * 0.8; o.core = 0.3; }
    else if (s === Shape.Billow) { o.param = (q.param ?? 0) > 1.5 ? 4 : q.param ?? 0; o.alpha = a; }
    else { o.param = s === Shape.Wisp ? 2 : 0.3; o.alpha = a * (s === Shape.Wisp ? 0.7 : 0.75); }
    if (s !== Shape.Haze && s !== Shape.Billow) o.aspect = q.aspect ?? 1;
    return o;
  }

  /** One frame of short-range coloured light. `power` is display-referred. */
  spill(at: Vec3, c: THREE.Color, power: number, range: number) {
    if (!this.lit) return;
    const k = power * emissiveGain(this.light) * (0.5 + 0.7 * this.light.night);
    this.lights.add(LightKind.Point, at, c.r * k, c.g * k, c.b * k, range);
  }

  step(dt: number, wind: Vec3, time: number) {
    const hero = this.w.vehicles[this.w.focus], v = hero?.state.kart?.vel;
    if (v) this.camVel.set(v.x, v.y, v.z); else this.camVel.set(0, 0, 0);
    this.volume.step(dt, wind.x, wind.z, time);
    if (dt > 0) this.lamps(dt);
  }

  private lamps(dt: number) {
    if (!this.lit) return;
    const env = liveEnv()!, night = clamp01(this.light.night), indoor = clamp01(env.indoor ?? 0);
    const on = Math.max(THREE.MathUtils.smoothstep(night, 0.08, 0.6), indoor * 0.7, clamp01(env.rain ?? 0) * 0.35);
    const gain = emissiveGain(this.light);
    const beam = beamOutput(night, indoor, env.rain ?? 0) * (1 - 0.4 * clamp01(env.wetness ?? 0)) * beamExposure(this.light.exposureComp);
    const lead = this.w.vehicles[this.w.focus];
    if (beam > 0.01 && lead) {
      const want = beamUnderLamps(this.street.at(lead.root.position, dt));
      this.underLamps = this.underLamps < 0 || env.capture ? want : this.underLamps + (want - this.underLamps) * (1 - Math.exp(-2 * dt));
    }
    const lit = Math.max(this.underLamps, 0);
    for (const v of this.w.vehicles) {
      if (!v) continue;
      const st = v.state;
      if (v.carry.active || st.mode === 'respawn' || !v.root.visible) continue;
      const hero = v.id === this.w.focus;
      if (!hero && v.root.position.distanceToSquared(this.w.camera.position) > 3600) continue;
      const want = clamp01(Math.max(st.brake, st.kart?.prevInput?.brake ?? 0));
      const prev = this.brakes.get(v.id) ?? 0, br = prev + (want - prev) * (1 - Math.exp(-14 * dt));
      this.brakes.set(v.id, br);
      v.toWorld(O, p); v.toWorld(FWD, f).sub(p).normalize();
      const water = st.mode === 'water' ? 0.3 : st.mode === 'glide' ? 0.15 : 1;
      if (beam > 0.01) {
        anchor(v, v.anchors.headlights, HEAD, p);
        p.y += 0.3;
        // The stored output keeps the scale that authored road surfaces read; the scale maps it to the shared beam.
        const k = 28 * Math.max(on, 0.05) * gain * water * kartLamps.head;
        // 1.25 undoes the albedo easing of the hook on typical asphalt.
        const scale = (BEAM_PEAK * 1.25 * beam * lit) / (28 * Math.max(on, 0.05) * gain);
        this.lights.add(LightKind.Head, p, k * BEAM_TINT[0], k * BEAM_TINT[1], k * BEAM_TINT[2], hero ? BEAM_RANGE : BEAM_RANGE * 0.75, f, scale);
      }
      const tail = (0.8 * on + 3 * br * (0.25 + 0.75 * on)) * gain * water;
      if (tail > 0.01) {
        anchor(v, v.anchors.taillights, TAIL, p).addScaledVector(f, -0.25);
        d.copy(f).negate(); d.y -= 0.5; d.normalize();
        this.lights.add(LightKind.Tail, p, tail, tail * 0.04, tail * 0.02, 6, d);
      }
    }
  }

  flush(cam: Vec3, hold: boolean) {
    this.volume.flush(cam, hold);
    if (!hold) this.lights.upload(cam);
    const env = liveEnv(), wet = clamp01(Math.max(env?.rain ?? 0, (env?.wetness ?? this.w.env?.wetness ?? 0) * 0.6));
    const haze = clamp01(((env?.haze ?? 1) - 1) * 0.5);
    this.media.value.set(0.006 + 0.03 * wet + 0.02 * haze, this.lit ? 1 : 0, wet, clamp01(Math.max((env?.rain ?? 0), haze)));
    this.air.visible = this.lit && this.lights.count > 0;
    this.compose.visible = this.volume.drawn > 0 || this.air.visible;
    this.grab.wantColor = this.refract;
    this.grab.mesh.visible = this.volume.drawn > 0 || this.air.visible || this.busy;
  }
  /** Other batches that read the grab are visible. */
  busy = false;
  /** Water spray that samples scene colour is in view. */
  refract = false;

  dispose() {
    this.volume.dispose(); this.grab.dispose();
    this.compose.removeFromParent(); this.air.geometry.dispose(); this.lowRT.dispose();
    for (const m of this.mats) m.dispose();
    this.lights.clear();
  }
}

const O = [0, 0, 0] as const, FWD = [0, 0, -1] as const, HEAD = [0, 0.45, -1] as const, TAIL = [0, 0.45, 1] as const;
const mid = [0, 0, 0];
function anchor(v: VehicleView, list: readonly (readonly number[])[] | undefined, fallback: readonly [number, number, number], o: THREE.Vector3) {
  if (!list?.length) return v.toWorld(fallback, o);
  mid[0] = mid[1] = mid[2] = 0;
  for (const a of list) { mid[0] += a[0] / list.length; mid[1] += a[1] / list.length; mid[2] += a[2] / list.length; }
  return v.toWorld(mid as unknown as [number, number, number], o);
}
const CLEAR: Record<string, undefined> = {};
for (const k of 'vx vy vz cx cy cz carryDecay frame carryStretch shape lit life age size size1 color color1 intensity intensity1 alpha fadeIn fadeOut drag gravity wind turb floor bounce stretch maxStretch ax ay az nx ny nz rot spin aspect cover core param seed glow glowI push'.split(' ')) CLEAR[k] = undefined;
