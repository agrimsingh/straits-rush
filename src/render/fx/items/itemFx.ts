import * as THREE from 'three';
import { clamp, damp, forwardX, forwardZ, rightX, rightZ, type Vec3 } from '../../../core/math';
import { GUARD_LANE } from '../../../sim/items/geometry';
import type { ItemEff, ItemEnt, ItemEvt, ItemPhase, ItemTier } from '../../../vehicles/core/items';
import type { ItemViewService } from '../../../vehicles/items/items.system';
import type { VehicleView } from '../../../vehicles/core/types';
import { fxService, registerBurst, type FxBurst, type FxInstance, type FxWorld } from '../core/types';
import { Emitter, RibbonStyle, Shape, fxColor, releaseFx, useFx, type FxKit, type StrokeOpts, type Trail } from '../lib';
import * as L from './brush';
import { Brush, type C } from './brush';
import { ClearFx, clearFxEnabled } from './clearFx';
import * as M from './moments';

const TAU = Math.PI * 2;
const V = () => new THREE.Vector3();
const p = V(), q = V(), d = V(), nrm = V();
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const GENTLE = new Set(['time', 'cap', 'void', 'targetGone']);

class Kart {
  readonly pos = V(); readonly vel = V(); readonly prev = V(); readonly R = V(); readonly F = V();
  readonly paint: C;
  floor = 0; k = 0; dist = 0; hero = false; first = true;
  readonly frame: number;
  readonly e1 = new Emitter(); readonly e2 = new Emitter(); readonly e3 = new Emitter();
  trails: Trail[] = [];
  kopi = 0; frost = 0; frostK = 0; after = 0; afterLv = 0; afterItem = '';
  tin = -1; tinN = 0; slap = -1;
  held: string | null = null; heldN = 0; readonly heldPos = [V(), V(), V()];
  constructor(readonly v: VehicleView, readonly fx: FxKit) {
    this.frame = fx.frame();
    this.paint = fxColor(v.livery?.primary ?? 0x888888).clone().multiplyScalar(0.8);
  }
  at(x: number, y: number, z: number, o = p) { return this.v.toWorld(o.set(x, y, z), o); }
  dispose() { this.fx.freeFrame(this.frame); for (const t of this.trails) t.release(); }
}

interface Ent {
  id: number; item: string; kind: string; owner: number; target: number; phase: ItemPhase; e: ItemEnt;
  pos: THREE.Vector3; vel: THREE.Vector3; prev: THREE.Vector3; heading: number; floor: number; age: number; seen: number;
  e1: Emitter; e2: Emitter; trails: Trail[]; wash: number; side: number; inner: number; reach: number;
}

export const BURSTS = ['guli_collect', 'guli_respawn', 'tingkat_collect', 'tingkat_respawn', 'durian_land'] as const;

export class ItemFx implements FxInstance {
  private fx: FxKit;
  private b: Brush;
  private karts = new Map<number, Kart>();
  private ents = new Map<number, Ent>();
  private queue: ItemEvt[] = [];
  private calls: [string, THREE.Vector3, NonNullable<Parameters<FxBurst>[1]>][] = [];
  private off: (() => void)[] = [];
  private frameNo = 0;
  private time = 0;
  private crowd = 1;
  private line = new Float32Array(16 * 3);
  private stroke: StrokeOpts & { lit?: boolean } = {};
  private views: ItemViewService | undefined;
  private clear: ClearFx | null = null;

  constructor(private w: FxWorld) {
    this.fx = useFx(w);
    const lvl = w.quality?.level ?? 2;
    this.b = new Brush(this.fx, this.fx.rich ? 4 : lvl >= 2 ? 2 : 1);
    if (clearFxEnabled(w, this.fx)) this.clear = new ClearFx(w, this.fx, this.b);
    if (w.items) this.off.push(w.items.on((e) => { if (this.queue.length < 128) this.queue.push(e); }));
    for (const n of BURSTS) this.off.push(registerBurst(n, (pos, o = {}) => { if (this.calls.length < 32) this.calls.push([n, V().set(pos.x, pos.y, pos.z), o]); }));
  }

  update() {}
  // Runs after every system has moved, so attached effects sit on this frame's models.
  lateUpdate(dt: number) {
    if (dt <= 0 || !this.w.items) return;
    dt = Math.min(dt, 0.1);
    this.time += dt; this.frameNo++;
    this.clear?.frame(dt);
    this.views = this.w.services?.get('itemViews');
    this.fx.cam.setFromMatrixPosition(this.w.camera.matrixWorld);
    this.crowd = clamp(1.7 - Math.max(this.fx.lit.load, this.fx.rich?.volume.load ?? 0) * 1.6, 0.3, 1);

    this.b.hero.set(0, -1e5, 0);
    for (const v of this.w.vehicles) if (v) this.read(v, dt);
    const list = this.w.items.entities;
    for (let i = 0; i < list.length; i++) this.track(list[i]);

    for (const [n, pos, o] of this.calls) this.burst(n, pos, o);
    this.calls.length = 0;
    for (const e of this.queue) this.event(e);
    this.queue.length = 0;

    for (const e of this.ents.values()) {
      if (e.seen !== this.frameNo) { for (const t of e.trails) t.release(); this.ents.delete(e.id); continue; }
      this.live(e, dt);
    }
    for (const k of this.karts.values()) this.kart(k, dt);
    this.pickups();
    this.b.tick(dt);
  }

  // ---------- state ----------
  private detail(pos: Vec3, near = 22, far = 120, r = 8) {
    return this.fx.visible(pos, r) ? this.fx.lod(pos, near, far) * this.crowd : 0;
  }
  private read(v: VehicleView, dt: number) {
    let k = this.karts.get(v.id);
    if (!k || k.v !== v) { k?.dispose(); this.karts.set(v.id, (k = new Kart(v, this.fx))); }
    const base = v.root.position, st = v.state, kv = st.kart?.vel;
    k.pos.copy(base);
    k.at(0, 0, 0, q); k.at(1, 0, 0, k.R).sub(q); k.at(0, 0, -1, k.F).sub(q);
    k.R.y = 0; k.F.y = 0; k.R.normalize(); k.F.normalize();
    if (k.first || base.distanceToSquared(k.prev) > 144) {
      for (const t of k.trails) t.clear();
      k.prev.copy(base); k.first = false; k.vel.set(0, 0, 0);
    }
    if (kv && (Math.abs(kv.x) + Math.abs(kv.z) > 0.01 || Math.abs(st.speed) < 0.5)) k.vel.set(kv.x, clamp(kv.y, -20, 20), kv.z);
    else if (base.distanceToSquared(k.prev) > 0) k.vel.subVectors(base, k.prev).divideScalar(dt);
    k.prev.copy(base);
    this.fx.setFrame(k.frame, k.vel);
    k.floor = st.airborne || st.mode !== 'ground' ? st.kart?.groundY ?? this.fx.ground(base, base.y) : base.y;
    k.hero = v.id === this.w.focus;
    k.dist = this.fx.cam.distanceTo(base);
    const gone = v.carry.active || st.mode === 'respawn' || !v.root.visible;
    k.k = gone ? 0 : k.hero ? Math.max(0.6, this.fx.density) : this.detail(base, 18, 110) * 0.85;
    if (k.hero && k.dist < 14) this.b.hero.copy(base);
  }
  private track(e: ItemEnt) {
    let s = this.ents.get(e.id);
    const view = e.kind === 'burst' ? undefined : this.views?.entity(e.id);
    const src = view?.pos ?? e.pos;
    if (!s) {
      s = { id: e.id, item: e.item, kind: e.kind, owner: e.owner, target: e.target, phase: e.phase, e, pos: V().set(src.x, src.y, src.z), vel: V(), prev: V(), heading: e.heading,
        floor: 0, age: 0, seen: 0, e1: new Emitter(), e2: new Emitter(), trails: [], wash: 0, side: 0, inner: e.inner ?? 4, reach: e.reach ?? (e.kind === 'burst' ? e.radius : 7) };
      s.floor = e.kind === 'burst' ? e.pos.y : this.fx.ground(src, src.y - 0.5);
      this.ents.set(e.id, s);
      if (e.kind === 'burst' && e.age < 0.3) this.explode(s);
    } else if (s.phase !== e.phase) { this.phase(s, e.phase); s.phase = e.phase; s.age = 0; }
    s.e = e; s.target = e.target; s.seen = this.frameNo;
    s.pos.set(src.x, src.y, src.z);
    s.vel.set(e.vel.x, e.vel.y, e.vel.z);
    s.heading = view?.heading ?? e.heading;
  }
  private on(k: Kart, mul = 1) { return this.b.begin(k.k * mul, k.floor, k.vel, k.frame).afar(k.pos); }
  private ground(pos: Vec3, drop = 0.5) { return this.fx.ground(pos, pos.y - drop); }

  // ---------- named bursts ----------
  private burst(n: string, pos: THREE.Vector3, o: NonNullable<Parameters<FxBurst>[1]>) {
    const k = o.kart !== undefined && o.kart >= 0 ? this.karts.get(o.kart) : undefined;
    const det = k?.hero ? k.k : this.detail(pos, 16, 70, 4);
    if (det <= 0) return;
    const s = o.scale ?? 1;
    const b = this.b.begin(det, n === 'durian_land' ? pos.y : k ? k.floor : pos.y - 1, k?.vel, k?.frame ?? -1);
    switch (n) {
      case 'guli_collect': M.guliCollect(b, pos, k ? k.R : d.set(1, 0, 0)); break;
      case 'guli_respawn': M.guliRespawn(b, pos); break;
      case 'tingkat_collect': M.tingkatCollect(b, k ? k.at(0, 0.9, 0, q) : pos, s, k ? k.R : d.set(1, 0, 0)); break;
      case 'tingkat_respawn': M.tingkatRespawn(b, pos, s); break;
      case 'durian_land': M.durianLand(b, pos, s); break;
    }
  }

  // ---------- events ----------
  private event(e: ItemEvt) {
    const k = this.karts.get(e.racer), s = this.ents.get(e.entity);
    switch (e.type) {
      case 'used': if (k && k.k > 0) this.used(k, e); break;
      case 'hit': if (k) this.hit(k, e, s); break;
      case 'blocked': if (k && k.k > 0) this.blocked(k, e, s); break;
      case 'bounced': {
        const det = this.detail(e.pos);
        if (det <= 0) break;
        const v = s?.e.vel ?? d.set(0, 0, 0);
        nrm.set(v.x, 0, v.z).normalize();
        M.bounce(this.b.begin(det, this.ground(e.pos), v).afar(e.pos), e.pos, nrm);
        break;
      }
      case 'destroyed': case 'expired': {
        if (e.reason === 'arrived' || e.reason === 'absorbed' || !e.item || s?.kind === 'burst') break;
        if (e.item === 'sky_toll' || e.item === 'tow_line') break;
        const pos = s?.pos ?? e.pos, det = this.detail(pos);
        if (det <= 0) break;
        const b = this.b.begin(det, this.ground(pos), s?.prev).afar(pos);
        if (GENTLE.has(e.reason ?? '')) { if (e.reason !== 'void') b.puff(pos, 4, 0.4, 1.1, 0.5, e.item === 'durian_trap' ? L.ODOUR : L.AIR, 0.16, { carry: 0.5, speed: 1.5 }); }
        else M.shatter(b, e.item, pos, 1, 0.3);
        break;
      }
      case 'lost':
        if (k && k.k > 0) for (let i = 0; i < Math.max(1, Math.min(3, k.heldN || e.value)); i++) M.shatter(this.on(k, 0.7), e.item, this.heldAt(k, i), 0.7, 0.7);
        break;
      case 'effectStart':
        if (k && e.effect === 'boost' && e.item === 'kopi_boost' && k.k > 0) {
          const b = this.on(k);
          for (const sd of [-1, 1]) M.kopiStart(b, k.at(sd * 0.7, 0.45, 0.5), d.copy(k.R).multiplyScalar(sd), nrm.copy(k.F).negate());
        }
        break;
      case 'effectEnd':
        if (k && k.k > 0 && e.effect === 'guard') M.tissues(this.on(k), k.pos, k.R, k.F);
        break;
      case 'coins':
        if (k && k.k > 0) {
          k.tin = 0; k.tinN = clamp(e.value || 2, 1, 3);
          const b = this.on(k), c = k.at(0.75, 1.1, -0.2);
          b.flash(c, L.STEEL, 0.8, 3.5, 0.12);
          b.glints(c, 8, [L.STEEL, L.TEAL], 0.2, 2.5, { lock: true, g: 3 });
          b.puff(c, 3, 0.25, 0.7, 0.35, L.AIR, 0.16, { carry: 1, speed: 1.5 });
        }
        break;
    }
  }

  private heldAt(k: Kart, i: number) {
    return k.heldN > 0 ? k.heldPos[Math.min(i, k.heldN - 1)] : k.at(0, 0.45, 1.8, q);
  }

  private used(k: Kart, e: ItemEvt) {
    const b = this.on(k), back = e.value < 0;
    switch (e.item) {
      case 'takraw_ball': case 'homing_kite': case 'tow_line': case 'ice_kacang':
        M.launch(b, k.at(0, e.item === 'takraw_ball' ? 0.4 : 0.8, back ? 1.4 : -1.4), d.copy(k.F).multiplyScalar(back ? -1 : 1), M.TINT[e.item]);
        break;
      case 'showtime': M.showStart(b, k.pos); break;
      case 'chope_lane': k.slap = 0.15; break;
      case 'sky_toll': {
        const c = k.at(0, 2, -1);
        b.flash(c, L.CRIMSON, 2, 4, 0.2, false);
        b.puff(c, 10, 0.8, 2.4, 0.8, L.AIR, 0.2, { speed: 4, carry: 0.8 });
        break;
      }
    }
  }

  private hit(k: Kart, e: ItemEvt, s: Ent | undefined) {
    const tier: ItemTier = e.tier ?? 'medium', lv = M.TIER_LEVEL[tier] ?? 1;
    if (this.clear) {
      const src = s && s.kind !== 'hunter' ? s.pos : this.karts.get(e.target)?.pos;
      let struck = false;
      if (e.item === 'sky_toll') for (const o of this.ents.values()) if (o.kind === 'burst' && o.item === 'sky_toll' && o.target === e.racer) struck = true;
      this.clear.hit(k, e, src, M.TINT[e.item ?? ''] ?? L.HOT, struck);
      if (k.k > 0 && e.value > 0) M.loseGuli(this.on(k, k.hero ? 0.6 : 1), k.pos, e.value);
      return;
    }
    k.after = [0, 0.5, 1.1, 1.6][lv]; k.afterLv = lv; k.afterItem = e.item ?? '';
    if (e.item === 'ice_kacang') { k.frost = 1; k.frostK = lv >= 1 ? 1 : 0.6; }
    if (k.k <= 0) return;
    const src = s && s.kind !== 'hunter' ? s.pos : this.karts.get(e.target)?.pos;
    if (src) d.set(k.pos.x - src.x, 0, k.pos.z - src.z); else d.set(0, 0, 0);
    if (d.lengthSq() < 0.01) d.copy(k.F); else d.normalize();
    const away = d.clone(), c = V().copy(k.pos).addScaledVector(away, -0.8); c.y += 0.55;
    // Show a hit from behind the player at a flank, clear of the bodywork.
    if (k.hero && away.dot(k.F) > 0.3) c.copy(k.pos).addScaledVector(k.R, away.dot(k.R) > 0 ? -1 : 1).addScaledVector(k.F, -0.3).setY(k.pos.y + 0.5);
    const b = this.on(k, k.hero ? 0.6 : 1);
    const area = e.item === 'ice_kacang' || (e.item === 'sky_toll' && lv === 3);
    if (area) b.k *= e.item === 'ice_kacang' ? 0.5 : 0.6;
    M.hit(b, tier, c, k.pos, away, M.TINT[e.item ?? ''] ?? L.HOT, k.paint, k.hero);
    b.k = k.k * (k.hero ? 0.6 : 1);
    if (e.item === 'takraw_ball' || e.item === 'homing_kite' || e.item === 'durian_trap') M.shatter(b, e.item, e.item === 'durian_trap' && s ? s.pos : c, 1, 0.75);
    else if (e.item === 'showtime') b.glints(c, 10, L.BULB, 0.3, 4, { size: 0.35 });
    else if (e.item === 'tow_line') M.spray(b, c, 1);
    else if (e.item === 'ice_kacang') M.shatter(b, 'ice_kacang', k.at(0, 0.6, 0, c), 1, 0.85);
    if (e.value > 0) M.loseGuli(b, k.pos, e.value);
  }

  private blocked(k: Kart, e: ItemEvt, s: Ent | undefined) {
    const b = this.on(k), src = s?.pos ?? this.karts.get(e.target)?.pos ?? k.at(0, 0, 3, q);
    d.set(src.x - k.pos.x, 0, src.z - k.pos.z);
    if (d.lengthSq() < 0.01) d.copy(k.F).negate();
    const dist = d.length(); d.normalize();
    if (e.by === 'chope_lane') {
      // Clamp to the lane's edge.
      const h = k.v.state.kart?.heading, f = h === undefined ? d.dot(k.F) : d.x * forwardX(h) + d.z * forwardZ(h), r = h === undefined ? d.dot(k.R) : d.x * rightX(h) + d.z * rightZ(h);
      const tf = Math.abs(f) > 1e-3 ? (f > 0 ? GUARD_LANE.ahead : GUARD_LANE.behind) / Math.abs(f) : 1e9, tr = Math.abs(r) > 1e-3 ? GUARD_LANE.halfWidth / Math.abs(r) : 1e9;
      const c = V().copy(k.pos);
      if (e.item === 'sky_toll') { c.y += 2.6; nrm.set(0, 1, 0); }
      else {
        // The lane's tail is behind the chase camera, so show rear hits just inside view.
        if (k.hero && f < 0) c.addScaledVector(k.R, r < 0 ? -1.9 : 1.9).addScaledVector(k.F, -0.6);
        else c.addScaledVector(d, Math.min(tf, tr, Math.max(dist, 1.5)));
        c.y = k.floor + 0.8;
        const fx = h === undefined ? k.F.x : forwardX(h), fz = h === undefined ? k.F.z : forwardZ(h);
        if (tf < tr) nrm.set(fx, 0, fz).multiplyScalar(Math.sign(f)); else nrm.set(-fz, 0, fx).multiplyScalar(Math.sign(r));
      }
      M.absorb(b, c, nrm);
      if (s && s.kind !== 'hunter') M.shatter(b, e.item, c, 0.5, 0.8);
      return;
    }
    const c = V().copy(k.pos).addScaledVector(d, 1.1); c.y += 0.6;
    if (e.by === 'showtime') { M.deflect(b, c, L.BULB, 1.2); b.glints(c, 8, L.GOLD, 0.3, 4); }
    else if (e.by && e.by !== 'protected') {
      c.copy(this.heldAt(k, k.heldN - 1));
      M.shatter(b, e.by, c, 0.9, 0.8);
      b.flash(c, L.HOT, 1, 3.5, 0.1);
    } else M.deflect(b, c, L.STEEL, 0.6);
    if (s && (s.kind === 'shot' || s.kind === 'seeker' || s.kind === 'trap')) M.shatter(b, e.item, c, 0.5, 0.7);
  }

  private phase(s: Ent, to: ItemPhase) {
    const det = this.detail(s.pos, 25, 130);
    if (det <= 0) return;
    if (s.item === 'ice_kacang' && to === 'windup') {
      s.floor = s.e.landing?.y ?? this.ground(s.pos);
      const b = this.b.begin(det, s.floor);
      if (this.clear) return this.clear.iceLand(b, s);
      p.set(s.pos.x, s.floor, s.pos.z);
      b.roll(p, 12, 0.4, 4, 0.5, 1.4, 0.8, L.MIST, 0.28);
      b.chips(p.setY(s.floor + 0.5), 10, Shape.Flake, [L.FROST], 0.08, 3, { carry: 0 });
    } else if (s.item === 'tow_line') {
      const k = this.karts.get(s.target) ?? this.karts.get(s.owner);
      const b = this.b.begin(det, k?.floor ?? this.ground(s.pos, 0.8), k?.vel, k?.frame ?? -1);
      if (to === 'chase') { M.spray(b, s.pos, 0.8, 0.95); b.flash(s.pos, M.TINT.tow_line, 1, 3, 0.1); }
      if (to === 'fade' && s.phase === 'chase') {
        M.spray(b, s.pos, 1.3, 0.9);
        const o = this.karts.get(s.owner);
        if (o) for (let i = 1; i < 5; i++) b.drops(p.lerpVectors(o.pos, s.pos, i / 5).setY(s.pos.y), 5, L.WATER, 2, { carry: 0.9 });
      }
    } else if (s.item === 'sky_toll' && to === 'windup') {
      const b = this.b.begin(det, this.ground(s.pos, 6), s.vel);
      b.flash(s.pos, L.CRIMSON, 3, 4, 0.25, false);
    }
  }

  private explode(s: Ent) {
    const det = this.detail(s.pos, 35, 180, 12);
    if (det <= 0) return;
    const g = V().set(s.pos.x, s.pos.y, s.pos.z);
    const gy = this.fx.ground(g, g.y);
    if (Math.abs(gy - g.y) < 1.5) g.y = gy;
    if (this.clear && s.item === 'ice_kacang') return this.clear.iceBlast(this.b.begin(det, g.y).afar(g), g, s);
    if (s.item === 'ice_kacang') M.iceBlast(this.b.begin(det, g.y).afar(g), g, s.inner || 4, s.reach || 7);
    else if (s.item === 'sky_toll') {
      const k = this.karts.get(s.target);
      let top: Vec3 = V().set(g.x, g.y + 6, g.z);
      for (const h of this.ents.values()) if (h.kind === 'hunter' && h.owner === s.owner) top = h.pos;
      // The struck kart keeps sliding, so the blast travels part of the way with it.
      const near = k && Math.hypot(k.pos.x - g.x, k.pos.z - g.z) < 4;
      if (this.clear) return this.clear.tollStrike(this.b.begin(det, g.y), g, top, s, near ? k : undefined);
      M.tollStrike(this.b.begin(det, g.y, near ? k.vel : null).afar(g), g, top, s.reach || 4);
    }
  }

  // ---------- live entities ----------
  private trail(s: Ent, i: number, make: () => Trail) { return (s.trails[i] ??= make()); }
  private stop(s: Ent) { for (const t of s.trails) t?.stop(); }

  private live(s: Ent, dt: number) {
    s.age += dt;
    s.prev.copy(s.vel);
    if (s.kind === 'burst') return;
    const big = s.kind === 'hunter' || s.kind === 'blast';
    const det = this.detail(s.pos, big ? 35 : 25, s.kind === 'hunter' ? 260 : big ? 160 : 130, 10);
    if (det <= 0) { this.stop(s); return; }
    const fx = this.fx, P = s.pos, sp = s.vel.length(), far = fx.cam.distanceTo(P), grow = 1 + clamp((far - 20) / 60, 0, 1) * 0.8;
    const b = this.b.begin(det, s.floor, s.vel);
    const rx = rightX(s.heading), rz = rightZ(s.heading), fxw = forwardX(s.heading), fzw = forwardZ(s.heading);

    switch (s.item) {
      case 'takraw_ball': {
        s.floor = b.floor = this.ground(P, 0.45);
        const t = this.trail(s, 0, () => fx.trail({ style: RibbonStyle.Glow, color: L.ORANGE, intensity: 3, width: 0.7, width1: 0.15, life: 0.09, alpha: 0.85, cover: 0.7, core: 0.4, spacing: 0.5, maxPoints: 24, maxJump: 12 }));
        t.life = clamp(8 / Math.max(sp, 1), 0.06, 0.2);
        t.move(p.set(P.x, s.floor + 0.4, P.z), grow);
        for (let n = s.e1.take(40 * det, dt, 6); n > 0; n--) b.smoke(P.x, s.floor + 0.15, P.z, b.j(0.6), b.r(0.3, 0.9), b.j(0.6), 0.5, 0.3, 0.8, 0.4, L.DUST, 0.14, { str: 0.06, maxS: 1.5, cstr: 0.3, dec: 3 }, fx.random() * dt);
        break;
      }
      case 'homing_kite': {
        const hot = s.phase === 'chase' ? 1 : 0;
        for (let i = 0; i < 2; i++) {
          const sd = i ? 0.4 : -0.4;
          const t = this.trail(s, i, () => fx.trail({ style: RibbonStyle.Glow, color: L.KITE, intensity: 2.4, width: 0.3, width1: 0.05, life: 0.12, alpha: 0.8, cover: 0.65, core: 0.3, spacing: 0.6, maxPoints: 28, maxJump: 12 }));
          t.life = clamp((hot ? 11 : 8) / Math.max(sp, 1), 0.06, 0.25);
          const wob = Math.sin(this.time * 14 + i * 2) * 0.06;
          t.move(p.set(P.x + rx * sd - fxw * 0.3, P.y - 0.1 + wob, P.z + rz * sd - fzw * 0.3), grow, hot ? 1.2 : 0.8);
        }
        if (hot) b.draw(Shape.Glow, P.x, P.y, P.z, 1.8 * grow, L.KITE, 0.25, { i: 1, cover: 0.1, core: 0, push: 0 });
        break;
      }
      case 'durian_trap': {
        if (s.phase !== 'rest') break;
        const on = ease(0.1, 0.8, s.age), g = 0.8 + clamp((far - 15) / 50, 0, 1) * 1.1;
        // Two slow curling strands, so the hazard reads from far off.
        const o = this.stroke;
        o.lit = true; o.style = RibbonStyle.Vapour; o.color = L.ODOUR; o.width = 0.5 * g; o.width1 = 1.1 * g; o.alpha = 0.7 * on; o.alpha1 = 0.15 * on; o.param = 1; o.cover = undefined; o.core = undefined; o.scroll = -this.time * 1.5;
        for (let j = 0; j < 2; j++) {
          o.seed = (s.id * 0.37 + j * 0.5) % 1;
          for (let i = 0; i < 10; i++) {
            const u = i / 9, ph = this.time * 1.8 - u * 5 + j * 3.1 + s.id, r = (0.08 + 0.3 * u) * g;
            this.line[i * 3] = P.x + Math.cos(ph) * r + fx.wind.x * u * u * 0.15;
            this.line[i * 3 + 1] = P.y + 0.35 + u * 1.9 * g * on;
            this.line[i * 3 + 2] = P.z + Math.sin(ph) * r + fx.wind.z * u * u * 0.15;
          }
          fx.stroke(this.line, 10, o, taper);
        }
        for (let n = s.e1.take(10 * Math.max(det, 0.4) * on, dt, 3); n > 0; n--) {
          const a = this.time * 3 + b.j(1);
          b.smoke(P.x + Math.cos(a) * 0.2, P.y + 0.4, P.z + Math.sin(a) * 0.2, -Math.sin(a) * 0.5, b.r(1, 1.5) * g, Math.cos(a) * 0.5, 0, 0.4 * g, 1.1 * g, b.r(1.3, 1.8), L.ODOUR, 0.28,
            { g: -0.3, drag: 0.8, turb: 1.5, fin: 0.25, wind: 0.2, glow: L.ODOUR, gi: 0.02 + b.night * 0.2 }, 0, Shape.Wisp);
        }
        break;
      }
      case 'ice_kacang': this.ice(s, b, dt, grow); break;
      case 'sky_toll': this.toll(s, b, dt, grow); break;
      case 'tow_line': this.tow(s, b, dt); break;
    }
  }

  private ice(s: Ent, b: Brush, dt: number, grow: number) {
    const fx = this.fx, P = s.pos, gi = 0.04 + b.night * 0.1;
    if (s.phase === 'lob') {
      b.floor = -1e5;
      const t = this.trail(s, 0, () => fx.trail({ lit: true, face: 'camera', style: RibbonStyle.Vapour, color: L.MIST, width: 0.5, width1: 1.1, life: 0.3, alpha: 0.35, spacing: 0.8, maxPoints: 32, maxJump: 12 }));
      t.move(P);
      for (let n = s.e1.take(40 * b.k, dt, 6); n > 0; n--) b.spawn(Shape.Glint, P.x + b.j(0.4), P.y + b.j(0.4), P.z + b.j(0.4), b.j(1), b.j(1), b.j(1), 0.6, 0.3 * grow, 0.1, 0.4, L.ICE, 1, { i: 4, g: 2, dec: 3 }, fx.random() * dt);
      return;
    }
    this.stop(s);
    if (s.phase !== 'windup') return;
    if (this.clear) return this.clear.ice(s, b, dt, grow);
    const u = clamp(s.e.phaseT, 0, 1), g = s.floor, spread = 1 - (1 - clamp(s.age / 0.7, 0, 1)) ** 3;
    const R = s.reach * 1.15, size = 2 * R * (0.15 + 0.85 * spread), pulse = 0.5 + 0.5 * Math.sin(s.age * (6 + u * 14));
    if (fx.rich) {
      // A frost ring at the spin radius, with a fainter ring closing in as the fuse runs out.
      const beat = 0.5 + 0.5 * Math.sin(s.age * s.age * 9);
      b.draw(Shape.Rime, P.x, g + 0.05, P.z, (s.inner / 0.375) * (0.2 + 0.8 * spread), L.FROST, 0.9, { flat: true, param: Math.max(0.05, 1 - u), core: 0, glow: L.ICE, gi: 0.1 + gi * 1.5 + beat * 0.2 * u, seed: 0.3, rot: 0 });
      for (let n = s.e1.take((6 + 8 * u) * b.k, dt, 3); n > 0; n--) {
        const a = b.r(0, TAU), x = Math.cos(a), z = Math.sin(a), r = s.inner * spread;
        b.spawn(Shape.Volume, P.x + x * r, g + 0.25, P.z + z * r, x * 1.2, 0, z * 1.2, 0, 0.8, 1.8, 1, L.MIST, 0.3, { g: 0, drag: 1.5, asp: 3, param: 2, fin: 0.25 });
      }
      for (let n = s.e2.take((20 + 50 * u) * b.k, dt, 6); n > 0; n--) {
        const a = b.r(0, TAU), r = s.inner * spread * (n % 2 ? 1 : 1 - u);
        b.spawn(Shape.Glint, P.x + Math.cos(a) * r, g + b.r(0.1, 0.4), P.z + Math.sin(a) * r, 0, 0.4, 0, 0, 0.4 * grow, 0.1, 0.35, L.ICE, 1, { i: 5, noFloor: true });
      }
      b.light(p.set(P.x, g + 1, P.z), L.ICE, 1 + 6 * u * u, 0.05, 8, true);
      return;
    }
    b.draw(Shape.Frost, P.x, g + 0.05, P.z, size, L.FROST, 0.6 + 0.3 * u, { flat: true, param: s.inner / R, core: 0, glow: L.ICE, gi: gi + pulse * 0.08 * u, seed: 0.3 });
    b.draw(Shape.Glow, P.x, g + 0.07, P.z, s.inner * 1.6, L.ICE, (0.15 + 0.3 * u) * (0.6 + 0.4 * pulse), { flat: true, i: 0.8, cover: 0, core: 0, param: 3 });
    // Cold vapour creeping along the edge of the inner zone and spilling off the mound.
    for (let n = s.e1.take((14 + 20 * u) * b.k, dt, 6); n > 0; n--) {
      const a = b.r(0, TAU), x = Math.cos(a), z = Math.sin(a), edge = n % 2 === 0, r = (edge ? s.inner : 0.5) * spread, v = edge ? 1.2 : b.r(2, 4);
      b.smoke(P.x + x * r, g + 0.25, P.z + z * r, x * v - z * 0.8, 0.1, z * v + x * 0.8, 0, 0.6, 1.8, b.r(0.9, 1.4), L.MIST, 0.2 + 0.1 * u, { g: 0.1, drag: 1.5, fin: 0.2, glow: L.ICE, gi });
    }
    for (let n = s.e2.take((10 + 30 * u) * b.k, dt, 6); n > 0; n--) {
      const a = b.r(0, TAU), r = Math.sqrt(fx.random()) * s.inner * spread;
      b.spawn(Shape.Glint, P.x + Math.cos(a) * r, g + b.r(0.1, 0.6), P.z + Math.sin(a) * r, 0, b.r(0.3, 1.2), 0, 0, 0.3 * grow, 0.1, 0.45, L.ICE, 1, { i: 4, noFloor: true });
    }
    if (u > 0.6) b.light(p.set(P.x, g + 1, P.z), L.ICE, 4 * (u - 0.6) / 0.4 + 1, 0.05, 8, true);
  }

  private toll(s: Ent, b: Brush, dt: number, grow: number) {
    const fx = this.fx, P = s.pos, e = s.e, bx = -forwardX(s.heading), bz = -forwardZ(s.heading), rx = rightX(s.heading), rz = rightZ(s.heading);
    const fan = P.y + 0.45;
    b.floor = -1e5;
    if (s.phase === 'track' || s.phase === 'fade') {
      const fade = s.phase === 'fade' ? 1 - e.phaseT : 1;
      const t = this.trail(s, 0, () => fx.trail({ style: RibbonStyle.Glow, color: L.CRIMSON, intensity: 3, width: 0.45, width1: 0.08, life: 0.16, alpha: 0.7, cover: 0.5, core: 0.6, spacing: 1, maxPoints: 40, maxJump: 20 }));
      const v = this.trail(s, 1, () => fx.trail({ lit: true, face: 'camera', style: RibbonStyle.Vapour, color: L.AIR, width: 0.5, width1: 1.6, life: 0.22, alpha: 0.2, spacing: 1.5, maxPoints: 48, maxJump: 20 }));
      t.life = clamp(9 / Math.max(s.vel.length(), 1), 0.06, 0.25);
      p.set(P.x + bx * 0.3, fan, P.z + bz * 0.3);
      t.move(p, grow, fade); v.move(p, grow, fade);
      b.draw(Shape.Jet, p.x, p.y, p.z, 0.6, L.CREAM, fade, { ax: d.set(bx * 2.4, 0, bz * 2.4), i: 3.5, glow: L.CRIMSON, gi: 3, param: 4, cover: 0.5, seed: 0.4 });
      b.draw(Shape.Flash, p.x, p.y, p.z, 1.6 * grow, L.CRIMSON, fade, { i: 4, cover: 0.3 });
      return;
    }
    this.stop(s);
    if (s.phase !== 'windup' || !e.landing) return;
    const u = clamp(e.phaseT, 0, 1), k = this.karts.get(s.target), L0 = e.landing;
    const follow = k && u < 0.85 && Math.hypot(k.pos.x - L0.x, k.pos.z - L0.z) < 3;
    const gx = follow ? k.pos.x : L0.x, gz = follow ? k.pos.z : L0.z, gy = follow ? k.floor : L0.y;
    const on = ease(0, 0.15, u), beat = 0.5 + 0.5 * Math.sin(this.time * (8 + u * 20));
    if (this.clear) this.clear.toll(s, b, gx, gy, gz, k);
    else if (!fx.rich) b.draw(Shape.Glow, gx, gy + 0.07, gz, 7 - 3 * u, L.CRIMSON, on * (0.25 + 0.25 * u + 0.1 * beat), { flat: true, i: 1, cover: 0.2, core: 0, param: 3 });
    // Projector light falling from the pods under the gantry.
    for (const sd of [-1, 1]) {
      const x = P.x + rx * sd * 0.25, z = P.z + rz * sd * 0.25, y = P.y - 0.7;
      b.draw(Shape.Flash, x, y, z, 1 + u, L.CRIMSON, on, { i: 3 + 3 * u, cover: 0.3 });
    }
    b.light(p.set(gx, gy + 2.5, gz), L.CRIMSON, (4 + 8 * u) * on * (fx.rich ? 0.35 : 1), 0.05, 10, true);
    this.b.begin(b.k, gy, follow ? k.vel : null);
    // Charge gathering under the gantry.
    for (let n = s.e1.take((10 + 40 * u) * b.k, dt, 6); n > 0; n--) {
      const w = b.j(2.6), x = P.x + rx * w, z = P.z + rz * w;
      b.spawn(Shape.Spark, x, P.y - 0.6, z, -rx * w * 2, b.r(-6, -2), -rz * w * 2, 1, 0.035 * grow, 0.02, b.r(0.2, 0.4), L.CRIMSON, 1, { i: 5, g: 0, drag: 1, dec: 0, str: 0.03, maxS: 0.4, cstr: 0, noFloor: true });
    }
    if (!fx.rich && !this.clear && u > 0.7 && fx.random() < 0.5) b.draw(Shape.Arc, P.x - rx * 2.6, P.y - 0.65, P.z - rz * 2.6, 0.6, L.CRIMSON, 0.7, { ax: d.set(rx * 5.2, 0, rz * 5.2), i: 4, param: 0.6 });
    if ((s.wash -= dt) <= 0) { s.wash = 0.2; fxService.burst('downwash', p.set(gx, gy + 4 - 2 * u, gz), { scale: 0.6 + 0.6 * u, kart: 100 + s.owner }); }
  }

  private tow(s: Ent, b: Brush, dt: number) {
    const o = this.karts.get(s.owner), t = this.karts.get(s.target), P = s.pos;
    if (s.phase === 'fade') return;
    if (o) {
      if (!s.side) s.side = o.v.root.worldToLocal(q.copy(t?.pos ?? P)).x >= 0 ? 1 : -1;
      const hl = o.v.anchors.headlights, z = hl.length ? Math.min(...hl.map((h) => h[2])) : -0.95;
      o.at(s.side * 0.42, 0.4, Math.min(-0.8, z) - 0.04, q);
    } else if (s.e.anchor) q.set(s.e.anchor.x, s.e.anchor.y, s.e.anchor.z); else return;
    const k = t ?? o;
    if (k) b.begin(b.k, k.floor, k.vel, k.frame);
    const taut = s.phase === 'chase';
    for (let n = s.e1.take((taut ? 70 : 30) * b.k, dt, 10); n > 0; n--) {
      const u = taut ? this.fx.random() : b.r(0.7, 1);
      p.lerpVectors(q, P, u);
      b.spawn(Shape.Streak, p.x, p.y, p.z, b.j(1.2), b.r(0, 1.8), b.j(1.2), b.r(0.85, 0.95), 0.05, 0.04, b.r(0.3, 0.5), L.WATER, 1,
        { lit: true, g: 9.8, drag: 1, str: 0.04, maxS: 0.25, cstr: 0.05, fin: 0, fout: 0.7, bounce: -1, dec: 0.5, glow: L.STEEL, gi: b.night * 0.15 });
    }
    if (taut) for (let n = s.e2.take(14 * b.k, dt, 3); n > 0; n--) {
      p.lerpVectors(q, P, b.r(0.2, 1));
      b.smoke(p.x, p.y, p.z, b.j(0.5), 0.3, b.j(0.5), 0.92, 0.3, 0.8, 0.3, L.MIST, 0.14, { g: 2, dec: 0.5 }, 0, Shape.Wisp);
    }
    // A faint sheen keeps the thin rope legible after dark.
    const sheen = b.night;
    if (sheen > 0.1) {
      const o = this.stroke;
      o.lit = false; o.style = RibbonStyle.Soft; o.color = M.TINT.tow_line; o.intensity = 1.2; o.width = o.width1 = 0.16; o.alpha = o.alpha1 = 0.45 * sheen; o.cover = 0; o.core = 0.2; o.param = 1; o.seed = 0; o.scroll = 0;
      for (let i = 0; i < 6; i++) { p.lerpVectors(q, P, i / 5); this.line[i * 3] = p.x; this.line[i * 3 + 1] = p.y; this.line[i * 3 + 2] = p.z; }
      this.fx.stroke(this.line, 6, o);
    }
  }

  // ---------- karts ----------
  private kart(k: Kart, dt: number) {
    const K = this.w.items.karts[k.v.id];
    let kopi: ItemEff | undefined;
    if (K) {
      for (const f of K.effects) if (f.kind === 'boost' && f.item === 'kopi_boost') kopi = f;
      if (K.held && K.heldCount > 0) {
        k.held = K.held; k.heldN = Math.min(3, K.heldCount);
        for (let i = 0; i < k.heldN; i++) { const h = this.views?.held(k.v.id, i); if (h) k.heldPos[i].copy(h); else k.at(0, 0.45, 2 + i * 1.3, k.heldPos[i]); }
      } else k.heldN = 0;
    }
    k.kopi = damp(k.kopi, kopi ? 1 : 0, kopi ? 12 : 6, dt);
    if (k.k <= 0) { for (const t of k.trails) t.stop(); k.frost = k.after = 0; k.tin = k.slap = -1; return; }
    const b = this.on(k), fx = this.fx;

    if (k.kopi > 0.05) {
      const sp = Math.max(15, k.vel.length());
      for (let i = 0; i < 2; i++) {
        const sd = i ? 1 : -1, w = k.v.anchors.wheels[2 + i];
        const t = (k.trails[i] ??= fx.trail({ style: RibbonStyle.Glow, color: L.CARAMEL, intensity: 3, width: 0.3, width1: 0.05, life: 0.1, alpha: 0.8, cover: 0.65, core: 0.6, spacing: 0.4, maxPoints: 20 }));
        t.life = 3.2 / sp; t.drift.copy(k.vel).multiplyScalar(0.4);
        t.move(k.at(w[0] + sd * 0.12, 0.22, w[2]), 1, k.kopi);
      }
      // Warm haze wavering off the exhausts.
      const ex = k.v.anchors.exhausts;
      for (let n = k.e1.take(30 * k.k * k.kopi, dt, 4); n > 0; n--) {
        const a = ex[n % Math.max(1, ex.length)] ?? [0, 0.4, 1];
        k.at(a[0], a[1], a[2] + 0.6);
        b.smoke(p.x, p.y, p.z, b.j(0.5), b.r(0.5, 1.2), b.j(0.5), 0.95, 0.3, 0.8, 0.35, L.COFFEE, 0.14, { dec: 1, turb: 6, glow: L.CARAMEL, gi: 0.15 }, 0, Shape.Wisp);
      }
    } else for (const t of k.trails) t.stop();

    if (k.slap >= 0 && (k.slap -= dt) < 0) {
      const h = k.v.state.kart?.heading, ahead = GUARD_LANE.ahead - 1, side = GUARD_LANE.halfWidth - 0.8;
      if (h === undefined) k.at(side, 0, -ahead); else p.set(k.pos.x + forwardX(h) * ahead + rightX(h) * side, k.floor, k.pos.z + forwardZ(h) * ahead + rightZ(h) * side);
      b.roll(p, 10, 0.3, 3.5, 0.4, 1.1, 0.5, L.AIR, 0.25, { carry: 0.97, dec: 0.5 });
    }

    this.clear?.kart(k, b, dt);
    if (k.frost > 0) {
      k.frost = Math.max(0, k.frost - dt / 2.4);
      const a = ease(0, 0.5, k.frost) * k.frostK, gi = 0.05 + b.night * 0.12;
      // Rime clinging to the bodywork, shedding cold vapour.
      const n = k.k > 0.4 ? 10 : 5;
      if (fx.rich) {
        // A pale crystalline rim around the bodywork.
        for (let i = 0; i < 16; i++) {
          const ang = (i / 15) * TAU;
          k.at(Math.cos(ang) * 0.85, 0.4, Math.sin(ang) * 1.2);
          this.line[i * 3] = p.x; this.line[i * 3 + 1] = p.y; this.line[i * 3 + 2] = p.z;
          if (i < 15) {
            const tw = 0.5 + 0.5 * Math.sin(this.time * 9 + i * 2.4);
            b.draw(Shape.Flake, p.x, p.y + (i % 3) * 0.08, p.z, 0.16, L.ICE, a, { lit: false, i: 1.8, cover: 0.5, core: 0.6, seed: i * 0.061, rot: i, noFloor: true });
            b.draw(Shape.Glint, p.x, p.y + 0.1, p.z, 0.5 * b.mag, L.ICE, a * tw, { i: 5, rot: i, noFloor: true, push: 0.5 });
          }
        }
        fx.stroke(this.line, 16, { style: RibbonStyle.Soft, color: L.ICE, intensity: 1.5, width: 0.14 * b.mag, alpha: 0.5 * a, cover: 0.3, core: 0.4 });
        for (let i = k.e2.take(10 * a * k.k, dt, 2); i > 0; i--) {
          const sd = fx.random() < 0.5 ? -1 : 1;
          k.at(sd * 0.8, 0.25, b.j(0.9));
          b.spawn(Shape.Volume, p.x, p.y, p.z, k.R.x * sd, -0.3, k.R.z * sd, 0.9, 0.5, 1.1, 0.6, L.MIST, 0.3 * a, { g: 0.5, asp: 2, param: 2 });
        }
      } else {
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * TAU, x = Math.cos(ang) * 0.72, z = Math.sin(ang) * 1.05;
        k.at(x, 0.3 + (i % 3) * 0.1, z);
        b.draw(Shape.Smoke, p.x, p.y, p.z, 0.75, L.FROST, 0.4 * a, { seed: (i * 0.137) % 1, rot: i, core: 0.3, glow: L.ICE, gi, push: 0.4 }, 0.2);
      }
      for (let i = k.e2.take(22 * a * k.k, dt, 4); i > 0; i--) {
        const sd = fx.random() < 0.5 ? -1 : 1;
        k.at(sd * 0.75, b.r(0.2, 0.6), b.j(0.9));
        b.smoke(p.x, p.y, p.z, k.R.x * sd * 1.2, 0, k.R.z * sd * 1.2, 0.9, 0.35, 1, 0.6, L.MIST, 0.25 * a + 0.05, { g: 1, dec: 1.5, glow: L.ICE, gi });
        if (i % 2) b.spawn(Shape.Glint, p.x, p.y + 0.1, p.z, 0, 0, 0, 1, 0.25, 0.1, 0.3, L.ICE, a, { i: 4, lock: true, noFloor: true });
      }
      }
    }

    if (k.after > 0) {
      k.after -= dt;
      const lv = k.afterLv;
      if (fx.rich) {
        // Two low trails of tyre smoke; the surface plugin adds its own.
        if (k.afterItem !== 'ice_kacang') for (let n = k.e3.take(16 * k.k, dt, 4); n > 0; n--) {
          const w = k.v.anchors.wheels[2 + (n & 1)];
          k.at(w[0], 0.2, w[2]);
          b.smoke(p.x, p.y, p.z, 0, 0.3, 0, 0.7, 0.5, 1.3, 0.6, L.AIR, 0.3, { dec: 2, g: -0.2, asp: 1.6 }, fx.random() * dt);
        }
      } else {
      if (lv >= 2) for (let n = k.e3.take((lv === 3 ? 26 : 16) * k.k, dt, 4); n > 0; n--) {
        k.at(b.j(0.5), 0.4, b.j(0.8));
        b.smoke(p.x, p.y, p.z, b.j(1), b.r(0.8, 1.8), b.j(1), 0.75, 0.5, 1.6, 0.9, k.afterItem === 'ice_kacang' ? L.MIST : L.SOOT, 0.16, { dec: 2, g: -0.6 }, fx.random() * dt);
      }
      if (k.afterItem === 'durian_trap') for (let n = k.e3.take(14 * k.k, dt, 3); n > 0; n--) {
        k.at(b.j(0.8), 0.5, b.j(0.8));
        b.smoke(p.x, p.y, p.z, b.j(1), 1, b.j(1), 0.85, 0.5, 1.3, 0.7, L.ODOUR, 0.2, { dec: 1.5 });
      }
      }
      if (lv >= 2 && k.after > 0.5 && fx.random() < dt * 8) b.sparks(k.at(b.j(0.6), 0.15, b.j(0.8)), 5, 5, { life: 0.3 });
    }

    if (k.tin >= 0) {
      k.tin += dt;
      // Two marbles arc up out of the tin toward the counter.
      for (let i = 0; i < k.tinN; i++) {
        const u = (k.tin - i * 0.12) / 0.6;
        if (u < 0 || u > 1) continue;
        const a = 1 - ease(0.7, 1, u);
        for (let j = 0; j < 4; j++) {
          const w = Math.max(0, u - j * 0.05);
          k.at(0.75 - (k.hero ? 1.8 : 0.75) * w, 1.1 + Math.sin(w * Math.PI * 0.75) * 1.1, -0.2 - w * 1.5);
          b.draw(Shape.Glow, p.x, p.y, p.z, j ? 0.3 - j * 0.05 : 0.6, L.TEAL, a * (j ? 0.4 - j * 0.1 : 1), { i: 2.5, cover: j ? 0.2 : 0.6, core: 0.6, param: 6, noFloor: true });
          if (!j) b.draw(Shape.Glint, p.x, p.y + 0.05, p.z, 0.8, L.GOLD, a, { i: 4, rot: u * 2, noFloor: true });
        }
      }
      if (k.tin > 1.1) k.tin = -1;
    }
  }

  private pickups() {
    const list = this.views?.pickups;
    if (!list?.length) return;
    const cam = this.fx.cam, b = this.b.begin(1, -1e5), reach = 70;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (g.kind !== 'guli' || !g.active || g.grounded) continue;
      const P = g.pos, dd = P.distanceToSquared(cam);
      if (dd > reach * reach || dd < 16 || !this.fx.visible(P, 1)) continue;
      const dist = Math.sqrt(dd), a = ease(4, 7, dist) * (1 - ease(50, reach, dist)), grow = 1 + clamp((dist - 15) / 40, 0, 1) * 0.7;
      // A soft dark halo and a warm caustic separate the marble from teal road paint.
      d.subVectors(P, cam).divideScalar(dist).multiplyScalar(0.35);
      b.draw(Shape.Glow, P.x + d.x, P.y + d.y, P.z + d.z, 1.3 * grow, L.SHADE, 0.6 * a, { lit: true, param: 2.5, push: 0 });
      b.draw(Shape.Glow, P.x, g.groundY + 0.06, P.z, 2 * grow, L.GOLD, 0.9 * a, { flat: true, i: 1.4, cover: 0.7, core: 0.2, param: 3 });
      b.draw(Shape.Glow, P.x, P.y, P.z, 0.6 * grow, L.GOLD, 0.3 * a, { i: 1.4, cover: 0.3, core: 0.2, param: 5, push: 1.5 });
      const ph = (this.time + g.id * 0.618) % 1;
      if (ph < 0.3) {
        const w = Math.sin((ph / 0.3) * Math.PI);
        b.draw(Shape.Glint, P.x - d.x + 0.1, P.y - d.y + 0.15, P.z - d.z, 0.8 * grow * (0.5 + 0.5 * w), L.CREAM, a * w, { i: 5, rot: 0.3 });
      }
    }
  }

  dispose() {
    for (const f of this.off) f();
    for (const k of this.karts.values()) k.dispose();
    for (const e of this.ents.values()) for (const t of e.trails) t?.release();
    this.karts.clear(); this.ents.clear();
    this.b.dispose();
    releaseFx(this.fx);
  }
}
const taper = (t: number) => Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1));
