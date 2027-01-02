/** Draws the standing spectators of a dusk or night race as skinned 3D bodies lit by the lamps around them. */
import { bc3 } from '../../../../perf/mem/crowds/formats';
import { fixed, freeArray, freePack } from '../../../../perf/mem/crowds/free';
import { wrap } from '../../../../core/wrap';
import * as THREE from 'three';
import { assetIO, AssetPack, fetchAssetUrl } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { env, frameTargets } from '../../../../render/lighting/shared';
import { duskLive } from '../../../../render/lighting/step/dusk-live/api';
import type { Mip } from '../../../../world/landmarks/_kit/texpack/bc';
import { BODY, isLocomotion, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../../../../world/crowds/shared/contract';
import { kidScale } from '../../../kit/kids';
import { resize, type Img } from '../../../runtime/image';
import { chainBytes, fitSize } from '../../../trial/perf/blocks';
import type { PackJob } from '../../../trial/perf/pack.worker';
import { seated, supported, WANT, want } from '../../../trial/r2/cast';
import { floodZone, isRace, isSpectator } from '../../../trial/r2/select';
import lapMotion from '../motion/hook';
import type { Seen } from '../motion/front';
import { Batch, IA, store } from './batch';
import { loadFit, shrink } from './bodies';
import { crowdSim, Extras } from './extras';
import { LocalLight, LS } from './light';
import { crowdMaterial, HELD, lookUniforms } from './material';
import { allot, ATLAS_BYTES, BUDGET, Caster, Cover, LIMIT, LODS, PLACE, RESERVED, rnd, setFor, TRIS, zoneAt, type LapManifest, type Place } from './plan';
import { FootShade, HeldLights } from './props';

export const PACK = 'characters/it-tracknight/tracknight.pack.bin';

async function open(src: string): Promise<AssetPack | null> {
  if (/^https?:/.test(src)) {
    const r = await fetchAssetUrl(src);
    if (!r.ok) throw new Error(`${r.status} ${src}`);
    return AssetPack.fromBuffer(await r.arrayBuffer(), src);
  }
  return (await assetIO.has(PACK).catch(() => false)) ? assetIO.pack(PACK, { mode: 'whole' }) : null;
}

function compress(job: PackJob): Promise<Mip[]> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('../../../trial/perf/pack.worker.ts', import.meta.url), { type: 'module' });
    const end = () => { clearTimeout(late); w.terminate(); };
    const late = setTimeout(() => { end(); no(new Error('compression timed out')); }, 20000);
    w.onmessage = (e) => { end(); if (e.data.mips) ok(e.data.mips); else no(new Error(e.data.error)); };
    w.onerror = (e) => { end(); no(new Error(e.message)); };
    w.postMessage(job, [job.img.data.buffer as ArrayBuffer]);
  });
}

async function atlasFor(r: THREE.WebGLRenderer, src: Img) {
  const bc = r.extensions.has('WEBGL_compressed_texture_s3tc') && r.extensions.has('WEBGL_compressed_texture_s3tc_srgb');
  const most = (ATLAS_BYTES * 3) / 4 / (bc ? 1 : 4);
  let img: Img = resize(src, ...fitSize(src.w, src.h, Math.min(1, Math.sqrt(most / (src.w * src.h)))));
  let mips = bc ? await compress({ img: { ...img, data: img.data.slice() }, kind: 'albedo', scale: 1 }).catch(() => null) : null;
  let tex: THREE.Texture, bytes: number;
  if (mips) {
    ({ tex, mips } = bc3(mips));
    tex.generateMipmaps = false; bytes = mips.reduce((s, m) => s + m.data.byteLength, 0);
  } else {
    img = shrink(img, (ATLAS_BYTES * 3) / 16);
    tex = new THREE.DataTexture(img.data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.generateMipmaps = true; bytes = chainBytes(img.w, img.h, 4);
  }
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
  if (mips) { freeArray(img.data, 'tracknight'); freeArray(src.data, 'tracknight'); }
  return { tex: fixed(tex, 'tracknight'), bytes };
}

interface Person { k: number; uid: number; scale: number; turn: number; seed: number; gain: number; lod: number; cover: number; tx: number; tz: number; L: Float32Array; stamp: string; hold: string; colour: number;
  tall: number; torch: number; s: Seen | null; rec: Float32Array; recLod: number }

/** Seconds between layouts of the crowd while driving. */
const RELAYOUT = 0.1;

/** Loads the bodies for this race. Null when the pack has none for it. */
export async function loadCrowd(ctx: WorldContext, race: RaceSession, src: string) {
  const pk = await open(src);
  if (!pk) return null;
  const man: LapManifest = await pk.json('lap.json'), track = race.track.def.id;
  const S = setFor(man, track, ctx.env.timeOfDay);
  if (!S) return null;
  const P: Place = { ...PLACE, ...S.place };
  const hook = lapMotion(ctx);
  try {
    const { img, bodies } = await loadFit((f) => pk.read(f), S.fit, hook);
    if (!bodies.length) throw new Error('no bodies loaded');
    hook.commit();
    freePack(pk, 'tracknight');
    const A = await atlasFor(ctx.renderer, img), G = store(bodies), U = lookUniforms();
    const mat = crowdMaterial(A.tex, hook, { ...G.uniforms, ...U });
    const pm = hook.bank.uniforms.pmTex.value?.image as { data?: Uint16Array } | undefined;
    if (hook.bank.uniforms.pmTex.value) fixed(hook.bank.uniforms.pmTex.value, 'tracknight');
    const light = new LocalLight(P, track === 'supertree-loop');
    // Where each body grips a held light.
    const grips = bodies.map((b) => {
      const B = hook.bank.bodies[b.motion]!, a = B.arms[0], ax = a.wr.clone().sub(a.el).normalize();
      if (b.pose === 'film') return { at: a.wr.clone().add(B.arms[1].wr).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.07, 0.05)), ax };
      return { at: a.wr.clone().addScaledVector(ax, 0.09), ax };
    });

    return (inner: CrowdRenderer) => {
      const q = ctx.params.raw, cuts = man.lods?.length === LODS.length ? man.lods : LODS, limit = man.limit ?? LIMIT, force = q.has('hostForce') ? Number(q.get('hostForce')) : -1;
      const budget = Number(q.get('tnTris') ?? BUDGET * ([0.5, 1, 1.6, 2.2][ctx.quality.level] ?? 1));
      const CAP = 3072, group = new THREE.Group(); group.name = 'tracknight-crowd'; group.userData.perfLayer = 'crowds';
      const batches = TRIS.map((_, l) => new Batch(Math.max(...G.ranges.map((r) => r[l]!.tris)), l === 3 ? CAP : Math.min(CAP, Math.ceil(budget / Math.max(1, Math.min(...G.ranges.map((r) => r[l]!.tris))))), mat, `tracknight-crowd-${l}`));
      const held = new HeldLights(512, hook.uniforms, hook.glsl), shade = new FootShade(600);
      for (const B of batches) group.add(B.mesh);
      group.add(held.mesh, shade.mesh);
      inner.object.add(group);

      const caster = new Caster(bodies), people = new Map<number, Person | null>();
      const sim = crowdSim(ctx), extras = sim ? new Extras(ctx, sim, false, true) : null;
      const span = RESERVED[track];
      const base = { ...P };
      const info = {
        name: man.name ?? src, on: true, bodies: bodies.length, visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0], cpuMs: 0, added: 0, leaning: 0, holding: 0,
        textureMB: +((A.bytes + (pm?.data?.byteLength ?? 0)) / 1048576).toFixed(1), geometryMB: +(G.bytes / 1048576).toFixed(1),
        place: P, /** Pins the motion clock when >= 0. */ time: -1, exposure: 1,
        setEnabled(on: boolean) { info.on = on; redraw(); },
        /** Overrides parts of the look; no argument restores it. */
        tune(o: Partial<Place> = {}) { Object.assign(P, base, o); for (const p of people.values()) if (p) { p.stamp = '?'; p.recLod = -1; carry(p); } redraw(); },
        sample: () => [...people.values()].filter((p) => p && p.lod >= 0).slice(0, 400).map((p) => [...p!.L].map((v) => +v.toFixed(3))),
      };
      const redraw = () => { if (last) for (let i = 0; i < 2; i++) update(last[0], { ...last[1], dt: 0 }); };

      const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.4);
      const order = new Float64Array(CAP), taken = new Int32Array(CAP), hidden = new Float32Array(CAP), dist = new Float32Array(CAP), hid = new Float32Array(CAP), was = new Int8Array(CAP), got = new Uint8Array(CAP), edge = new Uint8Array(CAP);
      const who: (Person | undefined)[] = new Array(CAP), slot = new Int32Array(CAP), ids = new Int32Array(CAP);
      // Who stood in each slot of the live buffer when the crowd was last laid out.
      const memo: (Person | null | undefined)[] = new Array(CAP), memoId = new Float64Array(CAP).fill(-1), laidId = new Float64Array(CAP).fill(-1);
      const cover = new Cover(), foot = new THREE.Vector3(), head = new THREE.Vector3(), tmp = new Float32Array(LS);
      const eye = new THREE.Vector3(1e9, 0, 0), aim = new THREE.Vector3(), dir = new THREE.Vector3();
      let last: [CrowdBuffer, CrowdRenderFrame] | null = null, since = 1e9, laid = -1, drawn = 0, idle = false, settle = 0;

      const carry = (p: Person) => {
        const B = bodies[p.k]!, r = rnd(p.uid, 31);
        p.hold = ''; p.colour = 0;
        if (B.pose === 'film' || hook.bank.carry(B.motion, 'snap') < 0) return;
        if (r < P.sticks && !B.senior) { p.hold = 'stick'; p.colour = 1 + Math.floor(rnd(p.uid, 32) * (HELD.length - 1)); }
        else if (r > 1 - P.phones) p.hold = 'snap';
      };

      const make = (b: CrowdBuffer, i: number, flood: number, added: boolean): Person | null => {
        const uid = b.uid[i]!, x = b.x[i]!, y = b.y[i]!, z = b.z[i]!;
        if ((!added && !isSpectator(b, i, flood)) || seated(b, i)) return null;
        const r = race.track.project({ x, y, z });
        if (span && r.s >= span[0] && r.s <= span[1]) return null;
        const short = b.body[i] === BODY.child;
        const k = caster.pick(uid, x, z, { senior: b.body[i] === BODY.senior, short, zone: zoneAt(S, r.s), film: want(b, i) === WANT.film });
        if (k < 0) return null;
        const B = bodies[k]!;
        let tx = r.center.x - x, tz = r.center.z - z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        // Most turn partway toward the oncoming race.
        const yaw = b.heading[i]!, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        const toward = Math.atan2(-(fx * 0.6 - r.tangent.x * 0.5), -(fz * 0.6 - r.tangent.z * 0.5));
        const facing = fx * tx + fz * tz > 0.5;
        const lean = facing ? Math.atan2(Math.sin(toward - yaw), Math.cos(toward - yaw)) * rnd(uid, 2) : 0;
        const p: Person = { k, uid, scale: short ? kidScale(rnd(uid, 21), B.h) : 0.95 + 0.1 * rnd(uid, 3), turn: lean + (rnd(uid, 1) - 0.5) * 0.5,
          seed: rnd(uid, 4), gain: 0.88 + 0.24 * rnd(uid, 5), lod: -1, cover: 0, tx, tz, L: new Float32Array(LS), stamp: '?', hold: '', colour: 0,
          tall: 0, torch: rnd(uid, 33), s: null, rec: new Float32Array(IA), recLod: -1 };
        p.tall = B.h * p.scale;
        carry(p);
        return p;
      };

      const expose = () => {
        // The dusk stage works in units of the base exposure; elsewhere follow the measured exposure.
        const b0 = Math.max(env.baseExposure || 1, 1e-3), e = duskLive.weight > 0 ? b0 : Math.max(frameTargets.exposure || b0, 1e-3);
        info.exposure = e;
        U.tnLook.value.set(P.gain, P.saturation, P.contrast, 1 / e);
        const sl = Math.hypot(env.sunDir.x, env.sunDir.z) || 1;
        U.tnShape.value.set(P.rim, P.fall, env.sunDir.x / sl, env.sunDir.z / sl);
        U.tnSky.value.fromArray(P.sky); U.tnGround.value.fromArray(P.ground);
        held.uniforms.hGain!.value = 1 / e;
      };

      const usable = (b: CrowdBuffer, i: number) => b.fade[i]! > 0.01 && !isLocomotion(b.clip[i]!) && supported(b, i) && !seated(b, i);
      const find = (b: CrowdBuffer, i: number, flood: number) => {
        const uid = b.uid[i]!;
        if (memoId[i] === uid) return memo[i]!;
        let p = people.get(uid);
        if (p === undefined) people.set(uid, (p = make(b, i, flood, false)));
        memoId[i] = uid; memo[i] = p;
        return p;
      };
      let nt = 0;
      const hide = (b: CrowdBuffer) => {
        nt = 0;
        const flood = floodZone(b);
        for (let i = 0, n = Math.min(b.count, CAP); i < n; i++) {
          if (!usable(b, i) || !find(b, i, flood)) continue;
          taken[nt] = i; hidden[nt++] = b.fade[i]!;
        }
      };

      const clear = () => {
        for (const B of batches) B.n = 0;
        held.n = shade.n = 0;
        info.visible = info.draws = info.triangles = info.added = info.holding = 0; info.perLod.fill(0);
      };
      const flush = () => {
        for (const B of batches) { B.flush(); if (B.n) info.draws++; }
        held.flush(); shade.flush();
        info.draws += (held.n ? 1 : 0) + (shade.n ? 1 : 0);
        info.triangles += held.n * 14 + shade.n * 2;
      };

      /** Chooses who is drawn and at what detail, and fills the instance buffers. */
      const layout = (live: CrowdBuffer, f: CrowdRenderFrame, dt: number, jump: boolean) => {
        clear(); nt = 0;
        const cam = f.camera, e = cam.position, flood = floodZone(live);
        frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        if (people.size > 12000) { people.clear(); caster.clear(); memoId.fill(-1); }
        let m = 0, seen = 0;
        // While driving the layout lasts a few frames, so keep a margin around the view.
        const take = (b: CrowdBuffer, i: number, j: number) => {
          const dx = b.x[i]! - e.x, dy = b.y[i]! + 0.9 - e.y, dz = b.z[i]! - e.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (m >= CAP || d >= limit) return;
          let edge = 0;
          if (d >= 4) {
            ball.center.set(b.x[i]!, b.y[i]! + 0.9, b.z[i]!); ball.radius = 1.4;
            if (!frustum.intersectsSphere(ball)) {
              ball.radius = 2.5 + d * 0.04;
              if (jump || !frustum.intersectsSphere(ball)) return;
              edge = 1;
            }
          }
          if (!edge) seen++;
          order[m++] = (Math.floor(d * 20) * 8192 + j) * 2 + edge;
        };
        laid = Math.min(live.count, CAP);
        for (let i = 0; i < laid; i++) {
          laidId[i] = live.uid[i]!;
          if (!usable(live, i) || !find(live, i, flood)) continue;
          taken[nt] = i; hidden[nt++] = live.fade[i]!;
          take(live, i, i);
        }
        const X = extras?.update(P.extra, e.x, e.z, Math.max(0, Math.min(900, (budget * 0.8) / TRIS[3]! - seen)), jump, dt);
        if (X) for (let i = 0; i < X.count; i++) take(X, i, CAP + i);
        order.subarray(0, m).sort();
        cover.clear();
        const ease = jump ? 1 : Math.min(1, dt * 6);
        for (let o = 0; o < m; o++) {
          const key = Math.floor(order[o]! / 2), j = key % 8192, b = j < CAP ? live : X!, i = j % CAP, d = Math.floor(key / 8192) / 20;
          edge[o] = order[o]! % 2;
          let p = j < CAP ? memo[i]! : people.get(b.uid[i]!);
          if (p === undefined) people.set(b.uid[i]!, (p = make(b, i, flood, true)));
          slot[o] = j; who[o] = p ?? undefined; dist[o] = d;
          if (!p) { got[o] = 3; hid[o] = 1; was[o] = -1; continue; }
          let c = 0;
          if (d > 2 && !edge[o]) {
            const h = p.tall;
            foot.set(b.x[i]!, b.y[i]! + 0.1, b.z[i]!).applyMatrix4(M4); head.set(b.x[i]!, b.y[i]! + h, b.z[i]!).applyMatrix4(M4);
            const tall = Math.abs(head.y - foot.y) / 2, wide = ((tall * 0.5) / Math.max(0.3, h - 0.1)) / cam.aspect / 2, cx = (foot.x + head.x) / 4 + 0.5;
            c = cover.add(cx - wide, Math.min(foot.y, head.y) / 2 + 0.5, cx + wide, Math.max(foot.y, head.y) / 2 + 0.5);
          }
          if (!edge[o]) p.cover = p.lod < 0 ? c : p.cover + (c - p.cover) * ease;
          hid[o] = p.cover; was[o] = p.lod;
          // Those in the margin take a small share of the budget.
          if (edge[o]) { dist[o] = d * 1.5 + 10; hid[o] = 1; }
        }
        allot(m, dist, hid, was, cuts, (o, l) => { const p = who[o]; return p ? G.ranges[p.k]![l]!.tris : 0; }, got, budget);
        for (let o = 0; o < m; o++) if (edge[o]) dist[o] = Math.floor(order[o]! / 16384) / 20;
        hook.bank.uniforms.pmLively.value = P.lively;
        hook.begin(dt);
        for (let o = 0; o < m; o++) {
          const p = who[o];
          if (!p) { ids[o] = -1; continue; }
          const j = slot[o]!, b = j < CAP ? live : X!, i = j % CAP;
          ids[o] = hook.place(bodies[p.k]!.motion, b, i, b.x[i]!, b.y[i]!, b.z[i]!, b.heading[i]! + p.turn, p.scale, p.hold, p.s);
          p.s = ids[o]! < 0 ? null : hook.seen(ids[o]!);
        }
        // A camera at rest has time to finish what was put off.
        hook.settle(jump || e.distanceToSquared(eye) < 0.01);
        info.leaning = hook.roster.count;
        light.sync();
        let relight = jump ? 1e9 : Math.max(60, Math.round(dt * 3600));
        for (let o = 0; o < m; o++) {
          const id = ids[o]!;
          if (id < 0) continue;
          const j = slot[o]!, p = who[o]!, s = hook.seen(id), x = s.x, y = s.y, z = s.z, yaw = s.face - Math.PI;
          let l = got[o]!;
          while (l < 3 && batches[l]!.n >= batches[l]!.cap) l++;
          p.lod = l;
          const B = batches[l]!, R = G.ranges[p.k]![l]!;
          const sx = s.stand ? s.stand.x : x, sz = s.stand ? s.stand.z : z;
          if (p.stamp !== light.stamp && (p.stamp === '?' || relight-- > 0)) {
            // Light already known is kept when the spot leaves the lit window.
            if (light.sample(sx, y, sz, p.tx, p.tz, tmp) || p.stamp === '?') { p.L.set(tmp); p.recLod = -1; }
            p.stamp = light.stamp;
          }
          const D = p.rec, L = p.L, g = grips[p.k]!;
          const lit = P.shine > 0 && (p.hold !== '' || bodies[p.k]!.pose === 'film') && dist[o]! < 120;
          const glow = lit ? P.shine * (p.colour ? 0.8 : 0.7) : 0;
          if (p.recLod !== l || D[0] !== Math.fround(x) || D[1] !== Math.fround(y) || D[2] !== Math.fround(z) || D[4] !== Math.fround(yaw)) {
            p.recLod = l;
            D[0] = x; D[1] = y; D[2] = z; D[3] = p.scale;
            D[4] = yaw; D[5] = p.seed; D[6] = R.first; D[7] = R.tris;
            D[9] = p.gain; D[10] = p.colour; D[11] = g.at.x;
            D[12] = L[0]!; D[13] = L[1]!; D[14] = L[2]!;
            D[16] = L[3]!; D[17] = L[4]!; D[18] = L[5]!; D[19] = g.at.y;
            D[20] = L[6]!; D[21] = L[7]!; D[22] = L[8]!; D[23] = 0;
            D[24] = L[9]!; D[25] = L[10]!; D[26] = L[11]!; D[27] = g.at.z;
          }
          D[8] = id; D[15] = glow;
          B.data.set(D, B.n++ * IA);
          if (lit) { held.add(x, y, z, p.scale, id, yaw, p.colour, g.at, g.ax, P.shine * (p.colour ? 2.5 : 4) * (0.7 + 0.6 * p.seed), p.torch < P.torch ? 1 : 0); info.holding++; }
          if (dist[o]! < 70) {
            const k = L[1]!, hl = Math.hypot(L[3]!, L[5]!) || 1;
            shade.add(sx, y, sz, -L[3]! / hl, -L[5]! / hl, 0.5 + Math.min(0.6, k), 0.45 + Math.min(0.25, k * 0.3));
          }
          if (j >= CAP) info.added++;
          info.visible++; info.perLod[l]!++; info.triangles += R.tris;
        }
        drawn = m;
        held.uniforms.hPx!.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(360, ctx.renderer.domElement.height);
        expose();
        flush();
      };

      const draw = (live: CrowdBuffer, f: CrowdRenderFrame) => {
        if (!info.on || !isRace(f)) {
          if (!idle) { clear(); flush(); laid = -1; idle = true; }
          return 0;
        }
        const cam = f.camera, e = cam.position;
        cam.updateMatrixWorld();
        const E = cam.matrixWorld.elements;
        dir.set(-E[8]!, -E[9]!, -E[10]!);
        const moved = e.distanceToSquared(eye), turned = dir.dot(aim);
        const jump = laid < 0 || !(f.dt > 0 && f.dt < 0.5) || moved > 15 * 15 || turned < 0.8;
        since += f.dt;
        hook.tick(info.time >= 0 ? info.time : f.time, ctx, force);
        // Spectators stand still, so who is drawn changes only a few times a second.
        // The simulation fills in over the frames after a jump.
        if (jump) settle = 20;
        const now = jump || (settle > 0 && settle-- % 5 === 0);
        if (now || since >= RELAYOUT || moved > 6 * 6 || turned < 0.998) {
          layout(live, f, jump ? 0 : since, now);
          eye.copy(e); aim.copy(dir); since = 0; idle = false;
        } else {
          let same = Math.min(live.count, CAP) === laid;
          for (let i = 0; same && i < laid; i += 16) same = laidId[i] === live.uid[i];
          for (let k = 0; same && k < nt; k++) { const i = taken[k]!; same = laidId[i] === live.uid[i]; hidden[k] = live.fade[i]!; }
          if (!same) { hide(live); since = RELAYOUT; }
        }
        if (drawn) hook.solve();
        return nt;
      };

      const wU = wrap(inner, 'update'), wS = wrap(inner, 'stats'), draw0 = wU.below, stats0 = wS.below, sum: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [] };
      let gone = false;
      const update = (b: CrowdBuffer, f: CrowdRenderFrame) => {
        // A layer that wrapped the renderer after this one may still call through.
        if (gone) { draw0.call(inner, b, f); return; }
        last = [b, f];
        const t0 = performance.now(), n = draw(b, f);
        info.cpuMs += (performance.now() - t0 - info.cpuMs) * 0.1;
        for (let k = 0; k < n; k++) b.fade[taken[k]!] = 0;
        try { draw0.call(inner, b, f); } finally { for (let k = 0; k < n; k++) b.fade[taken[k]!] = hidden[k]!; }
      };
      wU.set(update);
      wS.set(() => {
        const s = stats0.call(inner);
        if (gone) return s;
        sum.visible = s.visible + info.visible; sum.draws = s.draws + info.draws; sum.triangles = s.triangles + info.triangles;
        sum.perLod = s.perLod.map((v, k) => v + (k === 2 ? info.perLod[2]! + info.perLod[3]! : info.perLod[k] ?? 0));
        return sum;
      });
      const W = globalThis as { __tracknight?: unknown };
      W.__tracknight = info;
      return {
        expose() { if (info.visible) expose(); },
        dispose() {
          gone = true; last = null;
          wU.off(); wS.off();
          group.removeFromParent(); for (const B of batches) B.dispose();
          held.dispose(); shade.dispose(); mat.dispose(); A.tex.dispose(); G.dispose(); hook.dispose();
          if (W.__tracknight === info) delete W.__tracknight;
        },
      };
    };
  } catch (e) { hook.dispose(); throw e; }
}
