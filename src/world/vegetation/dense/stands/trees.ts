/**
 * Broadleaf trees of the authored stands on supertree-loop: grown models with lopsided open crowns,
 * limbs in view and the light of their uplights baked in. Every tree is drawn from one geometry store
 * in a single call.
 */
import {
  BufferAttribute, DynamicDrawUsage, Frustum, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  Matrix4, Mesh, Sphere, Vector3, type Camera, type CompressedTexture, type Material,
} from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { AssetPack, assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import type { AtlasManifest, PlantLod } from '../../core/model';
import { kernel } from '../../runtime/bridge';
import { leafGrade } from '../../runtime/grade';
import { readModel } from '../../runtime/heroPack';
import { hostGuests, standTreeHides, standTreeRedraws, type GuestTree } from './state';
import type { MergedLod } from '../../runtime/merge';
import { CHUNK, GeometryStore, QUAD, type StoreRange } from '../../runtime/store';
import { denseHolds } from '../gate';
import { denseHook } from '../host';
import { uploadPaced } from '../stream';
import type { DenseInstance, DensePart, V3 } from '../types';
import { materials } from './tree-material';

interface ModelInfo { file: string; species: string; h: number; w: number; clear: number; bole?: number; lo: number[]; hi: number[] }
/** One authored tree. `model` names a model in the pack; `keep` is extra clearance held on the road side. */
export interface StandTree { model: string; pos: V3; h: number; w: number; clear: number; up: number; s: number; keep: number;
  /** Whether a patch shows this tree now. `own` trees stand where the patch put them, whatever other layers hide. */
  shown?: () => boolean; own?: boolean; lod?: number }

const STRIDE = 32;
/** Room for trees other layers add. */
const GUESTS = 32;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const hash = (s: number) => { let h = Math.imul((s | 0) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

/** Scales that bring a model to a layout tree. The trunk below the fork alone stretches to reach the clearance. */
function fit(t: StandTree, m: ModelInfo, floor = 0) {
  const knee = Math.max(0.5, m.bole ?? m.clear * 0.85), span = m.h - knee;
  // A crown with depth covers more of the view than its width alone, so it sits a little inside the layout's size.
  const inset = m.species === 'frangipani' ? 1 : 0.88;
  let H = t.h * (m.species === 'frangipani' ? 1 : 0.95);
  const sy0 = H / m.h;
  // `floor` and the layout's clearance are measured where the crown begins.
  const lift = (m.clear * 0.85 - knee) * sy0;
  let k = clamp(t.clear * 0.85 - lift, knee * sy0 * 0.8, knee * sy0 * 1.15);
  if (floor - lift > k) k = Math.min(floor - lift, knee * sy0 * 1.4);
  // A raised crown keeps most of its depth.
  H = Math.max(H, k + span * sy0 * 0.8);
  const sy = (H - k) / span, ty = k / knee;
  const sx = clamp((t.w * inset) / m.w, sy * 0.75, sy * 1.25);
  const Y = (y: number) => (y < knee ? y * ty : k + (y - knee) * sy);
  return { knee, sx, sy, ty, H, W: m.w * sx, Y };
}

/** The same for a guest tree, whose trunk stretches further to carry its crown over the path. */
function fitGuest(t: GuestTree, m: ModelInfo) {
  const knee = Math.max(0.5, m.bole ?? m.clear * 0.85), span = m.h - knee;
  const sy0 = t.h / m.h, lift = (m.lo[1] - knee) * sy0;
  const k = clamp(t.clear - lift, knee * sy0 * 0.7, Math.max(knee * sy0 * 2.4, knee + 5));
  const H = Math.max(t.h, k + span * sy0 * 0.7);
  const sy = (H - k) / span, ty = k / knee, sx = clamp(t.w / m.w, sy * 0.7, sy * 1.5);
  const Y = (y: number) => (y < knee ? y * ty : k + (y - knee) * sy);
  return { knee, sx, sy, ty, H, W: m.w * sx, Y };
}

/** Gain that brings the brightest tenth of a model's leaves to the same level as every other model's. */
function evenOut(l: PlantLod) {
  const hist = new Uint32Array(256);
  let n = 0;
  for (const { atlas, geometry: g } of l.parts) if (atlas === 'leaf') for (let k = 0; k < g.vertexCount; k++, n++) hist[g.wind[k * 4]]++;
  let acc = 0, top = 255;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.9) { top = i; break; } }
  return clamp(0.5 / Math.max(0.1, (top / 255) ** 2 * 2), 0.75, 1.4);
}

function merge(l: PlantLod, even = 1): MergedLod {
  let count = 0, ni = 0;
  for (const { geometry: g } of l.parts) { count += g.vertexCount; ni += g.index.length; }
  const m: MergedLod = { count, tris: ni / 3, position: new Float32Array(count * 3), normal: new Int8Array(count * 4), uv: new Float32Array(count * 2),
    tint: new Uint8Array(count * 4), wind: new Uint8Array(count * 4), part: new Uint8Array(count * 4), index: new Uint32Array(ni) };
  let v = 0, i = 0;
  for (const { atlas, geometry: g } of l.parts) {
    m.position.set(g.position, v * 3); m.uv.set(g.uv, v * 2); m.tint.set(g.tint, v * 4); m.wind.set(g.wind, v * 4);
    // The baked light is stored as a square root.
    if (atlas === 'leaf') for (let k = 0; k < g.vertexCount; k++) for (let c = 0; c < 2; c++) m.wind[(v + k) * 4 + c] = Math.min(255, Math.round(g.wind[k * 4 + c] * Math.sqrt(even)));
    for (let k = 0; k < g.vertexCount; k++) {
      for (let c = 0; c < 3; c++) m.normal[(v + k) * 4 + c] = Math.round(clamp(g.normal[k * 3 + c], -1, 1) * 127);
      m.part[(v + k) * 4 + 2] = atlas === 'leaf' ? 2 : 0;
    }
    for (let k = 0; k < g.index.length; k++) m.index[i + k] = g.index[k] + v;
    v += g.vertexCount; i += g.index.length;
  }
  return m;
}

async function loadKit(ctx: WorldContext, path: string, used: Set<string>, lean: boolean, breathe?: () => Promise<void>) {
  const pack = await AssetPack.fromBuffer(await assetIO.read(path), path);
  const ktx = new KTX2Loader().detectSupport(ctx.renderer);
  let bytes = 0;
  const tex = async (n: string) => {
    const buf = await pack.read(`${n}.ktx2`);
    const x = await new Promise<CompressedTexture>((ok, no) => ktx.parse(buf, ok, no));
    x.anisotropy = 4;
    for (const m of x.mipmaps as { data: Uint8Array }[]) bytes += m.data.byteLength;
    return x;
  };
  const json = async <T>(n: string) => JSON.parse(await pack.text(n)) as T;
  const [{ trees: all }, man, albedo, surface] = await Promise.all([json<{ trees: ModelInfo[] }>('trees.json'), json<AtlasManifest>('leaves.json'), tex('albedo'), tex('surface')]).finally(() => ktx.dispose());
  const trees = all.filter((t) => used.has(t.file.replace('.bin', '')));
  const lods: MergedLod[][] = [];
  for (const t of trees) {
    const m = await readModel(await pack.read(t.file));
    const even = evenOut(m.lods[0]);
    lods.push(m.lods.map((l) => merge(l, even)));
    await breathe?.();
  }
  const store = new GeometryStore(lods.flat());
  const models = trees.map((t, i) => ({ ...t, lods: lods[i].map((l) => store.range(l)) }));
  const { lit, night, depth } = materials(store.texture, albedo, surface, leafGrade(man), lean);
  if (!denseHolds(ctx.params)) await uploadPaced(ctx.renderer, store.texture);
  return { models: models.map((m) => ({ ...m, file: m.file.replace('.bin', '') })), lit, night, depth, bytes: bytes + store.bytes, dispose() { for (const r of [lit, depth, albedo, surface, store.texture]) r.dispose(); night?.dispose(); } };
}

class Batch {
  geo = new InstancedBufferGeometry(); mesh: Mesh; data: Float32Array; buf: InstancedInterleavedBuffer; n = 0; tris = 0;
  constructor(t: BufferAttribute[], idx: number[], mat: Material, cap: number) {
    this.geo.setAttribute('position', t[0]); this.geo.setAttribute('normal', t[1]); this.geo.setIndex(idx);
    this.data = new Float32Array(cap * STRIDE);
    this.buf = new InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('vegI2', new InterleavedBufferAttribute(this.buf, 4, 0));
    for (let k = 0; k < 7; k++) this.geo.setAttribute(`gtI${k}`, new InterleavedBufferAttribute(this.buf, 4, 4 + k * 4));
    this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    Object.assign(this.mesh.userData, { perfLayer: 'vegetation', noMerge: true, noCull: true, noReflection: true, reflection: false });
  }
  push(src: Float32Array, o: number, r: StoreRange, f0: number, f1: number) {
    const count = r.tris * 2;
    for (let v = 0; v < count; v += CHUNK * 2) {
      const d = this.n * STRIDE;
      if (d + STRIDE > this.data.length) return;
      for (let k = 0; k < STRIDE; k++) this.data[d + k] = src[o + k];
      this.data[d] = r.start + v; this.data[d + 1] = Math.min(CHUNK * 2, count - v); this.data[d + 16] = f0; this.data[d + 17] = f1;
      this.n++;
    }
    this.tris += r.tris;
  }
  commit() {
    this.geo.instanceCount = this.n;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * STRIDE); this.buf.needsUpdate = true; }
  }
}

/** Full night under a moon too dim for its shadows to show. */
const moonlit = () => { const e = kernel?.env; return !!e && e.night >= 0.7 && e.lightIntensity < 0.05; };

/** With `lean`, the trees are lit per vertex at night. */
export async function buildTrees(p: DensePart, path: string, wanted: StandTree[], lean = false): Promise<DenseInstance> {
  const kit = await loadKit(p.ctx, path, new Set(wanted.map((t) => t.model)), lean, p.stream?.breathe);
  const { models, lit, night, depth } = kit;
  const index = new Map(models.map((m, i) => [m.file, i]));
  const list = wanted.filter((t) => index.has(t.model));
  const N = list.length, inst = new Float32Array((N + GUESTS) * STRIDE);
  const track = p.ctx.race?.track;
  const chosen: number[] = [], spheres: Sphere[] = [], size: number[] = [];

  list.forEach((t, i) => {
    const [x, y, z] = t.pos;
    let crowd = 0;
    for (let j = 0; j < N; j++) {
      if (j === i) continue;
      const o = list[j], d = Math.hypot(o.pos[0] - x, o.pos[2] - z);
      const r = (o.w + t.w) / 2;
      if (d < r) crowd += 1 - clamp((d - 0.3 * r) / (0.7 * r), 0, 1);
    }
    const mi = index.get(t.model)!, m = models[mi];
    chosen.push(mi);
    const s = (Math.round(x * 10) * 7919 + Math.round(z * 10)) | 0, R = (k: number) => hash(s * 131 + k * 7919 + i);
    let f = fit(t, m), rx = 0, rz = 0, trim = 0, floor = 0, gap = 99, yaw = R(1) * 6.283;
    if (track) {
      const at = track.project({ x, y, z }, t.s);
      gap = Math.abs(at.lateral) - ((at.lateral > 0 ? at.left?.halfWidth : at.right?.halfWidth) ?? at.halfWidth) - t.keep;
      const dx = at.center.x - x, dz = at.center.z - z, dl = Math.hypot(dx, dz) || 1;
      rx = dx / dl; rz = dz / dl;
      const need = 5.2 + at.center.y - y, low = f.Y(m.clear * 0.85);
      if (gap < f.W * 0.6 && t.h > 7.5 && need > low - 0.5) {
        if (gap > f.W * 0.25) { trim = gap; floor = need; if (need - low > 1.2) f = fit(t, m, need - 1.2); }
        else f = fit(t, m, need);
      }
      // Each model turns its lit side toward drivers coming up the path.
      const back = track.sampleAt(at.s - clamp(dl * 1.1, 12, 24), at.route).center;
      yaw = Math.atan2(back.x - x, back.z - z) + (R(1) - 0.5) * 0.5;
    }
    const cs = Math.cos(yaw), sn = Math.sin(yaw), small = m.species === 'frangipani';
    // Near the road the longer side of a lopsided crown reaches away from it, which keeps the skyline open.
    const reach = ((m.lo[0] + m.hi[0]) / 2) * (cs * rx - sn * rz);
    const mir = gap < 20 && Math.abs(reach) > 0.2 ? (reach > 0 ? -1 : 1) : R(2) < 0.5 ? -1 : 1;
    const lean = small ? 0 : f.H * 0.02 * R(3), la = gap < 20 ? Math.atan2(-rz, -rx) + (R(5) - 0.5) * 2.4 : R(5) * 6.283;
    const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean;
    const mx = ((m.lo[0] + m.hi[0]) / 2) * f.sx * mir, mz = ((m.lo[2] + m.hi[2]) / 2) * f.sx;
    let cx = mx * cs + mz * sn + lx, cz = -mx * sn + mz * cs + lz;
    const y0 = f.Y(m.lo[1]), y1 = f.Y(m.hi[1]);
    const rad = ((m.hi[0] - m.lo[0] + m.hi[2] - m.lo[2]) / 4) * f.sx;
    // The side of the crown over the road draws in as a whole, limbs and leaves together.
    if (!small && (floor > 0 || gap < rad + 2)) {
      const along = cx * rx + cz * rz;
      floor ||= 3;
      trim = clamp((Math.max(gap, 0) + 0.8) / Math.max(rad + along, 1), 0.6, 1);
      if (along > 0) { cx -= rx * along * (1 - trim); cz -= rz * along * (1 - trim); }
    } else trim = floor = 0;
    inst.set([0, 0, 0, 0, x, y, z, f.sx, cs, sn, f.ty, f.sy, f.knee, R(8), 0.88 + R(9) * 0.24, (R(10) - 0.5) * 0.16,
      0, 1, lx, lz, cx, (y0 + y1) / 2, cz, rad, (y1 - y0) / 2, rx, rz, t.up, trim, floor, 1 - 0.12 * Math.min(1, crowd / 2), mir], i * STRIDE);
    spheres.push(new Sphere(new Vector3(x + cx, y + f.H * 0.55, z + cz), Math.max(f.H * 0.6, f.W * 0.7) + 2));
    size.push(clamp(Math.sqrt(13 / Math.max(f.H, f.W)), 0.8, 1.6) * (t.lod ?? 1));
  });

  const guest = (t: GuestTree, i: number, mi: number) => {
    const [x, y, z] = t.pos, m = models[mi], f = fitGuest(t, m);
    const s = (Math.round(x * 10) * 7919 + Math.round(z * 10)) | 0, R = (k: number) => hash(s * 131 + k * 7919);
    let rx = 0, rz = 0, yaw = R(1) * 6.283;
    if (track) {
      const at = track.project({ x, y, z }, t.s), dx = at.center.x - x, dz = at.center.z - z, dl = Math.hypot(dx, dz) || 1;
      rx = dx / dl; rz = dz / dl;
      const back = track.sampleAt(at.s - clamp(dl * 1.1, 12, 24), at.route).center;
      yaw = Math.atan2(back.x - x, back.z - z);
    }
    yaw += t.turn ?? 0;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    // The longer side of a lopsided crown reaches over the path.
    const reach = ((m.lo[0] + m.hi[0]) / 2) * (cs * rx - sn * rz), mir = reach < -0.2 ? -1 : 1;
    const y0 = f.Y(m.lo[1]), y1 = f.Y(m.hi[1]), rad = ((m.hi[0] - m.lo[0] + m.hi[2] - m.lo[2]) / 4) * f.sx;
    // The trunk leans a little; the limbs on the path side reach out for the rest.
    const lean = t.lean ?? 0, bend = Math.min(lean, 1.5), more = lean - bend;
    const stretch = more > 0 ? 1 + Math.min(0.6, more / Math.max(rad * 0.8, 2)) : 0;
    const lx = rx * bend, lz = rz * bend, push = more * 0.4;
    const mx = ((m.lo[0] + m.hi[0]) / 2) * f.sx * mir, mz = ((m.lo[2] + m.hi[2]) / 2) * f.sx;
    const cx = mx * cs + mz * sn + lx + rx * push, cz = -mx * sn + mz * cs + lz + rz * push;
    inst.set([0, 0, 0, 0, x, y, z, f.sx, cs, sn, f.ty, f.sy, f.knee, R(8), 0.92 + R(9) * 0.16, (R(10) - 0.5) * 0.16,
      0, 1, lx, lz, cx, (y0 + y1) / 2, cz, rad, (y1 - y0) / 2, rx, rz, t.up, stretch, stretch ? y1 : 0, 1, mir], i * STRIDE);
    chosen[i] = mi;
    spheres[i] = new Sphere(new Vector3(x + cx, y + f.H * 0.55, z + cz), Math.max(f.H * 0.6, f.W * 0.7) + 2);
    size[i] = clamp(Math.sqrt(13 / Math.max(f.H, f.W)), 0.8, 1.6);
  };

  const budget = 160e3 * ([1, 1, 1.4, 1.8, 2.4][p.level] ?? 1), lv = [1, 1, 1.3, 1.6, 2][p.level] ?? 1;
  const LOD = [55 * lv, 100 * lv, 170 * lv], FAR = 420, SHADOW = 90, SHADOW_TRIS = 40e3;
  const tmpl = [new BufferAttribute(new Float32Array(CHUNK * 6), 3), new BufferAttribute(new Float32Array(CHUNK * 6), 3)];
  const idx = Array.from({ length: CHUNK * 3 }, (_, k) => Math.floor(k / 6) * 4 + QUAD[k % 6]);
  const view = new Batch(tmpl, idx, lit, Math.ceil((budget * 1.8) / CHUNK) + 512), shadow = new Batch(tmpl, idx, lit, Math.ceil((SHADOW_TRIS * 1.6) / CHUNK) + 128);
  view.mesh.name = 'dense-stand-trees'; view.mesh.receiveShadow = true; view.mesh.renderOrder = -5;
  shadow.mesh.name = 'dense-stand-trees-casters'; shadow.mesh.castShadow = true; shadow.mesh.receiveShadow = true; shadow.mesh.customDepthMaterial = depth;
  shadow.mesh.userData.shadowCascades = 3; shadow.mesh.userData.casterOnly = true;
  shadow.mesh.frustumCulled = true; shadow.geo.boundingSphere = new Sphere(new Vector3(), 1e6);
  // Only the shadow cascades see this mesh.
  shadow.mesh.intersectsFrustum = (f) => !!(f as unknown as { shadowCascade?: boolean }).shadowCascade;
  const root = new Group(); root.name = 'dense-stand-trees-root'; root.add(view.mesh, shadow.mesh);
  const shade = () => {
    const m = night && moonlit() ? night : lit;
    if (view.mesh.material === m) return;
    view.mesh.material = m;
    denseHook.prepare?.(view.mesh);
  };
  shade();

  const fr = new Frustum(), M = new Matrix4(), eye = new Vector3(), last = new Vector3(1e9, 0, 0), dirv = new Vector3(), lastDir = new Vector3();
  const order: number[] = [], casters: number[] = [], dist = new Float32Array(N + GUESTS), byDist = (a: number, b: number) => dist[a] - dist[b];
  let scale = 1, goal = 1, dark = false;
  const pick = (d: number, k: number) => (d < LOD[0] * k ? 0 : d < LOD[1] * k ? 1 : d < LOD[2] * k ? 2 : 3);
  const lods = (i: number) => models[chosen[i]].lods;
  const hidden = new Uint8Array(N + GUESTS);
  let count = N;
  const mask = () => list.forEach(({ pos: [x, y, z], shown, own }, i) => { hidden[i] = shown && !shown() ? 1 : 0; if (own || hidden[i]) return; for (const h of standTreeHides) if (h(x, y, z)) { hidden[i] = 1; break; } });
  mask();
  const update = (cam: Camera, dt = 0) => {
    shade();
    cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(dirv);
    const moved = eye.distanceToSquared(last), night = (p.ctx.env?.night ?? 0) >= 0.6;
    if (moved < 1 && dirv.dot(lastDir) > 0.9995 && (scale === goal || !dt) && night === dark) return;
    last.copy(eye); lastDir.copy(dirv); dark = night;
    fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    order.length = casters.length = 0; shadow.n = shadow.tris = view.n = view.tris = 0;
    const omni = p.stream?.omni() ?? false, cap = budget * (p.stream?.scale() ?? 1);
    for (let i = 0; i < count; i++) {
      if (hidden[i]) continue;
      const s = spheres[i], d = s.center.distanceTo(eye);
      if (d > FAR) continue;
      dist[i] = d * size[i];
      if (!night && d < SHADOW) casters.push(i);
      if (omni || fr.intersectsSphere(s)) order.push(i);
    }
    order.sort(byDist); casters.sort(byDist);
    for (const i of casters) {
      if (shadow.tris > SHADOW_TRIS) break;
      shadow.push(inst, i * STRIDE, lods(i)[2], clamp((dist[i] / size[i] - SHADOW + 15) / 15, 0, 1), 1);
    }
    const cost = (k: number) => { let c = 0; for (const i of order) c += lods(i)[pick(dist[i], k)].tris; return c; };
    goal = 1; while (goal > 0.2 && cost(goal) > cap) goal *= 0.9;
    scale = moved > 400 || Math.abs(goal - scale) < 0.01 ? goal : scale + (goal - scale) * Math.min(1, Math.max(dt, 0) * 2);
    for (const i of order) {
      const d = dist[i], l = pick(d, scale), L = lods(i);
      if (l === 3 && view.tris > cap * 1.3) break;
      const band = l < 3 ? LOD[l] * scale * 0.12 : 1, f = l < 3 ? (d - (LOD[l] * scale - band)) / band : 0;
      if (f > 0) { view.push(inst, i * STRIDE, L[l], f, 1); view.push(inst, i * STRIDE, L[l + 1], 0, f); }
      else view.push(inst, i * STRIDE, L[l], clamp((d / size[i] - FAR * 0.9) / (FAR * 0.1), 0, 1), 1);
    }
    view.commit(); shadow.commit();
  };
  update(p.ctx.camera);
  const redraw = () => { mask(); last.x = 1e9; update(p.ctx.camera, 0); };
  standTreeRedraws.add(redraw);
  const unhost = hostGuests('trees', {
    set(more) {
      count = N;
      for (const t of more) { const mi = index.get(t.model); if (mi !== undefined && count < N + GUESTS) guest(t, count++, mi); }
      redraw();
    },
  });
  const stats = () => ({ tris: view.tris, draws: view.n ? 1 : 0, texMB: +(kit.bytes / 1048576).toFixed(1), models: models.length, trees: count, scale, perVertex: view.mesh.material === night });
  let gone = false;
  return {
    object: root, update, stats,
    dispose() { if (gone) return; gone = true; unhost(); standTreeRedraws.delete(redraw); root.removeFromParent(); view.geo.dispose(); shadow.geo.dispose(); kit.dispose(); },
  };
}
