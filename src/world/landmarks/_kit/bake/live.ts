// Runtime side of scans and bakes: surface overrides, material variants and streaming.
import { releaseCopy } from '../../../../core/releaseCopy';
import * as THREE from 'three';
import { KTX2Loader } from '../../../../perf/mem/loaders/ktx2';
import { pretrimKtx } from '../../../../perf/mem/loaders/trim';
import { assetIO, loadedIndex } from '../../../../core/assets-io';
import { decodeBC, ktxAdapter } from '../../../engine/assets/textures';
import { menuHold } from '../../../engine/stream/menuSamples';
import type { MeshBuilder } from '../builder';
import { bakedVariant, surface, surfaceAt, type Surface } from '../material';
import { asQualityTier, tierLevel, type Lod, type QualityTier } from '../pure';
import { joinBaked, joinInstanced } from '../share/twins';
import { inheritBake, inheritInstances, inheritMembers, wantsInherit } from './inherit';
import { applyBake, readableBake, bakeable, bakePath, geometryHash, gunzip, readHeader, SCANS_PATH, SCANS_SMALL_PATH } from './format';
import { lightShape, lightsOf } from './lights';
import { listedBakes, prefetch, takePrefetched } from './prefetch';
import { guessScan, type BakeSpec, type ScanFields, type TierBake, type TierSurface } from './spec';

export interface BakeHost {
  renderer: THREE.WebGLRenderer;
  /** Captures wait for assets; play streams them in the background. */
  wait: boolean;
  track?: (p: Promise<unknown>) => void;
  query?: URLSearchParams;
  quality?: string;
  /** Hands fixtures marked `share` to render, in world space. */
  addLights?: (l: SharedLight[]) => (() => void) | undefined;
}
type P3 = { x: number; y: number; z: number };
export interface SharedLight { position: P3; color: number; intensity: number; range: number; preset: string; direction?: P3; cone?: number; ownerBaked: true }

let host: BakeHost | null = null;
let loader: KTX2Loader | null = null;
let enabled = true;

const blank = new THREE.DataArrayTexture(new Uint8Array([128, 128, 128, 128]), 1, 1, 1);
blank.needsUpdate = true;
const blank2 = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank2.needsUpdate = true;
const shared = { uLmScans: { value: blank as THREE.Texture }, uLmScanOn: { value: 0 }, uLmBakeDebug: { value: 0 } };

export const bakeStats = { scans: 'idle' as string, gpuBytes: 0, downloadBytes: 0, bakes: {} as Record<string, string> };

/** Enable loading. Without a host (Node, tests) landmarks build exactly as before, apart from surface overrides. */
export function setBakeHost(h: BakeHost | null) {
  host = h;
  const q = h?.query?.get('lmbake');
  enabled = q !== '0';
  shared.uLmBakeDebug.value = q === 'ao' ? 1 : q === 'light' ? 2 : 0;
  if (h) loader = new KTX2Loader().detectSupport(h.renderer);
}

export const bakeQuery = () => host?.query;
/** KTX2 support for the standalone glb loader. */
export const glbKtxLoader = () => (loader ? ktxAdapter(loader, () => Infinity) : null);
export const parseKtx2 = (buf: ArrayBuffer) => glbKtxLoader()!.parseAsync(buf);

export const fetchLandmarkAsset = async (p: string) => {
  const b = await assetIO.tryRead('landmarks/' + p);
  if (b) bakeStats.downloadBytes += b.byteLength;
  return b;
};

async function decodeKtx(buf: ArrayBuffer, maxSize = Infinity): Promise<THREE.Texture> {
  const dv = new DataView(buf);
  if (buf.byteLength < 80 || dv.getUint32(0) !== 0xab4b5458) throw new Error('not KTX2');
  const vk = dv.getUint32(12, true); // read before the buffer is transferred
  let t = await new Promise<THREE.CompressedTexture>((ok, no) => loader!.parse((vk === 137 || vk === 131) && !(loader as any).workerConfig?.dxtSupported ? buf : pretrimKtx(buf, maxSize, true), ok, no));
  let mips = t.mipmaps as unknown as { data: Uint8Array; width: number; height: number }[];
  let skip = 0;
  while (skip < mips.length - 1 && mips[skip].width > maxSize) skip++;
  const depth = (t.image as { depth?: number }).depth ?? 1;
  if ((vk === 137 || vk === 131) && !(loader as any).workerConfig?.dxtSupported) {
    const m = mips[skip], alpha = vk === 137, per = m.data.length / depth, px = new Uint8Array(m.width * m.height * 4 * depth);
    for (let i = 0; i < depth; i++) px.set(decodeBC(m.data.subarray(i * per, (i + 1) * per), m.width, m.height, alpha), i * m.width * m.height * 4);
    const d = depth > 1 ? new THREE.DataArrayTexture(px, m.width, m.height, depth) : new THREE.DataTexture(px, m.width, m.height);
    d.magFilter = THREE.LinearFilter; d.minFilter = THREE.LinearFilter; d.needsUpdate = true;
    bakeStats.gpuBytes += px.length;
    return d;
  }
  if (skip) {
    mips = mips.slice(skip);
    t = depth > 1 ? new THREE.CompressedArrayTexture(mips as any, mips[0].width, mips[0].height, depth, t.format, t.type) : new THREE.CompressedTexture(mips as any, mips[0].width, mips[0].height, t.format, t.type);
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  }
  t.colorSpace = THREE.NoColorSpace;
  bakeStats.gpuBytes += mips.reduce((n, m) => n + m.data.byteLength, 0);
  return t;
}

let scans: Promise<void> | null = null;
function loadScans(): Promise<void> {
  return (scans ??= (async () => {
    bakeStats.scans = 'loading';
    try {
      if (host!.query?.get('lmbake') === 'noscan') { bakeStats.scans = 'off'; return; }
      const rich = tierLevel(asQualityTier(host!.query?.get('lmtier')) ?? asQualityTier(host!.quality) ?? 'high') >= 2;
      const buf = (rich ? null : await fetchLandmarkAsset(SCANS_SMALL_PATH)) ?? await fetchLandmarkAsset(SCANS_PATH);
      if (!buf) { bakeStats.scans = 'missing'; return; }
      const t = await decodeKtx(buf, rich ? Infinity : 512);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = rich ? 8 : 4;
      host!.renderer.initTexture(t);
      releaseCopy(t, 'landmark bakes');
      shared.uLmScans.value = t; shared.uLmScanOn.value = 1;
      bakeStats.scans = 'ready';
    } catch (e) { bakeStats.scans = 'missing'; console.warn('landmark scans unavailable', (e as Error)?.message ?? e); }
  })());
}

/** Load the shared scans, and with them the transcoder, ahead of the first landmark. */
export function warmScans() {
  if (host && enabled && host.query?.get('lmbake') !== 'scan') host.track?.(loadScans());
}

/** Bake file a part will ask for first. */
export function firstBake(id: string, part: string, lod: Lod, spec: BakeSpec | undefined, tier: QualityTier): string | null {
  if (!spec || !(bakeSize(spec, lod) > 0)) return null;
  const folder = spec.folder ?? (part ? `${id}/${part}` : id);
  if (lod === 0) for (const t of ['ultra', 'high'] as const) if (tierLevel(tier) >= tierLevel(t) && spec.tiers?.[t]?.size) return bakePath(folder, lod, t);
  return bakePath(folder, lod);
}

/** Download bakes before they are needed. Without `paths`, guess from the asset index. */
export function prefetchBakes(id: string, lod: Lod, paths?: readonly string[]) {
  if (!host || !enabled || host.query?.get('lmbake') === 'scan' || host.query?.get('lmprefetch') === '0') return;
  const idx = loadedIndex();
  for (const p of paths ?? listedBakes(id, lod)) if (idx && ('landmarks/' + p) in idx.files) prefetch(p, fetchLandmarkAsset);
}
const fetchBake = async (p: string) => (await takePrefetched(p)) ?? fetchLandmarkAsset(p);

/** Tier adjustments of a spec, lowest first. */
const tierSteps = (spec: BakeSpec | undefined, tier: QualityTier): TierBake[] =>
  !spec?.tiers ? [] : (['high', 'ultra'] as const).filter((t) => tierLevel(tier) >= tierLevel(t) && spec.tiers![t]).map((t) => spec.tiers![t]!);
const tierGains = (spec: BakeSpec, tier: QualityTier): TierBake => Object.assign({}, ...tierSteps(spec, tier));

/** Install surface overrides on a builder and return the mapping. */
export function overrideSurfaces(b: MeshBuilder, spec: BakeSpec | undefined): ((s: Surface) => Surface) | undefined {
  const base = baseOverrides(b, spec);
  const changes = new Map<Surface, TierSurface>();
  for (const step of tierSteps(spec, b.tier)) for (const [s, f] of step.surfaces ?? []) changes.set(s, { ...changes.get(s), ...f });
  if (!changes.size) return base;
  const map = new Map<Surface, Surface>();
  for (const [s, f] of changes) {
    const from = base ? base(s) : s;
    if (from.material) continue;
    const to = surface({ ...from.spec, seed: from.spec.seed ?? from.index * 7.31, ...f, uber: from.uber });
    if (to.key !== from.key) { console.warn('tierSurfaces: a replacement must stay in the same pass'); continue; }
    map.set(s, to);
  }
  return (b.remap = (s) => map.get(s) ?? (base ? base(s) : s));
}

function baseOverrides(b: MeshBuilder, spec: BakeSpec | undefined): ((s: Surface) => Surface) | undefined {
  const map = new Map<Surface, Surface>();
  b.remap = undefined;
  if (!spec || (!spec.surfaces && !spec.autoScan)) return undefined;
  const swap = (s: Surface, f: ScanFields | undefined) => {
    const r = f && !s.material ? surface({ ...s.spec, seed: s.spec.seed ?? s.index * 7.31, ...f }) : s;
    map.set(s, r);
    return r;
  };
  for (const [s, f] of spec.surfaces ?? []) swap(s, f);
  const auto = spec.autoScan === true ? guessScan : spec.autoScan || null;
  return (b.remap = (s) => map.get(s) ?? (auto && !s.spec.scan ? swap(s, auto(s.spec)) : s));
}

export const bakeSize = (spec: BakeSpec, lod: Lod) => (spec.size ?? [2048, 1024, 512])[lod];

function hasScan(g: THREE.BufferGeometry) {
  const a = g.attributes.lmInfo.array;
  let last = -1;
  for (let i = 0; i < a.length; i += 3) if (a[i] !== last) { last = a[i]; if (surfaceAt(last)?.spec.scan) return true; }
  return false;
}

function schedule(p: () => Promise<void>): Promise<void> | void {
  // Tracked so that __game.settle() waits; in live play the geometry shows first.
  const j = menuHold.wait ? menuHold.wait.then(p) : p();
  host!.track?.(j);
  if (host!.wait) return j;
}

function shareLights(root: THREE.Object3D, spec: BakeSpec, lod: Lod): (() => void) | undefined {
  const list = lightsOf(spec, lod).filter((l) => l.share);
  if (!list.length || !host?.addLights) return;
  root.updateWorldMatrix(true, false);
  const w = (v: readonly number[], dir = false) => {
    const t = new THREE.Vector3(v[0], v[1], v[2]);
    if (dir) t.transformDirection(root.matrixWorld); else t.applyMatrix4(root.matrixWorld);
    return { x: t.x, y: t.y, z: t.z };
  };
  return host.addLights(list.map((l) => {
    const s = lightShape(l);
    return { position: w(s.pos), color: s.color, intensity: s.intensity * s.reach * s.reach, range: s.range, preset: typeof l.share === 'string' ? l.share : 'flood',
      ...(s.dir && s.cone ? { direction: w(s.dir, true), cone: (s.cone * Math.PI) / 180 } : {}), ownerBaked: true as const };
  }));
}

/** Mean chromaticity of a BC3 lightmap, from a sample of block endpoints, and how uniform it is. */
export function meanChroma(buf: ArrayBuffer): [number, number, number, number] | null {
  if (buf.byteLength < 104) return null;
  const dv = new DataView(buf);
  if (dv.getUint32(12, true) !== 137) return null;
  const off = dv.getUint32(80, true), n = Math.floor(dv.getUint32(88, true) / 16), step = Math.max(1, Math.floor(n / 20000));
  let r = 0, g = 0, b = 0;
  const seen: number[] = [];
  for (let i = 0; i < n; i += step) {
    const c = dv.getUint16(off + i * 16 + 8, true), R = (c >> 11) / 31, G = ((c >> 5) & 63) / 63, B = (c & 31) / 31;
    if (Math.max(R, G, B) < 0.2) continue;
    r += R * R; g += G * G; b += B * B; seen.push(R * R, G * G, B * B);
  }
  const s = r + g + b;
  if (s <= 0) return null;
  // Bakes with several light colours keep more of their own hue.
  let dev = 0;
  for (let i = 0; i < seen.length; i += 3) { const t = seen[i] + seen[i + 1] + seen[i + 2]; dev += Math.abs(seen[i] - (r / s) * t) + Math.abs(seen[i + 2] - (b / s) * t); }
  const steady = Math.min(1, Math.max(0.25, 1.3 - (dev / s) * 6));
  return [r / s, g / s, b / s, steady];
}

/** Give a freshly built LOD its scanned/baked materials and start loading its assets. */
export function attachBake(root: THREE.Object3D, id: string, lod: Lod, spec: BakeSpec | undefined): Promise<void> | void {
  if (!host || !enabled) return;
  const parts: Record<string, BakeSpec | undefined> = { '': spec, ...root.userData.lmParts };
  const jobs = Object.entries(parts).map(([part, s]) => attachPart(root, id, part, lod, s)).filter(Boolean);
  joinBaked(root, (base) => bakedVariant(base, { ...shared, uLmScanOn: { value: 0 }, uLmBakeMap: { value: blank2 }, uLmBakeK: { value: new THREE.Vector4(0, 0, 1, 0) }, uLmBakeF: { value: new THREE.Vector4(0, 0.45, 0.33, 0.22) }, uLmBakeE: { value: 0 } }, false));
  joinInstanced(root);
  if (jobs.length) return Promise.all(jobs).then(() => undefined);
}

function attachPart(root: THREE.Object3D, id: string, part: string, lod: Lod, spec: BakeSpec | undefined): Promise<void> | void {
  if (!host) return;
  const wantBake = !!spec && bakeSize(spec, lod) > 0 && host.query?.get('lmbake') !== 'scan';
  const meshes = bakeable(root, part);
  const heirs = root.children.filter((o): o is THREE.Mesh => !!(o as THREE.Mesh).isMesh && (o.userData.lmPart ?? '') === part && o.userData.lmDetail?.light === 'inherit'
    && !(o as THREE.InstancedMesh).isInstancedMesh && !!(o as THREE.Mesh).geometry.attributes.lmInfo && !((o as THREE.Mesh).material as THREE.Material).transparent);
  const hash = wantBake ? geometryHash(meshes) : '';
  const inst = root.children.filter((o): o is THREE.InstancedMesh => !!(o as THREE.InstancedMesh).isInstancedMesh && (o.userData.lmPart ?? '') === part
    && !!(o as THREE.Mesh).geometry.attributes.lmInfo && !((o as THREE.Mesh).material as THREE.Material).transparent && (o.userData.lmDetail ? o.userData.lmDetail.light === 'inherit' : !!spec?.inheritInstances || wantsInherit((o as THREE.Mesh).geometry)));
  const u = { ...shared, uLmBakeMap: { value: blank2 as THREE.Texture }, uLmBakeK: { value: new THREE.Vector4(0, 0, 1, 0) }, uLmBakeF: { value: new THREE.Vector4(0, 0.45, 0.33, 0.22) }, uLmBakeE: { value: spec?.exposure ?? 0 } };
  let any = false, scan = false;
  for (const top of root.children) if ((top.userData.lmPart ?? '') === part) top.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry.attributes.lmInfo || m.userData.lmProxy) return;
    const base = m.material as THREE.Material;
    if (base.transparent) return;
    const s = !!base.userData.lmBaked || hasScan(m.geometry);
    if (!s && !(wantBake && (meshes.includes(m) || heirs.includes(m) || inst.includes(m as THREE.InstancedMesh)))) return;
    const v = bakedVariant(base, u, s);
    if (!v) return;
    m.material = v; any = true; scan ||= s;
  });
  if (!any) return;
  let dead = false, unshare: (() => void) | undefined;
  const prev = root.userData.lmRelease;
  root.userData.lmRelease = () => {
    prev?.();
    dead = true; unshare?.();
    if (u.uLmBakeMap.value !== blank2) {
      bakeStats.gpuBytes -= (u.uLmBakeMap.value.mipmaps[0] as any)?.data?.byteLength ?? 0;
      root.userData.lmBakeBytes -= (u.uLmBakeMap.value.mipmaps[0] as any)?.data?.byteLength ?? 0;
      u.uLmBakeMap.value.dispose();
    }
  };
  const folder = spec?.folder ?? (part ? `${id}/${part}` : id), key = `${folder}:${lod}`;
  return schedule(async () => {
    const jobs: Promise<void>[] = [];
    if (scan) jobs.push(loadScans());
    if (wantBake) jobs.push((async () => {
      bakeStats.bakes[key] = 'loading';
      try {
        const tier: QualityTier = root.userData.lmTier ?? 'medium';
        const fits = (x: ReturnType<typeof readHeader>) => !!x && readableBake(x.header.version) && x.header.hash === hash && x.header.meshes.length === meshes.length;
        let r: ReturnType<typeof readHeader> = null;
        if (lod === 0) for (const t of ['ultra', 'high'] as const) {
          if (r || tierLevel(tier) < tierLevel(t) || !spec!.tiers?.[t]?.size) continue;
          const alt = await fetchBake(bakePath(folder, lod, t)), a = alt && readHeader(alt);
          if (fits(a)) r = a;
        }
        if (!r) { const buf = await fetchBake(bakePath(folder, lod)); r = buf && readHeader(buf); }
        if (!r) { bakeStats.bakes[key] = 'missing'; return; }
        const h = r.header;
        if (!fits(r)) {
          bakeStats.bakes[key] = 'stale';
          console.warn(`landmark bake for ${key} is stale; run the bake command again`);
          return;
        }
        const data = await gunzip(r.body);
        const raw = data.slice(h.ktx2.offset, h.ktx2.offset + h.ktx2.length);
        if (h.version >= 2) u.uLmBakeF.value.x = 1;
        else { const c = meanChroma(raw); if (c) u.uLmBakeF.value.set(c[3] - 1, c[0], c[1], c[2]); }
        const tex = await decodeKtx(raw);
        if (dead) { tex.dispose(); return; }
        tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
        h.meshes.forEach((bm, i) => applyBake(meshes[i].geometry, bm, data));
        if (heirs.length) inheritBake(meshes, heirs);
        inheritMembers(meshes, meshes, !!spec!.inheritUnbaked);
        if (inst.length) inheritInstances(meshes, inst);
        const tg = tierGains(spec!, tier);
        host!.renderer.initTexture(tex);
        u.uLmBakeMap.value = tex;
        root.userData.lmBakeBytes = (root.userData.lmBakeBytes ?? 0) + ((tex.mipmaps[0] as any)?.data?.byteLength ?? 0);
        releaseCopy(tex, 'landmark bakes');
        const gain = Number(host!.query?.get('lmgain') ?? 1);
        u.uLmBakeK.value.set(1, h.maxLight * (tg.lightGain ?? spec!.lightGain ?? 1) * gain, tg.aoStrength ?? spec!.aoStrength ?? 1, spec!.vertexAo ?? 0);
        bakeStats.bakes[key] = 'ready';
        if (lod === 0 && spec!.lights) setTimeout(() => { if (!dead) unshare = shareLights(root, spec!, lod); }, 0);
      } catch (e) { bakeStats.bakes[key] = 'failed'; console.warn(`landmark bake for ${key} failed`, (e as Error)?.message ?? e); }
    })());
    await Promise.all(jobs);
  });
}
