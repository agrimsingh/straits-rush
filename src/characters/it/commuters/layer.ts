/** Places commuters in MRT stations and at bus stops: queues at platform doors, people on benches and under shelters. */
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { BODY, CLIP, FLAG, styleIndex, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import type { CityTile, Haunt } from '../../../world/crowds/sim/city';
import type { CrowdSim } from '../../../world/crowds/sim/crowd';
import type { Group, Place } from '../../../world/crowds/sim/groups';
import { crowdHosts } from '../../../world/crowds/sim/host';
import { Clearance, type ClearanceSpec } from '../../../world/roads/kit/clearance';
import { makeLook } from '../../../world/crowds/people/looks';
import { busy, clipFor, doorKey, doorSteps, platform, queues, rnd, roleFor, seated, seatFit, shelter, takes, wanted, type Role, type Shelter, type Spot, type Venue, type Waiting } from './cast';
import { parts, type Placed, type Parts } from './parts';
import { SHELTERS } from './shelters';

export interface Look {
  /** Share of waiting commuters with a queue behind them, share of empty bench seats filled, and how full bus stops are. */
  queue: number; seats: number; stops: number;
  /** How often commuters are dressed for work. */
  dress: number;
  /** Moves seated people forward on benches. */
  fwd: number;
}
export const LOOK: Look = { queue: 0.8, seats: 0.7, stops: 1, dress: 1, fwd: 0 };

const FAR = 80, M_IDLE = 1, KEPT = 12;
/** Sub-states of someone idle in the simulation: stepping aside, coming back, walking off. */
const W_DODGE = 3, W_BACK = 4, W_LEAVE = 6;
const COMMUTER = styleIndex('commuter'), OFFICE = styleIndex('office'), MIXED = styleIndex('mixed');

interface Mine extends Placed { seen: number; spot: number; after: number; fade: number; style: number; body: number; zone: number; flags: number; late: number; seed: number; female: number; lag: number }
interface Stop { S: Shelter; tile: CityTile | undefined; known: boolean; held: Map<number, number>; n: number; extra: Map<number, Mine>; off: Set<number>; live: boolean; left: number[]; cleared: boolean; born: number }

export function attach(ctx: WorldContext, inner: CrowdRenderer) {
  const P: Parts = { by: new Map(), walkers: new Set(), dress: LOOK.dress };
  parts.set(ctx, P);
  const people = new Map<number, Mine>();
  const stops: Stop[] = SHELTERS.map((a, i) => ({ S: shelter(a, i), tile: undefined, known: false, held: new Map(), n: 0, extra: new Map(), off: new Set(), live: false, left: [], cleared: false, born: 0 }));
  const byHaunt = new Map<Haunt, Stop | null>();
  const plans = new Map<Group, { sig: number; list: Mine[]; born: number }>();
  const doorsOf = new WeakMap<Group, Map<number, number>>();
  const eye = new THREE.Vector3(1e9, 0, 0), cam = new THREE.Vector3(), ahead = new THREE.Vector3();
  const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.3);
  const st = { figures: 0, added: 0, seated: 0, queued: 0, cpuMs: 0, failed: '' };
  let look = { ...LOOK }, on = true, frame = 0, gen = 0, wedge = 0.7, settled = 0, last: [CrowdBuffer, CrowdRenderFrame] | null = null;

  const stepUp = (g: Group, x: number, z: number) => {
    let d = doorsOf.get(g);
    if (!d) doorsOf.set(g, (d = doorSteps(g.def.id, g.def.spots ?? [])));
    return d.get(doorKey(x, z));
  };
  const waits = (c: number) => c === CLIP.wait || c === CLIP.phone || c === CLIP.queue;
  /** Where a point lies across the view: 0 in the middle, 1 at the edge. */
  const across = (x: number, z: number) => {
    const dx = x - cam.x, dz = z - cam.z, l = Math.hypot(dx, dz) || 1;
    return Math.acos(Math.max(-1, Math.min(1, (dx * ahead.x + dz * ahead.z) / l))) / wedge;
  };
  const inView = (x: number, y: number, z: number) => { sph.center.set(x, y + 0.9, z); return fr.intersectsSphere(sph); };
  const flat = (x: number, z: number) => Math.hypot(x - cam.x, z - cam.z);
  /** Whether someone may appear or move here unseen. */
  const unseen = (x: number, y: number, z: number) => frame - settled < 6 || flat(x, z) > 45 || !inView(x, y, z);

  let clearKey = '';
  const clear = () => {
    const now = ctx.services?.get<{ spec?(): { spec: Partial<ClearanceSpec>; specKey: string } }>('roadsView')?.spec?.();
    if (!now || now.specKey === clearKey) return;
    clearKey = now.specKey;
    const C = new Clearance(now.spec);
    for (const S of stops) {
      const { x, y, z, h, len, depth } = S.S, c = Math.cos(h), s = Math.sin(h);
      // The same test the furniture layer makes before it draws a shelter.
      S.cleared = !C.empty && [-0.4, 0, 0.4].some((u) => C.blocked('furniture', x + u * len * c, z - u * len * s, depth / 2, y, y + 3.5));
      if (S.cleared) close(S);
    }
  };
  const stopOf = (H: Haunt) => {
    let s = byHaunt.get(H);
    if (s === undefined) { s = stops.find((q) => Math.hypot(q.S.x - H.x, q.S.z - H.z) < 3) ?? null; byHaunt.set(H, s); }
    return s?.cleared ? null : s;
  };
  const close = (s: Stop) => { for (const u of s.held.values()) people.delete(u); s.held.clear(); s.extra.clear(); s.off.clear(); s.live = false; };
  const reset = () => { people.clear(); plans.clear(); for (const s of stops) if (s.live || s.held.size || s.extra.size || s.off.size) close(s); settled = frame; };

  const make = (uid: number, sp: Spot, venue: Venue, hour: number, added: boolean): Mine => {
    const rush = (hour > 6.5 && hour < 10.5) || (hour > 16.5 && hour < 20), r = rnd(uid, 32);
    return { x: sp.x, y: sp.y, z: sp.z, h: sp.h, role: sp.role, seat: sp.seat, side: sp.side, venue, hour, uid, ox: sp.x, oz: sp.z, added, gen: ++gen, clock: rnd(uid, 33) * 10,
      seen: frame, spot: -1, after: 0, fade: 1, zone: 0, flags: FLAG.sheltered, late: 0, seed: (uid * 2654435761) >>> 0, female: -1, lag: rnd(uid, 23) * 60,
      style: r < (rush ? 0.45 : 0.2) ? OFFICE : r < 0.85 ? COMMUTER : MIXED, body: rnd(uid, 31) < (rush ? 0.07 : 0.15) ? BODY.senior : BODY.adult };
  };
  const right = (a: Spot, b: Spot) => ((b.x - a.x) * Math.cos(a.h) - (b.z - a.z) * Math.sin(a.h) > 0 ? 1 : -1);

  /** The part of someone the simulation stands in a station. */
  const place = (sim: CrowdSim, g: Group, i: number): Mine => {
    const uid = sim.uid[i]!, x = sim.x[i]!, y = sim.y[i]!, z = sim.z[i]!, h = sim.h[i]!, c = sim.idle[i]!;
    const had = people.get(uid);
    if (had && (Math.abs(had.ox - x) + Math.abs(had.oz - z) < 0.6 || sim.sub[i] === W_DODGE || sim.sub[i] === W_BACK)) return had;
    const p = sim.place[i], sit = seated(c), venue: Venue = platform(g.def.id) ? 'platform' : 'station';
    let role: Role = roleFor(c, uid), px = x, pz = z, ph = h, late = 0;
    const up = p && p.kind === 0 && waits(c) ? stepUp(g, p.x, p.z) : undefined;
    if (up !== undefined) {
      const was = across(x, z);
      // As far forward as keeps them in view and clear of the camera, and not at all once they are being watched.
      late = up;
      if (unseen(x, y, z) || sim.fade[i]! <= 0.3) for (const k of [1, 0.66, 0.33]) {
        const nx = p!.x - Math.sin(p!.h) * up * k, nz = p!.z - Math.cos(p!.h) * up * k, d = flat(nx, nz), now = across(nx, nz);
        if (d < 25 && (d < 3.2 || (was < 1.1 && now > was && now > (d < 10 ? 0.65 : 0.85)))) continue;
        px = nx; pz = nz; late = up * (1 - k); break;
      }
      ph = p!.h + (rnd(uid, 26) - 0.5) * 0.3;
      if (rnd(uid, 50) < look.queue * level(sim.hour) && role !== 'phone') role = 'queue';
    } else if (!sit && role !== 'talk' && role !== 'listen') ph = h + (rnd(uid, 26) - 0.5) * 0.5;
    const m = make(uid, { x: px, y, z: pz, h: ph, role, seat: sit ? sim.seat[i]! || 0.45 : 0, side: up !== undefined ? (rnd(uid, 27) < 0.5 ? 1 : -1) : 0 }, venue, sim.hour, false);
    m.ox = x; m.oz = z; m.late = late; m.luggage = luggage(g, venue);
    if (sit) fit(m, g);
    seenFrom(m);
    people.set(uid, m);
    return m;
  };
  /** Someone laid out close to the camera keeps busy and looks along the platform, away from the lens. */
  const seenFrom = (m: Mine) => {
    const d = flat(m.x, m.z);
    if (d > 10 || Math.abs(m.y - cam.y) > 4) return;
    m.close = true;
    if (m.venue === 'stop' || m.mate) return;
    if (m.role === 'wait' && d < 7) m.role = 'phone';
    const r = (cam.x - m.x) * Math.cos(m.h) - (cam.z - m.z) * Math.sin(m.h);
    if (Math.abs(r) > 0.5) m.side = r > 0 ? -1 : 1;
  };
  const fit = (m: Mine, g: Group) => {
    const [f, up] = seatFit(g.def.id);
    m.x -= Math.sin(m.h) * f; m.z -= Math.cos(m.h) * f; m.seat += up;
  };
  /** Mixes men and women among those added side by side. */
  const mix = (e: Mine, list: Mine[]) => {
    let lean = 0;
    for (const o of list) if (o.female >= 0 && Math.abs(o.y - e.y) < 1 && Math.hypot(o.x - e.x, o.z - e.z) < 3) lean += o.female ? 1 : -1;
    for (let k = 0; k < 6; k++) {
      e.female = makeLook(e.seed, e.style, e.body).female ? 1 : 0;
      if (!lean || (lean > 0) !== !!e.female || rnd(e.uid, 34) < 0.3) break;
      e.seed = (e.seed * 1664525 + 1013904223) >>> 0;
    }
  };
  const level = (hour: number) => 0.4 + 0.6 * busy(hour);
  const luggage = (g: Group, venue: Venue) => (venue === 'stop' ? 0.3 : g.def.id.includes(':bayfront') ? 1.6 : 0.5);

  /** Queues behind waiting commuters and someone on most empty bench seats of one station group. */
  const plan = (sim: CrowdSim, g: Group) => {
    let sig = g.agents.length;
    for (const i of g.agents) if (sim.mode[i] === M_IDLE) sig = (sig * 31 + sim.uid[i]!) | 0;
    const old = plans.get(g);
    if (old && old.sig === sig) return old.list;
    const venue: Venue = platform(g.def.id) ? 'platform' : 'station', lv = level(sim.hour);
    const wait: Waiting[] = [], all: Waiting[] = [];
    for (const i of g.agents) {
      if (sim.mode[i] !== M_IDLE) continue;
      const p = sim.place[i], c = sim.idle[i]!;
      if (!takes(c, sim.style[i]!, sim.body[i]!)) { all.push({ x: sim.x[i]!, y: sim.y[i]!, z: sim.z[i]!, h: 0, uid: 0 }); continue; }
      const m = place(sim, g, i);
      const w: Waiting = { x: m.x, y: m.y, z: m.z, h: p && p.kind === 0 ? p.h : m.h, uid: m.uid, late: m.late };
      all.push(w);
      // Only the spots the station itself put beside its doors start a queue.
      if (p && p.kind === 0 && waits(c) && stepUp(g, p.x, p.z) !== undefined) wait.push(w);
    }
    g.spots.forEach((p, j) => {
      const up = p.agent < 0 && p.kind === 0 && waits(p.clip) ? stepUp(g, p.x, p.z) : undefined;
      if (up !== undefined) wait.push({ x: p.x - Math.sin(p.h) * up, y: p.y, z: p.z - Math.cos(p.h) * up, h: p.h, uid: (0x01000000 + g.index * 4096 + j) >>> 0, empty: true });
    });
    const room = g.room;
    const aisle = (x: number, y: number, z: number) => g.edges.some((e) => {
      for (let i = 0; i + 1 < e.n; i++) {
        if (Math.abs(e.y[i]! - y) > 1.5) continue;
        const ax = e.x[i]!, az = e.z[i]!, dx = e.x[i + 1]! - ax, dz = e.z[i + 1]! - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(ax + dx * t - x, az + dz * t - z) < Math.max(e.wl[i]!, e.wr[i]!) + 0.15) return true;
      }
      return false;
    });
    const free = (x: number, y: number, z: number) => !!room && room.free(x, y, z, 0.3) && !aisle(x, y, z) && !g.seated.some((s) => Math.abs(s.y - y) < 1 && Math.hypot(s.x - Math.sin(s.h) * 0.5 - x, s.z - Math.cos(s.h) * 0.5 - z) < 0.9);
    const was = new Map(old?.list.map((e) => [e.uid, e]));
    const born = old?.born ?? frame, list: Mine[] = [];
    const add = (uid: number, sp: Spot, after = 0) => {
      let e = was.get(uid);
      if (e && Math.abs(e.ox - sp.x) + Math.abs(e.oz - sp.z) > 0.3) e = undefined;
      if (!e) {
        // Nobody new turns up right beside the camera.
        if (flat(sp.x, sp.z) < 4.5) return null;
        e = make(uid, sp, venue, sim.hour, true);
        e.after = after; e.luggage = luggage(g, venue); e.flags = FLAG.sheltered | FLAG.close;
        if (e.seat) fit(e, g);
        mix(e, list);
        seenFrom(e);
        if (frame - born > 30 && !unseen(sp.x, sp.y, sp.z)) e.fade = 0;
      }
      list.push(e);
      return e;
    };
    for (const q of queues(wait, look.queue * lv, free, all)) add(q.uid, q, q.after);
    g.seated.forEach((s: Place, j) => {
      const uid = (0x60000000 + g.index * 1024 + j) >>> 0;
      if (s.agent >= 0 || !seated(s.clip) || rnd(uid, 40) >= look.seats * lv) return;
      add(uid, { x: s.x, y: s.y, z: s.z, h: s.h, role: roleFor(s.clip, uid), seat: s.seat || 0.45, side: 0 });
    });
    plans.set(g, { sig, list, born });
    return list;
  };

  const kept = new Float64Array(1024 * KEPT);
  let nk = 0, n0 = 0;
  const fadeOf = new Map<number, number>();
  const keep = (b: CrowdBuffer, i: number) => {
    const k = nk++ * KEPT, K = kept;
    K[k] = i; K[k + 1] = b.x[i]!; K[k + 2] = b.y[i]!; K[k + 3] = b.z[i]!; K[k + 4] = b.heading[i]!; K[k + 5] = b.clip[i]!; K[k + 6] = b.prevClip[i]!;
    K[k + 7] = b.blend[i]!; K[k + 8] = b.seat[i]!; K[k + 9] = b.lookYaw[i]!; K[k + 10] = b.clipTime[i]!; K[k + 11] = b.slope[i]!;
  };
  const write = (b: CrowdBuffer, i: number, m: Mine, t: number) => { keep(b, i); put(b, i, m, t); };
  /** Someone moved by this layer who steps aside keeps that offset, so they don't jump. */
  const follow = (b: CrowdBuffer, i: number, uid: number, sub: number) => {
    const m = people.get(uid);
    if (!m || (sub !== W_DODGE && sub !== W_BACK && sub !== W_LEAVE)) return false;
    m.seen = frame;
    if (m.x !== m.ox || m.z !== m.oz) { keep(b, i); b.x[i] = b.x[i]! + m.x - m.ox; b.z[i] = b.z[i]! + m.z - m.oz; }
    return true;
  };
  /** Whether someone idle stands still in a pose this layer takes over. */
  const still = (b: CrowdBuffer, i: number, uid: number) => takes(b.clip[i]!, b.style[i]!, b.body[i]!) || ((b.clip[i] === CLIP.photo || b.clip[i] === CLIP.selfie) && people.has(uid));
  const put = (b: CrowdBuffer, i: number, m: Mine, t: number) => {
    const f = m.seat ? look.fwd : 0;
    b.x[i] = m.x - Math.sin(m.h) * f; b.y[i] = m.y; b.z[i] = m.z - Math.cos(m.h) * f; b.heading[i] = m.h;
    b.clip[i] = b.prevClip[i] = clipFor(m.role); b.blend[i] = 1; b.seat[i] = m.seat || 0.45; b.lookYaw[i] = m.seat ? 0 : -0.4 * m.side; b.slope[i] = 0;
    b.clipTime[i] = t + m.lag;
    P.by.set(m.uid, m);
    st.figures++; if (m.seat) st.seated++; if (m.role === 'queue') st.queued++;
  };
  const guest = (b: CrowdBuffer, m: Mine, fade: number, dt: number, t: number) => {
    m.fade = Math.min(1, m.fade + dt * 1.5);
    fade *= m.fade;
    if (fade <= 0.01 || b.count >= b.capacity - 8) return;
    const i = b.add(m.uid, m.seed);
    b.style[i] = m.style; b.body[i] = m.body; b.zone[i] = m.zone; b.flags[i] = m.flags; b.fade[i] = fade;
    put(b, i, m, t); st.added++;
  };

  const near = (x: number, y: number, z: number) => Math.abs(x - cam.x) < FAR && Math.abs(z - cam.z) < FAR && Math.abs(y - cam.y) < 30;
  /** Stops with people of the simulation this frame. */
  const busyStops: Stop[] = [];
  const open = (S: Stop) => {
    if (S.live) return;
    S.live = true; S.born = frame;
    S.S.spots.forEach((q, j) => { if (flat(q.x, q.z) < 4 && Math.abs(q.y - cam.y) < 4) S.off.add(j); });
  };
  const blocked = (S: Stop, j: number) => {
    if (S.held.has(j) || S.off.has(j)) return true;
    const q = S.S.spots[j]!;
    for (let o = 0; o < S.left.length; o += 2) if (Math.hypot(S.left[o]! - q.x, S.left[o + 1]! - q.z) < 0.8) return true;
    return false;
  };

  const fill = (b: CrowdBuffer, f: CrowdRenderFrame) => {
    frame++; nk = 0; n0 = b.count;
    if (P.by.size) P.by.clear();
    if (P.walkers.size) P.walkers.clear();
    if (fadeOf.size) fadeOf.clear();
    st.figures = st.added = st.seated = st.queued = 0;
    const sim = crowdHosts.get(ctx)?.sim;
    if (!on || !sim || b !== sim.buf || sim.racing) return;
    f.camera.updateMatrixWorld();
    fr.setFromProjectionMatrix(m4.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse));
    cam.setFromMatrixPosition(f.camera.matrixWorld);
    f.camera.getWorldDirection(ahead); ahead.y = 0; ahead.normalize();
    wedge = Math.atan(Math.tan((f.camera.fov * Math.PI) / 360) * f.camera.aspect);
    // After a cut everything is laid out afresh.
    const cut = eye.distanceTo(cam) > 10;
    eye.copy(cam);
    if (cut) reset();
    if (cut || (frame & 63) === 1) clear();
    const dt = Math.min(f.dt, 0.1), t = f.time % 3600, hour = sim.hour;

    for (const g of sim.groups) {
      if (!g || !g.active || !g.visible || g.parented || g.def.owner !== 'transit' || !g.spots.length) continue;
      if (g.box.maxX < cam.x - FAR || g.box.minX > cam.x + FAR || g.box.maxZ < cam.z - FAR || g.box.minZ > cam.z + FAR) continue;
      plan(sim, g);
    }
    for (const s of busyStops) { s.n = 0; s.left.length = 0; }
    busyStops.length = 0;
    const more = look.stops * (1 - 0.3 * Math.min(1, sim.rain));

    for (let i = 0; i < n0 && nk < 1024; i++) {
      const a = sim.out[i]!, gi = sim.grp[a]!;
      if (gi < 0 && !sim.haunt[a]?.stop) continue;
      const x = b.x[i]!, y = b.y[i]!, z = b.z[i]!;
      if (!near(x, y, z)) continue;
      const uid = b.uid[i]!;
      if (sim.uid[a] !== uid) continue;
      const fade = b.fade[i]!, idle = sim.mode[a] === M_IDLE, c = sim.idle[a]!;
      if (gi >= 0) {
        const g = sim.groups[gi];
        if (!g || g.parented || g.def.owner !== 'transit' || fade <= 0.01) continue;
        if (!idle) { if (b.clip[i] === CLIP.walk) P.walkers.add(uid); continue; }
        if (follow(b, i, uid, sim.sub[a]!)) { fadeOf.set(uid, fade); continue; }
        if (!takes(c, b.style[i]!, b.body[i]!) || !still(b, i, uid)) continue;
        const m = place(sim, g, a);
        m.seen = frame; fadeOf.set(uid, fade);
        write(b, i, m, t);
        continue;
      }
      const H = sim.haunt[a];
      if (!H?.stop || sim.fade[a]! <= 0.01) continue;
      const S = stopOf(H);
      if (!S) continue;
      open(S); if (!S.n++) busyStops.push(S);
      if (idle && follow(b, i, uid, sim.sub[a]!)) continue;
      if (fade <= 0.01 || !idle || b.flags[i]! & FLAG.umbrella || !takes(c, b.style[i]!, b.body[i]!) || !still(b, i, uid)) { S.left.push(x, z); continue; }
      let m = people.get(uid);
      if (!m) {
        // The nearest free place among those in use at this hour.
        const L = S.S.spots, lim = Math.min(L.length, Math.max(wanted(S.S, hour, more), 4) + 2);
        let j = -1, best = Infinity;
        const free = unseen(x, y, z) || fade < 0.3 || frame - S.born < 30;
        if (free) for (let k = 0; k < lim; k++) {
          if (S.held.has(k) || S.off.has(k) || S.extra.has(k) || L[k]!.pair !== undefined) continue;
          const d = Math.hypot(L[k]!.x - x, L[k]!.z - z) + k * 0.4;
          if (d < best) { best = d; j = k; }
        }
        if (j >= 0) {
          S.held.set(j, uid);
          m = make(uid, L[j]!, 'stop', hour, false); m.spot = j; m.luggage = 0.3;
        } else m = make(uid, { x, y, z, h: S.S.h - 0.6 + rnd(uid, 26) * 0.8, role: roleFor(c, uid), seat: 0, side: 1 }, 'stop', hour, false);
        m.ox = x; m.oz = z;
        seenFrom(m);
        people.set(uid, m);
      }
      if (m.spot < 0) S.left.push(x, z);
      m.seen = frame;
      write(b, i, m, t);
    }

    for (const [g, p] of plans) {
      if (!g.active || g.released || !g.visible) { plans.delete(g); continue; }
      for (const e of p.list) {
        if (!near(e.x, e.y, e.z)) continue;
        e.zone = g.zone;
        guest(b, e, e.after ? fadeOf.get(e.after) ?? 0 : 1, dt, t);
      }
    }
    const city = ctx.inCity && ctx.surfaceVisible !== false && sim.ambientOn && sim.scale * sim.ambientScale > 0 && !sim.corridor ? sim.city : null;
    for (let n = 0; n < stops.length; n++) {
      const S = stops[n]!;
      if (!S.n && !(Math.abs(S.S.x - cam.x) < FAR && Math.abs(S.S.z - cam.z) < FAR && Math.abs(S.S.y - cam.y) < 30)) { if (S.live && !S.cleared) close(S); continue; }
      if (S.cleared) continue;
      if (!S.n) {
        // Stops the simulation left empty fill too, where it knows the shelter.
        if (!city || look.stops <= 0) { if (S.live) close(S); continue; }
        const tile = city.tileAt(S.S.x, S.S.z);
        if (tile !== S.tile) { S.tile = tile; S.known = !!tile?.haunts.some((H) => H.stop && stopOf(H) === S) && !sim.blocked(S.S.x, S.S.y, S.S.z); }
        if (!S.known) continue;
        open(S);
      }
      if (S.held.size) for (const [j, uid] of S.held) if (people.get(uid)?.seen !== frame) { S.held.delete(j); people.delete(uid); }
      if (look.stops <= 0) continue;
      const want = wanted(S.S, hour, more), L = S.S.spots;
      for (let j = 0, k = S.n; j < L.length && k < want; j++) {
        const q = L[j]!;
        if (blocked(S, j) || (q.pair !== undefined && blocked(S, q.pair))) continue;
        if (q.pair !== undefined && q.lead && k + 1 >= want) continue;
        k++;
        let e = S.extra.get(j);
        if (!e) {
          e = make((0x70000000 + S.S.id * 32 + j) >>> 0, q, 'stop', hour, true);
          e.spot = j; e.luggage = q.pair === undefined ? 0.3 : 0;
          seenFrom(e); mix(e, [...S.extra.values()]);
          if (q.pair !== undefined) { e.lead = !!q.lead; e.share = q.share; e.clock = rnd(S.S.id, 900 + Math.min(j, q.pair)) * 10; if (q.seat) e.mate = right(q, L[q.pair]!); e.body = BODY.adult; }
          if (frame - S.born > 30 && !unseen(q.x, q.y, q.z)) e.fade = 0;
          S.extra.set(j, e);
        }
        guest(b, e, 1, dt, t);
      }
    }
    if ((frame & 255) === 0) for (const [u, m] of people) if (frame - m.seen > 900) people.delete(u);
  };
  const restore = (b: CrowdBuffer) => {
    for (let n = 0; n < nk; n++) {
      const k = n * KEPT, K = kept, i = K[k]!;
      b.x[i] = K[k + 1]!; b.y[i] = K[k + 2]!; b.z[i] = K[k + 3]!; b.heading[i] = K[k + 4]!; b.clip[i] = K[k + 5]!; b.prevClip[i] = K[k + 6]!;
      b.blend[i] = K[k + 7]!; b.seat[i] = K[k + 8]!; b.lookYaw[i] = K[k + 9]!; b.clipTime[i] = K[k + 10]!; b.slope[i] = K[k + 11]!;
    }
    b.count = n0; nk = 0;
  };

  const wU = wrap(inner, 'update'), draw0 = wU.below;
  let gone = false;
  const update = (b: CrowdBuffer, f: CrowdRenderFrame) => {
    // Another layer may still wrap this one after it is disposed.
    if (gone) return draw0.call(inner, b, f);
    last = [b, f];
    const t0 = performance.now();
    try { fill(b, f); } catch (e) {
      // The crowd carries on without this layer.
      st.failed = String(e); on = false; console.warn('[commuters] off:', e);
      restore(b); P.by.clear(); P.walkers.clear();
    }
    st.cpuMs += (performance.now() - t0 - st.cpuMs) * 0.1;
    try { draw0.call(inner, b, f); } finally { restore(b); }
  };
  wU.set(update);
  const info = {
    /** null switches the layer off. */
    set(o: Partial<Look> | null) {
      on = !!o && !st.failed;
      if (o) { const next = { ...LOOK, ...o }; if (JSON.stringify(next) !== JSON.stringify(look)) { look = next; P.dress = look.dress; reset(); } }
      if (last) update(last[0], { ...last[1], dt: 0 });
    },
    reset,
    stats: () => ({ ...st, cpuMs: +st.cpuMs.toFixed(2) }),
    stops: () => stops.map((s) => ({ ...s.S, cleared: s.cleared })),
    list: () => [...P.by.values()],
  };
  const W = globalThis as { __commuters?: unknown };
  W.__commuters = info;
  return {
    dispose() {
      gone = true; last = null;
      wU.off();
      if (parts.get(ctx) === P) parts.delete(ctx);
      if (W.__commuters === info) delete W.__commuters;
    },
  };
}
