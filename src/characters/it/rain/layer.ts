/** Draws pedestrians and race spectators in the rain as fitted 3D bodies with umbrellas and rainwear, or waiting under cover. */
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { QualitySettings } from '../../../core/quality';
import { budgetTier, type BudgetTier } from '../../../perf/budgets';
import { gaitFor, gaitRows } from '../../../world/crowds/people/anim';
import { crowdFocusFade } from '../../../world/crowds/people/focus';
import { cycleLength } from '../../../world/crowds/people/gait';
import { makeLook, type Look } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import { BODY, CLIP, FLAG, isLocomotion, styleIndex, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats, type LightZone } from '../../../world/crowds/shared/contract';
import { regionProfile } from '../../../world/crowds/sim/city';
import { crowdHosts, crowdRenderers } from '../../../world/crowds/sim/host';
import { P as PROFILE } from '../../../world/crowds/sim/profiles';
import { FootShadows } from '../../runtime/contact';
import { POSE_SIZE, PoseSolver } from '../../runtime/pose';
import { INST, type SeamFigure, type SeamFrame, type SeamHost } from '../../shared/seam';
import { WANT, want } from '../../trial/r2/cast';
import { loadAtlas } from '../../trial/r2/textures';
import { bake as bakeDry, blendBone, sample, type ActName } from '../pedfit/acts';
import { busy, candidates, cast, castable, kindOf, neutral, shy, willing, type Casting } from '../pedfit/cast';
import { decode, PACK, type Manifest } from '../pedfit/format';
import { Grounds, type GroundsManifest } from '../pedfit/grounds';
import { straighten, tailor } from '../pedfit/posture';
import { Footings } from '../pedfit/spacing';
import { placeAt, rnd, type Mood } from '../pedfit/scenes';
import { ACTS, bake, carry, hold, turnHead, type Hold, type Loop, type RainActName } from './acts';
import { Batch, type PieceName } from './batch';
import { Roster, stir } from './fans';
import { Gather, type Amounts, type Guest, type Role, type Walker } from './gather';
import type { GearName, Wear } from './gear';
import { alone, fanActs, outfit, together, type DryAct, type Mix, type Outfit } from './outfit';
import { CoverScene } from './scene';
import { ROW } from './shader';

interface Plan { dist: [number, number, number]; max: [number, number, number]; tris: number; fans: number; extra: number }
const PLANS: Record<BudgetTier, Plan> = {
  low: { dist: [6, 14, 30], max: [6, 16, 50], tris: 60000, fans: 30, extra: 0.4 },
  medium: { dist: [12, 26, 55], max: [18, 50, 200], tris: 220000, fans: 70, extra: 1 },
  high: { dist: [15, 32, 65], max: [26, 70, 260], tris: 280000, fans: 85, extra: 1 },
  ultra: { dist: [18, 38, 75], max: [34, 90, 320], tris: 340000, fans: 100, extra: 1 },
  cinematic: { dist: [24, 46, 85], max: [48, 110, 380], tris: 420000, fans: 110, extra: 1 },
};

export interface Tune extends Amounts {
  /** gain, saturation, form, gloss | fill, wet darkening, light through canopies, occlusion */
  look: number[];
  coat: number; bare: number; bright: number;
  /** The same for spectators, the share of them that cheer, and the share left with the umbrella they came with. */
  fanCoat: number; fanBright: number; lively: number; keep: number;
  /** Whether spectators are dressed too. */
  fans: boolean;
}
const BASE: Tune = { look: [1.05, 1.0, 1.0, 1.0, 1.0, 1.0, 0.6, 1.2], shelter: 28, walk: 2.2, stand: 1.5, hurry: 0.05, share: 1, coat: 0.12, bare: 0.02, bright: 0.25, fanCoat: 0.3, fanBright: 0.5, lively: 0.5, keep: 0, fans: false };
export const LOOKS: Record<string, Partial<Tune>> = {
  base: {},
  all: { fans: true },
  bright: { coat: 0.2, bright: 0.4, fanBright: 0.35 },
  dark: { fanCoat: 0.2, fanBright: 0.2, lively: 0.3 },
  coats: { coat: 0.32, bright: 0.4, fanCoat: 0.45, fanBright: 0.35, keep: 0.6 },
};

const IDLE = new Set<number>([CLIP.stand, CLIP.wait, CLIP.queue, CLIP.look, CLIP.watch, CLIP.talk, CLIP.photo, CLIP.selfie, CLIP.phone, CLIP.cheer, CLIP.clap, CLIP.browse, CLIP.drinkStand]);
const SEATED = new Set<number>([CLIP.sit, CLIP.eat, CLIP.drink, CLIP.sitphone, CLIP.sitCheer, CLIP.kneel]);
const HAND = 0.4;
const OUT: LightZone = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 };
const col = new THREE.Color();

interface Fig { key: number; c: Casting; look: Look; o: Outfit; lvl: number; x: number; y: number; z: number; loop: Loop | null; act: string; clock: number; dry: boolean }
interface Track extends Fig { src: Look; seen: number; mix: number; ox: number; oz: number; worn: Look }
interface Extra extends Fig { g?: Guest; w?: Walker; d: number; fade: number }
interface Fan extends Fig { hot: Loop; heat: number; keen: number; seen: number; yaw: number; look2: number; row: Float32Array | null; at: number; d: number; slot: number; fade: number }

const loopOf = (a: RainActName | DryAct, flip: boolean): Loop => (a in ACTS ? bake(a as RainActName, flip) : bakeDry(a as ActName, flip));

export interface RainLayer {
  readonly broken: boolean;
  begin(f: SeamFrame): void;
  dress(uid: number, L: Look, d: number): Look | null;
  adjust(g: SeamFigure): void;
  offer(g: SeamFigure): number;
  end(): number;
  /** Stops drawing. */
  rest(): void;
  setQuality(s: QualitySettings): void;
  dispose(): void;
}

export async function createRain(host: SeamHost): Promise<RainLayer | null> {
  const { ctx } = host, q = ctx.params?.raw;
  const man = await assetIO.tryJson<Manifest>(`${PACK}/pedfit.json`);
  if (!man || man.v !== 1 || !man.people?.length) return null;
  const [bin, alb, msk] = await Promise.all(['pedfit.bin', 'pedfit.webp', 'mask.webp'].map((f) => assetIO.read(`${PACK}/${f}`)));
  const grounds = assetIO.tryJson<GroundsManifest>(`${PACK}/grounds.json`).then(async (m) => (m ? Grounds.load(m, await assetIO.read(`${PACK}/grounds.bin`)) : null)).catch(() => null);
  const [geo, A, M, G] = await Promise.all([decode(man, bin!), loadAtlas(ctx.renderer, alb!, true, false), loadAtlas(ctx.renderer, msk!, false, false), grounds]);
  const people = man.people;
  tailor(man, geo);
  const held = people.map(shy), topLum = people.map((p) => 0.2126 * p.topLin[0] + 0.7152 * p.topLin[1] + 0.0722 * p.topLin[2]);
  let plan = PLANS[ctx.quality ? budgetTier(ctx.quality) : 'medium'];
  const batch = new Batch(man, geo, A.tex, M.tex, 520, 480000), feet = new FootShadows(160);
  feet.mesh.matrixAutoUpdate = false;
  host.root.add(batch.mesh, feet.mesh);

  const solver = new PoseSolver(host.bank), pose = new Float32Array(POSE_SIZE), blend = new Float32Array(POSE_SIZE), tuck = [0, 0], tuck2 = [0, 0], rec = new Float32Array(INST);
  const tracks = new Map<number, Track>(), extras = new Map<number, Extra>(), fans = new Map<number, Fan | null>();
  const queue: (Extra | Fan)[] = [], per = [0, 0, 0];
  let F: SeamFrame, frame = 0, camX = NaN, camY = 0, camZ = NaN, cpu = 0, t0 = 0, spent = 0, time = 0, next = 0, arrived = 0, race = false, since = 0, live = false;
  let T: Tune = { ...BASE };

  const sim = () => crowdHosts.get(ctx)?.sim;
  const moodAt = (x: number, z: number): Mood => {
    const p = gather.placeOf(x, z) ?? placeAt(x, z); if (p) return p.mood;
    const r = regionProfile(x, z);
    return r === PROFILE.office ? 'office' : r === PROFILE.tourist ? 'sight' : 'street';
  };
  const gather: Gather = new Gather(G, (x, y, z) => !!sim()?.blocked(x, y, z), moodAt);
  const cover = ctx.cityRoot ? new CoverScene(ctx.cityRoot) : null;
  const roster = new Roster(ctx);
  const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.6);
  const seen = (x: number, y: number, z: number) => { ball.center.set(x, y + 1.1, z); return frustum.intersectsSphere(ball); };
  const reset = () => { gather.reset(); extras.clear(); tracks.clear(); fans.clear(); footings?.clear(); arrived = frame; };
  const tune = (o: Partial<Tune> | string = {}) => {
    T = { ...BASE, ...(typeof o === 'string' ? LOOKS[o] ?? {} : o) };
    batch.look.value.fromArray(T.look, 0); batch.look2.value.fromArray(T.look, 4);
    reset();
  };
  const footings = G && new Footings(G.relief);
  tune(q?.get('rainfolk') ?? 'base');

  // ---- casting
  const used = new Float32Array(people.length);
  const pickBody = (L: Look, x: number, z: number, near: Iterable<Fig | null>, coat = false): Casting | null => {
    used.fill(0);
    const front = (x - camX) ** 2 + (z - camZ) ** 2 < 12 * 12;
    if (front) used.set(held);
    let grey = 0;
    for (const t of near) {
      if (!t) continue;
      const d2 = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d2 > 900) continue;
      used[t.c.i]! += d2 < 64 ? 4 : d2 < 200 ? 2 : 0.5;
      if (d2 < 36 && neutral(t.c.worn.top)) grey++;
    }
    const c = candidates(people, L, (i) => used[i]!);
    if (!c.length) return null;
    // Rainwear goes on a body it fits.
    const i = coat ? c.find((j) => batch.fits[j]!.ok) ?? c[0]! : c[0]!, p = people[i]!;
    const k = cast(people, i, L, castable(p) && ((used[i]! - (front ? held[i]! : 0) > 0.01 || (grey > 0 && neutral(p.top) && p.kind !== 'office' && willing(L)))));
    k.worn.carry = false; k.worn.mask &= ~(1 << P.bag);
    return k;
  };
  const mixFor = (role: Role, hurry = false): Mix => (role === 'share' || role === 'join' ? { coat: 0, bare: 0, bright: T.bright } : hurry ? { coat: 0, bare: 1, bright: T.bright } : { coat: T.coat, bare: T.bare, bright: T.bright });
  const dressFor = (key: number, L: Look, x: number, z: number, near: Iterable<Fig | null>, mood: Mood | 'race', mix: Mix): [Casting, Outfit] | null => {
    const o = outfit(key, mood, !busy(L), mix, kindOf(L) === 'senior', L.female);
    const c = pickBody(L, x, z, near, o.kind === 'coat');
    if (!c) return null;
    if (o.kind === 'coat' && !batch.fits[c.i]!.ok) { o.kind = 'umb'; o.armR = 'umb'; o.armL = undefined; }
    // A long coat hides a skirt.
    if (o.kind === 'coat' && o.wear === 'jacket' && people[c.i]!.hem > 0) { o.wear = 'poncho'; o.gloss = 0.8; o.coat = 0x8c98a2; }
    return [c, o];
  };
  /** The distant stand-in wears the same colours. */
  const standIn = (c: Casting, o: Outfit): Look => {
    const w: Look = { ...c.worn, umbrella: o.tint };
    if (o.kind === 'coat') { w.top = w.accent = o.coat; w.sleeve = 1; w.pattern = 0; w.layers = 0; }
    return w;
  };

  // ---- drawing
  const put = (o: number, a: number, b: number, c: number, d: number) => { const D = batch.inst; D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; };
  const tint = (o: number, hex: number, w = 0, k = 1) => { col.setHex(hex).multiplyScalar(k); put(o, col.r, col.g, col.b, w); };
  const widen = (s: number) => { for (let j = 0; j < 3; j++) { pose[(5 + j) * 8 + 4] -= s; pose[(8 + j) * 8 + 4] += s; } };
  const clockOf = (f: Fig) => time * (0.9 + 0.2 * rnd(f.key, 77)) + f.clock;

  const level = (d: number, was: number, i: number, far: number) => {
    const pieces = batch.bodies[i]!;
    if (F.forceLod >= 0) return Math.min(2, F.forceLod);
    for (let k = 0; k < 2; k++) {
      const h = was >= 0 && was <= k ? 1.12 : 1;
      if (d < plan.dist[k]! * h && per[k]! < plan.max[k]! && batch.tris + pieces[k]!.index.length / 3 <= plan.tris * 0.8) return k;
    }
    return d < far * (was >= 0 ? 1.05 : 1) && batch.tris < plan.tris * 1.3 ? 2 : -1;
  };

  interface Held { right?: Hold; left?: Hold; bag?: PieceName; lean: number; fwd: number; under: number; wet: number; roof: number; wear: Wear | null }
  const H: Held = { lean: 0, fwd: 0, under: 0, wet: 0, roof: 0, wear: null };
  const clear = (o: Outfit, dry: boolean) => {
    H.right = H.left = H.bag = undefined; H.lean = o.lean; H.fwd = o.fwd; H.under = 0; H.roof = dry ? 1 : 0;
    H.wear = o.kind === 'coat' ? o.wear : null;
    H.wet = dry ? 0.15 : o.kind === 'bare' ? 1 : 0.5;
    return H;
  };
  const hangOf = (o: Outfit, dry: boolean): PieceName => (dry ? (o.canopy === 'compact' ? 'furled' : 'furledLong') : o.bag ?? 'bag');
  /** Takes what a loop holds. */
  const fromLoop = (f: Fig, L: Loop, dry: boolean) => {
    const o = f.o; clear(o, dry);
    if (L.rain) {
      H.right = L.rain.right; H.left = L.rain.left;
      if (L.rain.tilt) { H.lean = L.rain.tilt[0] * (L.rain.tilt[0] > 0.2 ? 1 : 0.4) + o.lean * 0.5; H.fwd = L.rain.tilt[1] + (o.fwd - 0.1) * 0.4; }
      if (H.left === 'hang') H.bag = hangOf(o, dry);
    } else {
      const r = L.act.right, l = L.act.left;
      if (r === 'phone' || r === 'phoneWide') H.right = r;
      if (l === 'takeaway') { H.left = 'hang'; H.bag = 'takeaway'; }
    }
    if (H.right === 'umb') H.under = 1;
  };

  /** Writes one figure from `pose` and `H`. */
  const draw = (f: Fig, lvl: number, x: number, y: number, z: number, yaw: number, scale: number, fade: number, xf: number, Z: LightZone, d: number, w0 = 0, w1 = 0, w3 = 0) => {
    const c = f.c, o = f.o, p = people[c.i]!, fit = batch.fits[c.i]!, L = lvl as 0 | 1 | 2;
    hold(pose, H.right, H.left, H.lean, H.fwd);
    const at = batch.open(pose, tuck[0]!, tuck[1]!, o.size);
    put(at, x, y, z, yaw); put(at + 4, scale, fade, xf, c.gain); put(at + 8, w0, w1, 0, w3);
    put(at + 12, c.dye[0], c.dye[1], c.dye[2], c.dye[3]); put(at + 16, Z.r, Z.g, Z.b, Z.indoor);
    put(at + 20, Z.skyVis, topLum[c.i]!, H.wear === 'poncho' ? 0.55 : p.hem > 0 ? Math.min(0.7, Math.max(0.3, p.hem)) : 0, H.wear === 'jacket' ? 1 : H.wear ? 2 : 0);
    const furled = H.bag === 'furled' || H.bag === 'furledLong';
    tint(at + 24, furled ? o.tint : o.bagTint, 0, H.bag === 'bag' ? 0.8 : 1);
    tint(at + 28, o.tint);
    put(at + 32, H.wet, H.under, H.roof, o.seed);
    put(at + 36, fit.w, fit.front, fit.back, fit.shoulder); put(at + 40, fit.hw, fit.hd, fit.hz, fit.hy);
    tint(at + 44, o.coat, o.gloss); tint(at + 48, H.wear ? c.worn.top : o.alt, o.pattern);
    batch.add(batch.body(c.i, lvl, H.wear));
    if (H.wear) batch.add(`${H.wear}${L}` as GearName);
    if (H.right === 'umb') batch.add(`${o.canopy}${L}` as GearName);
    else if ((H.right || H.left === 'phoneL') && lvl < 2) batch.add('handset');
    if (H.bag && (lvl < 2 || !furled)) batch.add(H.bag);
    if (d < 20 && Math.abs(w1) < 0.08) feet.add(pose, x, y, z, yaw, scale, fade * 0.8, true, 0);
    per[lvl]!++;
    return at;
  };

  /** Arms and gear of someone walking. */
  const walking = (f: Fig, dry: boolean, role: Role, w: number) => {
    const o = f.o; clear(o, dry);
    if (role === 'join') { H.under = dry ? 0 : 0.8; carry('across', pose, w); tuck[0] = 0; return; }
    if (o.kind === 'umb') {
      if (dry) { if (o.furled || role === 'share') { carry('hang', pose, w); tuck[0] = 0; H.left = 'hang'; H.bag = hangOf(o, true); } return; }
      carry(role === 'share' ? 'umbShare' : o.armR ?? 'umb', pose, w); tuck[1] = 0;
      H.right = 'umb'; H.under = 1;
      if (role === 'share') { H.lean = 0.23; H.fwd = 0.08; return; }
      if (o.armL) { carry(o.armL, pose, w); tuck[0] = o.armL === 'pocket' ? w : 0; if (o.armL === 'hang') { H.left = 'hang'; H.bag = o.bag; } }
    } else if (o.kind === 'coat') { if (o.armR && !dry) { carry(o.armR, pose, w); tuck[1] = 0; } }
  };

  // ---- the simulation's pedestrians
  const where = new Map<number, number>();
  const slotOf = (uid: number) => {
    let i = where.get(uid);
    if (i === undefined || F.buf.uid[i] !== uid) { where.clear(); for (let k = 0; k < F.buf.count; k++) where.set(F.buf.uid[k]!, k); i = where.get(uid); }
    return i;
  };
  const dryAt = (x: number, y: number, z: number, flagged: boolean) => {
    const m = cover?.version ? cover.map : null;
    return m && m.knows(x, y, z) ? m.roofed(x, y, z, flagged ? 60 : 16) : flagged;
  };
  const track = (uid: number, L: Look): Track | null => {
    let t = tracks.get(uid);
    if (t && t.src === L) return t;
    const i = slotOf(uid) ?? 0, B = F.buf, x = B.x[i]!, z = B.z[i]!;
    const got = dressFor(uid, L, x, z, tracks.values(), moodAt(x, z), mixFor('solo'));
    if (!got) return null;
    const [c, o] = got;
    if (busy(L) || (o.kind === 'bare' && !isLocomotion(B.clip[i]!))) { o.kind = 'umb'; o.armR = 'umb'; o.armL = undefined; }
    t = { key: uid, src: L, c, look: L, o, worn: standIn(c, o), lvl: -1, x, y: B.y[i]!, z, loop: null, act: '', clock: rnd(uid, 78) * 20, dry: false, seen: frame, mix: 0, ox: NaN, oz: NaN };
    tracks.set(uid, t);
    return t;
  };
  const settle = (t: Track, x: number, z: number, dry: boolean) => {
    t.ox = x; t.oz = z; t.dry = dry;
    let act: RainActName | DryAct = alone(t.key, t.o, dry);
    for (const n of tracks.values()) {
      if (n === t || !n.loop || frame - n.seen > 30 || Math.abs(n.ox - x) > 2.2 || Math.hypot(n.ox - x, n.oz - z) > 2.2) continue;
      act = together(t.key, n.o, t.o, dry)[1];
      if (act === 'seePhone') act = 'listen';
      break;
    }
    t.act = act; t.loop = loopOf(act, rnd(t.key, 79) < 0.5);
  };

  let grounded = false;
  const ground = () => {
    const B = F.buf, R = 75;
    footings!.begin(time);
    for (let i = 0; i < B.count; i++) {
      const x = B.x[i]!, z = B.z[i]!, clip = B.clip[i]!;
      if (Math.abs(x - camX) > R || Math.abs(z - camZ) > R || B.zone[i] || clip === CLIP.ride || B.fade[i]! <= 0) continue;
      footings!.add(B.uid[i]!, x, B.y[i]!, z, B.heading[i]!, B.speed[i]!, isLocomotion(clip), SEATED.has(clip));
    }
    footings!.end();
  };

  // ---- extra people
  const lookFor = (key: number, mood: Mood) => {
    const u = (k: number) => rnd(key, 400 + k);
    const style = mood === 'office' ? (u(1) < 0.8 ? 'office' : 'commuter') : mood === 'sight' ? (u(1) < 0.75 ? 'tourist' : 'mixed') : u(1) < 0.45 ? 'tourist' : u(1) < 0.8 ? 'visitor' : 'mixed';
    return makeLook(key >>> 0, styleIndex(style), mood !== 'office' && u(2) < 0.12 ? BODY.senior : BODY.adult);
  };
  const extraFor = (key: number, party: number, mood: Mood, role: Role, x: number, y: number, z: number, g?: Guest, w?: Walker): Extra | null => {
    let e = extras.get(key);
    if (e) return e;
    const look = lookFor(key, mood), got = dressFor(key, look, x, z, extras.values(), mood, g?.dry ? { coat: T.coat * 0.5, bare: 0, bright: T.bright } : mixFor(role, w?.hurry));
    if (!got) return null;
    const [c, o] = got;
    if (g && o.kind === 'bare') { o.kind = 'umb'; o.armR = 'umb'; o.armL = undefined; }
    if (role === 'share') { o.canopy = 'golf'; o.size = 1.05; o.alt = o.tint; o.pattern = 0; }
    e = { key, c, look, o, lvl: -1, x, y, z, loop: null, act: 'walk', clock: rnd(key, 78) * 20, dry: !!g?.dry, g, w, d: 0, fade: 1 };
    extras.set(key, e);
    if (g) {
      let act: RainActName | DryAct;
      if (role === 'share') act = 'umbShare';
      else if (role === 'join') act = 'umbJoin';
      else if (role === 'lead' || role === 'mate') {
        const other = gather.parties.get(party)?.guests[role === 'lead' ? 1 : 0];
        const n = other && extraFor(other.key, party, mood, other.role, other.x, other.y, other.z, other);
        if (e.loop) return e;
        if (n) {
          const [a, b] = role === 'lead' ? [e, n] : [n, e];
          const pair = g.view && !g.dry ? [alone(a.key, a.o, false, true), alone(b.key, b.o, false, true)] as const : together(party, a.o, b.o, g.dry);
          a.act = pair[0]; b.act = pair[1];
          a.loop = loopOf(pair[0], rnd(a.key, 79) < 0.5); b.loop = loopOf(pair[1], rnd(b.key, 79) < 0.5);
          if (pair[0] === 'showPhone') b.clock = a.clock;
          return e;
        }
        act = alone(key, o, g.dry, g.view);
      } else act = alone(key, o, g.dry, g.view);
      if (role === 'share' || role === 'join') e.clock = rnd(party, 78) * 20;
      e.act = act; e.loop = loopOf(act, rnd(key, 79) < 0.5);
    }
    return e;
  };

  const gatherExtras = () => {
    const s = sim(), city = s?.city;
    if (!city || race || F.frame.indoor > 0.5) return;
    const fresh = frame - arrived < 3;
    if (cover) cover.follow(camX, city.floor(camX, camZ), camZ, fresh && (frame === arrived + 1 || !cover.version), city.src.plants);
    const k = plan.extra;
    if (gather.follow(city, F.buf, cover?.version ? cover.map : null, cover?.version ?? 0, camX, camZ, { shelter: T.shelter * k, walk: T.walk * k, stand: T.stand * k, hurry: T.hurry, share: T.share }, Math.min(F.frame.dt, 0.1), seen)) extras.clear();
    const far = plan.dist[2];
    const add = (key: number, party: number, mood: Mood, role: Role, x: number, y: number, z: number, fade: number, g?: Guest, w?: Walker) => {
      const d = Math.hypot(x - camX, y + 0.9 - camY, z - camZ);
      if (d > far || fade <= 0.01 || (d > 4 && !seen(x, y, z))) return;
      fade *= Math.min(1, (far - d) / 6);
      if (d < 16) fade *= F.focus ? crowdFocusFade(x, y, z, !g?.dry, key >>> 0) : camY < y + 2.2 ? Math.min(1, Math.max(0, (Math.hypot(x - camX, z - camZ) - 0.8) / 0.6)) : 1;
      if (fade <= 0.01) return;
      const e = extraFor(key, party, mood, role, x, y, z, g, w); if (!e) return;
      e.x = x; e.y = y; e.z = z; e.d = d; e.fade = fade; queue.push(e);
    };
    for (const p of gather.parties.values()) if (p.fade > 0.01 && Math.abs(p.x - camX) < far + 5 && Math.abs(p.z - camZ) < far + 5) for (const g of p.guests) add(g.key, g.party, g.mood, g.role, g.x, g.y, g.z, p.fade, g);
    for (const w of gather.walkers) add(w.key, w.party, w.mood, w.role, w.x, w.y, w.z, w.fade, undefined, w);
    queue.sort((a, b) => a.d - b.d);
  };

  const drawExtra = (e: Extra) => {
    const p = people[e.c.i]!, lvl = level(e.d, e.lvl, e.c.i, plan.dist[2]);
    e.lvl = lvl;
    if (lvl < 0 || !batch.room(batch.bodies[e.c.i]![lvl]!)) return;
    let yaw: number;
    if (e.g) {
      yaw = e.g.yaw;
      sample(e.loop!, e.g.role === 'share' || e.g.role === 'join' || e.act === 'showPhone' || e.act === 'seePhone' ? time + e.clock : clockOf(e), pose, tuck);
      widen(p.shoulder); fromLoop(e, e.loop!, e.dry);
      if (e.g.role === 'join') { H.under = 0.8; H.wet = 0.5; }
    } else {
      const w = e.w!; yaw = w.yaw;
      const dry = dryAt(e.x, e.y, e.z, false);
      const kind = e.o.kind === 'bare' && !dry ? 'hurry' : gaitFor(CLIP.walk, e.c.worn), L = cycleLength(kind, w.pace, e.look.scale, 1);
      rec.fill(0);
      gaitRows(host.bank, kind, (w.travel / L + e.look.phase) % 1, L / e.look.scale, rec, 8);
      rec[11] = 1; rec[14] = 1; rec[23] = p.shoulder;
      if (w.mate) rec[16] = (w.role === 'share' ? 0.35 : -0.35) * Math.max(0, Math.sin(time * 0.5 + (w.party & 255)));
      solver.solve(rec, 0, pose);
      if (e.o.kind !== 'bare') straighten(pose, p.kind === 'senior' ? 0.3 : 0.5);
      tuck[0] = solver.hands[0]!; tuck[1] = solver.hands[1]!;
      walking(e, dry, w.role, 1);
    }
    draw(e, lvl, e.x, e.y, e.z, yaw, e.look.scale, e.fade, 0, F.buf.zones[0] ?? OUT, e.d);
  };

  // ---- spectators
  const taken: number[] = [], kept: number[] = [];
  let fanBuf: CrowdBuffer | null = null, fanDt = 0, fanJump = true, fanCount = 0;
  const order: number[] = [];
  const fanFor = (b: CrowdBuffer, i: number): Fan | null => {
    const uid = b.uid[i]!;
    let f = fans.get(uid);
    if (f !== undefined) return f;
    fans.set(uid, null);
    if (!roster.takes(b, i) || (b.flags[i]! & FLAG.umbrella && rnd(uid, 11) < T.keep)) return null;
    const look = makeLook(b.seed[i]!, styleIndex(rnd(uid, 5) < 0.3 ? 'tourist' : 'mixed'), b.body[i] === BODY.senior ? BODY.senior : BODY.adult);
    const x = b.x[i]!, z = b.z[i]!, got = dressFor(uid, look, x, z, fans.values(), 'race', { coat: T.fanCoat, bare: 0, bright: T.fanBright });
    if (!got) return null;
    let [c, o] = got;
    if (o.kind === 'umb') {
      // Canopies need room; whoever stands too close to one wears a poncho.
      let crowd = 0, clash = false;
      for (const n of fans.values()) {
        if (!n || n.o.kind !== 'umb') continue;
        const d = Math.hypot(n.x - x, n.z - z);
        if (d < 0.6) { clash = true; break; }
        if (d < 1.1) crowd++;
      }
      if (clash) {
        const alt = dressFor(uid, look, x, z, fans.values(), 'race', { coat: 1, bare: 0, bright: T.fanBright });
        if (alt && alt[1].kind === 'coat') [c, o] = alt; else { o.canopy = 'compact'; o.size = 0.95; }
      } else if (crowd) { o.canopy = 'compact'; o.size = 1; }
    }
    const film = rnd(uid, 6) < (want(b, i) === WANT.film ? 0.35 : 0.06);
    const [calm, hot] = fanActs(uid, o, film), flip = rnd(uid, 7) < 0.5;
    f = { key: uid, c, look, o, lvl: -1, x, y: b.y[i]!, z, loop: bake(calm, flip), hot: bake(hot, flip), act: calm, clock: rnd(uid, 8) * 20, dry: false, heat: 0, keen: rnd(uid, 9), seen: -9, yaw: b.heading[i]! + (rnd(uid, 10) - 0.5) * 0.4, look2: 0, row: null, at: 0, d: 0, slot: i, fade: 1 };
    fans.set(uid, f);
    return f;
  };

  const takeFans = (b: CrowdBuffer, fr: CrowdRenderFrame) => {
    taken.length = kept.length = order.length = 0;
    const cam = fr.camera, e = cam.matrixWorld.elements, far = plan.fans;
    frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    roster.begin(b, sim());
    if (fans.size > 6000) fans.clear();
    for (let i = 0; i < b.count; i++) {
      const dx = b.x[i]! - e[12]!, dz = b.z[i]! - e[14]!;
      if (Math.abs(dx) > far || Math.abs(dz) > far || b.fade[i]! <= 0.01) continue;
      const d = Math.hypot(dx, b.y[i]! + 0.9 - e[13]!, dz);
      if (d >= far || (d > 4 && !seen(b.x[i]!, b.y[i]!, b.z[i]!))) continue;
      order.push(Math.floor(d * 20) * 8192 + i);
    }
    order.sort((p, q) => p - q);
    const most = Math.min(plan.max[2] + plan.max[1], Math.floor((plan.tris * 1.2) / 330));
    for (const k of order) {
      if (taken.length >= most) break;
      const i = k % 8192, f = fanFor(b, i);
      if (!f) continue;
      f.slot = i; f.d = Math.floor(k / 8192) / 20; f.fade = b.fade[i]!;
      taken.push(i); kept.push(b.fade[i]!); b.fade[i] = 0;
    }
  };

  const drawFan = (f: Fan) => {
    const b = fanBuf!, i = f.slot, p = people[f.c.i]!, lvl = level(f.d, f.lvl, f.c.i, plan.fans + 1);
    if (lvl < 0 || !batch.room(batch.bodies[f.c.i]![lvl]!)) return;
    const fresh = fanJump || frame - f.seen > 3;
    const R = ctx.race, K = R?.sim?.karts?.[R.focus];
    let heat = want(b, i) === WANT.hot ? 0.8 : (b.energy?.[i] ?? 0);
    if (K) heat = Math.max(heat, stir(f.x - K.pos.x, f.z - K.pos.z, K.vel.x, K.vel.z));
    const goal = f.keen < T.lively && heat > 0.5 + f.keen * 0.6 ? 1 : 0;
    f.heat = fresh ? goal : Math.max(0, Math.min(1, f.heat + (goal ? 2.5 : -1.5) * fanDt));
    f.look2 = fresh ? b.lookYaw[i]! : f.look2 + (b.lookYaw[i]! - f.look2) * Math.min(1, fanDt * 4);
    f.seen = frame; fanCount++;
    const fade = f.fade;
    // Distant spectators change pose a few times a second.
    if (lvl === 2 && f.lvl === 2 && f.row && !fresh && frame - f.at < 6 && fade === f.row[5]) {
      batch.inst.set(f.row, batch.open(pose, 0, 0));
      const wear = f.o.kind === 'coat' ? f.o.wear : null;
      batch.add(batch.body(f.c.i, 2, wear));
      if (wear) batch.add(`${wear}2` as GearName); else if (f.o.kind === 'umb') batch.add(`${f.o.canopy}2` as GearName);
      per[2]!++;
      return;
    }
    f.lvl = lvl;
    const t = clockOf(f), w = f.heat * f.heat * (3 - 2 * f.heat);
    sample(w >= 1 ? f.hot : f.loop!, t, pose, tuck);
    if (w > 0 && w < 1 && f.hot !== f.loop) { sample(f.hot, t, blend, tuck2); for (let k = 0; k < 19; k++) blendBone(pose, k, blend, k * 8, w); }
    widen(p.shoulder);
    turnHead(pose, Math.max(-0.9, Math.min(0.9, f.look2)) * (f.o.kind === 'coat' ? 0.5 : 0.8));
    fromLoop(f, w > 0.5 ? f.hot : f.loop!, false);
    const at = draw(f, lvl, f.x, f.y, f.z, f.yaw, f.look.scale, fade, 0, b.zones[b.zone[i]!] ?? OUT, f.d);
    if (lvl === 2) { (f.row ??= new Float32Array(ROW * 4)).set(batch.inst.subarray(at, at + ROW * 4)); f.at = frame - (f.key & 3); }
  };

  const drawQueue = (upTo: number) => {
    while (next < queue.length && queue[next]!.d <= upTo) { const e = queue[next++]!; if ('hot' in e) drawFan(e); else drawExtra(e); }
  };

  // Spectators are taken before the layers made for dry weather see them.
  let outer: CrowdRenderer | null = null, draw0: CrowdRenderer['update'] | null = null, stats0: CrowdRenderer['stats'] | null = null;
  const sum: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [] };
  const update = (b: CrowdBuffer, fr: CrowdRenderFrame) => {
    fanBuf = null;
    if (live && T.fans && fr.race && fr.rain > 0.15 && batch.proven && api.enabled) {
      const s = performance.now();
      fr.camera.updateMatrixWorld();
      const e = fr.camera.matrixWorld.elements;
      fanJump = !(fr.dt > 0 && fr.dt < 0.5) || !(Math.hypot(e[12]! - camX, e[14]! - camZ) < 15);
      if (!(Math.hypot(e[12]! - camX, e[14]! - camZ) < 40)) { camX = e[12]!; camZ = e[14]!; reset(); }
      fanDt = fr.dt; takeFans(b, fr); fanBuf = b;
      spent = performance.now() - s;
    }
    try { draw0!.call(outer, b, fr); } finally { if (fanBuf) for (let k = 0; k < taken.length; k++) b.fade[taken[k]!] = kept[k]!; fanBuf = null; }
  };
  const stats = () => {
    const s = stats0!.call(outer);
    if (!live || !fanCount) return s;
    sum.visible = s.visible + fanCount; sum.draws = s.draws; sum.triangles = s.triangles; sum.perLod = s.perLod;
    return sum;
  };
  let unhook: (() => void) | null = null;
  const hook = () => {
    if (outer) return;
    const r = crowdRenderers.get(ctx); if (!r) return;
    outer = r; const wU = wrap(r, 'update'), wS = wrap(r, 'stats'); draw0 = wU.below; stats0 = wS.below; wU.set(update); wS.set(stats); unhook = () => { wU.off(); wS.off(); };
  };

  const api = {
    enabled: true, snap: false, /** Keeps everyone where they are while switched off. */ hold: false,
    get active() { return live; },
    tune, reset, look: [batch.look.value, batch.look2.value],
    stats: () => {
      const acts: Record<string, number> = {};
      const n = (k: string) => { acts[k] = (acts[k] ?? 0) + 1; };
      for (const t of tracks.values()) if (t.seen === frame && t.lvl >= 0) n(t.o.kind);
      let extra = 0, shelter = 0;
      for (const e of queue) { if (e.lvl < 0) continue; n(e.o.kind === 'coat' ? e.o.wear : e.o.kind); if (!('hot' in e)) { extra++; if (e.g?.dry) shelter++; } }
      return { figures: batch.n, extra, shelter, fans: fanCount, nooks: gather.found.length, coverMs: Math.round(cover?.ms ?? 0), sources: cover?.sources ?? 0, triangles: batch.tris, perLod: [...per], cpuMs: +cpu.toFixed(3), proven: batch.proven, broken: batch.broken, textureMB: +((A.bytes + M.bytes) / 1048576).toFixed(1), geometryMB: +(batch.bytes / 1048576).toFixed(1), acts };
    },
    list: () => queue.filter((e) => e.lvl >= 0).map((e) => ({ id: people[e.c.i]!.id, x: e.x, y: e.y, z: e.z, act: e.act, kind: e.o.kind, dry: e.dry })),
    nooks: () => gather.found,
    cover: () => cover?.map,
  };
  (globalThis as { __rainfolk?: unknown }).__rainfolk = api;

  return {
    get broken() { return batch.broken; },
    begin(f) {
      F = f; frame++; t0 = performance.now();
      if (!live) { live = true; if (!api.hold) since = frame; }
      hook();
      const cam = f.frame.camera, e = cam.matrixWorld.elements;
      batch.begin(); feet.begin(); per.fill(0); queue.length = 0; next = 0; fanCount = 0;
      if (!(Math.hypot(e[12]! - camX, e[14]! - camZ) < 40)) reset();
      camX = e[12]!; camY = e[13]!; camZ = e[14]!;
      race = f.race || !!f.frame.race;
      time = f.frame.time % 3600; batch.time.value = time;
      if ((frame & 255) === 0) {
        for (const [k, t] of tracks) if (frame - t.seen > 900) tracks.delete(k);
        if (extras.size > 600) extras.clear();
      }
      grounded = !race && !!G && G.relief.near(camX, camZ, 60);
      if (grounded) { G!.relief.ex = camX; G!.relief.ez = camZ; ground(); }
      frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      if (!batch.proven) { arrived = frame; return; }
      if (fanBuf) for (const i of taken) queue.push(fans.get(fanBuf.uid[i]!)!);
      else gatherExtras();
    },
    dress(uid, L, d) {
      if (d > plan.dist[2] + 10) return tracks.get(uid)?.worn ?? null;
      return track(uid, L)?.worn ?? null;
    },
    adjust(g) {
      if (!grounded || g.seated) return;
      const f = footings!.get(g.uid); if (!f) return;
      g.inst[g.at] += f.dx; g.inst[g.at + 1] += f.lift; g.inst[g.at + 2] += f.dz;
    },
    offer(g) {
      if (next < queue.length) drawQueue(g.dist);
      const B = F.buf, i = g.slot, I = g.inst, a = g.at, dt = F.frame.dt;
      const t = track(g.uid, g.look);
      if (!t) return -1;
      const Z = B.zones[I[a + 24]!] ?? B.zones[0]!;
      const moving = isLocomotion(g.clip), still = IDLE.has(g.clip) && !busy(g.look);
      const ok = batch.proven && !g.seated && Z.indoor < 0.5 && !(B.flags[i]! & FLAG.close) && (moving || still);
      const fresh = g.fresh || frame - t.seen > 2 || dt > 1 || frame - since < 3;
      const lvl = ok ? level(g.dist, t.mix > 0 ? t.lvl : -1, t.c.i, plan.dist[2] * (race ? 0.6 : 1)) : -1;
      const snap = fresh || api.snap || F.forceLod >= 0 || dt === 0;
      t.seen = frame;
      if (lvl >= 0) { t.mix = snap ? 1 : Math.min(1, t.mix + dt / HAND); t.lvl = lvl; }
      else { t.mix = snap || !ok ? 0 : Math.max(0, t.mix - dt / HAND); if (t.mix <= 0) { t.lvl = -1; return -1; } }
      if (!batch.room(batch.bodies[t.c.i]![t.lvl]!)) { t.mix = 0; t.lvl = -1; return -1; }
      const p = people[t.c.i]!;
      t.x = I[a]!; t.y = I[a + 1]!; t.z = I[a + 2]!;
      const dry = dryAt(t.x, t.y, t.z, !!(B.flags[i]! & FLAG.sheltered));
      let keep = 1;
      if (still) {
        if (!t.loop || t.dry !== dry || Math.abs(t.ox - B.x[i]!) + Math.abs(t.oz - B.z[i]!) > 0.6) settle(t, B.x[i]!, B.z[i]!, dry);
        sample(t.loop!, clockOf(t), pose, tuck); widen(p.shoulder); fromLoop(t, t.loop!, dry); keep = 0;
      } else {
        const sh = I[a + 23]!, r = I[a + 20]!, l = I[a + 21]!;
        I[a + 23] = p.shoulder; I[a + 20] = 0; I[a + 21] = 0;
        solver.solve(I, a, pose);
        I[a + 23] = sh; I[a + 20] = r; I[a + 21] = l;
        if (g.clip === CLIP.walk) straighten(pose, p.kind === 'senior' ? 0.3 : 0.5);
        tuck[0] = solver.hands[0]!; tuck[1] = solver.hands[1]!;
        walking(t, dry, 'solo', 1);
      }
      const scale = I[a + 4]! * Math.min(1.03, Math.max(0.97, 1.7 / p.height));
      const xf = t.mix < 1 ? Math.max(0.02, Math.min(0.98, t.mix)) : 0;
      if (xf) g.handover = -xf;
      const before = batch.tris;
      draw(t, t.lvl, t.x, t.y, t.z, I[a + 3]!, scale, I[a + 7]!, xf, Z, g.dist, I[a + 17]! * keep, I[a + 18]! * keep, I[a + 15]! * keep);
      return Math.round((batch.tris - before) * 0.2);
    },
    end() {
      if (batch.proven) drawQueue(Infinity);
      const n = batch.end() + feet.end();
      cpu += (performance.now() - t0 + spent - cpu) * 0.1; spent = 0;
      return n;
    },
    rest() { if (!live) return; live = false; batch.hide(); feet.begin(); feet.end(); fanCount = 0; if (!api.hold) { reset(); camX = NaN; } },
    setQuality(s) { plan = PLANS[budgetTier(s)]; },
    dispose() {
      live = false;
      unhook?.();
      batch.dispose(); feet.dispose(); A.tex.dispose(); M.tex.dispose();
      const W = globalThis as { __rainfolk?: unknown };
      if (W.__rainfolk === api) delete W.__rainfolk;
    },
  };
}
