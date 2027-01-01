/**
 * Authored palm rows beside marina-night: coconut palms over clipped hedges along Bayfront Link and royal
 * palms on Olympic Walk. Built and drawn like the stands on supertree-loop, in one draw call.
 */
import {
  BufferAttribute, DataTexture, DataUtils, DynamicDrawUsage, Frustum, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, RGBAFormat, RGBAIntegerFormat, Sphere, UnsignedIntType, Vector3,
  type Camera, type Material, type Texture,
} from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import type { VegDriver } from '../../runtime/driver';
import { registeredLights } from '../../../../render/lighting/shared';
import { atlasOf, canSplit, prepare, type Atlas } from '../../gpumem';
import { leanMemory } from '../../gpumem/flags';
import { INFO, IS_TALL } from '../../runtime/field';
import { denseHolds } from '../gate';
import { DenseHost } from '../host';
import { inside, readLayout } from '../layout';
import { uploadPaced } from '../stream';
import type { DenseBuild, V2, V3 } from '../types';
import { offload } from '../work';
import { gatherUv } from './atlas';
import { grow, LEAF, VF, type Kind, type Model } from './grow';
import layout from './layout.json';
import { look, materials, STORE_W, STRIDE } from './material';

/** The atlas of the supertree-loop stands. */
const PACK = 'vegetation/dense/stands.pack.bin';
const CHUNK = 64, BUDGET = 160e3;
const VARIANTS: Record<Kind, number> = { coconut: 6, royal: 6, hedge: 3, redhedge: 2, strap: 2 };
const TALL = new Set<Kind>(['coconut', 'royal']);
/** Nominal width each kind was grown at. */
const NOMINAL: Record<Kind, number> = { coconut: 7.4, royal: 8.5, hedge: 3.2, redhedge: 3.2, strap: 2 };

/** Rows of [kind, x, y, z, height, width, yaw, lean x, lean z, uplight, bearing to the circuit, metres from its edge]. */
interface Layout { kinds: string[]; plants: number[][]; clear: { what: string[]; polygon: number[][] }[] }
interface Plant { kind: Kind; pos: V3; h: number; w: number; yaw: number; lean: [number, number]; up: number; road: number; out: number; seed: number; v: number }

const hash = (s: number) => { let h = Math.imul((s | 0) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const s16 = (v: number) => clamp(Math.round(v * 1024), -32768, 32767) & 0xffff;
const s8 = (v: number) => clamp(Math.round(v * 127), -127, 127) & 255;
const u8 = (v: number) => Math.round(clamp(v, 0, 1) * 255);
const c8 = (v: number) => u8(Math.sqrt(Math.max(0, v) / 0.5));

function pack(src: Float32Array, gathered = false) {
  const D = new Uint32Array((src.length / VF) * 8), uv: [number, number] = [0, 0];
  for (let i = 0, o = 0; i < src.length; i += VF, o += 8) {
    uv[0] = src[i + 6]; uv[1] = src[i + 7];
    if (gathered && src[i + 11] === LEAF) gatherUv(uv[0], uv[1], uv);
    D[o] = s16(src[i]) | (s16(src[i + 1]) << 16);
    D[o + 1] = s16(src[i + 2]) | (src[i + 11] << 16) | (Math.round(clamp(src[i + 14], 0, 1) * 4095) << 20);
    D[o + 2] = DataUtils.toHalfFloat(uv[0]) | (DataUtils.toHalfFloat(uv[1]) << 16);
    D[o + 3] = c8(src[i + 8]) | (c8(src[i + 9]) << 8) | (c8(src[i + 10]) << 16) | (u8(src[i + 12]) << 24);
    D[o + 4] = s8(src[i + 3]) | (s8(src[i + 4]) << 8) | (s8(src[i + 5]) << 16) | (u8(src[i + 13]) << 24);
    D[o + 5] = u8(src[i + 15]) | (u8(src[i + 16]) << 8) | (u8(src[i + 17]) << 16) | (u8(src[i + 18]) << 24);
    D[o + 6] = u8(src[i + 19]) | (u8(src[i + 20]) << 8);
  }
  return D;
}

type Stored = Omit<Model, 'lods'> & { lods: [number, number][] };
const grown = new Map<string, Omit<Model, 'lods'> & { lods: Uint32Array[] }>();
let atlas: Promise<DataTexture> | null = null;
const loadAtlas = () => (atlas ??= assetIO.read(`${PACK}/stands.webp`).then((buf) => offload({ type: 'atlas', buf })).then((mips) => {
  const t = new DataTexture(mips[0].data, mips[0].w, mips[0].h, RGBAFormat);
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4; t.generateMipmaps = false;
  t.mipmaps = mips.map((m) => ({ data: m.data, width: m.w, height: m.h })) as unknown as typeof t.mipmaps;
  t.needsUpdate = true;
  return t;
}).catch((e) => { atlas = null; throw e; }));

let cut: Promise<Atlas> | null = null;
const loadCut = (compress: boolean) => (cut ??= assetIO.read(`${PACK}/stands.webp`).then((buf) => prepare({ type: 'palms', buf, compress })).then((s) => atlasOf(s))
  .catch((e) => { cut = null; throw e; }));

const cuts = (ctx: WorldContext) => leanMemory(ctx.params.raw) && typeof Worker !== 'undefined';
/** The cut-down atlas where it can be made, else the whole one. */
async function atlasFor(ctx: WorldContext): Promise<{ tex: Texture; more: Texture | null; bytes: number; gathered: boolean }> {
  if (cuts(ctx)) {
    try { const a = await loadCut(canSplit(ctx.renderer)); return { tex: a.map, more: a.more, bytes: a.bytes, gathered: true }; } catch (e) { console.debug('[palmstands] using the whole atlas', e); }
  }
  return { tex: await loadAtlas(), more: null, bytes: 2048 * 2048 * 4 * 1.33, gathered: false };
}

class Batch {
  geo = new InstancedBufferGeometry(); mesh: Mesh; data: Float32Array; buf: InstancedInterleavedBuffer; n = 0; tris = 0;
  constructor(t: BufferAttribute[], idx: number[], mat: Material, cap: number) {
    this.geo.setAttribute('position', t[0]); this.geo.setAttribute('normal', t[1]); this.geo.setIndex(idx);
    this.data = new Float32Array(cap * STRIDE);
    this.buf = new InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(DynamicDrawUsage);
    for (let k = 0; k < STRIDE / 4; k++) this.geo.setAttribute(`stI${k}`, new InterleavedBufferAttribute(this.buf, 4, k * 4));
    this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.userData.perfLayer = 'vegetation';
  }
  push(src: Float32Array, o: number, [start, count]: [number, number], f0: number, f1: number) {
    const one = src.subarray(o, o + STRIDE);
    for (let v = 0; v < count; v += CHUNK * 2) {
      const d = this.n * STRIDE;
      if (d + STRIDE > this.data.length) return;
      this.data.set(one, d);
      this.data[d + 8] = start + v; this.data[d + 9] = Math.min(CHUNK * 2, count - v); this.data[d + 12] = f0; this.data[d + 13] = f1;
      this.n++;
    }
    this.tris += count / 2;
  }
  commit() {
    this.geo.instanceCount = this.n;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * STRIDE); this.buf.needsUpdate = true; }
  }
}

interface Live { q: Plant; m: Stored; H: number; R: number; cy: number; hy: number; tall: boolean; nth: number }
/** Share of the floodlight that successive palms in a row catch. */
const CATCH = [1.5, 0.9, 1.25, 0.65, 1.45, 1.0, 0.75];
interface Lamp { x: number; y: number; z: number; k: number; flood: boolean }

const REACH = 100;

/** Circuit floodlights and street lamps registered near the rows. */
function lampsNear(b: number[]): Lamp[] {
  const out: Lamp[] = [];
  for (const batch of registeredLights().batches) for (const l of batch) {
    const { x, y, z } = l.position;
    if (x < b[0] - REACH || x > b[2] + REACH || z < b[1] - REACH || z > b[3] + REACH || l.mode === 'always') continue;
    const k = (l.intensity ?? 0) * (l.gain ?? 1);
    if (k < 40 || (l.range ?? 0) < 20) continue;
    if (l.preset === 'window' || l.preset === 'flood') out.push({ x, y, z, k, flood: true });
    else if (l.preset === 'street') out.push({ x, y, z, k: k * 2.5, flood: false });
  }
  return out;
}

function plantsOf(L: Layout): Plant[] {
  const list: Plant[] = [];
  // Neighbours in a row take different habits.
  const tally: Partial<Record<Kind, number>> = {};
  for (const [k, x, y, z, h, w, yaw, lx, lz, up, road, out] of L.plants) {
    const kind = L.kinds[k] as Kind, n = VARIANTS[kind];
    if (!n) continue;
    const i = list.length, seed = hash(Math.round(x * 10) * 7919 + Math.round(z * 10));
    list.push({ kind, pos: [x, y, z], h, w, yaw, lean: [lx, lz], up, road, out, seed, v: TALL.has(kind) ? (tally[kind] = (tally[kind] ?? 0) + 1 + (hash(i + 17) < 0.3 ? 1 : 0)) % n : (Math.floor(hash(i + 17) * n) + i) % n });
  }
  return list;
}

const boundsOf = (list: Plant[]) => [Math.min(...list.map((q) => q.pos[0])), Math.min(...list.map((q) => q.pos[2])), Math.max(...list.map((q) => q.pos[0])), Math.max(...list.map((q) => q.pos[2]))];

/** `young` lets palms be scaled down to the shorter ones of a planted verge. */
function builder(list: Plant[], young = false): DenseBuild {
  return async (p) => {
    const texP = atlasFor(p.ctx); texP.catch(() => {});
    const keys = [...new Set(list.map((q) => `${q.kind}/${q.v}`))];
    const fill = async (gathered: boolean) => {
      for (const k of keys) {
        const id = gathered ? k + '+' : k;
        if (grown.has(id)) continue;
        const [kind, v] = k.split('/'), m = grow(kind as Kind, +v);
        grown.set(id, { ...m, lods: m.lods.map((l) => pack(l, gathered)) });
        await p.stream.breathe();
        if (p.signal.aborted) throw new Error('aborted');
      }
    };
    await fill(cuts(p.ctx));
    const { tex, more, bytes, gathered } = await texP, tag = gathered ? '+' : '';
    await fill(gathered);
    const total = keys.reduce((n, k) => n + grown.get(k + tag)!.lods.reduce((a, l) => a + l.length / 8, 0), 0);
    const rows = Math.max(1, Math.ceil((total * 2) / STORE_W)), D = new Uint32Array(rows * STORE_W * 4), stored = new Map<string, Stored>();
    let at = 0;
    for (const k of keys) { const m = grown.get(k + tag)!; stored.set(k, { ...m, lods: m.lods.map((l) => { D.set(l, at * 8); const r: [number, number] = [at, l.length / 8]; at += r[1]; return r; }) }); }
    const store = new DataTexture(D, STORE_W, rows, RGBAIntegerFormat, UnsignedIntType);
    store.internalFormat = 'RGBA32UI'; store.minFilter = store.magFilter = NearestFilter; store.generateMipmaps = false; store.needsUpdate = true;
    const { lit, depth } = materials(store, tex, gathered, more);
    const paced = !denseHolds(p.ctx.params);
    if (paced && more) { p.ctx.renderer.initTexture(tex); p.ctx.renderer.initTexture(more); }
    const sent = paced ? Promise.all([more ? null : uploadPaced(p.ctx.renderer, tex as DataTexture), uploadPaced(p.ctx.renderer, store)]) : null;
    sent?.catch(() => {});

    const N = list.length, inst = new Float32Array(N * STRIDE), spheres: Sphere[] = [];
    let nth = 0;
    const live: Live[] = list.map((q, i) => {
      const m = stored.get(`${q.kind}/${q.v}`)!, tall = TALL.has(q.kind), hedge = q.kind === 'hedge' || q.kind === 'redhedge';
      let sx: number, sy: number, ty: number;
      if (tall) {
        sx = clamp(q.w / NOMINAL[q.kind], young ? 0.55 : 0.8, 1.25); sy = sx;
        ty = clamp((q.h - (m.height - m.top) * sy) / m.top, young ? 0.35 : 0.55, 1.8);
      } else { sy = ty = clamp(q.h / (hedge ? 0.8 : 0.7), 0.6, 1.6); sx = clamp(q.w / NOMINAL[q.kind], 0.6, 1.5); }
      const Y = (y: number) => (y < m.top ? y * ty : m.top * ty + (y - m.top) * sy);
      const H = Y(m.height), R = m.radius * sx, cy = Y(m.centre), hy = (H - Y(m.clear)) / 2;
      inst.set([q.pos[0], q.pos[1], q.pos[2], sx, Math.cos(q.yaw), Math.sin(q.yaw), ty, sy, 0, 0, m.top, q.seed, 0, 1, q.lean[0], q.lean[1]], i * STRIDE);
      inst.set([cy, R, hy, 0, 1, 0, q.kind === 'coconut' ? (q.seed - 0.5) * 0.3 : 0, q.road], i * STRIDE + 32);
      spheres.push(new Sphere(new Vector3(q.pos[0] + q.lean[0] / 2, q.pos[1] + H * 0.55, q.pos[2] + q.lean[1] / 2), Math.max(H * 0.6, R * 1.3) + 1));
      return { q, m, H, R, cy, hy, tall, nth: tall ? nth++ : 0 };
    });
    const talls = live.filter((a) => a.tall);
    live.forEach((a, i) => {
      let c = 0;
      for (const b of talls) {
        if (a === b) continue;
        const d = Math.hypot(a.q.pos[0] - b.q.pos[0], a.q.pos[2] - b.q.pos[2]);
        if (d < 9) c += clamp(1 - d / (a.tall ? (a.R + b.R) * 1.1 : b.R * 1.3), 0, 1) * (a.tall && b.H < a.H - 1.5 ? 0.3 : 1);
      }
      inst[i * STRIDE + 36] = a.tall ? 1 - 0.3 * clamp(c / 2.5, 0, 1) : 1 - 0.3 * clamp(c, 0, 1);
      inst[i * STRIDE + 37] = (a.tall ? 0.5 : 0.6) * clamp(1 - a.q.out / 40, 0, 1);
    });

    const box = boundsOf(list);
    let litCount = 0, seen = -1, wait = 0;
    const relight = () => {
      seen = registeredLights().version; litCount = 0;
      const lamps = lampsNear(box);
      live.forEach((a, i) => {
        const { q } = a, o = i * STRIDE + 16, [x, y, z] = q.pos, cx = x + q.lean[0], cz = z + q.lean[1], cy = y + a.cy;
        inst.fill(0, o, o + 16); inst[i * STRIDE + 35] = 0;
        let slot = 0;
        const put = (P: V3, k: number, ref: number, col: V3) => { if (slot > 1) return; inst.set([P[0], P[1], P[2], k, col[0], col[1], col[2], ref], o + slot++ * 8); };
        // Sum the floodlight reaching the crown and gather it into one source on that side.
        let e = 0, dx = 0, dz = 0, dy = 0, dd = 0, street: Lamp | null = null, sk = 0;
        for (const l of lamps) {
          const ax = l.x - cx, az = l.z - cz, ay = l.y - cy, h = Math.hypot(ax, az) || 1;
          if (h > REACH) continue;
          if (!l.flood) { const w = l.k / (h * h + 60); if (h < 35 && w > sk) { sk = w; street = l; } continue; }
          const f = 1 - (h / REACH) ** 2, w = (l.k * f) / (h * h + ay * ay + 200);
          e += w; dx += (ax / h) * w; dz += (az / h) * w; dy += l.y * w; dd += h * w;
        }
        const gain = !a.tall ? 0.8 : q.kind === 'royal' ? (q.up > 0 ? 0.75 : 0.5) : 1;
        if (e > 0.01) {
          // Each crown catches a different bank of lamps.
          const turn = Math.atan2(dz, dx) + (a.tall ? (a.nth % 2 ? 1 : -1) * (0.25 + 0.4 * hash(i * 31 + 5)) : (hash(i * 31 + 5) - 0.5)), ux = Math.cos(turn), uz = Math.sin(turn), dist = clamp(dd / e, 8, 40);
          // Crowns standing between this one and the lamps take some of the light.
          let shade = 1;
          if (a.tall) for (const b of talls) {
            if (b === a) continue;
            const bx = b.q.pos[0] - cx, bz = b.q.pos[2] - cz, along = bx * ux + bz * uz;
            if (along > 1 && along < 30 && Math.abs(bx * uz - bz * ux) < b.R * 0.8 && b.H > a.H - 3) shade *= 0.72;
          }
          const k = clamp((e / 1.3) ** 0.75, 0.1, 1.15) * Math.max(0.4, shade) * (a.tall ? CATCH[(a.nth + Math.floor(hash(i + 3) * 2)) % CATCH.length] : 0.8 + 0.4 * q.seed);
          const ly = clamp(dy / e - y, a.cy + 1, 24);
          put([q.lean[0] + ux * dist, ly, q.lean[1] + uz * dist], k * gain, Math.hypot(dist, ly - a.cy), [0.95, 0.97, 1.0]);
          litCount++;
        }
        if (a.tall && q.up > 0) {
          const ang = q.road + (q.seed - 0.5) * 1.3, r = clamp(a.R * 0.5, 1.2, 2.2);
          if (!slot) slot = 1;
          put([q.lean[0] * 0.6 + Math.cos(ang) * r, 0.3, q.lean[1] * 0.6 + Math.sin(ang) * r], q.up * 1.3, a.cy - a.hy * 0.4, q.seed < 0.4 ? [1, 0.9, 0.74] : [1, 0.78, 0.52]);
          inst[i * STRIDE + 35] = 1;
        } else if (street) {
          const P: V3 = [street.x - x, street.y - y, street.z - z];
          put(P, clamp(sk * 0.4, 0.12, 0.45) * gain, Math.max(4, Math.hypot(P[0] - q.lean[0], P[1] - a.cy, P[2] - q.lean[1])), [1, 0.84, 0.66]);
        }
      });
    };
    relight();

    const budget = (p.budget.tris || BUDGET) * 0.92, lv = [1, 1, 1.25, 1.5, 1.8][p.level] ?? 1;
    const LOD = [55 * lv, 140 * lv], FAR = 420 * lv, SHADOW = 80, SHADOW_TRIS = 40e3;
    const tmpl = [new BufferAttribute(new Float32Array(CHUNK * 6), 3), new BufferAttribute(new Float32Array(CHUNK * 6), 3)];
    const Q = [0, 1, 2, 2, 1, 3], idx = Array.from({ length: CHUNK * 3 }, (_, k) => Math.floor(k / 6) * 4 + Q[k % 6]);
    const view = new Batch(tmpl, idx, lit, Math.ceil((budget * 1.8) / CHUNK) + 1024), cast = new Batch(tmpl, idx, lit, Math.ceil((SHADOW_TRIS * 1.6) / CHUNK) + 256);
    view.mesh.name = 'palmstands'; view.mesh.receiveShadow = true; view.mesh.renderOrder = -5;
    cast.mesh.name = 'palmstands-casters'; cast.mesh.castShadow = true; cast.mesh.customDepthMaterial = depth; cast.mesh.userData.shadowAlways = true; cast.mesh.userData.casterOnly = true; cast.mesh.userData.noReflection = true;
    cast.mesh.frustumCulled = true; cast.mesh.receiveShadow = true;
    cast.geo.boundingSphere = new Sphere(new Vector3(), 1e6);
    cast.mesh.intersectsFrustum = (f) => !!(f as unknown as { shadowCascade?: boolean }).shadowCascade;
    const root = new Group(); root.name = 'palmstands-root'; root.add(view.mesh, cast.mesh);

    const fr = new Frustum(), M = new Matrix4(), eye = new Vector3(), last = new Vector3(1e9, 0, 0), dirv = new Vector3(), lastDir = new Vector3();
    const order: number[] = [], casters: number[] = [], dist = new Float32Array(N), byDist = (a: number, b: number) => dist[a] - dist[b];
    const size = live.map((a) => (a.tall ? 1 : 1.2)), reach = live.map((a) => (a.tall ? FAR : 160));
    let scale = 1, goal = 1;
    const pick = (d: number, k: number) => (d < LOD[0] * k ? 0 : d < LOD[1] * k ? 1 : 2);
    const update = (cam: Camera, dt = 0) => {
      cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(dirv);
      const moved = eye.distanceToSquared(last);
      if (moved < 1 && dirv.dot(lastDir) > 0.9995 && (scale === goal || !dt)) return;
      last.copy(eye); lastDir.copy(dirv);
      fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      order.length = casters.length = 0; cast.n = cast.tris = view.n = view.tris = 0;
      const omni = p.stream.omni(), cap = budget * p.stream.scale(), sunny = (p.ctx.env?.night ?? 0) < 0.6;
      for (let i = 0; i < N; i++) {
        const s = spheres[i], d = s.center.distanceTo(eye);
        if (d > reach[i]) continue;
        dist[i] = d * size[i];
        if (sunny && d < SHADOW && live[i].tall) casters.push(i);
        if (omni || fr.intersectsSphere(s)) order.push(i);
      }
      order.sort(byDist); casters.sort(byDist);
      for (const i of casters) {
        if (cast.tris > SHADOW_TRIS) break;
        cast.push(inst, i * STRIDE, live[i].m.lods[dist[i] < 30 ? 1 : 2], clamp((dist[i] - SHADOW + 15) / 15, 0, 1), 1);
      }
      const cost = (k: number) => { let c = 0; for (const i of order) c += live[i].m.lods[pick(dist[i], k)][1] / 2; return c; };
      goal = 1; while (goal > 0.2 && cost(goal) > cap) goal *= 0.9;
      scale = moved > 400 || Math.abs(goal - scale) < 0.01 ? goal : scale + (goal - scale) * Math.min(1, Math.max(dt, 0) * 2);
      for (const i of order) {
        const d = dist[i], l = pick(d, scale), L = live[i].m.lods;
        if (l === 2 && view.tris > cap * 1.3) break;
        const band = LOD[l] * scale * 0.12, f = l < 2 ? (d - (LOD[l] * scale - band)) / band : 0;
        if (f > 0) { view.push(inst, i * STRIDE, L[l], f, 1); view.push(inst, i * STRIDE, L[l + 1], 0, f); }
        else view.push(inst, i * STRIDE, L[l], clamp((d / size[i] - reach[i] * 0.9) / (reach[i] * 0.1), 0, 1), 1);
      }
      view.commit(); cast.commit();
    };
    await sent;
    update(p.ctx.camera);
    let gone = false;
    return {
      object: root,
      update(cam, dt) {
        // Lamps register as the circuit streams in.
        if (--wait <= 0 || p.ctx.params.manual) { wait = 60; if (registeredLights().version !== seen) { relight(); last.x = 1e9; } }
        update(cam, dt);
      },
      stats: () => ({ tris: view.tris, draws: view.n ? 1 : 0, texMB: Math.round((D.byteLength + bytes) / 1e5) / 10, models: keys.length, lit: litCount, lod: +scale.toFixed(2), plants: N }),
      dispose() { if (gone) return; gone = true; root.removeFromParent(); for (const x of [view.geo, cast.geo, lit, depth, store]) x.dispose(); },
    };
  };
}

/** Hide the stock plants the rows replace. Planting on roofs above them stays. */
function hideStock(veg: VegDriver, L: Layout) {
  const areas = L.clear.map((c) => ({ poly: c.polygon as V2[], trees: c.what.includes('trees'), palms: c.what.includes('palms'), under: c.what.includes('understory') }));
  const pts = areas.flatMap((a) => a.poly);
  if (!pts.length) return () => {};
  const F = veg.field;
  const undo = F.hide({
    bounds: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))],
    plant: (i) => {
      const d = F.d, sp = d.sp[i];
      if (d.y[i] > 10) return false;
      const palm = INFO[sp].kind === 'palm', tall = IS_TALL[sp];
      return areas.some((a) => (tall ? a.trees || (palm && a.palms) : a.under) && inside(a.poly, d.x[i], d.z[i]));
    },
  });
  veg.view?.snap();
  return () => { undo(); veg.view?.snap(); };
}

export interface PalmStands { sync(): void; dispose(): void }

async function buildRows(ctx: WorldContext, veg: VegDriver, track: string, L: Layout, more?: { budget: number }) {
  const list = plantsOf(L);
  if (!more) for (const q of list) { const g = veg.field.groundAt(q.pos[0], q.pos[2]); if (Number.isFinite(g) && Math.abs(g - q.pos[1]) < 1.5) q.pos[1] = g; }
  const trees = list.map((q, i) => ({ id: `palmstands-${i}`, pos: q.pos, form: TALL.has(q.kind) ? 'stand-palm' : 'stand-low-palm', height: q.h, crown: q.w, clear: TALL.has(q.kind) ? q.h * 0.6 : 0 }));
  const host = new DenseHost(ctx, veg, readLayout({ trees, clear: [] }, track), { modules: { palms: { build: builder(list, !!more) } }, keepStock: true, hidden: true, budget: more?.budget ?? BUDGET, unlisted: true });
  await host.load();
  return host;
}

/** Royal palms placed by other dressing, at the heights given. Rows as in `Layout`; the host starts hidden. */
export const buildRoyalPalms = (ctx: WorldContext, veg: VegDriver, track: string, plants: number[][], budget: number) =>
  buildRows(ctx, veg, track, { kinds: ['royal'], plants, clear: [] }, { budget });

export async function startPalmStands(ctx: WorldContext, veg: VegDriver, track: string, adopt: (h: DenseHost) => void, release: (h: DenseHost) => void, alive: () => boolean): Promise<PalmStands | null> {
  const L = layout as Layout;
  const host = await buildRows(ctx, veg, track, L);
  if (!alive() || !host.count) { host.dispose(); return null; }
  const undo = hideStock(veg, L);
  adopt(host);
  if (ctx.params.raw.has('vegdebug')) (window as any).__palmstands = { look, stats: () => host.stats().parts.palms };
  return { sync() {}, dispose() { undo(); release(host); } };
}
