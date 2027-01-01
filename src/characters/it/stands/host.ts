/** Draws the crowd of every grandstand as one packed mass in place of the simulation's spectators. */
import { freeArray, freePack } from '../../../perf/mem/crowds/free';
import { holdStands } from '../../../perf/mem/crowds/stands';
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../core/world-types';
import type { CrowdBuffer, CrowdRenderer, CrowdRenderFrame, CrowdRenderStats } from '../../../world/crowds/shared/contract';
import type { CrowdSim } from '../../../world/crowds/sim/crowd';
import { decodeImage } from '../../runtime/image';
import { standsHooks, type StandCrowd, type StandsExtra, type StandsLayer } from './hooks';
import { Caster, fill, hash, MIX, type Manifest, type Mix, type Person, type Spot } from './layout';
import { Sieve } from './cull';
import { IA, massMaterial, ROW } from './material';
import { Tone, type PostLike } from './tone';

export const PACK = 'characters/it-stands2.pack.bin';
const STRIDE = 20, BUDGET = 260000;
/** Draw distance per quality tier, matching the simulation's spectators. */
const REACH = [160, 220, 270, 320];
const CUTS = [26, 60];

/** Uniforms of the crowd material (see material.ts) and the mix of people. */
export interface Look { look: number[]; key: number[]; grade: number[]; tint: number[]; turn: number[]; far: number[]; far2: number[]; fit: number[]; mix: Partial<Mix> }
export const LOOKS: Record<string, Look> = {
  mass: { look: [0.86, 0.9, 1, 0.75], key: [0.4, 0.85, 0.4, 0.5], grade: [1.0, 1.12, 0.55, 0.7], tint: [1.03, 1.0, 0.95], turn: [0.7, 0.8, 0.6, 0.8], far: [-0.5, 0.1, 25, 0.3], far2: [0.88, 0.9, 1, 0.8], fit: [1, 0.72, 1.2, 0.5], mix: {} },
  live: { look: [0.88, 0.95, 1, 0.7], key: [0.4, 0.85, 0.4, 0.5], grade: [1.04, 1.14, 0.6, 0.7], tint: [1.03, 1.0, 0.95], turn: [0.7, 0.8, 0.6, 0.8], far: [-0.5, 0.1, 25, 0.3], far2: [0.88, 0.9, 1, 1], fit: [1, 0.7, 1.2, 0.5], mix: { rise: 0.26, energy: 0.6, vivid: 0.22, team: 0.16, size: 1.04 } },
  calm: { look: [0.82, 0.95, 1, 0.9], key: [0.4, 0.9, 0.3, 0.44], grade: [0.95, 1.16, 0.5, 0.8], tint: [1.03, 1.0, 0.95], turn: [0.7, 0.8, 0.6, 0.8], far: [-0.7, 0.15, 22, 0.4], far2: [0.84, 0.85, 1, 0.8], fit: [1, 0.85, 1.2, 0.4], mix: { rise: 0.12, energy: 0.38, vivid: 0.1, size: 0.98, pools: 0.32 } },
};

function table(data: Uint32Array, per: number) {
  const rows = Math.max(1, Math.ceil(data.length / (ROW * per))), full = new Uint32Array(rows * ROW * per);
  full.set(data);
  const t = new THREE.DataTexture(full, ROW, rows, per === 4 ? THREE.RGBAIntegerFormat : THREE.RedIntegerFormat, THREE.UnsignedIntType);
  t.internalFormat = per === 4 ? 'RGBA32UI' : 'R32UI';
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

async function texture(buf: ArrayBuffer, name: string, srgb: boolean) {
  const img = await decodeImage(buf, name, 4096);
  const t = new THREE.DataTexture(img.data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

class Batch {
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly mesh: THREE.Mesh;
  readonly data: Float32Array;
  private buf: THREE.InstancedInterleavedBuffer;
  n = 0;
  constructor(tris: number, readonly cap: number, mat: THREE.Material, name: string) {
    const pos = new Float32Array(tris * 9);
    for (let i = 0; i < tris * 3; i++) pos[i * 3] = i;
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
    this.data = new Float32Array(cap * IA);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, IA, 1).setUsage(THREE.DynamicDrawUsage);
    ['aPos', 'aYaw', 'aDye', 'aLit', 'aGeo', 'aGrp'].forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.geo.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(this.geo, mat));
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
    m.userData.bake = { exclude: true }; m.userData.perfLayer = 'crowds';
  }
  flush() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * IA); this.buf.needsUpdate = true; }
  }
}

interface Cell { x: number; y: number; z: number; people: Person[]; set: string }
type Fans = CrowdSim['fans'];
type Group = Fans['sets'] extends Map<string, infer S> ? S : never;

export async function loadStands(ctx: WorldContext, race: RaceSession, asked: string) {
  const pk = await assetIO.pack(PACK, { mode: 'whole' });
  const man = await pk.json<Manifest>('stands.json');
  if (man.v !== 2) throw new Error(`${PACK} holds no grouped spectators`);
  const [bin, col, cloth] = await Promise.all([pk.read('stands.bin'), pk.read('colour.jpg').then((b) => texture(b, 'colour.jpg', true)), pk.read('cloth.png').then((b) => texture(b, 'cloth.png', false))]);
  const raw = new Uint32Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const per = STRIDE / 4, V = new Uint32Array(man.nv * 8);
  for (let i = 0; i < man.nv; i++) for (let k = 0; k < per; k++) V[i * 8 + k] = raw[i * per + k]!;
  const verts = table(V, 4), index = table(raw.subarray(man.nv * per), 1);
  freeArray(V, 'stands'); freeArray(raw, 'stands'); freePack(pk, 'stands');
  const P = new Float32Array(man.bodies.length * 16);
  man.bodies.forEach((b, i) => P.set([...b.hip, b.mo, ...b.neck, b.h, ...b.piv[0]!, 0, ...b.piv[1]!, 0], i * 16));
  const poses = new THREE.DataTexture(P, 4, man.bodies.length, THREE.RGBAFormat, THREE.FloatType);
  poses.needsUpdate = true;

  const pipe = ctx.services.get<{ pipeline: { post: unknown } }>('render')?.pipeline;
  const tone = new Tone(pipe?.post as PostLike | undefined);
  const U = {
    stVerts: { value: verts }, stIndex: { value: index }, stPose: { value: poses }, stCloth: { value: cloth },
    stTime: { value: new THREE.Vector4(0, 1, 0.35, 0.6) }, stKart: { value: new THREE.Vector4(0, 0, 0, 90) },
    stLook: { value: new THREE.Vector4() }, stKey: { value: new THREE.Vector4() }, stGrade: { value: new THREE.Vector4() }, stTint: { value: new THREE.Vector3() }, stTurn: { value: new THREE.Vector4() }, stFar: { value: new THREE.Vector4() }, stFar2: { value: new THREE.Vector4() }, stFit: { value: new THREE.Vector4() },
    ...tone.uniforms,
  };
  const mat = massMaterial(col, U);
  const letGo = holdStands(U, ctx, col, [verts, index, poses, cloth]);
  const caster = new Caster(man.bodies);

  return (inner: CrowdRenderer, sim: CrowdSim) => {
    const group = new THREE.Group(); group.name = 'stands-mass'; group.userData.perfLayer = 'crowds';
    const reach = REACH[ctx.quality.level] ?? 220;
    const budget = Number(ctx.params.raw.get('standsTris') ?? BUDGET * ([0.5, 1, 1.5, 2][ctx.quality.level] ?? 1));
    const most = [0, 1, 2].map((l) => Math.max(...man.bodies.map((b) => b.lods[l]![1])));
    const avg = [0, 1, 2].map((l) => man.bodies.reduce((s, b) => s + b.lods[l]![1], 0) / man.bodies.length);
    const batches = most.map((t, l) => new Batch(t, l === 2 ? 4096 : Math.min(4096, Math.ceil(budget / (t * 0.8))), mat, `stands-mass-${l}`));
    for (const B of batches) group.add(B.mesh);
    inner.object.add(group);

    let mix: Mix = { ...MIX }, cells: Cell[] = [], dirty = true, built = -1;
    const hidden: [number, number][] = [], owned = new Map<string, Group>();
    let crowds: StandCrowd[] = [], layer: StandsLayer | null = null, extra: StandsExtra | null = null;

    const build = () => {
      const F = sim.fans; cells = []; crowds = []; hidden.length = 0; owned.clear(); built = F.sets.size; dirty = true;
      for (const a of F.kit ?? []) {
        if (!a || a.kind !== 'stand' || !Array.isArray(a.rows)) continue;
        const S = F.sets.get(`tracks:${a.id}`);
        // Only fully seated stands are taken over.
        if (!S || !S.n || a.rows.some((r) => r?.count > 0 && r.pose !== 'sit')) continue;
        const spots: Spot[] = [];
        for (const r of a.rows) {
          const p = r?.points?.[0], q = r?.points?.[r.points.length - 1];
          if (!p || !q || r.pose !== 'sit') continue;
          const n = Math.max(r.count, Math.round(r.count * mix.pack));
          for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n;
            spots.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, h: r.heading || 0, seat: r.seatHeight ?? 0.42, sit: true });
          }
        }
        if (!spots.length) continue;
        const g = race.track.sampleAt((a.s0 ?? 0) - 15).center;
        let seed = 0; for (const ch of a.id) seed = hash(seed + ch.charCodeAt(0));
        const people = fill({ seed, spots, covered: !!a.covered, eye: [g.x, g.z] }, caster, mix);
        const crowd: StandCrowd = { id: a.id, covered: !!a.covered, s0: a.s0 ?? 0, s1: a.s1 ?? a.s0 ?? 0, people, shown: () => S.visible && S.count > 0 };
        lay(crowd, S.id);
        hidden.push([S.uid[0]!, S.uid[0]! + S.n]); owned.set(S.id, S);
      }
      for (const c of extra?.crowds(caster, mix) ?? []) { const S = F.sets.get(c.set); if (S) { lay(c, S.id); owned.set(S.id, S); } }
    };
    const lay = (crowd: StandCrowd, set: string) => {
      const people = crowd.people;
      crowds.push(crowd); layer?.fill(crowd);
      const by = new Map<number, Cell>();
      for (const p of people) {
        const gx = p.x - Math.sign(p.wide) * Math.cos(p.yaw) * p.grp[0], gz = p.z + Math.sign(p.wide) * Math.sin(p.yaw) * p.grp[0];
        const c = Math.floor(gx / 8) * 65536 + Math.floor(gz / 8);
        let C = by.get(c);
        if (!C) { by.set(c, (C = { x: 0, y: 0, z: 0, people: [], set })); cells.push(C); }
        C.people.push(p); C.x += p.x; C.y += p.y; C.z += p.z;
      }
      for (const C of by.values()) { const n = C.people.length; C.x /= n; C.y /= n; C.z /= n; }
    };

    // A set can be replaced without the number of sets changing.
    const stale = () => { for (const [id, S] of owned) if (sim.fans.sets.get(id) !== S) return true; return false; };
    const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 9);
    const was = new THREE.Vector3(1e9, 0, 0), wasQ = new THREE.Quaternion();
    let last: [CrowdBuffer, CrowdRenderFrame] | null = null;
    const info = {
      on: true, visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0], total: 0, time: -1, u: U, looks: LOOKS,
      set(name: string | Partial<Look>) {
        const L = typeof name === 'string' ? LOOKS[name] ?? LOOKS.mass! : { ...LOOKS.mass!, ...name };
        U.stLook.value.fromArray(L.look);
        const d = new THREE.Vector3(L.key[0], L.key[1], L.key[2]).normalize();
        U.stKey.value.set(d.x, d.y, d.z, L.key[3]!);
        U.stGrade.value.fromArray(L.grade); U.stTint.value.fromArray(L.tint); U.stTurn.value.fromArray(L.turn); U.stFar.value.fromArray(L.far); U.stFar2.value.fromArray(L.far2); U.stFit.value.fromArray(L.fit);
        const m = { ...MIX, ...L.mix };
        if (JSON.stringify(m) !== JSON.stringify(mix)) { mix = m; built = -1; }
        redraw();
      },
      setEnabled(on: boolean) { info.on = on; redraw(); },
    };
    const redraw = () => { dirty = true; if (last) update(last[0], { ...last[1], dt: 0 }); };

    const sieve = new Sieve(batches, U.stTurn.value, U.stFit.value, () => (ctx.views?.length ?? 1) > 1);
    const sifted = () => {
      info.triangles = sieve.triangles; info.draws = 0;
      for (const B of batches) if (B.n) info.draws++;
    };
    const place = (f: CrowdRenderFrame) => {
      const cam = f.camera, e = cam.position;
      if (!dirty && e.distanceToSquared(was) < 9 && Math.abs(cam.quaternion.dot(wasQ)) > 0.999) { if (info.visible && sieve.follow(cam)) sifted(); return; }
      dirty = false; was.copy(e); wasQ.copy(cam.quaternion);
      cam.updateMatrixWorld();
      frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const B of batches) B.n = 0;
      info.visible = info.draws = info.triangles = 0; info.perLod.fill(0);
      const seen: [number, Cell][] = [];
      if (info.on) for (const C of cells) {
        const d = Math.hypot(C.x - e.x, C.y - e.y, C.z - e.z);
        const S = owned.get(C.set);
        if (d > reach || !S?.visible || S.count <= 0) continue;
        ball.center.set(C.x, C.y + 1, C.z);
        if (frustum.intersectsSphere(ball)) seen.push([d, C]);
      }
      seen.sort((a, b) => a[0] - b[0]);
      // Pull the cuts in until the frame fits the budget.
      let k = 1;
      for (let t = 0; t < 8; t++) {
        let tris = 0;
        for (const [d, C] of seen) tris += C.people.length * avg[d < CUTS[0]! * k ? 0 : d < CUTS[1]! * k ? 1 : 2]!;
        if (tris <= budget) break;
        k *= 0.8;
      }
      for (const [d, C] of seen) for (const p of C.people) {
        let l = d < CUTS[0]! * k ? 0 : d < CUTS[1]! * k ? 1 : 2;
        while (l < 2 && batches[l]!.n >= batches[l]!.cap) l++;
        const B = batches[l]!;
        if (B.n >= B.cap) break;
        const [first, tris] = man.bodies[p.pose]!.lods[l]!, D = B.data, o = B.n++ * IA;
        D[o] = p.x; D[o + 1] = p.y; D[o + 2] = p.z; D[o + 3] = p.scale;
        D[o + 4] = p.yaw; D[o + 5] = p.seed; D[o + 6] = p.wide; D[o + 7] = p.lean;
        D[o + 8] = p.dye[0]; D[o + 9] = p.dye[1]; D[o + 10] = p.dye[2]; D[o + 11] = p.dye[3] + 2 * (p.tag ?? 0);
        D[o + 12] = p.gain; D[o + 13] = p.shade; D[o + 14] = p.warm; D[o + 15] = p.keen;
        D[o + 16] = first; D[o + 17] = tris; D[o + 18] = p.pose; D[o + 19] = p.len; D.set(p.grp, o + 20);
        info.visible++; info.perLod[l]!++; info.triangles += tris;
      }
      sieve.take(cam); sifted();
    };

    const wU = wrap(inner, 'update'), wS = wrap(inner, 'stats'), draw0 = wU.below, stats0 = wS.below, sum: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [] };
    const kept: number[] = [];
    let gone = false;
    const update = (b: CrowdBuffer, f: CrowdRenderFrame) => {
      if (gone) return draw0.call(inner, b, f);
      last = [b, f];
      if (built !== sim.fans.sets.size || stale()) { build(); info.total = cells.reduce((s, c) => s + c.people.length, 0); }
      U.stTime.value.x = info.time >= 0 ? info.time : f.time;
      const kp = race.pose(race.focus)?.pos;
      if (kp) U.stKart.value.set(kp.x, kp.y, kp.z, 90);
      place(f);
      layer?.frame(f, info.on);
      if (!info.on || (!hidden.length && !extra)) return draw0.call(inner, b, f);
      tone.update();
      kept.length = 0;
      for (let i = 0; i < b.count; i++) {
        const u = b.uid[i]!;
        if (extra?.hides(u)) { kept.push(i, b.fade[i]!); b.fade[i] = 0; continue; }
        for (const [a, z] of hidden) if (u >= a && u < z) { kept.push(i, b.fade[i]!); b.fade[i] = 0; break; }
      }
      try { draw0.call(inner, b, f); } finally { for (let i = 0; i < kept.length; i += 2) b.fade[kept[i]!] = kept[i + 1]!; }
    };
    wU.set(update);
    wS.set(() => {
      const s = stats0.call(inner);
      sum.visible = s.visible + info.visible; sum.draws = s.draws + info.draws; sum.triangles = s.triangles + info.triangles;
      sum.perLod = s.perLod.map((v, k) => v + (info.perLod[k] ?? 0));
      return sum;
    });
    info.set(asked);
    const host = (standsHooks.host = { man, group, meshes: batches.map((B) => B.mesh), material: mat, uniforms: U, reach, crowds: () => crowds, redraw, join: (l: StandsLayer | null) => { layer = l; }, extend: (e: StandsExtra | null) => { extra = e; built = -1; redraw(); } });
    layer = standsHooks.attach?.(host) ?? null;
    const W = globalThis as { __stands?: unknown };
    W.__stands = info;
    return {
      expose() { if (info.visible) tone.update(); },
      dispose() {
        layer?.dispose(); layer = null; if (standsHooks.host === host) delete standsHooks.host;
        gone = true; info.on = false; info.visible = info.draws = info.triangles = 0; info.perLod.fill(0);
        wU.off(); wS.off();
        group.removeFromParent(); for (const B of batches) B.geo.dispose();
        letGo();
        mat.dispose(); for (const t of [verts, index, poses, col, cloth]) t.dispose();
        if (W.__stands === info) delete W.__stands;
      },
    };
  };
}
