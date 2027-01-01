/** What people do in a hawker hall, and in the other venues after dark. Node-safe. */
import { CLIP } from '../../../world/crowds/shared/contract';
import type { ActName, CarryName } from '../indoor/acts';
import { tintFor, type Kit, type Role, type Scene, type Who } from '../indoor/behave';
import type { Venue } from '../indoor/ids';
import type { Thing } from '../indoor/props';
import { choose, headingOf, rnd, wrap } from '../pedfit/scenes';
import { counterAt } from './halls';
import type { Hall } from './ids';

type Odds = readonly (readonly [ActName, number])[];
const role = (b: Who, act: ActName, yaw = b.yaw, flip = rnd(b.key, 3) < 0.5): Role => ({ x: b.x, z: b.z, yaw, act, flip });

const COOK: Record<string, Odds> = {
  chicken: [['chop', 5], ['pack', 1.5], ['handOver', 1.5], ['takeOrder', 1.2]],
  rice: [['ladle', 3], ['prep', 2], ['handOver', 2], ['takeOrder', 1.5], ['chop', 1], ['pack', 1]],
  noodle: [['stir', 5], ['ladle', 1.5], ['prep', 1], ['handOver', 1.2], ['takeOrder', 0.8]],
  soup: [['ladle', 5], ['prep', 1.5], ['handOver', 1.5], ['pack', 1], ['takeOrder', 1]],
  porridge: [['ladle', 5], ['prep', 1.5], ['handOver', 1.5], ['takeOrder', 1]],
  spice: [['ladle', 3], ['stir', 2.5], ['prep', 1.5], ['handOver', 1.5], ['takeOrder', 1]],
  drink: [['prep', 3], ['till', 2], ['takeOrder', 2], ['wipe', 1.2], ['leanOut', 1.2], ['pack', 1]],
  dessert: [['prep', 3], ['ladle', 2], ['takeOrder', 1.5], ['pack', 1], ['wipe', 0.8]],
  snack: [['pack', 3], ['stir', 2], ['prep', 2], ['takeOrder', 1.5], ['beckon', 0.8]],
};
const ORDER: Odds = [['order', 3], ['pay', 2], ['collect', 1.5], ['chat2', 1.2], ['listen', 1], ['menu', 1]];
const QUEUE: Odds = [['queue', 2], ['queue2', 1.5], ['queue3', 1.8], ['queue4', 2.2], ['menu', 2], ['menu2', 1.5], ['queueBack', 1], ['queueBag', 1.2], ['queueDrink', 0.8], ['gazeFold', 0.7]];
const LONE: Odds = [['seek', 2.5], ['seek2', 2], ['bowlWait', 1.2], ['queue4', 1.5], ['queueBag', 1], ['sipWait', 0.8], ['call', 0.7], ['snack', 0.6], ['queue3', 0.6]];
const LEAD: Odds = [['chat', 2], ['chat2', 1.5], ['takeawayChat', 1.5], ['coffeeChat', 1]];
const HEAR: Odds = [['listen', 2], ['listen2', 1.5], ['trayChat', 1.5], ['laugh', 0.7], ['coffee', 0.8], ['bowlWait', 0.6]];

export const cook = (key: number, kind: string): ActName => choose(rnd(key, 11), [...(COOK[kind] ?? COOK.rice!), ['wipe', 0.4], ['leanOut', 0.4]]);

/** What someone does in a hawker hall. `job` fixes their part when the layout knows it. */
export function hallScene(h: Hall, m: Who[], job?: string): Scene {
  const b0 = m[0]!, clock = rnd(b0.key, 201) * 4.5, n = m.length;
  const done = (kind: string, roles: Role[]): Scene => ({ kind, roles, clock });
  const go = (b: Who, o: Odds) => choose(rnd(b.key, 11), o);
  if (job === 'clear') return done('clear', m.map((b) => role(b, 'clearUp')));
  if (b0.staff || job === 'help') {
    const c = counterAt(h, b0.x, b0.z, false);
    return done('cook', m.map((b) => role(b, cook(b.key, c?.c.kind ?? 'rice'))));
  }
  if (job === 'market') return done('market', m.map((b) => role(b, b.clip === CLIP.phone ? 'queueDrink' : go(b, [['counter', 3], ['inspect', 1.5], ['queueBag', 2], ['menu2', 1], ['admire2', 1]]))));
  const at = job ? null : counterAt(h, b0.x, b0.z);
  const face = at ? headingOf(-at.c.fx, -at.c.fz) : b0.yaw, off = Math.abs(wrap(face - b0.yaw));
  const waiting = job === 'queue' || job === 'order' || (!job && !!at && (b0.clip === CLIP.queue || b0.clip === CLIP.browse || (off < 1.2 && !(n > 1 && b0.clip === CLIP.talk && at.out > 1.8))));
  if (waiting) {
    const first = job === 'order' || (!job && !!at && off < 0.7 && at.out < 1.4 && Math.abs(at.along) < at.c.w / 2 + 0.2);
    // Whoever waits turns a little toward the counter.
    const turn = (b: Who) => (job || Math.abs(wrap(face - b.yaw)) < 0.5 ? b.yaw : b.yaw + wrap(face - b.yaw) * 0.45);
    if (n > 1 && rnd(b0.key, 12) < 0.6) return done('queue', m.map((b, i) => {
      if (i) return role(b, go(b, [['menu', 2], ['menu2', 2], ['attend', 1.5], ['queue4', 0.8]]), turn(b));
      const o = m[1]!, right = (o.x - b.x) * Math.cos(face) - (o.z - b.z) * Math.sin(face) > 0;
      return role(b, first ? go(b, ORDER) : 'menuPoint', first ? turn(b) : face, right);
    }));
    return done('queue', m.map((b, i) => role(b, b.clip === CLIP.phone && !job ? 'queue4' : go(b, first && i === 0 ? ORDER : b.senior ? [...QUEUE, ['queueBack', 3]] : QUEUE), turn(b))));
  }
  if (n > 1) {
    let cx = 0, cz = 0;
    for (const b of m) { cx += b.x / n; cz += b.z / n; }
    const lead = Math.floor(rnd(b0.key, 207) * n);
    return done('chat', m.map((b, i) => role(b, go(b, i === lead ? LEAD : HEAR), headingOf(cx - b.x, cz - b.z))));
  }
  if (job === 'seek') return done('seek', [role(b0, go(b0, [['seek', 3], ['seek2', 3], ['bowlWait', 1.5], ['queue4', 0.7]]))]);
  if (job === 'wait') return done('seek', [role(b0, go(b0, [['seek', 2.5], ['seek2', 2], ['bowlWait', 1.2], ['queue4', 1.5], ['sipWait', 1.2], ['queueBag', 1.2]]))]);
  if (job === 'lead') return done('chat', [role(b0, go(b0, LEAD))]);
  if (job === 'hear') return done('chat', [role(b0, go(b0, HEAR))]);
  const c = b0.clip;
  return done('lone', [role(b0, c === CLIP.phone ? go(b0, [['queue4', 2], ['call', 1], ['queueDrink', 1]]) : c === CLIP.drinkStand ? go(b0, [['coffee', 1], ['sipWait', 1]]) : c === CLIP.talk ? go(b0, LEAD) : go(b0, LONE))]);
}

/** What someone carries through a hawker hall. `trays` is the share carrying one. */
export function hallKit(b: Who, trays: number, cleaner = false): Kit {
  const u = (k: number) => rnd(b.key, 300 + k), kit: Kit = { tintR: 0, tintL: 0, nod: 0 };
  const both = (l: CarryName, r: CarryName, t?: Thing) => { kit.armL = l; kit.armR = r; kit.right = t; };
  if (cleaner) both('trayL', 'trayR', 'crockery');
  else if (b.staff) { if (u(1) < 0.5) { kit.right = 'plate'; kit.armR = 'dish'; } }
  else if (u(1) < trays) both('trayL', 'trayR', u(2) < 0.5 ? 'tray' : 'tray2');
  else {
    const l = choose<Thing | ''>(u(3), [['dabao', 3], ['drink', 1.5], ['tote', b.female ? 1 : 0.2], ['', 5]]);
    if (l) { kit.left = l; kit.armL = 'bagL'; }
    const r = choose<Thing | 'call' | ''>(u(4), [['bowl', 1.2], ['plate', 1], ['iced', 1.2], ['phone', 0.8], ['call', 0.4], ['', 6]]);
    if (r === 'call') { kit.right = 'phone'; kit.armR = 'call'; }
    else if (r === 'bowl' || r === 'plate') { kit.right = r; kit.armR = 'dish'; }
    else if (r) { kit.right = r; kit.armR = r === 'phone' ? 'phone' : 'cup'; if (r === 'phone') kit.nod = 0.4; }
    if (!l && !r && b.senior && !b.female && u(5) < 0.5) both('backL', 'backR');
  }
  kit.tintR = tintFor(kit.right, b.key); kit.tintL = tintFor(kit.left, b.key, 1);
  return kit;
}

export function hallPause(b: Who, kit: Kit): ActName {
  if (kit.right === 'tray') return 'seek';
  if (kit.right === 'tray2') return 'seek2';
  if (kit.right === 'crockery') return 'clearUp';
  if (kit.right === 'bowl' || kit.right === 'plate') return 'bowlWait';
  if (kit.left === 'drink') return 'queueDrink';
  if (kit.left) return kit.right === 'iced' ? 'sipWait' : 'queueBag';
  return choose<ActName>(rnd(b.key, 22), [['queue4', 2], ['menu', 1.5], ['queue3', 1], ['queueBack', 1]]);
}

/** Where someone walking with food looks: [yaw, pitch], glancing over the tables for a seat and now and then down at the meal. */
export function lookAbout(key: number, time: number, o: [number, number]) {
  const span = 2.6 + rnd(key, 81) * 1.8, t = time / span + rnd(key, 82) * 50, i = Math.floor(t), f = Math.min(1, ((t - i) * span) / 0.9), e = f * f * (3 - 2 * f);
  const side = rnd(key, 83) < 0.5 ? 1 : -1;
  const yaw = (n: number) => { const u = rnd(key + n * 7, 84); return u < 0.2 ? 0 : (n & 1 ? side : -side) * (0.3 + 0.4 * rnd(key + n * 7, 85)); };
  const pitch = (n: number) => (rnd(key + n * 7, 84) < 0.2 ? 0.38 : 0.12);
  o[0] = yaw(i - 1) + (yaw(i) - yaw(i - 1)) * e; o[1] = pitch(i - 1) + (pitch(i) - pitch(i - 1)) * e;
  return o;
}

/** After dark some visitors do other things: fewer sketches, maps and hands behind the back, more photographs and conversation. */
const EVENING: Partial<Record<ActName, [number, ActName]>> = {
  sitSketch: [0.8, 'sitStudy'], map: [0.5, 'gaze'], shelf: [0.3, 'read'], lookUp: [0.3, 'viewHigh'], coffee: [0.5, 'coffeeChat'],
  window: [0.3, 'glanceShot'], rack: [0.4, 'windowBag'], rest: [0.4, 'restPhone'], studyBack: [0.6, 'study'], guard2: [0.7, 'guard'],
};
export function evening(v: Venue, s: Scene, m: Who[]): Scene {
  if (v === 'temple') {
    s.roles.forEach((r, i) => {
      const b = m[i]!, u = rnd(b.key, 41);
      if (b.clip === CLIP.kneel) {
        r.act = choose<ActName>(u, b.devotee ? [['chantRow', 4], ['bowRow', 3], ['kneelRead', 1.5], ['kneelChant', 1], ['kneelPray', 0.7]] : [['bowRow', 3], ['chantRow', 2.5], ['kneelRead', 1.5], ['kneelPray', 1], ['kneelStill', 0.5]]);
        // Each person sits a little their own way.
        r.yaw += (rnd(b.key, 42) - 0.5) * 0.16;
      } else if (b.devotee && !b.staff && u < 0.6) r.act = 'chantStand';
      else if (!b.staff && (r.act === 'studyBack' || r.act === 'lookUp2')) r.act = 'prayStill';
    });
    s.clock = 0;
    return s;
  }
  s.roles.forEach((r, i) => { const e = EVENING[r.act]; if (e && rnd(m[i]!.key, 41) < e[0]) r.act = e[1]; });
  return s;
}
