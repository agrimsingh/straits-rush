/** Draws nearby adult pedestrians by day as fitted photographic bodies, and fills busy places with people doing things together. */
import { crowdSave } from '../../../perf/mem/crowds/free';
import { fittedAgain } from '../../../perf/mem/crowds/peds';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { QualitySettings } from '../../../core/quality';
import { budgetTier, type BudgetTier } from '../../../perf/budgets';
import { prewarm, prewarmBlock } from '../../../perf/precompile';
import { env } from '../../../render/lighting/shared';
import { gaitFor, gaitRows } from '../../../world/crowds/people/anim';
import { crowdFocusFade } from '../../../world/crowds/people/focus';
import { cycleLength } from '../../../world/crowds/people/gait';
import { makeLook, type Look } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import { BODY, CLIP, FLAG, isLocomotion, styleIndex, type LightZone } from '../../../world/crowds/shared/contract';
import { regionProfile } from '../../../world/crowds/sim/city';
import { crowdHosts } from '../../../world/crowds/sim/host';
import { P as PROFILE } from '../../../world/crowds/sim/profiles';
import { POSE_SIZE, PoseSolver } from '../../runtime/pose';
import { propOf, type PropKind } from '../../runtime/props';
import { INST, type NearLayer, type SeamFigure, type SeamFrame, type SeamHost } from '../../shared/seam';
import { footLink } from '../dinegroup/hook';
import { thrift } from '../dinegroup2';
import { leanPeds, lighterReady, reach as pixelReach } from '../dinegroup2/lighter';
import { loadAtlas } from '../../trial/r2/textures';
import { DaySide, over } from '../duskgap/gate';
import { Commuters, type Commuter } from '../commuters/dress';
import { parts as commuterParts } from '../commuters/parts';
import { commuterProps } from '../commuters/props';
import { marketProps, marketWanted, startMarket } from '../market';
import { CAP, distantLevels, initKeep, keep, lasts, TRIS } from '../keepbody/keep';
import { Slots } from '../keepbody/slots';
import { lasts as span, Pace } from '../trim2/pace';
import { ACTS, bake, blendBone, carry, hold, sample, type ActName, type Baked, type CarryName } from './acts';
import { Batch, LOOK, LOOK2, type Prop } from './batch';
import { busy, candidates, cast, castable, kindOf, neutral, shy, willing, type Casting } from './cast';
import { Contact } from './contact';
import { decode, PACK, type Manifest } from './format';
import { Gather, type Guest, type Walker } from './gather';
import { Grounds, type GroundsManifest } from './grounds';
import { lend } from './lend';
import { straighten, tailor } from './posture';
import { hosts, type Host } from './visitors';
import type { Held } from './props';
import type { Footing } from './relief';
import { choose, headingOf, pick, placeAt, rnd, settle, wrap, type Bystander, type Mood, type Role } from './scenes';
import { Footings } from './spacing';

interface Plan { dist: [number, number, number]; max: [number, number, number]; tris: number; extra: number; shadows: number }
const PLANS: Record<BudgetTier, Plan> = {
  low: { dist: [6, 14, 30], max: [6, 16, 50], tris: 50000, extra: 0.4, shadows: 0 },
  medium: { dist: [11, 24, 55], max: [20, 50, 160], tris: 190000, extra: 1, shadows: 60 },
  high: { dist: [14, 30, 65], max: [28, 70, 200], tris: 240000, extra: 1, shadows: 80 },
  ultra: { dist: [18, 36, 75], max: [36, 90, 240], tris: 300000, extra: 1, shadows: 100 },
  cinematic: { dist: [24, 45, 85], max: [50, 110, 260], tris: 380000, extra: 1, shadows: 120 },
};

/** Named looks for review: gain, saturation, roll-off, form in shade | fill, bounce, relief, occlusion. */
export const LOOKS: Record<string, number[]> = {
  base: [1.05, 1.1, 0.8, 1.0, 1.0, 1.0, 1.4, 1.2],
  bright: [1.15, 1.08, 0.6, 0.9, 1.15, 1.3, 1.2, 1.05],
};
/** How many extra people each look gathers. */
const SHARE: Record<string, number> = { base: 1, full: 1.5, few: 0.5, none: 0, lively: 1.15 };

/** Poses these bodies are not built for, or that belong to the race crowds. */
const LEFT = new Set<number>([CLIP.ride, CLIP.sitCheer]);
const HAND = 0.4, APART = 14, NEAR = 16;
const IDLE: Partial<Record<number, Bystander['clip']>> = { [CLIP.stand]: 'idle', [CLIP.wait]: 'idle', [CLIP.look]: 'look', [CLIP.watch]: 'look', [CLIP.talk]: 'talk', [CLIP.photo]: 'photo', [CLIP.selfie]: 'selfie', [CLIP.phone]: 'phone' };
const SEATED = new Set<number>([CLIP.sit, CLIP.eat, CLIP.drink, CLIP.sitphone, CLIP.sitCheer, CLIP.kneel]);

const PARASOLS = [0x232529, 0x283044, 0x2b2d31, 0x8a3036, 0x3d5f86, 0xb8bcc0, 0xc9b8a0, 0x6a4a78, 0x3f7a7c, 0xc98a9a, 0xd8d4cc, 0x7fa0c0];
const CARRIERS = [0xc8c6c0, 0xc8c6c0, 0xb04a40, 0xd0b8b8, 0x4a6a9a, 0xc8b478, 0x303236];
const KRAFT = [0xa8845a, 0xb08c60, 0xc4c0b8, 0x3a3c40, 0x8c3a34, 0x3e5a78];
const FLAGS = [0xc8402e, 0xd8a020, 0x3a7a50, 0xd06a28, 0x3a64a8];
const BAGS = [0x2a2b2d, 0x3c3f44, 0x2f3848, 0x7a6248, 0x8a3b38, 0x4d5d6e];

interface Kit { right?: Held; left?: Held; armR?: CarryName; armL?: CarryName; tintR: number; tintL: number }
interface Part { role: Role; baked: Baked; clock: number; ox: number; oz: number; w: number; live: boolean; kind: string; ride?: Commuter }
interface Track { uid: number; look: Look; c: Casting | null; seen: number; close: boolean; lvl: number; mix: number; x: number; y: number; z: number; kit: Kit; part: Part | null; staged: boolean; sx: number; sz: number;
  /** Cast beyond the detailed reach and not yet come inside it. */
  off?: boolean; pace?: Pace<Held | PropKind> }
interface Extra { c: Casting; look: Look; kit: Kit; baked: Baked | null; lvl: number; g?: Guest; w?: Walker; x: number; y: number; z: number; d: number; fade: number; pace?: Pace }

const col = new THREE.Color();
const OUT: LightZone = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 };

function moodAt(x: number, z: number): Mood {
  const p = placeAt(x, z); if (p) return p.mood;
  const r = regionProfile(x, z);
  return r === PROFILE.office ? 'office' : r === PROFILE.tourist ? 'sight' : 'street';
}

/** What someone carries while walking. */
function kitFor(key: number, L: Look, mood: Mood, sun: number, more = 1): Kit {
  const u = (k: number) => rnd(key, 300 + k), kit: Kit = { tintR: pick(u(1), PARASOLS), tintL: pick(u(2), CARRIERS) };
  if (busy(L)) return kit;
  const office = mood === 'office' || kindOf(L) === 'office';
  const shade = sun * (L.female ? 0.16 : 0.04) * (office ? 0.6 : 1) * more;
  if (u(3) < shade) { kit.right = 'parasol'; kit.armR = 'umb'; }
  else {
    const r = choose<Held | 'call' | ''>(u(4), office ? [['cup', 1.2], ['iced', 1], ['call', 0.8], ['box', 0.6], ['', 6 / more]] : [['iced', 0.6], ['cup', 0.3], ['call', 0.4], ['', 9 / more]]);
    if (r === 'call') { kit.right = 'phone'; kit.armR = 'call'; }
    else if (r === 'box') { kit.right = 'box'; kit.armR = 'box'; }
    else if (r) { kit.right = r; kit.armR = 'cup'; }
  }
  const shop = mood === 'street';
  if (u(5) < (office ? 0.35 : shop ? 0.18 : 0.08) * more) {
    kit.left = u(6) < (shop ? 0.3 : 0.65) ? 'takeaway' : 'kraft'; kit.armL = 'bag';
    if (kit.left === 'kraft') kit.tintL = pick(u(2), KRAFT);
  }
  return kit;
}

export async function createPedfit(host: SeamHost, fallback: () => Promise<NearLayer | null>, stock?: NearLayer | null): Promise<NearLayer | null> {
  const { ctx } = host, q = ctx.params?.raw;
  const capture = !!ctx.params?.manual, always = q?.get('pedfit') === 'always';
  let share = 1, bustle = false;
  const setLook = (name: string) => {
    const l = LOOKS[name] ?? (name in SHARE ? LOOKS.base! : name.split(',').map(Number));
    if (l.length === 8 && l.every(Number.isFinite)) { LOOK.value.fromArray(l, 0); LOOK2.value.fromArray(l, 4); }
    const s = SHARE[name] ?? 1, b = name === 'lively';
    if (s !== share || b !== bustle) { share = s; bustle = b; if (gather) { gather.lively = b; gather.reset(); } }
  };
  const man = await assetIO.tryJson<Manifest>(`${PACK}/pedfit.json`);
  if (!man || man.v !== 1 || !man.people?.length) return fallback();
  const [bin, alb, msk] = await Promise.all(['pedfit.bin', 'pedfit.webp', 'mask.webp'].map((f) => assetIO.read(`${PACK}/${f}`)));
  const grounds = assetIO.tryJson<GroundsManifest>(`${PACK}/grounds.json`).then(async (m) => (m ? Grounds.load(m, await assetIO.read(`${PACK}/grounds.bin`)) : null)).catch(() => null);
  const downloadMB = +((bin!.byteLength + alb!.byteLength + msk!.byteLength) / 1048576).toFixed(2);
  const [geo, A, M, G] = await Promise.all([decode(man, bin!), loadAtlas(ctx.renderer, alb!, true, q?.get('pedfitRaw') === '1', 1, false, true), loadAtlas(ctx.renderer, msk!, false, false, 1, false, true), grounds]);
  const people = man.people;
  tailor(man, geo);
  const held = people.map(shy);
  let plan = PLANS[ctx.quality ? budgetTier(ctx.quality) : 'medium'], shadows = ctx.quality?.shadows ?? true;
  const cascades = !!ctx.services?.get<{ pipeline?: { systems?: { name: string }[] } }>('render')?.pipeline?.systems?.some((x) => x.name === 'sun');
  const riders = q?.get('commuters') !== '0' ? new Commuters(people, geo) : null;
  const shops = await marketWanted(host);
  const batch = new Batch(man, geo, A.tex, M.tex, 480, 420000, cascades, [...(riders ? commuterProps(riders.trunks) : []), ...(shops ? await marketProps(man.vertices) : [])], CAP);
  const levels = await distantLevels(man, geo).catch((err) => { console.warn('[characters] distant bodies unavailable', err); return null; });
  const slots = new Slots<Track>(batch.inst, batch.rows, batch.material, batch.cap, CAP, TRIS);
  host.root.add(slots.mesh);
  let keepTo = 0, poses = 0, allowance = 1, casts = 0, last = 0, casting = false;
  const feet = new Contact(160);
  const save = thrift(ctx, host.root);
  batch.thrift(save);
  const lean = save && await lighterReady().catch(() => false) ? leanPeds(batch.reader(), batch.bodies, capture) : null;
  let px = 1;
  host.root.add(batch.mesh, batch.caster, feet.mesh);
  if (!lean) batch.settle();
  lend(ctx, crowdSave() ? { man, geo, map: A.tex, mask: M.tex, again: fittedAgain(PACK) } : { man, geo, map: A.tex, mask: M.tex });
  if (!capture && ctx.params?.raw && !prewarmBlock(ctx)) await prewarm(batch.mesh, { timeoutMs: 3000 }).catch(() => null);

  const solver = new PoseSolver(host.bank), pose = new Float32Array(POSE_SIZE), blend = new Float32Array(POSE_SIZE), tuck = [0, 0], tuck2 = [0, 0];
  const rec = new Float32Array(INST);
  const tracks = new Map<number, Track>();
  const topLum = people.map((p) => 0.2126 * p.topLin[0] + 0.7152 * p.topLin[1] + 0.0722 * p.topLin[2]);
  const shown: Track[] = [];
  const per = [0, 0, 0, 0, 0];
  let F: SeamFrame, frame = 0, active = false, other: NearLayer | null = null, asked: Promise<void> | null = null, gone = false;
  const ask = () => (asked ??= fallback().then((l) => { if (gone) l?.dispose(); else other = l; }));
  if (stock !== undefined) { other = stock; asked = Promise.resolve(); }
  let camX = NaN, camY = 0, camZ = NaN, cpu = 0, t0 = 0, allow = 0, reach = 1, offered = 0, since = 0, proven = false, arrived = 0;
  let sun = 0, lively = false, casters = 0, scan = 0, time = 0;

  const sim = () => crowdHosts.get(ctx)?.sim;
  const gather = G && new Gather(G, (x, y, z) => !!sim()?.blocked(x, y, z));
  setLook(q?.get('pedfitLook') ?? 'base');
  const extras = new Map<number, Extra>(), queue: Extra[] = [];
  const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.4);
  const seen = (x: number, y: number, z: number) => { ball.center.set(x, y + 0.9, z); return frustum.intersectsSphere(ball); };

  const used = new Float32Array(people.length);
  /** Spreads bodies over the people nearby, so neighbours rarely match. */
  const pickBody = (L: Look, x: number, z: number, close: boolean, seated = false, uid?: number, strict = false): Casting | null => {
    used.fill(0);
    const front = (x - camX) ** 2 + (z - camZ) ** 2 < 12 * 12;
    if (front) used.set(held);
    let grey = 0;
    const off = casting;
    for (const t of tracks.values()) {
      if (!t.c || frame - t.seen > 300) continue;
      // Those cast far off leave the choice for people nearby as it was.
      if (t.off && !off) continue;
      const d2 = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d2 < 36 && neutral(t.c.worn.top)) grey++;
      if (close) { if (t.close && frame - t.seen < 90) used[t.c.i]! += strict ? 12 : 6; else if (d2 < APART * APART) used[t.c.i]! += 1; }
      else used[t.c.i]! += d2 < APART * APART ? 3 : d2 < 3600 ? 0.4 : 0;
    }
    for (const e of extras.values()) { const d2 = (e.x - x) ** 2 + (e.z - z) ** 2; if (d2 < 400) used[e.c.i]! += d2 < 64 ? 4 : 1.5; }
    const as = uid !== undefined && riders ? riders.look(uid, L, sim()?.hour ?? 12) : null;
    if (as) { L = as.look; if (as.cost) for (let i = 0; i < used.length; i++) used[i]! += as.cost(i); }
    const c = candidates(people, L, (i) => used[i]!, seated);
    if (!c.length) return null;
    const p = people[c[0]!]!;
    // A group all in grey gets some colour.
    const again = used[c[0]!]! - (front ? held[c[0]!]! : 0) - (as?.cost?.(c[0]!) ?? 0) > 0.01;
    const k = cast(people, c[0]!, L, castable(p) && (again || (grey > 0 && neutral(p.top) && p.kind !== 'office' && willing(L))));
    // Only some keep a carried bag; the rest walk with free hands.
    if (k.worn.carry && (L.phase * 3.7) % 1 < 0.65) { k.worn.carry = false; k.worn.mask &= ~(1 << P.bag); }
    return k;
  };
  const foot = footLink(host.root);
  const dusk = new DaySide();
  /** The crowd's own characters, drawing beside these while people change over. */
  let beside: NearLayer | null = null;
  // People the table groups direct change over together, when these bodies stop drawing.
  const back = (uid: number) => (dusk.mixed && foot.lead?.(uid) === undefined ? dusk.gone(uid) : 0);
  // Where the drawn ground differs from the crowd's map, feet stand on it and people keep out of planters and furniture.
  const footings = G && new Footings(G.relief);
  let grounded = false;
  const ground = () => {
    const B = F.buf, R = 75;
    footings!.begin(time);
    for (let i = 0; i < B.count; i++) {
      const x = B.x[i]!, z = B.z[i]!, clip = B.clip[i]!;
      if (Math.abs(x - camX) > R || Math.abs(z - camZ) > R || B.zone[i] || clip === CLIP.ride || B.fade[i]! <= 0) continue;
      footings!.add(B.uid[i]!, x, B.y[i]!, z, B.heading[i]!, B.speed[i]!, isLocomotion(clip), SEATED.has(clip) || !!riders?.has(B.uid[i]!));
    }
    footings!.end();
  };
  const stand = (uid: number): Footing | null => footings!.get(uid);
  const market = shops ? await startMarket({ host, batch, feet, people, gather, cascades, save, blocked: (x, y, z) => !!sim()?.blocked(x, y, z),
    left: (key, x, y, z, still) => dusk.left(key, x, y, z, still), shift: (uid) => (grounded ? stand(uid) : null),
    worn: (f) => { for (const t of tracks.values()) if (t.c && frame - t.seen < 90) f(t.c.i, t.x, t.z); for (const e of extras.values()) f(e.c.i, e.x, e.z); },
    lean: (i, l, d) => (save?.on && save.mesh && F.forceLod < 0 ? lean?.pick(i, l, d * px) ?? null : null) }) : null;
  if (market && gather) gather.guests = market.standing;

  const where = new Map<number, number>();
  const slotOf = (uid: number) => {
    let i = where.get(uid);
    if (i === undefined || F.buf.uid[i] !== uid) {
      where.clear(); for (let k = 0; k < F.buf.count; k++) where.set(F.buf.uid[k]!, k);
      i = where.get(uid);
    }
    return i;
  };
  const track = (uid: number, L: Look, off = false) => {
    let t = tracks.get(uid);
    // A look made again after the crowd's table dropped it is still the same person.
    if (t && keepTo > 0 && t.look !== L && t.look.phase === L.phase && t.look.scale === L.scale) t.look = L;
    if (!t || t.look !== L) {
      const i = slotOf(uid) ?? 0, B = F.buf;
      const x = B.x[i]!, z = B.z[i]!;
      const close = (x - camX) ** 2 + (z - camZ) ** 2 < NEAR * NEAR;
      const led = foot.lead?.(uid), kit = kitFor(uid, L, moodAt(x, z), led !== undefined || B.zone[i] || B.flags[i]! & FLAG.sheltered ? 0 : sun, led ? 3 : 1);
      if (riders?.walks(uid) && !busy(L)) {
        // Eating and drinking are banned in stations.
        if (kit.right !== 'phone') kit.right = kit.armR = undefined;
        if (kit.left === 'takeaway') kit.left = 'kraft';
      }
      t = { uid, look: L, c: null, seen: frame, close, lvl: -1, mix: 0, x, y: B.y[i]!, z, kit, part: null, staged: false, sx: 0, sz: 0 };
      if (off) t.off = casting = true;
      t.c = pickBody(L, x, z, close, SEATED.has(B.clip[i]!), uid, led !== undefined);
      casting = false;
      if (t.c && (kit.left || kit.right) && t.c.worn.carry) { t.c.worn.carry = false; t.c.worn.mask &= ~(1 << P.bag); }
      tracks.set(uid, t);
    }
    return t;
  };
  const put = (o: number, a: number, b: number, c: number, d: number) => { const D = batch.inst; D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; };
  const tint = (o: number, hex: number, k = 1) => { col.setHex(hex).multiplyScalar(k); put(o, col.r, col.g, col.b, 0); };

  /** Gives parties standing near the eye something to do together. */
  const settleAll = () => {
    const B = F.buf, R = plan.dist[2] + 5, list: number[] = [], city = sim()?.city;
    for (let i = 0; i < B.count; i++) {
      if (Math.abs(B.x[i]! - camX) > R || Math.abs(B.z[i]! - camZ) > R || B.fade[i]! < 0.05) continue;
      if (riders?.has(B.uid[i]!)) continue;
      if (!IDLE[B.clip[i]!] || B.body[i] === BODY.child || foot.lead?.(B.uid[i]!) !== undefined || B.zone[i] || B.act[i] || isLocomotion(B.prevClip[i]!) && B.blend[i]! < 1) continue;
      const t = tracks.get(B.uid[i]!);
      if (t?.staged && (!t.part || Math.abs(t.part.ox - B.x[i]!) + Math.abs(t.part.oz - B.z[i]!) < 0.6)) continue;
      list.push(i);
    }
    const done = new Set<number>();
    for (const i of list) {
      if (done.has(i)) continue;
      done.add(i);
      const m = [i];
      for (let a = 0; a < m.length && m.length < 5; a++) for (const j of list) {
        if (m.length >= 5) break;
        if (!done.has(j) && Math.abs(B.x[m[a]!]! - B.x[j]!) < 1.6 && Math.hypot(B.x[m[a]!]! - B.x[j]!, B.z[m[a]!]! - B.z[j]!) < 1.6) { done.add(j); m.push(j); }
      }
      const ts = m.map((j) => track(B.uid[j]!, F.lookAt!(j)));
      for (const t of ts) { t.staged = true; t.part = null; }
      if (ts.some((t) => !t.c || busy(t.look))) continue;
      const d = Math.hypot(B.x[i]! - camX, B.z[i]! - camZ), hidden = frame - arrived < 4 || (d > 40 && !(keepTo > 0 && ts.some((t) => t.mix > 0 && frame - t.seen < 3))) || !seen(B.x[i]!, B.y[i]!, B.z[i]!) || B.fade[i]! < 0.3;
      const y = B.y[i]!, mood = moodAt(B.x[i]!, B.z[i]!);
      const known = !!G && G.open(B.x[i]!, y, B.z[i]!), rough = grounded && G!.relief.covers(B.x[i]!, y, B.z[i]!);
      const spots = m.map((j) => (rough ? stand(B.uid[j]!) : null)), under = spots[0] ? G!.relief.ground(B.x[i]! + spots[0].tx, B.z[i]! + spots[0].tz) : y, floor = Number.isFinite(under) ? under : y;
      const free = hidden && city ? (x: number, z: number) => {
        if (rough && !(G!.relief.level(x, z) && Math.abs(G!.relief.ground(x, z) - floor) < 0.1)) return false;
        if (grounded && !footings!.vacant(x, z, spots)) return false;
        if (known ? !G!.open(x, y, z) : !city.free(x, z) || Math.abs(city.floor(x, z) - y) > 0.2) return false;
        if (sim()!.blocked(x, y, z) || Math.hypot(x - camX, z - camZ) < 4.5) return false;
        for (let j = 0; j < B.count; j++) if (Math.abs(B.x[j]! - x) < 0.8 && Math.abs(B.z[j]! - z) < 0.8 && !isLocomotion(B.clip[j]!) && !m.includes(j)) return false;
        return true;
      } : null;
      const sc = settle(m.map((j, k) => ({ key: B.uid[j]!, x: B.x[j]! + (spots[k]?.tx ?? 0), z: B.z[j]! + (spots[k]?.tz ?? 0), yaw: B.heading[j]!, clip: IDLE[B.clip[j]!]!, umb: !!(B.flags[j]! & FLAG.umbrella) })), mood, B.flags[i]! & FLAG.sheltered ? 0 : sun, free, hidden && d < 30 ? headingOf(camX - B.x[i]!, camZ - B.z[i]!) : undefined);
      if (!sc) continue;
      sc.roles.forEach((r, k) => {
        const j = m[k]!, t = ts[k]!;
        const s = spots[k];
        if (!free) { r.x = B.x[j]! + (s?.tx ?? 0); r.z = B.z[j]! + (s?.tz ?? 0); }
        else if (s && (s.tx || s.tz)) { s.ax = r.x - B.x[j]!; s.az = r.z - B.z[j]!; }
        t.part = { role: r, baked: bake(r.act, r.flip), clock: sc.clock, ox: B.x[j]!, oz: B.z[j]!, w: hidden ? 1 : 0, live: true, kind: sc.kind };
      });
    }
  };

  const clockOf = (b: Baked, clock: number, key: number) => (b.act.sync ? time + clock : time * (0.9 + 0.2 * rnd(key, 77)) + rnd(key, 78) * 20);

  const level = (d: number, was: number, i: number) => {
    const pieces = batch.bodies[i]!;
    if (F.forceLod >= 0) return Math.min(2, F.forceLod);
    for (let k = 0; k < 3; k++) {
      const h = was >= 0 && was <= k ? 1.12 : 1;
      if (d < plan.dist[k]! * reach * h && per[k]! < plan.max[k]! && batch.tris + pieces[k]!.index.length / 3 <= allow * h) return k;
    }
    // Anyone in reach keeps at least the coarsest body while there is room.
    return d < plan.dist[2] * reach && batch.tris < allow * 1.3 ? 2 : -1;
  };
  /** The distant level for someone the detailed bodies have no place for. */
  const beyond = (d: number, was: number) => {
    if (keepTo <= 0 || d >= keepTo - (was >= 0 ? 2 : 6) || slots.count >= CAP) return -1;
    return d < plan.dist[2] * (was === 3 ? 1.6 : 1.5) ? 3 : 4;
  };

  const prop = (h: Held | undefined, left: boolean, lvl: number, shade: boolean) => {
    if (!h) return;
    const name: Prop = h === 'phoneWide' || h === 'phone' ? 'handset' : h === 'parasol' && lvl > 0 ? 'parasolFar' : h === 'box' && !left ? 'boxR' : h;
    if (lvl > 3 && h !== 'parasol') return;
    if (lvl > 1 && h !== 'parasol' && h !== 'flag' && h !== 'takeaway' && h !== 'kraft' && h !== 'bag') return;
    const p = batch.props.get(name); if (!p) return;
    batch.add(p);
    if (shade && (h === 'parasol' || h === 'takeaway' || h === 'kraft' || h === 'bag')) batch.cast(h === 'parasol' ? batch.props.get('parasolFar')! : p);
  };

  const drawn = { o: 0, shade: false };
  let whose: object | undefined, again = false, clock = 0, paced = false, zoom = 1;
  /** Whether `who` may be drawn with the pose it had. */
  const reuse = (who: object, k: Pick<Pace, 'holds'> | undefined, d: number, moving: boolean, key: number, of: unknown, id: number) =>
    paced && !!k && k.holds(clock, frame, span(d * zoom, moving), key, of, id & 1023) && batch.holds(who);
  /** Writes one figure. */
  const draw = (c: Casting, lvl: number, x: number, y: number, z: number, yaw: number, scale: number, fade: number, xf: number, Z: LightZone, seated: boolean, under: number, d: number, w0 = 0, w1 = 0, w2 = 0, w3 = 0) => {
    const p = people[c.i]!;
    const o = batch.open(again ? null : pose, tuck[0]!, tuck[1]!, whose);
    // These bodies already carry their own posture, so little of the crowd's stoop is added.
    put(o, x, y, z, yaw); put(o + 4, scale, fade, xf, c.gain); put(o + 8, w0, w1, Math.min(w2, p.kind === 'senior' ? 0.05 : 0.015) * 0.6, w3);
    put(o + 12, c.dye[0], c.dye[1], c.dye[2], c.dye[3]); put(o + 16, Z.r, Z.g, Z.b, Z.indoor);
    put(o + 20, Z.skyVis, topLum[c.i]!, p.hem > 0 ? (seated ? -1 : Math.min(0.7, Math.max(0.3, p.hem))) : 0, under);
    const body = lvl > 2 ? levels![c.i]![lvl - 3]! : batch.bodies[c.i]![lvl]!;
    batch.add((save?.on && save.mesh && F.forceLod < 0 && lean?.pick(c.i, lvl, d * px)) || body, body);
    const shade = shadows && lvl < 3 && casters < plan.shadows * (lively ? 1 : 0.4) && d < (lively ? 30 : 20) && fade > 0.5 && Z.indoor < 0.7;
    if (shade) { casters++; batch.cast(batch.bodies[c.i]![2]!); }
    drawn.o = o; drawn.shade = shade; return drawn;
  };
  const widen = (s: number) => { for (let j = 0; j < 3; j++) { pose[(5 + j) * 8 + 4] -= s; pose[(8 + j) * 8 + 4] += s; } };
  const leftOf = (h: Held | undefined, key: number): Held | undefined => (h === 'takeaway' && rnd(key, 90) < 0.35 ? 'kraft' : h);
  const tintL = (h: Held | undefined, key: number) => pick(rnd(key, 91), h === 'kraft' ? KRAFT : h === 'takeaway' ? CARRIERS : BAGS);

  const extraFor = (key: number, mood: Mood, x: number, y: number, z: number, g?: Guest, w?: Walker): Extra | null => {
    let e = extras.get(key);
    if (e) return e;
    const u = (k: number) => rnd(key, 400 + k);
    const style = mood === 'office' ? (u(1) < 0.8 ? 'office' : 'commuter') : mood === 'sight' ? (u(1) < 0.75 ? 'tourist' : 'mixed') : u(1) < 0.45 ? 'tourist' : u(1) < 0.8 ? 'visitor' : 'mixed';
    const look = makeLook(key >>> 0, styleIndex(style), mood !== 'office' && u(2) < 0.12 ? BODY.senior : BODY.adult);
    look.carry = false; look.mask &= ~(1 << P.bag);
    const c = pickBody(look, x, z, true, !!g?.seat);
    if (!c) return null;
    let baked: Baked | null = null, kit: Kit;
    if (g) {
      baked = bake(g.act, g.flip, g.seat / look.scale, g.reach / look.scale);
      const left = leftOf(baked.act.left, key);
      kit = { right: baked.act.right, left, tintR: pick(u(3), baked.act.right === 'flag' ? FLAGS : PARASOLS), tintL: tintL(left, key) };
    } else {
      kit = kitFor(key, look, mood, w!.covered || (w!.pair && !w!.lead) ? 0 : sun, bustle ? 2.4 : 1.6);
    }
    e = { c, look, kit, baked, lvl: -1, g, w, x, y, z, d: 0, fade: 1 };
    extras.set(key, e);
    return e;
  };

  const host2: Host = { ready: () => active && batch.proven && lively && !!gather, reach: () => plan.dist[2], list: [], gather };
  hosts.set(ctx, host2);

  let next = 0;
  const gatherExtras = () => {
    next = 0;
    const s = sim(), city = s?.city;
    if (!gather || !city || !lively || F.frame.indoor > 0.5) return;
    const dt = Math.min(F.frame.dt, 0.1);
    if (gather.follow(city, F.buf, camX, camZ, share * plan.extra, sun, dt, seen)) extras.clear();
    queue.length = 0;
    const far = plan.dist[2];
    const add = (key: number, mood: Mood, x: number, y: number, z: number, fade: number, g?: Guest, w?: Walker) => {
      const d = Math.hypot(x - camX, y + 0.9 - camY, z - camZ);
      if (d > far || fade <= 0.01 || (d > 4 && !seen(x, y, z))) return;
      fade *= Math.min(1, (far - d) / 6);
      if (d < 16) fade *= F.focus ? crowdFocusFade(x, y, z, false, key >>> 0) : camY < y + 2.2 ? Math.min(1, Math.max(0, (Math.hypot(x - camX, z - camZ) - 0.8) / 0.6)) : 1;
      if (fade <= 0.01) return;
      const e = extraFor(key, mood, x, y, z, g, w); if (!e) return;
      e.g = g; e.w = w; e.x = x; e.y = y; e.z = z; e.d = d; e.fade = fade; queue.push(e);
    };
    foot.standing.length = 0;
    for (const p of gather.parties.values()) if (p.fade > 0.01) {
      const k = dusk.left(p.key, p.x, p.guests[0]!.y, p.z, true);
      if (k <= 0) continue;
      for (const g of p.guests) foot.standing.push(g.x, g.z);
      if (Math.abs(p.x - camX) < far + 5 && Math.abs(p.z - camZ) < far + 5) for (const g of p.guests) add(g.key, g.mood, g.x, g.y, g.z, p.fade * k, g);
    }
    for (const w of gather.walkers) { const k = dusk.left(w.lead ? w.key : (w.key - 7919) | 0, w.x, w.y, w.z, false); if (k > 0) add(w.key, w.mood, w.x, w.y, w.z, w.fade * k, undefined, w); }
    for (const g of host2.list) { const k = dusk.left(g.key, g.x, g.y, g.z, true); if (k > 0) add(g.key, g.mood, g.x, g.y, g.z, g.fade * k, g); }
    queue.sort((a, b) => a.d - b.d);
  };
  /** Draws the extras nearer than `upTo`, so they share detail with everyone else by distance. */
  const drawExtras = (upTo: number) => {
    while (next < queue.length && queue[next]!.d <= upTo) {
      const e = queue[next++]!;
      const p = people[e.c.i]!, lvl = level(e.d, e.lvl, e.c.i);
      e.lvl = lvl;
      if (lvl < 0 || !batch.fits(batch.bodies[e.c.i]![lvl]!)) continue;
      per[lvl]!++;
      const scale = e.look.scale, K = e.kit;
      let yaw: number, under = 0;
      const id = (e.g ?? e.w)!.key;
      again = reuse(e, e.pace, e.d, !e.g, 0, null, id);
      if (again) e.pace!.frame = frame; else (e.pace ??= new Pace()).stamp(clock, frame, 0, null);
      if (e.g) {
        const g = e.g; yaw = g.yaw;
        if (g.under) under = 0.7;
        if (!again) {
          sample(e.baked!, clockOf(e.baked!, g.clock, g.key), pose, tuck);
          widen(p.shoulder); hold(pose, K.right, K.left, g.tilt);
          if (g.bag && !K.left) { pose.set([0, 0, 0, 1, 0.45 / scale, g.seat / scale, 0.05, 0], 160); }
        }
      } else if (again) yaw = e.w!.yaw;
      else {
        const w = e.w!; yaw = w.yaw;
        const kind = gaitFor(CLIP.walk, e.c.worn), L = cycleLength(kind, w.pace, scale, 1);
        rec.fill(0);
        gaitRows(host.bank, kind, (w.travel / L + e.look.phase) % 1, L / scale, rec, 8);
        rec[11] = 1; rec[14] = 1; rec[23] = p.shoulder;
        if (w.pair) rec[16] = (w.lead ? -0.35 : 0.35) * Math.max(0, Math.sin(time * 0.5 + (w.key & 255)));
        solver.solve(rec, 0, pose);
        straighten(pose, p.kind === 'senior' ? 0.4 : 0.8);
        tuck[0] = solver.hands[0]!; tuck[1] = solver.hands[1]!;
        if (K.armR) { carry(K.armR, pose); tuck[1] = 0; }
        if (K.armL) { carry(K.armL, pose); tuck[0] = 0; }
        hold(pose, K.right, K.left);
      }
      if (K.right === 'parasol') under = 1;
      whose = e;
      const { o, shade } = draw(e.c, lvl, e.x, e.y, e.z, yaw, scale, e.fade, 0, F.buf.zones[0] ?? OUT, !!e.g?.seat, under, e.d, 0, 0, e.g?.seat ? 0 : e.look.stoop);
      if (K.right) { tint(o + 28, K.tintR); prop(K.right, false, lvl, shade); }
      if (K.left) { tint(o + 24, K.tintL); prop(K.left, true, lvl, shade); }
      else if (e.g?.bag && lvl < 2) { tint(o + 24, K.tintL); batch.add(batch.props.get('ground')!); }
      if (e.d < 22) { if (again) batch.bones(o, pose); feet.add(pose, e.x, e.y, e.z, yaw, scale, e.fade * 0.9, true, 0); }
      again = false;
    }
  };

  const api = {
    enabled: true, snap: false, fallback: ask,
    get active() { return active; },
    stats: () => {
      const acts: Record<string, number> = {};
      for (const t of shown) if (t.part?.live) acts[t.part.kind] = (acts[t.part.kind] ?? 0) + 1;
      let n = 0;
      for (const e of queue) if (e.lvl >= 0) { n++; const k = '+' + (e.g?.kind ?? 'walk'); acts[k] = (acts[k] ?? 0) + 1; }
      return { bodies: people.length, figures: batch.n, offered, extra: n, triangles: batch.drawn, perLod: per.slice(0, 3), textureMB: +((A.bytes + M.bytes) / 1048576).toFixed(2), format: A.format,
        geometryMB: +(batch.bytes / 1048576).toFixed(2), downloadMB, cpuMs: +cpu.toFixed(3), proven: batch.proven, broken: batch.broken, acts };
    },
    list: () => [...shown.concat(keptTracks()).map((t) => ({ uid: t.uid, id: people[t.c!.i]!.id, x: t.x, y: t.y, z: t.z, lvl: t.lvl, act: t.part?.live ? (t.part.ride?.act ?? t.part.role.act) as string : '' })),
      ...queue.filter((e) => e.lvl >= 0).map((e) => ({ uid: -1, id: people[e.c.i]!.id, x: e.x, y: e.y, z: e.z, lvl: e.lvl, act: (e.g?.act ?? 'walk') as string }))],
    look: setLook, tune: [LOOK.value, LOOK2.value],
    reset: () => { market?.reset(); slots.clear(); gather?.reset(); extras.clear(); tracks.clear(); footings?.clear(); riders?.clear(); arrived = frame; },
    plan: (p: Partial<Plan>) => { plan = { ...plan, ...p }; },
  };
  (globalThis as { __pedfit?: unknown }).__pedfit = api;
  const keptTracks = () => { const o: Track[] = []; slots.each((s) => { if (s.who) o.push(s.who); }); return o; };
  initKeep(q, () => ({ figures: slots.count, triangles: slots.tris, to: keepTo }));

  return {
    get maxLod() { return active ? 2 : other?.maxLod ?? 1; },
    get ownShadow() { return active ? true : !!other?.ownShadow; },
    get keepTo() { return keepTo; },
    keep(uid, i, d) {
      if (d < plan.dist[2] || d >= keepTo - 2) return false;
      const s = slots.find(uid, i);
      if (!s || s.seen < slots.frame - 1) return false;
      const B = F.buf, clip = B.clip[i]!;
      if (s.key !== clip * 2 + (B.flags[i]! & FLAG.umbrella ? 1 : 0)) return false;
      if (dusk.on && (over(uid) || back(uid) > 0)) return false;
      if (slots.frame >= s.due && (poses > 0 || !s.due)) { poses--; return false; }
      const t = s.who!;
      t.seen = frame;
      const g = grounded && !s.seated ? stand(uid) : null;
      if (g) slots.move(s, B.x[i]! + g.dx, B.y[i]! + g.lift, B.z[i]! + g.dz, B.heading[i]!, B.fade[i]!);
      else slots.move(s, B.x[i]!, B.y[i]!, B.z[i]!, B.heading[i]!, B.fade[i]!);
      const D = batch.inst; t.x = D[s.at]!; t.y = D[s.at + 1]!; t.z = D[s.at + 2]!;
      return true;
    },
    assign: (L) => (active ? null : other?.assign?.(L) ?? null),
    begin(f) {
      F = f; frame++; t0 = performance.now();
      const day = dusk.begin(always || env.night < (active ? 0.6 : 0.45), f.frame, f.buf, env.night, always || f.race || !!f.frame.race, api.enabled && !batch.broken);
      const was = active;
      active = day && api.enabled && !batch.broken;
      foot.on = active; if (!active) foot.standing.length = 0;
      if (active && !was) { since = frame; if (other) { other.begin(f); other.end(); } }
      if (batch.proven && !proven) { proven = true; since = frame; }
      if ((!active || dusk.late) && !asked) void ask();
      beside = active && dusk.late ? other : null; beside?.begin(f);
      shown.length = 0; queue.length = 0; next = 0;
      const cam = f.frame.camera, e = cam.matrixWorld.elements;
      batch.begin(e[12]!, e[13]!, e[14]!); feet.begin(); per.fill(0); offered = 0; casters = 0;
      last = slots.count; slots.begin(); keepTo = 0;
      if (!active) { market?.begin(f, null); other?.begin(f); return; }
      if (!(Math.hypot(e[12]! - camX, e[14]! - camZ) < 40)) { tracks.clear(); footings?.clear(); slots.clear(); arrived = frame; }
      camX = e[12]!; camY = e[13]!; camZ = e[14]!;
      const race = f.race || !!f.frame.race;
      allow = plan.tris * (race ? 0.5 : 1); reach = race ? 0.6 : 1;
      if ((frame & 255) === 0) for (const [k, t] of tracks) if (frame - t.seen > 900) tracks.delete(k);
      time = f.frame.time % 3600;
      clock += f.frame.dt; paced = f.frame.dt > 0 && f.frame.dt < 0.1 && !api.snap && f.forceLod < 0;
      zoom = Math.min(1, Math.tan((f.frame.camera.fov * Math.PI) / 360) / 0.52);
      if (lean) { px = pixelReach(f.frame.camera.fov, ctx.renderer.domElement.height); lean.frame(); }
      sun = f.frame.rain > 0.1 ? 0 : Math.min(1, Math.max(0, (env.lightDir.y - 0.35) / 0.3)) * (1 - Math.min(1, env.overcast * 1.5));
      lively = !race;
      if (keep.on && levels && lively && batch.proven && f.frame.indoor < 0.5 && f.forceLod < 0) {
        keepTo = plan.dist[2] * keep.reach;
        poses = allowance = keep.poses; casts = frame - arrived < 6 || frame - since < 6 || f.frame.dt === 0 ? Infinity : keep.casts;
      }
      grounded = lively && !!G && G.relief.near(camX, camZ, 60);
      frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      riders?.begin(lively ? commuterParts.get(ctx) : undefined);
      if (grounded) { G!.relief.ex = camX; G!.relief.ez = camZ; ground(); }
      if (lively && f.lookAt && batch.proven && (frame - arrived < 4 || (scan -= f.frame.dt) <= 0)) { scan = 0.4; settleAll(); }
      if (batch.proven) gatherExtras();
      market?.begin(f, batch.proven && lively ? { dist: plan.dist, tris: plan.tris * 0.6, shadows: shadows ? plan.shadows * 0.6 : 0, extra: plan.extra } : null);
    },
    dress(uid, L, d, fresh) {
      if (!active) return other?.dress?.(uid, L, d, fresh) ?? null;
      if (back(uid) >= 1) return beside?.dress?.(uid, L, d, fresh) ?? null;
      if (d > plan.dist[2] * reach + 10) {
        const t = tracks.get(uid);
        if (t || d >= keepTo - 6 || casts <= 0 || slots.count >= CAP) return t?.c?.worn ?? null;
        casts--;
        return track(uid, L, true).c?.worn ?? null;
      }
      const t = track(uid, L);
      t.off = false;
      return t.c?.worn ?? null;
    },
    adjust(g: SeamFigure) {
      if (!active) { other?.adjust?.(g); return; }
      if (back(g.uid) >= 1) { beside?.adjust?.(g); return; }
      if (!grounded || g.seated) return;
      if (g.lod > 2 && keepTo > 0 && !tracks.get(g.uid)?.c) return;
      const f = stand(g.uid); if (!f) return;
      const I = g.inst, a = g.at;
      I[a] += f.dx; I[a + 1] += f.lift; I[a + 2] += f.dz;
    },
    offer(g: SeamFigure) {
      if (!active) return other ? other.offer(g) : -1;
      offered++;
      if (next < queue.length) drawExtras(g.dist);
      const out = back(g.uid);
      if (out >= 1) return beside && (g.lod <= (beside.maxLod ?? 1) || (g.lod < 3 && beside.dress?.(g.uid, g.look, g.dist, false))) ? beside.offer(g) : -1;
      const night = dusk.on ? over(g.uid) : 0;
      if (keepTo > 0 && g.dist > plan.dist[2] + 10 && !tracks.has(g.uid)) return night ? 0 : -1;
      const t = track(g.uid, g.look);
      if (!t.c) return night ? 0 : -1;
      const I = g.inst, a = g.at, dt = F.frame.dt, B = F.buf;
      const fresh = g.fresh || frame - t.seen > 2 || dt > 1 || frame - since < 3;
      if (!t.close && g.dist < NEAR) {
        t.close = true;
        // Someone coming into view takes another body when a nearer person already wears theirs, or theirs suits the distance.
        let swap = fresh && held[t.c.i]! > 1;
        if (fresh && !swap) for (const o of tracks.values()) {
          if (o !== t && o.close && o.c?.i === t.c.i && frame - o.seen < 90) { swap = true; break; }
        }
        if (swap) {
          t.c = pickBody(g.look, t.x, t.z, true, g.seated, g.uid);
          if (t.c && (t.kit.left || t.kit.right) && t.c.worn.carry) { t.c.worn.carry = false; t.c.worn.mask &= ~(1 << P.bag); }
        }
      } else if (t.close && g.dist > NEAR + 10) t.close = false;
      const c = t.c!;
      t.seen = frame; t.x = I[a]!; t.y = I[a + 1]!; t.z = I[a + 2]!;
      const pieces = batch.bodies[c.i]!;
      const ok = batch.proven && !LEFT.has(g.clip);
      let lvl = ok ? level(g.dist, t.mix > 0 ? t.lvl : -1, c.i) : -1;
      if (lvl < 0 && ok && keepTo > 0) lvl = beyond(g.dist, t.mix > 0 ? t.lvl : -1);
      const snap = fresh || api.snap || F.forceLod >= 0 || dt === 0;
      if (lvl >= 0) { t.mix = snap ? 1 : Math.min(1, t.mix + dt / HAND); t.lvl = lvl; per[lvl]!++; }
      else {
        t.mix = snap || !ok ? 0 : Math.max(0, t.mix - dt / HAND);
        if (t.mix <= 0) { t.lvl = -1; return night ? 0 : -1; }
      }
      const away = t.lvl > 2 ? slots.open(g.uid, g.slot, t) : null;
      if (t.lvl > 2 ? !away : !batch.fits(pieces[t.lvl]!)) { t.mix = 0; t.lvl = -1; return night ? 0 : -1; }
      const p = people[c.i]!, K = t.kit;

      // Commuters take the part laid out for them.
      const ride = riders?.get(g.uid);
      if (ride && !g.umbrella) {
        const r = riders!.of(ride, c.i, g.look, I[a + 4]! * Math.min(1.03, Math.max(0.97, 1.7 / p.height)));
        if (t.part?.ride !== r || !t.part.live) {
          t.part = { role: { x: B.x[g.slot]!, z: B.z[g.slot]!, yaw: B.heading[g.slot]!, act: 'phone', flip: false }, baked: r.baked, clock: 0, ox: B.x[g.slot]!, oz: B.z[g.slot]!,
            w: snap || t.part || g.seated || r.seated ? 1 : 0, live: true, kind: 'commute', ride: r };
        }
        t.staged = true;
      } else if (t.part?.ride) { t.part.live = false; t.staged = false; if (t.part.ride.seated) t.part = null; }
      // A part in a scene lasts while its player stays put.
      let part = t.part;
      const led = foot.lead?.(g.uid);
      if (led !== undefined) {
        if (led && led in ACTS) { if (!part) part = t.part = { role: { x: B.x[g.slot]!, z: B.z[g.slot]!, yaw: I[a + 3]!, act: led as ActName, flip: rnd(g.uid, 3) < 0.5 }, baked: bake(led as ActName, rnd(g.uid, 3) < 0.5), clock: rnd(g.uid, 4) * 9, ox: B.x[g.slot]!, oz: B.z[g.slot]!, w: 1, live: true, kind: 'dine' }; }
        else part = t.part = null;
        t.staged = false;
      }
      if (t.staged && !part?.ride && (!IDLE[g.clip] || !lively)) { t.staged = false; if (part) part.live = false; }
      if (part) {
        if (part.live && Math.abs(part.ox - B.x[g.slot]!) + Math.abs(part.oz - B.z[g.slot]!) > 0.6) { part.live = false; t.staged = false; }
        part.w = part.live ? (snap && part.w > 0 ? 1 : Math.min(1, part.w + dt * 1.5)) : snap ? 0 : Math.max(0, part.w - dt * 1.5);
        if (!part.live && part.w <= 0) part = t.part = null;
      }
      const acting = !!part && part.w >= 1;

      let right: Held | undefined, left: Held | undefined, stockProp = g.umbrella ? null : propOf(g.prop);
      const walking = lively && g.clip === CLIP.walk && !g.umbrella && led !== '';
      const sh = I[a + 23]!, holdL = I[a + 21]!;
      const steady = !away && !snap && t.mix >= 1 && led === undefined && (part ? acting && part.live : B.blend[g.slot]! >= 1);
      const pkey = g.clip * 32 + (g.umbrella ? 16 : 0) + (g.prop & 15);
      again = steady && reuse(t, t.pace, g.dist, isLocomotion(g.clip), pkey, part ?? c, g.uid);
      const kept = (t.pace ??= new Pace());
      if (again) { kept.frame = frame; right = kept.right as Held | undefined; left = kept.left as Held | undefined; stockProp = kept.stock as PropKind | null; }
      else if (!acting) {
        I[a + 23] = p.shoulder; if (!c.worn.carry) I[a + 21] = 0;
        solver.solve(I, a, pose);
        I[a + 23] = sh; I[a + 21] = holdL;
        // Walkers carry themselves upright; someone reading a phone keeps their lean.
        const now = g.clip === CLIP.walk ? 1 : 0, was = B.prevClip[g.slot] === CLIP.walk ? 1 : 0, up = was + (now - was) * Math.min(1, B.blend[g.slot]!);
        if (up > 0 && I[a + 20]! <= 0 && led !== '') straighten(pose, up * (p.kind === 'senior' ? 0.4 : 0.8));
        tuck[0] = solver.hands[0]!; tuck[1] = solver.hands[1]!;
        if (g.umbrella) right = 'parasol';
        else if (walking && !stockProp) {
          const w = B.blend[g.slot]!;
          if (K.armR) { carry(K.armR, pose, w); tuck[1] = 0; if (w > 0.5) right = K.right; }
        }
        if (walking && K.armL) { const w = B.blend[g.slot]!; carry(K.armL, pose, w); tuck[0] = 0; if (w > 0.5) left = K.left; }
        if ((right && right !== 'parasol') || left) hold(pose, right === 'parasol' ? undefined : right, left);
      }
      let x = t.x, y = t.y, z = t.z, yaw = I[a + 3]!;
      if (gather && lively && !g.seated && g.dist < 30 && !part && led !== '') {
        // Passers-by step out from ledges and around anyone resting on them.
        let [ox, oz] = gather.ledges.clear(x, t.y, z) as [number, number];
        const by = market && isLocomotion(g.clip) ? market.clear(x, t.y, z, yaw) : null;
        if (by) { ox += by[0]!; oz += by[1]!; }
        const k = snap ? 1 : Math.min(1, dt * 5);
        t.sx += (ox - t.sx) * k; t.sz += (oz - t.sz) * k;
        x += t.sx; z += t.sz;
      }
      if (part) {
        const r = part.role, w = part.w * part.w * (3 - 2 * part.w), tk = tuck2;
        const dst = acting ? pose : blend;
        if (!again) {
          if (part.ride) riders!.pose(part.ride, time, dst, tk);
          else sample(part.baked, clockOf(part.baked, part.clock, t.uid), dst, tk);
          if (acting) { if (!part.ride) widen(p.shoulder); tuck[0] = tk[0]!; tuck[1] = tk[1]!; }
          else for (let k = 0; k < 19; k++) blendBone(pose, k, dst, k * 8, w);
        }
        const f = grounded ? stand(t.uid) : null;
        // Someone still stepping out of an obstacle takes their part along.
        if (!(f?.still && Math.abs(r.x - part.ox - f.tx) + Math.abs(r.z - part.oz - f.tz) < 0.01)) { x += (r.x - part.ox - (f?.dx ?? 0)) * w; z += (r.z - part.oz - (f?.dz ?? 0)) * w; }
        yaw += wrap(r.yaw - yaw) * w;
        if (f) { const l = G!.relief.lift(r.x, r.z, f.y); if (l === l) y += (l - f.lift) * w; }
        if (again) { /* What is held stays as it was. */ }
        else if (part.ride) { if (w > 0.5) { stockProp = null; if (!acting) pose.set(dst.subarray(152, 176), 152); } }
        else if (w > 0.5) {
          right = part.baked.act.right; left = leftOf(part.baked.act.left, t.uid); stockProp = null;
          hold(pose, right, left, r.tilt);
        }
      }
      // Keep the crowd's stature, so feet stay planted.
      const scale = led === '' ? I[a + 4]! : I[a + 4]! * Math.min(1.03, Math.max(0.97, 1.7 / p.height));
      const mix = Math.min(t.mix, 1 - out);
      const xf = night ? -night : mix < 1 ? Math.max(0.02, Math.min(0.98, mix)) : 0;
      if (xf && !night) g.handover = -xf;
      const Z = B.zones[I[a + 24]!] ?? B.zones[0]!;
      const before = batch.tris, keep = acting ? 0 : 1;
      const R = part?.ride && part.w > 0.5 ? part.ride : null;
      if (away) { batch.into = away.row; batch.sink = slots; }
      whose = t;
      if (!again) { if (steady) { kept.stamp(clock, frame, pkey, part ?? c); kept.right = right; kept.left = left; kept.stock = stockProp; } else kept.frame = -9; }
      const { o, shade } = draw(c, t.lvl, x, y, z, yaw, scale, I[a + 7]!, xf, Z, R ? R.seated : g.seated, right === 'parasol' ? 1 : 0, g.dist, I[a + 17]! * keep, I[a + 18]! * keep, R?.seated ? 0 : I[a + 19]!, R ? R.lift : I[a + 15]! * keep);
      if (R) {
        const add = (n: string | undefined, cast = false) => { const q = n ? batch.props.get(n) : undefined; if (q) { batch.add(q); if (cast && shade) batch.cast(q); } };
        tint(o + 24, R.tintL); tint(o + 28, R.tintR);
        if (t.lvl < 2) add(R.right);
        add(R.left, true);
        if (R.worn && (t.lvl < 2 || R.worn.far)) add(t.lvl > 1 ? R.worn.far : R.worn.name, true);
        if (t.lvl < 2) add(R.worn?.straps);
      }
      if (right) { tint(o + 28, g.umbrella ? g.look.umbrella : K.tintR); prop(right, false, t.lvl, shade); }
      else if (stockProp) { const sp = batch.props.get(stockProp); if (sp) { if (stockProp === 'lapBag') tint(o + 24, g.look.bag, 0.8); batch.add(sp); } }
      if (left) { tint(o + 24, part ? tintL(left, t.uid) : K.tintL); prop(left, true, t.lvl, shade); }
      else if (!part && c.worn.carry && I[a + 6]! & (1 << P.bag)) { tint(o + 24, g.look.bag, 0.8); prop('bag', true, t.lvl, shade); }
      if (g.dist < 16 && Math.abs(I[a + 18]!) < 0.08) {
        const roof = (B.flags[g.slot]! & FLAG.sheltered) ? Math.max(Z.indoor, 0.5) : Z.indoor;
        if (again) batch.bones(o, pose);
        feet.add(pose, x, y, z, yaw, scale, I[a + 7]! * t.mix * 0.8, roof > 0.5 || !!part, roof);
      }
      again = false;
      t.x = x; t.y = y; t.z = z;
      if (away) {
        batch.into = -1; batch.sink = null; slots.close();
        const on = grounded && !g.seated ? stand(g.uid) : null;
        away.seated = g.seated;
        away.ox = x - B.x[g.slot]! - (on?.dx ?? 0); away.oy = y - B.y[g.slot]! - (on?.lift ?? 0); away.oz = z - B.z[g.slot]! - (on?.dz ?? 0);
        away.fixed = !!part; away.yaw = Math.fround(yaw);
        away.key = g.clip * 2 + (B.flags[g.slot]! & FLAG.umbrella ? 1 : 0);
        // Fades and blends are followed every frame.
        const steady = !xf && t.mix >= 1 && (!part || acting) && B.blend[g.slot]! >= 1;
        // In a large crowd everyone waits a little longer, so that each gets a turn.
        const n = Math.ceil(lasts(g.dist, plan.dist[2], isLocomotion(g.clip)) * Math.max(1, last / (allowance * 12)));
        away.due = steady ? slots.frame + n - ((slots.frame + g.uid) % n) : 0;
        return 0;
      }
      shown.push(t);
      // Most of these triangles come on top of the crowd's allowance, so nobody further off is dropped.
      return Math.round((batch.tris - before) * 0.2);
    },
    end() {
      if (active && batch.proven) drawExtras(Infinity);
      const n = (market?.end() ?? 0) + batch.end() + feet.end() + slots.end();
      dusk.end();
      cpu += (performance.now() - t0 - cpu) * 0.1;
      return n + (active ? beside?.end() ?? 0 : other?.end() ?? 0);
    },
    setQuality(s: QualitySettings) { plan = PLANS[budgetTier(s)]; shadows = s.shadows; other?.setQuality(s); },
    dispose() { gone = true; if (hosts.get(ctx) === host2) hosts.delete(ctx); market?.dispose(); dusk.dispose(); slots.dispose(); foot.on = false; foot.standing.length = 0; batch.dispose(); feet.dispose(); A.tex.dispose(); M.tex.dispose(); other?.dispose(); tracks.clear(); extras.clear(); },
  };
}
