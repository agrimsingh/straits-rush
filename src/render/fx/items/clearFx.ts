/**
 * Clearer item effects on medium and low quality. `?clearfx=0` brings back the earlier look.
 * High and ultra never take this path.
 */
import * as THREE from 'three';
import { clamp, type Vec3 } from '../../../core/math';
import { lastContact, type HitContact } from '../../../sim/contact';
import { makeItemTuning } from '../../../sim/items/tuning';
import { itemFamily } from '../../../vehicles/core/catalog';
import type { ItemEnt, ItemEvt } from '../../../vehicles/core/items';
import type { VehicleView } from '../../../vehicles/core/types';
import type { FxWorld } from '../core/types';
import type { Emitter, FxKit } from '../lib';
import * as L from './brush';
import type { Brush, C } from './brush';
import * as K from './clearMoments';

const TAU = Math.PI * 2;
const LEVEL: Record<string, number> = { light: 0, medium: 1, heavy: 2, severe: 3 };
/** Seconds a kart keeps shedding sparks or debris after a hit. */
const AFTER = [0, 0.3, 0.6, 0.9];
/** Oldest contact, in sim ticks, that can belong to a hit being drawn. */
const FRESH = 60;

let forced: boolean | null = null;
/** Override the switch (tests). */
export function forceClearFx(on: boolean | null) { forced = on; }

export function clearFxEnabled(w: Pick<FxWorld, 'quality'>, fx: Pick<FxKit, 'rich'>, search = typeof location !== 'undefined' ? location.search : ''): boolean {
  if (fx.rich || (w.quality?.level ?? 2) >= 2) return false;
  if (forced !== null) return forced;
  return new URLSearchParams(search).get('clearfx') !== '0';
}

/** The parts of the item effect's kart and entity records used here. */
export interface ClearKart {
  v: VehicleView; pos: THREE.Vector3; vel: THREE.Vector3; R: THREE.Vector3; F: THREE.Vector3; paint: C;
  floor: number; k: number; frame: number; hero: boolean;
  e3: Emitter;
  at(x: number, y: number, z: number, o?: THREE.Vector3): THREE.Vector3;
}
export interface ClearEnt { id: number; e: ItemEnt; pos: THREE.Vector3; floor: number; age: number; e1: Emitter; e2: Emitter }

const ICE_LINE = L.rgb(0.45, 0.78, 1), ICE_EDGE = L.rgb(0.6, 0.82, 1), TOLL_LINE = L.rgb(1, 0.1, 0.06);
const p = new THREE.Vector3(), c = new THREE.Vector3(), away = new THREE.Vector3();
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

interface After { frost: number; left: number; lv: number; item: string }
interface Drape { y: number; n: THREE.Vector3 }

export class ClearFx {
  private state: K.ClearState = { pulse: 1 };
  private reduced = false;
  private seen = new Map<number, number>();
  private afters = new Map<number, After>();
  private drapes = new Map<number, Drape>();
  private splash: number;
  private inner: number;
  private outer: number;
  private time = 0;
  private check = 0;

  constructor(private w: FxWorld, private fx: FxKit, private b: Brush) {
    K.clearState.set(b, this.state);
    const rules = (w.race?.sim?.services as { items?: { rules?: { tuning?: unknown } } } | undefined)?.items?.rules;
    const T = makeItemTuning(rules?.tuning);
    this.splash = T.hunter.splash; this.inner = T.blast.inner; this.outer = T.blast.outer;
  }

  frame(dt: number) {
    this.time += dt;
    if ((this.check -= dt) > 0) return;
    this.check = 0.5;
    const cam = this.w.services?.get<{ comfort?(): { reducedMotion?: boolean } }>('cameraFx')?.comfort?.();
    const ui = this.w.services?.get<{ reducedMotion?: boolean }>('uiSettings');
    this.reduced = !!cam?.reducedMotion || !!ui?.reducedMotion;
    this.state.pulse = this.reduced ? 0.4 : 1;
  }

  /** The contact the simulation recorded for this hit, once. */
  contact(id: number, item: string | null, lv: number): HitContact | null {
    const sim = this.w.race?.sim;
    if (!sim?.services) return null;
    const h = lastContact(sim, id);
    if (!h || this.seen.get(id) === h.tick) return null;
    const age = sim.tick - h.tick;
    if (age < 0 || age > FRESH || h.level !== lv || (item && itemFamily(h.item) !== item)) return null;
    this.seen.set(id, h.tick);
    return h;
  }

  /** Draw a hit. `src` is where the attack seemed to come from, used without a fresh contact. */
  hit(k: ClearKart, e: ItemEvt, src: Vec3 | undefined, tint: C, struck: boolean) {
    const lv = LEVEL[e.tier ?? 'medium'] ?? 1, id = k.v.id;
    const h = this.contact(id, e.item, lv);
    if (k.k <= 0) { this.afters.delete(id); return; }
    const ice = e.item === 'ice_kacang', toll = e.item === 'sky_toll' && lv === 3 && struck;
    const st = this.afters.get(id) ?? { frost: 0, left: 0, lv: 0, item: '' };
    st.left = h?.soft ? 0 : AFTER[lv]; st.lv = lv; st.item = e.item ?? '';
    if (ice && lv >= 1) st.frost = 1;
    this.afters.set(id, st);

    if (h) away.set(h.dx, 0, h.dz);
    else if (src) away.set(k.pos.x - src.x, 0, k.pos.z - src.z); else away.set(0, 0, 0);
    if (away.lengthSq() < 0.01) away.copy(k.F); else away.normalize();

    // Contact on the edge of the footprint, facing the source.
    const W = k.v.anchors.wheels, hx = Math.abs(W[3]?.[0] ?? 0.6) + 0.15, hz = Math.abs(W[2]?.[2] ?? 0.62) + 0.4;
    const lr = -(away.x * k.R.x + away.z * k.R.z), lf = -(away.x * k.F.x + away.z * k.F.z);
    const edge = 1 / Math.max(0.3, Math.hypot(lr / hx, lf / hz));
    c.copy(k.pos).addScaledVector(away, -edge); c.y = k.pos.y + 0.5;
    const b = this.b.begin(k.k, k.floor, k.vel, k.frame).afar(k.pos);
    const share = ice ? 0.6 : toll ? 0.7 : 1;
    if (k.hero) {
      // Keep the player's kart clear: matter leaves from the flanks, outward and ahead.
      const both = Math.abs(lr) < 0.5 || ice || toll, side = lr >= 0 ? 1 : -1, even = Math.abs(lr) < 0.15 || ice || toll;
      for (let i = 0; i < (both ? 2 : 1); i++) {
        const sd = i ? -side : side, ox = k.R.x * sd, oz = k.R.z * sd, w = !both ? 1 : even ? 0.5 : i ? 0.3 : 0.7;
        c.copy(k.pos).addScaledVector(k.R, sd * (hx + 0.1)).addScaledVector(k.F, clamp(lf, 0, 0.8) * 0.7); c.y = k.pos.y + 0.5;
        p.set(k.F.x + ox * 0.15, 0, k.F.z + oz * 0.15).normalize();
        // Across the push, +1 is (-p.z, p.x).
        const only = -p.z * ox + p.x * oz > 0 ? 1 : -1;
        K.hit(b, lv, c, k.pos, p, tint, k.paint, { item: e.item, near: true, only, share: share * w, ring: !toll && i === 0, blast: toll, part: w, minor: i === 1 && !even });
      }
      return;
    }
    // A hit on the far side of the kart shows past its flank.
    const cam = this.fx.cam; let cx = cam.x - k.pos.x, cz = cam.z - k.pos.z; const l = Math.hypot(cx, cz) || 1; cx /= l; cz /= l;
    const hidden = away.x * cx + away.z * cz;
    if (hidden > 0.3) {
      const sd = away.x * cz - away.z * cx >= 0 ? 1 : -1, m = (hidden - 0.3) * 1.3;
      c.x += -cz * sd * m + cx * m * 0.8; c.z += cx * sd * m + cz * m * 0.8; c.y += 0.15;
    }
    if (ice && lv > 0) { c.copy(k.pos); c.y += 0.6; }
    K.hit(b, lv, c, k.pos, away, tint, k.paint, { item: e.item, near: false, share, ring: !toll, blast: toll });
  }

  iceLand(b: Brush, s: ClearEnt) { K.iceLand(b, p.set(s.pos.x, s.floor, s.pos.z)); }

  iceBlast(b: Brush, g: Vec3, s: ClearEnt) { K.iceBlast(b, g, s.e.inner || this.inner, s.e.reach || s.e.radius || this.outer); }

  tollStrike(b: Brush, g: Vec3, top: Vec3, s: ClearEnt, k: ClearKart | undefined) {
    b.begin(b.k, g.y, k ? k.vel : null, k ? k.frame : -1).afar(g);
    K.tollStrike(b, g, top, s.e.radius || this.splash);
  }

  // ---------- warnings ----------
  /** Plane of the road under a warning, so the rings lie on slopes. */
  private drape(id: number, x: number, y: number, z: number, r: number): Drape {
    let d = this.drapes.get(id);
    if (d) return d;
    if (this.drapes.size > 8) this.drapes.clear();
    const h = (dx: number, dz: number) => { const g = this.w.groundAt(p.set(x + dx, y, z + dz)); return g !== null && Math.abs(g - y) < 1.5 ? g : y; };
    const e = h(r, 0), w = h(-r, 0), s = h(0, r), n = h(0, -r);
    d = { y: Math.max(y, (e + w + s + n) / 4), n: new THREE.Vector3((w - e) / (2 * r), 1, (n - s) / (2 * r)).normalize() };
    this.drapes.set(id, d);
    return d;
  }

  private beat(age: number) { return this.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(age * age * 7); }
  /** Line thickness that stays a few pixels wide from the chase camera. */
  private thick(x: number, z: number) { return 0.16 + Math.hypot(x - this.fx.cam.x, z - this.fx.cam.z) * 0.012; }

  /** Fuse of an Ice Kacang: a solid ring at the spin radius, a fainter one at the outer radius, and a timer closing in. */
  ice(s: ClearEnt, b: Brush, dt: number, grow: number) {
    const u = clamp(s.e.phaseT, 0, 1), L0 = s.e.landing ?? s.pos, x = L0.x, z = L0.z;
    const inner = s.e.inner || this.inner, outer = s.e.reach || this.outer;
    const { y, n: up } = this.drape(s.id, x, s.floor, z, inner);
    const on = ease(0, 0.15, s.age), beat = this.beat(s.age), n = b.night, w = this.thick(x, z), left = Math.max(0.15, 1 - u);
    K.mark(b, x, y, z, inner, w, ICE_LINE, on * (0.8 + 0.2 * beat), 2.2 - 0.6 * n, up);
    K.mark(b, x, y, z, outer, w * 0.8, ICE_EDGE, on * 0.5, 1.8 - 0.5 * n, up);
    K.mark(b, x, y, z, inner * left, w * 0.7, L.ICE, on * (0.45 + 0.4 * u), 2 - 0.6 * n, up);

    for (let i = s.e1.take((5 + 7 * u) * Math.max(0.4, b.k), dt, 2); i > 0; i--) {
      const a = b.r(0, TAU), cx = Math.cos(a), cz = Math.sin(a), r = inner - 0.8;
      K.wisp(b, x + cx * r, y, z + cz * r, -cz * 0.8, cx * 0.8, 0.35);
    }
    for (let i = s.e2.take((16 + 36 * u) * Math.max(0.4, b.k), dt, 4); i > 0; i--) {
      const a = b.r(0, TAU), r = inner * (i % 2 ? 1 : left);
      K.glint(b, x + Math.cos(a) * r, y + b.r(0.1, 0.4), z + Math.sin(a) * r, 0.45 * grow);
    }
    if (u > 0.6) b.light(p.set(x, y + 1, z), L.ICE, (4 * (u - 0.6)) / 0.4 + 1, 0.05, 8, true);
  }

  /** Warning of a Sky Toll: the true splash radius around the target, with a fainter ring closing onto it. */
  toll(s: ClearEnt, b: Brush, x: number, y: number, z: number, k: ClearKart | undefined) {
    // The strike lands on the target unless it escapes, even after the gantry commits to a point ahead.
    if (k && !k.v.carry.active) { x = k.pos.x; y = k.floor; z = k.pos.z; }
    const u = clamp(s.e.phaseT, 0, 1), on = ease(0, 0.12, u), r = this.splash, n = b.night, w = this.thick(x, z);
    const up = k ? p.set(0, 1, 0).applyQuaternion(k.v.root.quaternion) : p.set(0, 1, 0);
    if (up.y < 0.9) up.set(0, 1, 0);
    K.mark(b, x, y, z, r, w * 1.1, TOLL_LINE, on * (0.8 + 0.2 * this.beat(s.age)), 2.6 - 0.6 * n, up);
    K.mark(b, x, y, z, 1.3 + (r - 1.3) * (1 - u), w * 0.7, TOLL_LINE, on * 0.55, 2.2 - 0.5 * n, up);
  }

  // ---------- after a hit ----------
  kart(k: ClearKart, b: Brush, dt: number) {
    const st = this.afters.get(k.v.id);
    if (!st) return;
    const W = k.v.anchors.wheels;
    if (st.frost > 0) {
      st.frost = Math.max(0, st.frost - dt / 2);
      const a = ease(0, 0.5, st.frost), n = k.k > 0.4 ? 10 : 6;
      const hx = Math.abs(W[3]?.[0] ?? 0.6) + 0.25, hz = Math.abs(W[2]?.[2] ?? 0.62) + 0.55;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * TAU;
        k.at(Math.cos(ang) * hx, 0.4, Math.sin(ang) * hz, p);
        K.crystal(b, p.x, p.y, p.z, i, a, this.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 9 + i * 2.4));
      }
    }
    if (st.left > 0) {
      st.left -= dt;
      if (st.lv >= 2 && st.left > 0.1 && this.fx.random() < dt * (st.lv === 3 ? 10 : 7)) {
        const w = W[(this.fx.random() * 4) | 0] ?? [0.6, 0, 0.6];
        k.at(w[0], 0.1, w[2], p); p.y = k.floor + 0.1;
        K.scrape(b, p, st.lv);
      }
      if (!k.hero) for (let i = k.e3.take(6 * Math.max(0.5, k.k), dt, 1); i > 0; i--) {
        const sd = this.fx.random() < 0.5 ? -1 : 1;
        K.shed(b, st.item, k.at(sd * 0.8, 0.5, b.j(0.6), p));
      }
    }
    if (st.frost <= 0 && st.left <= 0) this.afters.delete(k.v.id);
  }
}
