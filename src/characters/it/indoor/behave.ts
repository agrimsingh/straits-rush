/** What visitors do in each venue, alone and together. Node-safe. */
import { CLIP } from '../../../world/crowds/shared/contract';
import { wareTint } from '../indoor2/props';
import { choose, headingOf, pick, rnd, wrap } from '../pedfit/scenes';
import type { ActName, CarryName } from './acts';
import type { Venue } from './ids';
import { hangs, type Thing } from './props';
import type { Spot } from './venues';

export interface Who {
  key: number; x: number; z: number; yaw: number;
  /** The clip the venue gave this place. */
  clip: number;
  female?: boolean; senior?: boolean; devotee?: boolean; staff?: boolean; pack?: boolean; skirt?: boolean;
  /** `yaw` faces planting found beside this person. */
  bed?: boolean;
  /** Metres to that planting. */
  reach?: number;
  /** Others stand or pass close by, so arms stay in. */
  tight?: boolean;
}
export interface Role { x: number; z: number; yaw: number; act: ActName; flip: boolean }
export interface Scene { kind: string; roles: Role[]; clock: number }
type Odds = readonly (readonly [ActName, number])[];

export const isSeat = (c: number) => c === CLIP.sit || c === CLIP.sitphone;
const role = (b: Who, act: ActName, yaw = b.yaw, flip = rnd(b.key, 3) < 0.5): Role => ({ x: b.x, z: b.z, yaw, act, flip });

// ------------------------------------------------------------------ alone

const closeBy = (b: Who) => !!b.bed && (b.reach ?? 0) < 1.5;
/** Taking in the planting without reaching into anyone. */
const COMPACT: Odds = [['glanceShot', 3], ['admire', 2], ['admire2', 2], ['check', 1.2], ['wander2', 1.2], ['lookUp2', 0.8]];

function solo(v: Venue, spot: Spot, b: Who): ActName {
  const u = rnd(b.key, 11), c = b.clip, go = (o: Odds) => choose(u, o);
  const photo = c === CLIP.photo, phone = c === CLIP.phone;
  if (b.staff) {
    if (v === 'temple') return go([['guard', 1], ['revere', 1]]);
    return spot === 'desk' || c === CLIP.work ? go([['desk', 1.5], ['welcome', 1.5], ['guard', 1]]) : go([['guard', 2], ['guard2', 2], ['desk', 0.7]]);
  }
  if (c === CLIP.kneel) {
    return b.devotee ? go([['kneelChant', 3], ['kneelRead', 1.5], ['kneelPray', 2.5], ['kneelStill', 1.5], ['kneelBow', 1]])
      : go([['kneelPray', 3], ['kneelStill', 2.5], ['kneelRead', 1], ['kneelBow', 1.5], ['kneelLook', 1], ['kneelChant', 1]]);
  }
  if (isSeat(c)) {
    if (v === 'museum') {
      if (spot === 'shelf') return go([['sitRead', 4], ['sitBook', 1]]);
      if (spot === 'art') return go([['sitStudy', 3], ['sitSketch', 2], ['sitBook', 0.7]]);
      return go([['rest', 1], ['restPhone', 2], ['sitBook', 1.5], ['sitStudy', 2.5], ['sitSketch', 0.6]]);
    }
    if (v === 'mall') return go([['restPhone', 3], ['rest', 2], ['restDrink', 1.5], ['restBack', 0.8]]);
    return go([['rest', 3], ['restPhone', 1.5], ['restView', 1.2], ['restBack', 1], ['sitStudy', 1]]);
  }
  if (v === 'temple') {
    if (c === CLIP.pray || b.devotee) return go([['prayBow', 3], ['prayStill', 2], ['offer', spot === 'altar' ? 1.2 : 0]]);
    if (spot === 'altar') return go([['prayBow', 2], ['prayStill', 1.5], ['offer', 1.2], ['revere', 1.5]]);
    if (spot === 'niche') return go([['revere', 2], ['prayStill', 1.5], ['studyBack', 1.5], ['study', 0.7]]);
    if (spot === 'desk') return go([['counter', 1], ['listen', 1], ['revere', 1]]);
    return go([['revere', 3], ['lookUp2', 1.5], ['prayStill', 1], ['studyBack', 1]]);
  }
  if (spot === 'desk') return go([['listen', 2], ['listen2', 1.5], ['chat2', 0.8], ['map', v === 'museum' ? 1.5 : 0], ['phone', 0.7]]);
  if (spot === 'rail') return photo ? 'view' : go([['rail', 3], ['rail2', 2], ['view', 1], ['gaze', 0.7], ['phone', 0.5]]);
  if (v === 'museum') {
    if (spot === 'art') return photo ? go([['view', 2], ['viewHigh', 0.5]]) : go([['study', 2.5], ['studyFold', 2.5], ['studyBack', 2.5], ['label', 1], ['audio', 1.5], ['view', 1.2], ['map', 0.6]]);
    if (spot === 'shelf') return go([['shelf', 3], ['read', 3], ['study', 0.6]]);
    if (spot === 'open') return phone ? 'phone' : go([['map', 2], ['gaze', 1.5], ['studyBack', 1], ['phone', 1], ['lookUp', 0.7]]);
    if (photo) return go([['viewHigh', 2], ['view', 2], ['snap', 0.7]]);
    return go([['lookUp', 2.5], ['lookUp2', 2], ['map', 2], ['viewHigh', 1.5], ['view', 1], ['snap', 0.6], ['phone', 0.5]]);
  }
  if (v === 'mall') {
    const bag = b.female ? 1.4 : 0.8;
    if (spot === 'goods') return go([['inspect', 3], ['counter', 2.5], ['rack', 1.2], ['windowBag', bag]]);
    if (spot === 'front') return phone ? 'bagPhone' : go([['windowBag', 3 * bag], ['window', 2], ['windowPoint', 0.8 * bag], ['studyFold', 1], ['counter', 0.8], ['bagPhone', 0.5]]);
    if (spot === 'art') return go([['view', 2], ['viewHigh', 1], ['windowBag', 2], ['selfie', 0.6]]);
    if (phone) return go([['bagPhone', 3], ['bagCall', 1.5], ['phone', 1]]);
    if (photo) return 'view';
    return go([['bagPhone', 2 * bag], ['bagCall', 1], ['windowBag', 2 * bag], ['bagListen', bag], ['coffee', 1.2], ['phone', 1], ['lookUp', 0.6], ['call', 0.5]]);
  }
  // Conservatory.
  if (b.tight) return go(COMPACT);
  const low = b.senior || b.skirt ? 0 : 1.5, near = closeBy(b) ? 1 : 0;
  if (photo || c === CLIP.selfie) return go([['bloom', 2.5 * near], ['bloomSide', 2], ['snap', 2.5], ['film', 1.5], ['view', 1.5], ['crouch', low * near]]);
  if (phone) return go([['bloomSide', 2], ['film', 1.5], ['phone', 1]]);
  return go([['admire', 2 * near + 0.3], ['peer', 1.2 * near], ['smell', 1.5 * near], ['wander', 1.5], ['wander2', 1], ['bloom', 2 * near], ['bloomSide', 1.5], ['snap', 2], ['film', 1.5], ['crouch', low * near], ['canopy', b.pack ? 2 : 0], ['lookUp', 1], ['map', 0.6]]);
}

/** Kneeling on an open cushion, with no bench in front. */
export function openKneel(b: Who): ActName {
  return choose<ActName>(rnd(b.key, 12), b.devotee ? [['kneelBow', 2], ['kneelPray', 2], ['kneelStill', 1]] : [['kneelPray', 2], ['kneelBow', 1.5], ['kneelLook', 0.7]]);
}

// ------------------------------------------------------------------ together

const CHAT: Record<Venue, [Odds, Odds]> = {
  mall: [[['bagChat', 3], ['chat', 1], ['coffeeChat', 1]], [['bagListen', 2.5], ['listen', 1], ['listen2', 1], ['laugh', 0.8], ['coffee', 0.7], ['bagChat', 0.7]]],
  museum: [[['chat2', 2], ['chat', 1.5], ['map', 0.8]], [['listen', 2], ['listen2', 1.5], ['chat2', 0.6], ['laugh', 0.4]]],
  temple: [[['chat2', 1]], [['listen', 1], ['listen2', 1]]],
  dome: [[['chat', 2], ['chat2', 1.5]], [['listen', 2], ['listen2', 1.5], ['laugh', 1], ['chat2', 0.6]]],
};
const POSES: ActName[] = ['poseWave', 'poseHip', 'poseFold', 'poseLean', 'poseEasy'];

/** Turns a row facing `h` until it is seen from `eye` at no more than `most` radians off its axis. */
function opened(h: number, eye: number | undefined, most: number) {
  if (eye === undefined) return h;
  let d = wrap(h - eye);
  if (Math.abs(d) > Math.PI / 2) d = wrap(d + Math.PI);
  const over = Math.abs(d) - most;
  return over > 0 ? h - Math.sign(d) * over : h;
}

const FOCUSED = new Set<Spot>(['art', 'front', 'goods', 'rail', 'shelf']);

/** Moves people who hide behind one another a step aside, across the line of sight. */
function spread(s: Scene, free: (x: number, z: number) => boolean, eye: number, most: number) {
  const rx = Math.cos(eye), rz = -Math.sin(eye), R = s.roles;
  const across = (r: Role) => r.x * rx + r.z * rz;
  const order = [...R].sort((a, b) => across(a) - across(b)), want = order.map(across);
  for (let i = 1; i < want.length; i++) want[i] = Math.max(want[i]!, want[i - 1]! + 0.62);
  const mid = (want[want.length - 1]! - across(order[order.length - 1]!)) / 2;
  if (mid <= 0.01) return;
  order.forEach((r, i) => {
    const d = Math.max(-most, Math.min(most, want[i]! - mid - across(r))), x = r.x + rx * d, z = r.z + rz * d;
    if (free(x, z)) { r.x = x; r.z = z; }
  });
  if (s.kind === 'chat') {
    let cx = 0, cz = 0;
    for (const r of R) { cx += r.x / R.length; cz += r.z / R.length; }
    for (const r of R) r.yaw = headingOf(cx - r.x, cz - r.z);
  }
}

/**
 * Gives a party something to do. `free` lets people move a step or two; without it they stay where they stand.
 * `eye` is the heading from the party toward someone watching.
 */
export function scene(v: Venue, spot: Spot, m: Who[], free: ((x: number, z: number) => boolean) | null = null, eye?: number): Scene {
  const s = stage(v, spot, m, free, eye);
  if (free && eye !== undefined && m.length > 1 && (s.kind === 'look' || s.kind === 'chat')) spread(s, free, eye, s.kind === 'look' && FOCUSED.has(spot) ? 0.4 : 0.8);
  return s;
}

function stage(v: Venue, spot: Spot, m: Who[], free: ((x: number, z: number) => boolean) | null, eye?: number): Scene {
  const n = m.length, key = m[0]!.key, u = (k: number) => rnd(key, 200 + k);
  const clock = u(1) * 4.5;
  const done = (kind: string, roles: Role[]): Scene => ({ kind, roles, clock });
  const right = (b: Who, o: Who, h: number) => (o.x - b.x) * Math.cos(h) - (o.z - b.z) * Math.sin(h) > 0;
  // Someone taking a selfie turns their back to what they came to see.
  if (n === 1 || m[0]!.staff || m[0]!.clip === CLIP.kneel) return done(spot, m.map((b) => {
    const a = solo(v, spot, b);
    if (a !== 'selfie') return role(b, a);
    let h = b.yaw + Math.PI + (u(4) - 0.5) * 0.8;
    // Seen at three quarters, the raised phone reads better than head on.
    if (eye !== undefined) { const d = wrap(h - eye); if (Math.abs(d) < 0.7) h = eye + (d < 0 ? -0.7 : 0.7); }
    return role(b, a, h);
  }));

  if (isSeat(m[0]!.clip)) {
    const quiet = v === 'museum' && (spot === 'shelf' || spot === 'art');
    return done('rest', m.map((b, i) => {
      const o = m[i ? i - 1 : 1]!;
      if (!quiet && Math.abs(wrap(o.yaw - b.yaw)) < 0.6 && Math.hypot(o.x - b.x, o.z - b.z) < 1.6 && u(2) < 0.65) return role(b, i === 0 ? 'restChat' : 'restListen', b.yaw, !right(b, o, b.yaw));
      return role(b, solo(v, spot, b));
    }));
  }

  let cx = 0, cz = 0, fx = 0, fz = 0;
  for (const b of m) { cx += b.x / n; cz += b.z / n; fx -= Math.sin(b.yaw); fz -= Math.cos(b.yaw); }
  const cohere = Math.hypot(fx, fz) / n, bed = v === 'dome' && !!m[0]!.bed, face = bed ? m[0]!.yaw : cohere > 0.3 ? headingOf(fx, fz) : m[0]!.yaw;
  const has = (c: number) => m.some((b) => b.clip === c);
  const lead = Math.floor(u(7) * n);
  const toward = (b: Who) => headingOf(cx - b.x, cz - b.z);
  const chat = () => done('chat', m.map((b, i) => role(b, choose(rnd(b.key, 9), CHAT[v][i === lead ? 0 : 1]), toward(b))));
  /** A point to the right and ahead of the party's middle, in a frame facing `h`. */
  const off = (h: number, r: number, f: number, x = cx, z = cz): [number, number] => [x + Math.cos(h) * r - Math.sin(h) * f, z - Math.sin(h) * r - Math.cos(h) * f];

  if (v === 'temple') return done(spot, m.map((b, i) => role(b, i ? 'revere' : solo(v, spot, b), face)));
  if (spot === 'desk') return done('desk', m.map((b) => role(b, solo(v, spot, b))));
  const focused = FOCUSED.has(spot);
  // In the conservatory friends turn to the planting beside them.
  if ((has(CLIP.talk) || cohere < 0.4) && !bed) return chat();

  const photo = has(CLIP.photo) || has(CLIP.selfie);
  const tight = v === 'dome' && m.some((b) => b.tight);
  const kind = v === 'dome' ? choose(u(11), [['photo', free && bed && !tight && n <= 3 ? (photo ? 3 : 1.8) : 0], ['look', 6]] as const)
    : v === 'museum' ? choose(u(11), [['look', 6], ['photo', free && !focused ? 1.2 : 0], ['share', free && n === 2 ? 0.5 : 0], ['chat', focused ? 0.3 : 1.5]] as const)
    : choose(u(11), [['look', focused ? 6 : 1], ['share', free && n === 2 ? 0.8 : 0], ['chat', focused ? 0.6 : 4], ['selfie', free && spot === 'art' && n <= 3 ? 2 : 0]] as const);
  if (kind === 'chat') return chat();

  if (kind === 'photo' && free && bed) {
    // Those posing keep the planting behind them, and the whole group may shift to find room.
    const t = m[lead]!, posers = m.filter((b) => b !== t);
    let gx0 = 0, gz0 = 0;
    for (const b of posers) { gx0 += b.x / posers.length; gz0 += b.z / posers.length; }
    const side = eye !== undefined && wrap(face - eye) < 0 ? -1 : 1;
    for (const [r, f] of [[0, 0.3], [0, 0], [0.6, 0.2], [-0.6, 0.2], [0, -0.4]] as const) for (const [d, a] of [[2.1, 0.5], [1.8, 0.8], [1.8, 0.2], [1.7, -0.5], [1.6, 0.9]] as const) {
      const h = face + a * side, [gx, gz] = off(face, r, f, gx0, gz0), [px, pz] = off(h, 0, -d, gx, gz);
      if (!free(px, pz) || !free((px + gx) / 2, (pz + gz) / 2)) continue;
      // The one taking the photograph must not hide those posing.
      if (eye !== undefined && Math.abs(Math.sin(h - eye)) < 0.6) continue;
      const row = opened(h, eye, 0.9), rx = Math.cos(row), rz = -Math.sin(row);
      const order = [...posers].sort((p, q) => (p.x - q.x) * rx + (p.z - q.z) * rz);
      const at = order.map((_, i) => { const o = (i - (order.length - 1) / 2) * 0.7; return [gx + rx * o, gz + rz * o, o] as const; });
      if (!at.every(([x, z]) => free(x, z))) continue;
      const first = Math.floor(u(12) * POSES.length);
      return done('photo', m.map((b, i) => {
        if (b === t) return { x: px, z: pz, yaw: h, act: pick(u(13), ['shoot', 'shoot', 'shootTall'] as const), flip: false };
        const [x, z, o] = at[order.indexOf(b)]!;
        return { x, z, yaw: headingOf(px - x, pz - z), act: POSES[(first + i * 2) % POSES.length]!, flip: o > 0 };
      }));
    }
  } else if (kind === 'photo' && free) {
    const t = m[lead]!; let gx = 0, gz = 0;
    for (const b of m) if (b !== t) { gx += b.x / (n - 1); gz += b.z / (n - 1); }
    const tries: [number, number][] = [];
    if (eye !== undefined) {
      // Seen from the side at three quarters, both the one taking the photograph and those posing show.
      const side = wrap(face - eye) < 0 ? -1 : 1, lean = (a: number, most: number) => face + Math.max(-most, Math.min(most, wrap(a - face)));
      tries.push([2.2, lean(eye + side * 0.95, 1.2)], [1.8, lean(eye + side * 0.95, 1.2)], [2.1, lean(eye + side * 2.2, 1.3)], [1.8, lean(eye + side * 2.2, 1.3)]);
    }
    for (const [d, s] of [[2.2, 0], [1.9, 0.6], [1.9, -0.6], [1.7, 1.1], [1.7, -1.1], [1.6, 1.6], [1.6, -1.6]] as const) tries.push([d, face + s]);
    for (const [d, h] of tries) {
      const [px, pz] = off(h, 0, -d, gx, gz);
      if (!free(px, pz) || !free((px + gx) / 2, (pz + gz) / 2)) continue;
      const first = Math.floor(u(12) * POSES.length), row = opened(h, eye, 0.8), rx = Math.cos(row), rz = -Math.sin(row);
      const order = m.filter((b) => b !== t).sort((a, b) => (a.x - b.x) * rx + (a.z - b.z) * rz);
      const at = new Map(order.map((b, i) => {
        const o = (i - (order.length - 1) / 2) * 0.66, x = gx + rx * o, z = gz + rz * o;
        return [b, free(x, z) ? [x, z, o] : [b.x, b.z, o]] as const;
      }));
      return done('photo', m.map((b, i) => {
        if (b === t) return { x: px, z: pz, yaw: headingOf(gx - px, gz - pz), act: pick(u(13), ['shoot', 'shoot', 'shootTall'] as const), flip: false };
        const [x, z, o] = at.get(b)! as [number, number, number];
        return { x, z, yaw: headingOf(px - x, pz - z), act: POSES[(first + i * 2) % POSES.length]!, flip: o > 0 };
      }));
    }
  }
  /** Stands the party shoulder to shoulder, rightmost first. */
  const close = (kind: string, h: number, at: [number, number, number, ActName, boolean][]): Scene | null => {
    if (!free) return null;
    const pts = at.map(([r, f]) => off(h, r, f));
    if (!pts.every(([x, z]) => free(x, z))) return null;
    const rx = Math.cos(h), rz = -Math.sin(h), order = [...m].sort((a, b) => (b.x - a.x) * rx + (b.z - a.z) * rz);
    return done(kind, m.map((b) => { const i = order.indexOf(b), [, , turn, act, flip] = at[i]!; return { x: pts[i]![0], z: pts[i]![1], yaw: h + turn, act, flip }; }));
  };
  if (kind === 'selfie') {
    const h = opened(face + Math.PI + (u(5) - 0.5) * 0.6, eye, 0.9);
    const s = close('selfie', h, n === 2 ? [[0.28, 0, 0, 'selfieLead', false], [-0.28, -0.05, -0.25, 'selfieJoin', false]]
      : [[0.6, -0.2, 0.35, 'selfieCalm', true], [0, 0, 0, 'selfieLead', false], [-0.56, -0.05, -0.25, 'selfieJoin', false]]);
    if (s) return s;
  }
  if (kind === 'share') {
    const s = close('share', opened(face, eye, 0.9), [[0.33, 0.05, 0.3, 'seePhone', false], [-0.33, 0, 0, 'showPhone', false]]);
    if (s) return s;
  }

  // Side by side, looking at the same thing.
  const row = [...m].sort((a, b) => (right(a, b, face) ? 1 : -1));
  const t = spot === 'front' || (v === 'mall' && spot === 'goods') ? row[0]! : m[lead]!;
  const [L, F]: [Odds, Odds] = v === 'museum'
    ? spot === 'art' ? [[['explain', 3], ['view', 1], ['study', 1.5], ['studyBack', 1]], [['attend', 4], ['studyFold', 1.5], ['studyBack', 1], ['study', 1]]]
      : spot === 'rail' ? [[['rail', 2], ['rail2', 1], ['view', 1]], [['rail2', 2], ['rail', 1], ['gaze', 1]]]
      : spot === 'shelf' ? [[['read', 1]], [['shelf', 1], ['read', 1]]]
      : [[['point', 3], ['map', 2], ['viewHigh', 1.5]], [['attend', 2], ['lookUp', 2], ['lookUp2', 1.5], ['view', 1]]]
    : v === 'mall'
      ? spot === 'rail' ? [[['rail', 2], ['rail2', 1.5], ['point', 1]], [['rail2', 2], ['rail', 1.5], ['view', 1]]]
        : spot === 'goods' ? [[['inspect', 2], ['counter', 1.5], ['windowPoint', 1]], [['counter', 1.5], ['inspect', 1], ['windowBag', 1.5]]]
        : [[['windowPoint', 4], ['explain', 1.5], ['view', spot === 'art' ? 3 : 0]], [['windowBag', 3], ['window', 1.5], ['attend', 1.5], ['bagListen', 0.7]]]
      : tight ? [COMPACT, [['heed', 2], ...COMPACT]]
        : closeBy(m[0]!) ? [[['show', 3.5], ['bloom', 2], ['snap', 1.5], ['point', 1], ['film', 1]], [['heed', 3], ['admire', 1.5], ['bloomSide', 1.5], ['wander', 1.2], ['smell', 1], ['peer', 0.6]]]
        : [[['explain', 3], ['point', 1], ['snap', 2], ['film', 1.5], ['view', 1.5]], [['attend', 2.5], ['wander', 2], ['bloomSide', 1.5], ['wander2', 1], ['lookUp', 1]]];
  // Where nothing in particular holds their gaze, the row opens toward whoever watches.
  // Beside planting seen along its edge, one friend stands a step behind the other.
  const along = bed && eye !== undefined && Math.abs(Math.cos(face - eye)) < 0.6;
  const line = free && !focused && !along ? opened(face, eye, bed ? 1.0 : 0.8) : face, order = [...row].reverse();
  let moved: [number, number][] | null = null;
  if (free && !focused) for (const [r, f] of bed ? [[0, 0], [0, -0.4], [0.5, 0], [-0.5, 0], [0, 0.3]] : [[0, 0]]) {
    const lined = order.map((_, i) => { const k = i - (n - 1) / 2; return along ? off(line, r! + k * 0.6, f! + k * 0.75) : off(line, r! + k * 0.85, f! + (u(30 + i) - 0.5) * 0.4); });
    if (lined.every(([x, z]) => free(x, z))) { moved = lined; break; }
  }
  return done('look', m.map((b) => {
    const i = order.indexOf(b), o = b === t ? m.find((q) => q !== b)! : t;
    let act = choose(rnd(b.key, 15), b === t ? L : F);
    if (along && tight) act = choose(rnd(b.key, 17), COMPACT);
    else if (along && (act === 'show' || act === 'heed' || act === 'point' || act === 'explain' || act === 'attend')) act = pick(rnd(b.key, 17), b === t ? [closeBy(b) ? 'bloom' : 'view', 'snap', 'film'] as const : [closeBy(b) ? 'admire' : 'wander2', 'bloomSide', 'wander'] as const);
    // Acts that turn to a friend turn to the left unless mirrored.
    const turn = act === 'explain' || act === 'attend' || act === 'point' || act === 'windowPoint' || act === 'show' || act === 'heed';
    const r = role(b, act, face + wrap(line - face) * (bed ? 0.3 : 0.5) + (rnd(b.key, 16) - 0.5) * (bed && !along ? 0.45 : 0.25), turn ? (moved ? order.indexOf(o) > i : right(b, o, face)) : rnd(b.key, 3) < 0.5);
    if (moved) [r.x, r.z] = moved[i]!;
    return r;
  }));
}

/** Lays out a new party of `n` around a point. */
export function party(key: number, x: number, z: number, yaw: number, n: number, free: (x: number, z: number) => boolean): [number, number][] {
  const out: [number, number][] = [[x, z]], rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const s0 = rnd(key, 40) < 0.5 ? 1 : -1;
  const tries: [number, number][][] = [[[0.72 * s0, -0.1], [-0.72 * s0, -0.1], [0.4 * s0, -0.8]], [[-0.75 * s0, -0.25], [0.75 * s0, -0.25], [-0.3 * s0, -0.9], [1.4 * s0, -0.3]]];
  for (let i = 1; i < n; i++) for (const [l, f] of tries[Math.min(i - 1, 1)]!) {
    const px = x + rx * l + fx * f, pz = z + rz * l + fz * f;
    if (out.every(([a, b]) => Math.hypot(a - px, b - pz) > 0.6) && free(px, pz)) { out.push([px, pz]); break; }
  }
  return out;
}

// ------------------------------------------------------------------ walking

export interface Kit { right?: Thing; left?: Thing; armR?: CarryName; armL?: CarryName; tintR: number; tintL: number; /** Head pitch while walking, positive down. */ nod: number }

const SHOPPERS = [0xb8b2a6, 0x2a2a2c, 0x9a744e, 0x8a2e34, 0x2e3e62, 0xc09a9a, 0x3e6450, 0xc08a3a, 0x5e7a9a, 0x6a4a6e];
const CARRIERS = [0xc4c4c0, 0xb4bcc4, 0xc8bca8, 0x9aa8a0, 0xc0a8a8];
const LEATHER = [0x2a2422, 0x7a4a2e, 0xa88a68, 0x6a2e30, 0x3a4450, 0xb8ac98];
const TOTES = [0xc8bca4, 0x34363a, 0x3a4a62, 0x8a6a4a, 0x6a7a68, 0x9a5a50];
const COVERS = [0x7a3a34, 0x34506a, 0x4a6a50, 0xa88440, 0x5a4a6a, 0x3a3c40, 0xb0a898];

export function tintFor(t: Thing | undefined, key: number, k = 0): number {
  const u = rnd(key, 90 + k), w = t && wareTint(t, u);
  if (w !== undefined) return w;
  return pick(u, t === 'tote' ? TOTES : t === 'carrier' ? CARRIERS : t === 'handbag' ? LEATHER : t === 'book' || t === 'leaflet' ? COVERS : SHOPPERS);
}

/** The kind of bag someone carries through a mall. */
export function bagFor(key: number, female = true, k = 0): Thing {
  return choose<Thing>(rnd(key, 95 + k), [['shopper', 2.4], ['shopperS', 1.3], ['shopperW', 2], ['shopperT', 0.8], ['carrier', 1.4], ['tote', female ? 1.2 : 0.3], ['handbag', female ? 1.3 : 0]]);
}

/** What someone carries while walking through a venue. */
export function kitFor(v: Venue, b: Who): Kit {
  const u = (k: number) => rnd(b.key, 300 + k), kit: Kit = { tintR: 0, tintL: 0, nod: 0 };
  const both = (l: CarryName, r: CarryName, t?: Thing, nod = 0) => { kit.armL = l; kit.armR = r; kit.right = t; kit.nod = nod; };
  const bag = (t: Thing) => { kit.left = t; kit.armL = 'bagL'; };
  const one = (t: Thing | 'call') => { if (t === 'call') { kit.right = 'phone'; kit.armR = 'call'; } else { kit.right = t; kit.armR = t === 'phone' ? 'phone' : 'cup'; if (t === 'phone') kit.nod = 0.4; } };
  if (b.staff) { if (u(1) < 0.5) both('backL', 'backR'); }
  else if (v === 'mall') {
    if (u(1) < (b.female ? 0.72 : 0.48)) {
      const t = bagFor(b.key, !!b.female);
      if (u(2) < 0.25) { kit.right = t; kit.armR = 'bagR'; } else bag(t);
    }
    const r = kit.right ? '' : choose(u(3), [['parcel', kit.left ? 0 : 1], ['iced', 1.2], ['cup', 0.6], ['call', 0.5], ['phone', 1], ['', 6]] as const);
    if (r === 'parcel') both('parcelL', 'parcelR', 'parcel'); else if (r) one(r);
  } else if (v === 'museum') {
    const r = choose(u(1), [['back', b.senior && !b.female ? 3 : 0.4], ['map', 1.4], ['tote', b.female ? 3 : 1], ['phone', 0.6], ['front', 0.8], ['', 4]] as const);
    if (r === 'back') both('backL', 'backR'); else if (r === 'map') both('holdL', 'holdR', 'leaflet', 0.4); else if (r === 'tote') bag('tote');
    else if (r === 'phone') one('phone'); else if (r === 'front') both('frontL', 'frontR');
  } else if (v === 'temple') {
    const r = choose(u(1), [['front', 3], ['flowers', 1.2], ['tote', b.female && !b.devotee ? 1.5 : 0], ['back', b.senior && !b.female ? 1.5 : 0], ['', 3]] as const);
    if (r === 'front') both('frontL', 'frontR'); else if (r === 'flowers') both('holdL', 'holdR', 'flowers'); else if (r === 'tote') bag('tote'); else if (r === 'back') both('backL', 'backR');
  } else {
    const r = choose(u(1), b.pack ? [['straps', 2.5], ['strap', 1.5], ['phone', 1], ['camera', 1.8], ['film', 0.8], ['', 2.5]] as const : [['map', 1.2], ['phone', 1.2], ['camera', 1.4], ['film', 0.8], ['tote', b.female ? 1.8 : 0.3], ['back', b.senior && !b.female ? 2 : 0], ['iced', 0.5], ['', 3.5]] as const);
    if (r === 'straps') both('strapL', 'strapR'); else if (r === 'strap') kit.armL = 'strapL'; else if (r === 'map') both('holdL', 'holdR', 'leaflet', 0.35);
    else if (r === 'camera') both('holdL', 'holdR', 'camera', 0.3); else if (r === 'film') both('filmL', 'filmR', 'phoneWide', 0.1);
    else if (r === 'tote') bag('tote'); else if (r === 'back') both('backL', 'backR'); else if (r) one(r);
  }
  kit.tintR = tintFor(kit.right, b.key); kit.tintL = tintFor(kit.left, b.key, 1);
  return kit;
}

/** What a walker held up on the way does while waiting. */
export function pausing(v: Venue, b: Who, kit: Kit): ActName {
  const u = rnd(b.key, 22);
  if (b.staff) return 'guard';
  if (v === 'mall') return kit.left || hangs(kit.right) ? choose<ActName>(u, [['bagPhone', 3], ['windowBag', 2], ['bagCall', 1]]) : choose<ActName>(u, [['phone', 2], ['window', 2], ['coffee', kit.right === 'cup' ? 6 : 0.5]]);
  if (v === 'temple') return choose<ActName>(u, [['revere', 3], ['lookUp2', 1]]);
  if (v === 'museum') return choose<ActName>(u, [['map', 2], ['gaze', 1.5], ['phone', 1], ['lookUp', 1]]);
  if (b.tight) return choose(u, COMPACT);
  return b.bed ? choose<ActName>(u, [['film', 1.5], ['bloomSide', 1.5], ['admire', closeBy(b) ? 2 : 0.5], ['admire2', 1], ['check', 0.7], ['wander', 1.5], ['wander2', 1], ['snap', 1], ['lookUp', 0.8]]) : choose<ActName>(u, [['wander', 2], ['admire2', 1.5], ['film', 1], ['map', 1], ['lookUp', 1], ['canopy', b.pack ? 2 : 0]]);
}

/** Someone riding an escalator. */
export const riding = (v: Venue, b: Who): ActName => choose<ActName>(rnd(b.key, 21), v === 'mall' ? [['rideBag', 3], ['ride', 2], ['bagPhone', 1], ['rideLook', 1]] : [['ride', 3], ['rideLook', 1.5], ['phone', 1], ['map', 0.5]]);
