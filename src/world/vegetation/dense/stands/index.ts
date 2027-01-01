/**
 * Authored palm stands on supertree-loop: the massed silver Bismarck palms of the Silver Garden and the
 * coconut groups, fan palms and lady palm hedges of the Heritage Gardens, and the palms of the east path,
 * the grove approach and the south carousel. One draw call. The broadleaf trees planted among them on the
 * remaining stretches draw in a second.
 */
import {
  BufferAttribute, DataTexture, DataUtils, DynamicDrawUsage, Frustum, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, RGBAFormat, RGBAIntegerFormat, Sphere, UnsignedIntType, Vector3,
  type Camera, type Material,
} from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import type { VegDriver } from '../../runtime/driver';
import { denseHolds } from '../gate';
import { DenseHost } from '../host';
import { readLayout } from '../layout';
import { uploadPaced } from '../stream';
import type { DenseBuild, DenseClear, DenseInstance, DenseTree, V3 } from '../types';
import { offload } from '../work';
import { standRearrange } from '../zones';
import { grow, LEAN_KINDS, VF, type Kind, type Model } from './grow';
import { standPatches } from './patch';
import { look, materials, STORE_W, STRIDE } from './material';
import { silverGrove, silverOn, type SilverForm } from './silver';
import { gapsOn, hostGuests, moreOn, standHides, standRedraws, stands, standTreeRedraws, standsOn, trimOn, type StandUplight } from './state';
import { buildTrees, type StandTree } from './trees';

const PACK = 'vegetation/dense/stands.pack.bin';
/** Planting on the remaining stretches, with its own copy of the second atlas and the tree models. */
const GAPS = 'vegetation/dense/stands-gaps.pack.bin';
const CHUNK = 64, BUDGET = 220e3;
/** Room for plants other layers add. */
const GUESTS = 48;
const VARIANTS: Record<Kind, number> = { bismarck: 6, young: 3, coconut: 6, ribbon: 4, lady: 4, cycad: 2, strap: 3, silverstrap: 2, shrub: 2,
  king: 4, date: 4, sago: 3, cane: 3, traveller: 3, lowfan: 3, clump: 4, dracaena: 3, bromeliad: 3, cordyline: 2, oil: 3, areca: 3, fern: 3, reed: 3, alexandra: 3, grove: 4, groveyoung: 2 };
const TALL = new Set<Kind>(['bismarck', 'young', 'grove', 'groveyoung', 'coconut', 'ribbon', 'king', 'date', 'cane', 'traveller', 'lowfan', 'oil', 'areca', 'alexandra']);
/** Tall plants that scale evenly, so their several stems or their fan keep their shape. */
const EVEN = new Set<Kind>(['cane', 'traveller']);
/** Mid-sized planting. */
const MID = new Set<Kind>(['lady', 'sago', 'clump', 'dracaena', 'reed']);
const GAIN: Partial<Record<Kind, number>> = { ribbon: 0.6, king: 1.0, date: 0.8, cane: 0.9, traveller: 0.65, lowfan: 0.7, clump: 0.9, sago: 0.7, dracaena: 0.8, bromeliad: 1.6, cordyline: 1.5, oil: 0.8, areca: 1.0, fern: 1.0, reed: 0.9, alexandra: 1.0 };
/** Nominal crown width each kind was grown at. */
const NOMINAL: Record<Kind, number> = { bismarck: 6.6, young: 5.6, coconut: 8.2, ribbon: 5, lady: 2.6, cycad: 2.4, strap: 2.5, silverstrap: 2.5, shrub: 2.5,
  king: 6.8, date: 7.6, sago: 3.6, cane: 4.8, traveller: 7.4, lowfan: 3.5, clump: 2.6, dracaena: 3.2, bromeliad: 2.5, cordyline: 2.5, oil: 8.4, areca: 5.4, fern: 2.8, reed: 2.8, alexandra: 6.8, grove: 7.2, groveyoung: 6 };

/** `caps` limits the height of a track palm at [x, z, height] to keep a landmark in view. */
interface Layout { kinds: Kind[]; plants: number[][]; drop: string[]; clear: DenseClear[]; caps?: [number, number, number][];
  /** Stands added on the east path, the grove approach and the south carousel. */
  more?: { plants: number[][]; drop: string[] } }
/** [model, x, y, z, height, crown, clearance, uplight, s, extra clearance on the road side] */
interface Gaps { kinds: Kind[]; plants: number[][]; drop: string[]; models: string[]; trees: number[][]; treeDrop: string[] }
interface Plant { kind: Kind; pos: V3; h: number; w: number; yaw: number; lean: [number, number]; up: number; road: number; out: number; fill?: number; seed: number; v: number; form?: SilverForm;
  /** Whether a patch shows this plant now. `own` plants stand where the patch put them. */
  shown?: () => boolean; own?: boolean }
interface TrackPalms { palms: { p: V3; h: number }[]; uplights: V3[]; hidePalms?(): () => void }

const hash = (s: number) => { let h = Math.imul((s | 0) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const s16 = (v: number) => clamp(Math.round(v * 1024), -32768, 32767) & 0xffff;
const s8 = (v: number) => clamp(Math.round(v * 127), -127, 127) & 255;
const u8 = (v: number) => Math.round(clamp(v, 0, 1) * 255);
const c8 = (v: number) => u8(Math.sqrt(Math.max(0, v) / 0.5));

function pack(src: Float32Array) {
  const D = new Uint32Array((src.length / VF) * 8);
  for (let i = 0, o = 0; i < src.length; i += VF, o += 8) {
    D[o] = s16(src[i]) | (s16(src[i + 1]) << 16);
    D[o + 1] = s16(src[i + 2]) | (src[i + 11] << 16) | (Math.round(clamp(src[i + 14], 0, 1) * 4095) << 20);
    D[o + 2] = DataUtils.toHalfFloat(src[i + 6]) | (DataUtils.toHalfFloat(src[i + 7]) << 16);
    D[o + 3] = c8(src[i + 8]) | (c8(src[i + 9]) << 8) | (c8(src[i + 10]) << 16) | (u8(src[i + 12]) << 24);
    D[o + 4] = s8(src[i + 3]) | (s8(src[i + 4]) << 8) | (s8(src[i + 5]) << 16) | (u8(src[i + 13]) << 24);
    D[o + 5] = u8(src[i + 15]) | (u8(src[i + 16]) << 8) | (u8(src[i + 17]) << 16) | (u8(src[i + 18]) << 24);
    D[o + 6] = u8(src[i + 19]) | (u8(src[i + 20]) << 8);
  }
  return D;
}

type Stored = Omit<Model, 'lods'> & { lods: [number, number][] };
const grown = new Map<string, Omit<Model, 'lods'> & { lods: Uint32Array[] }>();
const atlases = new Map<string, Promise<DataTexture>>();
const loadAtlas = (name = `${PACK}/stands.webp`) => {
  let a = atlases.get(name);
  if (!a) atlases.set(name, (a = readAtlas(name).catch((e) => { atlases.delete(name); throw e; })));
  return a;
};
const readAtlas = (name: string) => assetIO.read(name).then((buf) => offload({ type: 'atlas', buf })).then((mips) => {
  const t = new DataTexture(mips[0].data, mips[0].w, mips[0].h, RGBAFormat);
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4; t.generateMipmaps = false;
  t.mipmaps = mips.map((m) => ({ data: m.data, width: m.w, height: m.h })) as unknown as typeof t.mipmaps;
  t.needsUpdate = true;
  return t;
});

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

interface Live { q: Plant; m: Stored; H: number; R: number; cy: number; hy: number; tall: boolean; gone?: boolean; guest?: boolean }

/** The tall palm that takes over an uplight meant for the plant at `p`. */
function nearest(live: readonly { q: Plant; gone?: boolean }[], p: readonly number[]) {
  let best = -1, bd = 7;
  live.forEach(({ q, gone }, i) => { if (gone || q.own || !TALL.has(q.kind)) return; const d = Math.hypot(q.pos[0] - p[0], q.pos[2] - p[2]); if (d < bd) { bd = d; best = i; } });
  return best;
}

/** Draw the broadleaf trees beside the palms. Without them the palms still stand. */
function withTrees(palms: DenseBuild, trees: StandTree[], ready: { ok: boolean }, lean: boolean): DenseBuild {
  if (!trees.length) return palms;
  return async (p) => {
    const grownTrees = buildTrees(p, GAPS, trees, lean).catch((e) => { console.warn('[vegdense] stand trees', e); return null; });
    let a: DenseInstance;
    try { a = await palms(p); } catch (e) { (await grownTrees)?.dispose(); throw e; }
    const b = await grownTrees;
    if (!b) return a;
    ready.ok = true;
    a.object.add(b.object);
    return {
      object: a.object,
      update(cam, dt) { a.update(cam, dt); b.update(cam, dt); },
      stats() { const s = a.stats(), t = b.stats(); return { ...s, tris: s.tris + t.tris, draws: s.draws + t.draws, texMB: +(s.texMB + t.texMB).toFixed(1), trees: t }; },
      dispose() { b.dispose(); a.dispose(); },
    };
  };
}

/** `grove` is drawn in place of `list`; `swap` lets a live switch return to `list`. */
function builder(list: Plant[], relit: { f: () => void }, second: string, lean: boolean, grove?: Plant[], swap?: { f: (on: boolean) => void }): DenseBuild {
  return async (p) => {
    const texP = Promise.all([loadAtlas(), loadAtlas(`${second}/grove.webp`).catch(() => null)]); texP.catch(() => {});
    const keyOf = (q: Plant) => `${q.kind}/${q.v}${lean && LEAN_KINDS.has(q.kind) ? '/lean' : ''}`;
    const keys = [...new Set([...(grove ?? list), ...(swap ? list : [])].map(keyOf))];
    for (const k of keys) {
      if (grown.has(k)) continue;
      const [kind, v, light] = k.split('/'), m = grow(kind as Kind, +v, !!light);
      grown.set(k, { ...m, lods: m.lods.map(pack) });
      await p.stream.breathe();
      if (p.signal.aborted) throw new Error('aborted');
    }
    const [tex, tex2] = await texP;
    const total = keys.reduce((n, k) => n + grown.get(k)!.lods.reduce((a, l) => a + l.length / 8, 0), 0);
    const rows = Math.max(1, Math.ceil((total * 2) / STORE_W)), D = new Uint32Array(rows * STORE_W * 4), stored = new Map<string, Stored>();
    let at = 0;
    for (const k of keys) { const m = grown.get(k)!; stored.set(k, { ...m, lods: m.lods.map((l) => { D.set(l, at * 8); const r: [number, number] = [at, l.length / 8]; at += r[1]; return r; }) }); }
    const store = new DataTexture(D, STORE_W, rows, RGBAIntegerFormat, UnsignedIntType);
    store.internalFormat = 'RGBA32UI'; store.minFilter = store.magFilter = NearestFilter; store.generateMipmaps = false; store.needsUpdate = true;
    const { lit, depth } = materials(store, tex, tex2 ?? tex, lean);
    const sent = !denseHolds(p.ctx.params) ? Promise.all([uploadPaced(p.ctx.renderer, tex), ...(tex2 ? [uploadPaced(p.ctx.renderer, tex2)] : []), uploadPaced(p.ctx.renderer, store)]) : null;
    sent?.catch(() => {});

    const N = Math.max(list.length, grove?.length ?? 0), inst = new Float32Array((N + GUESTS) * STRIDE), spheres: Sphere[] = [];
    const place = (q: Plant, i: number): Live => {
      const m = stored.get(keyOf(q))!, tall = TALL.has(q.kind);
      let sx: number, sy: number, ty: number;
      if (EVEN.has(q.kind)) { sy = ty = clamp(q.h / m.height, 0.7, 1.35); sx = sy * clamp(q.w / (NOMINAL[q.kind] * sy), 0.85, 1.15); }
      else if (tall) {
        sx = clamp(q.w / NOMINAL[q.kind], 0.8, 1.25); sy = sx;
        ty = clamp((q.h - (m.height - m.top) * sy) / m.top, 0.55, 1.8);
      } else { sy = ty = clamp(q.h / (q.kind === 'lady' ? 2 : m.height), 0.6, 1.6); sx = q.kind === 'lady' ? 1 : clamp(q.w / NOMINAL[q.kind], 0.7, 1.4); }
      if (q.form) { sx = sy = q.form.crown; ty = q.form.trunk; }
      const Y = (y: number) => (y < m.top ? y * ty : m.top * ty + (y - m.top) * sy);
      const H = Y(m.height), R = m.radius * sx, cy = Y(m.centre), hy = (H - Y(m.clear)) / 2;
      inst.fill(0, i * STRIDE, (i + 1) * STRIDE);
      inst.set([q.pos[0], q.pos[1], q.pos[2], sx, Math.cos(q.yaw), Math.sin(q.yaw), ty, sy, 0, 0, m.top, q.seed, 0, 1, q.lean[0], q.lean[1]], i * STRIDE);
      inst.set([cy, R, hy, 0, 1, 0, tall ? (q.seed - 0.5) * 0.4 : 0, q.road], i * STRIDE + 32);
      spheres[i] = new Sphere(new Vector3(q.pos[0] + q.lean[0] / 2, q.pos[1] + H * 0.55, q.pos[2] + q.lean[1] / 2), Math.max(H * 0.6, R * 1.3) + 1);
      return { q, m, H, R, cy, hy, tall };
    };
    let live = (grove ?? list).map(place), own = live.length;
    // Crowns crowded by neighbours, and planting beneath them, see less sky.
    const crowd = (a: Live, i: number) => {
      let c = 0;
      for (const b of live) {
        if (a === b || !b.tall || (b.guest && !a.guest) || (b.q.own && !a.q.own)) continue;
        const d = Math.hypot(a.q.pos[0] - b.q.pos[0], a.q.pos[2] - b.q.pos[2]);
        if (d < 9) c += clamp(1 - d / (a.tall ? (a.R + b.R) * 1.1 : b.R * 1.3), 0, 1) * (a.tall && b.H < a.H - 1.5 ? 0.3 : 1);
      }
      inst[i * STRIDE + 36] = (a.tall ? 1 - 0.3 * clamp(c / 2.5, 0, 1) : 1 - 0.35 * clamp(c, 0, 1)) * (a.q.fill ?? 1);
      inst[i * STRIDE + 37] = (a.tall ? 0.5 : 0.6) * clamp(1 - a.q.out / 22, 0, 1);
    };
    live.forEach(crowd);

    const mask = () => {
      for (const a of live) {
        const [x, y, z] = a.q.pos; a.gone = !!a.q.shown && !a.q.shown();
        if (a.gone || a.guest || a.q.own) continue;
        for (const t of standHides) if (t(x, y, z, a.H, a.R * 2, a.tall)) { a.gone = true; break; }
      }
    };
    let litCount = 0;
    const relight = () => {
      litCount = 0; mask();
      const lamps = (stands.lamps ?? []).filter((f) => f.kind === 0 && f.r > 4);
      // Each downlight hung in a crown belongs to the nearest tall palm.
      const host = new Map<number, (typeof lamps)[number]>();
      for (const f of lamps) {
        let best = -1, bd = f.dapple > 0.28 ? 5 : 7;
        live.forEach((a, i) => { if (a.gone || a.guest || a.q.own || !a.tall || a.H < 7) return; const d = Math.hypot(a.q.pos[0] + a.q.lean[0] - f.p[0], a.q.pos[2] + a.q.lean[1] - f.p[2]); if (d < bd) { bd = d; best = i; } });
        if (best >= 0) host.set(best, f);
      }
      // Uplights the garden light staked out for replaced plants go to the nearest palm.
      const given = new Map<number, StandUplight>();
      const mine = live.length > own ? live.slice(0, own) : live;
      for (const u of stands.uplights) {
        const i = nearest(mine, u.pos);
        if (i >= 0 && !given.has(i)) given.set(i, u);
      }
      const washes = live.filter((a) => !a.tall && a.q.up > 0 && !(a.gone && a.q.shown)).map(({ q, H }) => ({ p: [q.pos[0] + Math.cos(q.road) * 0.7, q.pos[1] + H * 0.3, q.pos[2] + Math.sin(q.road) * 0.7] as V3, k: q.up, own: !!q.own }));
      const taken = [...given.keys(), ...host.keys()].map((i) => live[i].q.pos);
      const crowded = (p: V3) => taken.some((t) => Math.hypot(t[0] - p[0], t[2] - p[2]) < 8);
      live.forEach((a, i) => {
        const { q } = a, o = i * STRIDE + 16, [x, y, z] = q.pos, silver = q.kind === 'bismarck' || q.kind === 'young' || !!q.form;
        inst.fill(0, o, o + 16); inst[i * STRIDE + 35] = 0;
        const g = silver ? 0.85 : GAIN[q.kind] ?? (a.tall ? 1.1 : 1.4), col: V3 = silver ? [1, 0.86, 0.66] : [1, 0.84, 0.58];
        let slot = 0;
        const put = (P: V3, k: number, ref: number) => { if (slot > 1) return; inst.set([P[0], P[1], P[2], k * g, col[0], col[1], col[2], ref], o + slot++ * 8); };
        const f = host.get(i), u = given.get(i);
        if (f) {
          // The lamp sits just under the crown on the path side.
          const r = Math.min(a.R * 0.4, 1.4);
          put([q.lean[0] + Math.cos(q.road) * r, a.cy - a.hy * 0.45, q.lean[1] + Math.sin(q.road) * r], 1.3, a.R * 0.6);
          inst[i * STRIDE + 35] = 1;
        }
        const up = f ? 0 : u ? clamp(u.strength ?? 1, 0.7, 1.1) : a.tall && !a.guest && !q.own && !q.form?.lit && crowded(q.pos) ? 0 : q.up;
        if (!a.tall) {
          // One spot at the front of a bed washes the plants around it.
          let w: V3 | null = null, wk = 0, wd = 3.2;
          for (const s of washes) { if (s.own && !q.own) continue; const d = Math.hypot(s.p[0] - x, s.p[2] - z); if (d < wd) { wd = d; w = s.p; wk = s.k; } }
          if (w) { put([w[0] - x, w[1] - y, w[2] - z], wk, q.kind !== 'lady' && GAIN[q.kind] ? (MID.has(q.kind) ? 1.2 : 1.3) : 1.05); inst[i * STRIDE + 35] = 2; }
        } else if (up > 0) {
          let ang = q.road + (q.seed - 0.5) * 1.3;
          if (u?.from && Math.hypot(u.from[0] - x, u.from[2] - z) > 0.5) ang = Math.atan2(u.from[2] - z, u.from[0] - x);
          const r = clamp(a.R * 0.55, 1.2, 2.2);
          put([q.lean[0] * 0.6 + Math.cos(ang) * r, 0.3, q.lean[1] * 0.6 + Math.sin(ang) * r], up, a.cy - a.hy * 0.4);
        }
        if (f || up > 0) litCount++;
        if (!f) {
          // Spill from the nearest path lamp.
          let best: (typeof lamps)[number] | null = null, bd = 14;
          for (const l of lamps) { const d = Math.hypot(l.p[0] - x, l.p[2] - z); if (d < bd && l.p[1] - y > 3) { bd = d; best = l; } }
          if (best) put([best.p[0] - x, best.p[1] - y, best.p[2] - z], (a.tall ? 0.25 : 0.25) * (best.dapple > 0 ? 1 : 0.5), 5);
        }
      });
    };
    relight();

    const budget = (p.budget.tris || BUDGET) * 0.92, lv = [1, 1, 1.25, 1.5, 1.8][p.level] ?? 1;
    const LOD = [42 * lv, 110 * lv], FAR = 380 * lv, SHADOW = 80, SHADOW_TRIS = 40e3;
    const tmpl = [new BufferAttribute(new Float32Array(CHUNK * 6), 3), new BufferAttribute(new Float32Array(CHUNK * 6), 3)];
    const Q = [0, 1, 2, 2, 1, 3], idx = Array.from({ length: CHUNK * 3 }, (_, k) => Math.floor(k / 6) * 4 + Q[k % 6]);
    const view = new Batch(tmpl, idx, lit, Math.ceil((budget * 1.8) / CHUNK) + 1024), cast = new Batch(tmpl, idx, lit, Math.ceil((SHADOW_TRIS * 1.6) / CHUNK) + 256);
    view.mesh.name = 'dense-stands'; view.mesh.receiveShadow = true; view.mesh.renderOrder = -5;
    cast.mesh.name = 'dense-stands-casters'; cast.mesh.castShadow = true; cast.mesh.customDepthMaterial = depth; cast.mesh.userData.shadowAlways = true; cast.mesh.userData.casterOnly = true; cast.mesh.userData.noReflection = true;
    cast.mesh.frustumCulled = true; cast.mesh.receiveShadow = true;
    cast.geo.boundingSphere = new Sphere(new Vector3(), 1e6);
    cast.mesh.intersectsFrustum = (f) => !!(f as unknown as { shadowCascade?: boolean }).shadowCascade;
    const root = new Group(); root.name = 'dense-stands-root'; root.add(view.mesh, cast.mesh);

    const fr = new Frustum(), M = new Matrix4(), eye = new Vector3(), last = new Vector3(1e9, 0, 0), dirv = new Vector3(), lastDir = new Vector3();
    const order: number[] = [], casters: number[] = [], dist = new Float32Array(N + GUESTS), byDist = (a: number, b: number) => dist[a] - dist[b];
    const sizeOf = (a: Live) => (a.q.form?.back ? 2.2 : a.tall ? 1 : MID.has(a.q.kind) ? 1.5 : 2.2), reachOf = (a: Live) => (a.tall ? FAR : MID.has(a.q.kind) ? 160 : 110);
    let size = live.map(sizeOf), reach = live.map(reachOf);
    let scale = 1, goal = 1;
    const pick = (d: number, k: number) => (d < LOD[0] * k ? 0 : d < LOD[1] * k ? 1 : 2);
    // Past this share of the nearest range a lightened copy of the nearest level stands in for it.
    const level = (i: number, l: number, k: number) => { const L = live[i].m.lods; return l === 0 && L[3] && dist[i] > LOD[0] * k * 0.5 ? L[3] : L[l]; };
    const update = (cam: Camera, dt = 0) => {
      cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(dirv);
      const moved = eye.distanceToSquared(last);
      if (moved < 1 && dirv.dot(lastDir) > 0.9995 && (scale === goal || !dt)) return;
      last.copy(eye); lastDir.copy(dirv);
      fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      order.length = casters.length = 0; cast.n = cast.tris = view.n = view.tris = 0;
      const omni = p.stream.omni(), cap = budget * p.stream.scale(), sunny = (p.ctx.env?.night ?? 0) < 0.6;
      for (let i = 0; i < live.length; i++) {
        if (live[i].gone) continue;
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
      const cost = (k: number) => { let c = 0; for (const i of order) c += level(i, pick(dist[i], k), k)[1] / 2; return c; };
      goal = 1; while (goal > 0.2 && cost(goal) > cap) goal *= 0.9;
      scale = moved > 400 || Math.abs(goal - scale) < 0.01 ? goal : scale + (goal - scale) * Math.min(1, Math.max(dt, 0) * 2);
      for (const i of order) {
        const d = dist[i], l = pick(d, scale), L = live[i].m.lods;
        if (l === 2 && view.tris > cap * 1.3) break;
        const band = LOD[l] * scale * 0.12, f = l < 2 ? (d - (LOD[l] * scale - band)) / band : 0;
        if (f > 0) { view.push(inst, i * STRIDE, level(i, l, scale), f, 1); view.push(inst, i * STRIDE, L[l + 1], 0, f); }
        else view.push(inst, i * STRIDE, level(i, l, scale), clamp((d / size[i] - reach[i] * 0.9) / (reach[i] * 0.1), 0, 1), 1);
      }
      view.commit(); cast.commit();
    };
    const redraw = (relit.f = () => { relight(); last.x = 1e9; update(p.ctx.camera, 0); });
    standRedraws.add(redraw);
    const kinds = new Map<string, string[]>();
    for (const k of keys) { const kind = k.split('/')[0]; kinds.set(kind, [...(kinds.get(kind) ?? []), k]); }
    const unhost = hostGuests('plants', {
      set(more) {
        live.length = own;
        for (const g of more) {
          const have = kinds.get(g.kind), i = live.length;
          if (!have || !TALL.has(g.kind as Kind) || i >= own + GUESTS) continue;
          const seed = hash(Math.round(g.pos[0] * 10) * 7919 + Math.round(g.pos[2] * 10));
          const v = +have[Math.floor(seed * have.length) % have.length].split('/')[1];
          const a = place({ ...g, kind: g.kind as Kind, seed, v }, i);
          a.guest = true; live.push(a); size[i] = sizeOf(a); reach[i] = reachOf(a);
        }
        for (let i = own; i < live.length; i++) crowd(live[i], i);
        redraw();
      },
    });
    if (grove && swap) swap.f = (on) => {
      const guests = live.slice(own).map((a) => a.q);
      live = (on ? grove : list).map(place); own = live.length;
      guests.forEach((g) => { const a = place(g, live.length); a.guest = true; live.push(a); });
      live.forEach(crowd); size = live.map(sizeOf); reach = live.map(reachOf); redraw();
    };
    await sent;
    update(p.ctx.camera);
    let gone = false;
    return {
      object: root, update,
      stats: () => ({ tris: view.tris, draws: view.n ? 1 : 0, texMB: Math.round((D.byteLength + (2048 * 2048 + (tex2 ? 1024 * 1024 : 0)) * 4 * 1.33) / 1e5) / 10, models: keys.length, lit: litCount, lod: +scale.toFixed(2), stands: true }),
      dispose() { if (gone) return; gone = true; unhost(); relit.f = () => {}; standRedraws.delete(redraw); root.removeFromParent(); for (const x of [view.geo, cast.geo, lit, depth, store]) x.dispose(); },
    };
  };
}

export interface Stands { sync(): void; dispose(): void }

/** Build the stands beside the track's own kit and withhold the kit trees they replace. */
export async function startStands(ctx: WorldContext, veg: VegDriver, track: string, main: () => DenseHost | null, adopt: (h: DenseHost) => void, release: (h: DenseHost) => void, alive: () => boolean): Promise<Stands | null> {
  if (track !== 'supertree-loop' || !standsOn(ctx.params.raw) || ctx.params.raw.has('vegdenseparts')) return null;
  const [read, gaps, found] = await Promise.all([assetIO.tryJson<Layout>(`${PACK}/layout.json`), gapsOn(ctx.params.raw) ? assetIO.tryJson<Gaps>(`${GAPS}/gaps.json`) : null, standPatches(ctx)]);
  if (!read || !alive()) return null;
  let L = read.more && moreOn(ctx.params.raw) ? { ...read, plants: [...read.plants, ...read.more.plants], drop: [...read.drop, ...read.more.drop] } : read;
  const trim = !!gaps && trimOn(ctx.params.raw);
  const patches = gaps ? found.map((f) => ({ ...f, on: true, drop: new Set(f.plan.drop), undo: null as (() => void) | null })) : [];
  /** Stand plants and trees a patch takes out show only while it is off. */
  const held = (x: number, z: number) => { const p = patches.find((q) => q.plan.hide.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 0.25)); return p ? { shown: () => !p.on } : {}; };
  if (gaps) {
    const kinds = [...L.kinds, ...gaps.kinds.filter((k) => !L.kinds.includes(k))], to = gaps.kinds.map((k) => (VARIANTS[k] ? kinds.indexOf(k) : -1));
    L = { ...L, kinds, plants: [...L.plants, ...gaps.plants.map((q) => [to[q[0]], ...q.slice(1)])], drop: [...L.drop, ...gaps.drop] };
  }
  const own = ctx.race?.root.getObjectByName('supertree-loop-setpieces')?.userData.relight as TrackPalms | undefined;
  const tr = ctx.race?.track, made = ctx.services?.get<{ madeGround?: (x: number, z: number) => number }>('trackside')?.madeGround;
  const list: Plant[] = [];
  const move = standRearrange();
  let added = 0;
  const add = (q: Omit<Plant, 'seed' | 'v'>) => {
    const i = added++, n = VARIANTS[q.kind], seed = hash(Math.round(q.pos[0] * 10) * 7919 + Math.round(q.pos[2] * 10));
    const m = move ? move([q.pos[0], q.pos[1], q.pos[2]], q.h, q.w, TALL.has(q.kind)) : { pos: q.pos, height: q.h };
    if (m) list.push({ ...q, pos: m.pos, h: m.height, seed, v: (Math.floor(hash(i + 17) * n) + i) % n });
  };
  const fixed = own?.hidePalms ? own.palms : [];
  fixed.forEach((o, i) => {
    const [x, y, z] = o.p, m = tr?.project({ x, y, z });
    const road = m ? Math.atan2(m.center.z - z, m.center.x - x) : 0, out = m ? Math.max(0, Math.hypot(m.center.x - x, m.center.z - z) - m.halfWidth) : 6;
    const h = hash(i * 31 + 7), cap = L.caps?.find((c) => Math.hypot(c[0] - x, c[1] - z) < 1)?.[2] ?? Infinity;
    const young = o.h < 3 && out > 6.5, H = 8.6 + (o.h - 2.4) * 0.6 + h * 0.8;
    const lit = own!.uplights.some((u) => Math.hypot(u[0] - x, u[2] - z) < 3.5);
    add({ kind: young ? 'young' : 'bismarck', pos: [x, y, z], h: young ? 5 + h : clamp(cap, Math.min(H, Math.max(6.4, o.h + 2.6)), H), w: young ? 5.6 : (6.3 + h * 0.7) * (cap < H ? 0.9 : 1), yaw: h * 6.283, lean: [0, 0], up: lit ? 0.9 : 0, road, out });
  });
  for (const [k, x, y, z, h, w, yaw, lx, lz, up, road, out, fill] of L.plants) {
    const kind = L.kinds[k];
    if (!kind) continue;
    if (TALL.has(kind) && fixed.some((o) => Math.hypot(o.p[0] - x, o.p[2] - z) < 3.4)) continue;
    const g = made?.(x, z) ?? -Infinity;
    add({ kind, pos: [x, Number.isFinite(g) ? g : y, z], h, w, yaw, lean: [lx, lz], up, road, out, fill, ...held(x, z) });
  }
  for (const p of patches) for (const [k, x, y, z, h, w, yaw, lx, lz, up, road, out, fill] of p.plan.plants) {
    const kind = p.plan.kinds[k] as Kind, n = VARIANTS[kind];
    if (!n) continue;
    const i = added++, seed = hash(Math.round(x * 10) * 7919 + Math.round(z * 10)), g = made?.(x, z) ?? -Infinity;
    list.push({ kind, pos: [x, Number.isFinite(g) ? g : y, z], h, w, yaw, lean: [lx, lz], up, road, out, fill, seed, v: (Math.floor(hash(i + 17) * n) + i) % n, own: true, shown: () => p.on });
  }
  if (!list.length) return null;
  const trees = list.filter((q) => !q.own).map((q, i) => ({ id: `stand-${i}`, pos: q.pos, form: TALL.has(q.kind) ? 'stand-palm' : 'stand-low-palm', height: q.h, crown: q.w, clear: TALL.has(q.kind) ? q.h * 0.55 : 0 }));
  const relit = { f: () => {} };
  const drop = new Set(L.drop), skip = (t: DenseTree) => drop.has(t.id) || patches.some((p) => p.on && p.drop.has(t.id));
  const seat = (x: number, y: number, z: number): V3 => { const g = made?.(x, z) ?? -Infinity; return [x, Number.isFinite(g) ? g : y, z]; };
  const grove = silverOn(ctx.params.raw) ? silverGrove(list, hash, seat) : undefined, swap = ctx.params.raw.get('mm.silver-palms') === 'dev' ? { f: (_on: boolean) => {} } : undefined;
  if (swap) (window as any).__silverPalms = { set: (on: boolean) => swap.f(on) };
  const broad: StandTree[] = (gaps?.trees ?? []).map(([k, x, y, z, h, w, clear, up, s, keep]) => ({ model: gaps!.models[k], pos: seat(x, y, z), h, w, clear, up, s, keep: keep ?? 0, ...held(x, z) }));
  for (const p of patches) for (const [k, x, y, z, h, w, clear, up, s, keep, lod] of p.plan.trees) broad.push({ model: p.plan.models[k], pos: seat(x, y, z), h, w, clear, up, s, keep: keep ?? 0, lod: lod || 1, own: true, shown: () => p.on });
  const ready = { ok: false };
  const key = (p: readonly number[]) => `${Math.round(p[0] * 2)},${Math.round(p[2] * 2)}`;
  const spots = new Set(fixed.map((o) => key(o.p)));
  for (const t of main()?.layout.trees ?? []) if (skip(t)) spots.add(key(t.pos));
  const tallOnes = list.filter((q) => TALL.has(q.kind)).map((q) => ({ q }));
  const owns = (p: readonly number[]) => spots.has(key(p)) && nearest(tallOnes, p) >= 0;
  const host = new DenseHost(ctx, veg, readLayout({ trees, clear: L.clear }, track), { modules: { palms: { build: withTrees(builder(list, relit, gaps ? GAPS : PACK, trim, grove, swap), broad, ready, trim) } }, clearAll: true, hidden: true, budget: BUDGET, unlisted: true });
  await host.load();
  if (!alive() || !host.count) { host.dispose(); return null; }
  // Uplights of kit trees replaced by broadleaf trees are retired, so nearby palms stay as they were.
  const retired = new Set<string>();
  if (ready.ok) {
    const was = new Set(gaps!.treeDrop);
    for (const t of main()?.layout.trees ?? []) if (was.has(t.id)) retired.add(key(t.pos));
    for (const id of was) drop.add(id);
  }
  const shades = (p: readonly number[]) => retired.has(key(p));
  let on: DenseHost | null = null;
  // A kit rebuilt for another tier or zone withholds the same trees.
  const sync = () => { const m = main(); if (m !== on) { on = m; m?.withhold(skip); } };
  sync();
  const undo = fixed.length ? own!.hidePalms!() : null;
  stands.owns = owns; stands.shades = shades;
  const lamps = () => relit.f();
  stands.onLamps = lamps;
  relit.f();
  adopt(host);
  for (const p of patches) {
    const set = (v: boolean) => { p.on = v; relit.f(); standTreeRedraws.forEach((f) => f()); on?.withhold(skip); };
    p.undo = (await Promise.resolve(p.patch.attach?.({ ctx, veg, track, adopt, release, set, stats: () => host.stats().parts.palms }, p.plan)).catch((e) => { console.warn('[vegdense] stand patch', e); return null; })) ?? null;
  }
  if (ctx.params.raw.has('vegdebug')) (window as any).__palmC = { look, stats: () => host.stats().parts.palms };
  return {
    sync,
    dispose() {
      for (const p of patches) { p.undo?.(); p.undo = null; }
      if (stands.onLamps === lamps) stands.onLamps = null;
      if (stands.owns === owns) { stands.owns = stands.shades = null; stands.uplights = []; }
      undo?.(); on?.withhold(null); release(host);
    },
  };
}
