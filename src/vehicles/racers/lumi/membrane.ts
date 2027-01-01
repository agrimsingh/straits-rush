/** Places the control lattice of Lumi's membrane. Layout comes from lumi_membrane.py. */
import * as THREE from 'three';
import { FIT, SKELETON } from '../../core/fit';
import type { Rig } from '../../core/types';
import { basis } from '../../rig/solve';

type Pin = [string, number, number, number, string, number, number, number, number];
export interface SheetDef { name: string; cols: number; cape: number; sag: number; scallop: number; ribs: [Pin, Pin][] }

interface Anchor { a: number; pa: THREE.Vector3; b: number; pb: THREE.Vector3; w: number }
interface Sheet { def: SheetDef; k: number; n: number; c: number; A: Anchor[]; B: Anchor[]; hand: number; bones: THREE.Bone[]; P: THREE.Vector3[]; inv: THREE.Quaternion[]; open: number }

const va = new THREE.Vector3(), vb = new THREE.Vector3(), vm = new THREE.Vector3(), vr = new THREE.Vector3(), du = new THREE.Vector3(), dv = new THREE.Vector3(), vn = new THREE.Vector3();
const ROOT = new THREE.Vector3(...FIT.seat);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export interface WebDrive { time: number; speed: number; sway: number; lift: number; billow: number; flutter: number; shield: number }

export class Membrane {
  private sheets: Sheet[] = [];
  private pos: THREE.Vector3[] = []; private rot: THREE.Quaternion[] = []; private par: number[] = []; private bones: THREE.Bone[] = [];

  constructor(rig: Rig, defs: SheetDef[]) {
    const idx = new Map<string, number>();
    SKELETON.forEach((s, i) => { idx.set(s.name, i); this.bones.push(rig.bones[s.name]); this.pos.push(rig.bind[s.name].clone()); this.rot.push(new THREE.Quaternion()); this.par.push(s.parent ? idx.get(s.parent)! : -1); });
    for (const def of defs) for (const k of [-1, 1]) {
      const side = k < 0 ? 'L' : 'R', nm = (n: string) => (k < 0 ? n.replace(/R$/, 'L') : n);
      const anchor = (p: Pin): Anchor => {
        const a = idx.get(nm(p[0]))!, b = idx.get(nm(p[4]))!;
        return { a, b, w: p[8], pa: new THREE.Vector3(p[1] * k, p[2], p[3]).sub(this.pos[a]), pb: new THREE.Vector3(p[5] * k, p[6], p[7]).sub(this.pos[b]) };
      };
      const n = def.ribs.length, c = def.cols, sh: Sheet = { def, k, n, c, A: def.ribs.map((r) => anchor(r[0])), B: def.ribs.map((r) => anchor(r[1])), hand: idx.get('hand' + side)!, bones: [], P: [], inv: [], open: 0 };
      for (let i = 0; i < n * c; i++) { sh.bones.push(rig.extra[`${def.name}${side}${i}`]); sh.P.push(new THREE.Vector3()); sh.inv.push(new THREE.Quaternion()); }
      this.place(sh, null);
      for (let i = 0; i < n * c; i++) this.frame(sh, i, sh.inv[i]).invert();
      this.sheets.push(sh);
    }
  }

  private at(o: THREE.Vector3, a: Anchor, tmp: THREE.Vector3) {
    o.copy(a.pa).applyQuaternion(this.rot[a.a]).add(this.pos[a.a]);
    if (a.w > 0) o.lerp(tmp.copy(a.pb).applyQuaternion(this.rot[a.b]).add(this.pos[a.b]), a.w);
    return o;
  }

  private place(sh: Sheet, d: WebDrive | null) {
    const { def, k, n, c, P, open } = sh, shut = 1 - open, cape = def.cape > 0;
    const shield = d && k > 0 ? d.shield : 0;
    this.at(vr, sh.A[0], du).add(this.at(vm, sh.B[0], du)).multiplyScalar(0.5);
    // Sheet normal, pointing back and up, for billow and flutter.
    this.at(du, sh.A[n - 1], vm).sub(vr); this.at(dv, sh.B[n - 1], vm).sub(vr);
    vn.crossVectors(du, dv).normalize();
    if (vn.z + vn.y * 0.5 < 0) vn.negate();
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), bow = Math.sin(Math.PI * u);
      this.at(va, sh.A[i], du); this.at(vb, sh.B[i], du);
      if (cape) vb.lerp(va, def.sag * shut + 0.22 * bow * open);
      vm.addVectors(va, vb).multiplyScalar(0.5).sub(vr).negate();
      for (let j = 0; j < c; j++) {
        const v = j / (c - 1), env = Math.sin(Math.PI * v), p = P[i * c + j];
        p.lerpVectors(va, vb, v);
        if (!cape) {
          p.addScaledVector(vm, def.scallop * Math.pow(env, 0.8) * u * u * (1 - 0.6 * shield));
          const hang = env * shut * (0.35 + 0.65 * u), pl = (j % 2 ? 1 : -1) * env * shut * (0.4 + 0.6 * u);
          p.x += k * (0.03 * hang + 0.022 * pl + 0.03 * open * env * u * u);
          p.y += -0.035 * hang + 0.012 * pl;
        }
        if (!d || j === 0 || (j === c - 1 && !cape) || (cape && open < 0.01)) continue;
        const free = cape ? v * bow : env * (0.25 + 0.75 * u);
        p.x += d.sway * free;
        p.y += d.lift * free;
        // Air fills the open sheet.
        p.addScaledVector(vn, d.billow * open * free);
        // A travelling ripple that grows toward the trailing edge.
        const trail = cape ? v * bow * 0.4 : u * u * u * Math.sqrt(env);
        const ph = (cape ? u : v) * 11 - d.time * 24 + k;
        const fl = (Math.sin(ph) + 0.4 * Math.sin(ph * 1.9 + 1)) * (0.022 * d.flutter + 0.004 * d.speed) * trail * (0.3 + 0.7 * open);
        p.addScaledVector(vn, fl);
        // The hiding fold curves out around the face.
        if (shield > 0 && !cape) { p.z -= 0.07 * shield * env * u; p.x -= 0.05 * shield * env * u; }
        if (!cape) this.clear(p, k, env);
      }
    }
    // Relax the interior so the open sheet drapes smoothly.
    if (d && !cape && open > 0.05) for (let it = 0; it < 2; it++) for (let i = 1; i < n - 1; i++) for (let j = 1; j < c - 1; j++) {
      const q = i * c + j;
      vm.copy(P[q - 1]).add(P[q + 1]).add(P[q - c]).add(P[q + c]).multiplyScalar(0.25);
      P[q].lerp(vm, 0.5 * open);
    }
  }

  /** Keep loose membrane inside the cockpit tub, or above its rim when spread. */
  private clear(p: THREE.Vector3, k: number, env: number) {
    const ax = p.x * k, rim = 0.55;
    if (p.y < rim && ax > 0.27) {
      // Blend between tucking inward and lifting over, so the sheet never pops.
      const over = clamp01((ax - 0.27) / 0.1);
      p.y += (rim - p.y) * over * over * (3 - 2 * over);
      p.x = k * (0.27 + (ax - 0.27) * (0.5 + 0.5 * over));
    }
    const floor = 0.37 - (1 - env) * 0.06;
    if (p.y < floor) p.y = floor;
    // Seat back and its side bolsters.
    const back = 0.27 + (p.y - 0.34) * 0.2 + Math.max(0, ax - 0.26) * 2;
    if (p.y < 0.84 && p.z > back) p.z = back + (p.z - back) * 0.15;
  }

  private frame(sh: Sheet, i: number, q: THREE.Quaternion) {
    const { n, c, P } = sh, r = (i / c) | 0, s = i % c;
    du.subVectors(P[Math.min(n - 1, r + 1) * c + s], P[Math.max(0, r - 1) * c + s]);
    dv.subVectors(P[r * c + Math.min(c - 1, s + 1)], P[r * c + Math.max(0, s - 1)]);
    if (dv.lengthSq() < 1e-5 && r > 0) dv.subVectors(P[(r - 1) * c + c - 1], P[(r - 1) * c]);
    return basis(q, du, dv);
  }

  update(dt: number, d: WebDrive) {
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i], p = this.par[i];
      if (p < 0) { this.pos[i].copy(b.position); this.rot[i].copy(b.quaternion); continue; }
      this.pos[i].copy(b.position).applyQuaternion(this.rot[p]).add(this.pos[p]);
      this.rot[i].multiplyQuaternions(this.rot[p], b.quaternion);
    }
    for (const sh of this.sheets) {
      // Openness follows how far the wrist has swung out from the shoulder.
      const hand = this.pos[sh.hand];
      const want = clamp01((hand.x * sh.k - 0.27) / 0.18 + Math.max(0, hand.y - 0.78) * 2);
      sh.open += (want - sh.open) * (1 - Math.exp(-dt * 10));
      this.place(sh, d);
      for (let i = 0; i < sh.P.length; i++) {
        const b = sh.bones[i];
        b.position.subVectors(sh.P[i], ROOT);
        this.frame(sh, i, b.quaternion).multiply(sh.inv[i]);
      }
    }
  }
}
