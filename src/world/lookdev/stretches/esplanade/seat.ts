// How karts, pickups and the grade sit inside the stretch.
import { wrapMaterial } from '../../../../core/wrap';
import * as THREE from 'three';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { env, type RenderSystem } from '../../../../render/lighting/shared';
import type { Fitting } from './light';
import { KARTS } from './road';

/** Reversible shader layer over a material another team owns. */
function layer(m: THREE.Material, id: string, uniforms: Record<string, THREE.IUniform>, apply: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  const off = wrapMaterial(m, (prev) => (s, r) => { prev.call(m, s, r); Object.assign(s.uniforms, uniforms); apply(s); }, (key) => () => `${key.call(m)}|esplanade:${id}`);
  m.needsUpdate = true;
  return() => { off(); m.needsUpdate = true; };
}

// Three capsules along the route, from Raffles Avenue across the forecourt and down the drive.
const ZONE = /* glsl */ `
float espSeg(vec2 p, vec2 a, vec2 b) { vec2 e = b - a; return length(p - a - e * clamp(dot(p - a, e) / dot(e, e), 0.0, 1.0)); }
float espZone(vec2 p) { return 1.0 - smoothstep(14.0, 26.0, min(min(espSeg(p, vec2(272.0, -886.0), vec2(232.0, -834.0)), espSeg(p, vec2(232.0, -834.0), vec2(162.0, -784.0))), espSeg(p, vec2(162.0, -784.0), vec2(143.0, -650.0)))); }
`;

const BODY = 'float a = 0.88 * (1.0 - smoothstep(0.1, 0.75, body));';
const TYRE = 'float t = (1.0 - sp) * max(0.97 * (1.0 - smoothstep(0.02, 0.14, tyre)), 0.85 * (1.0 - smoothstep(0.0, 0.32, tyre)));';
const RING = 'else { a = bump((r - 0.72) / 0.16) * 0.6 + (1.0 - smoothstep(0.0, 0.8, r)) * 0.12; cover = 0.35; }';

export class Seating {
  private undo: (() => void)[] = [];
  private blob: THREE.InstancedMesh | null = null;
  private decals = false;
  private night = { value: 0 };
  constructor(private root: THREE.Object3D, private keys: Fitting[]) {}

  find() {
    if (!this.blob) {
      const b = this.root.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined;
      if (b) {
        this.blob = b;
        this.undo.push(layer(b.material as THREE.Material, 'contact', { espNight: this.night }, (s) => {
          if (!s.fragmentShader.includes(BODY)) return;
          s.vertexShader = `varying float vEsp;\n${ZONE}` + s.vertexShader.replace('vContact = position.xz;', 'vContact = position.xz; vEsp = espZone(instanceMatrix[3].xz);');
          // A lighter, rounder pool with tight occlusion only at the tyres.
          s.fragmentShader = 'varying float vEsp; uniform float espNight;\n' + s.fragmentShader
            .replace(BODY, `${BODY} float eb = length(vContact / vec2(1.05, 1.3)); a = mix(a, mix(0.6, 0.78, espNight) * exp(-eb * eb * 1.7) * (1.0 - smoothstep(0.8, 1.1, eb)), vEsp);`)
            .replace(TYRE, `${TYRE} t = mix(t, 0.85 * (1.0 - sp) * exp(-tyre * 7.0), vEsp); core *= 1.0 - 0.6 * vEsp;`);
        }));
      }
    }
    if (!this.decals) {
      const d = this.root.getObjectByName('item-decals') as THREE.Mesh | undefined;
      if (d) {
        this.decals = true;
        this.undo.push(layer(d.material as THREE.Material, 'decals', { espNight: this.night }, (s) => {
          if (!s.fragmentShader.includes(RING)) return;
          // Pickups rest on a soft shadow; their coloured ring is kept faint.
          s.fragmentShader = `uniform float espNight;\n${ZONE}` + s.fragmentShader.replace(RING, `else if (espZone(vW.xz) > 0.5) {
    float sh = (1.0 - smoothstep(0.0, 0.85, r)) * 0.45, gl = bump((r - 0.72) / 0.2) * mix(0.08, 0.22, espNight) * vC.a;
    gl_FragColor = vec4(c * iLook.x * gl, sh * min(1.0, vC.a * 2.0)); return;
  } ${RING}`);
          s.fragmentShader = s.fragmentShader.replace('else if (k == 2) { a = pow(max(0.0, 1.0 - r), 1.6); cover = 0.0; }', 'else if (k == 2) { a = pow(max(0.0, 1.0 - r), 1.6) * mix(1.0, mix(0.3, 0.6, espNight), espZone(vW.xz)); cover = 0.0; }');
        }));
      }
    }
  }

  /** Hand the nearest karts and the fitting that lights each to the road shader. */
  update(cam: THREE.Vector3, night: number, K: THREE.Vector4[], L: THREE.Vector4[]) {
    this.night.value = night;
    for (const k of K) k.set(0, 0, 0, 0);
    if (!this.blob) return;
    const A = this.blob.instanceMatrix.array, near: [number, number][] = [];
    for (let i = 0; i < this.blob.count; i++) {
      const o = i * 16; if (A[o + 5] === 0) continue;
      const d = Math.hypot(A[o + 12] - cam.x, A[o + 14] - cam.z); if (d < 60) near.push([d, o]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(KARTS, near.length); i++) {
      const o = near[i][1], x = A[o + 12], y = A[o + 13], z = A[o + 14], l = Math.hypot(A[o + 8], A[o + 10]) || 1;
      K[i].set(x, z, -A[o + 8] / l, -A[o + 10] / l);
      let best: Fitting | null = null, bw = 0, sum = 0;
      for (const f of this.keys) {
        const d2 = (f.to[0] - x) ** 2 + (f.to[2] - z) ** 2, w = f.lux / (1 + d2 / 60);
        sum += w; if (w > bw) { bw = w; best = f; }
      }
      if (best) L[i].set(best.p[0], Math.max(best.p[1], y + 3), best.p[2], Math.min(1, 0.5 + bw / sum)); else L[i].w = 0;
    }
  }

  dispose() { for (const u of this.undo.splice(0)) u(); }
}

export const GRADE = { day: 1.26, night: 1.2, dayEv: -0.2, nightEv: 0 };

/** A firmer tone curve while the camera is on the stretch. */
export function attachGrade(pipe: Pipeline, weight: () => number, tick: () => void): () => void {
  const post = pipe.post as (Pipeline['post'] & { getOptions?(): { contrast: number; exposureBias: number } }) | null;
  let base: { contrast: number; exposureBias: number } | null = null, last = '';
  const release = () => { if (base) post?.setOptions?.(base); base = null; last = ''; };
  const sys: RenderSystem = {
    name: 'lookdev-stretch-esplanade', init() {}, update() {},
    preRender() {
      tick();
      const k = weight();
      if (k <= 0.001) { release(); return; }
      if (!post?.getOptions) return;
      base ??= (({ contrast, exposureBias }) => ({ contrast, exposureBias }))(post.getOptions());
      const n = env.night, q = (v: number) => Math.round(v * 100) / 100;
      const c = q(base.contrast * (1 + ((GRADE.day + (GRADE.night - GRADE.day) * n) - 1) * k)), e = q(base.exposureBias + (GRADE.dayEv + (GRADE.nightEv - GRADE.dayEv) * n) * k);
      if (`${c}|${e}` !== last) { last = `${c}|${e}`; post.setOptions?.({ contrast: c, exposureBias: e }); }
    },
  };
  pipe.systems.push(sys);
  return () => { const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1); release(); };
}
