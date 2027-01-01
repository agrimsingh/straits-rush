/** Gives the fitted pedestrians their commuters' parts: dress, posture and what they carry. Node-safe. */
import type { Look } from '../../../world/crowds/people/looks';
import { add, B, B_BAG, B_PHONE, B_UMBRELLA, BIND, cross, mix3, mul, norm, qbasis, qmul, qrot, qy, qz, sub, type Q4, type V3 } from '../../../world/crowds/people/rig';
import { hold, sample, type Baked } from '../pedfit/acts';
import { kindOf } from '../pedfit/cast';
import type { Geometry, Person } from '../pedfit/format';
import { pick, rnd } from '../pedfit/scenes';
import { bakeCommute, commuteAct, seatOf, type Commute, type CommuteName } from './acts';
import { actFor } from './cast';
import type { Parts, Placed } from './parts';
import { BACK, FRONT, HANDLE, trunkOf, type Trunk } from './props';

const CASES = [0x2a2b2e, 0x2f3440, 0x5a4030, 0x3a3c40, 0x6a5440];
const HANDBAGS = [0x2a2a2c, 0x8a6a4c, 0x6e3a34, 0xb8a58a, 0x4a3a30, 0x3c4a5c];
const PACKS = [0x2a2c30, 0x34383e, 0x2f3a4c, 0x4d5054, 0x5c5446, 0x3e4a42];
const SUITS = [0x2c2e33, 0x8e9298, 0x34466a, 0x7a3a3c, 0x5a6a5c, 0xb0a48c];
const KRAFT = [0xa8845a, 0xb08c60, 0xc4c0b8, 0x3a3c40, 0x8c3a34];

export interface Drawn { name: string; far?: string; /** Straps cut to this body. */ straps?: string }
export interface Commuter {
  gen: number; body: number; act: CommuteName; def: Commute; baked: Baked; key: number;
  /** Props in the right hand, in the left hand and worn, with their tints. */
  right: string; left: string; worn: Drawn | null; tintL: number; tintR: number;
  /** Lifts the body onto a seat between two baked heights. */
  lift: number; clock: number; seated: boolean; x: number; z: number; seen: number;
}

const at = (P: Float32Array, b: number, v: V3): V3 => { const o = b * 8; return add(qrot([P[o]!, P[o + 1]!, P[o + 2]!, P[o + 3]!], v), [P[o + 4]!, P[o + 5]!, P[o + 6]!]); };
const put = (P: Float32Array, b: number, q: Q4, p: V3) => { P.set(q, b * 8); P.set(p, b * 8 + 4); };
const grip = (P: Float32Array, side: number, x = 0.03, y = 0.08): V3 => { const b = side ? B.handR : B.handL, w = BIND[b]!; return at(P, b, [w[0] + (side ? -x : x), w[1] - y, w[2]]); };
const ID: Q4 = [0, 0, 0, 1];

/** How much of the commuters' office dress applies at this hour. */
const rush = (h: number) => ((h > 6.5 && h < 10.5) || (h > 16.5 && h < 20) ? 1 : 0.45);

/** How far a body's clothes are from what people wear to work. */
function leisure(p: Person) {
  if (p.kind === 'senior' || p.kind === 'staff') return 0;
  if (p.kind === 'office') return -0.6;
  return (p.kind === 'kit' ? 1.5 : 0) + (p.legs < 0.6 && p.hem <= 0 ? 1.4 : 0) + (p.group === 'visit' ? 0.8 : 0) + (p.sleeve < 0.15 ? 0.6 : 0);
}

export class Commuters {
  private by = new Map<number, Commuter>();
  readonly trunks: (Trunk | null)[];
  private off: number[];
  private frame = 0;
  parts: Parts | undefined;

  constructor(private people: readonly Person[], g: Geometry) {
    this.trunks = people.map((p) => trunkOf(p, g));
    this.off = people.map(leisure);
  }
  begin(p: Parts | undefined) {
    this.parts = p; this.frame++;
    if ((this.frame & 255) === 0) for (const [k, c] of this.by) if (this.frame - c.seen > 600) this.by.delete(k);
  }
  clear() { this.by.clear(); }
  has(uid: number) { return !!this.parts?.by.has(uid); }
  walks(uid: number) { return !!this.parts?.walkers.has(uid); }
  get(uid: number) { return this.parts?.by.get(uid); }

  /** The look a body is chosen for: more office clothes, fewer holiday outfits. */
  look(uid: number, L: Look, hour: number): { look: Look; cost?: (i: number) => number } {
    const k = (this.parts?.dress ?? 0) * rush(hour), m = this.parts?.by.get(uid);
    if (k <= 0 || !(m || this.parts!.walkers.has(uid))) return { look: L };
    const kind = kindOf(L);
    if (kind === 'senior' || kind === 'kit' || L.calm) return { look: L };
    const bias = k * (m?.venue === 'stop' ? 0.7 : 1) * (m?.close ? 1.5 : 1), cost = (i: number) => this.off[i]! * bias;
    if (kind === 'staff') return { look: { ...L, outfit: 'worker', phase: 0.6 + L.phase * 0.39 }, cost };
    if (kind === 'office' || rnd(uid, 700) >= 0.5 * bias) return { look: L, cost };
    return { look: { ...L, outfit: 'office', group: L.group === 'visit' && rnd(uid, 701) < 0.6 ? 'cn' : L.group }, cost };
  }

  of(m: Placed, body: number, L: Look, scale: number): Commuter {
    let c = this.by.get(m.uid);
    if (c && c.gen === m.gen && c.body === body) { c.seen = this.frame; return c; }
    const p = this.people[body]!, near: string[] = [];
    for (const [k, o] of this.by) if (k !== m.uid && this.frame - o.seen < 120 && Math.abs(o.x - m.x) < 4 && Math.abs(o.z - m.z) < 4) near.push(o.act);
    const { act, flip } = actFor(m.role, m.uid, { female: p.sex === 'f', office: p.kind === 'office', senior: p.kind === 'senior' || kindOf(L) === 'senior', packed: p.extras.includes('pack'), fits: !!this.trunks[body], skirt: p.hem > 0 }, m, near);
    c = this.make(act, flip, m.uid, body, m.seat / scale, m.clock);
    c.gen = m.gen; c.x = m.x; c.z = m.z;
    this.by.set(m.uid, c);
    return c;
  }

  make(act: CommuteName, flip: boolean, key: number, body: number, h: number, clock = 0): Commuter {
    const def = commuteAct(act), u = (k: number) => rnd(key, 720 + k), w = def.worn;
    const right = def.hold === 'book' ? 'c-book' : def.hold ? 'c-phone' : def.right ?? '';
    const left = def.carry === 'case' ? 'c-case' : def.carry === 'handbag' ? 'c-handbag' : def.carry ?? def.left ?? '';
    const worn: Drawn | null = !w ? null : w === 'lap' ? { name: 'lapBag' } : w === 'floor' ? { name: 'c-floor' } : { name: 'c-' + w, far: `c-${w}Far`, straps: w === 'suit' ? undefined : `c-${w}${body}` };
    return { gen: 0, body, act, def, baked: bakeCommute(act, flip, h), key, right, left, worn,
      tintL: pick(u(1), def.carry === 'case' ? CASES : def.carry === 'handbag' || w === 'lap' ? HANDBAGS : def.carry === 'kraft' ? KRAFT : PACKS),
      tintR: pick(u(2), w === 'suit' ? SUITS : PACKS), lift: def.seat ? h - seatOf(h) : 0, clock, seated: !!def.seat, x: 0, z: 0, seen: this.frame };
  }

  /** Writes the pose at `time` and places what is carried. */
  pose(c: Commuter, time: number, P: Float32Array, tuck: number[]) {
    const d = c.def, clock = d.sync ? time + c.clock : time * (0.9 + 0.2 * rnd(c.key, 77)) + rnd(c.key, 78) * 20;
    sample(c.baked, clock, P, tuck);
    const sh = this.people[c.body]!.shoulder;
    for (let j = 0; j < 3; j++) { P[(5 + j) * 8 + 4] -= sh; P[(8 + j) * 8 + 4] += sh; }
    if (d.right || d.left) hold(P, d.right, d.left);
    if (d.hold) {
      const r = grip(P, 1), l = grip(P, 0), both = d.hold !== 'phone' || Math.hypot(r[0] - l[0], r[1] - l[1], r[2] - l[2]) < 0.16;
      const mid = both ? mix3(l, r, 0.5) : r, z = norm(sub(at(P, B.head, [0, 1.6, 0]), mid)), x = norm([z[2], 0, -z[0]]), y = cross(z, x);
      let q = qbasis(x, y, z);
      if (d.hold === 'wide') q = qmul(q, qz(Math.PI / 2));
      put(P, B_PHONE, q, sub(add(mid, mul(z, both ? 0.015 : 0.02)), qrot(q, [0, d.hold === 'wide' ? 0.04 : d.hold === 'book' ? 0.05 : 0.03, 0])));
    }
    if (d.carry) put(P, B_BAG, d.carry === 'handbag' ? qy(0.1) : qz(-0.06), grip(P, 0, 0.026, 0.097));
    if (d.worn === 'pack' || d.worn === 'hug') {
      const o = B.chest * 8, q: Q4 = [P[o]!, P[o + 1]!, P[o + 2]!, P[o + 3]!], T = this.trunks[c.body];
      const dz = !T ? 0 : d.worn === 'pack' ? T.back - BACK : T.front - FRONT;
      put(P, B_UMBRELLA, q, add([P[o + 4]!, P[o + 5]!, P[o + 6]!], qrot(q, [0, 0, dz])));
    } else if (d.worn === 'suit') put(P, B_UMBRELLA, ID, [HANDLE[0] - 0.07, 0, HANDLE[2]]);
    else if (d.worn === 'floor') put(P, B_UMBRELLA, qy(0.3), [0, 0, -0.36]);
  }
}
