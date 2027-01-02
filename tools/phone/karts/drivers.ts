import * as THREE from 'three';
import { CH, DB, F_OWN, KB, POSES, code, type DriverMeta, type PoseName, type V3 } from '../../../src/phone/karts/format';
import { neutralInput, type DriveInput } from '../../../src/vehicles/core/drive';
import type { RacerEmote, Rig, VehicleEnv } from '../../../src/vehicles/core/types';
import { createVehicle, type Vehicle } from '../../../src/vehicles/core/vehicle';
import { motionSignals } from '../../../src/vehicles/rig';
import type { Atlas } from './atlas';
import { PASS, type Capturer } from './capture';
import { NF, field, toVerts } from './convert';
import { OWN, bakeOwn } from './own';
import { Packer, attr, indices, norm, simplify, vert, weld, vkey, type Mesh, type Vert } from './mesh';

const STD: Record<string, number> = {
  root: DB.base, hips: DB.base, thighL: DB.base, shinL: DB.base, footL: DB.base, thighR: DB.base, shinR: DB.base, footR: DB.base,
  spine: DB.torso, chest: DB.torso, neck: DB.torso, clavicleL: DB.torso, clavicleR: DB.torso, head: DB.head,
  upperArmL: DB.armL, foreArmL: DB.foreL, handL: DB.foreL, upperArmR: DB.armR, foreArmR: DB.foreR, handR: DB.foreR,
};

function groups(rig: Rig) {
  const names = rig.list.map((b) => b.name);
  const tails = names.filter((n) => /^tail\d+$/.test(n));
  const g = new Map<string, number>();
  const rep: (THREE.Bone | null)[] = ['hips', 'chest', 'head', 'upperArmL', 'foreArmL', 'upperArmR', 'foreArmR'].map((n) => (rig.bones as any)[n]);
  rep.push(null, null);
  for (const b of rig.list) {
    const n = b.name;
    let k = STD[n];
    if (k === undefined) {
      const ti = tails.indexOf(n), pl = /^plume.(\d)$/.exec(n);
      if (ti >= 0) { k = ti < Math.ceil(tails.length / 2) ? DB.tail0 : DB.tail1; rep[k] ??= b; }
      else if (pl) { k = +pl[1] < 2 ? DB.tail0 : DB.tail1; if (n.startsWith('plumeB')) rep[k] ??= b; }
      else if (/^stalk/.test(n)) { k = DB.head; rep[DB.head] = rig.extra.stalkL; }
      else if (/^shoulderHelper/.test(n)) k = n.endsWith('L') ? DB.armL : DB.armR;
      else k = g.get(b.parent!.name) ?? DB.base;
    }
    g.set(n, k);
  }
  return { of: names.map((n) => g.get(n)!), rep };
}

interface PoseDef { t: number; in?: Partial<DriveInput>; emote?: RacerEmote; peak?: boolean }
const DRIVE: Partial<DriveInput> = { speed: 20, throttle: 1 };
const DEF: Record<PoseName, PoseDef> = {
  rest: { t: 1.5 },
  left: { t: 1.2, in: { steer: 1, yawRate: 0.8 } },
  right: { t: 1.2, in: { steer: -1, yawRate: -0.8 } },
  driftL: { t: 1.2, in: { steer: 0.8, yawRate: 0.9, drifting: true, driftDir: 1, driftLevel: 2, slip: 0.4 } },
  driftR: { t: 1.2, in: { steer: -0.8, yawRate: -0.9, drifting: true, driftDir: -1, driftLevel: 2, slip: -0.4 } },
  boost: { t: 0.5, in: { speed: 34, boosting: true }, emote: 'boost' },
  air: { t: 0.8, in: { mode: 'glide', airborne: true } },
  hit: { t: 0.35, in: { speed: 10, hit: true }, emote: 'hit' },
  cheer: { t: 1.3, emote: 'cheer', peak: true },
  win: { t: 2.2, in: { speed: 10 }, emote: 'win', peak: true },
  win2: { t: 2.9, in: { speed: 10 }, emote: 'win' },
  lose: { t: 2.5, in: { speed: 10 }, emote: 'lose' },
  throw: { t: 0.55, emote: 'throw', peak: true },
  throwBack: { t: 0.55, emote: 'throwBack', peak: true },
  lookL: { t: 1.5, in: { look: 1.1 } },
  lookR: { t: 1.5, in: { look: -1.1 } },
};

function step(v: Vehicle, inp: Partial<DriveInput>, dt = 1 / 30) {
  Object.assign(v.drive.input, neutralInput(), DRIVE, inp);
  v.step(dt);
}
function skinMats(v: Vehicle, mesh: THREE.SkinnedMesh): THREE.Matrix4[] {
  v.root.updateMatrixWorld(true);
  const inv = v.racer!.object.matrixWorld.clone().invert(), sk = mesh.skeleton;
  return sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld).multiply(sk.boneInverses[i]));
}

const skinned = (v: Vehicle) => { let m!: THREE.SkinnedMesh; v.racer!.object.traverseVisible((o: any) => { if (o.isSkinnedMesh && !m) m = o; }); return m; };

export async function bakeDriver(env: VehicleEnv, cap: Capturer, atlas: Atlas, id: string): Promise<[Packer, Packer]> {
  const v = await createVehicle(env, { racerId: id, kartId: 'proxy' });
  v.setLod(0);
  const rig = v.racer!.rig, { of, rep } = groups(rig);
  for (let i = 0; i < 45; i++) step(v, {});
  // Avoid catching a blink.
  for (let i = 0; i < 40 && (motionSignals(rig)?.blink ?? 0) > 0.02; i++) step(v, {});
  (rig.root.userData.lumi as any) && ((rig.root.userData.lumi.blinkT = 1));
  const m0 = skinned(v);
  const rest = skinMats(v, m0);
  const restBones = rig.list.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }));
  const pivots = rep.map((b) => (b ? rig.bind[b.name].clone().applyMatrix4(rest[rig.list.indexOf(b)]) : new THREE.Vector3(0, 0.5, 0.4))) as THREE.Vector3[];
  const rel = (now: THREE.Matrix4[]) => rep.map((b, k) => {
    if (!b) return [0, 0, 0, 1, 0, 0, 0];
    const i = rig.list.indexOf(b), M = now[i].clone().multiply(rest[i].clone().invert());
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    M.decompose(p, q, s);
    const at = pivots[k].clone().applyMatrix4(M).sub(pivots[k]);
    return [q.x, q.y, q.z, q.w, at.x, at.y, at.z];
  }).flat();

  // ---- geometry in the rest pose
  const textured = !!m0.geometry.attributes.uv;
  const cell = textured ? atlas.cell(id.startsWith('reserve') ? 256 : 448) : null;
  const lods: Mesh[] = [];
  const N = 4;
  const build = async (lod: 0 | 1 | 2, own: boolean): Promise<Mesh> => {
    v.setLod(lod);
    const mesh = skinned(v), g = mesh.geometry, idx = indices(g);
    const P = attr(g, 'position'), Nn = attr(g, 'normal'), SI = attr(g, 'skinIndex'), SW = attr(g, 'skinWeight'), UV = textured ? attr(g, 'uv') : null;
    const [col, srf, em] = cap.tris(mesh, g, idx, [PASS.col, PASS.srf, PASS.em], N);
    const F = field(idx.length / 3, N);
    for (let i = 0; i < F.cov.length; i++) {
      if (!col[i * 4 + 3]) continue;
      F.cov[i] = 1;
      const o = i * NF, e = Math.max(em[i * 4], em[i * 4 + 1], em[i * 4 + 2]);
      let c = [col[i * 4], col[i * 4 + 1], col[i * 4 + 2]];
      if (e > 0.05) c = [em[i * 4] / e, em[i * 4 + 1] / e, em[i * 4 + 2] / e];
      F.d.set([c[0], c[1], c[2], srf[i * 4], srf[i * 4 + 1], srf[i * 4 + 2], srf[i * 4 + 3], e > 0.05 ? Math.min(3, e) : 0, 0, 0, 0], o);
    }
    const verts: Vert[] = [];
    const p = new THREE.Vector3(), n = new THREE.Vector3(), tp = new THREE.Vector3(), tn = new THREE.Vector3();
    const nms = rest.map((M) => new THREE.Matrix3().setFromMatrix4(M));
    for (let i = 0; i < P.length / 3; i++) {
      p.set(0, 0, 0); n.set(0, 0, 0);
      const w = new Float32Array(DB.count); let tot = 0;
      for (let k = 0; k < 4; k++) {
        const wt = SW[i * 4 + k], b = SI[i * 4 + k];
        if (wt <= 0) continue;
        tot += wt;
        p.addScaledVector(tp.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(rest[b]), wt);
        n.addScaledVector(tn.set(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]).applyMatrix3(nms[b]), wt);
        const f = fitted.get(b);
        if (f) { w[f[0]] += wt * (1 - f[2]); w[f[1]] += wt * f[2]; } else w[of[b] ?? 0] += wt;
      }
      if (tot > 0) p.divideScalar(tot);
      const order = [...w.keys()].sort((a, b) => w[b] - w[a]);
      const a = order[0], b = order[1], s = w[a] + w[b] || 1;
      verts.push(vert({ p: p.toArray(), n: norm(n.toArray()), uv: !cell ? atlas.white.slice() : own ? [UV![i * 2], UV![i * 2 + 1]] : atlas.map(cell, UV![i * 2], UV![i * 2 + 1]), b0: KB.count + a, b1: KB.count + (w[b] > 0 ? b : a), w: w[b] / s }));
    }
    if (own && cell) {
      const [img, s2] = cap.uv(mesh, g, idx, UV!, OWN, [PASS.col, PASS.srf]);
      for (let i = 0; i < img.length; i += 4) { const a = 0.35 + 0.65 * s2[i + 2]; img[i] *= a; img[i + 1] *= a; img[i + 2] *= a; }
      atlas.put(cell, img, OWN);
      const posed = new Float32Array(verts.length * 3);
      verts.forEach((v, i) => posed.set(v.p, i * 3));
      await bakeOwn(cap, `d-${id}`, mesh, g, idx, UV!, img, s2, posed);
    }
    return toVerts(verts, idx, F, {
      colour: !textured, minCov: 0.34, split: 0.2,
      code: (t) => { let e = 0; for (let s = 0; s < F.S; s++) e += F.d[(t * F.S + s) * NF + 7]; return code(0, e / F.S > 0.1 ? CH.always : 0, own && cell ? F_OWN : 0); },
      post: (vt, f) => { if (textured) vt.ao = 0.5 + 0.5 * f[5]; },
    });
  };
  const restore = () => { rig.list.forEach((b, i) => { b.position.copy(restBones[i].p); b.quaternion.copy(restBones[i].q); b.scale.copy(restBones[i].s); }); v.root.updateMatrixWorld(true); };
  const captured: THREE.Matrix4[][] = [];
  // ---- poses
  v.setLod(1);
  const table = new Float32Array(POSES.length * DB.count * 7);
  const score = (r: number[]) => { let s = 0; for (let k = 1; k < 7; k++) s += Math.hypot(r[k * 7 + 4], r[k * 7 + 5], r[k * 7 + 6]) + (1 - Math.abs(r[k * 7 + 3])); return s; };
  POSES.forEach((name, pi) => {
    if (name === 'rest') { table.set(rel(rest), 0); captured.push(rest); return; }
    const d = DEF[name];
    v.drive.trigger('none');
    for (let i = 0; i < 20; i++) step(v, {});
    if (d.emote) v.drive.trigger(d.emote, d.t + 0.5);
    let best: number[] = [], bs = -1, bm = rest;
    const steps = Math.round(d.t * 30);
    for (let i = 0; i < steps; i++) {
      step(v, d.in ?? {});
      if ((d.peak && i > 4) || i === steps - 1) { const now = skinMats(v, skinned(v)), r = rel(now), s = score(r); if (s > bs) { bs = s; best = r; bm = now; } }
    }
    // Long reaches pull the membrane thin; hold them back.
    if (rig.root.userData.lumi) for (let k = DB.armL; k <= DB.foreR; k++) {
      const o = k * 7, reach = Math.hypot(best[o + 4], best[o + 5], best[o + 6]), f = Math.min(1, 0.12 / Math.max(reach, 1e-3));
      const qq = new THREE.Quaternion(best[o], best[o + 1], best[o + 2], best[o + 3]).slerp(new THREE.Quaternion(), 1 - f);
      best.splice(o, 7, qq.x, qq.y, qq.z, qq.w, best[o + 4] * f, best[o + 5] * f, best[o + 6] * f);
    }
    table.set(best, pi * DB.count * 7); captured.push(bm);
  });
  // Bones hung off the root (membrane lattices) follow whichever groups best explain their motion.
  const fitted = new Map<number, [number, number, number]>();
  const relM = captured.map((now) => rep.map((b) => { if (!b) return null; const i = rig.list.indexOf(b); return now[i].clone().multiply(rest[i].clone().invert()); }));
  rig.list.forEach((b, i) => {
    if (i < 20 || of[i] !== DB.base) return;
    const at = rig.bind[b.name].clone().applyMatrix4(rest[i]);
    const truth = captured.map((now) => rig.bind[b.name].clone().applyMatrix4(now[i]));
    const pred = rep.map((_, k) => relM.map((r) => (r[k] ? at.clone().applyMatrix4(r[k]!) : null)));
    let best: [number, number, number] = [0, 0, 0], be = Infinity;
    const t = new THREE.Vector3();
    for (let x = 0; x < 7; x++) for (let y = x; y < 7; y++) for (let w = 0; w <= (x === y ? 0 : 8); w++) {
      let err = 0;
      for (let n = 1; n < truth.length; n++) err += t.lerpVectors(pred[x][n]!, pred[y][n]!, w / 8).distanceToSquared(truth[n]);
      if (err < be - 1e-7) { be = err; best = [x, y, w / 8]; }
    }
    fitted.set(i, best);
  });
  restore();

  let top = await build(0, true);
  if (!textured) top = weld(top, vkey);
  top = simplify(top, 10000, { err: 0.02 });
  top.own = textured;
  lods.push(top);
  let hi = await build(1, false);
  if (!textured) hi = weld(hi, vkey);
  lods.push(simplify(hi, 2400, { err: 0.08 }));
  let lo = await build(2, false);
  if (!textured) lo = weld(lo, vkey);
  lods.push(simplify(lo, 1000, { err: 0.1 }));

  const pk = new Packer();
  const meta: DriverMeta = { kind: 'driver', id, pivots: pivots.map((p) => p.toArray() as V3), poses: pk.blob(table), energy: v.racer!.style?.energy ?? 1, kindOf: v.racer!.style?.kind ?? 'biped' };
  pk.model(meta, lods.slice(1));
  const hiPack = new Packer(); hiPack.model(meta, lods.slice(0, 1));
  console.log(`driver ${id}: ${lods.map((l) => l.tris).join('/')}`);
  v.dispose();
  return [pk, hiPack];
}
