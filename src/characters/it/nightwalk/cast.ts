/** Chooses who each visitor is and what their party is doing. Node-safe. */
import { BODY, CLIP, FLAG, STYLES, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import { areaAt, dressFor, type Area, type Dress } from './areas';
import type { BodyInfo } from './data';

export function rnd(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// 'hawker' is the simulation's name for ordinary market-goers, so they are taken too. Children keep the stock figures.
const SKIP_STYLE = new Uint8Array(STYLES.length);
for (const s of ['staff', 'jogger', 'worship', 'spectator'] as const) SKIP_STYLE[STYLES.indexOf(s)] = 1;
const STANDING = new Uint8Array(64);
for (const c of [CLIP.stand, CLIP.queue, CLIP.wait, CLIP.phone, CLIP.photo, CLIP.selfie, CLIP.look, CLIP.lean, CLIP.talk, CLIP.watch, CLIP.browse, CLIP.clap, CLIP.cheer, CLIP.drinkStand]) STANDING[c] = 1;

export const walking = (c: number) => c === CLIP.walk || c === CLIP.sidestep;
/** The area whose people this layer draws slot `i` among, or null. Covered walkways and canopies count. */
export function takes(b: CrowdBuffer, i: number): Area | null {
  const c = b.clip[i]!;
  if (!(STANDING[c] || walking(c)) || b.zone[i] !== 0 || (b.flags[i]! & (FLAG.umbrella | FLAG.close)) || b.body[i]! >= BODY.child || SKIP_STYLE[b.style[i]!] || b.act[i] !== 0) return null;
  return areaAt(b.x[i]!, b.z[i]!);
}

export type Role = 'shoot' | 'selfie' | 'pose' | 'rail' | 'talk' | 'listen' | 'gaze' | 'phone' | 'walk' | 'drink' | 'toast' | 'sway' | 'call' | 'browse' | 'snack' | 'lookup' | 'filmup' | 'point';
const ROLE: Record<string, Role> = { photo: 'shoot', photo1: 'shoot', selfie: 'selfie', pose: 'pose', lean: 'rail', rail: 'rail', raildrink: 'rail', talk: 'talk', listen: 'listen', gaze: 'gaze', phone: 'phone',
  walk: 'walk', walkphone: 'walk', walkbag: 'walk', walksnack: 'walk', drink: 'drink', toast: 'toast', sway: 'sway', call: 'call', browse: 'browse', snack: 'snack', lookup: 'lookup', filmup: 'filmup', point: 'point' };
const INSTEAD: Partial<Record<Role, Role>> = { drink: 'listen', toast: 'talk', sway: 'talk', call: 'phone', browse: 'gaze', snack: 'listen', lookup: 'gaze', filmup: 'shoot', point: 'talk', shoot: 'filmup', gaze: 'lookup', selfie: 'phone', pose: 'listen', rail: 'gaze', talk: 'toast', listen: 'drink' };
export const roleOf = (pose: string): Role => ROLE[pose] ?? 'gaze';

export interface Ground {
  /** Distance ahead to a rail at the water's edge, or -1. */
  edge(x: number, z: number, dx: number, dz: number, y: number): number;
  free(x: number, y: number, z: number): boolean;
}

export interface Place { role: Role; x: number; z: number; yaw: number }

/** Bodies by dress and role, remembering who stands where so neighbours differ in face and in pose. */
export class Caster {
  private by = new Map<string, number[]>();
  private walkOf = new Map<string, number>();
  private own = new Map<string, number[]>();
  private used = new Map<string, number[]>();
  private act: string[];
  constructor(readonly bodies: BodyInfo[]) {
    this.act = bodies.map((b) => `#${b.pose}${b.kind ?? 0}`);
    const put = (m: Map<string, number[]>, key: string, k: number) => (m.get(key) ?? m.set(key, []).get(key)!).push(k);
    bodies.forEach((b, k) => {
      const r = roleOf(b.pose);
      put(this.by, `${b.dress ?? ''}:${r}`, k); put(this.by, `*:${r}`, k); put(this.own, b.person, k);
      if (r === 'walk') this.walkOf.set(b.person, k);
    });
  }
  clear() { this.used.clear(); }
  walker(k: number) { return this.walkOf.get(this.bodies[k]!.person) ?? k; }
  private crowd(id: string, x: number, z: number, R: number, w: number) {
    const u = this.used.get(id);
    let s = 0;
    if (u) for (let q = 0; q < u.length; q += 2) { const d = Math.hypot(u[q]! - x, u[q + 1]! - z); if (d < R) s += w * (1 - d / R) + w * 0.2; }
    return s;
  }
  private note(id: string, x: number, z: number) {
    const u = this.used.get(id) ?? this.used.set(id, []).get(id)!;
    u.push(x, z); if (u.length > 24) u.splice(0, 2);
  }
  private list(role: Role, dress: Dress | undefined, body: number) {
    const alt = INSTEAD[role];
    // The same clothes in a like pose come before other clothes in the pose asked for.
    const tries = dress ? [this.by.get(`${dress}:${role}`), alt && this.by.get(`${dress}:${alt}`)] : [];
    for (const L of tries) if (L && (body !== BODY.senior || L.some((k) => this.bodies[k]!.senior))) return L;
    if (dress && body === BODY.senior) for (const r of ['listen', 'talk', 'gaze', 'lookup', 'drink', 'browse'] as Role[]) {
      const L = role === 'walk' ? undefined : this.by.get(`${dress}:${r}`)?.filter((k) => this.bodies[k]!.senior);
      if (L?.length) return L;
    }
    return tries.find((L) => L) || this.by.get(`*:${role}`) || (alt && this.by.get(`*:${alt}`)) || this.by.get('*:listen') || this.by.get('*:gaze')!;
  }
  /** `near` prefers faces made for close viewing. */
  pick(role: Role, uid: number, x: number, z: number, body: number, person?: string, near = false, dress?: Dress) {
    if (person) {
      const mine = this.own.get(person)!;
      return mine.find((k) => roleOf(this.bodies[k]!.pose) === role) ?? mine.find((k) => roleOf(this.bodies[k]!.pose) === INSTEAD[role])
        ?? mine.find((k) => { const r = roleOf(this.bodies[k]!.pose); return r !== 'walk' && r !== 'rail'; }) ?? mine[0]!;
    }
    const L = this.list(role, dress, body);
    let best = L[0]!, score = -Infinity;
    const start = Math.floor(rnd(uid, 7) * L.length), n = Math.min(L.length, 24);
    for (let j = 0; j < n; j++) {
      const k = L[(start + j) % L.length]!, b = this.bodies[k]!;
      let s = rnd(uid, 100 + k);
      if (b.senior !== (body === BODY.senior)) s -= 3;
      if (near && b.close) s += 1.5;
      s -= this.crowd(b.person, x, z, 25, 2.5) + this.crowd(this.act[k]!, x, z, 12, 1.2);
      if (s > score) { score = s; best = k; }
    }
    this.note(this.bodies[best]!.person, x, z); this.note(this.act[best]!, x, z);
    return best;
  }
}

/** How someone is dressed: parties tend to dress alike. */
export function dressOf(a: Area, uid: number, lead: number, body: number, style: number): Dress {
  if (body === BODY.senior && (a.kind === 'drinks' || a.kind === 'nightlife')) return 'market';
  if (a.kind === 'market') {
    if (STYLES[style] === 'office') return 'office';
    if (STYLES[style] === 'tourist' && a.id === 'chinatown') return rnd(lead, 60) < 0.35 ? 'garden' : 'market';
    if (STYLES[style] === 'hawker') return 'market';
  }
  return dressFor(a, rnd(rnd(uid, 61) < 0.75 ? lead : uid, 62));
}

/** Spreads out how often each thing is done, so that neighbouring parties differ. */
export class Variety {
  private used: { what: string; x: number; z: number }[] = [];
  clear() { this.used = []; }
  /** Weight multiplier for doing `what` at (x, z). */
  weight(what: string, x: number, z: number) {
    let w = 1;
    for (const u of this.used) if (u.what === what) { const d = Math.hypot(u.x - x, u.z - z); if (d < 10) w *= 0.4 + 0.06 * d; }
    return Math.max(0.3, w);
  }
  note(what: string, x: number, z: number) { this.used.push({ what, x, z }); if (this.used.length > 200) this.used.splice(0, 50); }
}

const choose = <T>(u: number, o: [T, number][]): T => {
  let t = 0; for (const [, w] of o) t += w;
  let r = u * t; for (const [v, w] of o) if ((r -= w) <= 0) return v;
  return o[o.length - 1]![0];
};

type Odds<T> = [T, number][];

/** What a party standing together does, after the custom of the place. `lively` 0 keeps the simulation's intent. */
export function stage(b: CrowdBuffer, m: number[], ground: Ground | null, lively: number, reach: number, mix: Variety | null = null, area: Area | null = areaAt(b.x[m[0]!]!, b.z[m[0]!]!)): Place[] {
  const n = m.length, i0 = m[0]!, key = b.uid[i0]!, u = (s: number) => rnd(key, s), r = (i: number, s: number) => rnd(b.uid[i]!, s);
  const kind = area?.kind ?? 'grove', social = kind === 'drinks' || kind === 'nightlife';
  let cx = 0, cz = 0, fx = 0, fz = 0;
  for (const i of m) { cx += b.x[i]! / n; cz += b.z[i]! / n; fx -= Math.sin(b.heading[i]!); fz -= Math.cos(b.heading[i]!); }
  const y = b.y[i0]!, cohere = Math.hypot(fx, fz) / n;
  let face = cohere > 0.3 ? headingOf(fx, fz) : b.heading[i0]!;
  const vary = <T extends string>(q: number, o: Odds<T>): T => {
    if (!mix) return choose(q, o);
    const v = choose(q, o.map(([w, k]): [T, number] => [w, k * mix.weight(w, cx, cz)]));
    mix.note(v, cx, cz);
    return v;
  };
  const has = (c: number) => m.some((i) => b.clip[i] === c);
  const own = (i: number, role: Role, turn = 0.3): Place => ({ role, x: b.x[i]!, z: b.z[i]!, yaw: b.heading[i]! + (r(i, 3) - 0.5) * 2 * turn });
  const facing = (i: number, role: Role, yaw: number, turn = 0.3): Place => ({ role, x: b.x[i]!, z: b.z[i]!, yaw: yaw + (r(i, 3) - 0.5) * 2 * turn });
  const toward = (i: number, role: Role, k = 1): Place => {
    const h = b.heading[i]!, to = headingOf(cx - b.x[i]!, cz - b.z[i]!);
    return { role, x: b.x[i]!, z: b.z[i]!, yaw: h + wrap(to - h) * k + (r(i, 4) - 0.5) * 0.3 };
  };
  const chat = (drinks = false) => {
    const t = Math.floor(u(5) * n);
    return m.map((i, j) => {
      const speaks = j === t || r(i, 6) < 0.25, glass = drinks && r(i, 40) < 0.75;
      return toward(i, speaks ? (glass ? 'toast' : 'talk') : glass ? 'drink' : 'listen');
    });
  };

  if (lively <= 0) return m.map((i) => {
    const c = b.clip[i]!;
    if (c === CLIP.talk && n > 1) return toward(i, r(i, 6) < 0.5 ? 'talk' : 'listen');
    return own(i, c === CLIP.photo ? 'shoot' : c === CLIP.selfie ? 'selfie' : c === CLIP.phone ? 'phone' : c === CLIP.drinkStand ? 'drink' : c === CLIP.browse ? 'browse' : choose<Role>(r(i, 8), [['gaze', 2], ['listen', 2], ['phone', 1]]), 0.15);
  });

  if (has(CLIP.queue) || has(CLIP.wait)) return m.map((i) => own(i, choose<Role>(r(i, 8), kind === 'market' ? [['phone', 1], ['browse', 1.2], ['listen', 1], ['snack', 0.8]] : [['phone', 1.2], ['listen', 1], ['call', 0.4]])));

  // At the water's edge.
  const dx0 = -Math.sin(face), dz0 = -Math.cos(face);
  const edge = ground && cohere > 0.6 && !has(CLIP.talk) ? ground.edge(cx, cz, dx0, dz0, y) : -1;
  if (edge >= 0 && edge < 2.4) {
    return m.map((i, j) => {
      const e = ground!.edge(b.x[i]!, b.z[i]!, dx0, dz0, y), step = e - reach;
      const role: Role = e >= 0 && step > -0.4 && step < 1.5 && r(i, 10) < 0.75 ? 'rail' : social ? (j % 2 ? 'drink' : 'toast') : choose<Role>(r(i, 23), [['gaze', 2], ['shoot', 1], ['listen', 1]]);
      const k = role === 'rail' ? step : 0;
      return { role, x: b.x[i]! + dx0 * k, z: b.z[i]! + dz0 * k, yaw: face + (role === 'rail' ? 0 : (r(i, 3) - 0.5) * 0.8) };
    });
  }

  if (social) {
    if (n === 1) return [own(i0, vary<Role>(u(11), [['phone', 3], ['call', kind === 'drinks' ? 2 : 1.2], ['drink', has(CLIP.drinkStand) ? 5 : 1.5], ['listen', 1]]))];
    const act = has(CLIP.drinkStand) ? 'drinks' : vary(u(12), kind === 'drinks' ? [['drinks', 7], ['chat', 2]] : [['drinks', 6], ['chat', 2], ['sway', 1.2], ['selfie', 0.3]]);
    if (act === 'sway') return m.map((i) => toward(i, r(i, 41) < 0.65 ? 'sway' : 'drink', 0.8));
    if (act === 'selfie') return selfie();
    return chat(act === 'drinks');
  }

  if (kind === 'market') {
    const tourist = STYLES[b.style[i0]!] === 'tourist';
    if (has(CLIP.phone) && n === 1 && u(42) < 0.5) return [own(i0, 'phone')];
    if (n === 1) return [own(i0, vary<Role>(u(11), [['browse', has(CLIP.browse) ? 8 : 4], ['snack', 2], ['phone', 1.5], ['call', 0.7], ['shoot', tourist ? 1.2 : 0.2], ['gaze', 0.8]]))];
    const act = vary(u(12), [['browse', has(CLIP.browse) ? 8 : 4], ['chat', has(CLIP.talk) ? 4 : 2.5], ['snack', 2.5], ['photo', tourist ? 1.5 : 0.3]]);
    if (act === 'chat') return chat();
    if (act === 'snack') return m.map((i) => toward(i, r(i, 43) < 0.7 ? 'snack' : 'talk', 0.8));
    if (act === 'photo') { const P = portrait(); if (P) return P; }
    // Side by side at the same stall; one may turn to the other.
    return m.map((i, j) => j > 0 && r(i, 44) < 0.3 ? toward(i, r(i, 45) < 0.5 ? 'talk' : 'listen', 0.6) : facing(i, 'browse', face, 0.35));
  }

  // The grove: most eyes are on the supertrees.
  if (area?.sight && Math.hypot(area.sight[0] - cx, area.sight[1] - cz) < 160) face = headingOf(area.sight[0] - cx, area.sight[1] - cz) + (u(46) - 0.5) * 1.2;
  if (has(CLIP.phone) && n === 1 && u(42) < 0.6) return [own(i0, 'phone')];
  if (n === 1) return [facing(i0, vary<Role>(u(11), [['lookup', 4], ['filmup', has(CLIP.photo) ? 6 : 3], ['phone', 0.8], ['selfie', 0.3]]), face, 0.5)];
  const act = vary(u(12), [['view', 6], ['photo', has(CLIP.photo) ? 3 : 1.2], ['selfie', 0.3], ['chat', has(CLIP.talk) ? 1.5 : 0.8]]);
  if (act === 'chat') return chat();
  if (act === 'selfie') return selfie();
  if (act === 'photo') { const P = portrait(); if (P) return P; }
  {
    const t = Math.floor(u(17) * n), lead = choose<Role>(u(18), [['filmup', 3], ['point', 1.2], ['lookup', 2.5]]);
    return m.map((i, j) => j === t ? facing(i, lead, face, 0.2)
      : r(i, 19) < 0.15 ? toward(i, r(i, 20) < 0.5 ? 'talk' : 'listen', 0.6) : facing(i, choose<Role>(r(i, 21), [['lookup', 6], ['filmup', 1], ['listen', 0.4], ['phone', 0.3]]), face, 0.5));
  }

  function selfie(): Place[] {
    const t = Math.floor(u(13) * n), back = face + Math.PI;
    return m.map((i, j) => {
      const x = b.x[i]!, z = b.z[i]!;
      return { role: j === t ? 'selfie' : 'pose', x, z, yaw: back + wrap(headingOf(cx - x, cz - z) - back) * 0.25 };
    });
  }
  // One steps back to photograph the others, who turn round.
  function portrait(): Place[] | null {
    if (!ground) return null;
    const t = Math.floor(u(14) * n), it = m[t]!, dx = -Math.sin(face), dz = -Math.cos(face);
    let gx = 0, gz = 0;
    for (const i of m) if (i !== it) { gx += b.x[i]! / (n - 1); gz += b.z[i]! / (n - 1); }
    for (const d of [2.6, 2.0]) {
      const side = (u(15) - 0.5) * 1.2, px = gx - dx * d - dz * side, pz = gz - dz * d + dx * side;
      if (!(ground.free(px, y, pz) && ground.free((px + gx) / 2, y, (pz + gz) / 2))) continue;
      return m.map((i) => i === it ? { role: 'shoot', x: px, z: pz, yaw: headingOf(gx - px, gz - pz) }
        : { role: r(i, 16) < 0.7 ? 'pose' : 'listen', x: b.x[i]!, z: b.z[i]!, yaw: headingOf(px - b.x[i]!, pz - b.z[i]!) });
    }
    return null;
  }
}
