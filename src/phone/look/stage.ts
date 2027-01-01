import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../core/world-types';
import type { TrackRuntime } from '../../sim/trackTypes';
import { LightField, type Lamp } from './field';
import { GROVE, GROVE_CENTRE, GroveGlow, skywayRails } from './grove';
import { MassField } from './mass';
import type { Look } from './presets';
import { Relighter, roleOf } from './relight';
import { SHADOW_DEPTH, SunShadow } from './sunShadow';
import { collectCasters, depthTarget } from './target';
import { lum } from './tone';

const vp = new THREE.Matrix4(), fwd = new THREE.Vector3();

/** Things that move or are drawn flat over the scene. */
export const MOVING = /^(phone-fx|phone-sky|contactshadow|kart|vehicle|item|pickup|coin|recovery|skip)/i;
const noCast = (o: THREE.Object3D) => MOVING.test(o.name) || o.name === 'water' || o.userData.noShadow === true || o.userData.castShadow === false;

/** Square around a track that the baked mass field covers. */
export function massBounds(track: TrackRuntime) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity;
  for (let s = 0; s <= track.length; s += 20) {
    const c = track.sampleAt(s).center;
    x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z); y0 = Math.min(y0, c.y);
  }
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, size: Math.min(2400, Math.max(x1 - x0, z1 - z0) + 500), y0: Math.min(y0, 4) - 4 };
}

/** Per-race spatial lighting: sun shadows by day, lamp pools after dark, sky occlusion always. */
export class Stage {
  readonly relight: Relighter;
  /** 1 while the glow pass reads marks from canvas alpha. */
  readonly mask = { value: 0 };
  readonly clock = { value: 0 };
  private blank: THREE.DataTexture;
  private blankShadow: THREE.WebGLRenderTarget;
  private shadow: SunShadow | null = null;
  private mass: MassField | null = null;
  private field: LightField | null = null;
  private race: RaceSession | null = null;
  private look: Look | null = null;
  private ready = false;
  private primed = false;
  private sunny = false;
  private scan = 0;
  private dir = new THREE.Vector3();
  private grove: GroveGlow | null = null;

  constructor(private ctx: WorldContext) {
    this.blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); this.blank.needsUpdate = true;
    this.blankShadow = depthTarget(1, true);
    const r = ctx.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.blankShadow); r.clear(); r.setRenderTarget(prev);
    this.relight = new Relighter(this.blank, this.blankShadow.depthTexture!);
  }

  get show() { return !!this.grove; }
  /** The baked field when its first channel holds nearness to the bank. */
  get shore() { return this.mass && !this.shadow ? this.mass : null; }

  begin(race: RaceSession, L: Look) {
    this.end();
    this.race = race; this.look = L;
    const u = this.relight.u, q = this.ctx.params.raw;
    this.dir.set(...L.lightDir);
    u.plSunDir.value.copy(this.dir);
    const night = L.night > 0.5;
    u.plView.value.w = night ? 1 : 0;
    u.plView.value.z = 0;
    u.plShowP.value.w = 0;
    if (night) {
      const N = L.light, lamps: Lamp[] = [];
      const show = L.track === 'supertree-loop';
      if (show) {
        for (const t of GROVE) lamps.push({ x: t.x, z: t.z, r: 14 + t.h * 0.6, k: t.c === 0 ? 0.4 : 0.5, accent: t.c !== 1 });
        this.grove = new GroveGlow(this.clock, this.mask, 1, skywayRails(race.track));
        race.root.add(this.grove.mesh);
      }
      u.plShowP.value.set(GROVE_CENTRE.x, GROVE_CENTRE.y, GROVE_CENTRE.z, show ? 1 : 0);
      this.field = new LightField(race.track, N, lamps);
      u.plField.value = this.field.texture;
      u.plRect.value.copy(this.field.rect);
      u.plY.value.set(this.field.yRange.x, this.field.yRange.y, N.height, N.floor);
      // Ease in through dusk.
      const k = Math.min(1, (L.night - 0.5) * 4);
      u.plWarm.value.set(...N.warm).multiplyScalar(k);
      u.plCool.value.set(...N.cool).multiplyScalar(k);
      u.plDim.value.set(1 + (N.dim[0] - 1) * k, 1 + (N.dim[1] - 1) * k, 1 + (N.dim[2] - 1) * k);
    }
    this.sunny = !night && q.get('shadows') !== '0' && L.overcast < 0.8 && L.elevation > 2;
    u.plKnee.value = L.light.knee;
    u.plMisc.value.set(0, L.light.baked, night ? 0.5 : 0.3, q.get('ao') === '0' ? 0 : night ? 0.6 : 1);
    u.plShadowP.value.w = 0;
    // Landmarks carry fixed light weights; bring them in line with the scene's contrast.
    u.plLm.value.set(Math.min(1.3, (lum(L.sky) * 1.6) / 0.68), (lum(L.sun) * 0.9) / 0.85, L.light.facade, L.light.leaves);
    u.plGlow.value.set(0, L.grade.threshold ?? 2.2 - 1.3 * L.night, 0, 0);
    const day = 1 - L.night;
    u.plHaze.value.set(L.horizon[0] * 0.95, L.horizon[1] * 0.97, L.horizon[2], L.haze);
    u.plHazeSun.value.set(L.glow[0] * 0.8 * day, L.glow[1] * 0.8 * day, L.glow[2] * 0.8 * day, 0.6);
  }

  /** The race is built: adopt its materials before their shaders compile. */
  loaded() {
    if (!this.race) return;
    this.ready = true;
    this.adopt();
  }

  private adopt() {
    this.relight.apply(this.ctx.scene, (o) => o.name === 'phone-sky' || o.name === 'phone-fx-root' || o.name === 'water');
  }

  private guard = (on: boolean) => {
    const u = this.relight.u;
    u.plView.value.z = on ? 0 : 1;
    u.plShadowMap.value = on || !this.shadow?.valid ? this.blankShadow.depthTexture! : this.shadow.texture;
  };

  /** Suspend spatial light while another camera draws. */
  suspend(on: boolean) { this.relight.u.plView.value.z = on || !this.primed ? 0 : 1; }

  private prime(x: number, y: number, z: number) {
    const ctx = this.ctx, u = this.relight.u, race = this.race!, L = this.look!;
    ctx.scene.updateMatrixWorld();
    this.adopt();
    const city = collectCasters([ctx.cityRoot], noCast);
    const info = ctx.services.get<{ scene?: { root?: THREE.Object3D; header?: { sun?: number[]; chunks?: { far?: number }[] } } | null }>('phoneCity')?.scene;
    const baked = this.relight.city, sun = info?.header?.sun;
    if (this.sunny) {
      if (baked?.shadows && (!sun || this.dir.dot(fwd.set(sun[0], sun[1], sun[2]).normalize()) > 0.97)) {
        // Share the city's baked shadows: no extra memory and every surface agrees.
        u.plCeil.value = baked.map; u.plCeilR.value.copy(baked.rect); u.plCeilP.value.set(baked.scale, 1 - L.overcast, 0, 0);
      } else {
        const s = (this.shadow = new SunShadow(ctx.renderer, ctx.scene, this.dir));
        u.plShadowP.value.set(1 / s.size, s.texel * 1.5, 0.3 / SHADOW_DEPTH, 1 - L.overcast);
      }
    }
    if (ctx.params.raw.get('ao') !== '0' || this.shadow) {
      // Buildings and ground only: tree cards, close-up detail and track furniture stay out.
      const detail = new Set<THREE.Object3D>();
      const ch = info?.header?.chunks, kids = info?.root?.children;
      if (ch && kids && ch.length === kids.length) ch.forEach((c, i) => { if (c.far !== undefined) detail.add(kids[i]); });
      const solid = city.filter((c) => { const r = roleOf(c.mat); return !detail.has(c.o) && (r === 'solid' || r === 'baked' || r === 'ground'); });
      if (solid.some((c) => roleOf(c.mat) !== 'ground')) {
        const b = massBounds(race.track);
        this.guard(true);
        try { this.mass = new MassField(ctx.renderer, ctx.scene, solid, b.x, b.z, b.size, b.y0, this.shadow ? this.dir : null, this.shadow ? 1024 : 512, ctx.city?.waterY ?? b.y0 + 1); }
        finally { this.guard(false); }
        u.plMass.value = this.mass.texture; u.plMassR.value.copy(this.mass.rect); u.plMassY.value.copy(this.mass.y); u.plMassSun.value.copy(this.mass.sun);
        u.plMassY.value.w *= 1 - L.overcast;
      }
    }
    if (this.shadow) { this.shadow.set(city.concat(collectCasters([race.root], noCast))); this.shadow.prime(x, y, z, this.guard); }
  }

  frame(dt: number, cam: THREE.PerspectiveCamera, w: number, h: number) {
    if (!this.ready || !this.look) return;
    const u = this.relight.u;
    cam.updateMatrixWorld();
    if ((this.scan -= dt) <= 0 && dt > 0) { this.scan = 1; this.adopt(); }
    const s = this.shadow, ahead = (s?.half ?? 100) * 0.45;
    cam.getWorldDirection(fwd);
    fwd.y = 0; fwd.normalize();
    const x = cam.position.x + fwd.x * ahead, y = cam.position.y, z = cam.position.z + fwd.z * ahead;
    if (!this.primed) this.prime(x, y, z);
    else if (s && dt > 0) s.update(x, y, z, this.guard);
    if (s) { u.plShadowMap.value = s.texture; u.plShadowM.value.copy(s.matrix); }
    this.primed = true;
    this.clock.value = (this.clock.value + dt) % 3600;
    u.plMisc.value.x = this.clock.value;
    u.plGlow.value.x = this.mask.value;
    u.plInvVP.value.copy(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert());
    u.plView.value.x = 1 / w; u.plView.value.y = 1 / h; u.plView.value.z = 1;
  }

  end() {
    const u = this.relight.u;
    u.plView.value.z = 0;
    u.plShadowMap.value = this.blankShadow.depthTexture!;
    u.plField.value = u.plMass.value = u.plCeil.value = this.blank;
    u.plCeilP.value.y = 0; this.relight.city = null;
    u.plMassR.value.w = u.plMassY.value.w = u.plGlow.value.x = 0;
    this.shadow?.dispose(); this.shadow = null;
    this.mass?.dispose(); this.mass = null;
    this.field?.dispose(); this.field = null;
    this.grove?.dispose(); this.grove = null;
    this.race = null; this.look = null; this.ready = this.primed = false;
  }
}
