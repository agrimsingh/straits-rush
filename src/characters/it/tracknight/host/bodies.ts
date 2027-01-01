/** Loads fitted bodies: metres, +Y up, facing +Z. */
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { decodeVolumes, STRIDE } from '../../../cast/volume-data';
import { decodeImage, resize, type Img } from '../../../runtime/image';
import type { MotionHook } from '../motion/hook';
import type { SkeletonSpec } from '../motion/skeleton';
import { chooseLevels, TRIS, type Castable } from './plan';

export interface Level { pos: Float32Array; nrm: Float32Array; uv: Float32Array; ao: Float32Array; skin: Float32Array; index: Uint32Array }
export interface HostBody extends Castable { id: string; levels: Level[]; motion: number }
export type Read = (file: string) => Promise<ArrayBuffer>;

const dirOf = (f: string) => (f.endsWith('/') ? f : f.slice(0, f.lastIndexOf('/') + 1));
const json = async (read: Read, f: string) => JSON.parse(new TextDecoder().decode(await read(f)));

/** One coarser index list over the same vertices. */
function coarser(V: Level, t: number): Level {
  const want = t * 3;
  let [idx] = MeshoptSimplifier.simplifyWithAttributes(V.index, V.pos, 3, V.uv, 2, [0.5, 0.5], null, want, 0.08, ['Permissive']);
  for (const err of [0.1, 0.3, 1]) {
    if (idx.length <= want * 1.15) break;
    const [s] = MeshoptSimplifier.simplifySloppy(V.index, V.pos, 3, null, want, err);
    if (s.length >= 60) idx = s;
  }
  return { ...V, index: idx };
}

/** Brings any list of levels to the host's four. */
async function fitLevels(given: Level[]): Promise<Level[]> {
  await MeshoptSimplifier.ready;
  const tris = given.map((V) => V.index.length / 3), out: Level[] = [];
  chooseLevels(tris).forEach((k, l) => {
    if (k >= 0) { out.push(given[k]!); return; }
    // Start from the cheapest level that is still finer.
    let from = given[0]!;
    for (const V of [...given, ...out]) if (V.index.length > TRIS[l]! * 3 && V.index.length < from.index.length) from = V;
    out.push(coarser(from, TRIS[l]!));
  });
  return out;
}

/** Shrinks an image to at most `texels`. */
export function shrink(img: Img, texels: number): Img {
  const k = Math.sqrt(texels / (img.w * img.h));
  return k >= 1 ? img : resize(img, Math.max(4, Math.floor(img.w * k)), Math.max(4, Math.floor(img.h * k)));
}

// ---------------------------------------------------------------- fitted

interface FitManifest {
  version: number; size: [number, number]; vertices: number; indices: number;
  people: { id: string; m: number; weight?: number; zone?: string }[];
  meshes: { v: [number, number]; i: [number, number]; lods?: [number, number][]; skeleton: SkeletonSpec }[];
}

/** Groups levels that share vertices. Null when two groups overlap only in part. */
export function shellsOf(idx: Uint32Array[]) {
  const out: { r: [number, number]; index: Uint32Array }[] = [];
  for (const I of idx) {
    let a = Infinity, b = -1;
    for (const i of I) { if (i < a) a = i; if (i > b) b = i; }
    if (b < 0) continue;
    const s = out.find((o) => a < o.r[1] && b >= o.r[0]);
    if (!s) out.push({ r: [a, b + 1], index: I });
    else if (a < s.r[0] || b >= s.r[1]) return null;
  }
  return out.length ? out : null;
}

export async function loadFit(read: Read, file: string, hook: MotionHook): Promise<{ img: Img; bodies: HostBody[] }> {
  const dir = dirOf(file), man: FitManifest = await json(read, file);
  if (man.version !== 2) throw new Error(`${file}: expected cast-volume v2`);
  const [bin, ab] = await Promise.all([read(dir + 'volume.bin'), read(dir + 'volume.webp')]);
  const [G, img] = await Promise.all([decodeVolumes(bin, man.vertices, man.indices, man.size), decodeImage(ab, 'volume.webp', 8192)]);
  const bodies: HostBody[] = [];
  for (const p of man.people) {
    const M = man.meshes[p.m], spec = M?.skeleton;
    if (!M || !spec || spec.seated) continue;
    const [v0, n] = M.v, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), ao = new Float32Array(n), arm = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = (v0 + i) * STRIDE, D = G.src;
      pos[i * 3] = D[o]!; pos[i * 3 + 1] = D[o + 1]!; pos[i * 3 + 2] = D[o + 2]!; arm[i] = D[o + 3]!;
      nrm[i * 3] = D[o + 4]!; nrm[i * 3 + 1] = D[o + 5]!; nrm[i * 3 + 2] = D[o + 6]!; ao[i] = D[o + 7]!;
      uv[i * 2] = D[o + 8]!; uv[i * 2 + 1] = D[o + 9]!;
    }
    const idx = (M.lods?.length ? M.lods : [M.i]).map(([a, b]) => Uint32Array.from(G.idx.subarray(a, a + b)));
    // Coarser levels may be separate shells in the same vertex range.
    const shells = shellsOf(idx);
    let motion: number, skin: Float32Array;
    if (shells && shells.length > 1) {
      const cut = ({ r, index }: (typeof shells)[number]) => ({ pos: pos.subarray(r[0] * 3, r[1] * 3), count: r[1] - r[0], index: index.map((i) => i - r[0]), arm: arm.subarray(r[0], r[1]) });
      const first = hook.fit(spec, cut(shells[0]!));
      motion = first.id; skin = new Float32Array(n * 4);
      skin.set(first.skin, shells[0]!.r[0] * 4);
      for (const o of shells.slice(1)) skin.set(hook.reskin(motion, cut(o)), o.r[0] * 4);
    } else ({ id: motion, skin } = hook.fit(spec, { pos, count: n, index: idx[0]!, arm }));
    const levels = await fitLevels(idx.map((index) => ({ pos, nrm, uv, ao, skin, index })));
    bodies.push({ id: p.id, motion, senior: !!spec.senior, h: spec.h, weight: p.weight ?? 1, zone: p.zone ?? '', pose: spec.pose, levels });
  }
  return { img, bodies };
}
