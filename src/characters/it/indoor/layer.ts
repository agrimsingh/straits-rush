/** Draws visitors inside malls, museums, temples and conservatories, dressed for each and doing what people do there. */
import { freeMesh } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { QualitySettings } from '../../../core/quality';
import { budgetTier, type BudgetTier } from '../../../perf/budgets';
import { prewarm, prewarmBlock } from '../../../perf/precompile';
import { env } from '../../../render/lighting/shared';
import { crowdFocusFade } from '../../../world/crowds/people/focus';
import { makeLook, type Look } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import { BODY, CLIP, isLocomotion, styleIndex, type LightZone } from '../../../world/crowds/shared/contract';
import { served } from '../../../world/crowds/shared/served';
import type { Group, Place } from '../../../world/crowds/sim/groups';
import { crowdHosts } from '../../../world/crowds/sim/host';
import { AT, K_WALK } from '../../../world/crowds/sim/network';
import { occupancy as templeBusy } from '../../../world/interiors/venues/buddha-tooth/crowd';
import { occupancy as museumBusy } from '../../../world/interiors/venues/national-gallery/crowd';
import { occupancy as mallBusy } from '../../../world/interiors/venues/the-shoppes/crowd';
import { FootShadows } from '../../runtime/contact';
import { POSE_SIZE, PoseSolver } from '../../runtime/pose';
import { propOf } from '../../runtime/props';
import type { NearLayer, SeamFigure, SeamFrame, SeamHost } from '../../shared/seam';
import { loadAtlas } from '../../trial/r2/textures';
import { occupancy as hallBusy } from '../../../world/interiors/venues/chinatown-complex/crowd';
import { dining, placeAt, seatedAt, seatedClip } from '../dinefit/data';
import { footLink, type FootPart } from '../dinegroup/hook';
import { before, hands, LATE } from '../duskgap/clock';
import { CARRY2, MORE } from '../indoor2/acts';
import { evening, hallKit, hallPause, hallScene, lookAbout } from '../indoor2/behave';
import { customer } from '../indoor2/cast';
import { more as moreIn, type More } from '../indoor2/halls';
import { hallNamed, hallOf, PACK2, service, type Hall } from '../indoor2/ids';
import { Pair } from '../indoor2/pair';
import { wares } from '../indoor2/props';
import { BASE2, light as light2, LOOKS2, type Tune2 } from '../indoor2/tune';
import { blendBone, sample } from '../pedfit/acts';
import { Batch } from '../pedfit/batch';
import { eligible, shy, type Casting } from '../pedfit/cast';
import { decode, type Manifest } from '../pedfit/format';
import { straighten, tailor } from '../pedfit/posture';
import { headingOf, rnd, wrap } from '../pedfit/scenes';
import { bake, carry, extend, hold, INDOOR, seatedAct, turnHead, type ActName, type Played } from './acts';
import { bagFor, isSeat, kitFor, openKneel, party, pausing, riding, scene, tintFor, type Kit, type Role, type Who } from './behave';
import { alike, choose, dress, grins, isDevotee, type Want } from './cast';
import { PACK, venueOf, type Venue } from './ids';
import { fixed, gripOf, hangs, things, type Thing } from './props';
import { centrepiece, extras, inGallery, spotAt, toLocal, type Extra, type Spot } from './venues';

interface Plan { dist: [number, number, number]; max: [number, number, number]; tris: number; extra: number; shadows: number }
const PLANS: Record<BudgetTier, Plan> = {
  low: { dist: [6, 14, 30], max: [6, 16, 50], tris: 50000, extra: 0.4, shadows: 0 },
  medium: { dist: [11, 24, 55], max: [20, 50, 160], tris: 190000, extra: 1, shadows: 50 },
  high: { dist: [14, 30, 65], max: [28, 70, 200], tris: 240000, extra: 1, shadows: 70 },
  ultra: { dist: [18, 36, 75], max: [36, 90, 240], tris: 300000, extra: 1, shadows: 90 },
  cinematic: { dist: [24, 45, 85], max: [50, 110, 260], tris: 380000, extra: 1, shadows: 110 },
};

interface Tune {
  /** gain, saturation, roll-off, form in shade | fill, bounce, relief, occlusion. */
  look: number[];
  /** Strength of each venue's room light on people. */
  light: Record<Venue, number>;
  /** Share of the extra places filled. */
  extra: number;
}
const BASE: Tune = { look: [1.05, 1.05, 0.8, 1.0, 1.0, 1.0, 1.4, 1.2], light: { mall: 1.1, museum: 1.0, temple: 1.15, dome: 1.0 }, extra: 0.75 };
export const LOOKS: Record<string, Tune> = {
  base: BASE,
  few: { ...BASE, extra: 0.35 },
  full: { ...BASE, extra: 1 },
  none: { ...BASE, extra: 0 },
  bright: { ...BASE, look: [1.12, 1.05, 0.7, 1.0, 1.1, 1.2, 1.3, 1.05], light: { mall: 1.35, museum: 1.2, temple: 1.45, dome: 1.3 } },
};

const HAND = 0.4, NEAR = 16;
const STAFF = styleIndex('staff');
const STYLE: Record<Venue, string> = { mall: 'shopper', museum: 'visitor', temple: 'worship', dome: 'tourist' };
const BUSY: Record<Venue, (h: number) => number> = { mall: mallBusy, museum: museumBusy, temple: templeBusy, dome: (h) => (h > 9 && h < 21 ? 0.9 : 0.1) };
/** How readily a temple visitor wears practice clothes. */
const DEVOUT = 0.3;
/** Share of extra places filled in each venue. */
const FILL: Record<Venue, number> = { mall: 0.75, museum: 1, temple: 1, dome: 0.6 };

interface Part { role: Role; baked: Played; clock: number; ox: number; oz: number; w: number; live: boolean; kind: string; ride: boolean }
interface Track { bagL: Thing; bagR: Thing; uid: number; key: number; look: Look; v: Venue; g: Group; place: Place | null; c: Casting | null; who: Who; kit: Kit; seen: number; lvl: number; mix: number; x: number; y: number; z: number; part: Part | null; staged: boolean; give: number; still: number; hall?: Hall; led?: FootPart }
interface Guest { bagL: Thing; bagR: Thing; key: number; c: Casting; scale: number; baked: Played; role: Role; clock: number; y: number; v: Venue; Z: LightZone; kind: string; seated: boolean; lvl: number; d: number; fade: number }
interface Gathering { e: Extra; key: number; g: Group; guests: Guest[] | null; on: boolean; fade: number; tried: boolean; m?: More; hall?: Hall }

const col = new THREE.Color();
const OUT: LightZone = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 };

/** Loads the second set of bodies. */
async function second(host: SeamHost) {
  const man = await assetIO.tryJson<Manifest>(`${PACK2}/pedfit.json`);
  if (!man || man.v !== 1 || !man.people?.length) return null;
  const [bin, alb, msk] = await Promise.all(['pedfit.bin', 'pedfit.webp', 'mask.webp'].map((f) => assetIO.read(`${PACK2}/${f}`)));
  const [geo, A, M] = await Promise.all([decode(man, bin!), loadAtlas(host.ctx.renderer, alb!, true, false), loadAtlas(host.ctx.renderer, msk!, false, false)]);
  tailor(man, geo);
  return { man, geo, A, M, bytes: bin!.byteLength + alb!.byteLength + msk!.byteLength };
}

/** `more` adds the evening and the hawker halls, with bodies from a second pack. */
export async function createIndoor(host: SeamHost, base: NearLayer | null, more = false): Promise<NearLayer | null> {
  const { ctx } = host, q = ctx.params?.raw;
  const capture = !!ctx.params?.manual, always = q?.get('pedfit') === 'always', all = q?.get('indoor') === 'all';
  const man = await assetIO.tryJson<Manifest>(`${PACK}/pedfit.json`);
  if (!man || man.v !== 1 || !man.people?.length) return null;
  const [bin, alb, msk] = await Promise.all(['pedfit.bin', 'pedfit.webp', 'mask.webp'].map((f) => assetIO.read(`${PACK}/${f}`)));
  const got = bin!.byteLength + alb!.byteLength + msk!.byteLength;
  const [geo, A, M] = await Promise.all([decode(man, bin!), loadAtlas(ctx.renderer, alb!, true, false), loadAtlas(ctx.renderer, msk!, false, false)]);
  const people = [...man.people];
  tailor(man, geo);
  if (more) extend(MORE, CARRY2);
  let plan = PLANS[ctx.quality ? budgetTier(ctx.quality) : 'medium'], shadows = ctx.quality?.shadows ?? true;
  const cascades = !!ctx.services?.get<{ pipeline?: { systems?: { name: string }[] } }>('render')?.pipeline?.systems?.some((x) => x.name === 'sun');
  const look: [{ value: THREE.Vector4 }, { value: THREE.Vector4 }] = [{ value: new THREE.Vector4() }, { value: new THREE.Vector4() }];
  const held2 = more ? [...things(), ...wares()] : things();
  const first = new Batch(man, geo, A.tex, M.tex, 400, 420000, cascades, held2, 0, look), batch = new Pair(first);
  freeMesh(geo, 'indoor'); first.settle();
  first.mesh.name = 'characters-indoor'; first.caster.name = 'characters-indoor-shadow';
  const feet = new FootShadows(160);
  feet.mesh.matrixAutoUpdate = false;
  host.root.add(first.mesh, first.caster, feet.mesh);
  if (!capture && q && !prewarmBlock(ctx)) await prewarm(first.mesh, { timeoutMs: 3000 }).catch(() => null);

  const solver = new PoseSolver(host.bank), pose = new Float32Array(POSE_SIZE), blend = new Float32Array(POSE_SIZE), tuck = [0, 0], tuck2 = [0, 0];
  const topLum = people.map((p) => 0.2126 * p.topLin[0] + 0.7152 * p.topLin[1] + 0.0722 * p.topLin[2]);
  const foot = footLink(host.root);
  let tracks = new Map<number, Track>();
  const shown: Track[] = [], per = [0, 0, 0];
  const sim = () => crowdHosts.get(ctx)?.sim;
  let F: SeamFrame, frame = 0, active = false, proven = false, since = 0, arrived = 0, time = 0, cpu = 0, t0 = 0, casters = 0, scan = 0;
  let camX = NaN, camY = 0, camZ = NaN, tune = BASE, live = false;
  // The second set: whether it is wanted and ready, how far night has fallen, and whether people dress for the evening.
  const start2 = q?.get('indoor2') === 'all' ? LOOKS2.all! : BASE2;
  let on2 = more, tune2 = start2, night = 0, late = false, inHall: Hall | null = null, gone = false;
  let guests: LightZone | null = null;
  let other: Awaited<ReturnType<typeof second>> = null, asking: Promise<void> | null = null;
  const stash = new Map<boolean, { tracks: Map<number, Track>; gatherings: Map<Venue | Hall, Gathering[]> }>();

  const venues = new WeakMap<Group, Venue | null>();
  const venue = (g: Group) => { let v = venues.get(g); if (v === undefined) venues.set(g, (v = venueOf(g.def.id, all))); return v; };
  const halls = new WeakMap<Group, Hall | null>();
  const hall = (g: Group) => { let h = halls.get(g); if (h === undefined) halls.set(g, (h = hallOf(g.def.id, start2.byDay))); return h; };
  const two = () => on2 && batch.joined;
  const hallsOn = () => two() && (tune2.byDay || late);
  /** A temple whose visitors have gone home still holds its evening service. */
  const dormant = (g: Group, hour: number) => !g.active && g.visible && !g.released && g.dist <= g.radius && service(hour) > 0 && venue(g) === 'temple';
  const present = (g: Group | null | undefined) => {
    if (!g) return false;
    if (g.active) return !!venue(g) || (hallsOn() && !!hall(g));
    return two() && dormant(g, sim()!.hour);
  };
  let gatherings = new Map<Venue | Hall, Gathering[]>();
  const queue: Guest[] = [];
  let next = 0;

  const setLook = (name: string | Partial<Tune>) => {
    const t = typeof name === 'string' ? LOOKS[name] ?? BASE : { ...BASE, ...name, light: { ...BASE.light, ...name.light } };
    if (t.extra !== tune.extra) { gatherings.clear(); arrived = frame; }
    tune = t; look[0].value.fromArray(t.look, 0); look[1].value.fromArray(t.look, 4);
  };
  setLook(q?.get('indoorLook') ?? 'base');

  const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.3);
  const seen = (x: number, y: number, z: number) => { ball.center.set(x, y + 0.9, z); return frustum.intersectsSphere(ball); };

  // ---------------------------------------------------------------- casting
  let used = new Float32Array(0), held = new Float32Array(0), similar: number[][] = [];
  const index = () => {
    used = new Float32Array(people.length); held = Float32Array.from(people, (p) => (p.id.startsWith('in-') || p.id.startsWith('in2-') || p.id.startsWith('hawk') ? 0 : shy(p)));
    similar = people.map((p) => people.flatMap((o, j) => (o !== p && alike(p, o) ? [j] : [])));
  };
  index();
  const fetch2 = () => (asking ??= second(host).then((o) => {
    if (!o) return;
    if (gone) { o.A.tex.dispose(); o.M.tex.dispose(); return; }
    const b = new Batch(o.man, o.geo, o.A.tex, o.M.tex, 400, 420000, cascades, held2, 0, look);
    freeMesh(o.geo, 'indoor'); b.settle();
    b.mesh.name = 'characters-indoor2'; b.caster.name = 'characters-indoor2-shadow';
    host.root.add(b.mesh, b.caster);
    other = o; batch.join(b); people.push(...o.man.people);
    for (const p of o.man.people) topLum.push(0.2126 * p.topLin[0] + 0.7152 * p.topLin[1] + 0.0722 * p.topLin[2]);
    index(); live = false;
  }).catch((err) => { console.warn('[characters-indoor] second set unavailable', err); }));
  const cast = (L: Look, w: Want, x: number, z: number): Casting | null => {
    const c2 = (x - camX) ** 2 + (z - camZ) ** 2, near = c2 < NEAR * NEAR;
    if (near) used.set(held); else used.fill(0);
    if (c2 < 36) people.forEach((p, i) => { if (grins(p)) used[i]! += 8; });
    const mark = (i: number, ox: number, oz: number) => {
      const d2 = (ox - x) ** 2 + (oz - z) ** 2;
      if (d2 < 9) { used[i]! += 6; for (const j of similar[i]!) used[j]! += 2.5; }
      else if (d2 < 64) for (const j of similar[i]!) used[j]! += 1.5;
      if (d2 < 25) used[i]! += 6; else if (d2 < 200) used[i]! += 2.5;
      else if (near && (ox - camX) ** 2 + (oz - camZ) ** 2 < NEAR * NEAR) used[i]! += 5;
      else if (d2 < 1600) used[i]! += 0.3;
    };
    for (const t of tracks.values()) if (t.c && frame - t.seen < 300) mark(t.c.i, t.x, t.z);
    for (const l of gatherings.values()) for (const g of l) if (g.on && g.guests) for (const e of g.guests) mark(e.c.i, e.role.x, e.role.z);
    if (batch.joined) { w.late = two() && late; w.close = c2 < (w.hall ? 144 : 64); }
    const i = choose(people, w, (k) => used[k]!);
    return i < 0 ? null : dress(people, i, L, w, used[i]! - (near ? held[i]! : 0) - (c2 < 36 && grins(people[i]!) ? 8 : 0) >= 2);
  };
  const want = (v: Venue, key: number, L: Look, staff: boolean, clip: number): Want => ({
    venue: v, key, female: L.female, senior: L.gait === 2 || L.outfit === 'senior', group: L.group, scarf: (L.mask & (1 << P.scarf)) !== 0,
    staff: staff && v !== 'temple', seated: isSeat(clip) || clip === CLIP.kneel,
    devotee: v === 'temple' && (staff || rnd(key, 70) < (two() && late ? (clip === CLIP.kneel ? 0.7 : 0.4) : clip === CLIP.kneel ? DEVOUT : clip === CLIP.pray ? DEVOUT * 0.6 : 0.08)),
  });
  const wantIn = (h: Hall, key: number, L: Look, job: 'cook' | 'clean' | 'eat'): Want => {
    const w = want('mall', key, L, false, CLIP.stand);
    if (job === 'eat') return customer(w, h, late);
    return { ...w, hall: h, job, staff: true };
  };
  const whoIs = (c: Casting, key: number, x: number, z: number, yaw: number, clip: number, staff: boolean): Who => {
    const p = people[c.i]!;
    return { key, x, z, yaw, clip, staff, female: p.sex === 'f', senior: p.kind === 'senior', devotee: isDevotee(p), pack: p.extras.includes('pack'), skirt: p.hem > 0 };
  };

  const where = new Map<number, number>();
  let mapped = -1;
  const slotOf = (uid: number) => {
    let i = where.get(uid);
    if ((i === undefined || F.buf.uid[i] !== uid) && mapped !== frame) {
      mapped = frame; where.clear();
      for (let k = 0; k < F.buf.count; k++) if (F.buf.zone[k]) where.set(F.buf.uid[k]!, k);
      i = where.get(uid);
    }
    return i !== undefined && F.buf.uid[i] === uid ? i : -1;
  };
  const nearEater = (x: number, z: number) => {
    const B = F.buf;
    for (let i = 0; i < B.count; i++) if ((B.clip[i] === CLIP.eat || B.clip[i] === CLIP.drink) && Math.abs(B.x[i]! - x) < 2.2 && Math.hypot(B.x[i]! - x, B.z[i]! - z) < 2.2) return true;
    return false;
  };
  /** Keeps a group walking together from all carrying the same kind of bag. */
  const share = (kit: Kit, who: Who, x: number, z: number) => {
    const near: Thing[] = [];
    for (const t of tracks.values()) if (t.c && frame - t.seen < 300 && Math.abs(t.x - x) < 3 && Math.hypot(t.x - x, t.z - z) < 3) {
      const b = t.kit.left ?? (hangs(t.kit.right) ? t.kit.right : undefined);
      if (b) near.push(b);
    }
    if (!near.length) return;
    const mine = kit.left ?? kit.right!;
    if (near.length > 1 || rnd(who.key, 330) < 0.45) { kit.left = kit.right = kit.armL = kit.armR = undefined; kit.nod = 0; return; }
    let b = mine;
    for (let k = 2; k < 8 && near.includes(b); k++) b = bagFor(who.key, !!who.female, k);
    if (kit.left) { kit.left = b; kit.tintL = tintFor(b, who.key, 1); } else { kit.right = b; kit.tintR = tintFor(b, who.key); }
  };
  /** Someone on foot in a hawker hall, whether the hall placed them or the table groups added them. */
  const inHallTrack = (uid: number, L: Look, i: number, g: Group | null, h: Hall, place: Place | null, led: FootPart | undefined): Track => {
    const B = F.buf, key = B.seed[i]! & 0x7fffffff, clip = place && place.kind === 0 ? place.clip : B.clip[i]!;
    const x = B.x[i]!, y = B.y[i]!, z = B.z[i]!, id = g?.def.id ?? '';
    const staff = led?.apron || clip === CLIP.work || id.endsWith(':staff') || id.endsWith('-staff');
    const cleaner = staff ? led?.move === 'clear' : !led && clip === CLIP.walk && rnd(key, 73) < 0.06;
    const ok = eligible(L) && !seatedClip(clip) && !B.act[i];
    const c = ok ? cast(L, wantIn(h, key, L, cleaner ? 'clean' : staff ? 'cook' : 'eat'), x, z) : null;
    const who: Who = c ? whoIs(c, key, x, z, place?.kind === 0 ? place.h : B.heading[i]!, clip, staff) : { key, x, z, yaw: 0, clip };
    // The table groups already hand trays to many walkers.
    const kit = hallKit(who, foot.part ? 0.1 : 0.4, cleaner && !staff);
    const t: Track = { bagL: kit.left ?? 'dabao', bagR: 'dabao', uid, key, look: L, v: 'mall', g: g!, place, c, who, kit, seen: frame, lvl: -1, mix: 0, x, y, z, part: null, staged: false, give: 0, still: 0, hall: h, led };
    tracks.set(uid, t);
    return t;
  };
  /** The track of someone this layer draws, or null to leave them. */
  const track = (uid: number, L: Look, slot = -1): Track | null => {
    let t = tracks.get(uid);
    if (t && (t.look === L || t.hall)) return t.c ? t : null;
    const i = slot >= 0 ? slot : slotOf(uid), B = F.buf, s = sim();
    if (i < 0 || !s || !B.zone[i]) return null;
    const a = s.out[i]!, g = s.uid[a] === uid && s.grp[a]! >= 0 ? s.groups[s.grp[a]!] : null, v = g && venue(g);
    if (!v && inHall && hallsOn()) {
      const led = foot.part?.(uid), h = g ? hall(g) : led ? hallNamed(led.venue, start2.byDay) : null;
      if (!h) return null;
      t = inHallTrack(uid, L, i, g ?? null, h, g ? s.place[a] ?? null : null, led);
      return t.c ? t : null;
    }
    if (!g || !v) return null;
    const place = s.place[a] ?? null, key = B.seed[i]! & 0x7fffffff, staff = B.style[i] === STAFF;
    const clip = place && place.kind === 0 ? place.clip : B.clip[i]!;
    const x = B.x[i]!, y = B.y[i]!, z = B.z[i]!;
    const ok = eligible(L) && clip !== CLIP.eat && clip !== CLIP.drink && !dining(B, i, nearEater) && !B.act[i] && foot.lead?.(uid) === undefined && !(served.tables.size && seatedAt(B, i) && placeAt(served.tables.values(), x, y, z, B.seat[i]!));
    const c = ok ? cast(L, want(v, key, L, staff, clip), x, z) : null;
    const who: Who = c ? whoIs(c, key, x, z, place?.kind === 0 ? place.h : B.heading[i]!, clip, staff) : { key, x, z, yaw: 0, clip };
    const kit = kitFor(v, who);
    if (v === 'mall' && c && (kit.left || hangs(kit.right))) share(kit, who, x, z);
    t = { bagL: kit.left ?? (hangs(kit.right) ? kit.right! : bagFor(key, !!who.female)), bagR: bagFor(key, false, 1), uid, key, look: L, v, g, place, c, who, kit, seen: frame, lvl: -1, mix: 0, x, y, z, part: null, staged: false, give: 0, still: 0 };
    tracks.set(uid, t);
    return c ? t : null;
  };

  // ---------------------------------------------------------------- behaviour
  const played = (act: ActName, flip: boolean, seat: number, scale: number) => bake(act, flip, seat / scale);
  const scaleOf = (c: Casting, s: number) => s * Math.min(1.03, Math.max(0.97, 1.7 / people[c.i]!.height));

  /** Whether someone may stand here without blocking a walkway or crowding others. */
  const open = (g: Group, x: number, y: number, z: number, gap = 0.7, lane = 0.5, skip?: (i: number) => boolean) => {
    if (g.room && !g.room.free(x, y, z, 0.25, 0.25)) return false;
    if (lane > 0) for (const o of sim()!.groups) {
      if (!o || !o.active || x < o.box.minX - 3 || x > o.box.maxX + 3 || z < o.box.minZ - 3 || z > o.box.maxZ + 3) continue;
      for (const e of o.edges) {
        if (e.kind !== K_WALK) continue;
        e.project(x, z, 0, e.n);
        if (AT.d < lane && Math.abs(e.y[AT.i]! - y) < 1.5) return false;
      }
    }
    const B = F.buf;
    for (let i = 0; i < B.count; i++) {
      if (Math.abs(B.x[i]! - x) > gap + 3 || Math.abs(B.z[i]! - z) > gap + 3 || Math.abs(B.y[i]! - y) > 1.5 || isLocomotion(B.clip[i]!)) continue;
      // Where this layer stood them, when it moved them.
      const r = tracks.get(B.uid[i]!)?.part, ox = r && !r.ride ? r.role.x : B.x[i]!, oz = r && !r.ride ? r.role.z : B.z[i]!;
      if (Math.abs(ox - x) < gap && Math.hypot(ox - x, oz - z) < gap && !skip?.(i)) return false;
    }
    for (const l of gatherings.values()) for (const k of l) if (k.on && k.guests && Math.abs(k.e.x - x) < 5 && Math.abs(k.e.z - z) < 5) {
      for (const e of k.guests) if (Math.abs(e.y - y) < 1.5 && Math.hypot(e.role.x - x, e.role.z - z) < gap) return false;
    }
    return true;
  };

  const clans = new WeakMap<Group, Map<number, Place[]>>();
  const clanOf = (g: Group, p: Place) => {
    if (!p.clan) return [p];
    let m = clans.get(g);
    if (!m) { clans.set(g, (m = new Map())); for (const o of g.spots) { const l = m.get(o.clan); if (l) l.push(o); else m.set(o.clan, [o]); } }
    return m.get(p.clan) ?? [p];
  };

  /** Heading toward the nearest planting around a point, preferring the way someone already faces. */
  const bedNear = (g: Group, x: number, y: number, z: number, yaw: number): [number, number] | null => {
    const c = centrepiece(x, z);
    if (c) return c;
    const room = g.room;
    if (!room) return null;
    let best: [number, number] | null = null, top = Infinity;
    for (let k = 0; k < 12; k++) {
      const a = ((k + 1) >> 1) * (k % 2 ? 1 : -1) * (Math.PI / 6), h = yaw + a, fx = -Math.sin(h), fz = -Math.cos(h);
      for (let d = 0.5; d <= 3; d += 0.5) if (!room.free(x + fx * d, y, z + fz * d, 0.1, 0.3)) {
        const s = d + Math.abs(a) * 0.6;
        if (s < top) { top = s; best = [h, d]; }
        break;
      }
    }
    return best;
  };
  /** Turns a party in the conservatory toward the planting beside it. */
  const faceBed = (v: Venue, g: Group, m: Who[], y: number) => {
    if (v !== 'dome' || isSeat(m[0]!.clip) || m[0]!.staff) return;
    let x = 0, z = 0;
    for (const b of m) { x += b.x / m.length; z += b.z / m.length; }
    const h = bedNear(g, x, y, z, m[0]!.yaw);
    if (h) for (const b of m) { b.yaw = h[0]; b.reach = h[1]; b.bed = true; }
  };
  /** Whether others crowd around a party in the conservatory. */
  const crowd = (v: Venue, m: Who[], y: number, own?: (i: number) => boolean) => {
    if (v !== 'dome' || isSeat(m[0]!.clip)) return;
    const B = F.buf;
    let n = 0;
    for (let i = 0; i < B.count && n < 3; i++) {
      if (Math.abs(B.x[i]! - m[0]!.x) > 5 || Math.abs(B.y[i]! - y) > 1.5 || own?.(i)) continue;
      for (const b of m) if (Math.hypot(B.x[i]! - b.x, B.z[i]! - b.z) < 1.6) { n++; break; }
    }
    if (n >= 3) for (const b of m) b.tight = true;
  };
  /** Steps a party standing on a conservatory path up to the planting, leaving room to pass. */
  const approach = (m: Who[], free: (x: number, z: number) => boolean) => {
    const b0 = m[0]!;
    if (!b0.bed || !b0.tight || (b0.reach ?? 0) < 1.2) return;
    const fx = -Math.sin(b0.yaw), fz = -Math.cos(b0.yaw);
    for (let d = Math.min(1.6, b0.reach! - 0.8); d >= 0.4; d -= 0.4) {
      if (!m.every((b) => free(b.x + fx * d, b.z + fz * d))) continue;
      for (const b of m) { b.x += fx * d; b.z += fz * d; b.reach = b.reach! - d; }
      return;
    }
  };
  /** Someone standing right by the camera turns partly away from it. */
  const avert = (r: Role, clip: number) => {
    if (isSeat(clip) || clip === CLIP.kneel || Math.hypot(r.x - camX, r.z - camZ) > 3.2) return;
    const eye = headingOf(camX - r.x, camZ - r.z), d = wrap(r.yaw - eye);
    if (Math.abs(d) < 1.1) r.yaw = eye + (d < 0 ? -1.1 : 1.1);
  };

  const settle = (t: Track, slot: number, fresh: boolean) => {
    const B = F.buf, s = sim()!, p = t.place;
    t.staged = true;
    if (t.hall) { settleHall(t, t.hall, slot, fresh); return; }
    if (!p) return;
    const scale = (o: Track) => scaleOf(o.c!, o.look.scale);
    if (p.kind !== 0) {
      if (B.clip[slot] === CLIP.ride) t.part = { role: { x: 0, z: 0, yaw: 0, act: 'ride', flip: false }, baked: bake(riding(t.v, t.who), rnd(t.key, 3) < 0.5), clock: 0, ox: 0, oz: 0, w: 1, live: true, kind: 'ride', ride: true };
      return;
    }
    const slots: number[] = [slot], ts: Track[] = [t];
    const seated = isSeat(p.clip);
    if (p.clip !== CLIP.kneel && !t.who.staff) for (const o of clanOf(t.g, p)) {
      if (o === p || o.agent < 0 || isSeat(o.clip) !== seated || ts.length >= 4) continue;
      const uid = s.uid[o.agent]!, j = slotOf(uid);
      if (j < 0 || !F.lookAt) continue;
      const k = track(uid, F.lookAt(j), j);
      if (!k || k.staged || Math.hypot(B.x[j]! - B.x[slot]!, B.z[j]! - B.z[slot]!) > 3) continue;
      slots.push(j); ts.push(k);
    }
    const m = ts.map((k, n) => ({ ...k.who, x: B.x[slots[n]!]!, z: B.z[slots[n]!]! }));
    const y = B.y[slot]!, d = Math.hypot(m[0]!.x - camX, m[0]!.z - camZ);
    const hidden = fresh || frame - arrived < 6 || d > 35 || !seen(m[0]!.x, y, m[0]!.z);
    const free = hidden && t.g.room ? (x: number, z: number) => Math.hypot(x - camX, z - camZ) > 2.5 && open(t.g, x, y, z, t.v === 'dome' ? 0.65 : 0.7, t.v === 'dome' ? 0 : 0.4, (i) => slots.includes(i)) : null;
    const spot: Spot = spotAt(t.v, m[0]!.x, y, m[0]!.z, m[0]!.yaw, t.g.def.id);
    if (hidden) faceBed(t.v, t.g, m, y);
    crowd(t.v, m, y, (i) => slots.includes(i));
    if (free && t.v === 'dome') approach(m, free);
    const sc = staged(t.v, spot, m, free, d < 30 ? headingOf(camX - m[0]!.x, camZ - m[0]!.z) : undefined);
    if (hidden) for (const r of sc.roles) avert(r, p.clip);
    if (hidden && sc.kind === 'photo') sc.clock = 2 + sc.clock - time;
    sc.roles.forEach((r, n) => {
      const k = ts[n]!, j = slots[n]!;
      k.staged = true;
      k.part = { role: r, baked: played(r.act, r.flip, B.seat[j]!, scale(k)), clock: sc.clock, ox: B.x[j]!, oz: B.z[j]!, w: 1, live: true, kind: sc.kind, ride: false };
    });
  };

  const staged = (v: Venue, spot: Spot, m: Who[], free: ((x: number, z: number) => boolean) | null, eye?: number) => {
    const sc = scene(v, spot, m, free, eye);
    return two() && late ? evening(v, sc, m) : sc;
  };
  /** Whether the table groups keep a figure's pose and what it holds. */
  const keeps = (l: FootPart | undefined) => !!l && !!l.move && l.kind !== 'queue';
  const settleHall = (t: Track, h: Hall, slot: number, fresh: boolean) => {
    const B = F.buf, s = sim()!, p = t.place, l = t.led;
    if (keeps(l) || l?.kind === 'walk') return;
    if (p && p.kind !== 0) {
      if (B.clip[slot] === CLIP.ride) t.part = { role: { x: 0, z: 0, yaw: 0, act: 'ride', flip: false }, baked: bake(riding('museum', t.who), rnd(t.key, 3) < 0.5), clock: 0, ox: 0, oz: 0, w: 1, live: true, kind: 'ride', ride: true };
      return;
    }
    if (!p && !l) return;
    const slots = [slot], ts = [t];
    if (p && !t.who.staff && F.lookAt) for (const o of clanOf(t.g, p)) {
      if (o === p || o.agent < 0 || ts.length >= 3) continue;
      const uid = s.uid[o.agent]!, j = slotOf(uid);
      if (j < 0) continue;
      const k = track(uid, F.lookAt(j), j);
      if (!k || k.staged || k.who.staff || Math.hypot(B.x[j]! - B.x[slot]!, B.z[j]! - B.z[slot]!) > 2.5) continue;
      slots.push(j); ts.push(k);
    }
    const m = ts.map((k, n) => ({ ...k.who, x: B.x[slots[n]!]!, z: B.z[slots[n]!]! }));
    const job = !l ? (t.g.def.id.endsWith('-market') ? 'market' : undefined) : l.kind === 'queue' ? (l.nth ? 'queue' : 'order') : l.kind === 'chat' ? (l.nth ? 'hear' : 'lead') : undefined;
    const sc = hallScene(h, m, job);
    const hidden = fresh || frame - arrived < 6 || !seen(m[0]!.x, B.y[slot]!, m[0]!.z);
    if (hidden && sc.kind === 'lone') avert(sc.roles[0]!, m[0]!.clip);
    sc.roles.forEach((r, n) => {
      const k = ts[n]!, j = slots[n]!;
      k.staged = true;
      k.part = { role: r, baked: bake(r.act, r.flip), clock: sc.clock, ox: B.x[j]!, oz: B.z[j]!, w: 1, live: true, kind: sc.kind, ride: false };
    });
  };

  const clockOf = (b: Played, clock: number, key: number) => (b.act.sync ? time + clock + (two() && late ? rnd(key, 79) * 0.5 : 0) : time * (0.9 + 0.2 * rnd(key, 77)) + rnd(key, 78) * 20);

  // ---------------------------------------------------------------- extra visitors
  const groupNear = (v: Venue, x: number, y: number, z: number): Group | null => {
    let best: Group | null = null, bd = Infinity;
    for (const g of sim()!.groups) {
      if (!g || !(g.active || (two() && dormant(g, sim()!.hour))) || venue(g) !== v || g.style === STAFF || g.def.id.includes('escalator')) continue;
      if (!best) best = g;
      for (const p of g.spots) { const d = Math.hypot(p.x - x, (p.y - y) * 4, p.z - z); if (d < bd) { bd = d; best = g; } }
    }
    return best;
  };
  const layHall = (h: Hall): Gathering[] => {
    const gs = sim()!.groups.filter((g): g is Group => !!g && g.active && hall(g) === h && g.spots.length > 0);
    const g = gs.find((o) => o.def.id.endsWith('-queue') || o.def.id.endsWith(':queue')) ?? gs[0], crew = gs.find((o) => o.def.id.endsWith('-staff')) ?? g;
    if (!g || !crew) return [];
    const y = g.spots[0]!.y, spots = h === 'complex' ? [] : gs.flatMap((o) => o.spots);
    // A long hall's floor may slope, so take the height of the nearest place.
    const floor = (m: More) => {
      let f = y, bd = Infinity;
      for (const p of spots) { const d = (p.x - m.x) ** 2 + (p.z - m.z) ** 2; if (d < bd) { bd = d; f = p.y; } }
      return f;
    };
    return moreIn(h).map((m, i) => ({ e: { x: m.x, y: floor(m), z: m.z, yaw: m.yaw, n: m.n, spot: 'open' as Spot, rank: m.rank }, key: (i + 1) * 6007 + 31, g: m.job === 'help' ? crew : g, guests: null, on: false, fade: 0, tried: false, m, hall: h }));
  };
  const fillHall = (G: Gathering, h: Hall, M: More, cut: boolean): Guest[] | null => {
    const { key, g, e } = G, line = M.job === 'queue' || M.job === 'order', help = M.job === 'help';
    const clear = (x: number, z: number) => !cut || Math.hypot(x - camX, z - camZ) > 3.5;
    const free = (x: number, z: number) => clear(x, z) && open(g, x, e.y, z, 0.7, 0.3);
    if (!clear(e.x, e.z)) return null;
    let laid = M.at;
    if (laid) {
      const B = F.buf;
      const room = ([x, z]: [number, number, number]) => {
        // Between the tables nobody new stands close to the eye.
        if (!clear(x, z) || (cut && !line && Math.hypot(x - camX, z - camZ) < 6)) return false;
        for (let i = 0; i < B.count; i++) if (Math.abs(B.x[i]! - x) < 0.6 && Math.abs(B.z[i]! - z) < 0.6 && !isLocomotion(B.clip[i]!)) return false;
        return true;
      };
      const ok = laid.filter(room);
      if (!ok.length || (ok.length < laid.length && !line)) return null;
      laid = ok;
    } else if (help) { const B = F.buf; for (let i = 0; i < B.count; i++) if (Math.abs(B.x[i]! - e.x) < 0.8 && Math.abs(B.z[i]! - e.z) < 0.8) return null; }
    else if (!open(g, e.x, e.y, e.z, line ? 0.62 : 1.2, line ? 0.25 : 0.3)) return null;
    const pts = laid ?? (e.n > 1 ? party(key, e.x, e.z, e.yaw, e.n, free) : [[e.x, e.z] as [number, number]]);
    const m: Who[] = [], cs: Casting[] = [], scales: number[] = [];
    let female = rnd(key, 1) < 0.5;
    pts.forEach(([x, z], i) => {
      const k = key + i * 31, L = makeLook(k >>> 0, styleIndex('mixed'), BODY.adult), job = help ? 'cook' : M.job === 'clear' ? 'clean' : 'eat';
      const w = wantIn(h, k, L, job);
      if (i) female = !female;
      w.female = female;
      const c = cast(L, w, x, z);
      if (!c) return;
      m.push(whoIs(c, k, x, z, laid ? laid[i]![2] : e.yaw, CLIP.stand, job !== 'eat')); cs.push(c); scales.push(scaleOf(c, L.scale));
    });
    if (!m.length) return null;
    const sc = hallScene(h, m, M.job === 'chat' && m.length < 2 ? 'seek' : laid && line && laid[0] === M.at![0] ? 'order' : M.job);
    return sc.roles.map((r, i) => ({ bagL: 'dabao' as Thing, bagR: 'dabao' as Thing, key: m[i]!.key, c: cs[i]!, scale: scales[i]!, baked: bake(r.act, r.flip), role: r, clock: sc.clock, y: e.y,
      v: 'mall' as Venue, Z: g.light ?? OUT, kind: sc.kind, seated: false, lvl: -1, d: 0, fade: 1 }));
  };
  const lay = (v: Venue): Gathering[] => {
    const out: Gathering[] = [], seed = v.length * 104729 + v.charCodeAt(1);
    const add = (e: Extra, g: Group | null) => { if (g) out.push({ e, key: (out.length + 1) * 7919 + seed, g, guests: null, on: false, fade: 0, tried: false }); };
    for (const e of extras(v)) add(e, groupNear(v, e.x, e.y, e.z));
    if (v === 'temple') return out;
    // Others pause beside the walkways.
    const step = v === 'dome' ? 5 : v === 'mall' ? 12 : 8;
    for (const g of sim()!.groups) if (g && g.active && venue(g) === v && g.room) for (const e of g.edges) {
      if (e.kind !== K_WALK) continue;
      for (let s = 2; s < e.len - 2; s += step) {
        const k = out.length * 131 + seed;
        e.at(s + rnd(k, 1) * step * 0.6);
        const sg = rnd(k, 2) < 0.5 ? 1 : -1, nx = AT.tz * sg, nz = -AT.tx * sg;
        const n = rnd(k, 3) < (v === 'dome' ? 0.75 : 0.55) ? (rnd(k, 4) < 0.25 ? 3 : 2) : 1;
        add({ x: AT.x, y: AT.y, z: AT.z, yaw: headingOf(nx, nz), n, spot: 'open', rank: (v === 'dome' ? 0.15 : v === 'mall' ? 0.6 : 0.45) + rnd(k, 5) * 0.8, side: [nx, nz] }, g);
      }
    }
    return out;
  };
  /** Finds where beside a walkway someone can stop. */
  const roadside = (v: Venue, G: Gathering): Extra | null => {
    const { e, g, key } = G, room = g.room!, dome = v === 'dome', most = dome ? 4 : 2.6;
    let [nx, nz] = e.side!, d = 0;
    for (let k = 0; k < 2; k++) {
      d = 0;
      while (d < most && room.free(e.x + nx * (d + 0.25), e.y, e.z + nz * (d + 0.25), dome ? 0.25 : 0.3, 0.25)) d += 0.25;
      if (d >= (dome ? 0.75 : 1)) break;
      if (k) return null;
      nx = -nx; nz = -nz;
    }
    const off = dome ? d - 0.15 : Math.min(d - 0.2, 1.3 + rnd(key, 6) * 0.8), x = e.x + nx * off, z = e.z + nz * off;
    const y = room.floor(x, e.y, z);
    if (!Number.isFinite(y) || inGallery(v, x, y, z)) return null;
    let yaw = headingOf(nx, nz), spot = spotAt(v, x, y, z, yaw, g.def.id);
    if (v === 'dome' && d >= most) yaw = headingOf(camX - x, camZ - z) + Math.PI + (rnd(key, 7) - 0.5) * 1.6;
    if (v !== 'dome' && (spot === 'open' || spot === 'hall' || spot === 'art')) {
      if (spot === 'art' && d >= most) spot = 'open';
      if (spot !== 'art') yaw = rnd(key, 8) * 6.283;
    }
    return { ...e, x, y, z, yaw, spot };
  };
  const fill = (v: Venue, G: Gathering, cut: boolean): Guest[] | null => {
    const { key, g } = G, B = F.buf, e = G.e.side ? roadside(v, G) : G.e;
    if (!e) return null;
    const fixed = !!e.seat || !!e.kneel || !!e.staff;
    if (fixed && !e.staff) for (let i = 0; i < B.count; i++) if (Math.abs(B.y[i]! - e.y) < 1 && Math.hypot(B.x[i]! - e.x, B.z[i]! - e.z) < 0.6 && !isLocomotion(B.clip[i]!)) return null;
    const lane = e.side ? (v === 'dome' ? 0.55 : 0.8) : e.spot === 'rail' || e.spot === 'niche' || e.spot === 'front' ? 0.35 : 0.6;
    const clear = (x: number, z: number) => !cut || Math.hypot(x - camX, z - camZ) > 3.5;
    const free = (x: number, z: number) => clear(x, z) && open(g, x, e.y, z, 0.9, lane);
    if (!fixed) {
      if (!clear(e.x, e.z) || !open(g, e.x, e.y, e.z, e.side ? (v === 'dome' ? 2.4 : 2.6) : 1.1, lane)) return null;
      // Keep out of the way of anyone about to walk through.
      if (cut) for (let i = 0; i < B.count; i++) {
        if (!isLocomotion(B.clip[i]!) || Math.abs(B.x[i]! - e.x) > 4 || Math.abs(B.z[i]! - e.z) > 4 || Math.abs(B.y[i]! - e.y) > 1.5) continue;
        const h = B.heading[i]!, ox = e.x - B.x[i]!, oz = e.z - B.z[i]!, f = -ox * Math.sin(h) - oz * Math.cos(h);
        if (f > -0.8 && f < 3 && Math.abs(ox * Math.cos(h) - oz * Math.sin(h)) < 0.8) return null;
      }
    }
    // Before a painting seen along its wall, a pair would stand one behind the other.
    const endOn = cut && v === 'museum' && e.spot === 'art' && Math.abs(Math.cos(e.yaw - headingOf(camX - e.x, camZ - e.z))) < 0.45;
    const pts = fixed ? [[e.x, e.z] as [number, number]] : party(key, e.x, e.z, e.yaw, endOn ? 1 : e.n, free);
    const clip = e.kneel ? CLIP.kneel : e.seat ? CLIP.sit : e.spot === 'bed' ? CLIP.look : e.side && e.spot === 'open' && pts.length > 1 ? CLIP.talk : CLIP.stand;
    const m: Who[] = [], cs: Casting[] = [], scales: number[] = [];
    let female = rnd(key, 1) < 0.5;
    const senior = rnd(key, 2) < (v === 'temple' ? 0.35 : 0.15);
    pts.forEach(([x, z], i) => {
      const k = key + i * 31, L = makeLook(k >>> 0, styleIndex(e.staff ? 'staff' : STYLE[v]), senior ? BODY.senior : BODY.adult);
      const w = want(v, k, L, !!e.staff, clip);
      if (i) female = rnd(k, 1) < 0.7 ? !female : female;
      w.female = female; w.senior = senior && !e.staff;
      const c = cast(L, w, x, z);
      if (!c) return;
      m.push(whoIs(c, k, x, z, e.yaw, clip, !!e.staff)); cs.push(c); scales.push(scaleOf(c, L.scale));
    });
    if (!m.length) return null;
    const d = Math.hypot(e.x - camX, e.z - camZ);
    if (!fixed) { faceBed(v, g, m, e.y); crowd(v, m, e.y); }
    const sc = staged(v, e.spot, m, fixed ? null : (x, z) => clear(x, z) && open(g, x, e.y, z, 0.8, v === 'dome' ? 0 : 0.2), d < 30 ? headingOf(camX - e.x, camZ - e.z) : undefined);
    if (sc.kind === 'photo') sc.clock = 2 + sc.clock - time;
    if (e.kneel && !e.bench) sc.roles[0]!.act = openKneel(m[0]!);
    return sc.roles.map((r, i) => {
      const f = !fixed && g.room ? g.room.floor(r.x, e.y, r.z) : NaN;
      return { bagL: bagFor(m[i]!.key, !!m[i]!.female), bagR: bagFor(m[i]!.key, false, 1), key: m[i]!.key, c: cs[i]!, scale: scales[i]!, baked: played(r.act, r.flip, e.seat ?? 0.45, scales[i]!), role: r, clock: sc.clock, y: Number.isFinite(f) ? f : e.y,
        v, Z: g.light ?? OUT, kind: sc.kind, seated: fixed && !e.staff, lvl: -1, d: 0, fade: 1 };
    });
  };

  const rowOf = (e: Extra) => Math.max(0, (toLocal('temple', e.x, e.y, e.z)[2] + 6) / 1.85);
  const tend = (at: Venue | Hall) => {
    let l = gatherings.get(at);
    const isHall = at === 'maxwell' || at === 'complex' || at === 'lps', v = at as Venue;
    if (!l || (l.length && !present(l[0]!.g))) { l = isHall ? layHall(at) : lay(v); if (l.length) gatherings.set(at, l); }
    const s = sim()!, eve = two() && late, cut = frame - arrived < 6, far = plan.dist[2] + 8;
    const rite = v === 'temple' && two() ? service(s.hour) : 0;
    const share = isHall ? (at === 'complex' ? tune2.hall : tune2.spare) * plan.extra * hallBusy(s.hour)
      : rite > 0 ? Math.max(tune.extra * FILL[v] * plan.extra * Math.min(1, BUSY[v](s.hour) * 1.15), rite * 0.36 * tune2.extra * plan.extra)
      : eve ? Math.min(1.1, tune.extra * FILL[v] * plan.extra * tune2.extra * Math.min(1, BUSY[v](s.hour) * 1.4))
      : tune.extra * FILL[v] * plan.extra * Math.min(1, BUSY[v](s.hour) * 1.15);
    for (const G of l) {
      const { e } = G, d = Math.hypot(e.x - camX, e.z - camZ);
      if (d > far + 10) { G.on = false; G.guests = null; G.tried = false; continue; }
      if (G.on && G.guests) {
        // Give way to anyone the crowd stands in the same spot.
        const B = F.buf, r = G.guests[0]!;
        if (!e.staff) for (let i = 0; i < B.count; i++) if (Math.abs(B.x[i]! - r.role.x) < 0.5 && Math.abs(B.z[i]! - r.role.z) < 0.5 && Math.abs(B.y[i]! - r.y) < 1 && !isLocomotion(B.clip[i]!)) { G.on = false; break; }
        continue;
      }
      if (G.guests) continue;
      if (d > far || G.tried) continue;
      // On arrival the middle distance in view fills first.
      const front = cut && d > 4.5 && d < 20 && !e.bench && Math.abs(camY - e.y - 1.6) < 2 && seen(e.x, e.y, e.z) ? (e.side ? 0.35 : 0.2) : 0;
      // At the evening service the front rows fill first.
      const rank = rite > 0 && e.bench ? (e.rank - 0.66) * 0.6 + rowOf(e) * 0.06 : e.rank;
      if (G.m?.open && !G.m.open(s.hour)) { G.tried = true; continue; }
      if (!(rank - front < share || (e.staff && share > 0.05))) { if (!cut || frame - arrived >= 5) G.tried = true; continue; }
      const hidden = cut || d > 35 || !seen(e.x, e.y, e.z);
      if (!hidden) continue;
      // Nobody new appears in front of the lens.
      if (cut && !e.staff && d < (e.kneel || e.seat ? (rite > 0 ? 3 : 2) : 3.8) && Math.abs(camY - e.y - 1.6) < 1.5) { G.tried = true; continue; }
      G.tried = true;
      G.guests = G.m ? fillHall(G, G.hall!, G.m, cut) : fill(v, G, cut);
      if (G.guests) { G.on = true; G.fade = cut || !seen(e.x, e.y, e.z) ? 1 : 0; }
    }
  };

  const standing: Guest[] = [];
  const gather = () => {
    queue.length = 0; next = 0; standing.length = 0;
    const s = sim();
    if (!s || tune.extra <= 0) return;
    const dt = Math.min(F.frame.dt, 0.1), far = plan.dist[2];
    if (frame - arrived < 6 || (scan -= F.frame.dt) <= 0) {
      scan = 0.5;
      const vs = new Set<Venue | Hall>();
      for (const g of s.groups) if (present(g)) vs.add((venue(g!) ?? hall(g!))!);
      for (const v of gatherings.keys()) if (!vs.has(v)) gatherings.delete(v);
      for (const v of vs) tend(v);
    }
    for (const l of gatherings.values()) for (const G of l) {
      if (!G.guests) continue;
      G.fade = G.on ? Math.min(1, G.fade + dt * 1.5) : G.fade - dt * 1.5;
      if (G.fade <= 0 && !G.on) { G.guests = null; continue; }
      for (const e of G.guests) {
        const { x, z } = e.role, d = Math.hypot(x - camX, e.y + 0.9 - camY, z - camZ);
        if (d < 32 && !e.seated) standing.push(e);
        if (d > far || (d > 4 && !seen(x, e.y, z))) continue;
        let fade = Math.max(0, G.fade) * Math.min(1, (far - d) / 6);
        if (d < 16) fade *= F.focus ? crowdFocusFade(x, e.y, z, false, (e.key | 0x40000000) >>> 0) : camY < e.y + 2.2 ? Math.min(1, Math.max(0, (Math.hypot(x - camX, z - camZ) - 0.6) / 0.5)) : 1;
        if (fade <= 0.01) continue;
        e.d = d; e.fade = fade; queue.push(e);
      }
    }
    queue.sort((a, b) => a.d - b.d);
  };
  /** How far sideways a walker steps to pass someone standing in the way. */
  const aside = (t: Track, x: number, y: number, z: number, yaw: number) => {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let push = 0;
    for (const e of standing) {
      const ox = e.role.x - x, oz = e.role.z - z;
      if (Math.abs(ox) > 3 || Math.abs(oz) > 3 || Math.abs(e.y - y) > 1) continue;
      const f = ox * fx + oz * fz, l = ox * rx + oz * rz;
      if (f < -0.6 || f > 2.6 || Math.abs(l) > 0.8) continue;
      const k = Math.min(1, (2.6 - f) / 1.6, (f + 0.6) / 0.5), want = (l > 0 ? l - 0.8 : l + 0.8) * k;
      if (Math.abs(want) > Math.abs(push)) push = want;
    }
    if (push && t.g?.room && !t.g.room.free(x + rx * push, y, z + rz * push, 0.2, 0.3)) push = 0;
    return push;
  };

  // ---------------------------------------------------------------- drawing
  const put = (o: number, a: number, b: number, c: number, d: number) => { const D = batch.inst; D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; };
  const tint = (o: number, hex: number, k = 1) => { col.setHex(hex).multiplyScalar(k); put(o, col.r, col.g, col.b, 0); };
  const level = (d: number, was: number, i: number) => {
    const pieces = batch.bodies[i]!;
    if (F.forceLod >= 0) return Math.min(2, F.forceLod);
    for (let k = 0; k < 3; k++) {
      const h = was >= 0 && was <= k ? 1.12 : 1;
      if (d < plan.dist[k]! * h && per[k]! < plan.max[k]! && batch.tris + pieces[k]!.index.length / 3 <= plan.tris * h) return k;
    }
    return d < plan.dist[2] && batch.tris < plan.tris * 1.3 ? 2 : -1;
  };
  const widen = (s: number) => { for (let j = 0; j < 3; j++) { pose[(5 + j) * 8 + 4] -= s; pose[(8 + j) * 8 + 4] += s; } };
  const prop = (t: Thing | undefined, left: boolean, lvl: number, shade: boolean) => {
    if (!t || (lvl > 1 && !hangs(t) && gripOf(t) !== 'both')) return;
    const p = batch.props.get(t === 'phone' || t === 'phoneWide' ? 'handset' : hangs(t) && !left ? t + 'R' : t);
    if (!p) return;
    batch.add(p);
    if (shade && hangs(t)) batch.cast(p);
  };
  const lit = [0, 0, 0, 0], glance: [number, number] = [0, 0];
  const draw = (who: object, c: Casting, v: Venue, lvl: number, x: number, y: number, z: number, yaw: number, scale: number, fade: number, xf: number, Z: LightZone, seated: boolean, d: number, w0 = 0, w1 = 0, w2 = 0, w3 = 0) => {
    const p = people[c.i]!, k = tune.light[v];
    const o = batch.openFor(c.i, pose, tuck[0]!, tuck[1]!, who);
    put(o, x, y, z, yaw); put(o + 4, scale, fade, xf, c.gain); put(o + 8, w0, w1, Math.min(w2, p.kind === 'senior' ? 0.05 : 0.015) * 0.6, w3);
    put(o + 12, c.dye[0], c.dye[1], c.dye[2], c.dye[3]);
    if (two() && (inHall || night > 0)) {
      const at = inHall ?? v, L4 = light2(Z, inHall ? tune2.day[inHall] : { k }, tune2.night[at], night, lit);
      put(o + 16, L4[0]!, L4[1]!, L4[2]!, L4[3]!);
    } else put(o + 16, Z.r * k, Z.g * k, Z.b * k, Z.indoor);
    put(o + 20, Z.skyVis, topLum[c.i]!, p.hem > 0 ? (seated ? -1 : Math.min(0.7, Math.max(0.3, p.hem))) : 0, 0);
    batch.add(batch.bodies[c.i]![lvl]!);
    const shade = shadows && casters < plan.shadows && d < 28 && fade > 0.5 && Z.indoor < 0.7 && !(two() && night > 0.9);
    if (shade) { casters++; batch.cast(batch.bodies[c.i]![2]!); }
    return { o, shade };
  };
  /** Each person keeps their own kind of bag, whatever they do. */
  const holdAct = (b: Played, o: number, who: { key: number; bagL: Thing; bagR: Thing }, lvl: number, shade: boolean) => {
    const r = hangs(b.right) && !fixed(b.right) ? who.bagR : b.right, l = hangs(b.left) && !fixed(b.left) ? who.bagL : b.left;
    if (r) { tint(o + 28, tintFor(r, who.key)); prop(r, false, lvl, shade); }
    if (l) { tint(o + 24, tintFor(l, who.key, 1)); prop(l, true, lvl, shade); }
  };

  const drawExtras = (upTo: number) => {
    while (next < queue.length && queue[next]!.d <= upTo) {
      const e = queue[next++]!, p = people[e.c.i]!, lvl = level(e.d, e.lvl, e.c.i);
      e.lvl = lvl;
      if (lvl < 0 || !batch.room(e.c.i, lvl)) continue;
      per[lvl]!++;
      sample(e.baked, clockOf(e.baked, e.clock, e.key), pose, tuck);
      widen(p.shoulder); hold(pose, e.baked.right, e.baked.left, e.baked.upright);
      const { x, z, yaw } = e.role;
      const { o, shade } = draw(e, e.c, e.v, lvl, x, e.y, z, yaw, e.scale, e.fade, 0, e.Z, e.seated, e.d);
      holdAct(e.baked, o, e, lvl, shade);
      if (e.d < 20 && !e.baked.kneel) feet.add(pose, x, e.y, z, yaw, e.scale, e.fade * 0.9, true, e.v === 'dome' ? 0 : Math.max(e.Z.indoor, 0.5));
    }
  };

  // Acts are baked a few at a time, so the first sight of a crowd doesn't stall.
  const warm = (Object.keys(INDOOR) as ActName[]).filter((n) => !seatedAct(n));
  if (more) warm.unshift(...(Object.keys(MORE) as ActName[]));
  let timer: ReturnType<typeof setTimeout> | null = null;
  const heat = () => { const n = warm.pop(); if (n) { bake(n); timer = setTimeout(heat, 30); } };
  if (!capture) timer = setTimeout(heat, 100);

  const api = {
    enabled: true, snap: false,
    get active() { return active; },
    stats: () => {
      const acts: Record<string, number> = {};
      for (const t of shown) { const k = t.part?.live ? t.part.baked.name : keeps(t.led) ? 'led:' + t.led!.move : 'walk'; acts[k] = (acts[k] ?? 0) + 1; }
      let n = 0;
      for (const e of queue) if (e.lvl >= 0) { n++; acts['+' + e.baked.name] = (acts['+' + e.baked.name] ?? 0) + 1; }
      return { bodies: people.length, figures: batch.n, extra: n, triangles: batch.tris, perLod: [...per], textureMB: +((A.bytes + M.bytes + (other ? other.A.bytes + other.M.bytes : 0)) / 1048576).toFixed(2), format: A.format, hall: inHall, late,
        geometryMB: +(batch.bytes / 1048576).toFixed(2), downloadMB: +((got + (other?.bytes ?? 0)) / 1048576).toFixed(2), cpuMs: +cpu.toFixed(3), proven: batch.proven, broken: batch.broken, acts };
    },
    list: () => [...shown.map((t) => ({ uid: t.uid, id: people[t.c!.i]!.id, x: t.x, y: t.y, z: t.z, lvl: t.lvl, act: t.part?.live ? t.part.baked.name : 'walk' })),
      ...queue.filter((e) => e.lvl >= 0).map((e) => ({ uid: -1, id: people[e.c.i]!.id, x: e.role.x, y: e.y, z: e.role.z, lvl: e.lvl, act: e.baked.name }))],
    places: () => [...gatherings.values()].flat().map((G) => ({ ...G.e, on: G.on, tried: G.tried, n: G.guests?.length ?? 0 })),
    look: setLook, tune: [look[0].value, look[1].value],
    reset: () => { gatherings.clear(); tracks.clear(); stash.clear(); arrived = frame; },
    /** Switches the second set, keeping what each side had laid out. */
    more: (on: boolean) => {
      if (!more || on === on2) return;
      stash.set(on2, { tracks, gatherings });
      const o = stash.get(on);
      on2 = on; tracks = o?.tracks ?? new Map(); gatherings = o?.gatherings ?? new Map();
      if (!o) arrived = frame;
      live = false;
    },
    look2: (name: string | Partial<Tune2>) => {
      const t = typeof name === 'string' ? (name === 'base' ? start2 : LOOKS2[name] ?? start2) : { ...start2, ...name, day: { ...BASE2.day, ...name.day }, night: { ...BASE2.night, ...name.night } };
      if (t === tune2) return;
      if (t.extra !== tune2.extra || t.hall !== tune2.hall || t.spare !== tune2.spare || t.byDay !== tune2.byDay) { gatherings.clear(); tracks.clear(); arrived = frame; }
      tune2 = t;
    },
    load2: () => (more ? fetch2() : Promise.resolve()),
    plan: (p: Partial<Plan>) => { plan = { ...plan, ...p }; },
  };
  (globalThis as { __indoor?: unknown }).__indoor = api;
  const takes = (uid: number, slot: number, L: Look) => {
    const B = F.buf;
    if (Math.hypot(B.x[slot]! - camX, B.z[slot]! - camZ) > 30) return false;
    return !!track(uid, L, slot);
  };

  return {
    get maxLod() { return active ? 2 : base?.maxLod ?? 1; },
    get ownShadow() { return active && !(inHall && two()) ? true : !!base?.ownShadow; },
    get keepTo() { return base?.keepTo ?? 0; },
    keep: (uid, slot, d) => base?.keep?.(uid, slot, d) ?? false,
    assign: (L) => base?.assign?.(L) ?? null,
    adjust: (g) => base?.adjust?.(g),
    begin(f) {
      base?.begin(f);
      F = f; frame++; t0 = performance.now();
      const s = sim(), cam = f.frame.camera, e = cam.matrixWorld.elements;
      if (more) {
        night = Math.min(1, Math.max(0, Math.max(env.night, (0.2 - env.sunDir.y) / 0.2)));
        // Takes over as the daytime pedestrians begin to give way.
        const dusk = env.night >= (hands(f.frame.rain, f.race || !!f.frame.race) ? LATE : late || frame === 1 ? 0.45 : 0.6);
        if (dusk !== late) { late = dusk; live = false; if (two()) { tracks.clear(); gatherings.clear(); arrived = frame; } }
        if (!asking && s && (frame % 15 === 1 || !live) && s.groups.some((g) => !!g && ((g.active && (tune2.byDay || night > 0.1) && (!!hall(g) || !!venue(g))) || dormant(g, s.hour)))) {
          const p = fetch2();
          if (capture && ctx.track) void ctx.track(p);
        }
        if (two()) {
          const L8 = tune.look, N8 = tune2.look, at = (i: number) => L8[i]! + (N8[i]! - L8[i]!) * night;
          look[0].value.set(at(0), at(1), at(2), at(3)); look[1].value.set(at(4), at(5), at(6), at(7));
        } else if (batch.joined) { look[0].value.fromArray(tune.look, 0); look[1].value.fromArray(tune.look, 4); }
      }
      if (frame % 15 === 1 || !live) {
        live = !!s && s.groups.some(present);
        inHall = null; guests = null;
        if (live && hallsOn()) for (const g of s!.groups) if (g && g.active) { const h = hall(g); if (h && (!inHall || Math.hypot((g.box.minX + g.box.maxX) / 2 - e[12]!, (g.box.minZ + g.box.maxZ) / 2 - e[14]!) < 60)) inHall = h; if (h === 'lps' && g.def.id.endsWith(':queue')) guests = g.light; }
      }
      const was = active;
      active = live && api.enabled && !batch.broken && (always || two() || before(env.night, env.night < (active ? 0.6 : 0.45))) && !f.race && !f.frame.race;
      if (more) foot.takes = active && inHall && batch.proven ? takes : null;
      if (active && !was) since = frame;
      if (batch.proven && !proven) { proven = true; since = frame; arrived = frame; }
      shown.length = 0; queue.length = 0; next = 0; per.fill(0); casters = 0;
      batch.begin(e[12]!, e[13]!, e[14]!); feet.begin();
      if (!active) return;
      if (!(Math.hypot(e[12]! - camX, e[14]! - camZ) < 25)) { tracks.clear(); gatherings.clear(); stash.clear(); arrived = frame; }
      camX = e[12]!; camY = e[13]!; camZ = e[14]!;
      if ((frame & 255) === 0) for (const [k, t] of tracks) if (frame - t.seen > 900) tracks.delete(k);
      time = f.frame.time % 3600;
      frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      if (batch.proven) gather();
    },
    dress(uid, L, d, fresh) {
      if (active) {
        const t = d > plan.dist[2] + 25 ? tracks.get(uid) : track(uid, L);
        if (t?.c) { t.seen = Math.max(t.seen, frame - 3); return t.c.worn; }
      }
      return base?.dress?.(uid, L, d, fresh) ?? null;
    },
    offer(g: SeamFigure) {
      if (!active) return base ? base.offer(g) : -1;
      if (next < queue.length) drawExtras(g.dist);
      const t = F.buf.zone[g.slot] ? track(g.uid, g.look, g.slot) : null;
      if (!t || !t.c) return base ? base.offer(g) : -1;
      const I = g.inst, a = g.at, dt = F.frame.dt, B = F.buf, c = t.c;
      const fresh = g.fresh || frame - t.seen > 2 || dt > 1 || frame - since < 3;
      t.seen = frame; t.x = I[a]!; t.y = I[a + 1]!; t.z = I[a + 2]!;
      if (!batch.proven) return base ? base.offer(g) : -1;
      if (t.hall) {
        // A walker picks up a tray or sets it down.
        const l = foot.part?.(g.uid);
        if (l?.move !== t.led?.move) { t.led = l; t.part = null; t.staged = false; } else t.led = l;
      }
      const kept = keeps(t.led);
      let lvl = level(g.dist, t.mix > 0 ? t.lvl : -1, c.i);
      // Whoever gave up the table groups' apron for these clothes keeps them on.
      if (lvl < 0 && t.led?.apron && g.dist < 30) lvl = 2;
      const snap = fresh || api.snap || F.forceLod >= 0 || dt === 0;
      if (lvl >= 0) { t.mix = snap ? 1 : Math.min(1, t.mix + dt / HAND); t.lvl = lvl; per[lvl]!++; }
      else {
        t.mix = snap ? 0 : Math.max(0, t.mix - dt / HAND);
        if (t.mix <= 0) { t.lvl = -1; return -1; }
      }
      if (!batch.room(c.i, t.lvl)) { t.mix = 0; t.lvl = -1; return -1; }
      const p = people[c.i]!, K = t.kit;
      if (!t.staged) settle(t, g.slot, snap);

      if (t.place && t.place.kind !== 0 && t.part?.kind !== 'ride') {
        // A walker held up on the way finds something to do.
        const idle = g.clip === CLIP.stand || g.clip === CLIP.wait || g.clip === CLIP.look || g.clip === CLIP.phone;
        t.still = idle ? t.still + dt : 0;
        if (t.part && !idle && (t.part.w <= 0 || snap)) t.part = null;
        if (!t.part && idle && g.dist < 30 && K.right !== 'parcel' && !kept && (t.still > 1.2 || snap)) {
          const w: Who = { ...t.who, x: B.x[g.slot]!, z: B.z[g.slot]!, yaw: I[a + 3]!, clip: g.clip };
          faceBed(t.v, t.g, [w], t.y);
          crowd(t.v, [w], t.y, (i) => i === g.slot);
          const r: Role = { x: w.x, z: w.z, yaw: w.yaw, act: t.hall ? hallPause(w, K) : pausing(t.v, w, K), flip: rnd(t.key, 3) < 0.5 };
          avert(r, g.clip);
          t.part = { role: r, baked: bake(r.act, r.flip), clock: 0, ox: w.x, oz: w.z, w: snap ? 1 : 0, live: true, kind: 'pause', ride: false };
        }
      }
      const part = t.part;
      if (part) {
        part.live = part.ride ? g.clip === CLIP.ride : part.kind === 'pause' ? !isLocomotion(g.clip) && g.clip !== CLIP.sidestep && g.clip !== CLIP.ride : !isLocomotion(g.clip) && g.clip !== CLIP.sidestep && Math.abs(part.ox - B.x[g.slot]!) + Math.abs(part.oz - B.z[g.slot]!) < 0.5;
        part.w = snap ? (part.live ? 1 : 0) : part.live ? Math.min(1, part.w + dt * 2) : Math.max(0, part.w - dt * 3);
      }
      const acting = !!part && part.w >= 1;
      let right: Thing | undefined, left: Thing | undefined, stock = g.umbrella ? null : propOf(g.prop);
      if (!acting) {
        const sh = I[a + 23]!, holdL = I[a + 21]!;
        I[a + 23] = p.shoulder; I[a + 21] = 0;
        solver.solve(I, a, pose);
        I[a + 23] = sh; I[a + 21] = holdL;
        const now = g.clip === CLIP.walk ? 1 : 0, was = B.prevClip[g.slot] === CLIP.walk ? 1 : 0, bl = Math.min(1, B.blend[g.slot]!), up = was + (now - was) * bl;
        if (up > 0 && I[a + 20]! <= 0 && !kept) straighten(pose, up * (p.kind === 'senior' ? 0.4 : 0.8));
        tuck[0] = solver.hands[0]!; tuck[1] = solver.hands[1]!;
        const moving = isLocomotion(g.clip) ? (isLocomotion(B.prevClip[g.slot]!) ? 1 : bl) : isLocomotion(B.prevClip[g.slot]!) ? 1 - bl : 0;
        const w = kept ? 0 : t.place?.kind === 0 ? moving : 1;
        if (kept) stock = null;
        // Whoever brings food looks over the tables on the way.
        if (t.hall && g.dist < 25 && isLocomotion(g.clip) && (kept || K.armL === 'trayL' || K.armR === 'dish')) { lookAbout(t.key, time, glance); turnHead(pose, glance[0], glance[1]); }
        if (w > 0 && (K.armL || K.armR)) {
          const both = K.armL === 'trayL' || K.armL === 'parcelL' || K.armL === 'holdL' || K.armL === 'filmL' || K.armL === 'backL' || K.armL === 'frontL';
          if (!stock || (!both && K.armL)) {
            if (K.armL) { carry(K.armL, pose, w); tuck[0] = 0; if (w > 0.5) left = K.left; }
          }
          if (!stock && K.armR) { carry(K.armR, pose, w); tuck[1] = 0; if (w > 0.5) right = K.right; if (K.nod) turnHead(pose, 0, K.nod * w); }
          hold(pose, right, left, right === 'flowers', 0.07 * moving * Math.sin(B.travel[g.slot]! * 4.5));
        }
      }
      let x = t.x, z = t.z, yaw = I[a + 3]!, held: Played | null = null;
      if (!part && g.dist < 30 && !kept) {
        const want = isLocomotion(g.clip) && standing.length ? aside(t, x, t.y, z, yaw) : 0;
        t.give += (want - t.give) * (snap ? 1 : Math.min(1, dt * 4));
        x += Math.cos(yaw) * t.give; z -= Math.sin(yaw) * t.give;
      }
      if (part && part.w > 0) {
        const r = part.role, w = part.w * part.w * (3 - 2 * part.w), dst = acting ? pose : blend;
        sample(part.baked, clockOf(part.baked, part.clock, t.key), dst, tuck2);
        if (acting) { widen(p.shoulder); tuck[0] = tuck2[0]!; tuck[1] = tuck2[1]!; }
        else for (let k = 0; k < 19; k++) blendBone(pose, k, dst, k * 8, w);
        if (!part.ride) { x += (r.x - part.ox) * w; z += (r.z - part.oz) * w; yaw += wrap(r.yaw - yaw) * w; }
        if (w > 0.5) { held = part.baked; right = left = undefined; stock = null; hold(pose, held.right, held.left, held.upright); }
      }
      const scale = kept ? I[a + 4]! : scaleOf(c, I[a + 4]!);
      const xf = t.mix < 1 ? Math.max(0.02, Math.min(0.98, t.mix)) : 0;
      if (xf) g.handover = -xf;
      let Z = B.zones[I[a + 24]!] ?? B.zones[0]!;
      // People the table groups add take the light of the hall's own customers.
      if (t.hall && !t.g && guests) Z = guests;
      const before = batch.tris, keep = acting ? 0 : 1;
      const { o, shade } = draw(t, c, t.v, t.lvl, x, t.y, z, yaw, scale, I[a + 7]!, xf, Z, g.seated, g.dist, I[a + 17]! * keep, I[a + 18]! * keep, I[a + 19]!, I[a + 15]! * keep);
      if (held) holdAct(held, o, t, t.lvl, shade);
      else {
        if (right) { tint(o + 28, K.tintR); prop(right, false, t.lvl, shade); }
        else if (stock) { const sp = batch.props.get(stock); if (sp) { if (stock === 'lapBag') tint(o + 24, g.look.bag, 0.8); batch.add(sp); } }
        if (left) { tint(o + 24, K.tintL); prop(left, true, t.lvl, shade); }
      }
      if (g.dist < 18 && Math.abs(I[a + 18]!) < 0.08 && !held?.kneel && g.clip !== CLIP.ride) feet.add(pose, x, t.y, z, yaw, scale, I[a + 7]! * t.mix * 0.8, Z.indoor > 0.5 || !!held, t.v === 'dome' ? Z.indoor : Math.max(Z.indoor, 0.5));
      t.x = x; t.z = z;
      if (!xf && (x !== I[a] || z !== I[a + 2])) { I[a] = x; I[a + 2] = z; g.moved = true; }
      shown.push(t);
      return Math.round((batch.tris - before) * 0.2);
    },
    end() {
      if (active && batch.proven) drawExtras(Infinity);
      const n = batch.end() + feet.end();
      if (!active) batch.hide();
      cpu += (performance.now() - t0 - cpu) * 0.1;
      return n + (base?.end() ?? 0);
    },
    setQuality(s: QualitySettings) { plan = PLANS[budgetTier(s)]; shadows = s.shadows; base?.setQuality(s); },
    dispose() {
      if (timer) clearTimeout(timer);
      gone = true; if (more) foot.takes = null;
      other?.A.tex.dispose(); other?.M.tex.dispose();
      batch.dispose(); feet.dispose(); A.tex.dispose(); M.tex.dispose(); tracks.clear(); gatherings.clear();
      base?.dispose();
    },
  };
}
