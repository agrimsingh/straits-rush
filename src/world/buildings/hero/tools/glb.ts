// Minimal .glb reader for meshes modelled in Blender.
import { readFileSync } from 'node:fs';
import { encodePng } from '../../../../../scripts/assets/image.mjs';
import { resolve } from 'node:path';
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec2, Vec3 } from '../../core/types';
import { HERO_MATS, at, heroImporters } from '../api';
import type { HeroImportOpts, HeroMat, HeroMesh } from '../api';
import { findInput } from './atlas';
import type { AtlasInput } from './atlas';
import { frame } from './relief';

/** Textures found in .glb files imported with `atlas: 'embed'`, per root mesh. */
export const embedded = new WeakMap<HeroMesh, AtlasInput>();

const cache = new Map<string, { j: any; bin: Buffer }>();
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const CT: Record<number, [number, (b: Buffer, o: number) => number, number]> = {
  5120: [1, (b, o) => b.readInt8(o), 127], 5121: [1, (b, o) => b.readUInt8(o), 255], 5122: [2, (b, o) => b.readInt16LE(o), 32767],
  5123: [2, (b, o) => b.readUInt16LE(o), 65535], 5125: [4, (b, o) => b.readUInt32LE(o), 1], 5126: [4, (b, o) => b.readFloatLE(o), 1],
};

function load(path: string) {
  const f = resolve(findInput(path)); let c = cache.get(f); if (c) return c;
  const b = readFileSync(f);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a .glb`);
  const jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const req: string[] = j.extensionsRequired ?? [];
  if (req.some((e) => /draco|meshopt/i.test(e))) throw new Error(`${path}: export without Draco or meshopt compression`);
  c = { j, bin: b.subarray(28 + jl) }; cache.set(f, c); return c;
}

function textures(j: any, bin: Buffer, mi: number | undefined): AtlasInput | null {
  const mat = mi === undefined ? null : j.materials?.[mi]; if (!mat) return null;
  const img = (t?: { index: number }) => {
    const im = t && j.images?.[j.textures[t.index].source]; if (im?.bufferView === undefined) return undefined;
    const v = j.bufferViews[im.bufferView]; return new Uint8Array(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
  };
  const p = mat.pbrMetallicRoughness ?? {}, out: AtlasInput = { albedo: img(p.baseColorTexture), normal: img(mat.normalTexture), orm: img(p.metallicRoughnessTexture), ao: img(mat.occlusionTexture) };
  if (!out.albedo && !out.normal && !out.orm && !out.ao) return null;
  // glTF leaves R undefined unless occlusion shares the image
  if (out.orm && !out.ao) out.ao = WHITE;
  return out;
}
const WHITE = encodePng({ width: 4, height: 4, data: new Uint8Array(64).fill(255) });

export function importGlb(m: HeroMesh, path: string, o: HeroImportOpts) {
  const { j, bin } = load(path), base = m.current;
  const acc = (i: number): number[] => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = SIZE[a.type], [sz, rd, mx] = CT[a.componentType];
    const st = v.byteStride ?? n * sz, off = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Array<number>(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const x = rd(bin, off + k * st + c * sz); out[k * n + c] = a.normalized ? x / mx : x; }
    return out;
  };
  const root = new Matrix4(), sc = o.scale ?? 1;
  if (o.f) { const p = at(o.f, o.s ?? 0, o.h ?? 0, o.d ?? 0); root.makeBasis(new Vector3(o.f.t[0], 0, o.f.t[1]), new Vector3(0, 1, 0), new Vector3(o.f.n[0], 0, o.f.n[1])).setPosition(p[0], p[1], p[2]); }
  root.scale(new Vector3(sc, sc, sc));
  const walk = (ni: number, parent: Matrix4) => {
    const nd = j.nodes[ni], L = new Matrix4();
    if (nd.matrix) L.fromArray(nd.matrix); else L.compose(new Vector3(...(nd.translation ?? [0, 0, 0])), new Quaternion(...(nd.rotation ?? [0, 0, 0, 1])), new Vector3(...(nd.scale ?? [1, 1, 1])));
    const W = parent.clone().multiply(L);
    if (nd.mesh !== undefined) for (const pr of j.meshes[nd.mesh].primitives) {
      if ((pr.mode ?? 4) !== 4) continue;
      const name: string = j.materials?.[pr.material]?.name ?? '';
      let s = o.map?.(name, nd.name ?? '');
      if (s === null) continue;
      if (s === undefined) { const k = name.toLowerCase().replace(/\.\d+$/, '') as HeroMat; s = HERO_MATS.includes(k) ? k : base; }
      const uvAt = pr.attributes[`TEXCOORD_${o.atlasUv ?? 0}`];
      if (!(typeof s === 'object' && 'room' in s)) {
        let surf = typeof s === 'string' ? { mat: s } : s;
        const tex = o.atlas === 'embed' ? textures(j, bin, pr.material) : null;
        if (tex && !embedded.has(m)) embedded.set(m, tex);
        if ((o.atlas === true || tex) && surf.atlas === undefined) s = surf = { ...surf, atlas: true };
        if (surf.atlas && uvAt === undefined) console.warn(`[hero] ${path}: material '${name}' has no UVs for the atlas`);
      }
      const mapped = typeof s === 'object' && !('room' in s) && !!s.atlas && uvAt !== undefined;
      const P = acc(pr.attributes.POSITION), Nn = pr.attributes.NORMAL !== undefined ? acc(pr.attributes.NORMAL) : null;
      const T = o.uvScale && pr.attributes.TEXCOORD_0 !== undefined ? acc(pr.attributes.TEXCOORD_0) : null;
      const I = pr.indices !== undefined ? acc(pr.indices) : Array.from({ length: P.length / 3 }, (_, i) => i);
      const nm = new Matrix3().getNormalMatrix(W), flip = W.determinant() < 0;
      const pos: Vec3[] = [], nrm: Vec3[] = [];
      for (let i = 0; i < P.length; i += 3) {
        pos.push(new Vector3(P[i], P[i + 1], P[i + 2]).applyMatrix4(W).toArray() as Vec3);
        nrm.push(Nn ? (new Vector3(Nn[i], Nn[i + 1], Nn[i + 2]).applyMatrix3(nm).normalize().toArray() as Vec3) : [0, 1, 0]);
      }
      if (flip) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
      const fn = (i: number): Vec3 => { const a = new Vector3(...pos[I[i]]); return new Vector3(...pos[I[i + 1]]).sub(a).cross(new Vector3(...pos[I[i + 2]]).sub(a)).normalize().toArray() as Vec3; };
      if (typeof s === 'object' && 'room' in s) {
        // each pair of triangles sharing an edge becomes one pane
        for (let i = 0; i + 5 < I.length; i += 6) {
          const vs = [...new Set(I.slice(i, i + 6))].map((k) => pos[k]); if (vs.length !== 4) continue;
          const [u, v] = frame(fn(i)), d = (p: Vec3, a: number[]) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];
          vs.sort((a, b) => d(a, v) - d(b, v));
          const [bl, br] = vs.slice(0, 2).sort((a, b) => d(a, u) - d(b, u)), [tl, tr] = vs.slice(2).sort((a, b) => d(a, u) - d(b, u));
          m.window(bl, br, tr, tl, s);
        }
        continue;
      }
      m.use(s);
      if (mapped) {
        const U = acc(uvAt), uv = pos.map((_, i): Vec2 => [U[i * 2], 1 - U[i * 2 + 1]]);
        // rotated so a lone pair of triangles is never mistaken for a quad
        if (I.length === 6) I.push(I.shift()!);
        if (Nn) m.raw(pos, nrm, uv, I);
        else { const P2: Vec3[] = [], N2: Vec3[] = [], U2: Vec2[] = []; for (let i = 0; i < I.length; i += 3) { const n = fn(i); for (const k of [1, 2, 0]) { P2.push(pos[I[i + k]]); N2.push(n); U2.push(uv[I[i + k]]); } } m.raw(P2, N2, U2, P2.map((_, i) => i)); }
        continue;
      }
      if (T && Nn) { m.raw(pos, nrm, pos.map((_, i) => [T[i * 2] * o.uvScale!, -T[i * 2 + 1] * o.uvScale!]), I); continue; }
      // group triangles by projection plane so each group is one face
      const groups = new Map<string, { p: Vec3[]; n: Vec3[]; uv: Vec2[]; i: number[]; map: Map<number, number> }>();
      for (let i = 0; i < I.length; i += 3) {
        const n = fn(i), ax = Math.abs(n[1]) > 0.7 ? 1 : Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2, key = `${ax}${n[ax] > 0}`;
        let g = groups.get(key); if (!g) groups.set(key, (g = { p: [], n: [], uv: [], i: [], map: new Map() }));
        const pn = [0, 0, 0]; pn[ax] = n[ax] > 0 ? 1 : -1; const [u, v] = frame(pn);
        for (let k = 0; k < 3; k++) {
          const src = I[i + k]; let r = Nn ? g.map.get(src) : undefined;
          if (r === undefined) { const p = pos[src]; r = g.p.push(p) - 1; g.n.push(Nn ? nrm[src] : n); g.uv.push([p[0] * u[0] + p[1] * u[1] + p[2] * u[2], p[0] * v[0] + p[1] * v[1] + p[2] * v[2]]); g.map.set(src, r); }
          g.i.push(r);
        }
      }
      for (const g of groups.values()) m.raw(g.p, g.n, g.uv, g.i);
    }
    for (const c of nd.children ?? []) walk(c, W);
  };
  for (const n of j.scenes[j.scene ?? 0].nodes) walk(n, root);
  m.use(base);
}
heroImporters.glb = importGlb;
