/** Chooses who each visitor is and what their party is doing. Node-safe. */
import { BODY, CLIP, FLAG, STYLES, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import type { BodyInfo } from './data';

export function rnd(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The waterfront around Marina Bay. */
export const inBay = (x: number, z: number) => x > -20 && x < 960 && z > -760 && z < 260;

const SKIP_STYLE = new Set(['staff', 'jogger', 'hawker', 'worship', 'spectator'].map((s) => STYLES.indexOf(s as never)));
const STANDING = new Set<number>([CLIP.stand, CLIP.queue, CLIP.wait, CLIP.phone, CLIP.photo, CLIP.selfie, CLIP.look, CLIP.lean, CLIP.talk, CLIP.watch, CLIP.browse, CLIP.clap, CLIP.cheer, CLIP.drinkStand]);

export const walking = (c: number) => c === CLIP.walk || c === CLIP.sidestep;
/** Whether this layer draws slot `i`. */
export function takes(b: CrowdBuffer, i: number) {
  const c = b.clip[i]!;
  return (STANDING.has(c) || walking(c)) && b.zone[i] === 0 && !(b.flags[i]! & (FLAG.umbrella | FLAG.sheltered)) && b.body[i] !== BODY.kit
    && !SKIP_STYLE.has(b.style[i]!) && b.act[i] === 0 && inBay(b.x[i]!, b.z[i]!);
}

export type Role = 'shoot' | 'selfie' | 'pose' | 'rail' | 'talk' | 'listen' | 'gaze' | 'phone' | 'walk';
const ROLE: Record<string, Role> = { photo: 'shoot', photo1: 'shoot', selfie: 'selfie', pose: 'pose', lean: 'rail', rail: 'rail', talk: 'talk', listen: 'listen', gaze: 'gaze', phone: 'phone', walk: 'walk', walkphone: 'walk' };

export interface Ground {
  /** Distance ahead to the water's edge, or -1. */
  edge(x: number, z: number, dx: number, dz: number): number;
  free(x: number, y: number, z: number): boolean;
}

export interface Place { role: Role; x: number; z: number; yaw: number }

/** Bodies by role, remembering who stands where so neighbours differ. */
export class Caster {
  private by = new Map<Role, number[]>();
  private walkOf = new Map<string, number>();
  private used = new Map<string, number[]>();
  constructor(readonly bodies: BodyInfo[]) {
    bodies.forEach((b, k) => {
      const r = ROLE[b.pose] ?? 'gaze';
      (this.by.get(r) ?? this.by.set(r, []).get(r)!).push(k);
      if (r === 'walk') this.walkOf.set(b.person, k);
    });
  }
  clear() { this.used.clear(); }
  walker(k: number) { return this.walkOf.get(this.bodies[k]!.person) ?? k; }
  pick(role: Role, uid: number, x: number, z: number, body: number, person?: string) {
    const L = this.by.get(role) ?? this.by.get('gaze')!;
    let best = L[0]!, score = -Infinity;
    const start = Math.floor(rnd(uid, 7) * L.length);
    for (let j = 0; j < L.length; j++) {
      const k = L[(start + j) % L.length]!, b = this.bodies[k]!;
      if (b.person === person) return k;
      let s = rnd(uid, 100 + k);
      if (b.senior !== (body === BODY.senior)) s -= 3;
      if (body === BODY.child) s -= Math.max(0, b.h - 1.6) * 8;
      const u = this.used.get(b.person);
      if (u) for (let q = 0; q < u.length; q += 2) { const d = Math.hypot(u[q]! - x, u[q + 1]! - z); if (d < 25) s -= 2.5 * (1 - d / 25) + 0.5; }
      if (s > score) { score = s; best = k; }
    }
    const p = this.bodies[best]!.person, u = this.used.get(p) ?? this.used.set(p, []).get(p)!;
    u.push(x, z); if (u.length > 24) u.splice(0, 2);
    return best;
  }
}

const choose = <T>(u: number, o: [T, number][]): T => {
  let t = 0; for (const [, w] of o) t += w;
  let r = u * t; for (const [v, w] of o) if ((r -= w) <= 0) return v;
  return o[o.length - 1]![0];
};

/**
 * What a party standing together does. `lively` 0 keeps the simulation's intent; 1 stages more photo-taking,
 * posing and conversation.
 */
export function stage(b: CrowdBuffer, m: number[], ground: Ground | null, lively: number, reach: number): Place[] {
  const n = m.length, i0 = m[0]!, key = b.uid[i0]!, u = (s: number) => rnd(key, s);
  let cx = 0, cz = 0, fx = 0, fz = 0;
  for (const i of m) { cx += b.x[i]! / n; cz += b.z[i]! / n; fx -= Math.sin(b.heading[i]!); fz -= Math.cos(b.heading[i]!); }
  const y = b.y[i0]!, cohere = Math.hypot(fx, fz) / n, face = cohere > 0.3 ? headingOf(fx, fz) : b.heading[i0]!;
  const dx = -Math.sin(face), dz = -Math.cos(face);
  const has = (c: number) => m.some((i) => b.clip[i] === c);
  const own = (i: number, role: Role, turn = 0.3): Place => ({ role, x: b.x[i]!, z: b.z[i]!, yaw: b.heading[i]! + (rnd(b.uid[i]!, 3) - 0.5) * 2 * turn });
  const toward = (i: number, role: Role, k = 1): Place => {
    const h = b.heading[i]!, to = headingOf(cx - b.x[i]!, cz - b.z[i]!);
    return { role, x: b.x[i]!, z: b.z[i]!, yaw: h + wrap(to - h) * k + (rnd(b.uid[i]!, 4) - 0.5) * 0.3 };
  };
  const chat = () => { const t = Math.floor(u(5) * n); return m.map((i, j) => toward(i, j === t || rnd(b.uid[i]!, 6) < 0.25 ? 'talk' : 'listen')); };

  if (has(CLIP.talk)) return n > 1 ? chat() : [own(i0, 'phone')];
  if (has(CLIP.phone) && n === 1) return [own(i0, 'phone')];
  if (has(CLIP.queue) || has(CLIP.wait) || has(CLIP.browse)) return m.map((i) => own(i, choose<Role>(rnd(b.uid[i]!, 8), [['phone', 1], ['gaze', 1], ['listen', 1]])));

  // At the water's edge.
  const edge = ground && cohere > 0.6 ? ground.edge(cx, cz, dx, dz) : -1;
  if (edge >= 0 && edge < 2.2 && lively > 0) {
    const shoot = u(9) < 0.3;
    return m.map((i, j) => {
      const e = ground!.edge(b.x[i]!, b.z[i]!, dx, dz), step = e >= 0 ? Math.max(-0.3, Math.min(1.2, e - reach)) : 0;
      const role: Role = shoot && j === 0 ? 'shoot' : rnd(b.uid[i]!, 10) < 0.75 ? 'rail' : 'gaze';
      const k = role === 'rail' ? step : 0;
      return { role, x: b.x[i]! + dx * k, z: b.z[i]! + dz * k, yaw: face + (role === 'rail' ? 0 : (rnd(b.uid[i]!, 3) - 0.5) * 0.5) };
    });
  }

  if (lively <= 0) return m.map((i) => {
    const c = b.clip[i]!;
    return own(i, c === CLIP.photo ? 'shoot' : c === CLIP.selfie ? 'selfie' : c === CLIP.phone ? 'phone' : choose<Role>(rnd(b.uid[i]!, 8), [['gaze', 3], ['listen', 1], ['phone', 0.6], ['shoot', 0.6]]), 0.15);
  });

  if (n === 1) return [own(i0, has(CLIP.photo) ? 'shoot' : has(CLIP.selfie) ? 'selfie' : choose<Role>(u(11), [['shoot', 2.5], ['gaze', 3.5], ['phone', 2.5], ['selfie', 0.5]]))];

  const act = has(CLIP.selfie) && u(22) < 0.8 ? 'selfie' : choose(u(12), [['photo', has(CLIP.photo) ? 5 : 2.5], ['selfie', 0.9], ['view', 3.5], ['chat', 3]]);
  if (act === 'chat') return chat();
  if (act === 'selfie') {
    const t = Math.floor(u(13) * n), back = face + Math.PI;
    return m.map((i, j) => {
      // Draw in close and face away from the view.
      const x = cx + (b.x[i]! - cx) * 0.75, z = cz + (b.z[i]! - cz) * 0.75;
      return { role: j === t ? 'selfie' : 'pose', x, z, yaw: back + wrap(headingOf(cx - x, cz - z) - back) * 0.25 };
    });
  }
  if (act === 'photo') {
    // One steps back to photograph the others, who turn round.
    const t = Math.floor(u(14) * n), it = m[t]!;
    let gx = 0, gz = 0;
    for (const i of m) if (i !== it) { gx += b.x[i]! / (n - 1); gz += b.z[i]! / (n - 1); }
    for (const d of [2.6, 2.0]) {
      const side = (u(15) - 0.5) * 1.2, px = gx - dx * d - dz * side, pz = gz - dz * d + dx * side;
      if (ground && !(ground.free(px, y, pz) && ground.free((px + gx) / 2, y, (pz + gz) / 2))) continue;
      if (!ground) break;
      return m.map((i) => i === it ? { role: 'shoot', x: px, z: pz, yaw: headingOf(gx - px, gz - pz) }
        : { role: rnd(b.uid[i]!, 16) < 0.7 ? 'pose' : 'listen', x: gx + (b.x[i]! - gx) * 0.8, z: gz + (b.z[i]! - gz) * 0.8, yaw: headingOf(px - b.x[i]!, pz - b.z[i]!) });
    }
  }
  const t = Math.floor(u(17) * n);
  return m.map((i, j) => j === t ? own(i, u(18) < (has(CLIP.photo) ? 1 : 0.65) ? 'shoot' : 'gaze', 0.2)
    : rnd(b.uid[i]!, 19) < 0.4 ? toward(i, rnd(b.uid[i]!, 20) < 0.5 ? 'talk' : 'listen', 0.6) : own(i, choose<Role>(rnd(b.uid[i]!, 21), [['gaze', 3], ['shoot', 0.5], ['phone', 1], ['listen', 1]]), 0.35));
}
