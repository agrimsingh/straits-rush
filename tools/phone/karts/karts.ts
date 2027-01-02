import * as THREE from 'three';
import { CH, F_DECAL, F_OWN, F_TYRE, F_HAZARD, F_PLANKS, F_THIN, KB, LIVERY_GAIN, LIVERY_REF, TILE, code, tile, type KartMeta, type V3 } from '../../../src/phone/karts/format';
import { RACERS, kartInfo } from '../../../src/vehicles/core/catalog';
import { neutralState } from '../../../src/vehicles/core/drive';
import type { KartInstance, Lod, VehicleEnv } from '../../../src/vehicles/core/types';
import { kartModels } from '../../../src/vehicles/core/vehicle';
import { parse } from '../../../src/vehicles/hero/heroa/format';
import { breezeblock } from '../../../src/vehicles/karts/breezeblock/spec';
import { channelGt } from '../../../src/vehicles/karts/channel-gt/spec';
import { hauler } from '../../../src/vehicles/karts/hauler/spec';
import type { KartSpec } from '../../../src/vehicles/karts/kit/assemble';
import { DATA_BONE, DETAIL_BONE, kartMaterial } from '../../../src/vehicles/karts/kit/material';
import { gliderLayout } from '../../../src/vehicles/karts/kit/parts';
import { PATTERN } from '../../../src/vehicles/karts/kit/roles';
import { CORNERS, resolveWheels } from '../../../src/vehicles/karts/kit/wheels';
import { louvre } from '../../../src/vehicles/karts/louvre/spec';
import { quayside } from '../../../src/vehicles/karts/quayside/spec';
import { tongkang } from '../../../src/vehicles/karts/tongkang/spec';
import type { Atlas, Cell } from './atlas';
import { PASS, type Capturer } from './capture';
import { NF, field, toVerts, triMean } from './convert';
import { OWN, bakeOwn } from './own';
import { Mesh, Packer, attr, cut, indices, norm, simplify, vert, vkey, weld, type Vert } from './mesh';

const SPECS: Record<string, KartSpec> = { breezeblock, 'channel-gt': channelGt, hauler, louvre, quayside, tongkang };
const HERO: Record<string, string> = { quayside: 'vehicles/hero/heroa/quayside-kart-r2.bin', louvre: 'vehicles/hero/heroa/louvre-kart.bin' };
const BONE: Record<string, number> = { chassis: 0, steer: KB.steer, wingL: KB.wing, wingR: KB.wing + 1, strutL: KB.strut, strutR: KB.strut + 1, seatFill: KB.fill };
CORNERS.forEach((c, i) => { BONE['wheel' + c] = KB.wheel + i; BONE['hub' + c] = KB.hub + i; BONE['foil' + c] = BONE['fin' + c] = KB.foil + i; });
const deployable = (b: number) => (b >= KB.wing && b < KB.fill) || b >= KB.foil;

const LA = 0.1, LB = 0.3;

/** Fit c = fixed + mult * L into (base / gain, share). */
function fit(a: ArrayLike<number>, b: ArrayLike<number>, o: number, out: Float32Array, d: number): boolean {
  let mult = 0, fixed = 0;
  const m = [0, 0, 0], f = [0, 0, 0];
  for (let k = 0; k < 3; k++) { m[k] = Math.max(0, (b[o + k] - a[o + k]) / (LB - LA)); f[k] = Math.max(0, a[o + k] - m[k] * LA); mult += m[k]; fixed += f[k]; }
  const share = mult * LIVERY_REF / Math.max(1e-5, mult * LIVERY_REF + fixed);
  if (mult < 0.15 || share < 0.15) { for (let k = 0; k < 3; k++) out[d + k] = a[o + k] + m[k] * (LIVERY_REF - LA); out[d + 8] = 0; return false; }
  for (let k = 0; k < 3; k++) out[d + k] = Math.min(1, (m[k] + f[k] / LIVERY_REF) / LIVERY_GAIN);
  out[d + 8] = share;
  return true;
}

function setData(sk: THREE.Skeleton, L: number[], num = 1) {
  const bm = sk.boneMatrices!, o = DATA_BONE * 16;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) bm[o + i * 4 + k] = L[i];
  bm[o + 3] = num; bm[o + 7] = 1; bm[o + 11] = 1; bm[o + 12] = 0; bm[o + 13] = 1; bm[o + 14] = 1;
  bm[DETAIL_BONE * 16 + 1] = 1; bm[DETAIL_BONE * 16 + 2] = 0;
  if (sk.boneTexture) sk.boneTexture.needsUpdate = true;
}

/** Number tiles, drawn with the kit's own roundel shader. */
export async function bakeNumbers(env: VehicleEnv, cap: Capturer, atlas: Atlas) {
  const k = await kartModels.get('quayside')!.build(env, { livery: kartInfo('quayside')!.defaultPaint, number: 1, minLod: 0, seed: 0, kart: kartInfo('quayside')!, racer: null });
  const mesh = k.object.children.find((c: any) => c.isSkinnedMesh) as THREE.SkinnedMesh, src = mesh.geometry;
  const id = src.attributes.kId as THREE.BufferAttribute;
  let at = 0; for (let i = 0; i < id.count; i++) if (id.getY(i) === PATTERN.roundel) { at = i; break; }
  const g = new THREE.BufferGeometry();
  for (const n in src.attributes) {
    const a = src.attributes[n] as THREE.BufferAttribute, C = a.array.constructor as new (n: number) => THREE.TypedArray, out = new C(4 * a.itemSize);
    for (let i = 0; i < 4; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.array[at * a.itemSize + c];
    g.setAttribute(n, new THREE.BufferAttribute(out, a.itemSize, a.normalized));
  }
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  g.setAttribute('kUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.6, 0, 0.2, 0.6, 0, 0.2, 0.8, 0, 0, 0.8, 0], 3));
  RACERS.forEach((r, i) => {
    setData(mesh.skeleton, [0.2, 0.2, 0.2], r.number);
    const [img] = cap.uv(mesh, g, [0, 1, 2, 0, 2, 3], uv, 256, [PASS.col], kartMaterial('mid', env.materials));
    const [x, y] = tile(i);
    atlas.put({ x, y, w: TILE, h: TILE }, img, 256);
  });
  k.dispose?.();
}

interface Src { mesh: THREE.SkinnedMesh; g: THREE.BufferGeometry; hero: boolean }

function sources(k: KartInstance, lod: Lod): Src[] {
  k.setLod(lod);
  const s = neutralState(); s.glide = 1; k.update!(0, s);
  return k.object.children.filter((c: any) => c.isSkinnedMesh && c.visible).map((c: any) => ({ mesh: c, g: c.geometry, hero: c.name.startsWith('hero-') }));
}

function baseVerts(S: Src, atlas: Atlas, cell: Cell | null): Vert[] {
  const g = S.g, P = attr(g, 'position'), N = attr(g, 'normal'), SI = attr(g, 'skinIndex'), SW = attr(g, 'skinWeight');
  const UV = S.hero ? attr(g, 'uv') : null, bones = S.mesh.skeleton.bones;
  const out: Vert[] = [];
  for (let i = 0; i < P.length / 3; i++) {
    let a = BONE[bones[SI[i * 4]].name] ?? 0, b = BONE[bones[SI[i * 4 + 1]].name] ?? 0, w = SW[i * 4 + 1] / Math.max(1e-4, SW[i * 4] + SW[i * 4 + 1]);
    if (w > 0.5) { [a, b] = [b, a]; w = 1 - w; }
    if (a === b || w < 0.01) { b = a; w = 0; }
    out.push(vert({ p: [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n: norm([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]), uv: !UV ? atlas.white.slice() : cell ? atlas.map(cell, UV[i * 2], UV[i * 2 + 1]) : [UV[i * 2], UV[i * 2 + 1]], b0: a, b1: b, w }));
  }
  return out;
}

/** A copy of the geometry with split distances pushed to one side, so each side samples cleanly. */
function sided(g: THREE.BufferGeometry, name: string, comp: number, val: (i: number, x: number) => number) {
  const o = new THREE.BufferGeometry();
  for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
  const a = attr(g, name), n = g.attributes[name].itemSize;
  for (let i = 0; i < a.length / n; i++) a[i * n + comp] = val(i, a[i * n + comp]);
  o.setAttribute(name, new THREE.BufferAttribute(a, n));
  return o;
}

function kitPart(S: Src, cap: Capturer, atlas: Atlas): Mesh {
  const g = S.g, sk = S.mesh.skeleton, id = attr(g, 'kId'), sp = attr(g, 'kSpt'), kuv = attr(g, 'kUv'), col = attr(g, 'kCol'), altc = attr(g, 'kAlt');
  const glass = (S.mesh.material as THREE.Material).name === 'kart-glass';
  const all = indices(g), verts = baseVerts(S, atlas, null), out = new Mesh();
  const mode = (i: number) => id[i * 4 + 3] & 7, pat = (i: number) => id[i * 4 + 1];
  if (glass) {
    for (let t = 0; t < all.length; t += 3) {
      if (pat(all[t]) === PATTERN.blur) continue;
      for (let k = 0; k < 3; k++) { const v = { ...verts[all[t + k]], c: [0.02, 0.025, 0.03], r: 0.1, m: 0.5, coat: 1 }; out.i.push(out.add(v)); }
    }
    return out;
  }
  // Race numbers.
  const [tx, ty] = tile(0), decalCell: Cell = { x: tx, y: ty, w: TILE, h: TILE };
  const body: number[] = [], dmap = new Map<number, number>();
  for (let t = 0; t < all.length; t += 3) {
    const i0 = all[t];
    if (pat(i0) === PATTERN.badge) continue;
    if (pat(i0) === PATTERN.roundel) {
      for (let k = 0; k < 3; k++) {
        const i = all[t + k]; let j = dmap.get(i);
        if (j === undefined) dmap.set(i, (j = out.add({ ...verts[i], uv: atlas.map(decalCell, kuv[i * 2], kuv[i * 2 + 1]), c: [1, 1, 1], r: 0.35, coat: 0.8, code: code(0, 0, F_DECAL) })));
        out.i.push(j);
      }
      continue;
    }
    body.push(all[t], all[t + 1], all[t + 2]);
  }
  const M = S.mesh.material as THREE.Material;
  const N = 4;
  const shoot = (geo: THREE.BufferGeometry, idx: number[]) => {
    setData(sk, [LA, LA, LA]);
    const [a, srf, em] = cap.tris(S.mesh, geo, idx, [PASS.col, PASS.srf, PASS.em], N, M);
    setData(sk, [LB, LB, LB]);
    const [b] = cap.tris(S.mesh, geo, idx, [PASS.col], N, M);
    const F = field(idx.length / 3, N), codes = new Int32Array(idx.length / 3);
    for (let t = 0; t < idx.length / 3; t++) {
      const i0 = idx[t * 3], ch = id[i0 * 4 + 2], side = sp2(geo, i0);
      const md = mode(i0), alt = (md === 1 || md === 4 || md === 5) ? side < 0 : md === 2 ? Math.abs(side) < sp[i0 * 3 + 1] : false;
      const slot = alt ? Math.floor(id[i0 * 4] / 4) : id[i0 * 4] % 4;
      let lit = 0;
      for (let s = 0; s < F.S; s++) {
        const i = t * F.S + s, o = i * 4, d = i * NF;
        if (!a[o + 3]) continue;
        F.cov[i] = 1;
        if (pat(i0) === PATTERN.sail) {
          const src = alt ? altc : col;
          for (let k = 0; k < 3; k++) F.d[d + k] = src[i0 * 4 + k] ** 2 * (slot ? 0.9 / LIVERY_GAIN : 0.75);
          if (slot) { F.d[d + 8] = 1; lit++; }
          F.d[d + 3] = 0.7; F.d[d + 4] = 0; F.d[d + 5] = col[i0 * 4 + 3]; F.d[d + 6] = 0;
          continue;
        }
        const pt = pat(i0);
        if (pt === PATTERN.hazard || pt === PATTERN.planks) {
          const src = alt ? altc : col;
          for (let k = 0; k < 3; k++) F.d[d + k] = src[i0 * 4 + k] ** 2 * (slot ? 0.95 / LIVERY_GAIN : 0.85);
          if (slot) { F.d[d + 8] = 1; lit++; }
          F.d[d + 3] = 0.45; F.d[d + 4] = 0; F.d[d + 5] = col[i0 * 4 + 3]; F.d[d + 6] = 0.4;
          continue;
        }
        if (ch > 0) {
          const e = Math.max(em[o], em[o + 1], em[o + 2], 1e-3);
          for (let k = 0; k < 3; k++) F.d[d + k] = e > 0.01 ? em[o + k] / e : col[i0 * 4 + k] ** 2;
          F.d[d + 7] = Math.min(3, Math.max(0.6, e));
        } else if (slot && fit(a, b, o, F.d, d)) lit++;
        else for (let k = 0; k < 3; k++) F.d[d + k] = a[o + k];
        F.d[d + 3] = srf[o]; F.d[d + 4] = srf[o + 1]; F.d[d + 5] = srf[o + 2]; F.d[d + 6] = srf[o + 3];
      }
      if (lit && lit < F.S) for (let s = 0; s < F.S; s++) { const i = t * F.S + s, d = i * NF; if (F.cov[i] && F.d[d + 8] === 0) for (let k = 0; k < 3; k++) F.d[d + k] = Math.min(1, F.d[d + k] / LIVERY_REF / LIVERY_GAIN); }
      const pt = pat(i0);
      codes[t] = code(lit ? slot : 0, ch, pt === PATTERN.sail ? F_THIN : pt === PATTERN.hazard ? F_HAZARD : pt === PATTERN.planks ? F_PLANKS : (id[i0 * 4 + 3] & 8) || pt === PATTERN.tread || pt === PATTERN.knobby || pt === PATTERN.sidewall ? F_TYRE : 0);
    }
    return { F, codes };
  };
  // Plain triangles, then each side of split and striped ones.
  const plain: number[] = [], splits: number[] = [], stripes: number[] = [];
  for (let t = 0; t < body.length; t += 3) {
    const md = mode(body[t]);
    (md === 1 || md === 4 || md === 5 ? splits : md === 2 ? stripes : plain).push(body[t], body[t + 1], body[t + 2]);
  }
  const conv = (idx: number[], r: ReturnType<typeof shoot>) => toVerts(verts, idx, r.F, { code: (t) => r.codes[t], split: 0.16 });
  if (plain.length) out.append(conv(plain, shoot(g, plain)));
  const twoSided = (idx: number[], f: (i: number) => number, neg: number, pos: number) => {
    if (!idx.length) return;
    const val = (x: number) => () => x;
    const A = shoot(sided(g, 'kSpt', 0, val(neg)), idx), B = shoot(sided(g, 'kSpt', 0, val(pos)), idx);
    const mA = new Float32Array((idx.length / 3) * NF), mB = new Float32Array((idx.length / 3) * NF), tmp = new Float32Array(NF);
    for (let t = 0; t < idx.length / 3; t++) { triMean(A.F, t, tmp); mA.set(tmp, t * NF); triMean(B.F, t, tmp); mB.set(tmp, t * NF); }
    // Per-vertex values on each side, so shading stays smooth.
    const per = (r: typeof A) => {
      const acc = new Map<number, Float32Array>();
      for (let t = 0; t < idx.length / 3; t++) { triMean(r.F, t, tmp); for (let k = 0; k < 3; k++) { const i = idx[t * 3 + k]; let a = acc.get(i); if (!a) acc.set(i, (a = new Float32Array(NF + 1))); for (let q = 0; q < NF; q++) a[q] += tmp[q]; a[NF]++; } }
      for (const a of acc.values()) for (let q = 0; q < NF; q++) a[q] /= a[NF];
      return acc;
    };
    const pA = per(A), pB = per(B);
    const src = new Mesh(); src.v = verts.map((v, i) => ({ ...v, x: i })); src.i = idx;
    const res = cut(src, f, () => true, (v, isNeg, t) => {
      const c = (isNeg ? A : B).codes[t], mean = (isNeg ? mA : mB), pv = (isNeg ? pA : pB).get(v.x)!;
      const same = Math.abs(pv[8] - mean[t * NF + 8]) < 0.3 && Math.abs(pv[0] - mean[t * NF]) < 0.15;
      const F = same ? pv : mean.subarray(t * NF);
      v.c = [F[0], F[1], F[2]]; v.r = F[3]; v.m = F[4]; v.ao = F[5]; v.coat = F[6]; v.e = F[7]; v.share = F[8]; v.code = c; v.x = 0;
    });
    out.append(res.mesh);
  };
  twoSided(splits, (i) => sp[i * 3], -0.5, 0.5);
  twoSided(stripes, (i) => Math.abs(sp[i * 3]) - sp[i * 3 + 1], 0, 0.9);
  return out;
}
const sp2 = (g: THREE.BufferGeometry, i: number) => (g.attributes.kSpt as THREE.BufferAttribute).getX(i);

async function heroPart(S: Src, cap: Capturer, atlas: Atlas, cell: Cell, own: string | null): Promise<Mesh> {
  const g = S.g, sk = S.mesh.skeleton, idx = indices(g), UV = attr(g, 'uv'), sf = attr(g, 'aSurf'), sp = attr(g, 'aSplit');
  const slotOf = (i: number) => Math.round(sf[i * 4] * 4), kindOf = (i: number) => Math.round(sf[i * 4 + 3] * 8);
  const spoke = (i: number) => Math.abs(sf[i * 4 + 3] * 8 - 1.25) < 0.1;
  if (own) {
    const R = OWN;
    setData(sk, [LA, LA, LA]);
    const [a, srf, em, ex] = cap.uv(S.mesh, g, idx, UV, R, [PASS.col, PASS.srf, PASS.em, PASS.extra]);
    setData(sk, [LB, LB, LB]);
    const [b] = cap.uv(S.mesh, g, idx, UV, R, [PASS.col]);
    // Which texels belong to livery triangles.
    const mask = liveryMask(idx, UV, R, (i) => slotOf(i) > 0);
    const img = new Float32Array(R * R * 4), f = new Float32Array(NF);
    for (let i = 0; i < R * R; i++) {
      const o = i * 4; if (!a[o + 3]) continue;
      const kind = ex[o], ao = 0.4 + 0.6 * srf[o + 2];
      img[o + 3] = 1;
      if (kind === 3 || kind === 4 || kind === 5) {
        const e = Math.max(em[o], em[o + 1], em[o + 2]);
        for (let k = 0; k < 3; k++) img[o + k] = e > 0.02 ? (em[o + k] / e) * Math.min(1, 0.35 + e) : Math.max(a[o + k], 0.05);
        continue;
      }
      if (mask[i]) {
        if (!fit(a, b, o, f, 0)) for (let k = 0; k < 3; k++) f[k] = Math.min(1, f[k] / LIVERY_REF / LIVERY_GAIN);
        for (let k = 0; k < 3; k++) img[o + k] = f[k] * ao;
      } else for (let k = 0; k < 3; k++) img[o + k] = a[o + k] * ao;
    }
    atlas.put(cell, img, R);
    await bakeOwn(cap, own, S.mesh, g, idx, UV, img, srf);
  }
  const N = 4;
  setData(sk, [LA, LA, LA]);
  const [a, srf, em] = cap.tris(S.mesh, g, idx, [PASS.col, PASS.srf, PASS.em], N);
  setData(sk, [LB, LB, LB]);
  const [b] = cap.tris(S.mesh, g, idx, [PASS.col], N);
  const F = field(idx.length / 3, N), codes = new Int32Array(idx.length / 3);
  for (let t = 0; t < idx.length / 3; t++) {
    const i0 = idx[t * 3], kind = kindOf(i0), slot = slotOf(i0);
    const ch = kind === 3 ? CH.head : kind === 4 ? CH.tail : kind === 5 ? CH.boost : 0;
    codes[t] = code(ch ? 0 : slot, ch, (own ? F_OWN : 0) | (kind === 2 ? F_TYRE : 0));
    for (let s = 0; s < F.S; s++) {
      const i = t * F.S + s, o = i * 4, d = i * NF;
      F.cov[i] = 1;
      if (slot && !ch) fit(a, b, o, F.d, d);
      if (ch) F.d[d + 7] = Math.min(3, Math.max(0.5, em[o], em[o + 1], em[o + 2]));
      F.d[d + 3] = srf[o]; F.d[d + 4] = srf[o + 1]; F.d[d + 5] = 0.6 + 0.4 * srf[o + 2]; F.d[d + 6] = srf[o + 3];
    }
  }
  const verts = baseVerts(S, atlas, own ? null : cell);
  verts.forEach((v, i) => { v.x = slotOf(i) && !spoke(i) ? sp[i] : -1; });
  const m = toVerts(verts, idx, F, { colour: false, code: (t) => codes[t], post: (v, f) => { v.ao = f[5]; } });
  const res = cut(m, (i) => m.v[i].x, (t) => (m.v[m.i[t * 3]].code & 3) > 0, (v, neg) => { if (!neg) v.code = (v.code & ~3) | 2; });
  for (const v of res.mesh.v) v.x = 0;
  return res.mesh;
}

function liveryMask(idx: Uint32Array, uv: Float32Array, R: number, on: (i: number) => boolean) {
  const c = document.createElement('canvas'); c.width = c.height = R;
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.strokeStyle = '#fff'; x.lineWidth = 2;
  for (let t = 0; t < idx.length; t += 3) {
    if (!on(idx[t])) continue;
    x.beginPath();
    for (let k = 0; k < 3; k++) { const i = idx[t + k]; k ? x.lineTo(uv[i * 2] * R, uv[i * 2 + 1] * R) : x.moveTo(uv[i * 2] * R, uv[i * 2 + 1] * R); }
    x.closePath(); x.fill(); x.stroke();
  }
  const d = x.getImageData(0, 0, R, R).data, m = new Uint8Array(R * R);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 60 ? 1 : 0;
  return m;
}

const isDep = (a: Vert, b: Vert, c: Vert) => [a, b, c].some((v) => deployable(v.b0) || (v.w > 0 && deployable(v.b1)));
function arrange(m: Mesh, target: number, depTarget: number, tex: boolean, err = 0.05): Mesh {
  const o = { uv: tex ? 6 : 0, col: tex ? 0.5 : 1.5, prune: true, err };
  const decals = m.filter((a) => (a.code & F_DECAL) !== 0);
  const body = m.filter((a, b, c) => !(a.code & F_DECAL) && !isDep(a, b, c));
  const dep = m.filter((a, b, c) => !(a.code & F_DECAL) && isDep(a, b, c));
  const out = new Mesh().append(simplify(body, target, o)).append(decals);
  out.stowed = out.i.length;
  return out.append(simplify(dep, depTarget, { uv: 0, col: 1 }));
}

export async function bakeKart(env: VehicleEnv, cap: Capturer, atlas: Atlas, id: string): Promise<[Packer, Packer]> {
  const info = kartInfo(id)!, spec = SPECS[id];
  const k = await kartModels.get(id)!.build(env, { livery: info.defaultPaint, number: 1, minLod: 0, seed: 0, kart: info, racer: RACERS.find((r) => r.kind === 'human')! });
  const hero = HERO[id] ? parse(await env.assets.binary(HERO[id])).header : null;
  const wheels = resolveWheels(hero ? { style: 'classic', ...hero.wheels } : spec.wheels);
  const gl = gliderLayout(hero ? { ...(spec.glider || {}), mount: [hero.gliderMount[0], hero.gliderMount[1] - 0.12, hero.gliderMount[2]] } : spec.glider || {});
  const cell = hero ? atlas.cell() : null;
  const level = async (lod: Lod, own: string | null = null) => {
    const m = new Mesh();
    for (const S of sources(k, lod)) m.append(S.hero ? await heroPart(S, cap, atlas, cell!, own) : weld(kitPart(S, cap, atlas), vkey));
    return m;
  };
  const top = arrange(await level(0, hero ? `k-${id}` : null), 16000, 1400, !!hero, 0.02);
  top.own = !!hero;
  const mid = await level(1), low = await level(2);
  const lods = [top, arrange(mid, 3800, 500, !!hero), arrange(low, 1500, 300, !!hero)];
  const pk = new Packer();
  const meta: KartMeta = { kind: 'kart', id, anchors: k.anchors, wheels: wheels.dims.map((d) => [...d.c] as V3), maxSteer: wheels.s.maxSteer ?? 0.36, gain: spec.motion?.gain ?? 1, top: [...gl.top] as V3, mount: [...gl.mount] as V3 };
  pk.model(meta, lods.slice(1));
  const hiPack = new Packer(); hiPack.model(meta, lods.slice(0, 1));
  console.log(`kart ${id}: ${lods.map((l) => `${l.stowed / 3}+${(l.i.length - l.stowed) / 3}`).join(' / ')}`);
  k.dispose?.();
  return [pk, hiPack];
}
