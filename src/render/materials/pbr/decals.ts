import * as THREE from 'three';
import { extendMaterial, inject, installSharedShaders } from '../../lighting/shared/shader';
import { decalDefs, decalIndex, type DecalName } from './catalog';
import { pbrGlsl } from './glsl';
import { loadPbr, pbrStats, pbrUniforms } from './store';

type V3 = readonly [number, number, number] | THREE.Vector3Like;
const v3 = (v: V3) => (Array.isArray(v) ? new THREE.Vector3(v[0], v[1], v[2]) : new THREE.Vector3().copy(v as THREE.Vector3Like));

export interface DecalSpec {
  kind: DecalName;
  /** Centre on the receiving surface, world metres. */
  pos: V3;
  /** Surface normal. Default up. */
  normal?: V3;
  /** Direction of the decal's top edge (+v). Default world up on walls, -z on floors. */
  up?: V3;
  /** Width and height in metres. Default per kind. */
  size?: readonly [number, number];
  /** Rotation in radians about the normal. */
  angle?: number;
  /** Multiplies the kind's authored opacity. */
  opacity?: number;
  /** Replaces the decal colour. */
  tint?: THREE.ColorRepresentation;
  flip?: boolean;
  /** Subdivisions per side, with `heightAt`, to drape over uneven ground. */
  segments?: number;
  heightAt?: (x: number, z: number) => number;
}

let material: THREE.MeshStandardMaterial | null = null;

/** The one material every decal batch shares. */
export function decalMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  installSharedShaders();
  const m = new THREE.MeshStandardMaterial({
    name: 'pbr-decals', transparent: true, depthWrite: false, roughness: 0.8,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  m.userData.shared = true; m.userData.srAdopted = true; m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'pbr-decals', uniforms: pbrUniforms,
    apply(sh) {
      const vary = 'varying vec4 vPbrD; varying vec4 vPbrC;\n';
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', vary + 'attribute vec4 pbrD; attribute vec4 pbrC;'), 'begin_vertex', 'vPbrD = pbrD; vPbrC = pbrC;');
      sh.fragmentShader = inject(inject(sh.fragmentShader, 'common', vary + pbrGlsl), 'normal_fragment_maps', `{
  vec2 dx = dFdx(vPbrD.xy), dy = dFdy(vPbrD.xy);
  PbrDecal d = pbrDecal(int(vPbrD.z + 0.5), clamp(vPbrD.xy, 0.0, 1.0), dx, dy);
  float a = clamp(d.alpha * vPbrD.w, 0.0, 1.0) * (1.0 - smoothstep(90.0, 140.0, length(vViewPosition)));
  vec3 c = d.color;
  // Stains darken what is underneath: a near-black layer at reduced coverage.
  if (d.multiply > 0.5) { a *= 1.0 - clamp(dot(c, vec3(3.0)), 0.2, 1.0); c *= 0.3; }
  if (vPbrC.a > 0.5) c = vPbrC.rgb * (0.6 + 0.8 * d.height);
  vec2 g = vec2(dFdx(d.height), dFdy(d.height)) * 6.0;
  if (a < 0.004) discard;
  diffuseColor = vec4(c, a);
  roughnessFactor = d.rough;
  normal = normalize(normal - vec3(g, 0.0));
}`);
    },
  });
  return (material = m);
}

export interface DecalBatch {
  /** One draw call for the whole batch. Add it to the scene. */
  mesh: THREE.Mesh;
  readonly count: number;
  add(d: DecalSpec | readonly DecalSpec[]): DecalBatch;
  /** Lay a run of decals along a polyline, e.g. base grime along a wall foot. */
  strip(kind: DecalName, points: readonly V3[], o?: Partial<DecalSpec> & { spacing?: number; chance?: number; seed?: number }): DecalBatch;
  clear(): void;
  dispose(): void;
}

/** Collect many decals into a single mesh. Pass an array to add many at once. */
export function createDecalBatch(list: readonly DecalSpec[] = [], o: { offset?: number } = {}): DecalBatch {
  void loadPbr();
  let specs: DecalSpec[] = [...list], dirty = true;
  const lift = o.offset ?? 0.012;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  const mesh = new THREE.Mesh(geo, decalMaterial());
  mesh.name = 'pbr-decals'; mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 2;
  mesh.matrixAutoUpdate = false;
  mesh.userData.perfLayer = 'materials'; mesh.userData.noReflection = true; mesh.userData.bake = { exclude: true };

  const build = () => {
    dirty = false;
    const P: number[] = [], N: number[] = [], D: number[] = [], C: number[] = [], I: number[] = [];
    const col = new THREE.Color();
    for (const s of specs) {
      const id = decalIndex(s.kind);
      if (id < 0) continue;
      const def = decalDefs[id]!, [w, h] = s.size ?? def.size;
      const c = v3(s.pos), n = v3(s.normal ?? [0, 1, 0]).normalize();
      let up = v3(s.up ?? (Math.abs(n.y) > 0.9 ? [0, 0, -1] : [0, 1, 0]));
      up.addScaledVector(n, -up.dot(n));
      if (up.lengthSq() < 1e-6) up = new THREE.Vector3(1, 0, 0).addScaledVector(n, -n.x);
      up.normalize();
      if (s.angle) up.applyAxisAngle(n, s.angle);
      const right = new THREE.Vector3().crossVectors(up, n);
      if (s.tint !== undefined) col.set(s.tint); else col.setRGB(1, 1, 1);
      const seg = Math.max(1, Math.min(16, s.segments ?? (s.heightAt ? 4 : 1))), base = P.length / 3;
      for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
        const u = i / seg, v = j / seg;
        const p = c.clone().addScaledVector(right, (u - 0.5) * w).addScaledVector(up, (v - 0.5) * h);
        if (s.heightAt) p.y = s.heightAt(p.x, p.z);
        p.addScaledVector(n, lift);
        P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z);
        D.push(s.flip ? 1 - u : u, v, id, s.opacity ?? 1);
        C.push(col.r, col.g, col.b, s.tint !== undefined ? 1 : 0);
      }
      for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
        const a = base + j * (seg + 1) + i, b = a + seg + 1;
        I.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('pbrD', new THREE.Float32BufferAttribute(D, 4));
    g.setAttribute('pbrC', new THREE.Float32BufferAttribute(C, 4));
    g.setIndex(I);
    g.computeBoundingSphere();
    mesh.geometry.dispose();
    mesh.geometry = g;
  };
  const flush = () => { if (dirty) build(); };
  mesh.onBeforeRender = () => { mesh.geometry.setDrawRange(0, pbrStats.state === 'low' || pbrStats.state === 'high' ? Infinity : 0); };

  const batch: DecalBatch = {
    mesh,
    get count() { return specs.length; },
    add(d) { if (Array.isArray(d)) specs.push(...d); else specs.push(d as DecalSpec); dirty = true; flush(); return batch; },
    strip(kind, points, so = {}) {
      const id = decalIndex(kind);
      if (id < 0) return batch;
      const [w, h] = so.size ?? decalDefs[id]!.size, step = so.spacing ?? w * 0.8;
      let seed = (so.seed ?? 1) * 9301;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i + 1 < points.length; i++) {
        const a = v3(points[i]!), b = v3(points[i + 1]!), dir = b.clone().sub(a), len = dir.length();
        if (len < 1e-3) continue;
        dir.divideScalar(len);
        const n = so.normal ? v3(so.normal).normalize() : new THREE.Vector3(-dir.z, 0, dir.x).normalize();
        const up = so.up ? v3(so.up) : new THREE.Vector3().crossVectors(n, dir).normalize();
        if (!so.up && up.y < 0) up.negate();
        const count = Math.max(1, Math.round(len / step));
        for (let k = 0; k < count; k++) {
          if (rnd() > (so.chance ?? 1)) continue;
          const p = a.clone().addScaledVector(dir, ((k + 0.5) / count) * len).addScaledVector(up, h / 2);
          specs.push({ ...so, kind, pos: p, normal: n, up, size: [Math.min(w * 1.3, (len / count) * 1.25), h], flip: rnd() > 0.5, opacity: (so.opacity ?? 1) * (0.7 + 0.5 * rnd()) });
        }
      }
      dirty = true; flush();
      return batch;
    },
    clear() { specs = []; dirty = true; flush(); },
    dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); specs = []; },
  };
  flush();
  return batch;
}
