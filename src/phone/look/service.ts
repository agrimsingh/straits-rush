import * as THREE from 'three';
import { DefaultMaterials } from '../../core/materials';
import type { GameOptions, RaceSession, RenderPipeline, View, WorldContext } from '../../core/world-types';
import type { PhoneLook } from '../core/services';
import { phoneTexture, releasePhoneTexture } from '../tex';
import { ENV_SHARE, EnvCapture } from './env';
import type { PhoneLookService, PhoneMaterialOpts } from './index';
import { installChunks, makeMaterial } from './material';
import { makeNoise } from './noise';
import { Glow } from './glow';
import { GROVE_CENTRE } from './grove';
import { WaterProbe } from './probe';
import { MOVING, Stage } from './stage';
import { lookFor, trackAtHour, type Look, type SkyId } from './presets';
import { DynamicResolution, MIN_RATIO, baseRatio } from './resolution';
import { makeSky, skyUniforms, writeSky, type SkyUniforms } from './sky';
import { SKY_STATS } from './skyStats';
import type { V3 } from './tone';
import { Water } from './water';

const col = (c: THREE.Color, v: V3, k = 1) => c.setRGB(v[0] * k, v[1] * k, v[2] * k, THREE.LinearSRGBColorSpace);
const skyPath = (id: SkyId) => `phone/look/sky-${id}.ktx2`;

/** Whether a material takes light from `scene.environment`. */
function needsEnv(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (found || !m) return;
    for (const x of Array.isArray(m) ? m : [m]) if ((x as THREE.MeshStandardMaterial).isMeshStandardMaterial) found = true;
  });
  return found;
}

export function makeUniforms(): PhoneLook['uniforms'] {
  return {
    uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
    uSkyColor: { value: new THREE.Color() }, uGroundColor: { value: new THREE.Color() }, uFogColor: { value: new THREE.Color() },
    uFogRange: { value: new THREE.Vector2(100, 2000) }, uTime: { value: 0 },
  };
}

export function writeUniforms(u: PhoneLook['uniforms'], L: Look) {
  u.uNight.value = L.night;
  u.uSunDir.value.set(...L.lightDir);
  col(u.uSunColor.value, L.sun); col(u.uSkyColor.value, L.sky); col(u.uGroundColor.value, L.ground); col(u.uFogColor.value, L.horizon);
  u.uFogRange.value.set(L.fogNear, L.fogFar);
}

interface Settings { renderScale?: number; dynamicResolution?: boolean }

export class LookService implements PhoneLookService {
  readonly uniforms = makeUniforms();
  readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI);
  readonly fog = new THREE.Fog(0xffffff, 100, 2000);
  readonly dyn = new DynamicResolution();
  look!: Look;
  version = 0;

  private key = '';
  private pending: string | null = null;
  private next: string | null = null;
  private listeners = new Set<(l: PhoneLookService) => void>();
  private noise: THREE.DataTexture | null = null;
  private skyU: SkyUniforms | null = null;
  private water: Water | null = null;
  private env: EnvCapture | null = null;
  private sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private plane: THREE.Mesh | null = null;
  private waterOn = true;
  private photo: { id: SkyId; tex: THREE.Texture } | null = null;
  private loading: { id: SkyId; p: Promise<void> } | null = null;
  private envDirty = true;
  private probe: WaterProbe | null = null;
  private anchors: number[] = [];
  private primed = false;
  private loaded = false;
  private movers = new Set<THREE.Object3D>();
  private stage: Stage | null = null;
  private glow: Glow | null = null;
  private wantEnv = false;
  private envScan = 0;
  private bufW = 1; private bufH = 1;
  private live = false;
  private W = 1; private H = 1; private cap = 1; private userScale = 1;
  private fixed: number;
  private dynAllowed: boolean;
  private exposureBias: number;

  constructor(private ctx: WorldContext) {
    const q = ctx.params.raw;
    this.fixed = Number(q.get('dpr')) || 0;
    this.dynAllowed = !this.fixed && q.get('dynres') !== '0' && !ctx.params.manual;
    this.dyn.enabled = this.dynAllowed;
    this.exposureBias = Number(q.get('exposure')) || 1;
    this.waterOn = q.get('water') !== '0';
    installChunks();
    ctx.renderer.toneMapping = THREE.CustomToneMapping;
    this.sun.name = 'phone-sun'; this.hemi.name = 'phone-fill';
    ctx.scene.add(this.sun, this.sun.target, this.hemi);
    ctx.scene.fog = this.fog;

    // Learn the track before its view is built, so content made there sees the final light.
    const game = ctx.game, start = game.start.bind(game);
    game.start = (o: GameOptions, ...rest: unknown[]) => {
      this.next = o?.track ?? null;
      return (start as (...a: unknown[]) => ReturnType<typeof start>)(o, ...rest);
    };
    ctx.events.on('race:loaded', () => { this.loaded = true; this.stage?.loaded(); this.findEnv(); });
    ctx.events.on('env:changed', () => this.refresh(ctx.race?.track.def.id ?? this.next ?? trackAtHour(ctx.env.timeOfDay)));
    (ctx.events as unknown as { on(t: string, f: (e: { settings?: Settings }) => void): void }).on('ui:settings', (e) => this.settings(e.settings));
    this.refresh(ctx.params.track ?? null);
  }

  get night() { return this.look.night; }
  get phase() { return this.look.phase; }
  get track() { return this.look.track; }
  get exposure() { return this.look.exposure * this.exposureBias; }
  /** True while the glow pass reads marks from canvas alpha. */
  get glowMask() { return !!this.stage?.mask.value; }
  get envMap() { this.ensure(); this.useEnv(); return this.env?.texture ?? null; }

  material(o: PhoneMaterialOpts) { return makeMaterial(this.uniforms, o); }
  onChange(fn: (l: PhoneLookService) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  waterMaterial() { this.ensure(); return this.water!.material; }
  setWater(on: boolean) { this.waterOn = on; if (this.plane) this.plane.visible = on && this.ctx.surfaceVisible; }

  refresh(track: string | null) {
    const e = this.ctx.env, key = `${e.timeOfDay.toFixed(2)}|${e.weather}|${track}`;
    if (key !== this.key) {
      this.key = key;
      const L = (this.look = lookFor(e.timeOfDay, e.weather, track));
      this.version++;
      writeUniforms(this.uniforms, L);
      col(this.sun.color, L.sun);
      this.sun.intensity = Math.PI;
      this.sun.position.set(L.lightDir[0] * 100, L.lightDir[1] * 100, L.lightDir[2] * 100);
      // Stock materials take the rest of the fill from the environment map.
      col(this.hemi.color, L.sky); col(this.hemi.groundColor, L.ground);
      this.hemi.intensity = Math.PI * (1 - ENV_SHARE);
      col(this.fog.color, L.horizon); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
      this.ctx.renderer.toneMappingExposure = this.exposure;
      this.applySky();
      this.envDirty = true;
      for (const fn of this.listeners) fn(this);
    }
    e.night = this.look.night;
    e.sunDir.x = this.look.sunDir[0]; e.sunDir.y = this.look.sunDir[1]; e.sunDir.z = this.look.sunDir[2];
    e.exposure = this.exposure;
  }

  private ensure() {
    if (this.skyU) return;
    this.noise = makeNoise();
    this.skyU = skyUniforms(this.uniforms, this.noise);
    this.water = new Water(this.skyU);
    this.env = new EnvCapture(this.ctx.renderer, this.skyU);
    this.applySky();
  }

  private applySky() {
    if (!this.skyU) return;
    const ok = this.photo && this.photo.id === this.look.skyId;
    this.skyU.uSkyMap.value = ok ? this.photo!.tex : this.noise!;
    writeSky(this.skyU, this.look, ok ? SKY_STATS[this.look.skyId].range : null);
    this.water!.apply(this.look, this.exposure);
    this.probe?.invalidate();
  }

  private loadSky(): Promise<void> {
    const id = this.look.skyId;
    if (this.photo?.id === id || this.look.overcast >= 1 || this.ctx.params.raw.get('hdri') === '0') return Promise.resolve();
    if (this.loading?.id === id) return this.loading.p;
    const p = phoneTexture(this.ctx, skyPath(id), { srgb: true, repeat: true, flipY: false, maxSize: 2048 }).then((tex) => {
      if (this.loading?.id !== id) { releasePhoneTexture(this.ctx, skyPath(id)); return; }
      this.loading = null;
      if (!this.live) { releasePhoneTexture(this.ctx, skyPath(id)); return; }
      this.dropSky();
      this.photo = { id, tex };
      this.applySky();
      this.envDirty = true;
    }, (err) => { console.warn('[look] sky unavailable', err); if (this.loading?.id === id) this.loading = null; });
    this.loading = { id, p };
    return p;
  }

  private dropSky() {
    if (!this.photo) return;
    if (this.skyU) this.skyU.uSkyMap.value = this.noise!;
    releasePhoneTexture(this.ctx, skyPath(this.photo.id));
    this.photo = null;
  }

  /** The reflection map is made only once something reads it. */
  private useEnv() { this.wantEnv = true; this.captureEnv(); }
  private findEnv() { if (!this.wantEnv && this.env && needsEnv(this.ctx.scene)) this.useEnv(); }

  private captureEnv() {
    if (!this.envDirty || !this.env || !this.wantEnv) return;
    this.envDirty = false;
    this.ctx.scene.environment = this.env.capture(this.look);
    this.ctx.scene.environmentIntensity = 1;
  }

  /** Called once systems start. */
  install() {
    const ctx = this.ctx;
    this.ensure();
    const mats = new DefaultMaterials();
    mats.register('water', () => this.water!.material);
    ctx.services.provide('materials', mats);
    const q = ctx.params.raw;
    if (q.get('relight') !== '0') this.stage = new Stage(ctx);
    ctx.services.provide('pipeline', this.pipeline());
    if (ctx.sandbox) void this.begin(null);
  }

  async begin(track: string | null, race: RaceSession | null = null) {
    this.ensure();
    this.live = true;
    this.pending = track;
    this.next = null;
    this.refresh(track);
    this.settings(this.ctx.services.get<Settings>('uiSettings'));
    if (!this.sky) { this.sky = makeSky(this.skyU!); this.ctx.scene.add(this.sky); }
    if (!this.plane && this.ctx.inCity) {
      this.plane = this.water!.makePlane(this.ctx.city.waterY);
      this.plane.visible = this.waterOn;
      this.ctx.cityRoot.add(this.plane);
    }
    this.dyn.settle(4);
    if (race && this.plane) this.makeProbe(race);
    if (race && this.stage) {
      const L = this.look, q = this.ctx.params.raw;
      this.stage.begin(race, L);
      this.skyU!.uShow.value.set(GROVE_CENTRE.x, GROVE_CENTRE.y, GROVE_CENTRE.z, this.stage.show ? 1 : 0);
      if (L.night > 0.5 && L.bloom > 0.05 && q.get('glow') !== '0' && q.get('post') !== '0') {
        this.glow = new Glow(this.ctx.renderer);
        this.glow.gain = L.bloom * 1.3;
        this.glow.saturation = L.grade.saturation ?? 1.15;
        this.stage.mask.value = this.glow.masked ? 1 : 0;
      }
    }
    await this.loadSky();
    this.captureEnv();
  }

  private makeProbe(race: RaceSession) {
    const w = this.look.water, ctx = this.ctx;
    if (w.reach <= 0 || ctx.params.raw.get('reflect') === '0') return;
    const A: number[] = (this.anchors = []);
    const t = race.track, y = ctx.city.waterY;
    if (t.def.water?.length) for (let s = 0; s < t.length; s += 20) {
      const m = t.sampleAt(s);
      if (m.traversal === 'water' || m.surface === 'water' || (m.center.y < y + 0.5 && t.waterAt?.(m.center))) A.push(m.center.x, m.center.z);
    }
    if (!A.length && w.at) A.push(w.at[0], w.at[1]);
    if (!A.length) return;
    const water = this.water!.material;
    const hide = (o: THREE.Object3D): boolean => {
      const d = o.userData;
      if (d.reflection === true) return false;
      if (o === this.sky || o === this.plane || this.movers.has(o) || d.noReflection || d.reflection === false || MOVING.test(o.name)) return true;
      const m = o as THREE.Mesh;
      if (!m.isMesh) return (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (o as THREE.Line).isLine || false;
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
      return !mat || mat === water || (mat.transparent && !mat.depthWrite);
    };
    this.probe = new WaterProbe(ctx.renderer, ctx.scene, hide, this.noise!);
    this.probe.configure(w.reach, Math.min(40, Math.max(12, w.reach * 0.2)), Math.max(35, w.reach * 0.4));
    this.probe.onStart = () => {
      this.movers.clear();
      const views = ctx.services.get<{ views?: readonly { root?: THREE.Object3D }[] }>('vehicles')?.views;
      if (views) for (const v of views) if (v?.root) this.movers.add(v.root);
    };
    this.water!.bind(this.probe);
    this.primed = false;
  }

  private stepProbe(dt: number, cam: THREE.Camera) {
    const p = this.probe, A = this.anchors;
    if (!p || !this.plane?.visible) return;
    const cx = cam.position.x, cz = cam.position.z;
    let best = 0, bd = Infinity;
    for (let i = 0; i < A.length; i += 2) { const d = (A[i] - cx) ** 2 + (A[i + 1] - cz) ** 2; if (d < bd) { bd = d; best = i; } }
    const y = this.ctx.city.waterY + 3, lim = Math.max(120, this.look.water.reach * 0.8);
    if (!this.primed) {
      if (!this.loaded) return;
      this.primed = true;
      this.ctx.scene.updateMatrixWorld();
      this.stage?.suspend(true);
      p.prime(A[best], y, A[best + 1]);
      this.stage?.suspend(false);
      if (bd > lim * lim) p.show(false, 1);
    } else if (dt > 0) {
      const near = bd < lim * lim;
      p.show(near, dt);
      if (near) { this.stage?.suspend(true); p.update(dt, A[best], y, A[best + 1]); this.stage?.suspend(false); }
    }
  }

  end() {
    this.live = false;
    this.water?.setShore(null);
    this.stage?.end();
    if (this.stage) this.stage.mask.value = 0;
    this.glow?.dispose(); this.glow = null;
    if (this.skyU) this.skyU.uShow.value.w = 0;
    this.loaded = false;
    this.pending = null;
    if (this.probe) { this.water!.bind(null); this.probe.dispose(); this.probe = null; this.movers.clear(); }
    this.loading = null;
    if (this.sky) { this.sky.removeFromParent(); this.sky.geometry.dispose(); this.sky.material.dispose(); this.sky = null; }
    if (this.plane) { this.plane.removeFromParent(); this.plane.geometry.dispose(); this.plane = null; }
    this.dropSky();
    this.applySky();
    this.waterOn = this.ctx.params.raw.get('water') !== '0';
  }

  update(time: number) {
    // Wrapped so mediump-friendly offsets stay precise over long sessions.
    this.uniforms.uTime.value = time % 3600;
    if (this.ctx.env.timeScale && this.live) this.refresh(this.pending);
  }

  private settings(s?: Settings) {
    if (!s) return;
    const scale = typeof s.renderScale === 'number' && s.renderScale > 0 ? s.renderScale : 1;
    const on = this.dynAllowed && s.dynamicResolution !== false;
    if (on !== this.dyn.enabled) { this.dyn.enabled = on; if (!on) this.dyn.reset(); this.applySize(); }
    this.setRenderScale(scale);
  }

  setRenderScale(s: number) {
    const v = Math.min(1.5, Math.max(0.5, s || 1));
    if (v === this.userScale) return;
    this.userScale = v; this.applySize();
  }

  get pixelRatio() { return this.ctx.renderer.getPixelRatio(); }

  private applySize() {
    const dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
    const base = this.fixed || Math.min(Math.max(dpr, 1), baseRatio(this.W, this.H, dpr, this.cap) * this.userScale);
    this.dyn.setMinScale(Math.min(1, MIN_RATIO / base));
    const r = this.ctx.renderer, pr = this.fixed || base * this.dyn.scale;
    r.setDrawingBufferSize(this.W, this.H, pr);
    this.bufW = r.domElement.width; this.bufH = r.domElement.height;
  }

  private pipeline(): RenderPipeline & { setRenderScale(s: number): void } {
    const r = this.ctx.renderer, ctx = this.ctx;
    return {
      setRenderScale: (s) => this.setRenderScale(s),
      resize: (w, h, pr) => { this.W = Math.max(1, w); this.H = Math.max(1, h); this.cap = pr; this.applySize(); },
      render: (dt: number, views: View[]) => {
        if (this.live) {
          if (this.photo?.id !== this.look.skyId && !this.loading && this.ctx.env.timeScale) void this.loadSky();
          if (this.envDirty && !this.loading) this.captureEnv();
          if (!this.wantEnv && (this.envScan -= dt) <= 0) { this.envScan = 2; this.findEnv(); }
          if (ctx.race && dt > 0 && this.dyn.frame(dt)) this.applySize();
        }
        if (views.length === 1) {
          const v = views[0], a = this.W / this.H;
          if (v.camera.aspect !== a) { v.camera.aspect = a; v.camera.updateProjectionMatrix(); }
          const st = this.live ? this.stage : null;
          // Glow is shed first when frames run long.
          const glow = st && this.glow && this.dyn.level < 3 ? this.glow : null;
          if (st) {
            st.mask.value = glow?.masked ? 1 : 0;
            st.frame(dt, v.camera, this.bufW, this.bufH);
            this.water!.u.uMark.value.set(st.mask.value, st.relight.u.plGlow.value.y);
            this.water!.setShore(st.shore);
          }
          if (this.live && this.probe) this.stepProbe(dt, v.camera);
          r.render(ctx.scene, v.camera);
          glow?.draw(this.bufW, this.bufH);
          return;
        }
        if (this.stage) { this.stage.mask.value = 0; this.stage.relight.u.plGlow.value.x = 0; this.stage.suspend(true); }
        if (this.water) this.water.u.uMark.value.x = 0;
        r.setScissorTest(true);
        for (const v of views) {
          const { x, y, w, h } = v.viewport, a = (this.W * w) / (this.H * h);
          if (v.camera.aspect !== a) { v.camera.aspect = a; v.camera.updateProjectionMatrix(); }
          r.setViewport(x * this.W, y * this.H, w * this.W, h * this.H); r.setScissor(x * this.W, y * this.H, w * this.W, h * this.H);
          r.render(ctx.scene, v.camera);
        }
        r.setScissorTest(false); r.setViewport(0, 0, this.W, this.H);
      },
    };
  }
}

export const lookOf = (ctx: WorldContext) => ctx.services.get('phoneLook') as LookService | undefined;
