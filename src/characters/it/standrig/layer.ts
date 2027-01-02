/** Dresses the grandstand crowd with supporter groups, flags and staggered reactions to the passing kart. */
import { kitKept, kitOnce } from '../../../perf/mem/crowds/stands';
import * as THREE from 'three';
import type { RaceSession } from '../../../core/world-types';
import type { CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import { watchPrograms } from '../../trial/r2/guard';
import { standsHooks, type StandCrowd, type StandsHost, type StandsLayer } from '../stands/hooks';
import type { Person } from '../stands/layout';
import { dress, MIX, type Held, type Mix } from './fans';
import { kitMap, wearsKit, type Box } from './kit';
import { clothGeometry, clothMaterial, fanMaterial, HA, HATTR } from './shading';

export interface Tune extends Mix {
  /** Metres ahead of the kart where reactions start, metres behind where they end, and the share who react. */
  lead: number; hold: number; share: number;
  lean: number; bob: number; swing: number; trim: number;
  gain: number; wave: number; size: number;
}
export const TUNE: Tune = { ...MIX, lead: 70, hold: 40, share: 0.6, lean: 0.05, bob: 0.8, swing: 0.4, trim: 0.6, gain: 1.05, wave: 1, size: 1.1 };

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

class Batch {
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly mesh: THREE.Mesh;
  readonly data: Float32Array;
  readonly tris: number;
  private buf: THREE.InstancedInterleavedBuffer;
  n = 0;
  constructor(nx: number, ny: number, readonly cap: number, mat: THREE.Material, name: string) {
    const g = clothGeometry(nx, ny);
    this.tris = g.idx.length / 3;
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    this.geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(g.pos.length), 3));
    this.geo.setIndex(g.idx);
    this.data = new Float32Array(cap * HA);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, HA, 1).setUsage(THREE.DynamicDrawUsage);
    HATTR.forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.geo.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(this.geo, mat));
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
    m.userData.bake = { exclude: true }; m.userData.perfLayer = 'crowds'; m.userData.noReflection = true;
  }
  flush() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * HA); this.buf.needsUpdate = true; }
  }
}

type Saved = Pick<Person, 'dye' | 'keen'>;

/** Where each body sits in the crowd's atlas, read back from its geometry. */
function kitTexture(h: StandsHost) {
  const img = (t: THREE.Texture) => t.image as { data: Uint8Array | Uint8ClampedArray; width: number; height: number };
  const col = img(h.material.map!), cloth = img(h.uniforms.stCloth!.value);
  if (!col.data || col.data.length !== cloth.data?.length) throw new Error('grandstand atlas unavailable');
  const V = (h.uniforms.stVerts!.value.image as { data: Uint32Array }).data, I = (h.uniforms.stIndex!.value.image as { data: Uint32Array }).data;
  const half = THREE.DataUtils.fromHalfFloat;
  const boxes = h.man.bodies.map((q): Box => {
    const [first, tris] = q.lods[0]!;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, y0 = Infinity, y1 = -Infinity, x0 = Infinity, ux = 0;
    for (let i = first; i < first + tris * 3; i++) {
      const o = I[i]! * 8, x = half(V[o]! & 0xffff), y = half(V[o]! >>> 16), u = ((V[o + 2]! & 0xffff) / 65535) * cloth.width, v = ((V[o + 2]! >>> 16) / 65535) * cloth.height;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      if (x < x0) { x0 = x; ux = u; }
    }
    const k = (v1 - v0) / Math.max(0.1, y1 - y0);
    return { x0: Math.floor(u0), y0: Math.floor(v0), x1: Math.min(cloth.width, Math.ceil(u1)), y1: Math.min(cloth.height, Math.ceil(v1)), k, ox: ux - x0 * k, oy: v1 + y0 * k };
  });
  const kit = kitMap(col.data, cloth.data, cloth.width, h.man.bodies, boxes);
  const t = new THREE.DataTexture(kit.map, cloth.width, cloth.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  const ok = h.man.bodies.map((q, i) => wearsKit(q, kit.cover[i]!));
  return { t, dyes: (i: number) => ok[i]! };
}
interface Dressed { crowd: StandCrowd; saved: Saved[]; held: Held[]; x: number; y: number; z: number; r: number }

export function loadLayer(race: RaceSession) {
  let live: StandsLayer | null = null;
  const attach = (h: StandsHost) => {
    live?.dispose(); live = null;
    try { live = dressCrowd(race, h); } catch (e) { console.warn('[characters-standrig] unavailable:', e); }
    return live;
  };
  standsHooks.attach = attach;
  const h = standsHooks.host;
  if (h) { h.join(attach(h)); h.redraw(); }
  return { dispose() { if (standsHooks.attach === attach) delete standsHooks.attach; live?.dispose(); live = null; } };
}

function dressCrowd(race: RaceSession, h: StandsHost): StandsLayer {
  const kit = kitOnce(h.uniforms, () => kitTexture(h));
  const U = { ...h.uniforms, fnKart: { value: new THREE.Vector4(1e5, 1e5, 1, 0) }, fnReact: { value: new THREE.Vector4() }, fnMove: { value: new THREE.Vector4() }, fnCloth: { value: new THREE.Vector4() }, fnKitMap: { value: kit.t } };
  const fail = (why: string) => { if (info.failed) return; info.failed = why; info.on = false; relay(); h.redraw(); console.warn('[characters-standrig] off:', why); };
  const body = fanMaterial(h.material.map!, U, (why) => queueMicrotask(() => fail(why))), cloth = clothMaterial(U);
  const flags = new Batch(12, 6, 256, cloth, 'standrig-flags');
  h.group.add(flags.mesh);

  let look = { ...TUNE }, laid = '', dressed: Dressed[] = [], seated: StandCrowd[] = [], dirty = true, shown = false, hint = NaN, clock = 0;
  let burstAt = -99, burstLen = 0, burstK = 0;
  const burst = (k: number, len: number) => { burstAt = clock; burstLen = len; burstK = k; };
  const offs = [
    race.onType('raceStart', () => burst(0.15, 6)),
    race.onType('overtake', (e) => { if (e.kart === race.focus) burst(0.25, 3.5); }),
    race.onType('lap', (e) => { if (e.final && e.kart === race.focus) burst(0.3, 5); }),
    race.onType('finish', (e) => { if (e.kart === race.focus || e.place === 1) burst(0.5, 9); }),
  ];
  const key = () => (Object.keys(MIX) as (keyof Mix)[]).map((k) => look[k]).join();

  const restore = (d: Dressed) => d.crowd.people.forEach((p, i) => { Object.assign(p, d.saved[i]); delete p.tag; });
  const apply = (d: Dressed) => { restore(d); d.held = info.on ? dress(d.crowd.id, d.crowd.people, h.man.bodies, look, kit.dyes) : []; };
  const count = () => { info.fans = dressed.reduce((n, d) => n + d.crowd.people.filter((p) => (p.tag ?? 0) & 7).length, 0); };
  // Stands the crowd has let go of take their flags with them.
  const prune = () => {
    const live = h.crowds();
    if (live === seated) return;
    seated = live;
    const n = dressed.length;
    dressed = dressed.filter((d) => live.includes(d.crowd));
    if (dressed.length !== n) { dirty = true; count(); }
  };
  const relay = () => {
    laid = key(); dirty = true;
    prune();
    for (const d of dressed) apply(d);
    for (const m of h.meshes) m.material = info.on ? body : h.material;
    count();
  };
  const info = {
    on: true, fans: 0, flags: 0, triangles: 0, failed: '',
    tune(t: Partial<Tune> = {}) {
      if (info.failed) info.on = false;
      look = { ...TUNE, ...t };
      if (key() !== laid || (h.meshes[0]!.material === body) !== info.on) { relay(); h.redraw(); }
    },
  };
  watchPrograms([flags.mesh, ...h.meshes], fail);

  const fill = (crowd: StandCrowd) => {
    const P = crowd.people;
    if (!P.length) return;
    let x = 0, y = 0, z = 0, r = 0;
    for (const p of P) { x += p.x / P.length; y += p.y / P.length; z += p.z / P.length; }
    for (const p of P) r = Math.max(r, Math.hypot(p.x - x, p.y - y, p.z - z));
    const d: Dressed = { crowd, saved: P.map((p) => ({ dye: p.dye, keen: p.keen })), held: [], x, y, z, r: r + 3 };
    dressed.push(d); apply(d); dirty = true;
    seated = []; prune(); count();
  };

  const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere(), cam = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0), wasQ = new THREE.Quaternion();
  const put = (B: Batch, o: Held) => {
    if (B.n >= B.cap) return;
    const p = o.who, q = h.man.bodies[p.pose]!, D = B.data, i = B.n++ * HA;
    D.set([p.x, p.y, p.z, p.scale, p.yaw, p.seed, p.wide, p.len], i);
    D.set([Math.max(p.gain, 0.6), p.warm, p.keen, q.mo, o.a[0], o.a[1], p.tag ?? 0, o.design + o.team * 8, q.hip[1]!, o.size, o.pole, o.seed], i + 8);
    D.set(p.grp, i + 20);
  };
  const place = (c: THREE.Camera, on: boolean) => {
    flags.n = 0;
    if (on) {
      c.updateMatrixWorld();
      fr.setFromProjectionMatrix(m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      cam.setFromMatrixPosition(c.matrixWorld);
      for (const d of dressed) {
        ball.center.set(d.x, d.y, d.z); ball.radius = d.r;
        if (ball.center.distanceTo(cam) - d.r > h.reach || !d.crowd.shown() || !fr.intersectsSphere(ball)) continue;
        ball.radius = 2.5;
        for (const o of d.held) {
          ball.center.set(o.who.x, o.who.y + 1.5, o.who.z);
          if (ball.center.distanceTo(cam) < h.reach && fr.intersectsSphere(ball)) put(flags, o);
        }
      }
    }
    flags.flush();
    info.flags = flags.n; info.triangles = flags.n * flags.tris;
  };

  const frame = (f: CrowdRenderFrame, on: boolean) => {
    clock = f.time;
    prune();
    const now = on && info.on;
    if (now) {
      const k = race.pose(race.focus)?.pos;
      if (k) {
        const s = (hint = race.track.project(k, Number.isNaN(hint) ? undefined : hint).s), a = race.track.pointAt(s - 4), b = race.track.pointAt(s + 4);
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        U.fnKart.value.set(k.x, k.z, (b.x - a.x) / l, (b.z - a.z) / l);
      }
      const age = f.time - burstAt, lift = age >= 0 && age < burstLen ? burstK * sm(0, 1, age) * sm(0, 1.5, burstLen - age) : 0;
      U.fnReact.value.set(look.lead, look.hold, look.share, lift);
      U.fnMove.value.set(look.lean, look.bob, look.swing, look.trim);
      U.fnCloth.value.set(look.gain, look.wave, look.size, 0);
    }
    const c = f.camera;
    if (dirty || now !== shown || c.position.distanceToSquared(was) > 9 || Math.abs(c.quaternion.dot(wasQ)) < 0.999) {
      dirty = false; shown = now; was.copy(c.position); wasQ.copy(c.quaternion);
      place(c, now);
    }
  };

  for (const c of h.crowds()) fill(c);
  relay();
  let gone = false;
  const W = globalThis as { __standrig?: unknown };
  W.__standrig = info;
  return {
    fill, frame,
    dispose() {
      if (gone) return;
      gone = true; h.join(null);
      for (const off of offs) off?.();
      info.on = false; relay();
      h.group.remove(flags.mesh);
      for (const m of h.meshes) m.onAfterRender = () => {};
      flags.geo.dispose(); body.dispose(); cloth.dispose(); if (!kitKept(h.uniforms)) U.fnKitMap.value.dispose();
      if (W.__standrig === info) delete W.__standrig;
    },
  };
}
