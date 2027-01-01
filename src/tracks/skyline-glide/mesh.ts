// Geometry builder and shared scanned material for the bespoke dressing.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../render/lighting/shared';
import { applyRenderHooks } from '../../render/materials';
import { attachPbr, scanIndex } from '../../render/materials/pbr';

export type V = THREE.Vector3;
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const UP = v(0, 1, 0);
export const up = (p: V, h: number) => new THREE.Vector3(p.x, p.y + h, p.z);

/** Deterministic 0..1 noise. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** [scan, roughness, metalness] */
const SURF = {
  paint: ['paint', 0.62, 0],
  metal: ['painted-metal', 0.6, 0.1],
  galv: ['steel-brushed', 0.55, 0.6],
  iron: ['steel-dark', 0.6, 0.5],
  concrete: ['concrete', 0.88, 0],
  stone: ['granite-grain', 0.8, 0],
  wood: ['timber-grain', 0.75, 0],
  cloth: ['fabric', 0.92, 0],
  rubber: ['roof', 0.85, 0],
  soil: ['soil', 0.95, 0],
  gravel: ['gravel', 0.92, 0],
  glass: ['spandrel', 0.3, 0.3],
  louvre: ['louvre', 0.6, 0.3],
  tarmac: ['asphalt-race', 0.86, 0],
  alu: ['aluminium', 0.42, 0.7],
  honed: ['granite-honed', 0.5, 0],
  cast: ['concrete-board', 0.9, 0],
  precast: ['precast', 0.85, 0],
  vinyl: ['paint', 0.5, 0],
  foam: ['tyre-rubber', 0.78, 0],
  pane: ['spandrel', 0.18, 0.5],
  deck: ['timber', 0.8, 0],
} as const;
export type Surf = keyof typeof SURF;
const TABLE = Object.fromEntries(Object.entries(SURF).map(([k, [s, r, m]]) => [k, [scanIndex(s), r, m]])) as Record<Surf, number[]>;

const col = new THREE.Color();
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

export class Soup {
  pos: number[] = []; nor: number[] = []; col: number[] = []; mat: number[] = []; idx: number[] = []; occ: number[] = [];
  /** Surface given to the next vertices. */
  surf: Surf = 'metal';
  /** Ground height under the object being built, for foot grime. */
  foot = -1e4;
  /** Sky visibility given to the next vertices; below 1 inside recesses. */
  sky = 1;
  get tris() { return this.idx.length / 3; }
  use(s: Surf) { this.surf = s; return this; }
  private push(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, k: number) {
    const t = TABLE[this.surf];
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(c.r * k, c.g * k, c.b * k);
    this.mat.push(t[0], t[1], t[2], Math.min(50, Math.max(0, y - this.foot)));
    this.occ.push(this.sky);
  }
  vert(p: V, n: V, c: THREE.Color, k = 1) { this.push(p.x, p.y, p.z, n.x, n.y, n.z, c, k); return this.pos.length / 3 - 1; }
  /** Flat quad, wound so it faces `hint`. `ao` darkens the a-b edge. */
  quad(a: V, b: V, c: V, d: V, color: THREE.ColorRepresentation, hint?: V, ao = 1, aoTop = 1) {
    const n = tmp.subVectors(c, a).cross(tmp2.subVectors(d, b)).normalize().clone();
    const flip = hint && n.dot(hint) < 0;
    if (flip) n.negate();
    col.set(color);
    const i = this.vert(a, n, col, ao); this.vert(b, n, col, ao); this.vert(c, n, col, aoTop); this.vert(d, n, col, aoTop);
    if (flip) this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4, ao = 1) {
    if (m) g.applyMatrix4(m);
    const P = g.attributes.position, N = g.attributes.normal, base = this.pos.length / 3;
    col.set(color);
    let lo = 0, hi = 1;
    if (ao < 1) { g.computeBoundingBox(); lo = g.boundingBox!.min.y; hi = Math.max(lo + 0.01, g.boundingBox!.max.y); }
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i), k = ao < 1 ? ao + (1 - ao) * Math.min(1, ((y - lo) / (hi - lo)) * 1.6) : 1;
      this.push(P.getX(i), y, P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), col, k);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    g.dispose();
  }
  /** Box with chamfered edges. */
  box(p: V, w: number, h: number, d: number, yaw: number, color: THREE.ColorRepresentation, ao = 0.75, bevel = Math.min(0.06, Math.min(w, h, d) * 0.18)) {
    this.add(bevel > 0.008 ? chamfer(w, h, d, bevel) : new THREE.BoxGeometry(w, h, d), color, new THREE.Matrix4().makeRotationY(yaw).setPosition(p), ao);
  }
  rod(a: V, b: V, r0: number, r1: number, color: THREE.ColorRepresentation, seg = 6, caps = false) {
    const dir = b.clone().sub(a), len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    this.add(new THREE.CylinderGeometry(r1, r0, len, seg, 1, !caps), color, new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, v(1, 1, 1)));
  }
  /** Upright turned shape from [radius, height] pairs. */
  lathe(p: V, prof: [number, number][], color: THREE.ColorRepresentation, seg = 12, ao = 1) {
    this.add(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg).translate(p.x, p.y, p.z), color, undefined, ao);
  }
  /** Smooth sheet over f(u, w); `shade` scales colour per vertex. */
  sheet(nu: number, nw: number, f: (u: number, w: number) => V, color: THREE.ColorRepresentation, both = false, shade?: (u: number, w: number) => number, back = 0.85) {
    const c = new THREE.Color(color), P: V[] = [];
    for (let j = 0; j <= nw; j++) for (let i = 0; i <= nu; i++) P.push(f(i / nu, j / nw));
    const at = (i: number, j: number) => P[Math.max(0, Math.min(nw, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
    for (const side of both ? [1, -1] : [1]) {
      const base = this.pos.length / 3;
      for (let j = 0; j <= nw; j++) for (let i = 0; i <= nu; i++) {
        const n = tmp.subVectors(at(i + 1, j), at(i - 1, j)).cross(tmp2.subVectors(at(i, j + 1), at(i, j - 1))).normalize().multiplyScalar(side);
        this.vert(at(i, j), n, c, (shade ? shade(i / nu, j / nw) : 1) * (side < 0 ? back : 1));
      }
      for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, e = a + nu + 1;
        if (side > 0) this.idx.push(a, b, e + 1, a, e + 1, e); else this.idx.push(a, e + 1, b, a, e, e + 1);
      }
    }
  }
  /** Smooth tapered tube with an elliptical section; `flat` scales the radius across `side`. */
  tube(pts: V[], r0: number, r1: number, color: THREE.ColorRepresentation, seg = 8, flat = 1, side?: V) {
    const c = new THREE.Color(color), base = this.pos.length / 3, n = pts.length - 1;
    const T = v(0, 0, 0), A = v(0, 0, 0), B = v(0, 0, 0), N = v(0, 0, 0), P = v(0, 0, 0);
    for (let i = 0; i <= n; i++) {
      T.subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      A.copy(side ?? (Math.abs(T.y) > 0.9 ? v(1, 0, 0) : UP));
      A.addScaledVector(T, -A.dot(T)).normalize();
      B.crossVectors(T, A);
      const r = r0 + ((r1 - r0) * i) / n;
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        P.copy(pts[i]).addScaledVector(A, ca * r * flat).addScaledVector(B, sa * r);
        N.set(0, 0, 0).addScaledVector(A, ca / flat).addScaledVector(B, sa).normalize();
        this.vert(P, N, c);
      }
      if (i) for (let k = 0; k < seg; k++) {
        const a = base + (i - 1) * seg + k, b = base + (i - 1) * seg + ((k + 1) % seg);
        this.idx.push(a, b, b + seg, a, b + seg, a + seg);
      }
    }
  }
  /** Vertex with its own sky visibility. */
  vertO(p: V, n: V, c: THREE.Color, k: number, sky: number) { const was = this.sky; this.sky = sky; const i = this.vert(p, n, c, k); this.sky = was; return i; }
  /** Quad with occlusion `o0` on the a-b edge and `o1` on the c-d edge. */
  face(a: V, b: V, c: V, d: V, color: THREE.ColorRepresentation, hint: V, o0 = 1, o1 = o0) {
    const n = tmp.subVectors(c, a).cross(tmp2.subVectors(d, b)).normalize().clone();
    const flip = n.dot(hint) < 0;
    if (flip) n.negate();
    col.set(color);
    const i = this.vertO(a, n, col, 1, o0); this.vertO(b, n, col, 1, o0); this.vertO(c, n, col, 1, o1); this.vertO(d, n, col, 1, o1);
    if (flip) this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /**
   * Member swept along `pts` with a hard-edged section. Each section point is [across, depth, occlusion];
   * `across` runs along `side` and `depth` across it, both scaled from `r0` to `r1`.
   */
  member(pts: V[], sec: [number, number, number][], side: V, r0: number, r1: number, color: THREE.ColorRepresentation) {
    const c = new THREE.Color(color), n = pts.length - 1;
    const fr = pts.map((p, i) => {
      const T = pts[Math.min(n, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      const A = side.clone().addScaledVector(T, -side.dot(T)).normalize();
      return { p, A, B: T.clone().cross(A), r: r0 + ((r1 - r0) * i) / n };
    });
    let area = 0;
    sec.forEach(([x, y], k) => { const [x2, y2] = sec[(k + 1) % sec.length]; area += x * y2 - x2 * y; });
    const sg = area > 0 ? 1 : -1;
    for (let k = 0; k < sec.length; k++) {
      const [x0, y0, o0] = sec[k], [x1, y1, o1] = sec[(k + 1) % sec.length];
      const ex = (y1 - y0) * sg, ey = (x0 - x1) * sg, base = this.pos.length / 3;
      fr.forEach(({ p, A, B, r }, i) => {
        const N = v(0, 0, 0).addScaledVector(A, ex).addScaledVector(B, ey).normalize();
        this.vertO(p.clone().addScaledVector(A, x0 * r).addScaledVector(B, y0 * r), N, c, 1, o0);
        this.vertO(p.clone().addScaledVector(A, x1 * r).addScaledVector(B, y1 * r), N, c, 1, o1);
        if (i) {
          const a = base + (i - 1) * 2;
          // (A, B, T) is right-handed, so a counter-clockwise section winds a -> a+1 -> a+3.
          if (sg > 0) this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else this.idx.push(a, a + 3, a + 1, a, a + 2, a + 3);
        }
      });
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.mat, 4));
    g.setAttribute('aOcc', new THREE.Float32BufferAttribute(this.occ, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Box whose twelve edges are cut at 45 degrees. */
function chamfer(w: number, h: number, d: number, b: number) {
  const H = [w / 2, h / 2, d / 2], pos: number[] = [], nor: number[] = [];
  const tri = (a: number[], c: number[], e: number[]) => {
    const A = v(a[0], a[1], a[2]), C = v(c[0], c[1], c[2]), E = v(e[0], e[1], e[2]);
    const n = C.clone().sub(A).cross(E.clone().sub(A)).normalize();
    let q = [a, c, e];
    if (n.dot(A) < 0) { n.negate(); q = [a, e, c]; }
    for (const p of q) { pos.push(p[0], p[1], p[2]); nor.push(n.x, n.y, n.z); }
  };
  const face = (a: number[], c: number[], e: number[], f: number[]) => { tri(a, c, e); tri(a, e, f); };
  // Corner point on the face of axis `k`.
  const P = (s: number[], k: number) => s.map((g, i) => g * (i === k ? H[i] : H[i] - b));
  for (let k = 0; k < 3; k++) {
    const i = (k + 1) % 3, j = (k + 2) % 3;
    const S = (a: number, c: number, e: number) => { const s = [0, 0, 0]; s[k] = a; s[i] = c; s[j] = e; return s; };
    for (const a of [-1, 1]) {
      face(P(S(a, -1, -1), k), P(S(a, 1, -1), k), P(S(a, 1, 1), k), P(S(a, -1, 1), k));
      for (const c of [-1, 1]) face(P(S(a, c, -1), k), P(S(a, c, 1), k), P(S(a, c, 1), i), P(S(a, c, -1), i));
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(P([x, y, z], 0), P([x, y, z], 1), P([x, y, z], 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** One material for all bespoke geometry: each vertex names its scan, roughness, metalness and height above ground. */
export function surfMaterial(rich: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.7 });
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'skyline-surf', order: 10,
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', 'attribute vec4 aSurf; attribute float aOcc; varying vec4 vSurf; varying float vOcc;'), 'begin_vertex', 'vSurf = aSurf; vOcc = aOcc;');
      sh.fragmentShader = inject(inject(inject(sh.fragmentShader, 'common', 'varying vec4 vSurf; varying float vOcc;'), 'roughnessmap_fragment', 'roughnessFactor = vSurf.y;'), 'metalnessmap_fragment', 'metalnessFactor = vSurf.z;');
      sh.fragmentShader = inject(sh.fragmentShader, 'aomap_fragment', 'reflectedLight.indirectDiffuse *= vOcc; reflectedLight.indirectSpecular *= vOcc; reflectedLight.directDiffuse *= mix(1.0, vOcc, 0.6); reflectedLight.directSpecular *= vOcc;');
    },
  });
  attachPbr(m, { key: `skyline-surf-${rich ? 1 : 0}`, wear: rich ? 0.45 : 0.3, strength: rich ? 1 : 0.8, select: 'pbrId = int(vSurf.x + 0.5); pbrAbove = vSurf.w;' });
  return applyRenderHooks(m, { wetness: 0.6, macro: 0.3 });
}

/** Soft contact shadows on the ground, one multiply draw for all of them. */
export class Blobs {
  pos: number[] = []; uv: number[] = []; idx: number[] = [];
  add(p: V, w: number, d: number, yaw: number, k = 0.5) {
    const c = Math.cos(yaw), s = Math.sin(yaw), i = this.pos.length / 3;
    for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const x = a * w * 0.5, z = b * d * 0.5;
      this.pos.push(p.x + x * c + z * s, p.y + 0.07, p.z - x * s + z * c); this.uv.push(a, b, k);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aBlob', new THREE.Float32BufferAttribute(this.uv, 3));
    g.setIndex(this.idx); g.computeBoundingSphere();
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: 'attribute vec3 aBlob; varying vec3 vB; varying float vD; void main(){ vB = aBlob; vec4 q = modelViewMatrix * vec4(position, 1.0); vD = -q.z; gl_Position = projectionMatrix * q; }',
      fragmentShader: 'varying vec3 vB; varying float vD; void main(){ vec2 e = max(abs(vB.xy) - 0.45, 0.0) / 0.55; float a = (1.0 - smoothstep(0.0, 1.0, length(e))) * vB.z * (1.0 - smoothstep(80.0, 160.0, vD)); gl_FragColor = vec4(vec3(1.0 - a), 1.0); }',
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.noReflection = true; mesh.renderOrder = 2;
    return mesh;
  }
}
