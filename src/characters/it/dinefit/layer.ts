/** Draws seated diners as closed 3D bodies built from generated people and posed at their tables, with their meals. */
import { crowdRelease, crowdSave, fixed, freeArray, freeMesh } from '../../../perf/mem/crowds/free';
import { dinerReader } from '../../../perf/mem/crowds/compact';
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { env } from '../../../render/lighting/shared';
import { BODY, CLIP, FLAG, MAX_ZONES, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../../../world/crowds/shared/contract';
import { served } from '../../../world/crowds/shared/served';
import { sharedContact } from '../../trial/perf/material';
import { watchPrograms } from '../../trial/r2/guard';
import { floodZone, isRace, isSpectator } from '../../trial/r2/select';
import { loadAtlas } from '../../trial/r2/textures';
import { ACTS, choose, decode, dining, eats, inflate, occupancy, placeAt, Places, retint, rnd, seatedAt, seatedClip, STRIDE, tableAt, type Body, type Manifest, type Menu, type Place, type Prop, type Terrace, type V3 } from './data';
import { thrift, thrifty } from '../dinegroup2';
import { leanBodies, lighterReady, reach as pixelReach } from '../dinegroup2/lighter';
import { dineLamp, LF } from '../dinelamp';
import { fitLink, type Directed } from './seam';
import { dineDepth, dineMaterial } from './shader';

export const PACK = 'characters/it-dinefit/dinefit3.pack.bin/';

export interface Look { gain: number; fill: number; contrast: number; sat: number; lamp: number; shape: number; key: number; ao: number; busy: number; motion: number; grey: number; fwd: number; food: number; portion: number; only: number; clock: number; sheen: number; bump: number; soft: number }
export const LOOK: Look = { gain: 1, fill: 0.8, contrast: 0.98, sat: 1.1, lamp: 0.45, shape: 0.5, key: 0.15, ao: 0.7, busy: 1, motion: 1, grey: 0, fwd: 0.02, food: 1.08, portion: 1.1, only: -1, clock: -1, sheen: 0.5, bump: 0.4, soft: 1 };

/** Left to lookdev's own crowd. */
const SKIP: Record<string, [number, number]> = { 'chinatown-sprint': [1200, 1500] };
const REACH = [8, 18, 34], MOST = [16, 70, 300, 600], FAR = 100, BUDGET = 130000, TOTAL = 280000, LEAST = 50000, CAST = 40, CAST_FAR = 22, IA0 = 36, OWN = 0x7e000000, TABLE = 0.745;
const SHARE = [0.5, 0.3, 0.2];
const DISH_REACH = [6, 14], DISH_MOST = [64, 180, 600], DISH_FAR = 60;
const NO_TERRACES: Terrace[] = [];
const MIX = [CLIP.eat, CLIP.eat, CLIP.eat, CLIP.eat, CLIP.eat, CLIP.drink, CLIP.sit, CLIP.sitphone];
const WHITE: V3 = [1, 1, 1];

interface Who { k: number; x: number; z: number; ph: number; scale: number; turn: number; bright: number; occ: number; table: number; lod: number; seen: number; tint: V3; girth: number; place: Place | null; dish: Prop | null; share: Prop | null; repeat: boolean; alt?: { k: number; tint: V3; dish: Prop | null } }

function table(data: Float32Array, per: 1 | 4) {
  const rows = Math.ceil(data.length / (1024 * per)), full = data.length === rows * 1024 * per ? data : new Float32Array(rows * 1024 * per);
  if (full !== data) full.set(data);
  const t = new THREE.DataTexture(full, 1024, rows, per === 4 ? THREE.RGBAFormat : THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

export async function loadLayer(ctx: WorldContext) {
  const M = await assetIO.tryJson<Manifest>(PACK + 'diners.json');
  if (!M || M.v !== 3) return null;
  const [bin, img] = await Promise.all([assetIO.read(PACK + 'diners.bin'), assetIO.read(PACK + 'diners.webp')]);
  const [raw, atlas] = await Promise.all([inflate(bin), loadAtlas(ctx.renderer, img, true, false)]);
  const D = decode(M, raw);
  freeArray(raw, 'dinefit');
  const packed = crowdRelease() && thrifty(ctx) ? dinerReader(D.verts, M.size) : null;
  const lean = thrifty(ctx) && await lighterReady().catch(() => false) ? leanBodies(M.bodies, D.verts, D.index, !!ctx.params?.manual, undefined, packed) : null;
  const verts = table(D.verts, 4), index = table(lean?.index ?? Float32Array.from(D.index), 1);
  const geoBytes = D.verts.byteLength + D.index.byteLength;
  if (crowdSave() && (!lean || packed)) {
    fixed(verts, 'dinefit');
    if (!lean) fixed(index, 'dinefit');
    if (verts.image.data === D.verts) { freeArray(D.index, 'dinefit'); D.verts = new Float32Array(0); D.index = new Uint32Array(0); } else freeMesh(D, 'dinefit');
  }
  const RW = 8, rigData = new Float32Array(M.bodies.length * RW * 4), zero: V3 = [0, 0, 0];
  M.bodies.forEach((B, k) => {
    const L = B.len ?? zero, A = B.arms ?? [zero, zero];
    rigData.set([...B.neck, Math.max(0, ACTS.indexOf(B.act)), ...B.hip, B.h, ...B.el[0], L[0], ...B.el[1], L[1], ...(B.mouth ?? B.neck), B.near ?? 0, ...A[0], L[2], ...A[1], 0], k * RW * 4);
  });
  const rig = new THREE.DataTexture(rigData, RW, M.bodies.length, THREE.RGBAFormat, THREE.FloatType);
  rig.needsUpdate = true;
  const zoneA = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4()), zoneB = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4(1, 0, 0, 0));
  const U = {
    dVerts: { value: verts }, dIndex: { value: index }, dRig: { value: rig }, dTex: { value: atlas.tex }, dTime: { value: 0 },
    dZoneA: { value: zoneA }, dZoneB: { value: zoneB }, tTune: { value: new THREE.Vector4(1, 0, 0.8, 0) },
    dLook: { value: new THREE.Vector4() }, dLook2: { value: new THREE.Vector4() }, dLook3: { value: new THREE.Vector4() },
  };
  let redraw = () => {};
  const lamp = dineLamp(ctx, M.halls ?? [], M.terraces ?? [], () => redraw()), IA = lamp ? IA0 + LF : IA0;
  const mat = dineMaterial(lamp ? { ...U, ...lamp.uniforms } : U, !!lamp), depth = dineDepth(U), none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const props = M.props ?? [], menus = new Map<Menu, Prop[]>();
  for (const p of props) (menus.get(p.kind) ?? menus.set(p.kind, []).get(p.kind)!).push(p);
  const serve = (m: Menu, uid: number, s: number) => { const l = menus.get(m); return l ? l[Math.floor(rnd(uid, s) * l.length)]! : null; };
  const places = new Places(M.halls ?? []);

  return (inner: CrowdRenderer) => {
    const group = new THREE.Group(); group.name = 'dinefit'; group.matrixAutoUpdate = false; group.userData.perfLayer = 'crowds';
    const kq = [0.5, 1, 1.5, 2][ctx.quality.level] ?? 1;
    const batch = (of: { lods: [number, number][] }[], l: number, cap: number, material: THREE.Material, name: string) => {
      const tris = Math.max(1, ...of.map((B) => B.lods[l]![1] / 3));
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
      geo.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: tris * 3 }, (_, i) => i), 1));
      const data = new Float32Array(cap * IA), attr = new THREE.InstancedInterleavedBuffer(data, IA, 1).setUsage(THREE.DynamicDrawUsage);
      ['dA', 'dB', 'dC', 'dD', 'dE', 'dF', 'dG', 'dH', 'dI', ...(lamp ? ['dJ', 'dK'] : [])].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(attr, 4, i * 4)));
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, material);
      mesh.name = name; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.receiveShadow = true;
      mesh.userData.perfLayer = 'crowds'; mesh.userData.bake = { exclude: true }; mesh.userData.noReflection = true;
      group.add(mesh);
      return { tris, cap, geo, data, attr, mesh, n: 0, most: 0 };
    };
    const levels = MOST.map((most, l) => batch(M.bodies, l, Math.ceil(most * kq), mat, `dinefit-${l}`));
    const avg = MOST.map((_, l) => M.bodies.reduce((s, B) => s + B.lods[l]![1] / 3, 0) / M.bodies.length), quota = [0, 0, 0];
    const dishes = DISH_MOST.map((most, l) => batch(props, l, Math.ceil(most * kq), mat, `dinefit-food-${l}`));
    // Outdoor diners near the camera cast sun shadows with their middle level, into the two nearest cascades.
    const caster = batch(M.bodies, 1, Math.ceil(CAST * kq), none, 'dinefit-shadow'), castSphere = (caster.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), CAST_FAR * 1.5));
    Object.assign(caster.mesh, { customDepthMaterial: depth, castShadow: true, receiveShadow: false, frustumCulled: true });
    caster.mesh.userData.shadowCascades = 2;
    caster.mesh.onBeforeRender = () => { caster.geo.instanceCount = 0; };
    caster.mesh.onAfterRender = () => { caster.geo.instanceCount = caster.n; };
    if (ctx.services?.get<{ pipeline?: { systems?: { name: string }[] } }>('render')?.pipeline?.systems?.some((x) => x.name === 'sun'))
      caster.mesh.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(caster.mesh);
    const batches = [...levels, ...dishes, caster], save = lean ? thrift(ctx, inner.object) : null;
    const contact = sharedContact(inner.object), BC = 400, bdata = new Float32Array(BC * 8);
    const bgeo = new THREE.InstancedBufferGeometry(), battr = new THREE.InstancedInterleavedBuffer(bdata, 8, 1).setUsage(THREE.DynamicDrawUsage);
    bgeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); bgeo.setIndex([0, 2, 1, 0, 3, 2]);
    bgeo.setAttribute('bPos', new THREE.InterleavedBufferAttribute(battr, 4, 0)); bgeo.setAttribute('bAux', new THREE.InterleavedBufferAttribute(battr, 4, 4));
    const blobs = contact ? new THREE.Mesh(bgeo, contact) : null;
    if (blobs) { blobs.frustumCulled = false; blobs.matrixAutoUpdate = false; blobs.renderOrder = -1; blobs.visible = false; blobs.userData.perfLayer = 'crowds'; group.add(blobs); }
    inner.object.add(group);

    const terraces = M.terraces ?? [];
    const seats = Float32Array.from(terraces.flatMap((t) => t.seats)), nSeats = seats.length / STRIDE;
    const CAP = 8192, taken = new Int32Array(CAP), kept = new Float32Array(CAP), order = new Float64Array(CAP + nSeats);
    const eaters = new Int32Array(CAP);
    const people = new Map<number, Who>(), verdict = new Map<number, boolean>(), apart = new Float32Array(M.bodies.length), laid = new Set<number>();
    const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.1), cam = new THREE.Vector3();
    const st = { figures: 0, added: 0, dishes: 0, triangles: 0, draws: 0, perLod: [0, 0, 0, 0], cpuMs: 0, failed: '' };
    let look = { ...LOOK }, on = true, frame = 0, last: [CrowdBuffer, CrowdRenderFrame] | null = null, others = 0;
    watchPrograms(levels.map((l) => l.mesh), (why) => { st.failed = why; on = false; console.warn('[dinefit] off:', why); });

    const dishFor = (B: Body, place: Place | null, uid: number) => {
      const menu = place?.menu ?? 'hawker', out = menu === 'dine' || menu === 'cafe';
      return !place ? null : eats(B.act) ? serve(B.act === 'bowl' && !out && !place.fit ? 'side' : menu, uid, 40)
        : !out ? serve(rnd(uid, 42) < 0.75 ? menu : place.fit ? 'drink' : 'side', uid, 40) : B.act !== 'sip' && rnd(uid, 42) < (place.fit ? 0.85 : 0.6) ? serve(menu, uid, 40) : serve('drink', uid, 40);
    };
    const cast = (uid: number, x: number, z: number, clip: number, body: number, tbl: number, place: Place | null): Who => {
      apart.fill(99); let occ = 0;
      for (const o of people.values()) {
        const d = Math.hypot(o.x - x, o.z - z);
        if (d < 1.8) occ += 1 - d / 1.8;
        if (d < apart[o.k]!) apart[o.k] = d;
      }
      // At small tables most people are eating.
      const k = look.only >= 0 ? look.only % M.bodies.length : choose(M.bodies, uid, place?.fit && rnd(uid, 41) < 0.6 ? CLIP.eat : clip, body === BODY.senior, apart), B = M.bodies[k]!;
      // A body seen nearby wears another shirt; so do a few others.
      const tint = B.shirt && (apart[k]! < 20 || rnd(uid, 30) < 0.15) ? retint(B.shirt, uid) : WHITE;
      const menu = place?.menu ?? 'hawker', out = menu === 'dine' || menu === 'cafe';
      const dish = dishFor(B, place, uid);
      const share = place && place.room > 0.2 ? (rnd(place.id, 43) < (out ? 0.8 : menu === 'satay' ? 0.2 : 0.45) ? serve(out ? 'feast' : 'share', place.id, 44) : rnd(place.id, 45) < 0.6 ? serve('extra', place.id, 44) : null) : null;
      const w: Who = { k, x, z, ph: rnd(uid, 1), scale: (body === BODY.child ? 0.95 : 1.04) + (rnd(uid, 2) - 0.5) * 0.1, turn: (rnd(uid, 3) - 0.5) * 0.2,
        bright: 0.9 + 0.18 * rnd(uid, 4),
        occ: Math.min(0.8, 0.2 + occ * 0.35), table: tbl, lod: -1, seen: frame, tint, girth: (rnd(uid, 5) - 0.4) * 0.16, place, dish, share, repeat: apart[k]! < 20 };
      people.set(uid, w);
      return w;
    };

    const seatPlace = (j: number): Place => {
      const o = j * STRIDE, h = seats[o + 3]!, r = seats[o + 8]!;
      return { x: seats[o]! - Math.sin(h) * r, z: seats[o + 2]! - Math.cos(h) * r, top: seats[o + 6]! + 0.005, cx: seats[o + 9]!, cz: seats[o + 10]!, id: 100000 + seats[o + 7]!, menu: 'dine', room: seats[o + 11]! };
    };

    const beside = (x: number, y: number, z: number, seat: number) => (served.tables.size ? placeAt(served.tables.values(), x, y, z, seat) : null);
    const link = fitLink(inner.object);
    const skippedAt = (x: number, y: number, z: number, f: CrowdRenderFrame) => {
      const track = isRace(f) ? ctx.race?.track : undefined, skip = track && SKIP[track.def.id];
      if (!skip) return false;
      const s = track!.project({ x, y, z }).s; return s >= skip[0] && s <= skip[1];
    };
    const seatWho = (j: number) => { const uid = OWN + j, o = j * STRIDE; return people.get(uid) ?? cast(uid, seats[o]!, seats[o + 2]!, MIX[Math.floor(rnd(uid, 20) * MIX.length)]!, rnd(uid, 21) < 0.12 ? BODY.senior : BODY.adult, seats[o + 6]!, seatPlace(j)); };
    /** Shirt and dish for a diner a director recast. */
    const recast = (w: Who, D: Directed, uid: number, place: Place | null) => {
      if (w.alt?.k !== D.body) {
        const B = M.bodies[D.body]!;
        w.alt = D.body === w.k && place === w.place ? { k: w.k, tint: w.tint, dish: w.dish }
          : { k: D.body, tint: B.shirt && (w.repeat || rnd(uid, 30) < 0.3) ? retint(B.shirt, uid) : WHITE, dish: dishFor(B, place, uid) };
      }
      return w.alt;
    };
    let zones = 1, lit = false;
    link.host = {
      bodies: M.bodies, props, terraces,
      seatUid: (j) => OWN + j,
      occupied(j, f) {
        const o = j * STRIDE, busy = occupancy(env.hours) * look.busy;
        return !!ctx.inCity && ctx.surfaceVisible !== false && !(rnd(seats[o + 7]!, 77) > busy * 1.15 || rnd(j, 78) > 0.85) && !skippedAt(seats[o]!, seats[o + 1]!, seats[o + 2]!, f);
      },
      takes(b, i, f) {
        if (i >= CAP || !seatedClip(b.clip[i]!) || b.flags[i]! & FLAG.umbrella) return false;
        const uid = b.uid[i]!, known = verdict.get(uid);
        if (known !== undefined) return known;
        const x = b.x[i]!, z = b.z[i]!;
        const near = () => { for (let k = 0; k < b.count; k++) if ((b.clip[k] === CLIP.eat || b.clip[k] === CLIP.drink) && Math.hypot(b.x[k]! - x, b.z[k]! - z) < 2.2) return true; return false; };
        return !(isRace(f) && isSpectator(b, i, floodZone(b))) && (dining(b, i, near) || (seatedAt(b, i) && !!beside(x, b.y[i]!, z, b.seat[i]!))) && !skippedAt(x, b.y[i]!, z, f);
      },
      worn: (uid, x, z, clip, body, tbl, y, seat) => { const w = people.get(uid) ?? cast(uid, x, z, clip, body, tbl, places.find(x, z) ?? beside(x, y, z, seat)); w.seen = frame; return w.k; },
      wornAt: (j) => { const w = seatWho(j); w.seen = frame; return w.k; },
      place: (x, z, y, seat) => places.find(x, z) ?? beside(x, y, z, seat),
      seatPlace,
      lay(k, x, y, z, a, s, zone) {
        const P = props[k];
        if (!P || look.food <= 0) return;
        sph.center.set(x, y, z);
        const d = sph.center.distanceTo(cam);
        if (d < DISH_FAR && (d < 3 || fr.intersectsSphere(sph))) lay(P, x, y, z, a, s * look.portion, d, zone < 0 ? MAX_ZONES - 1 : Math.min(zones - 1, zone), Math.min(1, (DISH_FAR - d) / 8));
      },
    };

    let nb = 0;
    const blob = (x: number, y: number, z: number, a: number, w: number, l: number, k: number) => {
      if (!blobs || nb >= BC) return;
      const e = nb++ * 8; bdata[e] = x; bdata[e + 1] = y; bdata[e + 2] = z; bdata[e + 3] = a; bdata[e + 4] = w; bdata[e + 5] = l; bdata[e + 6] = k;
    };
    const lay = (P: Prop, x: number, y: number, z: number, a: number, s: number, d: number, zone: number, fade: number) => {
      let l = d < DISH_REACH[0]! ? 0 : d < DISH_REACH[1]! ? 1 : 2;
      while (l < 2 && dishes[l]!.n >= dishes[l]!.cap) l++;
      const L = dishes[l]!;
      if (L.n >= L.cap) return;
      const [first, count] = P.lods[l]!, A = L.data, i = L.n++ * IA;
      A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = a;
      A[i + 4] = s; A[i + 5] = first; A[i + 6] = count / 3; A[i + 7] = -1;
      A[i + 11] = fade; A[i + 12] = zone; A[i + 14] = Math.min(0.99, look.food / 2);
      A[i + 20] = A[i + 21] = A[i + 22] = 1;
      if (lit) lamp!.put(A, i + IA0, x, z, zone < MAX_ZONES - 1);
      st.dishes++; st.triangles += count / 3;
      if (d < 14) blob(x, y - 0.008, z, a, 0.24 * s, 0.22 * s, 0.5);
    };

    const draw = (b: CrowdBuffer, f: CrowdRenderFrame) => {
      frame++;
      for (const L of batches) L.n = L.most = 0;
      const trim = save?.on && save.mesh ? lean : null, sharp = trim ? pixelReach(f.camera.fov, ctx.renderer.domElement.height) : 1;
      trim?.frame();
      st.figures = st.added = st.dishes = st.triangles = st.draws = 0; st.perLod.fill(0);
      let nt = 0; nb = 0;
      served.hidden.value = on && look.food > 0 ? 1 : 0;
      if (on) {
        const night = Math.min(1, Math.max(env.night, (0.2 - env.sunDir.y) / 0.2));
        U.tTune.value.set(look.gain, look.grey, look.fill, 0);
        U.dLook.value.set(look.contrast, look.sat, look.lamp * night, 1 / Math.max(1e-3, env.baseExposure));
        U.dLook2.value.set(look.shape, look.key, look.ao, 0); U.dLook3.value.set(look.sheen, look.bump, look.soft, 0);
        lit = !!lamp?.frame(env.night);
        U.dTime.value = look.clock >= 0 ? look.clock : f.time % 3600;
        f.camera.updateMatrixWorld();
        fr.setFromProjectionMatrix(m4.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse));
        cam.setFromMatrixPosition(f.camera.matrixWorld);
        const nz = (zones = Math.min(b.zones.length, MAX_ZONES - 1)), dir = link.director;
        for (let z = 0; z < nz; z++) { const Z = b.zones[z]!; zoneA[z]!.set(Z.r, Z.g, Z.b, Z.indoor); zoneB[z]!.x = Z.skyVis; }
        // Terraces sit under awnings.
        zoneA[MAX_ZONES - 1]!.set(0, 0, 0, 0); zoneB[MAX_ZONES - 1]!.x = 0.7;
        const race = isRace(f), flood = race ? floodZone(b) : 0, n = Math.min(b.count, CAP);
        const track = race ? ctx.race?.track : undefined, skip = track && SKIP[track.def.id];
        const skipped = (x: number, y: number, z: number) => { if (!skip) return false; const s = track!.project({ x, y, z }).s; return s >= skip[0] && s <= skip[1]; };
        let m = 0, ne = 0;
        for (let i = 0; i < n; i++) if (b.clip[i] === CLIP.eat || b.clip[i] === CLIP.drink) eaters[ne++] = i;
        const nearEater = (x: number, z: number) => { for (let j = 0; j < ne; j++) { const i = eaters[j]!; if (Math.abs(b.x[i]! - x) < 2.2 && Math.hypot(b.x[i]! - x, b.z[i]! - z) < 2.2) return true; } return false; };
        const offer = (key: number, x: number, y: number, z: number) => {
          sph.center.set(x, y + 0.7, z);
          const d = sph.center.distanceTo(cam);
          if (d < FAR && (d < 3 || fr.intersectsSphere(sph))) order[m++] = Math.floor(d * 50) * 65536 + key;
        };
        for (let i = 0; i < n; i++) {
          if (!seatedClip(b.clip[i]!) || b.fade[i]! <= 0.01 || b.flags[i]! & FLAG.umbrella) continue;
          const x = b.x[i]!, z = b.z[i]!;
          if (Math.abs(x - cam.x) > FAR || Math.abs(z - cam.z) > FAR) continue;
          const uid = b.uid[i]!;
          let ok = verdict.get(uid);
          if (ok === undefined) verdict.set(uid, (ok = !(race && isSpectator(b, i, flood)) && (dining(b, i, nearEater) || (seatedAt(b, i) && !!beside(x, b.y[i]!, z, b.seat[i]!))) && !skipped(x, b.y[i]!, z)));
          if (ok) offer(i, x, b.y[i]!, z);
        }
        const busy = occupancy(env.hours) * look.busy;
        let k0 = 0;
        for (const t of ctx.inCity && ctx.surfaceVisible !== false ? terraces : NO_TERRACES) {
          const cnt = t.seats.length / STRIDE;
          if (Math.hypot(t.x - cam.x, t.z - cam.z) < FAR + t.r) for (let j = k0; j < k0 + cnt; j++) {
            const o = j * STRIDE;
            // Tables fill together, leaving the odd chair empty.
            if ((rnd(seats[o + 7]!, 77) > busy * 1.15 || rnd(j, 78) > 0.85) && !dir?.seat(j)) continue;
            if (skip) { let ok = verdict.get(OWN + j); if (ok === undefined) verdict.set(OWN + j, (ok = !skipped(seats[o]!, seats[o + 1]!, seats[o + 2]!))); if (!ok) continue; }
            offer(CAP + j, seats[o]!, seats[o + 1]!, seats[o + 2]!);
          }
          k0 += cnt;
        }
        order.subarray(0, m).sort();
        // Share the crowd's triangle budget with whoever else is drawn.
        const budget = Math.max(LEAST * kq, Math.min(BUDGET * kq, TOTAL * kq - others)) + (dir ? dir.extra() * kq : 0);
        const casts = ctx.quality.shadows && night < 0.9;
        // Spend what is left over the coarsest level on the nearer diners, a share per level.
        const spare = Math.max(0, budget - m * (avg[3]! + 45));
        for (let l = 0; l < 3; l++) quota[l] = Math.min(levels[l]!.cap, Math.floor((spare * SHARE[l]!) / (avg[l]! - avg[3]!)));
        castSphere.center.copy(cam); laid.clear();
        for (let q = 0; q < m; q++) {
          const key = order[q]! % 65536, d = Math.floor(order[q]! / 65536) / 50, own = key >= CAP, j = key - CAP, o = j * STRIDE;
          const uid = own ? OWN + j : b.uid[key]!;
          const x = own ? seats[o]! : b.x[key]!, y = own ? seats[o + 1]! : b.y[key]!, z = own ? seats[o + 2]! : b.z[key]!;
          let w = people.get(uid);
          if (!w) w = own ? cast(uid, x, z, MIX[Math.floor(rnd(uid, 20) * MIX.length)]!, rnd(uid, 21) < 0.12 ? BODY.senior : BODY.adult, seats[o + 6]!, seatPlace(j))
            : cast(uid, x, z, b.clip[key]!, b.body[key]!, tableAt(x, z, b.seat[key]!), places.find(x, z) ?? beside(x, y, z, b.seat[key]!));
          const D = dir ? dir.who(uid) : null, k = D ? D.body : w.k, B = M.bodies[k]!;
          let l = 0;
          while (l < 3 && (d > REACH[l]! * (w.lod > l ? 0.92 : 1) || levels[l]!.n >= quota[l]!)) l++;
          const L = levels[l]!;
          if (L.n >= L.cap) break;
          w.lod = l; w.seen = frame;
          const [first, count] = trim ? trim.pick(k, l, d * sharp) : B.lods[l]!, A = L.data, a = L.n++ * IA, P = D?.place ?? w.place;
          const alt = D ? recast(w, D, uid, P) : w, dish = D?.dish !== undefined ? props[D.dish] ?? null : alt.dish, tint = alt.tint;
          const seat = own ? seats[o + 4]! : b.seat[key]!;
          // Eaters face their meal.
          const head = own ? seats[o + 3]! : P ? Math.atan2(x - P.x, z - P.z) : b.heading[key]!;
          // Diners whose hands stay off the table sit further back on the seat.
          const fwd = (own ? Math.max(0.04, Math.min(0.14, seats[o + 5]! - 0.12)) : P?.fit ? Math.max(look.fwd, Math.min(0.08, Math.hypot(P.x - x, P.z - z) - 0.44)) : look.fwd) - (B.act === 'rest' || B.act === 'fold' ? 0.04 : 0);
          if (P?.fit) w.table = P.top;
          const px = x - Math.sin(head) * fwd, pz = z - Math.cos(head) * fwd, face = head + w.turn * (B.len ? 0.5 : 1) + (D ? D.turn : 0) + Math.PI;
          A[a] = px; A[a + 1] = y; A[a + 2] = pz; A[a + 3] = face;
          A[a + 4] = w.scale; A[a + 5] = first; A[a + 6] = count / 3; A[a + 7] = k;
          const lift = Math.max(-0.15, Math.min(0.3, seat - M.seat * w.scale)), fade = own ? 1 : b.fade[key]!, zone = own ? MAX_ZONES - 1 : Math.min(nz - 1, b.zone[key]!);
          A[a + 8] = w.ph; A[a + 9] = lift;
          A[a + 10] = own || l > 1 ? 0 : Math.max(-0.5, Math.min(0.5, b.lookYaw[key]! * (B.len ? 0.3 : 0.6))); A[a + 11] = fade;
          A[a + 12] = zone; A[a + 13] = w.occ; A[a + 14] = Math.round(look.motion * 100) + w.bright / 2;
          A[a + 15] = Math.max(-0.12, Math.min(0.1, (w.table - lift) / w.scale - TABLE));
          // The meal, and where the hand finds it in body space.
          const c = Math.cos(face), s = Math.sin(face), top = P ? P.top : w.table, portion = look.portion * (P?.fit ?? 1);
          let dx = 0, dz = 0.46, dy = (top + 0.05 - lift) / w.scale;
          if (P) {
            const side = dish && (dish.kind === 'hawker' || dish.kind === 'satay') ? -0.05 * portion : dish && (dish.kind === 'street' || dish.kind === 'cafe') ? -0.03 * portion : 0;
            const ex = P.x + c * side - px, ez = P.z - s * side - pz;
            dx = Math.max(-0.12, Math.min(0.12, (ex * c - ez * s) / w.scale));
            dz = Math.max(0.34, Math.min(0.45, (ex * s + ez * c) / w.scale));
            dy = (top + (dish?.h ?? 0.05) * portion - lift) / w.scale;
            if (d < DISH_FAR && look.food > 0) {
              if (dish) lay(dish, P.x, y + top, P.z, head + Math.PI + (w.ph - 0.5) * 0.3, portion, d, zone, fade);
              if (w.share && !D?.bare && !laid.has(P.id)) {
                laid.add(P.id);
                const big = w.share.kind === 'extra' ? 1 : Math.min(portion, Math.max(0.7, (P.room - 0.1) / 0.15));
                lay(w.share, P.cx, y + top - (P.menu === 'satay' ? 0.025 : 0), P.cz, P.id * 1.7, big, d, zone, fade);
              }
            }
          }
          A[a + 16] = dx; A[a + 17] = dy; A[a + 18] = dz;
          A[a + 19] = 0;
          A[a + 20] = tint[0]; A[a + 21] = tint[1]; A[a + 22] = tint[2]; A[a + 23] = w.girth;
          for (let e = 24; e < IA0; e++) A[a + e] = 0;
          if (lit) lamp!.put(A, a + IA0, x, z, !!P && !P.fit && P.menu !== 'dine');
          if (D) dir!.drive(uid, A, a, d);
          if (casts && d < CAST_FAR && caster.n < caster.cap && fade > 0.5 && (own || (!(b.flags[key]! & FLAG.noShadow) && (b.zones[b.zone[key]!]?.indoor ?? 0) <= 0.7))) {
            const e = caster.n++ * IA;
            caster.data.set(A.subarray(a, a + IA), e);
            caster.data[e + 5] = B.lods[1]![0]; caster.data[e + 6] = B.lods[1]![1] / 3;
          }
          if (own) st.added++; else { taken[nt] = key; kept[nt++] = b.fade[key]!; }
          st.figures++; st.perLod[l]!++; st.triangles += count / 3;
          if (count > L.most) L.most = count;
          if (d < 30) blob(px - Math.sin(head) * 0.15, y, pz - Math.cos(head) * 0.15, head, 0.45, 0.55, 0.8 * Math.min(1, (30 - d) / 10));
        }
        dir?.lay();
        if ((frame & 255) === 0) { for (const [u, w] of people) if (frame - w.seen > 900) people.delete(u); if (verdict.size > 20000) verdict.clear(); }
      }
      for (const L of levels) L.geo.setDrawRange(0, trim ? L.most : Infinity);
      if (lean?.grew()) index.needsUpdate = true;
      for (const L of batches) {
        L.geo.instanceCount = L.n; L.mesh.visible = L.n > 0;
        if (L.n) { L.attr.clearUpdateRanges(); L.attr.addUpdateRange(0, L.n * IA); L.attr.needsUpdate = true; if (L !== caster) st.draws++; }
      }
      if (blobs) { bgeo.instanceCount = nb; blobs.visible = nb > 0; if (nb) { battr.clearUpdateRanges(); battr.addUpdateRange(0, nb * 8); battr.needsUpdate = true; st.draws++; } }
      return nt;
    };

    const wU = wrap(inner, 'update'), wS = wrap(inner, 'stats'), draw0 = wU.below, stats0 = wS.below, sum: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [] };
    let gone = false;
    const update = (b: CrowdBuffer, f: CrowdRenderFrame) => {
      // Another layer may still wrap this one after it is disposed.
      if (gone) return draw0.call(inner, b, f);
      last = [b, f];
      const dir = on ? link.director : null;
      dir?.begin(b, f);
      try {
        const t0 = performance.now(), nt = draw(b, f);
        st.cpuMs += (performance.now() - t0 - st.cpuMs) * 0.1;
        for (let k = 0; k < nt; k++) b.fade[taken[k]!] = 0;
        try { draw0.call(inner, b, f); } finally { for (let k = 0; k < nt; k++) b.fade[taken[k]!] = kept[k]!; }
      } finally { dir?.end(b); }
      if (on) {
        // Follow rises at once and falls only when they are clear, so levels hold still.
        const o = stats0.call(inner).triangles;
        if (o > others || o < others - 12000 * kq) others = o;
      }
    };
    wU.set(update);
    wS.set(() => {
      const s = stats0.call(inner);
      if (gone) return s;
      sum.visible = s.visible + st.figures; sum.draws = s.draws + st.draws; sum.triangles = s.triangles + st.triangles;
      sum.perLod = s.perLod.map((v, k) => v + (st.perLod[k] ?? 0));
      return sum;
    });
    const info = {
      /** null switches the layer off. */
      set(o: Partial<Look> | null) {
        on = !!o && !st.failed;
        if (o) { if ((o.only ?? -1) !== look.only) people.clear(); look = { ...LOOK, ...o }; }
        // Twice, so the budget knows what the rest of the crowd draws.
        others = 0;
        if (last) { update(last[0], { ...last[1], dt: 0 }); if (on) update(last[0], { ...last[1], dt: 0 }); }
      },
      stats: () => ({ ...st, cpuMs: +st.cpuMs.toFixed(2), bodies: M.bodies.length, seats: nSeats, tables: served.tables.size, textureMB: +(atlas.bytes / 1048576).toFixed(1), geometryMB: +(geoBytes / 1048576).toFixed(1) }),
      terraces: () => terraces,
    };
    redraw = () => { if (last) update(last[0], { ...last[1], dt: 0 }); };
    const G = globalThis as { __dinefit?: unknown };
    G.__dinefit = info;
    return {
      dispose() {
        gone = true; last = null; lamp?.dispose(); link.host = null; served.hidden.value = 0;
        wU.off(); wS.off();
        group.removeFromParent();
        for (const L of batches) L.geo.dispose();
        for (const r of [bgeo, mat, depth, none, verts, index, rig, atlas.tex]) r.dispose();
        if (G.__dinefit === info) delete G.__dinefit;
      },
    };
  };
}
