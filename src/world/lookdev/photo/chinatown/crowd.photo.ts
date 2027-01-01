// Spectators on the game's rigged bodies, re-unwrapped onto generated photographs and drawn with the core's skinning.
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import * as THREE from 'three';
import { env, extendMaterial, inject } from '../../../../render/lighting/shared';
import { offerCrowd, type Spot } from '../../../trackside/it/duskverges/hook';
import { photoLayer, type BodyProto, type BodySet, type FigureShader } from '../core/api';
import { loadRig, type Rig } from '../core/bodies';

/** Metres at which each level of detail ends, and the share of the source mesh's triangles it keeps. */
const CUTS = [14, 28, 130], KEEP = [0.4, 0.45, 0.16];

/** Compact skinned mesh: u32 [vertices, indices], f32 position[3n], f32 uv[2n], i8 normal[4n], u8 joint[4n], u8 weight[4n], u32 index[m]. */
function skin(b: ArrayBuffer) {
  const [n, k] = new Uint32Array(b, 0, 2) as unknown as [number, number];
  const g = new THREE.BufferGeometry();
  let o = 8; const at = (bytes: number) => { const a = o; o += bytes; return a; };
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b, at(n * 12), n * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b, at(n * 8), n * 2), 2));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, at(n * 4), n * 4), 4, true));
  g.setAttribute('aJoint', new THREE.BufferAttribute(new Uint8Array(b, at(n * 4), n * 4), 4));
  g.setAttribute('aWeight', new THREE.BufferAttribute(new Uint8Array(b, at(n * 4), n * 4), 4, true));
  return { g, index: new Uint32Array(b, at(k * 4), k) };
}

function fewer(m: ReturnType<typeof skin>, keep: number) {
  const [index] = MeshoptSimplifier.simplify(m.index, m.g.attributes.position!.array as Float32Array, 3, Math.floor((m.index.length * keep) / 3) * 3, 0.08, ['Permissive']);
  return [m.g, index] as const;
}

/** The core's skinning, trimmed to three bones. Distant bodies (aYaw.w = 0) skip blending between frames. */
function skinning(rig: Rig): FigureShader {
  return {
    uniforms: { photoBones: { value: rig.table }, photoClock: { value: 0 } },
    vertex: /* glsl */ `
attribute vec4 aPos; attribute vec4 aYaw; attribute vec4 aClip; attribute vec4 aJoint; attribute vec4 aWeight;
uniform highp sampler2D photoBones; uniform float photoClock;
vec4 photoBone(int i) { return texelFetch(photoBones, ivec2(i & 1023, i >> 10), 0); }
vec3 photoFigure(vec3 position, vec2 uv, out vec2 outUv, out vec3 outN) {
  outUv = uv;
  // A slow wander in rate keeps loops off a fixed beat.
  float t = photoClock * aYaw.z + 0.35 * sin(photoClock * 0.23 + aYaw.y * 40.0);
  float f = fract(t / aClip.z + aYaw.y) * aClip.y;
  float f0 = floor(f), w = f - f0;
  int a = int(aClip.x + f0 + 0.5) * ${rig.bones * 3}, b = int(aClip.x + mod(f0 + 1.0, aClip.y) + 0.5) * ${rig.bones * 3};
  vec3 wt = aWeight.xyz / (aWeight.x + aWeight.y + aWeight.z);
  vec4 r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.0);
  for (int k = 0; k < 3; k++) {
    if (wt[k] > 0.0) {
      int j = int(aJoint[k] + 0.5) * 3;
      vec4 x = photoBone(a + j), y = photoBone(a + j + 1), z = photoBone(a + j + 2);
      if (aYaw.w > 0.5) { x = mix(x, photoBone(b + j), w); y = mix(y, photoBone(b + j + 1), w); z = mix(z, photoBone(b + j + 2), w); }
      r0 += x * wt[k]; r1 += y * wt[k]; r2 += z * wt[k];
    }
  }
  vec4 p = vec4(position, 1.0);
  vec3 q = vec3(dot(r0, p), dot(r1, p), dot(r2, p)) * aPos.w, n = vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal));
  float c = cos(aYaw.x), s = sin(aYaw.x);
  mat2 R = mat2(c, -s, s, c);
  q.xz = R * q.xz; n.xz = R * n.xz;
  outN = normalize(n);
  return aPos.xyz + q;
}
`,
  };
}

/** The same spill from circuit lighting that the stock spectators receive after dusk. */
function addFill(m: THREE.Material, fill: THREE.IUniform<THREE.Vector3>) {
  extendMaterial(m, {
    id: 'crowd2-fill', order: 50, uniforms: { c2Fill: fill },
    apply(sh) {
      const VARY = 'varying vec3 vC2N; varying vec3 vC2;';
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', VARY), 'begin_vertex', 'vC2N = objectNormal; vC2 = vec3(position.y, -sin(aYaw.x), -cos(aYaw.x));');
      let f = inject(sh.fragmentShader, 'common', `uniform vec3 c2Fill; ${VARY}`);
      f = inject(f, 'normal_fragment_begin', 'normal = normalize(vNormal);');
      f = inject(f, 'aomap_fragment', 'reflectedLight.indirectDiffuse *= mix(0.65, 1.0, smoothstep(0.0, 1.0, vC2.x));');
      f = inject(f, 'lights_fragment_begin', `material.specularColor = vec3(0.02); material.specularColorBlended = material.specularColor; material.specularF90 = 0.3;
#ifdef SR_LIT
{ vec3 n = normalize(vC2N), key = normalize(vec3(vC2.y * 0.7 - vC2.z * 0.5, 0.8, vC2.z * 0.7 + vC2.y * 0.5));
  srWetMask = 0.0; srPuddleMask = 0.0;
  srLocalIrradiance += c2Fill * (0.25 + 1.1 * clamp(dot(n, key) * 0.8 + 0.25, 0.0, 1.0)) * mix(0.55, 1.1, smoothstep(0.0, 1.8, vC2.x)); }
#endif`, 'before');
      sh.fragmentShader = f;
    },
  });
}

interface Level { g: THREE.InstancedBufferGeometry; mesh: THREE.Mesh; A: THREE.InstancedBufferAttribute[]; n: number }

export default photoLayer({
  layer: 'crowd', name: 'china-crowd2',
  async build(c) {
    const set = c.manifest.instances?.find((s) => s.kind === 'body') as BodySet | undefined;
    if (!set) throw new Error('no bodies');
    const protos = set.protos as (BodyProto & { skin: string; skinFar: string })[], root = new THREE.Group();
    root.name = 'china-crowd2';
    const fill = { value: new THREE.Vector3() };
    const [map, rig, skins] = await Promise.all([
      c.texture(protos[0]!.tex as string), loadRig(protos[0]!, set.items),
      Promise.all(protos.map(async (p) => (await Promise.all([c.bytes(p.skin), c.bytes(p.skinFar)])).map(skin))),
      MeshoptSimplifier.ready,
    ]);
    const shader = skinning(rig);
    const mat = await c.material({ map, encoding: set.encoding, scale: set.scale, cutoff: 0, double: true, body: shader });
    addFill(mat, fill);

    const groups = protos.map((p, pi) => {
      const items = set.items.filter((i) => i.proto === p.id), [near, far] = skins[pi]!;
      const src = new Float32Array(items.length * 12);
      items.forEach((it, i) => {
        const k = rig.clips.get(it.clip!)!;
        src.set([it.p[0], it.p[1], it.p[2], it.scale ?? 1, it.yaw ?? 0, it.phase ?? 0, it.rate ?? 1, 1, k.first, k.frames, k.dur, 0], i * 12);
      });
      const levels: Level[] = [fewer(near!, KEEP[0]!), fewer(far!, KEEP[1]!), fewer(far!, KEEP[2]!)].map(([from, index]) => {
        const g = new THREE.InstancedBufferGeometry();
        for (const [k, a] of Object.entries(from.attributes)) g.setAttribute(k, a);
        g.setIndex(new THREE.BufferAttribute(index, 1));
        const A = ['aPos', 'aYaw', 'aClip'].map((k) => {
          const a = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
          g.setAttribute(k, a); return a;
        });
        g.instanceCount = 0;
        const mesh = new THREE.Mesh(g, mat);
        mesh.name = `china-crowd2-${p.id}`; mesh.matrixAutoUpdate = false; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.visible = false;
        mesh.userData.bake = { exclude: true }; mesh.userData.noReflection = true;
        root.add(mesh);
        return { g, mesh, A, n: 0 };
      });
      return { src, levels };
    });
    c.crowd(set.items.length, set.items.map((i) => i.p));

    const cam = c.ctx.camera, view = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 4);
    const last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3(), was = new THREE.Vector3();
    const update = (time: number) => {
      const k = Math.min(1, Math.max(env.night, (0.2 - env.sunDir.y) / 0.2)) * 0.34;
      fill.value.set(k, k * 0.96, k * 0.9);
      shader.uniforms.photoClock!.value = time % 3600;
      cam.updateMatrixWorld();
      cam.getWorldDirection(fwd);
      const e = cam.position;
      if (e.distanceToSquared(last) < 0.5 && fwd.dot(was) > 0.9995) return;
      last.copy(e); was.copy(fwd);
      view.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const { src, levels } of groups) {
        for (const L of levels) L.n = 0;
        for (let o = 0; o < src.length; o += 12) {
          const x = src[o]!, y = src[o + 1]!, z = src[o + 2]!, d = Math.hypot(x - e.x, y - e.y, z - e.z);
          if (d > CUTS[2]!) continue;
          ball.center.set(x, y + 1, z);
          if (!view.intersectsSphere(ball)) continue;
          const l = d < CUTS[0]! ? 0 : d < CUTS[1]! ? 1 : 2, L = levels[l]!, at = L.n++ * 4;
          for (let j = 0; j < 3; j++) { const a = L.A[j]!.array as Float32Array; for (let q = 0; q < 4; q++) a[at + q] = src[o + j * 4 + q]!; }
          (L.A[1]!.array as Float32Array)[at + 3] = l < 2 ? 1 : 0;
        }
        for (const L of levels) {
          if (L.n) for (const a of L.A) a.needsUpdate = true;
          L.g.instanceCount = L.n; L.mesh.visible = L.n > 0;
        }
      }
    };
    update(0);
    const home: Spot[] = groups.flatMap(({ src }) => Array.from({ length: src.length / 12 }, (_, i): Spot => [src[i * 12]!, src[i * 12 + 1]!, src[i * 12 + 2]!]));
    const leave = offerCrowd({ home, move(to) {
      let n = 0;
      for (const { src } of groups) for (let o = 0; o < src.length; o += 12) src.set((to ?? home)[n++]!, o);
      last.set(1e9, 0, 0); update(shader.uniforms.photoClock!.value);
    } });
    return {
      object: root,
      update(f) { update(f.time); },
      dispose() { leave(); for (const G of groups) for (const L of G.levels) L.g.dispose(); rig.table.dispose(); mat.dispose(); },
    };
  },
});
