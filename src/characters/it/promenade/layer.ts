/** Draws the visitors on the Marina Bay promenade at night as fitted 3D bodies in candid poses. */
import { bc3 } from '../../../perf/mem/crowds/formats';
import { fixed, freeArray, freePack } from '../../../perf/mem/crowds/free';
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { BODY, CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../../../world/crowds/shared/contract';
import { crowdHosts } from '../../../world/crowds/sim/host';
import { WATER } from '../../../world/crowds/sim/raster';
import { kidScale } from '../../kit/kids';
import { gates } from '../duskgap/gate';
import { decodeImage, type Img } from '../../runtime/image';
import type { PackJob } from '../../trial/perf/pack.worker';
import { audienceBodies, prepareAudience } from '../audience/layer';
import { promenadeFooting } from '../nightfoot/promenade';
import { Batch, IA, Shadows, store } from './batch';
import { Caster, rnd, stage, takes, walking, type Ground, type Role } from './cast';
import { load, type Manifest } from './data';
import { Extras } from './extras';
import { promenadeMaterial, bodyLight, shadowMaterial } from './material';
import { Tone, type PostLike } from './tone';

export const PACK = 'characters/it-promenade/promenade.pack.bin';

export interface Look {
  low: number; high: number; mid: number; shape: number;
  tint: number; bay: number; bounce: number; debug: number;
  sat: number; tame: number; rim: number; contrast: number;
  lively: number; shadow: number; extra: number;
}
export const LOOK: Look = { low: 0.26, high: 0.85, mid: 1.2, shape: 0.8, tint: 0.6, bay: 0.1, bounce: 0.15, debug: 0, sat: 0.95, tame: 1.0, rim: 0.3, contrast: 1.05, lively: 1, shadow: 0.65, extra: 0.5 };

interface Person { k: number; walk: number; still: boolean; x: number; z: number; ox: number; oz: number; yaw: number; scale: number; seed: number; gain: number; gait: number; role: Role; seen: number; with?: Person[]; y: number; fade: number }

const LIMIT = 120, CUTS = [11, 24, 50], CAPS = [36, 110, 300, 1500];

function groundOf(ctx: WorldContext): Ground {
  const city = () => crowdHosts.get(ctx)?.sim.city ?? null;
  return {
    edge(x, z, dx, dz) {
      const c = city();
      if (!c || !c.free(x, z)) return -1;
      for (let d = 0.25; d < 3; d += 0.25) {
        if (c.free(x + dx * d, z + dz * d)) continue;
        // Only the water's edge has a rail to lean on.
        for (let e = 0; e < 4; e += 0.5) if (c.cell(x + dx * (d + e), z + dz * (d + e)) === WATER) return d;
        return -1;
      }
      return -1;
    },
    free(x, y, z) {
      const c = city();
      return !!c && c.free(x, z) && Math.abs(c.floor(x, z) - y) < 0.15 && !crowdHosts.get(ctx)!.sim.blocked(x, y, z);
    },
  };
}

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
  if (mips) freeArray(img.data, 'promenade');
  return { tex: fixed(tex, 'promenade'), bytes };
}

export async function loadLayer(ctx: WorldContext) {
  const pk = await assetIO.pack(PACK, { mode: 'whole' });
  const feet = await promenadeFooting(ctx);
  const M: Manifest = await pk.json('bodies.json');
  const [g, t, im] = await Promise.all([pk.read('bodies.bin'), pk.read('topo.bin'), pk.read('bodies.webp')]);
  const [D, img] = await Promise.all([load(M, g, t), decodeImage(im, 'bodies.webp', 4096)]);
  const light = await bodyLight(ctx.renderer);
  const { tex, bytes } = await atlas(ctx.renderer, img);
  freePack(pk, 'promenade');
  const more = audienceBodies(ctx, M, D), G = more?.G ?? store(M, D);
  const tone = new Tone(ctx.services.get<{ pipeline: { post: unknown } }>('render')?.pipeline?.post as PostLike | undefined);
  const U = { ...G.uniforms, ...light?.uniforms, ...tone.uniforms, prTime: { value: 0 }, prLook: { value: new THREE.Vector4() }, prLook2: { value: new THREE.Vector4() }, prGrade: { value: new THREE.Vector4() } };
  const mat = promenadeMaterial(tex, U);
  const seated = more && prepareAudience(ctx, more, tex, U);

  return (inner: CrowdRenderer) => {
    const group = new THREE.Group(); group.name = 'promenade-crowd'; group.userData.perfLayer = 'crowds';
    const kq = [0.5, 1, 1.5, 2][ctx.quality.level] ?? 1;
    const batches = CAPS.map((c, l) => new Batch(Math.max(...G.ranges.map((r) => r[l]!.tris)), Math.ceil(c * kq), mat, `promenade-${l}`));
    const shadows = new Shadows(500, shadowMaterial(U));
    for (const B of batches) group.add(B.mesh);
    group.add(shadows.mesh);
    inner.object.add(group);

      const caster = new Caster(M.bodies), base = groundOf(ctx), people = new Map<number, Person>(), eye = ctx.camera.position;
    // Nobody is moved up against the camera.
    const ground: Ground = { edge: base.edge, free: (x, y, z) => Math.hypot(x - eye.x, z - eye.z) > 4 && base.free(x, y, z) };
    let look: Look = { ...LOOK }, on = true, frame = 0, last: [CrowdBuffer, CrowdRenderFrame] | null = null;
    const apply = () => {
      U.prLook.value.set(look.low, look.high, look.mid, look.shape); U.prLook2.value.set(look.tint, look.bay, look.bounce, look.debug);
      U.prGrade.value.set(look.sat, look.tame, look.rim, look.contrast);
    };
    apply();
    const st = { visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0], cpuMs: 0 };
    const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.5);
    const CAP = 3072, order = new Float64Array(8192), taken = new Int32Array(CAP), hidden = new Float32Array(CAP), extras = new Extras(), party = new CrowdBuffer(8), guests: Person[] = [];
    let leaving: Person[] = [];

    const person = (b: CrowdBuffer, i: number, role: Role, x: number, z: number, yaw: number, was?: Person): Person => {
      const uid = b.uid[i]!, body = b.body[i]!;
      const k = caster.pick(role, uid, x, z, body, was ? M.bodies[was.k]!.person : undefined), B = M.bodies[k]!;
      const p: Person = { k, walk: caster.walker(k), still: role !== 'walk', x, z, ox: b.x[i]!, oz: b.z[i]!, yaw, role, seen: frame, y: b.y[i]!, fade: 1,
        scale: was?.scale ?? (body === BODY.child ? kidScale(rnd(uid, 21), B.h) : 0.97 + 0.06 * rnd(uid, 22)), seed: rnd(uid, 23), gain: 0.9 + 0.2 * rnd(uid, 24), gait: 1.1 + 0.15 * rnd(uid, 25) };
      people.set(uid, p);
      return p;
    };

    /** Parties are people standing within arm's reach of one another. */
    const settle = (b: CrowdBuffer, fresh: number[]) => {
      const done = new Uint8Array(fresh.length);
      for (let a = 0; a < fresh.length; a++) {
        if (done[a]) continue;
        done[a] = 1;
        const m = [fresh[a]!];
        for (let q = 0; q < m.length && m.length < 5; q++) {
          const i = m[q]!;
          for (let c = a + 1; c < fresh.length && m.length < 5; c++) {
            const j = fresh[c]!;
            if (!done[c] && Math.abs(b.x[i]! - b.x[j]!) < 1.5 && Math.hypot(b.x[i]! - b.x[j]!, b.z[i]! - b.z[j]!) < 1.5 && Math.abs(b.y[i]! - b.y[j]!) < 0.3) { done[c] = 1; m.push(j); }
          }
        }
        // Some parties bring more company, so groups read fuller.
        const lead = m[0]!, id = b.uid[lead]!;
        // People who walked up in view stay where they stopped and bring nobody new.
        const arrived = m.some((i) => people.has(b.uid[i]!)) && Math.hypot(b.x[lead]! - eye.x, b.z[lead]! - eye.z) < 60;
        const more = !arrived && m.length < 4 && rnd(id, 30) < look.extra ? 1 + (rnd(id, 31) < look.extra ? 1 : 0) : 0;
        const G = party; G.count = 0;
        for (const i of m) { const j = G.add(b.uid[i]!, b.seed[i]!); G.x[j] = b.x[i]!; G.y[j] = b.y[i]!; G.z[j] = b.z[i]!; G.heading[j] = b.heading[i]!; G.clip[j] = b.clip[i]!; G.body[j] = b.body[i]!; }
        for (let q = 0, tries = 0; q < more && tries < 6; tries++) {
          const o = Math.floor(rnd(id, 40 + tries) * m.length), h = G.heading[o]!, side = rnd(id, 50 + tries) < 0.5 ? 1 : -1, back = 0.1 + 0.6 * rnd(id, 60 + tries);
          const x = G.x[o]! + Math.cos(h) * 0.75 * side + Math.sin(h) * back, z = G.z[o]! - Math.sin(h) * 0.75 * side + Math.cos(h) * back;
          let ok = ground.free(x, G.y[o]!, z);
          for (let j = 0; ok && j < G.count; j++) if (Math.hypot(G.x[j]! - x, G.z[j]! - z) < 0.65) ok = false;
          for (let j = 0; ok && j < b.count; j++) if (Math.abs(b.x[j]! - x) < 0.6 && Math.abs(b.z[j]! - z) < 0.6) ok = false;
          if (!ok) continue;
          const j = G.add(id * 2 + 0x60000000 + q, id); G.x[j] = x; G.y[j] = G.y[o]!; G.z[j] = z; G.heading[j] = h; G.clip[j] = G.clip[o]!;
          q++;
        }
        const idx = Array.from({ length: G.count }, (_, j) => j), made = stage(G, idx, arrived ? null : ground, look.lively, M.rail.reach + 0.25)
          .map((s, j) => person(G, j, s.role, arrived ? G.x[j]! : s.x, arrived ? G.z[j]! : s.z, s.yaw, people.get(G.uid[j]!)));
        if (made.length > m.length) made[0]!.with = made.slice(m.length);
      }
    };

    const audience = seated?.(group, () => { extras.reset(); if (last) update(last[0], { ...last[1], dt: 0 }); });

    const draw = (b: CrowdBuffer, f: CrowdRenderFrame) => {
      frame++;
      for (const B of batches) B.n = 0;
      shadows.n = 0; st.visible = st.draws = st.triangles = 0; st.perLod.fill(0);
      let nt = 0;
      const gate = gates.bay;
      if (gate.open(f, ctx.env.night, on && !f.race && f.indoor < 0.5)) {
        const sat = audience?.draw(b, f, look.shadow, st);
        const cam = f.camera, e = cam.position;
        cam.updateMatrixWorld();
        frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        if (people.size > 4000) { for (const [u, p] of people) if (frame - p.seen > 600) people.delete(u); caster.clear(); extras.reset(); }
        const fresh: number[] = [];
        for (let i = 0, n = Math.min(b.count, CAP); i < n; i++) {
          if (b.fade[i]! <= 0.01 || !takes(b, i) || audience?.has(i)) continue;
          const x = b.x[i]!, z = b.z[i]!;
          if (Math.abs(x - e.x) > LIMIT || Math.abs(z - e.z) > LIMIT || Math.hypot(x - e.x, b.y[i]! + 0.9 - e.y, z - e.z) >= LIMIT) continue;
          if (gate.mixed && gate.of(b, i) <= 0) continue;
          const p = people.get(b.uid[i]!), mv = walking(b.clip[i]!);
          if (mv) { if (!p) person(b, i, 'walk', x, z, 0); else if (p.still) { p.still = false; if (p.with) leaving.push(...p.with); p.with = undefined; } }
          else if (!p || !p.still || Math.abs(p.ox - x) + Math.abs(p.oz - z) > 0.6) fresh.push(i);
          taken[nt] = i; hidden[nt++] = b.fade[i]!;
        }
        if (fresh.length) settle(b, fresh);
        const sim = crowdHosts.get(ctx)?.sim, X = extras.buf;
        if (sim && extras.follow(sim.city, e.x, e.z, look.extra, (x, y, z) => Math.hypot(x - e.x, z - e.z) < 6 || sim.blocked(x, y, z) || !!audience?.owns(x, z)))
          for (const q of extras.parties) if (!people.has(X.uid[q[0]!]!)) stage(X, q, ground, look.lively, M.rail.reach + 0.25).forEach((s, j) => person(X, q[j]!, s.role, s.x, s.z, s.yaw));
        extras.update(f.dt);
        feet.apply(b, taken, nt, X, people, leaving, f);
        let m = 0;
        const see = (B: CrowdBuffer, i: number, code: number) => {
          const p = people.get(B.uid[i]!);
          if (!p || B.fade[i]! <= 0.01) return;
          p.seen = frame;
          if (B === X && gate.mixed && (p.fade = gate.extra(B.uid[i]!, p.x, p.y, p.z)) <= 0) return;
          ball.center.set(p.still ? p.x : B.x[i]!, B.y[i]! + 0.9, p.still ? p.z : B.z[i]!);
          const d = ball.center.distanceTo(e);
          if (d < LIMIT && (d < 4 || frustum.intersectsSphere(ball))) order[m++] = Math.floor(d * 20) * 8192 + code;
        };
        guests.length = 0;
        const guest = (g: Person) => {
          ball.center.set(g.x, g.y + 0.9, g.z);
          const d = ball.center.distanceTo(e);
          if (guests.length < 4000 && d < LIMIT && (d < 4 || frustum.intersectsSphere(ball))) { order[m++] = Math.floor(d * 20) * 8192 + 4096 + guests.length; guests.push(g); }
        };
        for (let q = 0; q < nt; q++) {
          const i = taken[q]!, p = people.get(b.uid[i]!)!;
          see(b, i, i);
          if (p.still && p.with) for (const g of p.with) { g.fade = b.fade[i]! * (gate.h.mixing.get(b.uid[i]!) ?? 1); guest(g); }
        }
        if (leaving.length) {
          for (const g of leaving) { g.fade -= f.dt > 0 ? f.dt * 0.8 : 1; if (g.fade > 0.01) guest(g); }
          leaving = leaving.filter((g) => g.fade > 0.01);
        }
        for (let i = 0; i < X.count; i++) see(X, i, CAP + i);
        order.subarray(0, m).sort();
        U.prTime.value = f.time % 3600;
        // Narrow lenses magnify, so detail follows the size on screen.
        const zoom = Math.min(1.6, Math.max(0.8, 55 / cam.fov));
        for (let o = 0; o < m; o++) {
          const code = order[o]! % 8192, d = Math.floor(order[o]! / 8192) / 20, S = code < CAP ? b : code < 4096 ? X : party, i = code < CAP ? code : code < 4096 ? code - CAP : 0, p = code < 4096 ? people.get(S.uid[i]!)! : guests[code - 4096]!;
          let l = 0;
          while (l < 3 && (d >= CUTS[l]! * zoom || batches[l]!.n >= batches[l]!.cap)) l++;
          const B = batches[l]!;
          if (B.n >= B.cap) break;
          const k = p.still ? p.k : p.walk, R = G.ranges[k]![l]!, A = B.data, a = B.n++ * IA;
          const x = p.still ? p.x : S.x[i]!, y = p.still ? p.y : S.y[i]!, z = p.still ? p.z : S.z[i]!, yaw = p.still ? p.yaw : S.heading[i]!;
          let fade = code < 4096 ? S.fade[i]! : p.fade;
          if (gate.mixed && code < 4096) fade *= code < CAP ? gate.h.mixing.get(S.uid[i]!) ?? 1 : p.fade;
          A[a] = x; A[a + 1] = y; A[a + 2] = z; A[a + 3] = p.scale;
          A[a + 4] = yaw; A[a + 5] = p.seed; A[a + 6] = R.first; A[a + 7] = R.tris;
          A[a + 8] = k; A[a + 9] = ((S.travel[i]! / (p.gait * p.scale)) * Math.PI * 2 + p.seed * 6.28) % 6.2832; A[a + 10] = p.still ? 0 : Math.min(1, 0.4 + S.speed[i]! * 0.55); A[a + 11] = p.gain;
          // Neighbours share the direction of the stand-in lamp.
          const ka = Math.sin(x * 0.11 + 1.3) * 3 + Math.cos(z * 0.09) * 3;
          A[a + 12] = code < 4096 ? Math.max(-0.6, Math.min(0.6, S.lookYaw[i]!)) : 0; A[a + 13] = fade; A[a + 14] = 1; A[a + 15] = ka;
          if (d < 40 && look.shadow > 0) {
            shadows.add(x, y, z, ka, 0.5, 0.5, look.shadow * fade);
            if (d < 30) shadows.add(x, y, z, ka, 0.26, 0.8, look.shadow * 0.8 * fade, 1);
          }
          st.visible++; st.perLod[l]!++; st.triangles += R.tris;
        }
        if (sat) for (const i of sat) { taken[nt] = i; hidden[nt++] = b.fade[i]!; }
        tone.update();
        gate.end();
      } else audience?.hide();
      feet.restore();
      for (const B of batches) { B.flush(); if (B.n) st.draws++; }
      shadows.flush(); if (shadows.n) st.draws++;
      light?.run();
      return nt;
    };

    const wU = wrap(inner, 'update'), wS = wrap(inner, 'stats'), draw0 = wU.below, stats0 = wS.below, sum: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [] };
    const update = (b: CrowdBuffer, f: CrowdRenderFrame) => {
      last = [b, f];
      const t0 = performance.now(), nt = draw(b, f);
      st.cpuMs += (performance.now() - t0 - st.cpuMs) * 0.1;
      const mix = gates.bay.h.mixing;
      for (let k = 0; k < nt; k++) if (!mix.size || !mix.has(b.uid[taken[k]!]!)) b.fade[taken[k]!] = 0;
      try { draw0.call(inner, b, f); } finally { for (let k = 0; k < nt; k++) b.fade[taken[k]!] = hidden[k]!; }
    };
    wU.set(update);
    wS.set(() => {
      const s = stats0.call(inner);
      sum.visible = s.visible + st.visible; sum.draws = s.draws + st.draws; sum.triangles = s.triangles + st.triangles;
      sum.perLod = s.perLod.map((v, k) => v + (st.perLod[k] ?? 0) + (k === 2 ? st.perLod[3]! : 0));
      return sum;
    });
    const info = {
      /** null switches the layer off. */
      set(o: Partial<Look> | null) {
        on = !!o;
        if (o) { const next = { ...LOOK, ...o }; if (next.lively !== look.lively || next.extra !== look.extra) { people.clear(); caster.clear(); extras.reset(); leaving = []; } look = next; apply(); }
        if (last) update(last[0], { ...last[1], dt: 0 });
      },
      stats() {
        const roles: Record<string, number> = {};
        for (const p of people.values()) if (p.seen === frame) { const r = p.still ? p.role : 'walk'; roles[r] = (roles[r] ?? 0) + 1; }
        return { ...st, cpuMs: +st.cpuMs.toFixed(2), roles, bodies: M.bodies.length, exposure: +tone.exposure.toFixed(2), geometryMB: +(G.bytes / 1048576).toFixed(1), textureMB: +(bytes / 1048576).toFixed(1) };
      },
    };
    const W = globalThis as { __promenade?: unknown };
    W.__promenade = info;
    return {
      expose() { if (st.visible) { tone.update(); light?.run(); } },
      dispose() {
        light?.dispose();
        wU.off(); wS.off();
        audience?.dispose();
        group.removeFromParent(); for (const B of batches) B.dispose(); shadows.dispose(); mat.dispose(); tex.dispose(); G.dispose();
        if (W.__promenade === info) delete W.__promenade;
      },
    };
  };
}
