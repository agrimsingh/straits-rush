/** Draws the people out at night on the quays, in Chinatown and in the Gardens as fitted 3D bodies dressed and posed for each place. */
import { bc3 } from '../../../perf/mem/crowds/formats';
import { fixed, freeArray, freePack } from '../../../perf/mem/crowds/free';
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { BODY, CLIP, CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../../../world/crowds/shared/contract';
import { crowdHosts } from '../../../world/crowds/sim/host';
import { GREEN, WATER } from '../../../world/crowds/sim/raster';
import { crowdFocusFade, crowdFocusOn, crowdGive, given } from '../../../world/crowds/people/focus';
import { decodeImage, type Img } from '../../runtime/image';
import { gates } from '../duskgap/gate';
import type { PackJob } from '../../trial/perf/pack.worker';
import { nightwalkFooting } from '../nightfoot/nightwalk';
import { areaAt, areaNear, type Area } from './areas';
import { Batch, IA, Shadows, store } from './batch';
import { Caster, dressOf, rnd, roleOf, stage, takes, Variety, walking, type Ground, type Place, type Role } from './cast';
import { load, type Manifest } from './data';
import { Extras } from './extras';
import { Lens } from './lens';
import { nightwalkMaterial, shadowMaterial } from './material';
import { mend } from './posture';
import { APART, around, Grid, makeRoom, passBy, unstack, type Mover, type Spot } from './room';
import { Scene } from './scene';
import { Tone, type PostLike } from './tone';

export const PACK = 'characters/it-nightwalk/nightwalk.pack.bin';

export interface Look {
  low: number; high: number; mid: number; shape: number;
  tint: number; bay: number; bounce: number; debug: number;
  sat: number; tame: number; rim: number; contrast: number;
  fill: number; face: number; sheen: number; occ: number;
  back: number; curve: number; near: number;
  lively: number; shadow: number; extra: number; idle: number;
}
export const LOOK: Look = { low: 0.26, high: 0.95, mid: 1.2, shape: 0.95, tint: 0.85, bay: 1, bounce: 0.15, debug: 0, sat: 1.05, tame: 0.9, rim: 0.7, contrast: 1.1,
  fill: 0.5, face: 0.2, sheen: 0.04, occ: 0.4, back: 0.3, curve: 1.15, near: 0.1, lively: 1, shadow: 0.7, extra: 1, idle: 1 };

interface Person extends Mover {
  uid: number; k: number; walk: number; still: boolean; ox: number; oz: number; yaw: number; scale: number; seed: number; gain: number; gait: number; role: Role; seen: number; with?: Person[];
  /** Mapped floor, and the ground version `y` was read from. */
  base: number; gv: number;
  /** False while a newcomer waits to appear unseen. */
  shown: boolean; last: number; build: number;
  sx: number; sz: number; sa: number; ka: number; flat: boolean;
  turnW?: number;
  /** Seconds left lingering after the simulation dropped them. */
  linger: number; travel: number; speed: number; wait: number; way: number; look: number; src: number;
  /** Held back because they first appeared in front of the lens. */
  shy: boolean; born: boolean;
  /** How far a walker was moved off the lens when the view opened. */
  lx: number; lz: number; party: number;
}

const LIMIT = 90, NEAR = 36, CUTS = [9, 20, 42], CAPS = [28, 90, 260, 800];
/** Within this range nobody appears or vanishes in view. */
const HOLD = 30;

function compress(job: PackJob): Promise<{ data: Uint8Array; width: number; height: number }[]> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('../../trial/perf/pack.worker.ts', import.meta.url), { type: 'module' });
    const end = () => { clearTimeout(late); w.terminate(); };
    const late = setTimeout(() => { end(); no(new Error('compression timed out')); }, 20000);
    w.onmessage = (e) => { end(); if (e.data.mips) ok(e.data.mips); else no(new Error(e.data.error)); };
    w.onerror = (e) => { end(); no(new Error(e.message)); };
    w.postMessage(job, [job.img.data.buffer as ArrayBuffer]);
  });
}

async function atlas(r: THREE.WebGLRenderer, img: Img) {
  const bc = r.extensions.has('WEBGL_compressed_texture_s3tc') && r.extensions.has('WEBGL_compressed_texture_s3tc_srgb');
  let mips = bc ? await compress({ img: { ...img, data: img.data.slice() }, kind: 'albedo', scale: 1 }).catch(() => null) : null;
  let tex: THREE.Texture, bytes: number;
  if (mips) {
    ({ tex, mips } = bc3(mips));
    tex.generateMipmaps = false; bytes = mips.reduce((s, m) => s + m.data.byteLength, 0);
  } else {
    tex = new THREE.DataTexture(img.data, img.w, img.h, THREE.RGBAFormat);
    tex.generateMipmaps = true; bytes = (img.w * img.h * 16) / 3;
  }
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
  if (mips) freeArray(img.data, 'nightwalk');
  return { tex: fixed(tex, 'nightwalk'), bytes };
}


export async function loadLayer(ctx: WorldContext) {
  const pk = await assetIO.pack(PACK, { mode: 'whole' });
  const fitFeet = await nightwalkFooting(ctx);
  const M: Manifest = await pk.json('bodies.json');
  const [g, t, im] = await Promise.all([pk.read('bodies.bin'), pk.read('topo.bin'), pk.read('bodies.webp')]);
  const [D, img] = await Promise.all([load(M, g, t), decodeImage(im, 'bodies.webp', 4096)]);
  const { tex, bytes } = await atlas(ctx.renderer, img);
  freePack(pk, 'nightwalk');
  const G = store(M, D, mend(M, D));
  const tone = new Tone(ctx.services.get<{ pipeline: { post: unknown } }>('render')?.pipeline?.post as PostLike | undefined);
  const v4 = () => ({ value: new THREE.Vector4() });
  const U = { ...G.uniforms, ...tone.uniforms, prTime: { value: 0 }, prIdle: { value: 1 }, prLook: v4(), prLook2: v4(), prLook3: v4(), prLook4: v4(), prGrade: v4(), prLamp: v4(), prFill: v4(), prGlow: v4(), prFrom: { value: new THREE.Vector2() } };
  const mat = nightwalkMaterial(tex, U);

  return (inner: CrowdRenderer) => {
    const group = new THREE.Group(); group.name = 'nightwalk-crowd'; group.userData.perfLayer = 'crowds'; group.matrixAutoUpdate = false;
    const kq = [0.5, 1, 1.5, 2][ctx.quality.level] ?? 1;
    const batches = CAPS.map((c, l) => new Batch(Math.max(...G.ranges.map((r) => r[l]!.tris)), Math.ceil(c * kq), mat, `nightwalk-${l}`));
    const shadows = new Shadows(400, shadowMaterial(U));
    for (const B of batches) group.add(B.mesh);
    group.add(shadows.mesh);
    inner.object.add(group);

    const screens = M.bodies.map((b) => (b.pose.endsWith('phone') ? 1 : b.pose.startsWith('photo') || b.pose === 'selfie' || b.pose === 'filmup' ? 0.5 : 0));
    const caster = new Caster(M.bodies), mix = new Variety(), people = new Map<number, Person>(), eye = ctx.camera.position;
    const scene = new Scene(ctx.cityRoot), room = new Grid<Spot>(), movers = new Grid<Mover>();
    let sim = crowdHosts.get(ctx)?.sim, here: Area | null = null;
    const city = () => sim?.city ?? null;
    /** Whether the map and the drawn ground both let someone stand at (x, z). */
    const standable = (x: number, y: number, z: number) => {
      const c = city();
      if (!c) return false;
      const f = scene.field.at(x, y, z);
      if (f !== f || !scene.field.clear(x, f, z)) return false;
      const cell = c.cell(x, z);
      if (cell < 0 || (cell > 3 && cell !== 7) || (cell === GREEN && here?.kind !== 'grove')) return false;
      return (Math.abs(c.floor(x, z) - y) <= 0.3 || scene.field.vouches(x, y, z)) && !sim!.blocked(x, y, z);
    };
    const walkable = (x: number, y: number, z: number) => scene.field.open(x, y, z) && !!city()?.free(x, z);
    const open = (x: number, y: number, z: number) => scene.field.open(x, y, z);
    fitFeet(scene);
    const ground: Ground = {
      edge(x, z, dx, dz, y) {
        const c = city();
        if (!c || !c.free(x, z) || !scene.field.covers(x, z)) return -1;
        for (let d = 0.5; d < 3; d += 0.5) {
          if (c.free(x + dx * d, z + dz * d)) continue;
          // Only the water's edge has a rail to lean on, and only where one is drawn.
          for (let e = 0; e < 8; e += 1) if (c.cell(x + dx * (d + e), z + dz * (d + e)) === WATER) return scene.field.rail(x, y, z, dx, dz);
          return -1;
        }
        return -1;
      },
      // Nobody is moved up against the camera.
      free(x, y, z) {
        return Math.hypot(x - eye.x, z - eye.z) > 4 && standable(x, y, z) && Math.abs(scene.field.feet(x, y, z) - y) < 0.25 && room.free(x, y, z, 0.8);
      },
    };
    let look: Look = { ...LOOK }, on = true, frame = 0, last: [CrowdBuffer, CrowdRenderFrame] | null = null;
    const apply = () => {
      U.prLook.value.set(look.low, look.high, look.mid, look.shape); U.prLook2.value.set(look.tint, look.bay, look.bounce, look.debug);
      U.prGrade.value.set(look.sat, look.tame, look.rim, look.contrast); U.prLook3.value.set(look.fill, look.face, look.sheen, look.occ); U.prLook4.value.set(look.back, look.curve, look.near, 0); U.prIdle.value = look.idle;
    };
    apply();
    const light = (a: Area) => {
      U.prLamp.value.set(a.lamp[0], a.lamp[1], a.lamp[2], a.gain); U.prFill.value.set(a.fill[0], a.fill[1], a.fill[2], 0);
      U.prGlow.value.set(a.glow[0], a.glow[1], a.glow[2], a.glowK); U.prFrom.value.set(a.from[0], a.from[1]);
    };
    const st = { visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0], cpuMs: 0 };
    const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.3);
    // `b` holds this frame's people: those taken from the simulation, then the added ones.
    const CAP = 2048, b = new CrowdBuffer(CAP), from = new Int32Array(CAP), hidden = new Float32Array(CAP), order = new Float64Array(4096);
    const extras = new Extras(), party = new CrowdBuffer(8), drawn: Person[] = [], fresh: number[] = [], others: Spot[] = [];
    let nOthers = 0, lingering: Person[] = [], live: Person[] = [], next: Person[] = [];
    const aside: Person[] = [], off = { x: 0, z: 0 }, was = new THREE.Vector3(1e9, 0, 0), lens = new Lens(), aim = new THREE.Vector3(), aimed = new THREE.Vector3();
    let settleT = 0, gv = 0, stale = true, idle = true, fy = 0, fresh0 = true;
    /** Whether walker `i` keeps company with `mate`. */
    const together = (mate: Person, i: number) => {
      const d = Math.hypot(mate.ox - b.x[i]!, mate.oz - b.z[i]!);
      return mate.party && mate.party === b.party[i] ? d < 4 : d < 1.5 && Math.cos(mate.yaw - b.heading[i]!) > 0.8;
    };
    const shift = (p: Person, i: number, ox: number, oz: number) => { p.lx = ox; p.lz = oz; p.x = b.x[i]! + ox; p.z = b.z[i]! + oz; p.y = b.y[i]!; p.sa = -1; movers.add(p); };
    /** Moves walker `i` along with their companion, unless that leads into the patch or off the path. */
    const follow = (p: Person, i: number, mate: Person) => {
      const x = b.x[i]! + mate.lx, y = b.y[i]!, z = b.z[i]! + mate.lz;
      if (!lens.crowds(x, y, z) && footing(x, y, z)) shift(p, i, mate.lx, mate.lz);
    };

    /** Somewhere a walker may be moved to: open ground near the level of their path. */
    const footing = (x: number, y: number, z: number) => walkable(x, y, z) && Math.abs(scene.field.feet(x, y, z) - y) < 0.2;

    const reset = () => { fresh0 = true; people.clear(); caster.clear(); mix.clear(); extras.reset(); lingering = []; live = []; stale = true; };
    const inView = (x: number, y: number, z: number) => {
      ball.center.set(x, y + 0.9, z);
      return ball.center.distanceToSquared(eye) < HOLD * HOLD && frustum.intersectsSphere(ball);
    };
    const lampAt = (x: number, z: number) => Math.sin(x * 0.11 + 1.3) * 3 + Math.cos(z * 0.09) * 3;

    const person = (B0: CrowdBuffer, i: number, role: Role, x: number, z: number, yaw: number, lead: number, prev?: Person): Person => {
      const uid = B0.uid[i]!, body = B0.body[i]!, near = Math.hypot(x - eye.x, z - eye.z) < 16, a = areaAt(x, z) ?? here!;
      const k = caster.pick(role, uid, x, z, body, prev ? M.bodies[prev.k]!.person : undefined, near, dressOf(a, uid, lead, body, B0.style[i]!)), B = M.bodies[k]!;
      const y = scene.field.feet(x, B0.y[i]!, z);
      const p: Person = { uid, k, walk: caster.walker(k), still: role !== 'walk', x, z, ox: B0.x[i]!, oz: B0.z[i]!, yaw, role: role === 'walk' ? role : roleOf(B.pose), seen: frame, y, base: B0.y[i]!, gv: scene.version,
        dx: 0, dz: 0, turn: 0, vx: 0, vz: 0, side: 0, shown: prev ? prev.shown : true, last: 1, build: (rnd(uid, 26) - 0.5) * 0.08, sx: 0, sz: 0, sa: -1, ka: lampAt(x, z), flat: scene.field.level(x, y, z),
        linger: 0, travel: 0, speed: 0, wait: 0, way: NaN, look: 0, src: -1, shy: false, born: !prev, lx: 0, lz: 0, party: B0.party[i]!,
        scale: prev?.scale ?? 0.97 + 0.06 * rnd(uid, 22), seed: rnd(uid, 23), gain: 0.9 + 0.2 * rnd(uid, 24), gait: 1.1 + 0.15 * rnd(uid, 25) };
      people.set(uid, p);
      return p;
    };

    /** Moves a standing place clear of other bodies, planters and the edges of steps, and claims it. */
    const claim = (s: Place, B0: CrowdBuffer, i: number, strict: boolean) => {
      const y = B0.y[i]!, F = scene.field, o: Spot = { x: s.x, y, z: s.z }, seed = rnd(B0.uid[i]!, 27);
      const home = Math.hypot(s.x - B0.x[i]!, s.z - B0.z[i]!) < 0.05;
      const fits = (x: number, z: number) => {
        const f = F.at(x, y, z);
        if (f !== f) return false;
        if (s.role === 'rail') return f - y < 0.25;
        if (!F.clear(x, f, z)) return false;
        // Where the simulation put someone is walkable by definition.
        return (!strict && home && x === s.x && z === s.z) || standable(x, y, z);
      };
      const flat = (x: number, z: number) => fits(x, z) && F.level(x, F.at(x, y, z), z);
      // People turned out of a planter or off a ledge spread loosely, so they don't line its edge.
      const out = s.role !== 'rail' && !fits(s.x, s.z);
      let ok = out ? makeRoom(room, o, flat, seed, 4, 1.0 + 0.6 * seed) || makeRoom(room, o, fits, seed, 5) : makeRoom(room, o, flat, seed, 0.7) || makeRoom(room, o, fits, seed, 3);
      if (out && ok && s.role !== 'browse') s.yaw += (rnd(B0.uid[i]!, 28) - 0.5) * 1.2;
      if (!ok && !home) { o.x = B0.x[i]!; o.z = B0.z[i]!; ok = makeRoom(room, o, (x, z) => standable(x, y, z), seed, 3); }
      if (!ok && strict) return false;
      if (!ok) makeRoom(room, o, (x, z) => standable(x, y, z), seed, 7);
      if (Math.hypot(o.x - s.x, o.z - s.z) > 0.3 && s.role === 'rail') s.role = 'gaze';
      s.x = o.x; s.z = o.z;
      room.add(o);
      return true;
    };

    /** Breaks up the rows the simulation lines people in. */
    const loosen = (s: Place, B0: CrowdBuffer, i: number) => {
      if (s.role === 'rail' || s.role === 'pose' || s.role === 'selfie' || s.x !== B0.x[i] || s.z !== B0.z[i]) return;
      const u = B0.uid[i]!, r = (here?.kind === 'grove' ? 0.9 : 0.4) * rnd(u, 29), a = rnd(u, 32) * 6.283, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (standable(x, B0.y[i]!, z) && Math.hypot(x - eye.x, z - eye.z) > 3) { s.x = x; s.z = z; }
    };

    /** Parties are people standing within arm's reach of one another. `most` caps the parties settled in one call. */
    const settle = (most: number) => {
      const done = new Uint8Array(fresh.length);
      // Nearest first, so the best faces stand close.
      if (fresh.length > 1) fresh.sort((i, j) => Math.abs(b.x[i]! - eye.x) + Math.abs(b.z[i]! - eye.z) - Math.abs(b.x[j]! - eye.x) - Math.abs(b.z[j]! - eye.z));
      for (let a = 0; a < fresh.length && most > 0; a++) {
        if (done[a]) continue;
        done[a] = 1; most--;
        const m = [fresh[a]!], added = from[fresh[a]!]! < 0;
        for (let q = 0; q < m.length && m.length < 5; q++) {
          const i = m[q]!;
          for (let c = a + 1; c < fresh.length && m.length < 5; c++) {
            const j = fresh[c]!;
            if (done[c] || (from[j]! < 0) !== added) continue;
            if (added ? b.party[i] === b.party[j] : Math.abs(b.x[i]! - b.x[j]!) < 1.5 && Math.hypot(b.x[i]! - b.x[j]!, b.z[i]! - b.z[j]!) < 1.5 && Math.abs(b.y[i]! - b.y[j]!) < 0.3) { done[c] = 1; m.push(j); }
          }
        }
        const lead = m[0]!, id = b.uid[lead]!;
        // People who walked up in view stay where they stopped and bring nobody new.
        const arrived = m.some((i) => people.has(b.uid[i]!)) && Math.hypot(b.x[lead]! - eye.x, b.z[lead]! - eye.z) < 60;
        const c0 = b.clip[lead]!;
        const more = !added && !arrived && m.length < 3 && c0 !== CLIP.queue && c0 !== CLIP.wait && rnd(id, 30) < look.extra * 0.6 ? 1 + (rnd(id, 31) < 0.4 ? 1 : 0) : 0;
        const P = party; P.count = 0;
        for (const i of m) {
          const j = P.add(b.uid[i]!, b.seed[i]!), w = arrived ? people.get(b.uid[i]!) : undefined;
          P.x[j] = b.x[i]! + (w && !w.still ? w.dx + w.lx : 0); P.y[j] = b.y[i]!; P.z[j] = b.z[i]! + (w && !w.still ? w.dz + w.lz : 0); P.heading[j] = b.heading[i]!; P.clip[j] = b.clip[i]!; P.body[j] = b.body[i]!; P.style[j] = b.style[i]!;
        }
        for (let q = 0, tries = 0; q < more && tries < 6; tries++) {
          const o = Math.floor(rnd(id, 40 + tries) * m.length), h = P.heading[o]!, side = rnd(id, 50 + tries) < 0.5 ? 1 : -1, back = 0.1 + 0.6 * rnd(id, 60 + tries), out = 0.9 + 0.3 * rnd(id, 70 + tries);
          const x = P.x[o]! + Math.cos(h) * out * side + Math.sin(h) * back, z = P.z[o]! - Math.sin(h) * out * side + Math.cos(h) * back;
          let ok = ground.free(x, P.y[o]!, z);
          for (let j = 0; ok && j < P.count; j++) if (Math.hypot(P.x[j]! - x, P.z[j]! - z) < 0.8) ok = false;
          if (!ok) continue;
          const j = P.add(0x48000000 + (id & 0x3ffffff) * 2 + q, id); P.x[j] = x; P.y[j] = P.y[o]!; P.z[j] = z; P.heading[j] = h; P.clip[j] = P.clip[o]!; P.style[j] = P.style[o]!;
          q++;
        }
        const idx = Array.from({ length: P.count }, (_, j) => j), made: Person[] = [];
        stage(P, idx, arrived ? null : ground, look.lively, M.rail.reach + 0.1, mix, areaAt(P.x[0]!, P.z[0]!) ?? here).forEach((s, j) => {
          if (arrived) { s.x = P.x[j]!; s.z = P.z[j]!; if (s.role === 'rail') s.role = 'gaze'; }
          else if (!added) loosen(s, P, j);
          // Added parties keep off the lens, as the simulation does when it fills a view.
          if ((added && Math.hypot(P.x[0]! - eye.x, P.z[0]! - eye.z) < 4.5) || !claim(s, P, j, added || j >= m.length)) {
            // An added party with nowhere to stand stays away.
            if (added) { const p = person(P, j, s.role, s.x, s.z, s.yaw, id); p.shown = false; p.wait = -1e9; }
            return;
          }
          const p = person(P, j, s.role, s.x, s.z, s.yaw, id, people.get(P.uid[j]!));
          if (j < m.length) { p.ox = b.x[m[j]!]!; p.oz = b.z[m[j]!]!; }
          made.push(p);
        });
        if (!added && made.length > m.length) made[0]!.with = made.slice(m.length);
      }
    };

    const linger = (p: Person) => {
      if (!p.shown || lingering.length > 40 || !inView(p.x, p.y, p.z)) return;
      p.linger = 30; p.turn = 0; p.with = undefined; p.src = -1; lingering.push(p);
    };

    const put = (S: CrowdBuffer, i: number, src: number) => {
      const j = b.count++;
      b.uid[j] = S.uid[i]!; b.x[j] = S.x[i]!; b.y[j] = S.y[i]!; b.z[j] = S.z[i]!; b.heading[j] = S.heading[i]!; b.clip[j] = S.clip[i]!;
      b.body[j] = S.body[i]!; b.style[j] = S.style[i]!; b.fade[j] = S.fade[i]!; b.speed[j] = S.speed[i]!; b.travel[j] = S.travel[i]!; b.lookYaw[j] = S.lookYaw[i]!; b.party[j] = S.party[i]!;
      from[j] = src;
    };
    const other = (x: number, y: number, z: number) => {
      const o = others[nOthers] ?? (others[nOthers] = { x, y, z });
      o.x = x; o.y = y; o.z = z; nOthers++;
    };
    const fill = (reach: number) => {
      room.clear();
      for (let q = 0; q < nOthers; q++) room.add(others[q]!);
      for (let i = 0; i < b.count; i++) {
        if (Math.abs(b.x[i]! - eye.x) > reach || Math.abs(b.z[i]! - eye.z) > reach) continue;
        const p = people.get(b.uid[i]!);
        if (p?.still && p.shown) { room.add(p); if (p.with) for (const g of p.with) room.add(g); }
      }
      for (const p of lingering) if (p.still) room.add(p);
    };
    let ox = 0, oz = 0, oa = 0, who: Spot | null = null;
    const shade = (q: Spot, dx: number, dz: number, r: number) => { if (q === who || r < 0.05) return; const w = 1 - r / 1.8; ox += (dx / r) * w; oz += (dz / r) * w; oa += w; };
    const blocked = (x: number, y: number, z: number) => !!sim?.blocked(x, y, z);

    const draw = (S: CrowdBuffer, f: CrowdRenderFrame) => {
      frame++;
      const cam = f.camera, e = cam.position;
      const gate = gates.walk;
      const area = gate.open(f, ctx.env.night, on && !f.race && f.indoor < 0.5) ? areaNear(e.x, e.z, LIMIT * 0.6) : null;
      if (!area && idle) return 0;
      for (const B of batches) B.n = 0;
      shadows.n = 0; st.visible = st.draws = st.triangles = 0; st.perLod.fill(0);
      let nt = 0;
      idle = !area;
      if (area) {
        sim = crowdHosts.get(ctx)?.sim;
        if (area !== here) { if (here) reset(); here = area; light(area); settleT = 1.5; fresh0 = true; }
        cam.updateMatrixWorld();
        frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        const jump = was.distanceTo(e), cut = jump > 20;
        cam.getWorldDirection(aim); lens.set(e.x, e.y, e.z, aim.x, aim.z);
        // A jump of a few steps, or a turn while time stands still, opens a new view.
        const hop = jump > 2.5 || (f.dt === 0 && (jump > 0.5 || aimed.dot(aim) < 0.95));
        if (cut) { settleT = 1.5; lingering = []; }
        was.copy(e); aimed.copy(aim);
        settleT -= f.dt;
        const c = city();
        if (c && (cut || frame % 30 === 0 || !scene.version)) fy = c.floor(e.x, e.z);
        if (c) scene.follow(e.x, fy, e.z, f.dt === 0 || (settleT > 0 && (cut || frame % 10 === 0)), area.kind !== 'grove', c.src.plants);
        const F = scene.field;
        if (people.size > 3000) { for (const [u, p] of people) if (frame - p.seen > 600) people.delete(u); caster.clear(); mix.clear(); }
        if (gv !== scene.version) {
          gv = scene.version; stale = true;
          // Ground that arrived late moves anyone it caught inside a planter or a wall.
          for (const p of people.values()) {
            if (!p.still || p.gv === gv) continue;
            let h = F.at(p.x, p.base, p.z);
            if (h !== h || (settleT > 0 && p.role !== 'rail' && !F.clear(p.x, h, p.z))) {
              const o: Spot = { x: p.x, y: p.base, z: p.z };
              if (makeRoom(room, o, (x, z) => standable(x, p.base, z), p.seed, 4)) { p.x = o.x; p.z = o.z; room.add(p); }
              else if (p.uid >= 0x48000000 && p.uid < 0x60000000) { p.shown = false; p.wait = -1e9; }
              h = F.feet(p.x, p.base, p.z);
            }
            p.y = h; p.gv = gv; p.sa = -1; p.flat = F.level(p.x, h, p.z);
          }
        }

        // Gather this frame's people.
        const regather = stale || frame % 20 === 0;
        b.count = 0;
        if (regather) nOthers = 0;
        for (let i = 0; i < S.count && b.count < CAP - 700; i++) {
          const x = S.x[i]!, z = S.z[i]!;
          if (Math.abs(x - e.x) > LIMIT || Math.abs(z - e.z) > LIMIT || S.fade[i]! <= 0.01) continue;
          if (takes(S, i) && (!gate.mixed || gate.of(S, i) > 0)) { if (Math.hypot(x - e.x, S.y[i]! + 0.9 - e.y, z - e.z) < LIMIT) { hidden[nt++] = S.fade[i]!; put(S, i, i); } }
          else if (regather && S.fade[i]! > 0.3 && !walking(S.clip[i]!)) other(x, S.y[i]!, z);
        }
        const busy = sim && sim.ambientOn ? Math.min(1.5, look.extra * sim.ambientScale) : 0;
        const had = extras.strolling;
        if (extras.follow(c, area, e.x, e.z, busy, blocked)) { stale = true; if (!had) fresh0 = true; }
        if (hop || fresh0) { extras.clear(f.time, lens); fresh0 = false; }
        extras.update(f.time);
        const X = extras.buf;
        for (let i = 0; i < X.count; i++) {
          const dx = X.x[i]! - e.x, dz = X.z[i]! - e.z;
          if (X.fade[i]! > 0 && dx * dx + dz * dz < LIMIT * LIMIT) {
            const w = gate.mixed ? gate.h.weight(X.uid[i]!, X.party[i]!, X.x[i]!, X.y[i]!, X.z[i]!, !walking(X.clip[i]!), true) : 1;
            if (w > 0) { put(X, i, -1); if (w < 1) b.fade[b.count - 1] = w; }
          }
        }

        fresh.length = 0;
        let known = 0;
        for (let i = 0; i < b.count; i++) {
          const x = b.x[i]!, z = b.z[i]!, p = people.get(b.uid[i]!), mv = walking(b.clip[i]!);
          if (p && i < nt) known++;
          if (mv) {
            if (!p) person(b, i, 'walk', x, z, b.heading[i]!, b.party[i] || b.uid[i]!);
            else if (p.still) { p.still = false; p.sa = 0.001; p.dx = p.x - x; p.dz = p.z - z; p.lx = p.lz = 0; p.side = 0; if (p.with) for (const g of p.with) linger(g); p.with = undefined; stale = true; }
          } else if (!p || !p.still || Math.abs(p.ox - x) + Math.abs(p.oz - z) > 0.6) fresh.push(i);
        }
        // A crowd that was just filled in is shown whole.
        const opening = settleT > 0 || (nt > 20 && known < nt * 0.5 && !gate.mixed);
        const refilled = opening && known < nt * 0.5, opens = hop || (refilled && nt > 8 && !gate.mixed);
        if (refilled) { settleT = 1.5; lingering = []; live = []; }
        if (fresh.length) { fill(LIMIT); settle(opening || f.dt === 0 || fresh.length > 30 ? 1e9 : 3); stale = true; }

        // Who is here now, who waits and who stays on.
        next.length = 0;
        aside.length = 0;
        const opensNow = opens || opening;
        if (opensNow) {
          // Where the walkers who stay put are.
          movers.clear();
          for (let i = 0; i < b.count; i++) {
            const p = people.get(b.uid[i]!), x = b.x[i]!, z = b.z[i]!;
            if (!p || p.still || Math.abs(x - e.x) > 16 || Math.abs(z - e.z) > 16 || ((p.born || opens) && lens.crowds(x, b.y[i]!, z))) continue;
            p.x = x; p.z = z; p.y = b.y[i]!; movers.add(p);
          }
        }
        for (let i = 0; i < b.count; i++) {
          const p = people.get(b.uid[i]!);
          if (!p) { next.push(NONE); continue; }
          const fade = b.fade[i]!, x = b.x[i]!, y = b.y[i]!, z = b.z[i]!;
          if (p.born && fade < 1 && !opening && !gate.mixed && inView(x, y, z)) p.shown = false;
          if (!p.still && (p.born || opens)) {
            // Nobody first appears walking right in front of the lens.
            p.lx = p.lz = 0;
            if (p.shy) { p.shy = false; p.shown = true; }
            // Someone changing over in mid-stride stays where they were.
            if (lens.crowds(x, y, z) && !gate.h.mixing.has(p.uid)) {
              if (!opensNow) { p.shy = true; p.shown = false; }
              // When a view opens they start a few steps further on, with their company. Strollers were already moved along their lane.
              else if (from[i]! >= 0) {
                p.ox = x; p.oz = z; p.yaw = b.heading[i]!;
                const mate = aside.find((q) => together(q, i));
                if (mate) follow(p, i, mate);
                else if (lens.aside(x, y, z, p.yaw, (qx, qz) => footing(qx, y, qz) && room.free(qx, y, qz, 0.8) && movers.free(qx, y, qz, 0.9), off)) { shift(p, i, off.x, off.z); aside.push(p); }
              }
            }
          }
          p.born = false;
          if (p.shy) {
            if (!inView(x, y, z)) { p.shy = false; p.shown = true; if (!p.still) p.sa = -1; stale = true; }
          } else if (!p.shown && p.wait > -1e8 && (opening || (p.wait += f.dt) > 20 || !inView(x, y, z))) { p.shown = true; stale = true; }
          p.last = gate.mixed && from[i]! < 0 ? 1 : fade; p.seen = frame; p.src = from[i]!; p.look = b.lookYaw[i]!;
          if (!p.still) { p.yaw = b.heading[i]!; p.travel = b.travel[i]!; p.speed = b.speed[i]!; p.base = b.y[i]!; }
          next.push(p);
        }
        // Companions just outside the patch go along.
        if (aside.length) for (let i = 0; i < nt; i++) {
          const p = next[i]!;
          if (p === NONE || p.still || p.lx || p.lz || p.shy || Math.abs(b.x[i]! - e.x) > 12 || Math.abs(b.z[i]! - e.z) > 12) continue;
          const mate = aside.find((q) => together(q, i));
          if (mate) follow(p, i, mate);
        }
        if (!opening) for (const p of live) if (p !== NONE && p.seen !== frame) { if (p.still) stale = true; if (p.last < 0.9) { if (p.with) for (const g of p.with) linger(g); linger(p); people.delete(p.uid); } }
        [live, next] = [next, live];

        // Walkers pass around one another and around people standing. Those standing are gathered again only now and then.
        if (stale || regather) { fill(LIMIT); stale = false; }
        movers.clear();
        for (let i = 0; i < b.count; i++) {
          const p = live[i]!;
          if (p === NONE || p.still) continue;
          if ((p.lx || p.lz) && f.dt > 0) {
            // Drift back toward their own path, quicker where the detour runs into something.
            const l = Math.hypot(p.lx, p.lz), r = walkable(b.x[i]! + p.lx, b.y[i]!, b.z[i]! + p.lz) ? 0.25 : 1.2, k = Math.max(0, 1 - (r * f.dt) / l);
            p.lx *= k; p.lz *= k;
          }
          p.x = b.x[i]! + p.lx + p.dx; p.z = b.z[i]! + p.lz + p.dz;
          if (p.shown && Math.abs(p.x - e.x) < NEAR && Math.abs(p.z - e.z) < NEAR) movers.add(p);
        }
        for (let i = 0; i < b.count; i++) {
          const p = live[i]!;
          if (p === NONE || p.still) continue;
          const x = b.x[i]! + p.lx, y = b.y[i]!, z = b.z[i]! + p.lz, snap = p.sa < 0;
          if (Math.abs(x - e.x) < NEAR && Math.abs(z - e.z) < NEAR) {
            // Each walker looks around every second frame, or every fourth further off.
            const every = f.dt > 0 && !snap ? (Math.abs(x - e.x) + Math.abs(z - e.z) > 20 ? 4 : 2) : 1;
            if ((frame + p.uid) % every) continue;
            const dx = p.dx, dz = p.dz, dt = f.dt * every;
            if (snap || (frame + p.uid) % 12 < every) p.way = around(p, x, y, z, p.yaw, open);
            const way = p.way;
            if (way === way) {
              // Go round whatever stands on the path.
              const lx = Math.cos(p.yaw), lz = -Math.sin(p.yaw), ex = lx * way - dx, ez = lz * way - dz, l = Math.hypot(ex, ez), k = snap ? 1 : Math.min(1, (1.8 * dt) / (l || 1));
              p.dx = dx + ex * k; p.dz = dz + ez * k; p.x = x + p.dx; p.z = z + p.dz;
              p.vx = -Math.sin(p.yaw) * p.speed; p.vz = -Math.cos(p.yaw) * p.speed;
            } else {
              passBy(p, x, y, z, p.yaw, p.speed, room, movers, dt, snap);
              if (snap && Math.hypot(x - e.x, z - e.z) < 14) unstack(p, e.x, e.z, [room, movers]);
              // Stay on the walkway.
              if ((p.dx || p.dz) && c && !walkable(p.x, y, p.z) && walkable(x, y, z)) {
                if (snap && walkable(x - p.dx, y, z - p.dz)) { p.dx = -p.dx; p.dz = -p.dz; p.side = -p.side; }
                else if (snap) p.dx = p.dz = 0;
                else { p.dx = dx * 0.9; p.dz = dz * 0.9; }
                p.x = x + p.dx; p.z = z + p.dz;
              }
            }
            if (snap) p.sa = 0;
            p.ka = lampAt(p.x, p.z);
          } else { p.x = x; p.z = z; p.dx = p.dz = p.turn = 0; if (!snap && (frame + p.uid) % 8) continue; }
          const h = F.feet(p.x, y, p.z);
          p.y = p.gv === -1 && f.dt > 0 && Math.abs(h - p.y) < 1.2 ? p.y + (h - p.y) * Math.min(1, f.dt * 20) : h;
          p.flat = Math.abs(h - y) < 0.05 || F.level(p.x, h, p.z);
          p.gv = -1;
        }

        let m = 0;
        drawn.length = 0;
        const see = (p: Person) => {
          ball.center.set(p.x, p.y + 0.9, p.z);
          const d = ball.center.distanceTo(e);
          if (d < LIMIT && m < 4096 && (d < 4 || frustum.intersectsSphere(ball))) { order[m] = Math.floor(d * 20) * 4096 + m; drawn[m++] = p; }
        };
        for (let i = 0; i < b.count; i++) {
          const p = live[i]!;
          if (p === NONE || !p.shown) continue;
          p.turnW = gate.mixed ? (from[i]! < 0 ? b.fade[i]! : gate.h.mixing.get(p.uid) ?? 1) : 1;
          see(p);
          if (p.still && p.with) for (const g of p.with) { g.turnW = p.turnW; see(g); }
        }
        if (lingering.length) {
          for (const g of lingering) {
            g.linger -= f.dt;
            if (!g.still) {
              // Keep walking while the way is open, then stop.
              const s = Math.max(0.8, g.speed) * f.dt, x = g.x - Math.sin(g.yaw) * s, z = g.z - Math.cos(g.yaw) * s;
              if (f.dt > 0 && g.linger > 26 && standable(x, g.base, z) && room.free(x, g.y, z, APART)) { g.x = x; g.z = z; g.y = F.feet(x, g.base, z); g.travel += s; g.speed = Math.max(0.8, g.speed); }
              else if (f.dt > 0) { g.still = true; g.sa = -1; g.k = caster.pick('listen', g.uid, g.x, g.z, BODY.adult, M.bodies[g.k]!.person); stale = true; }
            }
          }
          lingering = lingering.filter((g) => g.linger > 0 && inView(g.x, g.y, g.z));
          for (const g of lingering) see(g);
        }
        order.subarray(0, m).sort();
        U.prTime.value = f.time % 3600;
        // Narrow lenses magnify, so detail follows the size on screen.
        const zoom = Math.min(1.6, Math.max(0.8, 55 / cam.fov)), focus = crowdFocusOn();
        for (let o = 0; o < m; o++) {
          const code = order[o]!, p = drawn[code % 4096]!, d = Math.floor(code / 4096) / 20;
          let x = p.x, z = p.z, yaw = p.still ? p.yaw : p.yaw + p.turn, veil = gate.mixed ? p.turnW ?? 1 : 1;
          const y = p.y;
          if (focus && d < 16) {
            if (p.src >= 0 && crowdGive(p.src)) { x += given.x - S.x[p.src]!; z += given.z - S.z[p.src]!; yaw += given.turn; }
            veil *= crowdFocusFade(x, y, z, false, p.uid, p.scale);
            if (veil <= 0.01) continue;
          }
          let l = 0;
          while (l < 3 && (d >= CUTS[l]! * zoom || batches[l]!.n >= batches[l]!.cap)) l++;
          const B = batches[l]!;
          if (B.n >= B.cap) break;
          const k = p.still ? p.k : p.walk, R = G.ranges[k]![l]!, A = B.data, a = B.n++ * IA;
          A[a] = x; A[a + 1] = y; A[a + 2] = z; A[a + 3] = p.scale;
          A[a + 4] = yaw; A[a + 5] = p.seed; A[a + 6] = R.first; A[a + 7] = R.tris;
          A[a + 8] = k; A[a + 9] = ((p.travel / (p.gait * p.scale)) * Math.PI * 2 + p.seed * 6.28) % 6.2832; A[a + 10] = p.still ? 0 : Math.min(1, 0.4 + p.speed * 0.55); A[a + 11] = p.gain;
          A[a + 12] = Math.max(-0.6, Math.min(0.6, p.look)); A[a + 13] = veil; A[a + 14] = p.build; A[a + 15] = p.ka;
          // Light blocked by the people close by.
          if (l < 2 && look.occ > 0) {
            if (!((p.still ? p.sa >= 0 : p.sa > 0) && (frame + p.uid) % (p.still ? 120 : 10) !== 0)) {
              ox = oz = oa = 0; who = p;
              room.near(x, y, z, 1.8, shade); if (!p.still) movers.near(x, y, z, 1.8, shade);
              const len = Math.hypot(ox, oz) || 1, sa = Math.min(1, oa * 0.8);
              p.sx = ox / len; p.sz = oz / len; p.sa = p.still ? sa : Math.max(sa, 0.001);
            }
            A[a + 16] = p.sx; A[a + 17] = p.sz; A[a + 18] = p.sa;
          } else A[a + 16] = A[a + 17] = A[a + 18] = 0;
          A[a + 19] = screens[k]!;
          if (d < 35 && look.shadow > 0) {
            shadows.add(x, y, z, p.ka, 0.5, 0.5, look.shadow * veil);
            if (d < 25 && p.flat) shadows.add(x, y, z, p.ka, 0.26, 0.8, look.shadow * 0.8 * veil, 1);
          }
          st.visible++; st.perLod[l]!++; st.triangles += R.tris;
        }
        if (st.visible) tone.update();
        gate.end();
      }
      for (const B of batches) { B.flush(); if (B.n) st.draws++; }
      shadows.flush(); if (shadows.n) st.draws++;
      return nt;
    };

    const wU = wrap(inner, 'update'), wS = wrap(inner, 'stats'), draw0 = wU.below, stats0 = wS.below, sum: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [] };
    let gone = false;
    const update = (S: CrowdBuffer, f: CrowdRenderFrame) => {
      // Another layer may still wrap this one after it is disposed.
      if (gone) return draw0.call(inner, S, f);
      last = [S, f];
      const t0 = performance.now(), nt = draw(S, f);
      st.cpuMs += (performance.now() - t0 - st.cpuMs) * 0.1;
      if (!nt) return draw0.call(inner, S, f);
      const mix = gates.walk.h.mixing;
      for (let k = 0; k < nt; k++) if (!mix.size || !mix.has(S.uid[from[k]!]!)) S.fade[from[k]!] = 0;
      try { draw0.call(inner, S, f); } finally { for (let k = 0; k < nt; k++) S.fade[from[k]!] = hidden[k]!; }
    };
    wU.set(update);
    wS.set(() => {
      const s = stats0.call(inner);
      if (gone) return s;
      sum.visible = s.visible + st.visible; sum.draws = s.draws + st.draws; sum.triangles = s.triangles + st.triangles;
      sum.perLod = s.perLod.map((v, k) => v + (st.perLod[k] ?? 0) + (k === 2 ? st.perLod[3]! : 0));
      return sum;
    });
    const info = {
      /** null switches the layer off. */
      set(o: Partial<Look> | null) {
        on = !!o;
        if (o) { const n = { ...LOOK, ...o }; if (n.lively !== look.lively || n.extra !== look.extra) { reset(); settleT = 1.5; } look = n; apply(); }
        if (last) update(last[0], { ...last[1], dt: 0 });
      },
      /** Average milliseconds of this layer's own work per frame. */
      bench(n = 120) {
        if (!last) return 0;
        const t0 = performance.now();
        for (let i = 0; i < n; i++) draw(last[0], { ...last[1], time: last[1].time + i / 60, dt: 1 / 60 });
        return (performance.now() - t0) / n;
      },
      stats() {
        const roles: Record<string, number> = {};
        for (const p of drawn) { const r = p.still ? p.role : 'walk'; roles[r] = (roles[r] ?? 0) + 1; }
        return { ...st, area: here?.id, cpuMs: +st.cpuMs.toFixed(2), roles, added: extras.buf.count, floorMs: Math.round(scene.ms), floors: scene.version, lingering: lingering.length, held: live.filter((p) => p !== NONE && !p.shown).length, bodies: M.bodies.length, exposure: +tone.exposure.toFixed(2), geometryMB: +(G.bytes / 1048576).toFixed(1), textureMB: +(bytes / 1048576).toFixed(1) };
      },
    };
    const W = globalThis as { __nightwalk?: unknown };
    W.__nightwalk = info;
    return {
      expose() { if (st.visible) tone.update(); },
      dispose() {
        gone = true; last = null;
        wU.off(); wS.off();
        group.removeFromParent(); for (const B of batches) B.dispose(); shadows.dispose(); mat.dispose(); tex.dispose(); G.dispose();
        if (W.__nightwalk === info) delete W.__nightwalk;
      },
    };
  };
}

/** Stands in for someone not settled yet. */
const NONE = {} as Person;
