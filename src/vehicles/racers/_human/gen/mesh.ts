/** Parametric patch mesher with shared UVs, skin weights and mirroring. */
import * as THREE from 'three';
import { SKELETON } from '../../../core/fit';

export const BONES: string[] = [...SKELETON.map((b) => b.name as string)];
for (const s of ['L', 'R']) for (const e of ['twist', 'shoulderHelper', 'elbowHelper']) BONES.push(e + s);
for (const s of ['L', 'R']) BONES.push(`fingers${s}`, `fingers${s}1`, `index${s}`, `index${s}1`, `thumb${s}`);
// Optional hem hinges come last so rigs without a jacket keep the same indices.
export const REQUIRED = BONES.length;
BONES.push('clothHemA', 'clothHemB', 'clothHemC', 'clothHemD', 'clothHemE');
export const BI: Record<string, number> = Object.fromEntries(BONES.map((b, i) => [b, i]));
const MIRROR = BONES.map((b) => {
  const m = /^(.*?)([LR])(\d*)$/.exec(b);
  return m ? BI[m[1] + (m[2] === 'L' ? 'R' : 'L') + m[3]] ?? BI[b] : BI[b];
});

/** Surface classes carried per vertex. */
export const CLS = { cloth: [0, 1, 1, 0], leather: [0, 0.35, 0.5, 0], hard: [1, 0, 0, 0], visor: [1, 0, 0, 1], rubber: [0, 0, 0.3, 0], metal: [0.3, 0, 0, 0] } as const;
export type Cls = readonly [number, number, number, number];

export const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const gauss = (x: number, w: number) => Math.exp(-(x * x) / (w * w));

/** Catmull-Rom interpolation over keys [[t, ...values]]. */
export function curve(keys: number[][]): (t: number, out: Float64Array) => Float64Array {
  const n = keys.length, d = keys[0].length - 1;
  const tan = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    return k.slice(1).map((_, j) => (i === 0 || i === n - 1 ? 0 : (b[j + 1] - a[j + 1]) / (b[0] - a[0])));
  });
  return (t, out) => {
    let i = 0;
    while (i < n - 2 && t > keys[i + 1][0]) i++;
    const A = keys[i], B = keys[i + 1], h = B[0] - A[0], u = sat((t - A[0]) / h), u2 = u * u, u3 = u2 * u;
    for (let j = 0; j < d; j++) out[j] = (2 * u3 - 3 * u2 + 1) * A[j + 1] + (u3 - 2 * u2 + u) * h * tan[i][j] + (-2 * u3 + 3 * u2) * B[j + 1] + (u3 - u2) * h * tan[i + 1][j];
    return out;
  };
}

export class Weights {
  i: number[] = []; w: number[] = [];
  clear() { this.i.length = 0; this.w.length = 0; return this; }
  add(b: string | number, w: number) {
    if (w <= 1e-4) return this;
    const i = typeof b === 'number' ? b : BI[b];
    const k = this.i.indexOf(i);
    if (k >= 0) this.w[k] += w; else { this.i.push(i); this.w.push(w); }
    return this;
  }
  scale(f: number) { for (let k = 0; k < this.w.length; k++) this.w[k] *= f; return this; }
  /** Blend from the current mix toward bone b. */
  to(b: string, f: number) { if (f <= 0) return this; this.scale(1 - f); return this.add(b, f); }
}

export type Rect = [number, number, number, number]; // x, y, w, h in 0..1

export interface Patch {
  name: string;
  /** Grid resolution at LOD0. */
  nu: number; nv: number;
  surf: (u: number, v: number, out: THREE.Vector3) => THREE.Vector3;
  wrap?: boolean;
  /** Physical size in metres of (u, v); estimated when omitted. */
  size?: [number, number];
  /** Share a rect with these uv sub-rect mappings. */
  rect?: Rect;
  /** Texel density weight for packing. */
  density?: number;
  /** Map to a flat swatch instead of its own texels. */
  swatch?: string;
  cls: Cls | ((u: number, v: number) => Cls);
  skin: string | ((u: number, v: number, p: THREE.Vector3, w: Weights) => void);
  mirror?: boolean;
  paint?: Paint;
  /** Custom row distribution. */
  vmap?: (v: number) => number;
  umap?: (u: number) => number;
  noAO?: boolean;
  flip?: boolean;
  onlyFar?: boolean;
  shareWith?: Patch;
  /** Keep exact columns at every LOD. */
  fixedU?: boolean;
  keep?: number; // minimum LOD it survives in (default 2)
  ao?: number;
  /** Adjusts a computed vertex normal, e.g. to hide the join between parts. */
  normal?: (u: number, v: number, p: THREE.Vector3, n: THREE.Vector3) => void;
}

export interface Texel {
  u: number; v: number; x: number; y: number; // x,y metres within the patch
  W: number; H: number;
  p: THREE.Vector3; n: THREE.Vector3;
  r: number; g: number; b: number; rough: number; metal: number; ao: number; h: number;
}
export type Paint = (t: Texel) => void;

export interface MeshData { pos: Float32Array; nor: Float32Array; uv: Float32Array; si: Uint8Array; sw: Uint8Array; cls: Uint8Array; ao: Uint8Array; idx: Uint16Array }

export class MeshBuilder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; si: number[] = []; sw: number[] = []; cls: number[] = []; idx: number[] = []; ao: number[] = [];
  private W = new Weights();

  add(P: Patch, q: number, lod: number, aoFn: (p: THREE.Vector3, n: THREE.Vector3, part: string) => number, pad: number) {
    if ((P.keep ?? 2) < lod || (P.onlyFar && lod < 2)) return;
    const nu = P.fixedU ? P.nu : Math.max(P.wrap ? 5 : 1, Math.round(P.nu * q)), nv = Math.max(1, Math.round(P.nv * q));
    const cols = nu + 1, cnt = cols * (nv + 1);
    const pts: THREE.Vector3[] = [], us: number[] = [], vs: number[] = [];
    for (let i = 0; i <= nu; i++) us.push(P.umap ? P.umap(i / nu) : i / nu);
    for (let j = 0; j <= nv; j++) vs.push(P.vmap ? P.vmap(j / nv) : j / nv);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(P.surf(P.wrap && i === nu ? 0 : us[i], vs[j], new THREE.Vector3()));
    const nrm = pts.map(() => new THREE.Vector3());
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const quad: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = j * cols + i, k1 = k + 1, k2 = k + cols, k3 = k2 + 1;
      if (P.flip) quad.push(k, k3, k1, k, k2, k3); else quad.push(k, k1, k3, k, k3, k2);
    }
    for (let t = 0; t < quad.length; t += 3) {
      const A = quad[t], B = quad[t + 1], C = quad[t + 2];
      c.crossVectors(a.subVectors(pts[B], pts[A]), b.subVectors(pts[C], pts[A]));
      nrm[A].add(c); nrm[B].add(c); nrm[C].add(c);
    }
    for (let j = 0; j <= nv; j++) {
      if (P.wrap) {
        const k = j * cols;
        if (pts[k].distanceToSquared(pts[k + Math.floor(nu / 2)]) < 1e-10) { c.set(0, 0, 0); for (let i = 0; i <= nu; i++) c.add(nrm[k + i]); for (let i = 0; i <= nu; i++) nrm[k + i].copy(c); }
        else { nrm[k].add(nrm[k + nu]); nrm[k + nu].copy(nrm[k]); }
      }
    }
    const R = P.rect!;
    for (const side of P.mirror ? [1, -1] : [1]) {
      const base = this.pos.length / 3;
      for (let k = 0; k < cnt; k++) {
        const u = us[k % cols], v = vs[Math.floor(k / cols)], p = pts[k];
        c.copy(nrm[k]); if (c.lengthSq() < 1e-20) c.set(0, 1, 0); c.normalize();
        P.normal?.(u, v, p, c);
        this.pos.push(p.x * side, p.y, p.z); this.nor.push(c.x * side, c.y, c.z);
        this.uv.push(R[0] + pad + (R[2] - 2 * pad) * u, R[1] + pad + (R[3] - 2 * pad) * v);
        const w = this.W.clear();
        if (typeof P.skin === 'string') w.add(P.skin, 1); else P.skin(u, v, p, w);
        const ord = w.i.map((bi, m) => [bi, w.w[m]]).filter((e) => e[1] > 1e-3).sort((x, y) => y[1] - x[1]).slice(0, 4);
        const tot = ord.reduce((s, e) => s + e[1], 0);
        let acc = 0;
        for (let m = 0; m < 4; m++) {
          const e = ord[m];
          this.si.push(e ? (side < 0 ? MIRROR[e[0]] : e[0]) : 0);
          const val = e ? Math.round((e[1] / tot) * 255) : 0; acc += val; this.sw.push(val);
        }
        this.sw[this.sw.length - 4] += 255 - acc;
        const cl = typeof P.cls === 'function' ? P.cls(u, v) : P.cls;
        for (let m = 0; m < 4; m++) this.cls.push(Math.round(cl[m] * 255));
        const ao = (P.noAO ? 1 : aoFn(p, c, P.name)) * (P.ao ?? 1);
        this.ao.push(Math.round(sat(ao) * 255));
      }
      for (let t = 0; t < quad.length; t += 3) {
        const A = quad[t], B = quad[t + 1], C = quad[t + 2];
        if (pts[A].distanceToSquared(pts[B]) < 1e-12 || pts[B].distanceToSquared(pts[C]) < 1e-12 || pts[A].distanceToSquared(pts[C]) < 1e-12) continue;
        if (side > 0) this.idx.push(base + A, base + B, base + C); else this.idx.push(base + A, base + C, base + B);
      }
    }
  }

  done(): MeshData {
    if (this.pos.length / 3 > 65535) throw new Error('human mesh too large');
    return { pos: new Float32Array(this.pos), nor: new Float32Array(this.nor), uv: new Float32Array(this.uv), si: new Uint8Array(this.si), sw: new Uint8Array(this.sw), cls: new Uint8Array(this.cls), ao: new Uint8Array(this.ao), idx: new Uint16Array(this.idx) };
  }
}

/** A centreline with parallel-transported frames. */
export class Spine {
  readonly pts: THREE.Vector3[]; readonly T: THREE.Vector3[] = []; readonly N: THREE.Vector3[] = []; readonly B: THREE.Vector3[] = [];
  readonly len: number;
  private n = 200;
  constructor(ctrl: THREE.Vector3[], ref: THREE.Vector3) {
    const c = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
    this.len = c.getLength();
    this.pts = c.getSpacedPoints(this.n);
    let nrm = ref.clone();
    for (let i = 0; i <= this.n; i++) {
      const t = new THREE.Vector3().subVectors(this.pts[Math.min(this.n, i + 1)], this.pts[Math.max(0, i - 1)]).normalize();
      nrm = nrm.clone().addScaledVector(t, -nrm.dot(t)).normalize();
      this.T.push(t); this.N.push(nrm); this.B.push(new THREE.Vector3().crossVectors(t, nrm));
    }
  }
  at(s: number, p: THREE.Vector3, t: THREE.Vector3, n: THREE.Vector3, b: THREE.Vector3) {
    const f = sat(s) * this.n, i = Math.min(this.n - 1, Math.floor(f)), k = f - i;
    p.lerpVectors(this.pts[i], this.pts[i + 1], k);
    t.lerpVectors(this.T[i], this.T[i + 1], k).normalize();
    n.lerpVectors(this.N[i], this.N[i + 1], k).normalize();
    b.crossVectors(t, n);
  }
  /** Arc parameter nearest to a point. */
  find(q: THREE.Vector3) { let best = 0, d = 1e9; this.pts.forEach((p, i) => { const e = p.distanceToSquared(q); if (e < d) { d = e; best = i; } }); return best / this.n; }
}

/** Point on a loft: angle 0 lies along N, angle pi/2 along B. With u increasing angle and v along s, winding is outward. */
export function loftPoint(sp: Spine, s: number, ang: number, rn: number, rb: number, out: THREE.Vector3, o1 = 0, o2 = 0) {
  sp.at(s, C0, T0, N0, B0);
  return out.copy(C0).addScaledVector(N0, Math.cos(ang) * rn + o1).addScaledVector(B0, Math.sin(ang) * rb + o2);
}
const C0 = new THREE.Vector3(), T0 = new THREE.Vector3(), N0 = new THREE.Vector3(), B0 = new THREE.Vector3();

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
