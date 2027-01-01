/** Directs the fitted diners near the camera as table groups and adds the people and things around them. */
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { env } from '../../../render/lighting/shared';
import { BODY, CLIP, type CrowdBuffer, FLAG, MAX_ZONES, styleIndex, type CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import type { AnimBank } from '../../../world/crowds/people/clips';
import { GAITS } from '../../../world/crowds/people/gait';
import { HAIR, hash32, makeLook, type Look } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import { B, BIND } from '../../../world/crowds/people/rig';
import type { NearLayer } from '../../shared/seam';
import { floodZone, isRace, isSpectator } from '../../trial/r2/select';
import { seatedClip, tableAt } from '../dinefit/data';
import { AT, fitLink, type FitHost } from '../dinefit/seam';
import { HS, type Baked, type DineBank } from './bake';
import { floorOf, lapOf, leftOf, walkAt, type Floor, type Guest, type Lane, type Walker } from './bustle';
import { loadFood } from './food';
import { cast, Casting, diner, drive, keyOf, leftover, LOOP, newDrive, newSeat, rnd, served, stage, TUNES, type Diner, type Found, type Group, type Tune } from './groups';
import { footLink, type DineHook, type FootPart } from './hook';
import { Batch, propMaterial, usePics, type PropLight } from './props';
import { joinTerraces, terraceVenues, venueAt, type TableDef, type Venue } from './venues';

const REACH = 32, HELD = 16, PROPS = 18, STAFF_REACH = 24, MOST_STAFF = 16, FOOT_REACH = 26, MOST_FOOT = 64;
const NIGHTLIFE = styleIndex('nightlife');
const HAWKER = styleIndex('hawker'), STAFF = styleIndex('staff'), OFFICE = styleIndex('office'), MIXED = styleIndex('mixed');
const SHIRTS = [0xb8b8b2, 0x3a3d42, 0x7a7f84, 0x6a5a50, 0x988a78], WAITERS = [0x2c2e33, 0xc4c2bc, 0x34383f];
/** Detailed characters that carry nothing and suit work clothes. */
const CREW = new Set(['office_m', 'casual_m', 'malay_m', 'senior_m', 'senior-f']);
const APRONS = ['', 'apron', 'apron2', 'apron3'], SKIRTS = ['', 'skirt', 'skirt2', 'skirt3'];
const BIBS = ['', 'bib', 'bib2', 'bib3'], WAISTS = ['', 'waist', 'waist2', 'waist3'];
const SKIP: Record<string, [number, number]> = { 'chinatown-sprint': [1200, 1500] };
const CARRIED = (1 << P.pack) | (1 << P.bag) | (1 << P.tote);

interface Role { move: Baked | null; phase: number; apron: number; walk: boolean; seed: number; rich: boolean; crew?: boolean; out?: boolean }
interface Extra { uid: number; seed: number; x: number; y: number; z: number; h: number; seat: number; clip: number; g: Group; body: number; style: number }

export function createDirector(ctx: WorldContext, bank: AnimBank, D: DineBank, root: THREE.Object3D, U: Record<string, THREE.IUniform>, capacity: number, first: string | null): DineHook {
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  const light: PropLight = { tTune: { value: new THREE.Vector4(1, 0, 0.8, 0) }, dLook: { value: new THREE.Vector4(1.05, 0.95, 0, 1) }, dgTex: { value: white }, dgVerts: { value: white }, dgIndex: { value: white } };
  const mat = propMaterial(U, light), link = fitLink(root), peds = footLink(root), leads = new Map<number, string>(), led = new Set<number>(), parts = new Map<number, FootPart>();
  let still: Batch | null = null, held: Batch | null = null, gone = false, fed = false;
  const ready = loadFood().then((f) => { if (f) { if (gone) f.tex.dispose(); else { light.dgTex.value = f.tex; usePics(f.pics); } } fed = true; drawn = false; });
  if (ctx.params?.manual) void ctx.track?.(ready);
  const alloc = () => { if (!still && fed) { still = new Batch(mat, light, 160); held = new Batch(mat, light, 80); root.add(still.mesh, held.mesh); } };
  let broken = false, live = false;
  let tune: Tune | null = first ? TUNES[first] ?? TUNES.a! : null;
  const info = { variant: first, tables: 0, diners: 0, added: 0, stands: 0, carriers: 0, triangles: 0, venue: '', scanMs: 0, foot: 0, walking: 0 };
  let groups: Group[] = [], sig = '', lastScan = -1, venue: Venue | null = null, terraces: Venue[] | null = null;
  const spaced = new Map<string, Set<TableDef>>(), guests = new Set<number>(), seated = new Map<number, { d: Diner; g: Group }>(), byUid = new Map<number, Role>(), extras: Extra[] = [];
  const kept = new Map<string, Map<number, number>>(), seeds = new Map<number, number>();
  const roles: (Role | null)[] = [];
  // Foot traffic. `from` is where the eye arrived; choices that depend on the eye hold until it cuts away.
  let floor: Floor | null = null, arrived = false, cut = true, fresh = false, staged = false;
  const front = new Set<TableDef>();
  const from = new THREE.Vector3(), ahead = new THREE.Vector3(), last = new THREE.Vector3(), foot: Guest[] = [], walkers: { w: Walker; seed: number; shift: number; role: Role | null }[] = [];
  const shifts = new Map<Lane, number>(), hidden = new Map<number, number>(), sexes = new Map<number, boolean>(), worn = new Map<number, number>(), at = { x: 0, z: 0, h: 0, travel: 0 };
  let ground = (_x: number, _z: number) => 0, footZone = 0, footFlags = 0;
  let count0 = -1, time = 0, shift = 0, buf: CrowdBuffer, near: NearLayer | null = null;
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const cam = new THREE.Vector3(), fw = new THREE.Vector3(), dr = newDrive(), F3 = newSeat();
  const clothes = new WeakMap<Look, Look>(), crew = new WeakMap<Look, Look>(), uniform = new WeakMap<Look, Look>();

  /** A seed whose look has a detailed character, when the set has one to spare. */
  const staffSeed = (seed: number, style: number, body: number, staff: boolean) => {
    const known = seeds.get(seed);
    if (known !== undefined) return known;
    let s = seed, pickd = -1;
    for (let t = 0; t < 40; t++, s = hash32(s + 1)) {
      const L = makeLook(s, style, body);
      if (L.mask & CARRIED || L.carry || L.skirtLen > 0) continue;
      if (staff && (L.group === 'visit' || L.legs < 0.8 || (peds.on && L.mask & (1 << P.scarf)))) continue;
      if (pickd < 0) pickd = s;
      // The apron is cut for the crowd's own figure.
      if (!near?.assign || staff) break;
      if (near.assign(L)) { pickd = s; break; }
    }
    if (pickd < 0) pickd = seed;
    if (near?.assign) seeds.set(seed, pickd);
    return pickd;
  };

  /** A seed for someone on foot: mostly darker and mid tones, and free hands for whoever carries a tray. */
  const guestSeed = (seed: number, style: number, body: number, hands: boolean, night: boolean, woman?: boolean) => {
    const key = (night ? ~seed : seed) ^ (woman === undefined ? 0 : woman ? 0x2545f491 : 0x1b873593), known = worn.get(key);
    if (known !== undefined) return known;
    const pale = rnd(seed, 62) < (night ? 0.15 : 0.3);
    let s = seed, got = seed, ok = false;
    for (let t = 0; t < 24; t++, s = hash32(s + 1)) {
      const L = makeLook(s, style, body);
      if (hands && (L.mask & CARRIED || L.carry)) continue;
      if (L.outfit === 'worker' || L.outfit === 'kit' || (woman !== undefined && L.female !== woman && t < 18)) continue;
      if (!ok) { got = s; ok = true; }
      const lum = (((L.top >> 16) & 255) + ((L.top >> 8) & 255) + (L.top & 255)) / 765;
      if ((lum > 0.62) !== pale) continue;
      got = s;
      if (!near?.assign || peds.on || near.assign(L) || t > 10) break;
    }
    if (near) worn.set(key, got);
    return got;
  };

  function scan(b: CrowdBuffer, f: CrowdRenderFrame, H: FitHost) {
    const T = tune!, cx = cam.x, cz = cam.z, race = isRace(f);
    terraces ??= joinTerraces(terraceVenues(H.terraces));
    venue = venueAt(cx, cz, terraces);
    const nearI: number[] = [], others: number[] = [];
    let s = 0;
    for (let i = 0; i < b.count; i++) {
      const dx = b.x[i]! - cx, dz = b.z[i]! - cz;
      if (dx * dx + dz * dz > (REACH + 6) ** 2 || b.fade[i]! < 0.5) continue;
      const c = b.clip[i]!;
      if (seatedClip(c) && H.takes(b, i, f)) { nearI.push(i); s = (s + Math.imul(b.uid[i]!, 2654435761)) | 0; }
      else if (c !== CLIP.walk) others.push(i);
    }
    const key = `${peds.standing.length ? 1 : 0}|${s}|${Math.round(cx / 6)}|${Math.round(cz / 6)}|${info.variant}|${Math.floor(env.hours * 2)}|${near ? 1 : 0}|${peds.on ? 1 : 0}`;
    if (key === sig) return;
    sig = key;
    const t0 = performance.now();
    groups = []; byUid.clear(); leads.clear(); parts.clear(); seated.clear(); guests.clear(); extras.length = 0;
    const track = race ? ctx.race?.track : undefined, skip = track && SKIP[track.def.id];
    const skipped = (x: number, y: number, z: number) => { if (!skip) return false; const m = track!.project({ x, y, z }).s; return m >= skip[0] && m <= skip[1]; };
    let memo = kept.get(info.variant ?? '');
    if (!memo || memo.size > 4000) kept.set(info.variant ?? '', (memo = new Map()));
    const C = new Casting(H.bodies, memo, H.props);
    const used = new Set<number>();
    if (cut) { cut = false; fresh = true; arrived = true; from.copy(cam); f.camera.getWorldDirection(ahead); ahead.y = 0; ahead.normalize(); shifts.clear(); hidden.clear(); sexes.clear(); front.clear(); staged = false; if (T.keep > 0) memo.clear(); }
    const eye = arrived && T.keep > 0 ? from : undefined;
    if (eye) C.eye = eye;
    const far = (x: number, z: number) => Math.hypot(x - from.x, z - from.z);
    const find = (i: number, mx?: number, mz?: number, top?: number): Found => {
      const x = b.x[i]!, z = b.z[i]!, p = H.place(x, z, b.y[i]!, b.seat[i]!), h0 = b.heading[i]!, table = tableAt(x, z, b.seat[i]!);
      const px = p?.x ?? mx ?? x - Math.sin(h0) * 0.48, pz = p?.z ?? mz ?? z - Math.cos(h0) * 0.48;
      return { x, z, h: Math.atan2(x - px, z - pz), uid: b.uid[i]!, seed: b.seed[i]!, senior: b.body[i] === BODY.senior, k: H.worn(b.uid[i]!, x, z, b.clip[i]!, b.body[i]!, table, b.y[i]!, b.seat[i]!), mx: px, mz: pz, top: p?.top ?? top ?? table };
    };
    const taken = (x: number, z: number, r: number) => { const S = peds.standing; for (let i = 0; i < S.length; i += 2) if (Math.abs(S[i]! - x) < r && Math.abs(S[i + 1]! - z) < r) return true; return false; };
    const blocked = (x: number, z: number, own: Group | null) => {
      if (taken(x, z, 0.7)) return true;
      for (const i of others) if (Math.abs(b.x[i]! - x) < 0.6 && Math.abs(b.z[i]! - z) < 0.6) return true;
      for (const i of nearI) if (Math.abs(b.x[i]! - x) < 0.55 && Math.hypot(b.x[i]! - x, b.z[i]! - z) < 0.55) return true;
      if (venue) for (const t of venue.tables) if (Math.abs(t.x - x) < 1.8 && Math.abs(t.z - z) < 1.8) {
        if (t.seats.some((p) => Math.hypot(p.x - x, p.z - z) < 0.6)) return true;
        if (own && t.x === own.x && t.z === own.z) continue;
        if (Math.hypot(t.x - x, t.z - z) < t.r + 0.3) return true;
      }
      return false;
    };
    for (const i of nearI) { const f0 = find(i); C.add(memo.get(f0.uid) ?? f0.k, f0.x, f0.z); }
    const make = (x: number, y: number, z: number, r: number, top: number, seat: number, zone: number, flags: number, style: number, diners: Diner[]): Group => ({ key: keyOf(x, z), x, y, z, r, top, seat, zone, flags, style, scene: '', phase: 0, lively: 0, toast: false, diners, stands: [], items: [] });
    const crewSeed = (seed: number, style: number, body: number) => {
      if (!near?.assign) return -1;
      const known = seeds.get(~seed);
      if (known !== undefined) return known;
      let s = seed, got = -1;
      for (let t = 0; t < 60; t++, s = hash32(s + 1)) {
        const L = makeLook(s, style, body);
        if (L.mask & CARRIED || L.carry || L.skirtLen > 0 || L.group === 'visit') continue;
        const c = near.assign(L);
        if (c && CREW.has(c.id)) { got = s; break; }
      }
      seeds.set(~seed, got);
      return got;
    };
    const TT = race ? { ...T, fill: 0, empty: 0 } : T;
    let standing = 0;
    let posts: Set<TableDef> | undefined;
    if (venue) { const pk = venue.id + '|' + info.variant; posts = spaced.get(pk); if (!posts) spaced.set(pk, (posts = served(venue.tables, T, venue.outdoor))); }
    if (venue && (venue.outdoor || nearI.length)) {
      const V = venue, dist = (t: { x: number; z: number }) => Math.hypot(t.x - cx, t.z - cz);
      const list = V.tables.filter((t) => dist(t) <= REACH).sort((a, c) => dist(a) - dist(c));
      if (V.outdoor) for (const t of list) for (const p of t.seats) if (H.occupied(p.at!, f)) C.add(memo.get(H.seatUid(p.at!)) ?? H.wornAt(p.at!), p.x, p.z);
      let want = eye && !staged && !race && T.serve > 0 ? (V.outdoor || T.bustle < 0.3 ? 1 : T.bustle > 0.5 ? 3 : 2) : 0;
      for (const t of list) {
        let y = t.y, src = -1, best = 1e9;
        const F = t.seats.map(() => null as Found | null);
        for (const i of nearI) {
          const d2 = (b.x[i]! - t.x) ** 2 + (b.z[i]! - t.z) ** 2;
          if (d2 < best) { best = d2; src = i; }
          if (d2 > 2.5 || V.outdoor) continue;
          const k = t.seats.findIndex((p) => Math.abs(p.x - b.x[i]!) < 0.2 && Math.abs(p.z - b.z[i]!) < 0.2);
          if (k >= 0) { const p = t.seats[k]!; F[k] = find(i, p.mx, p.mz, p.top); used.add(i); }
        }
        if (V.outdoor) t.seats.forEach((p, k) => { if (H.occupied(p.at!, f)) F[k] = { x: p.x, z: p.z, h: p.h, uid: H.seatUid(p.at!), seed: hash32(p.at! + 77), senior: false, k: H.wornAt(p.at!), mx: p.mx, mz: p.mz, top: p.top, at: p.at }; });
        if (isNaN(y)) y = b.y[src]!;
        if (Math.abs(y - cam.y) > 12 || skipped(t.x, y, t.z)) continue;
        const diners = cast(t, F, TT, eye);
        for (const d of diners) {
          if (d.extra && d.at !== undefined) { d.uid = H.seatUid(d.at); guests.add(d.at); }
          // Someone the venue's layout did not expect still gets a meal.
          else if (!d.extra && d.at === undefined && !H.place(d.x, d.z, y, t.seat)) d.place = { x: d.mx, z: d.mz, top: d.top, cx: t.x, cz: t.z, id: 2000000 + (keyOf(t.x, t.z) & 0xfffff), menu: V.menu, room: t.room };
        }
        if (!diners.length) {
          if (T.left > 0 && !V.outdoor && !race && dist(t) < PROPS + 6) { const g = make(t.x, y, t.z, t.r, t.top, t.seat, b.zone[src]!, 0, 0, []); leftover(g, t, T, C, V.menu); if (g.items.length) groups.push(g); }
          continue;
        }
        const g = V.outdoor ? make(t.x, y, t.z, t.r, t.top, t.seat, 0, 0, STAFF, diners) : make(t.x, y, t.z, t.r, t.top, t.seat, b.zone[src]!, b.flags[src]! & (FLAG.sheltered | FLAG.close), b.style[src]!, diners);
        // On arrival, a table or two in the middle distance ahead is being served.
        const e = far(t.x, t.z), must = front.has(t) || (want > 0 && diners.length > 1 && e > T.room * (V.outdoor ? 0.8 : 1.5) && e < 12 && ((t.x - from.x) * ahead.x + (t.z - from.z) * ahead.z) / e > 0.8
          && ![...front].some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 3));
        const serves = standing < MOST_STAFF && dist(t) < STAFF_REACH && (must || (posts!.has(t) && ![...front].some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 2.5)));
        stage(g, serves ? T : { ...T, serve: 0, visit: 0 }, { must, venue: V.id, menu: V.menu, round: t.round, outdoor: V.outdoor, busy: t.busy, room: t.room, long: t.long, ax: t.ax }, C, (x, z) => V.clear(x, z) && !blocked(x, z, g) && (!eye || far(x, z) > T.room * (V.outdoor ? 0.65 : 1.25)));
        if (must && g.stands.length && !front.has(t)) { front.add(t); want--; }
        standing += g.stands.length;
        groups.push(g);
      }
      if (groups.length) staged = true;
    }
    // Tables known only from the people sitting at them.
    const rest = nearI.filter((i) => !used.has(i));
    for (const i of rest) {
      if (used.has(i)) continue;
      const f0 = find(i), laid = H.place(f0.x, f0.z, b.y[i]!, b.seat[i]!);
      let tx = laid?.cx ?? f0.x - Math.sin(f0.h) * 0.72, tz = laid?.cz ?? f0.z - Math.cos(f0.h) * 0.72;
      const mem = [f0]; used.add(i);
      for (const j of rest) {
        if (used.has(j) || Math.abs(b.y[j]! - b.y[i]!) > 0.5 || Math.abs(b.x[j]! - tx) > 1.5) continue;
        const other = H.place(b.x[j]!, b.z[j]!, b.y[j]!, b.seat[j]!);
        if (laid || other) { if (laid && other?.id === laid.id) { mem.push(find(j)); used.add(j); } continue; }
        const ox = b.x[j]! - Math.sin(b.heading[j]!) * 0.72, oz = b.z[j]! - Math.cos(b.heading[j]!) * 0.72;
        if (Math.hypot(ox - tx, oz - tz) < 0.45) { mem.push(find(j)); used.add(j); }
      }
      if (mem.length > 1 && !laid) { tx = mem.reduce((a, m) => a + m.x - Math.sin(m.h) * 0.72, 0) / mem.length; tz = mem.reduce((a, m) => a + m.z - Math.cos(m.h) * 0.72, 0) / mem.length; }
      const g = make(tx, b.y[i]!, tz, 0.38, laid?.top ?? tableAt(f0.x, f0.z, b.seat[i]!), b.seat[i]!, b.zone[i]!, b.flags[i]! & FLAG.sheltered, b.style[i]!, mem.map((m) => diner(m)));
      // The table's true extent is unknown here, so only a meal goes in front of each diner.
      const serves = !race && standing < MOST_STAFF && Math.hypot(tx - cx, tz - cz) < STAFF_REACH;
      stage(g, { ...T, serve: serves ? T.serve * 0.35 : 0, visit: 0 }, { venue: '', menu: laid?.menu ?? 'hawker', round: true, outdoor: false, room: 0, guessed: true, known: !!laid }, C, (x, z) => !blocked(x, z, null));
      standing += g.stands.length;
      groups.push(g);
    }
    groups.sort((a, c) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(c.x - cx, c.z - cz));
    drawn = false;
    info.tables = groups.length; info.diners = info.added = info.stands = 0; info.venue = venue?.id ?? '';
    for (const g of groups) {
      for (const d of g.diners) {
        seated.set(d.uid, { d, g }); info.diners++;
        if (d.extra) info.added++;
        if (d.extra && d.at === undefined) { extras.push({ uid: d.uid, seed: d.seed, x: d.x, y: g.y, z: d.z, h: d.h, seat: g.seat, clip: CLIP.eat, g, body: d.senior ? BODY.senior : BODY.adult, style: g.style }); }
      }
      for (const p of g.stands) {
        const out = !!venue?.outdoor, body = p.apron && !out && rnd(p.seed, 3) < 0.3 ? BODY.senior : BODY.adult;
        let style = p.apron ? HAWKER : g.style, seed = -1;
        if (!p.apron) style = env.hours > 17.5 && rnd(p.seed, 60) < 0.6 ? NIGHTLIFE : MIXED;
        // By day the fitted pedestrians dress staff in uniform.
        const fitted = peds.on && T.crew > 0;
        if (p.apron && fitted) { style = STAFF; seed = staffSeed(p.seed ^ 0x5bd1, style, BODY.adult, true); }
        else if (p.apron && T.crew > 0) { const st = out ? OFFICE : MIXED; seed = crewSeed(p.seed, st, body); if (seed >= 0) style = st; }
        const isCrew = seed >= 0;
        if (!isCrew) seed = !p.apron ? guestSeed(p.seed, style, body, true, env.hours > 17.5) : staffSeed(p.seed, style, body, !!p.apron);
        byUid.set(p.uid, { move: D.moves[p.move] ?? null, phase: g.phase, apron: p.apron, walk: false, seed, rich: !p.apron || isCrew, crew: isCrew, out }); info.stands++;
        leads.set(p.uid, '');
        if (venue && !out) parts.set(p.uid, { venue: venue.id, move: p.move, apron: !!p.apron, kind: 'table' });
        extras.push({ uid: p.uid, seed, x: p.x, y: g.y, z: p.z, h: p.h, seat: 0.45, clip: CLIP.stand, g, body: fitted ? BODY.adult : body, style });
      }
    }

    foot.length = 0; walkers.length = 0;
    floor = venue && !race && T.bustle > 0 && nearI.length ? floorOf(venue.id) : null;
    if (floor && venue) {
      // The floor of a hall may slope gently, so fit a plane through the diners.
      let mx = 0, my = 0, mz = 0, xx = 0, zz = 0, xz = 0, xy = 0, zy = 0;
      const N = nearI.length;
      for (const i of nearI) { mx += b.x[i]! / N; my += b.y[i]! / N; mz += b.z[i]! / N; }
      for (const i of nearI) { const x = b.x[i]! - mx, y = b.y[i]! - my, z = b.z[i]! - mz; xx += x * x; zz += z * z; xz += x * z; xy += x * y; zy += z * y; }
      const det = xx * zz - xz * xz + 1, gx = Math.max(-0.03, Math.min(0.03, (xy * zz - zy * xz) / det)), gz = Math.max(-0.03, Math.min(0.03, (zy * xx - xy * xz) / det));
      ground = (x, z) => my + gx * (x - mx) + gz * (z - mz);
      // Light them as the diners are lit.
      footZone = b.zone[nearI[0]!]!; footFlags = b.flags[nearI[0]!]! & (FLAG.sheltered | FLAG.close);
      const hour = env.hours, busy = (hour < 7 || hour > 23 ? 0.2 : (hour > 11.5 && hour < 14) || (hour > 18 && hour < 21) ? 1 : 0.6) * floor.dense;
      const night = hour > 17.5, dress = (st: number, seed: number) => (night && rnd(seed, 60) < 0.6 ? NIGHTLIFE : st);
      const staff = groups.flatMap((g) => g.stands);
      const knots = floor.knots.filter((k) => k.rank < T.bustle * busy && Math.hypot(k.x - cx, k.z - cz) < FOOT_REACH && far(k.x, k.z) > T.room * (k.kind === 'queue' ? 0.9 : 1.5) && (!k.open || k.open(hour)))
        .sort((p, q) => Math.hypot(p.x - cx, p.z - cz) - Math.hypot(q.x - cx, q.z - cz));
      for (const k of knots) {
        if (foot.length + k.guests.length > MOST_FOOT) break;
        const free = k.guests.filter((g) => !(others.some((i) => Math.abs(b.x[i]! - g.x) < 0.55 && Math.abs(b.z[i]! - g.z) < 0.55) || staff.some((p) => Math.hypot(p.x - g.x, p.z - g.z) < 0.8) || taken(g.x, g.z, 0.9)));
        // A queue joins whoever already waits there; a conversation needs everyone.
        if (free.length < k.guests.length && k.kind !== 'queue') continue;
        for (const g of free) {
          const body = g.senior ? BODY.senior : BODY.adult;
          const act = peds.on ? g.act : undefined, move = act ? '' : g.move;
          const style = dress(g.style, g.seed), seed = guestSeed(g.seed, style, body, !!g.move || !!g.act, night);
          foot.push({ ...g, seed, style });
          leads.set(g.uid, act ?? '');
          parts.set(g.uid, { venue: venue.id, move: g.move, apron: false, kind: k.kind, nth: k.guests.indexOf(g) });
          if (move) byUid.set(g.uid, { move: D.moves[move] ?? null, phase: rnd(g.seed, 61), apron: 0, walk: false, seed, rich: true });
        }
      }
      const share = (T.walk / 1.5) * busy, seen = (w: Walker, t: number, c: number) => {
        const v = walkAt(w, t, c, at), dx = at.x - from.x, dz = at.z - from.z, d = Math.hypot(dx, dz);
        return v < 0.5 || (dx * ahead.x + dz * ahead.z) / (d || 1) < 0.65 ? -1 : d;
      };
      const inView = (x: number, z: number, r: number) => { const dx = x - from.x, dz = z - from.z, al = dx * ahead.x + dz * ahead.z; return al > -0.3 && dx * dx + dz * dz < r * r && Math.abs(dx * ahead.z - dz * ahead.x) < al * 1.3 + 0.4; };
      // Whoever would fill the frame, or appear or vanish in it, just after arrival stays away.
      const brushes = (w: Walker, c: number) => {
        const L = w.lane, P = L.pts, gone = leftOf(w, time, c) / L.pace, come = (L.len - leftOf(w, time, c)) / L.pace;
        if (come < 1.5 && inView(P[0]!, P[1]!, 16)) return true;
        if (gone < 7 && inView(P[P.length - 2]!, P[P.length - 1]!, 16)) return true;
        for (let t = 0; t <= 2.25; t += 0.75) {
          walkAt(w, time + t, c, at);
          if (inView(at.x, at.z, T.room * (t < 1 ? 0.95 : 0.65))) return true;
        }
        return false;
      };
      const passing: number[] = [];
      if (fresh) for (let i = 0; i < b.count; i++) if (b.clip[i] === CLIP.walk && far(b.x[i]!, b.z[i]!) < 16) passing.push(b.x[i]!, b.z[i]!);
      // Too near another walker, or hidden behind one.
      const crowded = () => {
        const ax = at.x - from.x, az = at.z - from.z, da = Math.hypot(ax, az) || 1;
        for (let i = 0; i < passing.length; i += 2) {
          const px = passing[i]!, pz = passing[i + 1]!;
          if (Math.abs(px - at.x) < 1 && Math.hypot(px - at.x, pz - at.z) < 1) return true;
          const bx = px - from.x, bz = pz - from.z, db = Math.hypot(bx, bz) || 1;
          if (db < da && db < 12 && ax * bx + az * bz > 0 && Math.abs(ax * bz - az * bx) / (da * db) < 0.45 / db) return true;
        }
        return false;
      };
      let turn = 0;
      for (const w of floor.walkers) {
        if (w.rank > share) continue;
        const L = w.lane;
        if (Math.hypot(L.x - cx, L.z - cz) > L.r + FOOT_REACH) continue;
        let sh = shifts.get(L);
        if (sh === undefined) {
          // On arrival, time each route so that someone is crossing the middle distance ahead.
          sh = 0;
          if (fresh) {
            const mine = floor.walkers.filter((o) => o.lane === L && o.rank <= share);
            let best = -1e9;
            for (let k = 0; k < 24; k++) {
              const c = (k / 24) * Math.min(L.len, L.every * 5);
              let score = 0;
              for (const o of mine) {
                const d = seen(o, time + 0.3, c);
                if (d < 0 || d > 22) continue;
                // Someone walking toward the eye shows their tray.
                const toward = -Math.sin(at.h) * ahead.x - Math.cos(at.h) * ahead.z < 0;
                const jam = crowded();
                if (d < T.room * 0.95 || brushes(o, c)) score -= 1;
                else if (d < 13) score += (jam ? -1 : 2) * (o.carry ? 2 : 1) + (toward ? 1.5 : 0) - Math.abs(d - T.room * 1.3) * 0.5;
                else score += 0.3;
              }
              if (score > best) { best = score; sh = c; }
            }
            for (const o of mine) {
              if (brushes(o, sh)) { hidden.set(o.uid, lapOf(o, time, sh)); continue; }
              if (seen(o, time + 0.3, sh) >= 0) passing.push(at.x, at.z);
            }
          }
          shifts.set(L, sh);
        }
        // Walkers near the eye take turns as men and women, so neighbours seldom match.
        let woman = sexes.get(w.uid);
        if (woman === undefined && seen(w, time + 0.3, sh) >= 0 && far(at.x, at.z) < 16) sexes.set(w.uid, (woman = turn++ % 2 === 1));
        const body = w.senior ? BODY.senior : BODY.adult, style = dress(w.style, w.seed), seed = guestSeed(w.seed, style, body, w.carry, night, woman);
        leads.set(w.uid, w.carry ? '' : 'walk');
        parts.set(w.uid, { venue: venue.id, move: w.carry ? 'carry' : '', apron: false, kind: 'walk' });
        walkers.push({ w: { ...w, style }, seed, shift: sh, role: w.carry ? walkRole : null });
      }
    }
    if (floor) fresh = false;
    info.foot = foot.length;
    info.scanMs = +(performance.now() - t0).toFixed(1);
  }

  // Table props in view, rebuilt as the camera moves or turns.
  const eye = new THREE.Vector3(), dir = new THREE.Vector3(), dir0 = new THREE.Vector3(), fr = new THREE.Frustum(), view = new THREE.Frustum(), sph = new THREE.Sphere();
  let drawn = false;
  function lay(c: THREE.Camera) {
    if (!still) return;
    c.getWorldDirection(dir);
    if (drawn && eye.distanceToSquared(cam) < 2 && dir.dot(dir0) > 0.97) return;
    drawn = true; eye.copy(cam); dir0.copy(dir);
    fr.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    still.begin();
    if (fed) for (const g of groups) {
      const dist = Math.hypot(g.x - cam.x, g.z - cam.z);
      if (dist > PROPS) break;
      sph.center.set(g.x, g.y + 0.8, g.z); sph.radius = 3.5;
      if (!fr.intersectsSphere(sph)) continue;
      for (const it of g.items) {
        if (it.f !== undefined || (dist > 12 && it.y === g.y)) continue;
        M.compose(v.set(it.x, it.y, it.z), q.setFromAxisAngle(Y, it.h), sc.setScalar(it.s));
        still!.add(it.k, M, g.zone < MAX_ZONES ? g.zone : 0, dist > 7);
      }
    }
    still.end();
  }

  const walkRole: Role = { move: null, phase: 0, apron: 0, walk: true, seed: 0, rich: false };
  const workRoles = new Map<number, Role>();
  const half = (row: number, f: number, o: number) => THREE.DataUtils.fromHalfFloat(bank.atlas[row * 512 + f * 4 + o]!);
  const bone = (A: Float32Array, a: number, b: number) => {
    const f = Math.round(A[a + 8]!), row = Math.round(A[a + 9]!) + b * A[a + 10]!, o = BIND[b]!;
    q2.set(half(row, f, 0), half(row, f, 1), half(row, f, 2), half(row, f, 3)).normalize();
    v.set(o[0], o[1], o[2]).applyQuaternion(q2);
    v.x += half(row, f, 256); v.y += half(row, f, 257); v.z += half(row, f, 258);
  };
  function apron(A: Float32Array, a: number, k: number, w = 1, slim = false, waist = false) {
    if (!waist) {
      bone(A, a, B.chest);
      held!.add((slim ? BIBS : APRONS)[k]!, M2.compose(v, q2, sc.set(w, 1, w * 1.05)).premultiply(M), A[a + 24]!);
    }
    bone(A, a, B.pelvis);
    fw.set(0, 0, -1).applyQuaternion(q2);
    held!.add((slim ? WAISTS : SKIRTS)[k]!, M2.compose(v, q2.setFromAxisAngle(Y, Math.atan2(-fw.x, -fw.z)), sc.set(w, 1, w * 1.05)).premultiply(M), A[a + 24]!);
  }
  const stop = (err: unknown) => { console.warn('[dinegroup] stopped', err); broken = true; live = false; extras.length = 0; byUid.clear(); seated.clear(); if (still) still.mesh.visible = false; };

  link.director = {
    begin(b, f) {
      buf = b; time = f.time + shift; roles.length = 0; led.clear(); held?.begin(); info.carriers = 0; live = false;
      const H = link.host;
      if (!tune || broken || !H) { if (still) still.mesh.visible = false; sig = ''; return; }
      const night = Math.min(1, Math.max(env.night, (0.2 - env.sunDir.y) / 0.2));
      light.tTune.value.x = tune.gain; light.dLook.value.set(0.98, 1.05, 0.45 * night, 1 / Math.max(1e-3, env.baseExposure));
      f.camera.updateMatrixWorld();
      cam.setFromMatrixPosition(f.camera.matrixWorld);
      if (cam.distanceToSquared(last) > 9 || (ctx.params?.manual && f.dt === 0 && cam.distanceToSquared(from) > 0.25)) { cut = true; sig = ''; }
      last.copy(cam);
      if (sig === '' || f.dt === 0 || f.time - lastScan > 0.5 || f.time < lastScan) {
        lastScan = f.time;
        try { scan(b, f, H); } catch (err) { stop(err); return; }
      }
      live = true;
      if (groups.length) alloc();
      lay(f.camera);
      if (still) still.mesh.visible = true;
      count0 = b.count;
      for (const e of extras) {
        if (b.count >= capacity) break;
        const i = b.add(e.uid, e.seed); if (i < 0) break;
        b.x[i] = e.x; b.y[i] = e.y; b.z[i] = e.z; b.heading[i] = e.h; b.seat[i] = e.seat; b.clip[i] = b.prevClip[i] = e.clip;
        b.fade[i] = Math.min(1, Math.max(0.02, ((e.clip === CLIP.stand ? STAFF_REACH : REACH) - Math.hypot(e.g.x - cam.x, e.g.z - cam.z)) / 4));
        b.zone[i] = e.g.zone; b.flags[i] = e.g.flags; b.style[i] = e.style; b.body[i] = e.body;
      }
      info.walking = 0;
      if (floor) {
        view.setFromProjectionMatrix(M.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse));
        const put = (uid: number, seed: number, x: number, z: number, h: number, clip: number, senior: boolean, style: number, fade: number) => {
          if (b.count >= capacity) return -1;
          const i = b.add(uid, seed); if (i < 0) return -1;
          b.x[i] = x; b.y[i] = ground(x, z); b.z[i] = z; b.heading[i] = h; b.clip[i] = b.prevClip[i] = clip; b.clipTime[i] = b.prevTime[i] = time + (uid % 97) * 0.37;
          b.fade[i] = fade; b.zone[i] = footZone; b.flags[i] = footFlags; b.style[i] = style; b.body[i] = senior ? BODY.senior : BODY.adult;
          return i;
        };
        for (const g of foot) {
          const fade = Math.min(1, (FOOT_REACH - Math.hypot(g.x - cam.x, g.z - cam.z)) / 4);
          if (fade > 0.02) put(g.uid, g.seed, g.x, g.z, g.h, g.clip, g.senior, g.style, fade);
        }
        for (const e of walkers) {
          const v = walkAt(e.w, time, e.shift, at), d = Math.hypot(at.x - cam.x, at.z - cam.z), fade = Math.min(v, (FOOT_REACH - d) / 4);
          if (fade <= 0.02) continue;
          const lap = lapOf(e.w, time, e.shift), off = hidden.get(e.w.uid);
          if (off === lap) continue;
          // Nobody appears out of thin air close by.
          if (v < 1 && d < 14 && leftOf(e.w, time, e.shift) > e.w.lane.len / 2) {
            sph.center.set(at.x, ground(at.x, at.z) + 1, at.z); sph.radius = 1;
            if (view.intersectsSphere(sph)) { hidden.set(e.w.uid, lap); continue; }
          }
          const i = put(e.w.uid, e.seed, at.x, at.z, at.h, CLIP.walk, e.w.senior, e.w.style, fade);
          if (i < 0) break;
          b.speed[i] = e.w.lane.pace; b.travel[i] = at.travel;
          if (e.role) byUid.set(e.w.uid, e.role);
          info.walking++;
        }
      }
      const hall = !!venue && !venue.outdoor && groups.length > 0, race = isRace(f), flood = race ? floodZone(b) : 0;
      for (let i = 0; i < b.count; i++) {
        let r = byUid.get(b.uid[i]!) ?? null;
        if (!r && hall && i < count0 && b.zone[i]! > 0 && b.body[i] !== BODY.child) {
          const c = b.clip[i]!;
          // By day the fitted pedestrians already dress the hawkers at their counters.
          if ((c === CLIP.walk || (c === CLIP.work && !peds.on)) && !(race && isSpectator(b, i, flood))) {
            const h = hash32(b.uid[i]! * 13 + 5) / 4294967296;
            if (c === CLIP.walk) { if (h < tune.carry && b.blend[i]! >= 1) r = walkRole; }
            else {
              r = workRoles.get(b.uid[i]!) ?? null;
              if (!r) { if (workRoles.size > 500) workRoles.clear(); r = { move: h < 0.4 ? D.moves.hand! : null, phase: h * 7, apron: 1 + (b.uid[i]! % 3), walk: false, seed: b.seed[i]!, rich: false }; workRoles.set(b.uid[i]!, r); }
            }
          }
        }
        roles[i] = r;
        if (r && i < count0) led.add(b.uid[i]!);
      }
    },
    end(b) { if (count0 >= 0) { b.count = count0; count0 = -1; } live = false; },
    extra: () => (live && tune ? Math.min(tune.extra, info.added * 350 + info.stands * 500 + (info.foot + info.walking) * 300) : 0),
    seat: (j) => live && guests.has(j),
    who: (uid) => (live ? seated.get(uid)?.d ?? null : null),
    lay() {
      const H = link.host;
      if (!live || !H) return;
      const zone = venue?.outdoor ? -1 : 0;
      for (const g of groups) for (const it of g.items) if (it.f !== undefined) H.lay(it.f, it.x, it.y, it.z, it.h, it.s, zone < 0 ? -1 : g.zone);
    },
    drive(uid, A, a, d) {
      const e = live ? seated.get(uid) : undefined;
      if (!e || !tune || d > REACH) return;
      const { d: p, g } = e;
      F3.x = A[a + AT.x]!; F3.y = A[a + AT.y]!; F3.z = A[a + AT.z]!; F3.face = A[a + AT.yaw]!; F3.scale = A[a + AT.scale]!; F3.lift = A[a + AT.lift]!;
      F3.dx = A[a + AT.dish]!; F3.dy = A[a + AT.dish + 1]!; F3.dz = A[a + AT.dish + 2]!;
      F3.wide = Math.min(1, Math.max(0, (d - 2.5) / 4));
      drive(g, p, time, tune.act, dr, F3);
      A[a + AT.look] = dr.look; A[a + AT.pause] = dr.pause;
      A[a + AT.twist] = dr.twist; A[a + AT.lean] = dr.lean; A[a + AT.nod] = dr.nod; A[a + AT.gather] = dr.gather;
      A[a + AT.raise] = dr.raise; A[a + AT.sweep] = dr.sweep; A[a + AT.stir] = dr.stir; A[a + AT.pose] = dr.pose;
      A[a + AT.hand] = dr.hx; A[a + AT.hand + 1] = dr.hy; A[a + AT.hand + 2] = dr.hz; A[a + AT.hold] = dr.hold;
      const w = A[a + AT.amp]!, m = Math.floor(w);
      let lit = w - m;
      if (tune.keep > 0 && (p.extra || p.body !== p.k) && Math.hypot(p.x - from.x, p.z - from.z) < 6) {
        // Up close a recast diner keeps the cloth they were made in, and pale cloth stays out of the glare.
        A[a + 20] = A[a + 21] = A[a + 22] = 1;
        if (env.hours > 17.5) lit *= 0.85;
      }
      if (p.tint) { A[a + 20] = p.tint[0]; A[a + 21] = p.tint[1]; A[a + 22] = p.tint[2]; }
      A[a + AT.amp] = Math.round(m * dr.own) + lit;
    },
  };

  const hook: DineHook = {
    triangles: 0,
    begin(_b, _f, n) {
      near = n;
      if (!live) { roles.length = 0; held?.begin(); if (still) still.mesh.visible = false; }
    },
    has: (i) => live && !!roles[i],
    dress(i, L) {
      const r = roles[i]!;
      if (!r.apron || r.rich || peds.takes?.(buf.uid[i]!, i, L)) return null;
      let c = clothes.get(L);
      if (!c) {
        const w = makeLook(r.seed, HAWKER, L.gait === 2 ? BODY.senior : BODY.adult);
        c = { ...w, scale: L.scale, top: r.out ? WAITERS[r.seed % 3]! : SHIRTS[r.seed % 5]!, bottom: 0x2c2e32, sleeve: w.mask & (1 << P.scarf) ? 1 : 0.315, legs: 1, skirtLen: 0, layers: 0, pattern: 0, carry: false, girth: Math.min(w.girth, 0.3), belly: Math.min(w.belly, 0.2), loose: 0.4 };
        c.mask = w.mask & ((1 << P.hair) | (1 << P.hair2) | (1 << P.scarf) | (1 << P.glasses));
        if (c.hairStyle >= HAIR.long) { c.hairStyle = HAIR.bun; c.hairLen = 0; c.hair2 = 2; if (!(c.mask & (1 << P.scarf))) c.mask |= 1 << P.hair2; }
        if (!(c.mask & (1 << P.scarf)) && !r.out && r.seed % 3 === 0) { c.mask |= (1 << P.crown) | (1 << P.visor); c.hat = 0x2c2e33; c.hairVol = -1; }
        clothes.set(L, c);
      }
      return c;
    },
    wear(i, L) {
      const r = roles[i]!;
      if (!r.crew) return L;
      if (peds.on) {
        let c = uniform.get(L);
        if (!c) uniform.set(L, (c = { ...L, outfit: 'staff', top: r.out ? WAITERS[r.seed % 3]! : SHIRTS[r.seed % 5]!, bottom: 0x2c2e32 }));
        return c;
      }
      let c = crew.get(L);
      if (!c) crew.set(L, (c = { ...L, top: r.out ? WAITERS[r.seed % 3]! : SHIRTS[r.seed % 5]!, bottom: 0x2c2e32, shoe: 0x242426 }));
      return c;
    },
    pose(i, A, a, L, lod) {
      const r = roles[i]!, s = A[a + 4]!, d = Math.hypot(A[a]! - cam.x, A[a + 2]! - cam.z);
      const bib = r.apron && !peds.takes?.(buf.uid[i]!, i, L) ? r.apron : 0;
      // A bag or a gesture in a queue gives way to what the hall's own layer has them do.
      if (r.move && !r.apron && parts.get(buf.uid[i]!)?.kind === 'queue' && peds.takes?.(buf.uid[i]!, i, L)) return false;
      const body = () => M.compose(v.set(A[a]!, A[a + 1]! + A[a + 15]!, A[a + 2]!), q.setFromAxisAngle(Y, A[a + 3]!), sc.setScalar(s));
      A[a + 6] = A[a + 6]! & ~(CARRIED | (1 << P.phone) | (1 << P.cup));
      if (r.walk) {
        const g = GAITS.walk;
        const cyc = buf.speed[i]! > 0 && buf.speed[i]! < 1.12 ? 1.05 : 1.15;
        const lv = Math.min(g.levels - 1, Math.max(0, ((cyc / s - g.minL) / (g.maxL - g.minL)) * (g.levels - 1)));
        let u = buf.travel[i]! / cyc + L.phase; u -= Math.floor(u);
        A[a + 8] = u * g.frames; A[a + 9] = D.walk + lv; A[a + 10] = g.levels; A[a + 11] = 1;
        A[a + 17] = 0; A[a + 19] = 0; A[a + 20] = 0; A[a + 21] = 0; A[a + 22] = 0; A[a + 23] = 0;
        for (let j = 30; j < 36; j++) A[a + j] = 0;
        info.carriers++;
        if (d < 22 && lod < 3 && held && A[a + 7]! > 0.5) {
          const o = (Math.round(lv) * g.frames + Math.floor(u * g.frames)) * 3;
          body(); M2.makeTranslation(D.walkTrack[o]!, D.walkTrack[o + 1]!, D.walkTrack[o + 2]!).premultiply(M);
          held!.add('tray' + (buf.uid[i]! % 3), M2, A[a + 24]!, d > 7);
        }
        return true;
      }
      const m = r.move;
      if (!m) { if (bib && d < HELD && lod < 3 && held) { body(); apron(A, a, bib); } return false; }
      let u = time / LOOP + r.phase; u -= Math.floor(u);
      const fr = u * m.frames;
      A[a + 8] = fr; A[a + 9] = m.start; A[a + 10] = 1; A[a + 11] = 1; A[a + 15] = 0;
      for (let j = 16; j < 24; j++) A[a + j] = 0;
      for (let j = 30; j < 36; j++) A[a + j] = 0;
      if (d < 22 && lod < 3 && held && (m.held.length || bib) && A[a + 7]! > 0.5) {
        body();
        const f0 = Math.floor(fr), f1 = (f0 + 1) % m.frames, w = fr - f0, n = m.held.length, T = m.track;
        for (let k = 0; k < n; k++) {
          const p0 = (f0 * n + k) * HS, p1 = (f1 * n + k) * HS, g = (c: number) => T[p0 + c]! * (1 - w) + T[p1 + c]! * w;
          q2.set(T[p0 + 3]!, T[p0 + 4]!, T[p0 + 5]!, T[p0 + 6]!);
          const kind = m.held[k]!;
          M2.compose(v.set(g(0), g(1), g(2)), q2, sc.setScalar(1)).premultiply(M);
          held!.add(kind === 'tray' || kind === 'dish' || kind === 'cup' ? kind + (r.seed % 3) : kind, M2, A[a + 24]!, d > 7);
        }
        if (bib) { const slim = !!r.crew && peds.on; apron(A, a, bib, r.crew && !slim ? tune?.fit ?? 1 : 1, slim, slim && !!r.out); }
      }
      return true;
    },
    end() {
      if (!still || !held) return 0;
      held.end();
      const on = still.mesh.visible;
      hook.triangles = (on ? still.triangles : 0) + held.triangles;
      info.triangles = hook.triangles;
      return (on ? still.draws : 0) + held.draws;
    },
    dispose() { gone = true; link.director = null; peds.lead = null; peds.part = null; still?.dispose(); held?.dispose(); mat.dispose(); white.dispose(); light.dgTex.value.dispose(); },
  };
  const carried: FootPart = { venue: '', move: 'carry', apron: false }, worked: FootPart = { venue: '', move: '', apron: true };
  peds.part = (uid) => {
    if (!live || !venue || venue.outdoor) return undefined;
    const p = parts.get(uid);
    if (p || !led.has(uid)) return p;
    const r = workRoles.get(uid), o = r ? worked : carried;
    o.venue = venue.id; if (r) o.move = r.move?.name ?? '';
    return o;
  };
  peds.lead = (uid) => {
    if (!live) return undefined;
    const l = leads.get(uid);
    if (l !== undefined) return l;
    return byUid.has(uid) || led.has(uid) ? '' : undefined;
  };
  (globalThis as any).__dinegroup = { info, ready, tunes: TUNES, groups: () => groups, set(name: string | null, at?: number) { shift = at ?? shift; info.variant = name; tune = name ? TUNES[name] ?? TUNES.a! : null; sig = ''; cut = true; } };
  return hook;
}
