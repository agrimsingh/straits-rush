import * as THREE from 'three';
import { tuning } from '../../../sim/kart/tuning';
import type { KartState, Vec3 } from '../../../sim/kart/types';

/** Charge levels 1..3: amber, rose, aqua. */
export const TIER_COLORS: readonly [number, number, number] = [0xffc233, 0xff3d7f, 0x19e3c1];

/** Local-space anchors shared by the model and the effects. x is the right-hand side. */
export const RIG = {
  frontWheel: { x: 0.625, y: 0.19, z: -0.63, r: 0.19, w: 0.19 },
  rearWheel: { x: 0.61, y: 0.23, z: 0.62, r: 0.23, w: 0.28 },
  exhaust: { x: 0.2, y: 0.47, z: 0.97 },
  lift: { x: 0.42, y: 0.46, z: 0.62 },
} as const;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** mulberry32 */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  signed(m = 1) {
    return (this.next() * 2 - 1) * m;
  }
}

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Orientation with local +Y on `up` and local -Z along yaw `h`. */
export function orient(out: THREE.Quaternion, h: number, up: Vec3): THREE.Quaternion {
  _y.set(up.x, up.y, up.z);
  if (_y.lengthSq() < 1e-6) _y.set(0, 1, 0);
  _y.normalize();
  // Local +Z points backwards.
  _z.set(Math.sin(h), 0, Math.cos(h));
  _x.crossVectors(_y, _z);
  if (_x.lengthSq() < 1e-6) _x.set(Math.cos(h), 0, -Math.sin(h));
  _x.normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export function kartQuat(out: THREE.Quaternion, k: KartState) {
  return orient(out, k.heading + k.slipAngle, k.up);
}

/** Optional pose channels written by move modules (glide, rail, wall, water). */
export const ext = (k: KartState, key: string): number => k.ext?.[key] ?? 0;

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
/**
 * Whole-model attitude for move modules. Returns the eased lateral shift (+x right) that brings
 * the wall-side wheels up to a ridden wall; `wallSide` itself is dropped the moment the ride ends.
 */
export function movePose(out: THREE.Quaternion, k: KartState, prevShift: number, dt: number): number {
  const roll = ext(k, 'bodyRoll');
  out.setFromEuler(_e.set(ext(k, 'bodyPitch'), 0, roll));
  const side = ext(k, 'wallSide');
  const gap = tuning.wall.radius + tuning.traversal.wall.gap;
  const want = side ? -side * Math.max(0, gap - 0.05 - 0.7 * Math.cos(roll)) * smooth(0, 0.6, Math.abs(roll)) : 0;
  return side ? want : damp(prevShift, 0, 8, dt);
}


// ------------------------------------------------------------------ fallback reflections

let envTex: THREE.DataTexture | null = null;

/** Soft daylight panorama used only when the host scene provides no environment. */
function fallbackEnv(): THREE.DataTexture {
  if (envTex) return envTex;
  const w = 128, h = 64;
  const data = new Uint16Array(w * h * 4);
  const sun = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  const d = new THREE.Vector3();
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) {
    const el = ((j + 0.5) / h - 0.5) * Math.PI;
    for (let i = 0; i < w; i++) {
      const az = ((i + 0.5) / w - 0.5) * Math.PI * 2;
      d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
      let r: number, g: number, b: number;
      if (d.y >= 0) {
        const t = Math.pow(1 - d.y, 3);
        r = 0.32 + 0.75 * t;
        g = 0.55 + 0.6 * t;
        b = 1.05 + 0.25 * t;
        // Broken skyline near the horizon gives clear coat something to reflect.
        const skyline = 0.05 + 0.07 * (0.5 + 0.5 * Math.sin(az * 7 + Math.sin(az * 13)));
        if (d.y < skyline) {
          const k = 0.55 + 0.2 * Math.sin(az * 23);
          r *= k; g *= k; b *= k;
        }
        const cloud = smooth(0.55, 0.9, 0.5 + 0.3 * Math.sin(az * 3 + d.y * 9) + 0.25 * Math.sin(az * 5 - d.y * 14)) * smooth(0.15, 0.4, d.y);
        r += cloud * 0.9; g += cloud * 0.8; b += cloud * 0.5;
        const s = Math.pow(Math.max(0, d.dot(sun)), 180) * 12 + Math.pow(Math.max(0, d.dot(sun)), 12) * 0.6;
        r += s; g += s * 0.95; b += s * 0.85;
      } else {
        const t = Math.min(1, -d.y * 3);
        r = 0.3 - 0.14 * t; g = 0.3 - 0.14 * t; b = 0.28 - 0.13 * t;
      }
      const o = (j * w + i) * 4;
      data[o] = half(r); data[o + 1] = half(g); data[o + 2] = half(b); data[o + 3] = half(1);
    }
  }
  envTex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.magFilter = envTex.minFilter = THREE.LinearFilter;
  envTex.needsUpdate = true;
  return envTex;
}

/** Hook a mesh so its material falls back to our panorama only in scenes without one. */
export function withEnvFallback<T extends THREE.Mesh>(mesh: T): T {
  mesh.onBeforeRender = (_r, scene) => {
    const m = mesh.material as THREE.MeshStandardMaterial;
    const want = scene.environment ? null : fallbackEnv();
    if (m.envMap !== want) {
      m.envMap = want;
      m.envMapIntensity = 0.7;
      m.needsUpdate = true;
    }
  };
  return mesh;
}

// ------------------------------------------------------------------ geometry kit

export interface Surf {
  color: number;
  rough: number;
  metal: number;
  coat: number;
  glow?: number;
}

export const paint = (color: number): Surf => ({ color, rough: 0.36, metal: 0.3, coat: 0.8 });
export const gloss = (color: number): Surf => ({ color, rough: 0.35, metal: 0, coat: 0.6 });
export const metal = (color = 0xb8bcc2, rough = 0.28): Surf => ({ color, rough, metal: 0.9, coat: 0 });
export const rubber = (color = 0x1b1c1e): Surf => ({ color, rough: 0.82, metal: 0, coat: 0 });
export const carbon = (color = 0x24272b): Surf => ({ color, rough: 0.4, metal: 0.2, coat: 0.6 });
export const fabric = (color: number): Surf => ({ color, rough: 0.88, metal: 0, coat: 0 });
export const glow = (color: number, g = 2): Surf => ({ color, rough: 0.3, metal: 0, coat: 0.5, glow: g });

export type V3 = [number, number, number];

/** Collects primitives into one geometry with per-vertex colour and surface response. */
export class Kit {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private srf: number[] = [];
  private idx: number[] = [];
  private c = new THREE.Color();

  add(g: THREE.BufferGeometry, s: Surf, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], sc: V3 | number = 1): this {
    const scale = typeof sc === 'number' ? new THREE.Vector3(sc, sc, sc) : new THREE.Vector3(...sc);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), scale);
    return this.addM(g, s, m);
  }

  addM(g: THREE.BufferGeometry, s: Surf, m: THREE.Matrix4): this {
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const base = this.pos.length / 3;
    const v = new THREE.Vector3();
    this.c.setHex(s.color);
    // Keep bright paint below typical bloom thresholds in full sun.
    const lum = 0.2126 * this.c.r + 0.7152 * this.c.g + 0.0722 * this.c.b;
    if (!s.glow && s.metal < 0.5 && lum > 0.5) this.c.multiplyScalar(0.5 / lum + 0.12);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.srf.push(s.rough, s.metal, s.coat, s.glow ?? 0);
    }
    const flip = m.determinant() < 0;
    const I = g.getIndex();
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2;
      if (flip) this.idx.push(base + a, base + c, base + b);
      else this.idx.push(base + a, base + b, base + c);
    }
    return this;
  }

  ball(s: Surf, p: V3, sc: V3 | number, r: V3 = [0, 0, 0], seg = 14): this {
    return this.add(new THREE.SphereGeometry(1, seg, Math.max(6, (seg * 0.7) | 0)), s, p, r, sc);
  }

  box(s: Surf, p: V3, size: V3, r: V3 = [0, 0, 0]): this {
    return this.add(new THREE.BoxGeometry(size[0], size[1], size[2]), s, p, r);
  }

  /** Cylinder (optionally tapered) from a to b. */
  rod(s: Surf, a: V3, b: V3, ra: number, rb = ra, seg = 8): this {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A);
    const len = d.length();
    const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1);
    const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1));
    return this.addM(g, s, m);
  }

  build(offset: V3 = [0, 0, 0]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('surf', new THREE.Float32BufferAttribute(this.srf, 4));
    g.setIndex(this.idx);
    g.translate(-offset[0], -offset[1], -offset[2]);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Cross-section along Z: [z, centreX, centreY, halfWidth, halfHeight]. */
export type Section = [number, number, number, number, number];

/** Smooth closed loft of superellipse sections, ordered from front (-Z) to back. */
export function loft(secs: Section[], round = 2.6, radial = 16, sub = 3): THREE.BufferGeometry {
  const ca = new THREE.CatmullRomCurve3(secs.map((s) => new THREE.Vector3(s[0], s[1], s[2])));
  const cb = new THREE.CatmullRomCurve3(secs.map((s) => new THREE.Vector3(s[3], s[4], 0)));
  const n = (secs.length - 1) * sub;
  const pos: number[] = [];
  const idx: number[] = [];
  const e = 2 / round;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= n + 2; i++) {
    // Extra rings at both ends close the caps.
    const t = clamp((i - 1) / n, 0, 1);
    ca.getPoint(t, a);
    cb.getPoint(t, b);
    const cap = i === 0 || i === n + 2 ? 0 : 1;
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const c = Math.cos(th), s = Math.sin(th);
      pos.push(
        a.y + cap * Math.max(0.001, b.x) * Math.sign(c) * Math.pow(Math.abs(c), e),
        a.z + cap * Math.max(0.001, b.y) * Math.sign(s) * Math.pow(Math.abs(s), e),
        a.x,
      );
    }
  }
  for (let i = 0; i < n + 2; i++) {
    for (let j = 0; j < radial; j++) {
      const p = i * radial + j, q = i * radial + ((j + 1) % radial);
      idx.push(p, q, p + radial, q, q + radial, p + radial);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** One draw call per part: colour, roughness, metalness, clear coat and emission come per vertex. */
export function kitMaterial(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.14 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 surf;\nvarying vec4 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurf;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vSurf.w;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = vSurf.z;\n#endif');
  };
  m.customProgramCacheKey = () => 'greybox-kartfx-kit';
  return m;
}

/** Reference-counted shared resources. */
export class Shared<T> {
  private v: T | null = null;
  private n = 0;
  constructor(private make: () => T, private free: (v: T) => void) {}
  get(): T {
    if (!this.v) this.v = this.make();
    this.n++;
    return this.v;
  }
  release(): void {
    if (this.v && --this.n <= 0) {
      this.free(this.v);
      this.v = null;
      this.n = 0;
    }
  }
}
