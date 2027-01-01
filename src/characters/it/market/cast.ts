/** Who fills each place at the market, what they do and what they carry. Node-safe. */
import { makeLook, type Look } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import { BODY, styleIndex } from '../../../world/crowds/shared/contract';
import type { ActName } from '../pedfit/acts';
import { candidates, cast, castable, shy, type Casting } from '../pedfit/cast';
import type { Person } from '../pedfit/format';
import { choose, pick, rnd } from '../pedfit/scenes';
import { ACTS, CLOSE, type Left, type Load, type Right } from './acts';
import type { Group, Role, Spot } from './data';
import type { Bag } from './props';

const PAPER = [0xa8845a, 0xb8b2a6, 0x8c3a34, 0x3e5a78, 0x34363a, 0x4e6a50, 0xb08a40, 0x9a6a78, 0xc4bca8];
const PLASTIC = [0xc4c2bc, 0xc4c2bc, 0xa85a50, 0xc4b0ac, 0x5a7090, 0xb8a878, 0x6a8a72, 0x3a3c40, 0xc4c2bc];
const CLOTH = [0xb8ae98, 0x3a3c40, 0x4d5d6e, 0x7a6248, 0x6a7048, 0x8a4a40];
const GOODS = [0x9a3a30, 0xc0903a, 0x3a5a80, 0x4a7048, 0xb8643a, 0x4a8080, 0xb87a84];

/** What someone holds. `meshR` and `meshL` name the meshes drawn. */
export interface Held { right?: Right; left?: Left; meshR?: string; meshL?: string; tintR: number; tintL: number; loads: Load[] }

export interface Part {
  key: number; look: Look; c: Casting;
  /** Drawn from the apron-wearing hawkers. */
  hawker: boolean;
  act: string; flip: boolean; bag: boolean; held: Held;
  seat?: ActName;
}

const staff = (r: Role) => r === 'vendor' || r === 'sell' || r === 'tidy' || r === 'cook' || r === 'serve';

function bagFor(key: number, k: number, food: boolean): [Bag, number] {
  const u = (i: number) => rnd(key, k + i);
  const b = choose<Bag>(u(0), food ? [['carrier', 6], ['pair', 2], ['small', 1]] : [['shopper', 3], ['small', 2], ['carrier', 3], ['cloth', 2.5], ['pair', 1.5]]);
  return [b, pick(u(1), b === 'shopper' || b === 'small' ? PAPER : b === 'cloth' ? CLOTH : PLASTIC)];
}
const none = (key: number): Held => ({ tintR: pick(rnd(key, 60), GOODS), tintL: pick(rnd(key, 61), PAPER), loads: [] });
function leftBag(h: Held, key: number, food: boolean) { const [b, t] = bagFor(key, 62, food); h.left = 'bag'; h.meshL = 'mk:' + b; h.tintL = t; }
function rightBag(h: Held, key: number, food: boolean, as: Right = 'bag') { const [b, t] = bagFor(key, 64, food); h.right = as; h.meshR = `mk:${b}R`; h.tintR = t; }

/** The act for one place. `side` is +1 with a companion on the right. */
export function actFor(role: Role, key: number, o: { food: boolean; senior: boolean; side: number; lead: boolean; served: boolean }): string {
  const u = rnd(key, 10);
  switch (role) {
    case 'browse': return o.senior ? pick(u, ['scanBack', 'scan', 'smallBack2', 'stoop']) : pick(u, ['scan', 'scanBack', 'scanFold', 'scanHip', 'scanChin', 'snap', 'inspect', 'peer', 'stoop']);
    case 'touch': return pick(u, ['touch', 'touch', 'stoop', 'inspect', 'inspect2', 'peer']);
    case 'show': return 'show';
    case 'confer': return o.side < 0 ? pick(u, ['conferL', 'conferL2']) : pick(u, ['confer', 'confer2']);
    case 'vendor': return pick(u, ['mind', 'mind2', 'mind3', 'invite', 'mind']);
    case 'sell': return o.served ? pick(u, ['sell', 'sell', 'offer', 'take', 'handOver']) : pick(u, ['mind', 'invite', 'mind2']);
    case 'tidy': return 'tidy';
    case 'cook': return pick(u, ['grill', 'grill', 'turn']);
    case 'serve': return pick(u, ['take', 'handOver', 'sell', 'take']);
    case 'order': return o.food ? pick(u, ['order', 'choose', 'pay', 'peer']) : pick(u, ['ask', 'pay', 'inspect', 'confer2']);
    case 'queue': return o.senior ? pick(u, ['smallBack', 'smallBack2', 'foldLean2']) : o.food ? pick(u, ['slouch', 'slouch2', 'slouch', 'ponder', 'akimbo', 'hugArm', 'foldLean', 'foldLean2', 'onCall', 'claspWait', 'hugWait', 'laden'])
      : pick(u, ['slouch', 'slouch2', 'ponder', 'akimbo', 'pockets', 'board', 'crane', 'crane2', 'hugArm', 'foldLean', 'foldLean2', 'clasp', 'onCall']);
    case 'pair': return o.side < 0 ? (o.lead ? 'chatL' : pick(u, ['chatL2', 'conferL2'])) : o.lead ? 'chatR2' : pick(u, ['chatR', 'confer2']);
    case 'wait': return o.senior ? pick(u, ['smallBack', 'laden', 'seek']) : pick(u, ['laden', 'laden', 'laden2', 'slouch2', 'onCall', 'sip', 'seek', 'claspWait', 'hugWait', 'pockets']);
    case 'chat': return o.lead ? pick(u, ['talk', 'talk2']) : pick(u, ['hear', 'hear2', 'sip', 'laden', 'claspWait', 'hugWait']);
    case 'carry': return pick(u, ['plate', 'plate2', 'nibble', 'laden', 'nibble']);
    case 'sit': return '';
  }
}

export class Caster {
  private used: Float32Array;
  private held: number[];
  private placed: { i: number; x: number; z: number }[] = [];
  private cooks = 0;
  constructor(private people: readonly Person[], private hawkers: readonly Person[]) {
    this.used = new Float32Array(people.length); this.held = people.map(shy);
  }
  reset() { this.placed = []; }
  /** Bodies the pedestrians nearby wear. */
  worn: ((f: (i: number, x: number, z: number) => void) => void) | null = null;
  /** Where the onlooker is. */
  ex = 0; ez = 0;

  private look(key: number, food: boolean, role: Role | 'walk'): { look: Look; senior: boolean } {
    const u = (k: number) => rnd(key, 20 + k), work = role !== 'walk' && staff(role);
    const senior = u(1) < (work ? 0.4 : food ? 0.08 : 0.18);
    const style = food ? (u(2) < 0.55 ? 'office' : u(2) < 0.8 ? 'hawker' : 'tourist') : work ? 'hawker' : u(2) < 0.4 ? 'tourist' : u(2) < 0.7 ? 'shopper' : u(2) < 0.88 ? 'hawker' : 'visitor';
    const look = makeLook(key >>> 0, styleIndex(style), senior ? BODY.senior : BODY.adult);
    look.carry = false; look.mask &= ~(1 << P.bag);
    if (work) { look.calm = false; if (!senior && look.outfit !== 'kurung' && look.outfit !== 'modest') look.outfit = 'tee'; }
    return { look, senior };
  }

  private body(look: Look, x: number, z: number, work: boolean, seated: boolean): Casting | null {
    this.used.set(this.held);
    // A double shows most when both are close to the eye.
    const front = (x - this.ex) ** 2 + (z - this.ez) ** 2 < 400;
    const note = (i: number, a: number, c: number) => {
      const d2 = (a - x) ** 2 + (c - z) ** 2;
      if (front && (a - this.ex) ** 2 + (c - this.ez) ** 2 < 400) this.used[i]! += 8;
      else if (d2 < 900) this.used[i]! += d2 < 144 ? 6 : 2;
    };
    for (const p of this.placed) note(p.i, p.x, p.z);
    this.worn?.(note);
    const c = candidates(this.people, look, (i) => {
      const p = this.people[i]!;
      let s = this.used[i]!;
      if (work) s += (p.group === 'visit' ? 6 : 0) + (p.extras.includes('pack') ? 4 : 0) + (p.hem > 0 ? 4 : 0) + (p.kind === 'office' || p.kind === 'kit' ? 3 : 0) + (p.legs < 0.8 ? 1 : 0);
      else s += (p.kind === 'kit' ? 2 : 0) + (p.extras.includes('pack') ? 0.8 : 0);
      return s;
    }, seated);
    if (!c.length) return null;
    const i = c[0]!, p = this.people[i]!;
    this.placed.push({ i, x, z });
    if (this.placed.length > 200) this.placed.splice(0, 50);
    return cast(this.people, i, look, !work && castable(p) && this.used[i]! - this.held[i]! > 0.01);
  }

  private hawker(g: Group, n: number): Casting | null {
    if (!this.hawkers.length) return null;
    // Satay is mostly grilled by Malay cooks; the cleaner's uniform stays indoors.
    const pool = this.hawkers.map((p, i) => [p, i] as const).filter(([p]) => (p.kind as string) === 'hawker');
    const list = n === 0 ? pool.filter(([p]) => p.group === 'my' || p.group === 'in') : pool.filter(([p]) => p.group === 'cn');
    const from = list.length ? list : pool;
    if (!from.length) return null;
    const i = from[(Math.floor(rnd(g.key, 30) * from.length) + this.cooks++) % from.length]![1];
    return { i, dye: [0, 0, 0, 0], gain: 1, worn: null as unknown as Look };
  }

  /** Casts one member of a group. */
  member(g: Group, n: number, bags: number): Part | null {
    const s = g.spots[n]!, key = (g.key + n * 7919) | 0, food = g.area.m.food, work = staff(s.role);
    const { look, senior } = this.look(key, food, s.role);
    const hk = s.role === 'cook' || s.role === 'serve' ? this.hawker(g, n) : null;
    const c = hk ?? this.body(look, s.x, s.z, work, s.role === 'sit');
    if (!c) return null;
    if (hk) { const p = this.hawkers[hk.i]!; look.scale = p.h / 1.7; hk.worn = look; }
    const held = none(key);
    if (s.role === 'sit') {
      const seat = choose<ActName>(rnd(key, 11), [['restEat', 5], ['restDrink', 2], ['restPhone', 1], ['rest', 1]]);
      if (seat === 'restEat') { held.meshR = 'spoon'; held.meshL = 'box'; }
      if (seat === 'restDrink') held.meshR = 'iced';
      if (seat === 'restPhone') held.meshR = 'handset';
      return { key, look, c, hawker: false, act: seat, flip: rnd(key, 12) < 0.5, bag: false, held, seat };
    }
    const others = g.spots.filter((o) => o !== s);
    let nb: Spot | undefined = others[0], lead = n === 0;
    if (s.role === 'pair') {
      // Pairs stand one after the other in the list.
      let k = n; while (k > 0 && g.spots[k - 1]!.role === 'pair') k--;
      lead = (n - k) % 2 === 0;
      nb = g.spots[lead ? n + 1 : n - 1];
      if (nb?.role !== 'pair') nb = undefined;
    }
    const side = nb ? ((nb.x - s.x) * Math.cos(s.yaw) - (nb.z - s.z) * Math.sin(s.yaw) > 0 ? 1 : -1) : 0;
    let act = actFor(s.role === 'pair' && !nb ? 'queue' : s.role, key, { food, senior, side, lead, served: others.length > 0 });
    if (s.tight) act = CLOSE[act] ?? act;
    const def = ACTS[act]!;
    const bag = !!def.free && !work && rnd(key, 13) < bags * (food ? 0.5 : 1);
    let flip = rnd(key, 12) < 0.5;
    // `show` turns to the left as authored.
    if (act === 'show') flip = side > 0;
    if (def.left === 'bag' || bag) leftBag(held, key, food);
    else if (def.left) { held.left = def.left; held.meshL = 'mk:' + def.left; }
    switch (def.right) {
      case undefined: break;
      case 'phone': held.right = 'phone'; held.meshR = 'handset'; break;
      case 'iced': held.right = 'iced'; held.meshR = 'iced'; break;
      case 'trinket': held.right = 'trinket'; held.meshR = 'mk:trinket' + Math.floor(rnd(key, 14) * 3); break;
      case 'bag': rightBag(held, key, food); break;
      case 'offer': held.right = 'offer'; held.meshR = 'mk:carrierR'; held.tintR = pick(rnd(key, 15), PLASTIC); break;
      default: held.right = def.right; held.meshR = 'mk:' + def.right;
    }
    return { key, look, c, hawker: !!hk, act, flip, bag, held };
  }

  walker(key: number, x: number, z: number, food: boolean, bags: number): Part | null {
    const { look } = this.look(key, food, 'walk');
    const c = this.body(look, x, z, false, false);
    if (!c) return null;
    const held = none(key), u = rnd(key, 16);
    if (u < bags * 1.3) {
      const how = choose(rnd(key, 17), food ? [['L', 5], ['R', 3], ['both', 2.5], ['LL', 1]] as const : [['L', 5], ['R', 3.5], ['LL', 1.5], ['cup', 1.2]] as const);
      if (how === 'both') { held.left = 'plate'; held.meshL = 'mk:plate'; held.loads.push('both'); }
      else {
        if (how !== 'R') { leftBag(held, key, food); held.loads.push(held.meshL === 'mk:pair' || held.meshL === 'mk:shopper' ? 'heavyL' : 'bagL'); }
        if (how === 'R' || how === 'LL') { rightBag(held, key, food); held.loads.push('bagR'); }
        if (how === 'cup') { held.right = 'iced'; held.meshR = 'iced'; held.loads.push('cupR'); }
      }
    }
    return { key, look, c, hawker: false, act: 'walk', flip: false, bag: false, held };
  }
}
