import * as THREE from 'three';
import { clamp, damp, type Vec3 } from '../../../core/math';
import type { TimedSimEvent } from '../../../sim/events';
import { FIT } from '../../../vehicles/core/fit';
import { HIT_KINDS } from '../../../vehicles/core/drive';
import { hasRenderWater, liveEnv, movingLight, type MovingLightHandle } from '../../../vehicles/core/renderBridge';
import type { VehicleView } from '../../../vehicles/core/types';
import { registerBurst, type FxInstance, type FxWorld } from '../core/types';
import { FxLight, RibbonStyle, releaseFx, useFx, type StrokeOpts } from '../lib';
import { BEAM_PEAK, BEAM_RANGE, BEAM_TINT, beamExposure, beamOutput, beamUnderLamps, kartLamps, StreetLight } from '../lib/lamps';
import { clearFxEnabled } from '../items/clearFx';
import { Body, type SurfaceCtx } from './body';
import { Contact } from './contact';
import { Downwash, type Probe } from './downwash';
import { Spray, WATER } from './emit';
import { SkidMarks } from './skids';
import { surfaceLook } from './surfaces';
import { Tyres } from './tyres';
import { Hull } from './water';

interface Rig { b: Body; tyres: Tyres; hull: Hull; contact: Contact; tips: Float32Array[]; tipN: number; glide: number; hop: boolean; seat?: THREE.Object3D | null }

interface Weather { getSurfaceWater?(x: number, z: number, y?: number): { puddle: number; sheltered: boolean } }
const TIPS = [[-FIT.gliderSpan / 2, 1.9, 0.8], [FIT.gliderSpan / 2, 1.9, 0.8]] as const;
const q = { x: 0, y: 0, z: 0 }, P = new THREE.Vector3();
const TIP_N = 16, TIP_LIFE = 0.4, TIP_MAX = 96, tipLine = new Float32Array(TIP_N * 3);
const tipShape = (t: number) => (0.5 + 0.5 * Math.min(1, t * 8)) * (1 - 0.85 * t * t);
const VORTEX: StrokeOpts & { lit: boolean } = { lit: true, style: RibbonStyle.Vortex, color: WATER, width: 0.16, width1: 0.22 };

/** Everything thrown up where karts meet the world. */
export class SurfaceFx implements FxInstance {
  readonly ctx: SurfaceCtx;
  private rigs = new Map<number, Rig>();
  private list: Rig[] = [];
  private queue: TimedSimEvent[] = [];
  private wash: Downwash;
  private off: () => void;
  private lights: FxLight[];
  private lamp: MovingLightHandle | null;
  private lampK = 1;
  private lampDir = { x: 0, y: 0, z: -1 };
  private street = new StreetLight();
  private underLamps = -1;

  constructor(readonly w: FxWorld) {
    const fx = useFx(w), track = w.race?.track;
    const level = w.quality?.level ?? 1;
    const marks = new SkidMarks(fx, [1200, 2400, 3600, 4800][level] ?? 2400, (x, y, z) => { q.x = x; q.y = y; q.z = z; return w.groundAt(q); });
    w.root.add(marks.mesh);
    const lean = level <= 1 && !!w.race;
    this.ctx = {
      lean, clear: clearFxEnabled(w, fx),
      fx, spray: new Spray(fx), marks, wet: 0, crowd: 1, time: 0, renderWater: hasRenderWater() && !!w.race,
      kart: (id) => this.rigs.get(id)?.b,
      wall: (p) => track?.wallAt(p, 1.3)?.normal ?? null,
    };
    const probe: Probe = (p: Vec3) => {
      if (!track) return null;
      const g = track.groundAt(p, 1), h = track.waterAt?.(p);
      if (h && h.y <= p.y + 1.5 && (!g || h.y >= g.y)) return { y: h.y, surface: 'water', offroad: 0 };
      return g && g.surface !== 'void' ? g : null;
    };
    this.wash = new Downwash(this.ctx, probe, (p) => (track ? null : w.groundAt(p)));
    this.off = registerBurst('downwash', this.wash.add);
    this.lights = Array.from({ length: [0, 1, 2, 2][level] ?? 1 }, () => new FxLight(w.light, 6));
    for (const l of this.lights) l.boost = 1.5;
    // Floodlit circuits carry the scene at night, so lean races skip the headlight.
    // Output follows beamOutput, so the grid's own dusk curve is bypassed.
    this.lamp = fx.rich?.lit || lean && track?.def.id === 'marina-night' && w.vehicles.length > 1 ? null : movingLight(P, { preset: 'headlight', mode: 'always', color: new THREE.Color(...BEAM_TINT), intensity: 60, range: BEAM_RANGE, cone: 1.0, direction: this.lampDir });
    if (this.lamp) this.lamp.enabled = false;
    w.on((e) => {
      switch (e.type) {
        case 'land': case 'splash': case 'wallHit': case 'bump': case 'railStart': case 'wallRideStart':
        case 'rocketStart': case 'hit': case 'respawn':
          if (this.queue.length < 64) this.queue.push(e);
          break;
        default: break;
      }
    });
  }

  private rig(v: VehicleView): Rig {
    let r = this.rigs.get(v.id);
    if (!r) {
      const b = new Body(v, this.ctx);
      r = { b, tyres: new Tyres(b), hull: new Hull(b), contact: new Contact(b), tips: [new Float32Array(TIP_MAX * 4), new Float32Array(TIP_MAX * 4)], tipN: 0, glide: 0, hop: false };
      this.rigs.set(v.id, r); this.list.push(r);
    }
    return r;
  }

  stats() { return { skidSegments: this.ctx.marks.drawn, draws: this.ctx.marks.mesh.visible ? 1 : 0 }; }

  update(dt: number) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.1);
    const { ctx, w } = this, env = w.env, live = liveEnv();
    ctx.time += dt;
    const wet = (env?.wetness || live?.wetness || 0) + (live?.puddles ?? 0) * 0.15;
    // The weather system knows which karts are under shelter; otherwise fall back to the camera's enclosure.
    const weather = wet > 0.01 ? w.services?.get<Weather>('weather') : undefined;
    ctx.wet = clamp(weather ? wet : wet * (1 - (env?.indoor ?? 0)), 0, 1);
    for (const v of w.vehicles) {
      if (!v) continue;
      const b = this.rig(v).b;
      b.read(dt, v.id === w.focus);
      const here = weather?.getSurfaceWater?.(b.base.x, b.base.z, b.base.y);
      const target = here ? (here.sheltered ? 0 : clamp(ctx.wet + here.puddle * 0.3, 0, 1.3)) : ctx.wet;
      b.wet = b.jumped ? target : damp(b.wet, target, 4, dt);
    }
    if (ctx.lean) this.limitRivals();
    for (let i = 0; i < this.queue.length; i++) this.event(this.queue[i]);
    this.queue.length = 0;

    let busy = 0;
    for (const r of this.list) {
      const b = r.b;
      b.heat = 0; b.busy = false;
      if (b.jumped) { r.contact.reset(); r.tipN = 0; }
      const hopping = !!b.k?.drift.hopping;
      if (r.hop && !hopping && b.grounded && b.scale > 0 && b.near) r.tyres.land(surfaceLook(b.k?.surface, b.k?.offroad), 0.1, 0);
      r.hop = hopping;
      r.tyres.update(dt); r.hull.update(dt); r.contact.update(dt); this.glide(r, dt);
      if (b.busy) busy++;
    }
    // Hold back when the shared pool fills.
    if (ctx.fx.rich) ctx.fx.rich.refract = this.list.some((r) => r.b.afloat && r.b.scale > 0 && r.b.dist < 40);
    const load = ctx.fx.rich ? Math.max(ctx.fx.lit.load, ctx.fx.rich.volume.load) : ctx.fx.lit.load;
    const cap = ctx.lean ? 3 : 4;
    ctx.crowd = clamp(Math.min(busy > cap ? cap / busy : 1, 1.6 - load * 1.5), 0.25, 1);
    this.wash.update(dt);
    ctx.marks.update(dt);
    this.light(dt);
  }

  /** Only the nearest few rivals emit. */
  private limitRivals() {
    for (const r of this.list) {
      const b = r.b;
      if (b.focus || b.scale <= 0) continue;
      let closer = 0;
      for (const o of this.list) if (!o.b.focus && o.b.present && (o.b.dist < b.dist || (o.b.dist === b.dist && o.b.v.id < b.v.id))) closer++;
      if (closer >= 3) b.scale = 0;
    }
  }

  private event(e: TimedSimEvent) {
    const r = this.rigs.get((e as { kart: number }).kart);
    if (!r) return;
    switch (e.type) {
      case 'land': {
        if (e.surface === 'water' || r.b.afloat) { r.hull.landed(); break; }
        if (r.b.scale > 0 && (e.impact > 3 || e.airTime > 0.25)) r.tyres.land(surfaceLook(e.surface, r.b.k?.offroad), clamp(e.impact / 16, 0.2, 1), e.airTime);
        break;
      }
      case 'splash': r.hull.splash(e.impact); break;
      case 'wallHit': r.contact.wallHit(e.impact, e.normal ?? { x: 0, z: 0 }); break;
      case 'bump': {
        // The sim emits one event per kart; draw the pair once, from the nearer kart.
        const o = this.rigs.get(e.other);
        if (o && o.b.scale > 0 && (o.b.dist < r.b.dist || (o.b.dist === r.b.dist && e.other < e.kart))) break;
        r.contact.bump(e.impact, o?.b);
        break;
      }
      case 'railStart': case 'wallRideStart': r.contact.engage(); break;
      case 'rocketStart': if (e.quality !== 'burnout') r.tyres.launch(e.quality === 'perfect' ? 1 : 0.7); break;
      case 'hit':
        // With real handling the knocked state is authoritative.
        if (!e.blocked && !r.b.h && HIT_KINDS.has(e.kind)) r.tyres.spin(1.1);
        else if (!e.blocked && HIT_KINDS.has(e.kind)) r.tyres.struck();
        break;
      case 'respawn': r.b.reset(); r.tyres.reset(); r.contact.reset(); break;
      default: break;
    }
  }

  private glide(r: Rig, dt: number) {
    const b = r.b, st = b.v.state;
    const open = b.x.glideDeploy ?? st.glide;
    const on = b.scale > 0 && b.mode === 'glide' && open > 0.85;
    r.glide = damp(r.glide, on ? 1 : 0, on ? 5 : 8, dt);
    if (!on && (r.glide < 0.03 || r.tipN < 2)) { r.tipN = 0; return; }
    const load = 0.55 + clamp(Math.abs(b.k?.yawRate ?? 0) * 1.5 + Math.abs(b.x.bodyRoll ?? 0) + Math.max(0, -b.vel.y - 2) * 0.12, 0, 0.45);
    const tips = b.v.anchors.gliderTips ?? TIPS, now = this.ctx.time;
    // The seat node follows chassis pitch and roll, as the wings do.
    if (r.seat === undefined) { const k = (b.v as { kart?: { seat?: THREE.Object3D } }).kart; r.seat = k?.seat ?? null; }
    if (on) {
      r.seat?.updateWorldMatrix(true, false);
      // Keep samples at least 8 ms apart so the history covers the trail at any frame rate.
      const keep = r.tipN < 2 || now - r.tips[0][7] >= 0.008;
      if (keep) r.tipN = Math.min(TIP_MAX, r.tipN + 1);
      for (let i = 0; i < 2; i++) {
        const h = r.tips[i], t = tips[i];
        if (r.seat) P.set(t[0], t[1], t[2]).applyMatrix4(r.seat.matrixWorld); else b.v.toWorld(t, P);
        if (keep) h.copyWithin(4, 0, (TIP_MAX - 1) * 4);
        h[0] = P.x; h[1] = P.y; h[2] = P.z; h[3] = now;
      }
    }
    for (let i = 0; i < 2; i++) {
      // Resample the tip's recent path evenly, so the trail leaves the wingtip without a kink.
      const h = r.tips[i], t0 = h[3];
      const span = Math.min(TIP_LIFE, t0 - h[(r.tipN - 1) * 4 + 3]);
      if (span < 0.05) continue;
      let j = 0;
      for (let m = 0; m < TIP_N; m++) {
        const at = t0 - (span * m) / (TIP_N - 1);
        while (j < r.tipN - 2 && h[(j + 1) * 4 + 3] > at) j++;
        const o = j * 4, u = clamp((h[o + 3] - at) / Math.max(1e-4, h[o + 3] - h[o + 7]), 0, 1);
        for (let c = 0; c < 3; c++) tipLine[m * 3 + c] = h[o + c] + (h[o + 4 + c] - h[o + c]) * u;
      }
      VORTEX.width = this.ctx.lean ? 0.12 : 0.16; VORTEX.width1 = this.ctx.lean ? 0.14 : 0.22;
      const rich = !!this.ctx.fx.rich;
      if (rich) { VORTEX.width = 0.14; VORTEX.width1 = 0.32; }
      VORTEX.alpha = (rich ? 0.8 : 0.55) * load * r.glide; VORTEX.seed = i * 0.43 + 0.1; VORTEX.scroll = -((t0 * b.speed) % 1000);
      this.ctx.fx.stroke(tipLine, TIP_N, VORTEX, tipShape);
    }
  }

  private light(dt: number) {
    for (let i = 0; i < this.lights.length; i++) {
      let best: Body | null = null;
      for (const r of this.list) if (r.b.heat > 0.1 && r.b.dist < 40 && (!best || r.b.dist < best.dist)) best = r.b;
      if (best) { this.lights[i].set(best.heatAt, best.heatCol, best.heat * (2 + 3.5 * this.w.light.night), this.ctx.fx.rich ? 9 : 6); best.heat = 0; }
      else this.lights[i].off();
    }
    const f = this.rigs.get(this.w.focus)?.b, env = liveEnv();
    const out = beamOutput(this.w.light.night, env?.indoor ?? 0, env?.rain ?? 0);
    const on = !!f && f.present && out > 0.01;
    if (!this.lamp) return;
    this.lamp.enabled = on;
    if (!on) return;
    f.v.toWorld(NOSE, P);
    const dir = this.lampDir;
    dir.x = -f.B.x; dir.y = -f.B.y; dir.z = -f.B.z;
    // Ease off when a barrier is close ahead.
    let clear = 1;
    for (let d = 2; d <= 14; d += 3) {
      q.x = P.x + dir.x * d; q.y = P.y; q.z = P.z + dir.z * d;
      const w = this.ctx.wall(q);
      if (w && -(w.x * dir.x + w.z * dir.z) > 0.25) { clear = 0.4 + (d / 14) * 0.55; break; }
    }
    const lit = beamUnderLamps(this.street.at(P, dt));
    this.underLamps = this.underLamps < 0 || env?.capture ? lit : damp(this.underLamps, lit, 2, dt);
    this.lampK = damp(this.lampK, clear, 8, dt);
    // The grid turns 60 units of intensity into unit irradiance; 0.85 matches the upper tiers' response.
    this.lamp.intensity = 60 * 0.85 * BEAM_PEAK * out * beamExposure(this.w.light.exposureComp) * this.underLamps * (1 - 0.4 * Math.min(1, this.ctx.wet)) * this.lampK * kartLamps.head;
    const l = this.lamp.position; l.x = P.x; l.y = P.y; l.z = P.z;
  }

  dispose() {
    this.off();
    for (const r of this.list) { r.hull.dispose(); }
    for (const l of this.lights) l.dispose();
    this.lamp?.release();
    this.ctx.marks.dispose();
    releaseFx(this.ctx.fx);
  }
}
const NOSE = [0, 0.75, -1.0] as const;
