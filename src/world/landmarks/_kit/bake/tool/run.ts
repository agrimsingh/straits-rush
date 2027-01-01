// Headless entry of the baker. See bake.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { encodeKtx2, encodePng } from '../../../../../../scripts/assets/image.mjs';
import { authoredMetas } from '../../api';
import { surfaceAt, type Surface } from '../../material';
import type { Lod, Vec3 } from '../../pure';
import { enableBakeProto, loadDef } from '../../register';
import { buildLod, setOfflineGlb, type LandmarkDef, type LandmarkEnv } from '../../runtime';
import { BAKE_VERSION, bakeable, bakePath, geometryHash, packBake, type BakedMesh, type Span } from '../format';
import { lightShape, lightsOf } from '../lights';
import { bakeSize } from '../live';
import type { BakeLight, BakeSpec } from '../spec';
// @ts-expect-error untyped tool module
import { bakeAtlas } from './core.mjs';
// @ts-expect-error untyped tool module
import { encodeLightmap } from './encode.mjs';

const lin = (hex: number, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const rad = (d: number) => (d * Math.PI) / 180;

/** Expand authored fixtures into point samples. */
export function sampleLights(list: readonly BakeLight[], maskOf: (s: Surface) => number): Float32Array {
  const out: number[] = [];
  for (const l of list) {
    const s = lightShape(l);
    const mask = l.only ? l.only.reduce((m, x) => m | maskOf(x), 0) : 0;
    const spot = s.cone !== undefined, feather = Math.max(0.05, (l as { feather?: number }).feather ?? 0.6);
    const lambert = !!s.dir && !spot;
    const co = !s.dir ? -2 : lambert ? 0 : Math.cos(rad(s.cone!)), ci = lambert || !s.dir ? 1 : Math.cos(rad(s.cone! * (1 - feather)));
    const radius = l.radius ?? (l.type === 'strip' || l.type === 'area' ? 0 : 0.08);
    const add = (p: Vec3, k: number) => {
      const d = s.dir ?? [0, 1, 0];
      out.push(p[0], p[1], p[2], d[0], d[1], d[2], ...lin(s.color, s.intensity * k), co, ci, s.range, radius, l.soften ?? 0, l.wrap ?? 0, l.shadows === false ? 0 : 1, mask, s.reach, lambert ? 1 : 0);
    };
    if (l.type === 'strip') {
      const step = l.spacing ?? Math.min(1.5, Math.max(0.3, s.reach * 0.6));
      // An endless line of point samples spaced `step` sums to pi*reach/step at distance `reach`.
      const k = step / (Math.PI * s.reach) / (1 + (l.soften ?? 0));
      for (let i = 0; i + 1 < l.points.length; i++) {
        const a = l.points[i], b = l.points[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const n = Math.max(1, Math.round(len / step));
        for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; add([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], (k * len) / n / step); }
      }
    } else if (l.type === 'area') {
      const cnt = (v: Vec3) => Math.min(6, Math.max(1, Math.round((2 * Math.hypot(...v)) / Math.max(0.5, s.reach))));
      const nu = cnt(l.u), nv = cnt(l.v);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = ((i + 0.5) / nu) * 2 - 1, b = ((j + 0.5) / nv) * 2 - 1;
        add([0, 1, 2].map((c) => l.pos[c] + l.u[c] * a + l.v[c] * b) as unknown as Vec3, 1 / (nu * nv));
      }
    } else add(l.pos, 1);
  }
  return Float32Array.from(out);
}

/** Radiance a surface casts into the bake. */
function emission(s: Surface): number[] {
  const b = s.spec.bake || {};
  if (b.emit) return lin(b.emit.color, b.emit.intensity);
  const g = s.spec.glow, p = s.spec.pattern ?? 'plain';
  // Negative `day` marks parameters repurposed by custom shader code.
  if (!g || (g.day ?? 0) < 0) return [0, 0, 0];
  const glazed = p === 'windows' || p === 'curtain' || p === 'trigrid';
  const mode = g.mode ?? (glazed ? 'windows' : 'emit'), i = g.intensity ?? 1;
  if (mode === 'emit') return lin(g.color ?? 0xffd9a8, i);
  if (mode === 'windows') return lin(g.color ?? 0xffd9a8, i * (g.lit ?? 0.4) * (s.spec.fill ? s.spec.fill[0] * s.spec.fill[1] : 0.4) * 0.8);
  return [0, 0, 0];
}

function floats(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n: number) {
  const o = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) o[i * n + k] = a.getComponent(i, k);
  return o;
}

export async function bakeOne(root: THREE.Object3D, folder: string, part: string, lod: Lod, spec: BakeSpec, o: { size?: number; rays?: number; draft?: boolean; threads?: number; log?: (s: string) => void } = {}) {
  const recv = bakeable(root, part);
  if (!recv.length) throw new Error(`no bakeable kit geometry in ${folder}`);
  const hash = geometryHash(recv);
  let size = o.size ?? bakeSize(spec, lod);
  if (o.draft && !o.size) size = Math.max(256, size / 4);
  size = Math.max(64, Math.round(size / 4) * 4);

  // Light linking: up to 23 distinct `only` surfaces.
  const bits = new Map<number, number>();
  const maskOf = (s: Surface) => {
    if (!bits.has(s.index)) bits.set(s.index, 1 << Math.min(22, bits.size));
    return bits.get(s.index)!;
  };
  const list = lightsOf(spec, lod), lights = sampleLights(list, maskOf);
  // Overrides replace surfaces, so match on the replacement too.
  const origin = new Map<Surface, Surface>();
  for (const [s] of spec.surfaces ?? []) { const r = (root.userData.lmRemap?.[part] as ((s: Surface) => Surface) | undefined)?.(s); if (r) origin.set(r, s); }
  const bitOf = (s: Surface) => bits.get(s.index) ?? bits.get(origin.get(s)?.index ?? -1) ?? 0;

  const meshes = recv.map((m) => {
    const g = m.geometry, info = g.attributes.lmInfo.array, nv = info.length / 3;
    const surf = new Uint16Array(nv), mask = new Float32Array(nv);
    for (let i = 0; i < nv; i++) { surf[i] = info[i * 3]; if (bits.size) mask[i] = bitOf(surfaceAt(surf[i])); }
    return { pos: g.attributes.position.array as Float32Array, nrm: floats(g.attributes.normal, 3), uv: g.attributes.lmUv.array as Float32Array, idx: g.index!.array as Uint32Array, surf, mask, col: floats(g.attributes.lmColor, 3) };
  });

  // Occluders near the receivers.
  const box = new THREE.Box3();
  for (const r of spec.regions ?? []) if (r.min && r.max) { box.expandByPoint(new THREE.Vector3(...r.min)); box.expandByPoint(new THREE.Vector3(...r.max)); }
  if (!spec.regions?.length || spec.regions.some((r) => !r.min || !r.max)) { box.makeEmpty(); for (const m of recv) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!); } }
  const aoRadius = spec.aoRadius ?? 3;
  box.expandByScalar(Math.max(40, aoRadius * 4));

  root.updateMatrixWorld(true);
  const tris: number[] = [], attr: number[] = [], v = new THREE.Vector3(), im = new THREE.Matrix4(), mw = new THREE.Matrix4();
  const emitCache = new Map<number, number[]>();
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || m.userData.lmProxy || m.userData.lmDetail || m.userData.bake?.exclude || (m.material as THREE.Material)?.userData?.deformed && !(m.material as THREE.Material).userData.lmFixed) return;
    if (spec.isolated && (m.userData.lmPart ?? '') !== part) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    if (!mat || mat.transparent || (mat as any).isShaderMaterial || mat.colorWrite === false) return;
    const g = m.geometry, P = g.attributes.position, I = g.attributes.lmInfo?.array as Float32Array | undefined, C = g.attributes.lmColor;
    if (!P) return;
    const own = recv.includes(m), inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh) : null;
    const count = g.index ? g.index.count : P.count, two = mat.side === THREE.DoubleSide ? 1 : 0;
    const base = mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [0.5, 0.5, 0.5];
    for (let n = 0; n < (inst?.count ?? 1); n++) {
      mw.copy(m.matrixWorld);
      if (inst) { inst.getMatrixAt(n, im); mw.multiply(im); }
      for (let i = 0; i < count; i += 3) {
        const a = g.index ? g.index.getX(i) : i;
        let em = [0, 0, 0], op = 1, col = base;
        if (I) {
          const s = surfaceAt(I[a * 3]), b = s.spec.bake || {};
          op = b.opacity ?? (s.spec.pattern === 'foliage' ? 0.6 : 1);
          if (op <= 0) continue;
          if (own || (m.userData.lmPart ?? '') === part) {
            em = emitCache.get(s.index) ?? emission(s); emitCache.set(s.index, em);
            if (!b.emit && em[0] + em[1] + em[2] > 0) em = em.map((e) => e * Math.min(4, I[a * 3 + 1]));
          }
          col = [C.getX(a), C.getY(a), C.getZ(a)];
        }
        const start = tris.length;
        let inside = false;
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(P, g.index ? g.index.getX(i + k) : i + k).applyMatrix4(mw);
          tris.push(v.x, v.y, v.z);
          if (box.containsPoint(v)) inside = true;
        }
        if (!inside) {
          let out = false;
          for (let k = 0; k < 3; k++) {
            const lo = Math.min(tris[start + k], tris[start + 3 + k], tris[start + 6 + k]), hi = Math.max(tris[start + k], tris[start + 3 + k], tris[start + 6 + k]);
            if (hi < box.min.getComponent(k) || lo > box.max.getComponent(k)) out = true;
          }
          if (out) { tris.length = start; continue; }
        }
        attr.push(col[0], col[1], col[2], em[0], em[1], em[2], op, two);
      }
    }
  });

  const density = (c: number[], si: number) => {
    const s = surfaceAt(si), b = s.spec.bake;
    if (b === false || b?.inherit) return 0;
    let d = b?.density ?? 1;
    if (spec.regions?.length) {
      const r = spec.regions.find((r) => (!r.min || c.every((x, k) => x >= r.min![k])) && (!r.max || c.every((x, k) => x <= r.max![k])) && (!r.test || r.test(c[0], c[1], c[2], origin.get(s) ?? s)));
      d = r ? d * (r.density ?? 1) : 0;
    }
    return d;
  };
  const maxLight = spec.maxLight ?? 12;
  const res = await bakeAtlas({
    meshes, lights, density, log: o.log,
    scene: { tris: Float32Array.from(tris), attr: Float32Array.from(attr) },
    opt: {
      size, maxLight, aoRadius, aoFloor: spec.aoFloor ?? 0.12, ground: spec.ground === undefined ? 0 : spec.ground,
      rays: o.rays ?? (o.draft ? 16 : spec.rays ?? 48), shadowSamples: o.draft ? 2 : 4, spill: spec.spill ?? 1, bounce: spec.bounce ?? 1, threads: o.threads,
      tracer: pathToFileURL(path.resolve('src/world/landmarks/_kit/bake/tool/trace.mjs')),
    },
  });

  const chunks: Uint8Array[] = [];
  let off = 0;
  const put = (a: ArrayBufferView): Span => {
    const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), span = { offset: off, length: u.length };
    chunks.push(u); off += (u.length + 3) & ~3;
    return span;
  };
  const bm: BakedMesh[] = res.meshes.map((r: any, i: number) => ({ name: recv[i].name, vertices: r.vertices, uv: put(r.uv), extra: put(r.extra), patch: put(r.patch) }));
  // Wrap our own blocks in a standard BC3 container.
  const shell = new Uint8Array(size * size * 4);
  const file3 = encodeKtx2({ width: size, height: size, data: shell }, { kind: 'linear', format: 'bc', mips: false });
  const blocks: Uint8Array = encodeLightmap(res.split, size, size);
  file3.set(blocks, Number(file3.readBigUInt64LE(80)));
  const ktx2 = put(file3);
  const body = new Uint8Array(off);
  for (const [i, s] of [...bm.flatMap((m) => [m.uv, m.extra, m.patch]), ktx2].entries()) body.set(chunks[i], s.offset);
  const file = packBake({ version: BAKE_VERSION, id: folder, lod, hash, size, maxLight: res.maxLight as number, meshes: bm, ktx2, info: res.info }, gzipSync(body));
  return { file, image: res.image as { width: number; height: number; data: Uint8Array }, info: res.info as Record<string, number> };
}

/** Geometry-only glb loading so authored models occlude in the bake. */
async function offlineGlb(dirs: string[], rel: string): Promise<THREE.Object3D | null> {
  const f = dirs.map((d) => path.join(d, rel)).find((p) => fs.existsSync(p));
  if (!f) return null;
  const b = fs.readFileSync(f), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  const glassy = (j.materials ?? []).map((m: any) => m.alphaMode === 'BLEND');
  for (const mesh of j.meshes ?? []) mesh.primitives = mesh.primitives.filter((p: any) => !glassy[p.material]).map((p: any) => ({ ...p, material: undefined }));
  for (const k of ['materials', 'textures', 'images', 'samplers']) delete j[k];
  for (const k of ['extensionsUsed', 'extensionsRequired']) if (j[k]) j[k] = j[k].filter((e: string) => /meshopt|quantization|instancing/.test(e));
  let s = Buffer.from(JSON.stringify(j));
  s = Buffer.concat([s, Buffer.alloc((4 - (s.length % 4)) % 4, 0x20)]);
  const rest = b.subarray(20 + n), head = Buffer.alloc(20);
  b.copy(head, 0, 0, 20); head.writeUInt32LE(20 + s.length + rest.length, 8); head.writeUInt32LE(s.length, 12);
  const all = Buffer.concat([head, s, rest]);
  await MeshoptDecoder.ready;
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer, '');
  return g.scene;
}

export default async function main(argv: string[]) {
  const [target, ...rest] = argv, a: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) { const k = rest[i].replace(/^--/, ''); a[k] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : '1'; }
  const [id, part = ''] = target.split('/');
  const meta = authoredMetas().find((m) => m.id === id);
  if (!meta) throw new Error(`unknown landmark '${id}'`);
  const out = a.out ?? path.resolve('public/__cursor/assets/landmarks');
  setOfflineGlb((rel) => offlineGlb([a.assets ?? out, path.resolve('public/__cursor/assets/landmarks')], rel));
  if (part === 'proto') enableBakeProto(true);
  const def: LandmarkDef = await loadDef(meta);
  const lods = (a.lod ?? '0,1,2').split(',').map(Number) as Lod[];
  for (const lod of lods) {
    const { root } = await buildLod(def, lod, (a.quality ?? 'medium') as LandmarkEnv['quality']);
    const parts: Record<string, BakeSpec> = root.userData.lmParts ?? {};
    const spec = part ? parts[part] : def.bake;
    if (!spec) throw new Error(part ? `no bakePart('${part}') at LOD${lod}; found: ${Object.keys(parts).join(', ') || 'none'}` : `${id} declares no bake; parts: ${Object.keys(parts).join(', ') || 'none'}`);
    if (!bakeSize(spec, lod)) { console.log(`LOD${lod}: skipped`); continue; }
    const tier = a.tier as 'high' | 'ultra' | undefined;
    if (tier && (lod !== 0 || !spec.tiers?.[tier]?.size)) { console.log(`LOD${lod}: skipped (no tiers.${tier}.size)`); continue; }
    const folder = spec.folder ?? (part ? `${id}/${part}` : id), file = path.join(out, bakePath(folder, lod, tier));
    const num = (k: string) => (a[k] ? Number(a[k]) : undefined);
    const r = await bakeOne(root, folder, part, lod, spec, { size: num('size') ?? (tier ? spec.tiers![tier]!.size : undefined), rays: num('rays'), threads: num('threads'), draft: !!a.draft, log: (s) => console.log(`LOD${lod}: ${s}`) });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, r.file);
    console.log(`wrote ${file} (${(r.file.length / 1e6).toFixed(2)} MB)`, JSON.stringify(r.info));
    if (a.png) {
      fs.mkdirSync(a.png, { recursive: true });
      const { width, height, data } = r.image, ao = new Uint8Array(data.length), li = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i += 4) { ao.fill(data[i + 3], i, i + 3); li.set(data.subarray(i, i + 3), i); ao[i + 3] = li[i + 3] = 255; }
      const stem = path.join(a.png, `${folder.replace(/\//g, '-')}-lod${lod}`);
      fs.writeFileSync(stem + '-ao.png', encodePng({ width, height, data: ao }));
      fs.writeFileSync(stem + '-light.png', encodePng({ width, height, data: li }));
    }
  }
}
