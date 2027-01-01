import * as THREE from 'three';
import { clamp, damp, headingFrom, wrapAngle } from '../../../../core/math';
import { boardingWay, cabinOf, type P3 } from './cabin';
import type { BoatData, BoatSeat } from './types';

export interface View { name: string; seat: number; eye: THREE.Vector3; yaw: number; pitch: number; outside: boolean }

/** Eye height above a bench for a seated adult. */
const SEATED = 0.8;

/** Rider views derived from whatever seats and deck a model offers. `open` is the side with open water: 1 port, -1 starboard. */
export function viewsFor(d: BoatData, open = -1): View[] {
  const deck = d.deckY ?? 0.4, len = d.length ?? 14, cab = cabinOf(d);
  const seats: BoatSeat[] = d.seats?.length ? d.seats : [{ pos: { x: -0.6, y: deck, z: -len * 0.2 }, heading: 0, seatHeight: 0.45 }];
  const side = Math.sign(seats[0].pos.x) || -1;
  const cabin = seats.map((s, i) => ({ s, i })).filter(({ s }) => s.pos.y < deck + 0.15);
  const pool = cabin.length ? cabin : seats.map((s, i) => ({ s, i }));
  const rows = [...new Set(pool.map(({ s }) => Math.round(s.pos.z * 4) / 4))].sort((a, b) => a - b);
  // One row back, as in most photographs taken aboard: a bench and the cabin frame sit in the foreground.
  const at = rows[rows.length >= 4 ? 1 : 0];
  const row = pool.filter(({ s }) => Math.abs(s.pos.z - at) < 0.3).sort((p, q) => score(p.s) - score(q.s))[0];
  function score(s: BoatSeat) { return Math.abs(s.pos.x) + ((Math.sign(s.pos.x) || -1) === side ? 0 : 10); }
  const f = row.s;
  const out: View[] = [{ name: 'Cabin seat', seat: row.i, eye: new THREE.Vector3(f.pos.x - side * 0.12, f.pos.y + (f.seatHeight ?? 0.45) + SEATED, f.pos.z + 0.05), yaw: f.heading + side * 0.1, pitch: -0.04, outside: false }];
  // Window seat on the open-water side, looking out and ahead past the frame.
  const mid = rows[Math.min(rows.length - 1, 3)];
  const win = pool.filter(({ s }) => Math.abs(s.pos.z - mid) < 0.3 && s.pos.x * -open > 0).sort((p, q) => Math.abs(q.s.pos.x) - Math.abs(p.s.pos.x))[0];
  if (cab && win && win.i !== row.i) out.push({ name: 'Window seat', seat: win.i, eye: new THREE.Vector3(win.s.pos.x + open * 0.15, win.s.pos.y + (win.s.seatHeight ?? 0.45) + SEATED, win.s.pos.z), yaw: open * 0.95, pitch: -0.02, outside: false });
  out.push({ name: 'Bow', seat: -1, eye: new THREE.Vector3(cab ? 0.15 : 0, (cab?.fore ?? deck) + (cab ? 1.4 : 1.6), cab ? cab.z0 - 0.4 : -len / 2 + 1.9), yaw: 0, pitch: -0.1, outside: false });
  const aft = seats.map((s, i) => ({ s, i })).filter(({ s }) => s.pos.y > deck + 0.15);
  if (aft.length) {
    // Sit on the bench across from the open water and look out over the rail.
    const pick = aft.filter(({ s }) => s.pos.x * open > 0).sort((p, q) => q.s.pos.z - p.s.pos.z)[0] ?? aft[aft.length - 1];
    const dir = pick.s.pos.x > 0 ? 1 : -1;
    out.push({ name: 'Afterdeck', seat: pick.i, eye: new THREE.Vector3(pick.s.pos.x - Math.sign(pick.s.pos.x) * 0.1, pick.s.pos.y + (pick.s.seatHeight ?? 0.42) + SEATED + 0.05, pick.s.pos.z), yaw: dir * 1.45, pitch: 0.04, outside: false });
  }
  out.push({ name: 'Outside view', seat: -1, eye: new THREE.Vector3(), yaw: open * 0.45, pitch: -0.12, outside: true });
  return out;
}

const euler = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), dir = new THREE.Vector3(), tmp = new THREE.Vector3(), aim = new THREE.Vector3();
const ease = (u: number) => u * u * (3 - 2 * u);
const REACH = 13, SWINGS = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1.0, -1.0, 1.3, -1.3];

interface Glide { curve: THREE.CatmullRomCurve3; lookYaw: number; aisleYaw: number; lookPitch: number; yaw: number; pitch: number; fov: number; t: number; dur: number; cut: boolean }
const DIP = 0.3, RISE = 0.45;

/**
 * World-space curve from `from` into `seat` over the afterdeck, clearing the quay edge at height `edgeY`.
 * `route` 1 takes a wider path over the water. Null when the model's cabin is unknown, when `from` lies
 * forward of midships (the way round would be long) or when the descent would cross land.
 */
export function boardingCurve(d: BoatData, hull: THREE.Matrix4, from: THREE.Vector3, seat: THREE.Vector3, edgeY: number, overLand?: (x: number, z: number) => boolean, route = 0) {
  const cab = cabinOf(d);
  if (!cab) return null;
  const inv = hull.clone().invert(), a = from.clone().applyMatrix4(inv);
  if (a.z < 0) return null;
  const side = a.x < 0 ? -1 : 1;
  const way = boardingWay(cab, [seat.x, seat.y, seat.z] as P3).map((p) => new THREE.Vector3(...p));
  const high = Math.max(a.y, edgeY - hull.elements[13] + 1.9);
  const land = (p: THREE.Vector3) => { if (!overLand) return false; tmp.copy(p).applyMatrix4(hull); return overLand(tmp.x, tmp.z); };
  // Descend in open water astern, where steps and walls on the quay cannot intrude.
  const top = new THREE.Vector3(way[0].x + side * 0.6, high, way[0].z + clamp(high - way[0].y + 1.5, 2.5, 4.5));
  const lead = [a.clone()];
  if (route === 1) lead.push(new THREE.Vector3(-side * 1.5, high, a.z + (top.z - a.z) * 0.35));
  else if (top.z - a.z > 9) lead.push(new THREE.Vector3(side * 4.5, high, top.z - 3));
  lead.push(top);
  // Hold height until well past the last of the quay.
  const pts = [lead[0]];
  for (let i = 1; i < lead.length; i++) {
    const p = lead[i - 1], q = lead[i], l = Math.hypot(q.x - p.x, q.z - p.z);
    let edge = -1;
    for (let t = 0; t <= l; t += 0.5) if (land(new THREE.Vector3().lerpVectors(p, q, t / l))) edge = t;
    if (i === lead.length - 1 && edge > l - 1) return null;
    if (edge >= 0 && l - edge > 2.5) { const m = p.clone().lerp(q, (edge + 1.5) / l); m.y = high; pts.push(m); }
    pts.push(q);
  }
  for (let t = 0; t <= 1; t += 0.2) if (land(new THREE.Vector3().lerpVectors(top, way[0], t))) return null;
  pts.push(...way, seat.clone());
  return new THREE.CatmullRomCurve3(pts.map((p) => p.applyMatrix4(hull)), false, 'centripetal');
}

/**
 * Short world-space drift from `from` toward the boat, ending outside the hull, for a glide that fades
 * into the seat. `route` 1 swings further out over the water.
 */
export function approachCurve(hull: THREE.Matrix4, from: THREE.Vector3, route = 0) {
  const a = from.clone().applyMatrix4(hull.clone().invert()), side = a.x < 0 ? -1 : 1;
  const end = Math.sign(a.z) || 1;
  const to = Math.abs(a.z) > 6
    ? new THREE.Vector3(route ? -side * 2.5 : side * 1.2, Math.max(3.6, a.y - 0.8), end * 9.5)
    : new THREE.Vector3(side * (route ? 4.5 : 3.5), Math.max(3.8, a.y), a.z * 0.6);
  const len = a.distanceTo(to);
  if (len < 2) return null;
  if (len > 9) to.lerpVectors(a, to, 9 / len);
  const mid = a.clone().lerp(to, 0.5); mid.y = Math.max(a.y, to.y) + 0.2;
  return new THREE.CatmullRomCurve3([a, mid, to].map((p) => p.applyMatrix4(hull)), false, 'centripetal');
}

export class RideCamera {
  view = 0; yaw = 0; pitch = -0.03; zoom = 1;
  private fov = 64; private orbit = 0; private reach = REACH; private swing = 0; private swingTo = 0; private probe = 0;
  private glide: Glide | null = null;
  private pos = new THREE.Vector3();

  /** `roof` limits how far the outside camera may rise, e.g. under bridges. */
  roof = 6;
  private lift = 6;
  constructor(readonly views: View[], private clear: (x: number, z: number) => boolean) { this.pitch = views[0].pitch; }
  get current() { return this.views[this.view]; }
  get gliding() { return !!this.glide; }
  /** Blackout over the cut of a fading glide, 0..1. */
  veil = 0;
  /** True on the frame a fading glide cuts to the seat. */
  jumped = false;

  setView(i: number) { this.view = ((i % this.views.length) + this.views.length) % this.views.length; this.yaw = 0; this.pitch = this.current.pitch; this.zoom = 1; this.snap = true; }
  private snap = true;
  cut() { this.snap = true; this.glide = null; this.veil = 0; }

  /** Glide from the camera's present pose along `curve` into the seat, or toward `target` and fade into it. */
  board(cam: THREE.PerspectiveCamera, curve: THREE.CatmullRomCurve3, target?: THREE.Vector3) {
    cam.getWorldDirection(dir);
    const P = curve.points, n = P.length;
    const to = (target ?? P[n - 4]).clone().sub(cam.position);
    const al = target ? to : P[n - 3].clone().sub(P[n - 4]);
    this.glide = { curve, aisleYaw: headingFrom(al.x, al.z), lookYaw: headingFrom(to.x, to.z), lookPitch: clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.7, -0.4, 0.2), yaw: headingFrom(dir.x, dir.z), pitch: Math.asin(clamp(dir.y, -1, 1)), fov: cam.fov, t: 0, dur: target ? clamp(curve.getLength() / 5, 1.1, 1.6) : clamp(curve.getLength() / 7, 2.2, 3.4), cut: !!target };
  }

  /** Free distance behind the boat along `yaw`. */
  private room(yaw: number) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (let d = 4; d <= REACH + 1; d += 2) if (!this.clear(aim.x - fx * d, aim.z - fz * d)) return Math.max(5, d - 3);
    return REACH;
  }

  /** Smallest swing away from `yaw` that keeps the camera at a useful distance. */
  private chooseSwing(yaw: number) {
    const here = this.room(yaw);
    if (here >= REACH) return 0;
    if (this.swingTo && this.room(yaw + this.swingTo) >= REACH - 1) return this.swingTo;
    let best = 0, bs = here;
    for (const k of SWINGS) {
      const r = this.room(yaw + k), sc = r - Math.abs(k) * 1.5;
      if (r >= REACH) return k;
      if (sc > bs) { bs = sc; best = k; }
    }
    return best;
  }

  update(cam: THREE.PerspectiveCamera, dt: number, look: { yaw: number; pitch: number; zoom: number }, root: THREE.Object3D, hull: THREE.Object3D, heading: number, speed: number) {
    const v = this.current;
    if (!this.glide) {
      this.yaw = wrapAngle(this.yaw + look.yaw);
      this.pitch = clamp(this.pitch + look.pitch, v.outside ? -0.9 : -1.1, v.outside ? -0.02 : 1.1);
      if (look.zoom) this.zoom = clamp(this.zoom * (1 + 0.2 * look.zoom), 1, 2.5);
    }
    let yaw: number, pitch = this.pitch, roll = 0;
    if (v.outside) {
      aim.setFromMatrixPosition(root.matrixWorld); aim.y += 1.6;
      this.orbit = this.snap ? heading : this.orbit + wrapAngle(heading - this.orbit) * (1 - Math.exp(-2.5 * dt));
      // Beside a quay, swing toward open water first and pull in only when no angle works.
      const base = this.orbit + v.yaw + this.yaw;
      if (this.snap) { this.swingTo = 0; this.swing = this.swingTo = this.chooseSwing(base); this.probe = 0.2; }
      else if ((this.probe -= dt) <= 0) { this.probe = 0.2; this.swingTo = this.chooseSwing(base); }
      this.swing = damp(this.swing, this.swingTo, 1.6, dt);
      yaw = base + this.swing;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const want = this.room(yaw);
      this.reach = this.snap ? want : damp(this.reach, want, want < this.reach ? 5 : 1.5, dt);
      const flat = this.reach * Math.cos(pitch);
      this.lift = this.snap ? this.roof : damp(this.lift, this.roof, 2.5, dt);
      this.pos.set(aim.x - fx * flat, Math.min(aim.y - Math.sin(pitch) * this.reach, aim.y + this.lift), aim.z - fz * flat);
      pitch = Math.atan2(aim.y - this.pos.y, flat);
    } else {
      this.pos.copy(v.eye).applyMatrix4(hull.matrixWorld);
      yaw = heading + v.yaw + this.yaw;
      // A trace of the hull's roll keeps the cabin steady in frame without tilting the horizon much.
      hull.getWorldQuaternion(q); euler.setFromQuaternion(q, 'YXZ');
      const rel = this.yaw + v.yaw;
      roll = 0.5 * (euler.z * Math.cos(rel) + euler.x * Math.sin(rel));
      pitch += 0.5 * (euler.x * Math.cos(rel) - euler.z * Math.sin(rel));
    }
    const wantFov = (2 * Math.atan(Math.tan(((v.outside ? 55 : 64) + clamp(speed - 6, 0, 10) * 0.3) * Math.PI / 360) / this.zoom) * 180) / Math.PI;
    this.fov = this.snap ? wantFov : damp(this.fov, wantFov, 5, dt);
    let fov = this.fov;
    const g = this.glide;
    this.jumped = false;
    if (g?.cut) {
      const before = g.t;
      g.t += dt;
      if (g.t < g.dur) {
        // Drift on through the dip so the motion does not stop short of it.
        const u = g.t / g.dur, begin = ease(clamp(u / 0.6, 0, 1));
        g.curve.getPointAt(u * u * (2 - u), this.pos);
        yaw = g.yaw + wrapAngle(g.lookYaw - g.yaw) * begin; pitch = g.pitch + (g.lookPitch - g.pitch) * begin; roll = 0; fov = g.fov;
        this.veil = ease(clamp(1 - (g.dur - g.t) / DIP, 0, 1));
      } else {
        this.jumped = before < g.dur;
        this.veil = this.jumped ? 1 : 1 - ease(clamp((g.t - g.dur) / RISE, 0, 1));
        if (g.t >= g.dur + RISE) { this.glide = null; this.veil = 0; }
      }
    } else if (g) {
      g.t += dt;
      const u = clamp(g.t / g.dur, 0, 1), e = ease(u);
      g.curve.getPointAt(e, tmp);
      // Look along the way in, then settle into the seated view.
      const settle = ease(clamp((u - 0.65) / 0.35, 0, 1)), aboard = ease(clamp((u - 0.2) / 0.4, 0, 1)), begin = ease(clamp(u / 0.35, 0, 1));
      const l0 = g.yaw + wrapAngle(g.lookYaw - g.yaw) * begin, ly = l0 + wrapAngle(g.aisleYaw - l0) * aboard, lp = (g.pitch + (g.lookPitch - g.pitch) * begin) * (1 - aboard);
      this.pos.copy(tmp);
      yaw = ly + wrapAngle(yaw - ly) * settle; pitch = lp + (pitch - lp) * settle; roll *= settle; fov = g.fov + (fov - g.fov) * e;
      if (u >= 1) this.glide = null;
    }
    this.snap = false;
    cam.position.copy(this.pos);
    cam.quaternion.setFromEuler(euler.set(pitch, yaw, roll, 'YXZ'));
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
}
